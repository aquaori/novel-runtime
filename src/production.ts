import {randomUUID} from "node:crypto";
import {NovelStore} from "./store.js";
import type {ModelProvider} from "./provider.js";
import {makeChapterPipeline} from "./chapter-pipeline.js";
import type {ContextRecord} from "./context.js";
import {baseline,type Scene,type SkillModule} from "./skills.js";
import {fuseContext} from "./semantic.js";
import {BudgetProvider} from "./provider.js";
import {currentPlan} from "./planner.js";
import {storyContext} from "./story-graph.js";
import {memoryRecords} from "./memory.js";
import {chooseProfile,type WorkflowChoice,type WorkflowProfile} from "./adaptive.js";
import {defaultConfig,parseProjectConfig,type ProjectConfig} from "./project-config.js";
export interface TaskInput {model:string;goal:string;query:string;scene:Scene;extraScenes?:Scene[];title:string;accountId?:string;profile?:WorkflowChoice;}
interface FrozenTask extends TaskInput {revision:number;number:number;records:ContextRecord[];modules:SkillModule[];config:ProjectConfig;resolvedProfile?:WorkflowProfile;}
export function startTask(store:NovelStore,input:TaskInput,modules=baseline,semantic:ContextRecord[]=[]){
 if(store.pendingHistoryReview().length)throw Error("Review affected historical chapters before continuing");
 const active=store.getSetting("current-job"),prior=active?store.job(active):undefined;
 if(prior&&["pending","running","failed","awaiting_approval"].includes(prior.status))throw new Error("Resume or discard the current task first");
 const id=randomUUID(),raw=store.getSetting("project-config");
 const config=raw?parseProjectConfig(JSON.parse(raw)):defaultConfig;
 const records=assembleChapterRecords(store,input.query,input.goal,config,semantic);
 const frozen:FrozenTask={...input,goal:input.goal+"\n本章正文目标汉字数："+config.minChars+"–"+config.maxChars,revision:store.revision(),number:store.chapterCount()+1,records,modules,config,resolvedProfile:chooseProfile(input.profile,[input.scene,...(input.extraScenes??[])])};
 store.beginJob(id,frozen);
 store.setSetting("current-job",id);
 return id;
}
export function assembleChapterRecords(store:NovelStore,query:string,goal:string,config:ProjectConfig,semantic:ContextRecord[]=[]){
 const records=fuseContext(store.context(query+" "+goal,config.recentChapters,true),semantic);
 records.push(...memoryRecords(store.summaryStatus().filter(x=>x.valid),query+" "+goal,store.chapterCount(),config.recentChapters));
 const graph=storyContext(store.storyGraph(),query+" "+goal,store.chapterCount());if(graph.points.length||graph.foreshadows.length)records.push({id:"runtime-story-graph",source:"approved-story-graph",text:JSON.stringify(graph),required:false,score:75,layer:"state"});
 const outline=currentPlan(store.plan(),store.chapterCount()+1);if(outline.length)records.push({id:"runtime-outline",source:"structured-outline",text:"未来规划，非已发生事实："+JSON.stringify(outline),required:true,score:1002,layer:"outline"});
 const volumes=store.volumes();if(volumes.length){const volume=volumes.filter(v=>v.startChapter<=store.chapterCount()+1).at(-1);if(volume)records.push({id:"runtime-volume",source:"volume-plan",text:JSON.stringify(volume),required:true,score:1000,layer:"outline"});}
 const rules=store.constraints();if(rules.length)records.push({id:"runtime-constraints",source:"author-constraints",text:JSON.stringify(rules),required:true,score:1001,layer:"rules"});
 records.push({id:"runtime-project-config",source:"project-config",text:JSON.stringify(config),required:true,score:1000});
 return records;
}
export async function runTask(store:NovelStore,id:string,provider:ModelProvider,onStage?:(stage:string)=>void){
 const job=store.job(id);if(!job)throw new Error("Unknown task");
 const input=job.input as FrozenTask;
 if(input.revision!==store.revision())throw new Error("Task is stale: canon or knowledge changed. Start a new task.");
 if(!["pending","running","failed"].includes(job.status))throw new Error("Task is not resumable");
 store.setJobStatus(id,"running");
 try{
   const graph=makeChapterPipeline(new BudgetProvider(provider,input.config.requestBudget??48000),store.events(),input.modules,{read:name=>{onStage?.(name);return store.job(id)?.stages[name];},write:(name,value)=>store.stage(id,name,value)},input.config,store.constraints(),input.resolvedProfile??"standard");
   const result=await graph.invoke({records:input.records,budget:input.config.contextBudget,scene:input.scene,extraScenes:input.extraScenes??[],goal:input.goal,chapter:{number:input.number,title:input.title,body:""},revision:input.revision});
   const candidate={...result.candidate,review:result.review,included:result.included,trace:result.trace,estimatedTokens:result.estimatedTokens,report:result.report};
   store.saveDraft("current",candidate);
   store.setJobStatus(id,"awaiting_approval");
   return {candidate,review:result.review,included:result.included,findings:result.findings};
 }catch(e){store.setJobStatus(id,"failed");throw e;}
}

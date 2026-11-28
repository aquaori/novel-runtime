import {randomUUID} from "node:crypto";
import {NovelStore} from "./store.js";
import type {ModelProvider} from "./provider.js";
import {makeChapterPipeline} from "./chapter-pipeline.js";
import type {ContextRecord} from "./context.js";
import {baseline,type Scene,type SkillModule} from "./skills.js";
export interface TaskInput {model:string;goal:string;query:string;scene:Scene;title:string;}
interface FrozenTask extends TaskInput {revision:number;number:number;records:ContextRecord[];modules:SkillModule[];}
export function startTask(store:NovelStore,input:TaskInput,modules=baseline){
 const id=randomUUID();
 const frozen:FrozenTask={...input,revision:store.revision(),number:store.chapters().length+1,records:store.context(input.query),modules};
 store.beginJob(id,frozen);
 store.setSetting("current-job",id);
 return id;
}
export async function runTask(store:NovelStore,id:string,provider:ModelProvider){
 const job=store.job(id);if(!job)throw new Error("Unknown task");
 const input=job.input as FrozenTask;
 if(input.revision!==store.revision())throw new Error("Task is stale: canon or knowledge changed. Start a new task.");
 if(job.status==="committed")throw new Error("Task already committed");
 store.setJobStatus(id,"running");
 try{
   const graph=makeChapterPipeline(provider,store.events(),input.modules,{read:name=>store.job(id)?.stages[name],write:(name,value)=>store.stage(id,name,value)});
   const result=await graph.invoke({records:input.records,budget:32000,scene:input.scene,goal:input.goal,chapter:{number:input.number,title:input.title,body:""},revision:input.revision});
   store.saveDraft("current",result.candidate);
   store.setJobStatus(id,"awaiting_approval");
   return {candidate:result.candidate,review:result.review,included:result.included,findings:result.findings};
 }catch(e){store.setJobStatus(id,"failed");throw e;}
}

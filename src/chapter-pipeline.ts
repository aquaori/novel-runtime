import {Annotation, StateGraph, START, END} from "@langchain/langgraph";
import {compileContext,type ContextRecord} from "./context.js";
import type {ModelProvider} from "./provider.js";
import {eventKinds,type EventKind,type NarrativeEvent} from "./narrative.js";
import {baseline,routeSkills,type Scene,type SkillModule} from "./skills.js";
import {auditCandidate,type Finding} from "./audit.js";
import type {Candidate,Chapter} from "./store.js";
import {randomUUID} from "node:crypto";
import {modulesForChapter} from "./skill-import.js";
import type {Constraint} from "./constraints.js";
import {parseReview,mergeReviews,applyEdits,structuredReviewPrompt,type ReviewReport} from "./review.js";
import {contextPolicy,type WorkflowProfile} from "./adaptive.js";
import {defaultConfig,type ProjectConfig} from "./project-config.js";
const S=Annotation.Root({
 records:Annotation<ContextRecord[]>(), budget:Annotation<number>(), scene:Annotation<Scene>(), extraScenes:Annotation<Scene[]>(),
 goal:Annotation<string>(), chapter:Annotation<Chapter>(), revision:Annotation<number>(),
 context:Annotation<string>(), included:Annotation<string[]>(), plan:Annotation<string>(), trace:Annotation<ReturnType<typeof compileContext>["trace"]>(), estimatedTokens:Annotation<number>(),
 review:Annotation<string>(), report:Annotation<ReviewReport>(), candidate:Annotation<Candidate>(), findings:Annotation<Finding[]>(),
});
function ruleText(modules:SkillModule[],stage:"plan"|"write"|"audit",scene:Scene[],chapter:number,budget:number){
 const selected=routeSkills(modulesForChapter(modules,chapter),stage,scene,budget);
 const essential=modules.filter(m=>(m.id==="00"||m.id==="A")&&m.stages.includes(stage)&&scene.some(x=>m.scenes.includes(x)));
 for(const m of essential)if(!selected.chosen.some(x=>x.id===m.id))throw new Error("Required Skill module exceeds budget: "+m.id);
 return selected.chosen.map(m=>m.text).join("\n");
}
function unpackEvents(text:string,chapter:Chapter):NarrativeEvent[]{
 const value:unknown=JSON.parse(text.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g,""));
 if(!Array.isArray(value)||value.length>100)throw new Error("Invalid event extraction");
 return value.map((x:unknown)=>{
  if(!x||typeof x!=="object")throw new Error("Invalid event");
  const e=x as Record<string,unknown>;
  for(const k of ["entityId","field","value","quote"])if(typeof e[k]!=="string"||!String(e[k]).trim())throw new Error("Invalid event field "+k);
  const quote=String(e.quote);
  if(!chapter.body.includes(quote))throw new Error("Event quote absent from chapter");
  if(e.kind!==undefined&&!eventKinds.includes(e.kind as EventKind))throw new Error("Invalid event kind");
  if(e.previousValue!==undefined&&typeof e.previousValue!=="string")throw new Error("Invalid previous state");
  return {id:randomUUID(),chapter:chapter.number,entityId:String(e.entityId),field:String(e.field),value:String(e.value),kind:(e.kind??"state") as EventKind,previousValue:e.previousValue as string|undefined,source:{chapterId:String(chapter.number),quote},status:"draft"};
 });
}
export async function prepareCandidate(provider:ModelProvider,chapter:Chapter,revision:number,context:string):Promise<Candidate>{
 const raw=await provider.generate({instructions:"提取本章实际发生的状态变化，严格区分事实与角色认知。仅输出 JSON 数组，每项含 entityId、field、value、quote 四个字符串及 kind（state、belief、foreshadowing、commitment、resource）。field 不含冒号；quote 必须原文逐字引用。若确定前值可提供 previousValue，否则省略。伏笔回收时沿用既有实体和字段、value 为 resolved。不得把角色推测当事实。无变化返回 []。",context:JSON.stringify({references:context,chapter})});
 return {chapter,events:unpackEvents(raw,chapter),expectedRevision:revision};
}
export interface StageJournal {
 read(name:string):unknown;
 write(name:string,value:unknown):void;
}
export function makeChapterPipeline(provider:ModelProvider,history:readonly NarrativeEvent[],modules=baseline,journal?:StageJournal,config:ProjectConfig=defaultConfig,rules:readonly Constraint[]=[],profile:WorkflowProfile="standard"){
 async function once<T>(name:string,work:()=>Promise<T>|T):Promise<T>{
   const previous=journal?.read(name);
   if(previous!==undefined)return previous as T;
   const result=await work();journal?.write(name,result);return result;
 }
 return new StateGraph(S)
 .addNode("compileContext",s=>once("context",()=>{const c=compileContext(s.records,s.budget,config.tokenBudget,contextPolicy(profile));return {context:c.text,included:c.included,trace:c.trace,estimatedTokens:c.estimatedTokens};}))
 .addNode("planChapter",s=>once("plan",async()=>({plan:profile==="quick"?"直接按照作者目标创作，不单独调用规划模型。":await provider.generate({instructions:"根据正式资料和本章目标拟定简明细纲，区分已发生事实与未来计划，不擅改主线。项目目标优先于 Skill 默认值。"+ruleText(modules,"plan",[s.scene,...(s.extraScenes??[])],s.chapter.number,config.skillBudget),context:JSON.stringify({references:s.context,goal:s.goal})})})))
 .addNode("writeChapter",s=>once("write",async()=>({chapter:{...s.chapter,body:await provider.generate({instructions:"直接写中文小说正文，保留自然表达与想象力，遵守已确认事实；标注未来规划的资料不代表已经发生的事实，不得让人物提前知晓；避免过度结构化。只输出正文。"+ruleText(modules,"write",[s.scene,...(s.extraScenes??[])],s.chapter.number,config.skillBudget),context:JSON.stringify({references:s.context,goal:s.goal,plan:s.plan})})}})))
 .addNode("reviewChapter",s=>once("review",async()=>{
 if(profile==="quick")return {review:"快速模式：未执行模型审稿；仍执行状态提取与确定性检查。",report:{issues:[],raw:"快速模式未审稿",structured:false}};
 const context=JSON.stringify({references:s.context,goal:s.goal,body:s.chapter.body});
 const rules=ruleText(modules,"audit",[s.scene,...(s.extraScenes??[])],s.chapter.number,config.skillBudget);
 if(profile==="deep"){
  // Separate requests, same chosen model. Wait for both; persist each completed response.
  const results=await Promise.allSettled([
   once("review-continuity",()=>provider.generate({instructions:structuredReviewPrompt+"\n仅关注事实、角色知识、因果与动作空间。"+rules,context,usageTag:"review-continuity"})),
   once("review-literary",()=>provider.generate({instructions:structuredReviewPrompt+"\n仅关注自然语言、人物、节奏与表达。"+rules,context,usageTag:"review-literary"}))
  ]);
  const failure=results.find(r=>r.status==="rejected");if(failure?.status==="rejected")throw failure.reason;
  const raws=results.map(r=>(r as PromiseFulfilledResult<string>).value),report=mergeReviews(raws,s.chapter.body);
  return {review:report.raw,report};
 }
 const review=await provider.generate({instructions:structuredReviewPrompt+rules,context});
 return {review,report:parseReview(review,s.chapter.body)};
 }))
 .addNode("repairChapter",s=>once("repair-final",async()=>{
  let chapter=s.chapter,review=s.review,report=s.report??parseReview(review,chapter.body);
  for(let i=0;i<(profile==="quick"?0:(config.autoRevision??0));i++){
   const issues=report.issues.filter(x=>x.severity==="major");
   if(!report.structured||!issues.length)break;
   const patch=await once("repair-"+i,async()=>provider.generate({instructions:"只输出 JSON 数组，每项 quote 和 replacement。quote 必须与给出的审稿片段逐字相同。只解决明确重大问题，禁止改写其他段落。",context:JSON.stringify({references:s.context,body:chapter.body,issues})}));
   let next:string;try{next=applyEdits(chapter.body,patch,issues.map(x=>x.quote));}catch{break;}
   if(next===chapter.body)break;
   const audit=await once("recheck-"+i,async()=>provider.generate({instructions:structuredReviewPrompt+ruleText(modules,"audit",[s.scene,...(s.extraScenes??[])],chapter.number,config.skillBudget),context:JSON.stringify({references:s.context,goal:s.goal,body:next})}));
   const result=parseReview(audit,next);
   // Refuse a patch that increases the number of grounded major findings, or yields invalid review.
   if(!result.structured||result.issues.filter(x=>x.severity==="major").length>=issues.length)break;
   chapter={...chapter,body:next};review=audit;report=result;
  }
  return {chapter,review,report};
 }))
 .addNode("extractEvents",s=>once("extract",async()=>{const candidate=await prepareCandidate(provider,s.chapter,s.revision,s.context);return {candidate,findings:auditCandidate(candidate,history,config.minChars,config.maxChars,rules)};}))
 .addEdge(START,"compileContext").addEdge("compileContext","planChapter").addEdge("planChapter","writeChapter").addEdge("writeChapter","reviewChapter").addEdge("reviewChapter","repairChapter").addEdge("repairChapter","extractEvents").addEdge("extractEvents",END).compile();
}

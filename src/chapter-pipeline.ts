import {Annotation, StateGraph, START, END} from "@langchain/langgraph";
import {compileContext,type ContextRecord} from "./context.js";
import type {ModelProvider} from "./provider.js";
import type {NarrativeEvent} from "./narrative.js";
import {baseline,routeSkills,type Scene,type SkillModule} from "./skills.js";
import {auditCandidate,type Finding} from "./audit.js";
import type {Candidate,Chapter} from "./store.js";
import {randomUUID} from "node:crypto";
const S=Annotation.Root({
 records:Annotation<ContextRecord[]>(), budget:Annotation<number>(), scene:Annotation<Scene>(),
 goal:Annotation<string>(), chapter:Annotation<Chapter>(), revision:Annotation<number>(),
 context:Annotation<string>(), included:Annotation<string[]>(), plan:Annotation<string>(),
 review:Annotation<string>(), candidate:Annotation<Candidate>(), findings:Annotation<Finding[]>(),
});
function ruleText(modules:SkillModule[],stage:"plan"|"audit",scene:Scene){
 return routeSkills(modules,stage,scene,4000).chosen.map(m=>m.text).join("\n");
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
  return {id:randomUUID(),chapter:chapter.number,entityId:String(e.entityId),field:String(e.field),value:String(e.value),source:{chapterId:String(chapter.number),quote},status:"draft"};
 });
}
export async function prepareCandidate(provider:ModelProvider,chapter:Chapter,revision:number,context:string):Promise<Candidate>{
 const raw=await provider.generate({instructions:"提取本章实际发生的客观状态变化。仅输出 JSON 数组，每项含 entityId、field、value、quote 四个字符串，quote 必须原文逐字引用。不得把推测当事实。无变化返回 []。",context:JSON.stringify({references:context,chapter})});
 return {chapter,events:unpackEvents(raw,chapter),expectedRevision:revision};
}
export function makeChapterPipeline(provider:ModelProvider,history:readonly NarrativeEvent[],modules=baseline){
 return new StateGraph(S)
 .addNode("compileContext",s=>{const c=compileContext(s.records,s.budget);return {context:c.text,included:c.included};})
 .addNode("planChapter",async s=>({plan:await provider.generate({instructions:"根据正式资料和本章目标拟定简明细纲，不擅改主线。"+ruleText(modules,"plan",s.scene),context:JSON.stringify({references:s.context,goal:s.goal})})}))
 .addNode("writeChapter",async s=>({chapter:{...s.chapter,body:await provider.generate({instructions:"直接写中文小说正文，保留自然表达与想象力，遵守已确认事实，避免过度结构化。只输出正文。",context:JSON.stringify({references:s.context,goal:s.goal,plan:s.plan})})}}))
 .addNode("reviewChapter",async s=>({review:await provider.generate({instructions:"审稿，指出具体问题及原文证据，不重写正文。关注必要因果、人物知识边界和动作清晰度。"+ruleText(modules,"audit",s.scene),context:JSON.stringify({references:s.context,goal:s.goal,body:s.chapter.body})})}))
 .addNode("extractEvents",async s=>{const candidate=await prepareCandidate(provider,s.chapter,s.revision,s.context);return {candidate,findings:auditCandidate(candidate,history)};})
 .addEdge(START,"compileContext").addEdge("compileContext","planChapter").addEdge("planChapter","writeChapter").addEdge("writeChapter","reviewChapter").addEdge("reviewChapter","extractEvents").addEdge("extractEvents",END).compile();
}

import {parsePlan,type PlanNode} from "./planner.js";
import {parseKnowledgeMeta,type KnowledgeMeta} from "./knowledge.js";
import {validateEntities,type EntityLink} from "./retrieval.js";
import {validateConstraints,type Constraint} from "./constraints.js";
import {parseStoryGraph,type StoryGraph} from "./story-graph.js";
export type SingleChange={kind:"outline";nodes:PlanNode[]}|{kind:"knowledge";documents:({id:string;title:string;body:string;required:boolean}&KnowledgeMeta)[]}|{kind:"entities";entities:EntityLink[]}|{kind:"constraints";constraints:Constraint[]}|{kind:"storyGraph";graph:StoryGraph}|{kind:"writingTask";title:string;goal:string;query:string};
export type Change=SingleChange|{kind:"batch";changes:SingleChange[]};
export interface Proposal {id:string;revision:number;description:string;change:Change;}
const obj=(x:unknown)=>{if(!x||typeof x!=="object"||Array.isArray(x))throw Error("Invalid proposal");return x as Record<string,unknown>;};
function str(x:unknown,max:number){if(typeof x!=="string"||!x.trim()||x.length>max)throw Error("Invalid proposal text");return x;}
function parseSingle(raw:unknown):SingleChange{
 const x=obj(raw);
 if(x.kind==="outline")return {kind:"outline",nodes:parsePlan(x.nodes)};
 if(x.kind==="entities")return {kind:"entities",entities:validateEntities(x.entities)};
 if(x.kind==="constraints")return {kind:"constraints",constraints:validateConstraints(x.constraints)};
 if(x.kind==="storyGraph")return {kind:"storyGraph",graph:parseStoryGraph(x.graph)};
 if(x.kind==="writingTask")return {kind:"writingTask",title:str(x.title,500),goal:str(x.goal,10000),query:typeof x.query==="string"?x.query.slice(0,2000):""};
 if(x.kind==="knowledge"){
  if(!Array.isArray(x.documents)||!x.documents.length||x.documents.length>30)throw Error("Invalid document proposal");
  const seen=new Set<string>();
  return {kind:"knowledge",documents:x.documents.map(raw=>{
   const d=obj(raw),id=str(d.id,200);
   if(seen.has(id)||/^(chapter:|state:|runtime-|chunk:)/.test(id)||typeof d.required!=="boolean")throw Error("Invalid proposed document");
   seen.add(id);return {id,title:str(d.title,500),body:str(d.body,30000),required:d.required,...parseKnowledgeMeta(d)};
  })};
 }
 throw Error("Unknown proposal operation");
}

export function parseChange(raw:unknown):Change{
 const x=obj(raw);if(x.kind!=="batch")return parseSingle(raw);
 if(!Array.isArray(x.changes)||!x.changes.length||x.changes.length>5)throw Error("Invalid proposal batch");
 const changes=x.changes.map(parseSingle);
 if(new Set(changes.map(c=>c.kind)).size!==changes.length||changes.some(c=>c.kind==="writingTask"))throw Error("Duplicate or invalid batch operation");
 return {kind:"batch",changes};
}

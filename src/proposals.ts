import {parsePlan,type PlanNode} from "./planner.js";
import {parseKnowledgeMeta,type KnowledgeMeta} from "./knowledge.js";
import {validateEntities,type EntityLink} from "./retrieval.js";
export type Change={kind:"outline";nodes:PlanNode[]}|{kind:"knowledge";documents:({id:string;title:string;body:string;required:boolean}&KnowledgeMeta)[]}|{kind:"entities";entities:EntityLink[]};
export interface Proposal {id:string;revision:number;description:string;change:Change;}
const obj=(x:unknown)=>{if(!x||typeof x!=="object"||Array.isArray(x))throw Error("Invalid proposal");return x as Record<string,unknown>;};
function str(x:unknown,max:number){if(typeof x!=="string"||!x.trim()||x.length>max)throw Error("Invalid proposal text");return x;}
export function parseChange(raw:unknown):Change{
 const x=obj(raw);
 if(x.kind==="outline")return {kind:"outline",nodes:parsePlan(x.nodes)};
 if(x.kind==="entities")return {kind:"entities",entities:validateEntities(x.entities)};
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

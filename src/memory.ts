import {createHash} from "node:crypto";
import type {Chapter} from "./store.js";
import type {ContextRecord} from "./context.js";
import {grams} from "./retrieval.js";
export interface MemorySummary {id:string;start:number;end:number;text:string;digest:string;}
export function digestChapters(chapters:Chapter[]){return createHash("sha256").update(JSON.stringify(chapters.map(c=>[c.number,c.title,c.body]))).digest("hex");}
export function parseMemory(raw:unknown):MemorySummary[]{
 if(!Array.isArray(raw)||raw.length>10000)throw Error("Invalid summary list");
 const ids=new Set<string>();
 return raw.map(x=>{
  if(!x||typeof x.id!=="string"||!x.id.trim()||x.id.length>100||ids.has(x.id)||!Number.isSafeInteger(x.start)||!Number.isSafeInteger(x.end)||x.start<1||x.end<x.start||x.end-x.start>49||typeof x.text!=="string"||!x.text.trim()||x.text.length>12000||typeof x.digest!=="string"||!/^[a-f0-9]{64}$/.test(x.digest))throw Error("Invalid memory summary");
  ids.add(x.id);return {id:x.id,start:x.start,end:x.end,text:x.text,digest:x.digest};
 });
}
export function memoryRecords(summaries:MemorySummary[],query:string,through:number,recent:number):ContextRecord[]{
 const terms=query.trim().split(/\s+/).filter(Boolean),q=grams(query);
 return summaries.filter(x=>x.end<=through-recent).map(x=>({x,score:terms.filter(t=>x.text.includes(t)).length*8+[...grams(x.text)].filter(g=>q.has(g)).length/Math.max(1,q.size)*16+Math.max(0,5-(through-x.end)/50)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,12).map(({x,score})=>({id:"runtime-summary:"+x.id,source:"chapters:"+x.start+"-"+x.end,text:"作者确认的历史摘要，细节以正式原文为准：\n"+x.text,required:false,score:12+score,layer:"history",reason:["approved-summary"]}));
}

import type {ContextRecord} from "./context.js";
export interface EntityLink {id:string;aliases:string[];related:string[];}
export interface RetrievalOptions {entities?:EntityLink[];chunkSize?:number;}
export function validateEntities(raw:unknown):EntityLink[]{
 if(!Array.isArray(raw)||raw.length>10000)throw Error("Invalid entity catalog");
 const ids=new Set<string>();
 const str=(x:unknown)=>typeof x==="string"&&x.trim()&&x.length<=100;
 const rows=raw.map(x=>{
  if(!x||typeof x!=="object"||!str(x.id)||ids.has(x.id)||!Array.isArray(x.aliases)||!Array.isArray(x.related)||x.aliases.length>100||x.related.length>100||!x.aliases.every(str)||!x.related.every(str))throw Error("Invalid entity entry");
  ids.add(x.id);return {id:x.id as string,aliases:[...new Set<string>(x.aliases)],related:[...new Set<string>(x.related)]};
 });
 for(const x of rows)if(x.related.some(id=>!ids.has(id)))throw Error("Unknown related entity");
 return rows;
}
export const norm=(s:string)=>s.normalize("NFKC").toLowerCase();
export function grams(s:string){
 const out=new Set<string>();
 for(const run of norm(s).match(/\p{Script=Han}+|[\p{L}\p{N}]+/gu)??[]){
  const chars=[...run];if(chars.length<2)continue;
  if(!/\p{Script=Han}/u.test(run)){out.add(run);continue;}
  for(let i=0;i<chars.length-1;i++)out.add(chars.slice(i,i+2).join(""));
 }
 return out;
}
export function expandQuery(query:string,entities:EntityLink[]=[]){
 const text=norm(query),direct=new Set<string>(),linked=new Set<string>();
 const terms=new Set(query.trim().split(/\s+/).filter(Boolean));
 for(const e of entities)if([e.id,...e.aliases].some(a=>text.includes(norm(a)))){
  direct.add(e.id);for(const id of e.related)linked.add(id);
 }
 for(const e of entities)if(direct.has(e.id)||linked.has(e.id))for(const a of [e.id,...e.aliases])terms.add(a);
 return {terms:[...terms].slice(0,150),direct:[...direct],linked:[...linked],grams:grams(query)};
}
export function splitText(text:string,size=1200):{text:string;start:number;end:number}[]{
 if(!Number.isInteger(size)||size<100)throw Error("Invalid chunk size");
 const out=[];let start=0;
 while(start<text.length){
  let end=Math.min(start+size,text.length);
  if(end<text.length){
   const nl=text.lastIndexOf("\n",end-1);
   if(nl>start+size/2)end=nl+1;
   if(/[\uD800-\uDBFF]/.test(text[end-1]))end--;
  }
  out.push({text:text.slice(start,end),start,end});start=end;
 }
 return out;
}
export function rankRecords(records:ContextRecord[],query:string,options:RetrievalOptions={}):ContextRecord[]{
 const q=expandQuery(query,options.entities);
 const result:ContextRecord[]=[];
 for(const r of records){
  if(r.required||r.id.startsWith("state:")){result.push(r);continue;}
  for(const c of splitText(r.text,options.chunkSize)){
   const text=norm(c.text),exact=q.terms.filter(t=>text.includes(norm(t)));
   const g=grams(c.text);let overlap=0;
   for(const key of q.grams)if(g.has(key))overlap++;
   const lexical=overlap/Math.max(1,q.grams.size);
   if(!exact.length&&overlap<2&&r.score<=0)continue;
   const score=exact.length*5+lexical*8+Math.min(2,Math.max(0,r.score));
   if(!exact.length&&overlap<2&&c.start!==0)continue;
   result.push({...r,id:c.start===0&&c.end===r.text.length?r.id:r.id+"@"+c.start,source:r.source+"#"+c.start+"-"+c.end,text:c.text,score,layer:r.layer??"history",reason:[...exact.map(t=>"match:"+t),...(overlap>=2?["bigram:"+overlap]:[]),...(r.score>0?["fts-or-literal"]:[])]});
  }
 }
 return result.sort((a,b)=>Number(b.required)-Number(a.required)||b.score-a.score||a.id.localeCompare(b.id));
}

export function indexTerms(text:string){return [...grams(text)].join(" ");}
export function queryTerms(query:string,entities:EntityLink[]){
 const q=expandQuery(query,entities),words=new Set<string>();
 // Entity aliases and dependencies outrank free-form goal terms.
 for(const t of q.terms.slice().reverse())for(const g of grams(t))words.add(g);
 for(const g of q.grams)words.add(g);
 return [...words].slice(0,160);
}
export function scoreChunk(text:string,query:string,entities:EntityLink[]){return scoreExpandedChunk(text,expandQuery(query,entities));}
export function scoreExpandedChunk(text:string,q:ReturnType<typeof expandQuery>){
 const n=norm(text),matches=q.terms.filter(t=>n.includes(norm(t)));
 const g=grams(text);let overlap=0;for(const token of q.grams)if(g.has(token))overlap++;
 return {score:matches.length*5+overlap/Math.max(1,q.grams.size)*8,reason:[...matches.map(t=>"match:"+t),...(overlap?["bigram:"+overlap]:[])]};
}

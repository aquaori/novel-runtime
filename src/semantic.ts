import type {ContextRecord} from "./context.js";
export interface EmbeddingProvider {readonly model:string;embed(texts:string[],signal?:AbortSignal):Promise<number[][]>;}
export function unitVector(raw:unknown):number[]{
 if(!Array.isArray(raw)||!raw.length||raw.length>8192||raw.some(x=>typeof x!=="number"||!Number.isFinite(x)))throw Error("Invalid embedding vector");
 const n=Math.hypot(...raw);if(!Number.isFinite(n)||n===0)throw Error("Invalid embedding norm");
 return raw.map(x=>x/n);
}
export function cosine(a:number[],b:number[]){if(a.length!==b.length)return -1;let v=0;for(let i=0;i<a.length;i++)v+=a[i]*b[i];return v;}
export class OllamaEmbedding implements EmbeddingProvider {
 constructor(readonly model:string,private readonly transport:typeof fetch=fetch){if(!/^[a-zA-Z0-9_.:/-]{1,100}$/.test(model)||/cloud/i.test(model))throw Error("Choose a local embedding model, not a cloud model");}
 async embed(texts:string[],signal?:AbortSignal){
  if(!texts.length||texts.length>16)throw Error("Invalid embedding batch");
  const response=await this.transport("http://127.0.0.1:11434/api/embed",{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:this.model,input:texts,truncate:false}),signal:AbortSignal.any([AbortSignal.timeout(120000),...(signal?[signal]:[])])});
  if(!response.ok)throw Error("Local embedding service HTTP "+response.status);
  const raw=await response.json() as {embeddings?:unknown[]};
  if(!Array.isArray(raw.embeddings)||raw.embeddings.length!==texts.length)throw Error("Invalid embedding response");
  const vectors=raw.embeddings.map(unitVector);
  if(vectors.some(v=>v.length!==vectors[0].length))throw Error("Embedding dimension mismatch");
  return vectors;
 }
}
export function fuseContext(lexical:ContextRecord[],semantic:ContextRecord[]):ContextRecord[]{
 const out=new Map(lexical.map(r=>[r.id,r]));
 for(const r of semantic){const old=out.get(r.id);if(old){if(!old.required)out.set(r.id,{...old,score:old.score+r.score,reason:[...new Set([...(old.reason??[]),...(r.reason??[])])]});}else out.set(r.id,r);}
 return [...out.values()];
}

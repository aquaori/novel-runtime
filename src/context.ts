import {getEncoding} from "js-tiktoken";
let encoder:ReturnType<typeof getEncoding>|undefined;
export type ContextLayer="rules"|"recent"|"state"|"history"|"outline";
export interface ContextPolicy {optionalShare:number;weights:Partial<Record<ContextLayer,number>>;}
export interface ContextRecord {
  id: string;
  text: string;
  source: string;
  required: boolean;
  score: number;
  layer?: "rules"|"recent"|"state"|"history"|"outline";
  reason?: string[];
}
export interface CompiledContext {
  text: string;
  included: string[];
  omitted: string[];
  estimatedUnits: number;
  estimatedTokens: number;
  trace: {id:string;source:string;included:boolean;score:number;chars:number;estimatedTokens:number;layer:string;reason:string[]}[];
}
// Deliberately conservative character-based budget; not a tokenizer.
// o200k_base BPE counts text tokens; server-side model framing and other encodings may differ.
export function estimateTokens(text:string):number {encoder??=getEncoding("o200k_base");return encoder.encode(text,[],[]).length; }
export function compileContext(records: readonly ContextRecord[], budget: number, tokenBudget=Infinity,policy?:ContextPolicy): CompiledContext {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new Error("Invalid budget");
  const ids = new Set<string>();
  for (const r of records) {
    if (!r.id || ids.has(r.id) || !r.source || !Number.isFinite(r.score)) throw new Error("Invalid context record");
    ids.add(r.id);
  }
  const ordered = [...records].sort((a,b) => Number(b.required)-Number(a.required) || b.score-a.score || a.id.localeCompare(b.id));
  const parts: {record:ContextRecord;part:string}[] = [], included: string[] = [], omitted: string[] = [];
  let used=0,tokens=0;
  const trace:CompiledContext["trace"]=[];
  const candidates=ordered.map(r=>{const part=JSON.stringify({id:r.id,source:r.source,text:r.text})+"\n";return {r,part,cost:[...part].length,tc:estimateTokens(part),layer:r.layer??(r.required?"rules":"history") as ContextLayer};});
  const chosen=new Set<string>(),laneChosen=new Set<string>(),duplicate=new Set<string>(),seenText=new Set<string>();
  for(const c of candidates){const key=c.r.text.trim();if(!c.r.required&&seenText.has(key))duplicate.add(c.r.id);else seenText.add(key);}
  const eligible=(c:typeof candidates[number])=>!c.r.required&&!duplicate.has(c.r.id);
  const fits=(c:typeof candidates[number],tokenLimit=tokenBudget)=>used+c.cost<=budget&&tokens+c.tc<=tokenLimit;
  function select(c:typeof candidates[number]){chosen.add(c.r.id);used+=c.cost;tokens+=c.tc;}
  for(const c of candidates.filter(c=>c.r.required)){if(!fits(c))throw Error("Required context exceeds budget: "+c.r.id);select(c);}
  if(policy){
   if(!Number.isFinite(policy.optionalShare)||policy.optionalShare<0||policy.optionalShare>1)throw Error("Invalid context policy");
   const optional=candidates.filter(eligible),limit=tokens+Math.floor(Math.max(0,Math.min(tokenBudget-tokens,budget-used))*policy.optionalShare);
   const remaining=limit-tokens,total=Object.values(policy.weights).reduce((sum,n)=>sum+(n??0),0);
   if(total<=0||Object.values(policy.weights).some(n=>!Number.isFinite(n)||n!<0))throw Error("Invalid layer weights");
   const spent=new Map<ContextLayer,number>();
   for(const c of optional){
    const share=Math.floor(remaining*(policy.weights[c.layer]??0)/total);
    if((spent.get(c.layer)??0)+c.tc<=share&&fits(c,limit)){select(c);laneChosen.add(c.r.id);spent.set(c.layer,(spent.get(c.layer)??0)+c.tc);}
   }
   for(const c of optional)if(!chosen.has(c.r.id)&&fits(c,limit))select(c);
  }else for(const c of candidates.filter(eligible))if(fits(c))select(c);
  for(const c of candidates){
    const includedFlag=chosen.has(c.r.id);
    trace.push({id:c.r.id,source:c.r.source,included:includedFlag,score:c.r.score,chars:c.cost,estimatedTokens:c.tc,layer:c.layer,reason:[...(c.r.reason??[]),...(laneChosen.has(c.r.id)?["layer-reserve"]:[]),...(!includedFlag?[duplicate.has(c.r.id)?"duplicate-content":"budget-excluded"]:[])]});
    if(includedFlag){parts.push({record:c.r,part:c.part});included.push(c.r.id);}else omitted.push(c.r.id);
  }
  const layerOrder={rules:0,outline:1,state:2,history:3,recent:4};
  parts.sort((a,b)=>layerOrder[a.record.layer??"history"]-layerOrder[b.record.layer??"history"]||(a.record.layer==="recent"&&b.record.layer==="recent"?Number(a.record.id.split(":")[1])-Number(b.record.id.split(":")[1]):0));
  return {text:parts.map(x=>x.part).join(""), included, omitted, estimatedUnits:used,estimatedTokens:tokens,trace};
}

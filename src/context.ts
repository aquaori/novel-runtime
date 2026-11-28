import {getEncoding} from "js-tiktoken";
let encoder:ReturnType<typeof getEncoding>|undefined;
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
export function compileContext(records: readonly ContextRecord[], budget: number, tokenBudget=Infinity): CompiledContext {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new Error("Invalid budget");
  const ids = new Set<string>();
  for (const r of records) {
    if (!r.id || ids.has(r.id) || !r.source || !Number.isFinite(r.score)) throw new Error("Invalid context record");
    ids.add(r.id);
  }
  const ordered = [...records].sort((a,b) => Number(b.required)-Number(a.required) || b.score-a.score || a.id.localeCompare(b.id));
  const parts: {record:ContextRecord;part:string}[] = [], included: string[] = [], omitted: string[] = [];
  let used = 0, tokens=0;
  const trace:CompiledContext['trace']=[];
  for (const r of ordered) {
    const part = JSON.stringify({id:r.id, source:r.source, text:r.text}) + "\n";
    const cost = [...part].length;
    const tc=estimateTokens(part), fits=used+cost<=budget&&tokens+tc<=tokenBudget;
    trace.push({id:r.id,source:r.source,included:fits,score:r.score,chars:cost,estimatedTokens:tc,layer:r.layer??(r.required?'rules':'history'),reason:r.reason??[]});
    if (!fits) {
      if (r.required) throw new Error("Required context exceeds budget: "+r.id);
      omitted.push(r.id); continue;
    }
    parts.push({record:r,part}); included.push(r.id); used += cost; tokens+=tc;
  }
  const layerOrder={rules:0,outline:1,state:2,history:3,recent:4};
  parts.sort((a,b)=>layerOrder[a.record.layer??"history"]-layerOrder[b.record.layer??"history"]||(a.record.layer==="recent"&&b.record.layer==="recent"?Number(a.record.id.split(":")[1])-Number(b.record.id.split(":")[1]):0));
  return {text:parts.map(x=>x.part).join(""), included, omitted, estimatedUnits:used,estimatedTokens:tokens,trace};
}

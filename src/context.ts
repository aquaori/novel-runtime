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
// UTF-8 byte heuristic, not a model tokenizer; Chinese characters generally cost more than Latin text.
export function estimateTokens(text:string):number { return Math.ceil(new TextEncoder().encode(text).length/2); }
export function compileContext(records: readonly ContextRecord[], budget: number, tokenBudget=Infinity): CompiledContext {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new Error("Invalid budget");
  const ids = new Set<string>();
  for (const r of records) {
    if (!r.id || ids.has(r.id) || !r.source || !Number.isFinite(r.score)) throw new Error("Invalid context record");
    ids.add(r.id);
  }
  const ordered = [...records].sort((a,b) => Number(b.required)-Number(a.required) || b.score-a.score || a.id.localeCompare(b.id));
  const parts: string[] = [], included: string[] = [], omitted: string[] = [];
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
    parts.push(part); included.push(r.id); used += cost; tokens+=tc;
  }
  return {text:parts.join(""), included, omitted, estimatedUnits:used,estimatedTokens:tokens,trace};
}

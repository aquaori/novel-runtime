export interface ContextRecord {
  id: string;
  text: string;
  source: string;
  required: boolean;
  score: number;
}
export interface CompiledContext {
  text: string;
  included: string[];
  omitted: string[];
  estimatedUnits: number;
}
// Deliberately conservative character-based budget; not a tokenizer.
export function compileContext(records: readonly ContextRecord[], budget: number): CompiledContext {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new Error("Invalid budget");
  const ids = new Set<string>();
  for (const r of records) {
    if (!r.id || ids.has(r.id) || !r.source || !Number.isFinite(r.score)) throw new Error("Invalid context record");
    ids.add(r.id);
  }
  const ordered = [...records].sort((a,b) => Number(b.required)-Number(a.required) || b.score-a.score || a.id.localeCompare(b.id));
  const parts: string[] = [], included: string[] = [], omitted: string[] = [];
  let used = 0;
  for (const r of ordered) {
    const part = JSON.stringify({id:r.id, source:r.source, text:r.text}) + "\n";
    const cost = [...part].length;
    if (used + cost > budget) {
      if (r.required) throw new Error("Required context exceeds budget: "+r.id);
      omitted.push(r.id); continue;
    }
    parts.push(part); included.push(r.id); used += cost;
  }
  return {text:parts.join(""), included, omitted, estimatedUnits:used};
}

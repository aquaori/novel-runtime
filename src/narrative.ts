export interface NarrativeEvent {
  id: string;
  chapter: number;
  entityId: string;
  field: string;
  value: string;
  source: { chapterId: string; quote: string };
  status: "canonical" | "draft" | "proposed" | "rejected";
}
export function projectNarrative(events: readonly NarrativeEvent[], throughChapter = Infinity) {
  const state = new Map<string, Map<string,string>>();
  const seen = new Set<string>();
  let previous = 0;
  for (const e of events) {
    if (seen.has(e.id) || !e.id || !Number.isSafeInteger(e.chapter) || e.chapter < 1 || e.chapter < previous || !e.source.chapterId || !e.source.quote || !e.entityId || !e.field) throw new Error("Invalid event: "+e.id);
    seen.add(e.id); previous=e.chapter;
    if (e.status !== "canonical" || e.chapter > throughChapter) continue;
    const entity = state.get(e.entityId) ?? new Map<string,string>();
    entity.set(e.field,e.value); state.set(e.entityId,entity);
  }
  return state;
}

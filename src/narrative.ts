export type EventKind="state"|"belief"|"foreshadowing"|"commitment"|"resource";
export const eventKinds:EventKind[]=["state","belief","foreshadowing","commitment","resource"];
export interface NarrativeEvent {
  kind?: EventKind;
  previousValue?: string;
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
    const key=eventKey(e);
    if(e.previousValue!==undefined&&entity.get(key)!==e.previousValue)throw new Error("State precondition failed: "+e.id);
    entity.set(key,e.value); state.set(e.entityId,entity);
  }
  return state;
}

// Beliefs and objective facts never overwrite each other.
export function eventKey(e:NarrativeEvent):string{
 const kind=e.kind??"state";
 if(!eventKinds.includes(kind)||!e.field.trim()||e.field.includes(":"))throw new Error("Invalid event kind or field");
 return kind==="state"?e.field:kind+":"+e.field;
}

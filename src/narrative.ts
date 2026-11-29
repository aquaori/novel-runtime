export type EventKind="state"|"belief"|"foreshadowing"|"commitment"|"resource";
export const eventKinds:EventKind[]=["state","belief","foreshadowing","commitment","resource"];
export interface NarrativeEvent {
  kind?: EventKind;
  previousValue?: string;
  observedPreviousValue?: string;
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
    const valid=(x:unknown,max:number)=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
    if (!e||seen.has(e.id)||!valid(e.id,100)||!Number.isSafeInteger(e.chapter)||e.chapter<1||e.chapter<previous||!valid(e.source?.chapterId,200)||!valid(e.source?.quote,10000)||!valid(e.entityId,200)||!valid(e.field,200)||typeof e.value!=="string"||e.value.length>10000||e.previousValue!==undefined&&(typeof e.previousValue!=="string"||e.previousValue.length>10000)||e.observedPreviousValue!==undefined&&(typeof e.observedPreviousValue!=="string"||e.observedPreviousValue.length>10000)||!["canonical","draft","proposed","rejected"].includes(e.status)||e.kind!==undefined&&!eventKinds.includes(e.kind))throw new Error("Invalid event: "+e?.id);
    seen.add(e.id); previous=e.chapter;
    if (e.status !== "canonical" || e.chapter > throughChapter) continue;
    const entity = state.get(e.entityId) ?? new Map<string,string>();
    const key=eventKey(e);
    if(e.previousValue!==undefined&&entity.get(key)!==e.previousValue)throw new Error("State precondition failed: "+e.id);
    if(e.observedPreviousValue!==undefined&&entity.has(key)&&entity.get(key)!==e.observedPreviousValue)throw new Error("Observed state conflict: "+e.id+" ("+e.entityId+"."+key+": confirmed="+JSON.stringify(entity.get(key)?.slice(0,150))+", observed="+JSON.stringify(e.observedPreviousValue.slice(0,150))+")");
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

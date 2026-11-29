import type {Candidate} from "./store.js";
import {projectNarrative,type NarrativeEvent} from "./narrative.js";
import {checkConstraints,type Constraint} from "./constraints.js";
export interface Finding {code:string; severity:"error"|"warning"; message:string;}
export function auditCandidate(candidate:Candidate,history:readonly NarrativeEvent[],min=1500,max=2500,rules:readonly Constraint[]=[]):Finding[]{
 const out:Finding[]=[];
 const {chapter,events}=candidate;
 if(candidate.length){min=candidate.length.min;max=candidate.length.max;}
 const n=(chapter.body.match(/\p{Script=Han}/gu)??[]).length;
 if(n<min||n>max)out.push({code:"length",severity:"warning",message:"汉字数 "+n+"，目标 "+min+"–"+max});
 const ids=new Set(history.map(e=>e.id));
 for(const e of events){
   if(ids.has(e.id)){out.push({code:"duplicate-event",severity:"error",message:e.id});}
   ids.add(e.id);
   if(e.status!=="draft"||e.chapter!==chapter.number||e.source.chapterId!==String(chapter.number)||!e.source.quote||!chapter.body.includes(e.source.quote)){
     out.push({code:"invalid-evidence",severity:"error",message:e.id});
   }
 }
 try {projectNarrative([...history,...events.map(e=>({...e,status:"canonical" as const}))]);for(const v of checkConstraints(history,events,rules))out.push({code:"rule:"+v.ruleId,severity:"error",message:v.message});}
 catch(e){out.push({code:"state-conflict",severity:"error",message:e instanceof Error?e.message:"State conflict"});}
 return out;
}

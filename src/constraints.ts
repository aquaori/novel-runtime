import {eventKey,projectNarrative,type NarrativeEvent} from "./narrative.js";
export type Constraint =
 | {id:string;type:"enum";entity:string;field:string;values:string[]}
 | {id:string;type:"range";entity:string;field:string;min:number;max:number}
 | {id:string;type:"transition";entity:string;field:string;from:string;to:string}
 | {id:string;type:"requires";entity:string;field:string;value:string;otherEntity:string;otherField:string;otherValue:string};
export function validateConstraints(raw:unknown):Constraint[]{
 if(!Array.isArray(raw)||raw.length>10000)throw Error("Invalid constraints");
 const seen=new Set<string>(),str=(v:unknown)=>typeof v==="string"&&v.trim().length>0&&v.length<=1000;
 return raw.map(r=>{
  if(!r||typeof r!=="object"||!str(r.id)||seen.has(r.id)||!str(r.entity)||!str(r.field))throw Error("Invalid constraint");
  seen.add(r.id);
  const base={id:r.id as string,entity:r.entity as string,field:r.field as string};
  switch(r.type){
   case "enum":if(!Array.isArray(r.values)||!r.values.length||!r.values.every(str))break;return {...base,type:"enum",values:r.values};
   case "range":if(!Number.isFinite(r.min)||!Number.isFinite(r.max)||r.min>r.max)break;return {...base,type:"range",min:r.min,max:r.max};
   case "transition":if(!str(r.from)||!str(r.to))break;return {...base,type:"transition",from:r.from,to:r.to};
   case "requires":if(!str(r.value)||!str(r.otherEntity)||!str(r.otherField)||!str(r.otherValue))break;return {...base,type:"requires",value:r.value,otherEntity:r.otherEntity,otherField:r.otherField,otherValue:r.otherValue};
  }
  throw Error("Invalid constraint "+r.id);
 });
}
export interface ConstraintViolation {ruleId:string;eventId:string;message:string;}
export function checkConstraints(history:readonly NarrativeEvent[],events:readonly NarrativeEvent[],rules:readonly Constraint[]):ConstraintViolation[]{
 const state=projectNarrative(history),out:ConstraintViolation[]=[];
 for(const e of events){
  const field=eventKey(e),previous=state.get(e.entityId)?.get(field);
  for(const r of rules){
   if(r.entity!==e.entityId||r.field!==field)continue;
   let bad=false;
   switch(r.type){
    case "enum":bad=!r.values.includes(e.value);break;
    case "range":bad=!e.value.trim()||!Number.isFinite(Number(e.value))||Number(e.value)<r.min||Number(e.value)>r.max;break;
    case "transition":bad=(previous??e.observedPreviousValue)===r.from&&e.value===r.to;break;
    case "requires":bad=e.value===r.value&&state.get(r.otherEntity)?.get(r.otherField)!==r.otherValue;break;
   }
   if(bad)out.push({ruleId:r.id,eventId:e.id,message:r.id+" violated by "+e.entityId+"."+field+" = "+e.value});
  }
  const entity=state.get(e.entityId)??new Map<string,string>();entity.set(field,e.value);state.set(e.entityId,entity);
 }
 return out;
}

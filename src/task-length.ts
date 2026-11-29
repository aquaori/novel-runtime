import type {ProjectConfig} from "./project-config.js";
export interface TaskLength {min:number;max:number;}
export function parseTaskLength(raw:unknown):TaskLength{
 if(!raw||typeof raw!=="object")throw Error("Invalid task length");
 const {min,max}=raw as TaskLength;
 if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<1||max<min||max>20000)throw Error("Invalid task length range (1–20000 Han characters)");
 return {min,max};
}
export function resolveTaskLength(goal:string,config:ProjectConfig,override?:unknown):TaskLength{
 const ranges=[...goal.matchAll(/(\d{1,5})\s*(?:[-–—~～]|至|到)\s*(\d{1,5})\s*(?:个)?(?:汉字|字)(?!符)/g)].map(m=>parseTaskLength({min:Number(m[1]),max:Number(m[2])}));
 if(ranges.length>1&&ranges.some(x=>x.min!==ranges[0].min||x.max!==ranges[0].max))throw Error("Conflicting explicit length ranges in goal");
 if(override!==undefined){
  const length=parseTaskLength(override);
  if(ranges[0]&&(length.min!==ranges[0].min||length.max!==ranges[0].max))throw Error("Task length conflicts with explicit goal range");
  return length;
 }
 if(ranges[0])return ranges[0];
 if(/短场景|一小段|短段落/.test(goal))return {min:200,max:600};
 return {min:config.minChars,max:config.maxChars};
}

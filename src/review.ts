export interface ReviewIssue {category:"continuity"|"causality"|"clarity"|"language"|"pacing";severity:"major"|"minor";quote:string;explanation:string;instruction:string;}
export interface ReviewReport {issues:ReviewIssue[];raw:string;structured:boolean;}
const categories=["continuity","causality","clarity","language","pacing"];
export function parseReview(raw:string,body:string):ReviewReport{
 try{
 const data=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g,""));
 if(!Array.isArray(data)||data.length>20)throw Error("Invalid review");
 const issues:ReviewIssue[]=data.map(x=>{
  if(!x||!categories.includes(x.category)||!["major","minor"].includes(x.severity)||typeof x.quote!=="string"||!x.quote.trim()||!body.includes(x.quote)||typeof x.explanation!=="string"||!x.explanation.trim()||typeof x.instruction!=="string"||!x.instruction.trim())throw Error("Invalid review evidence");
  return {category:x.category,severity:x.severity,quote:x.quote,explanation:x.explanation,instruction:x.instruction};
 });
 return {issues,raw,structured:true};
 }catch{return {issues:[],raw,structured:false};}
}
export interface Edit {quote:string;replacement:string;}
export function applyEdits(body:string,raw:string,allowedQuotes:string[]):string{
 const value=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g,""));
 if(!Array.isArray(value)||!value.length||value.length>20)throw Error("Invalid repair");
 const edits:{start:number;end:number;replacement:string}[]=[];
 for(const e of value){
  if(!e||typeof e.quote!=="string"||!e.quote||!allowedQuotes.includes(e.quote)||typeof e.replacement!=="string"||e.replacement.length>Math.max(500,e.quote.length*3))throw Error("Repair outside reviewed passage");
  const start=body.indexOf(e.quote);
  if(start<0||body.indexOf(e.quote,start+1)>=0)throw Error("Ambiguous repair location");
  edits.push({start,end:start+e.quote.length,replacement:e.replacement});
 }
 edits.sort((a,b)=>b.start-a.start);
 let boundary=body.length, next=body;
 for(const e of edits){if(e.end>boundary)throw Error("Overlapping repairs");next=next.slice(0,e.start)+e.replacement+next.slice(e.end);boundary=e.start;}
 if(!next.trim())throw Error("Empty revised manuscript");
 return next;
}
export const structuredReviewPrompt="审稿：只输出 JSON 数组（无问题返回 []）。每项含 category（continuity/causality/clarity/language/pacing）、severity（major/minor）、quote（逐字引用正文中待改的连续片段）、explanation（具体问题）、instruction（局部修改要求）。仅列有证据的问题，保留自然文风；不要把有意留白或角色主观认知当错误。";

export function mergeReviews(raws:string[],body:string):ReviewReport{
 const parsed=raws.map(x=>parseReview(x,body)),merged=new Map<string,ReviewIssue>();
 for(const r of parsed)for(const i of r.issues){const k=JSON.stringify([i.category,i.quote]);const old=merged.get(k);if(!old||old.severity==="minor"&&i.severity==="major")merged.set(k,i);}
 return {issues:[...merged.values()].slice(0,40),raw:raws.join("\n\n"),structured:parsed.every(x=>x.structured)};
}

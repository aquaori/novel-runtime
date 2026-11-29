import {validBranchName} from "./branch-name.js";
export interface BookArchive {format:"novel-runtime/book-v1";title:string;activeBranch:string;branches:{name:string;archive:unknown}[];}
export function parseBookArchive(raw:unknown):BookArchive{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid book archive");
 const a=raw as BookArchive;
 if(a.format!=="novel-runtime/book-v1"||typeof a.title!=="string"||!a.title.trim()||a.title.length>200||!Array.isArray(a.branches)||!a.branches.length||a.branches.length>100||typeof a.activeBranch!=="string")throw Error("Invalid book archive header");
 const seen=new Set<string>();
 for(const b of a.branches){
  if(!b||typeof b.name!=="string"||!validBranchName(b.name)||seen.has(b.name.toLowerCase())||b.name.toLowerCase()==="main"&&b.name!=="main"||!b.archive||typeof b.archive!=="object"||(b.archive as {format?:unknown}).format!=="novel-runtime/archive-v1")throw Error("Invalid or duplicate archive branch");
  seen.add(b.name.toLowerCase());
 }
 if(!a.branches.some(b=>b.name==="main")||!a.branches.some(b=>b.name===a.activeBranch))throw Error("Missing main or active branch");
 return a;
}

import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {startTask,runTask} from "../src/production.js";
import {chooseProfile,callCeiling} from "../src/adaptive.js";
test("quick workflow uses two model calls, not silent canonical approval",async()=>{
 const db=new NovelStore(":memory:");let calls=0;
 try{
 const id=startTask(db,{model:"mock",title:"一",goal:"写",query:"",scene:"daily",profile:"quick"});
 const result=await runTask(db,id,{async generate(req){calls++;return req.instructions.includes("提取本章")?"[]":"正文";}});
 assert.equal(calls,2);assert.equal(result.candidate.report?.structured,false);assert.equal(db.chapterCount(),0);
 }finally{db.close();}
});
test("deep workflow persists successful independent review when sibling fails",async()=>{
 const db=new NovelStore(":memory:");let bad=true,continuity=0,literary=0;
 try{
 const id=startTask(db,{model:"mock",title:"一",goal:"写",query:"",scene:"mystery",profile:"auto"});
 const provider={async generate(req:{instructions:string;usageTag?:string}){
 if(req.usageTag==="review-continuity"){continuity++;return "[]";}
 if(req.usageTag==="review-literary"){literary++;if(bad)throw Error("quota");return "[]";}
 return req.instructions.includes("提取本章")?"[]":"正文";
 }};
 await assert.rejects(runTask(db,id,provider),/quota/);assert.equal(continuity,1);
 bad=false;await runTask(db,id,provider);assert.equal(continuity,1);assert.equal(literary,2);
 assert.equal(chooseProfile("auto",["combat","climax"]),"deep");assert.equal(callCeiling("deep",2),9);
 }finally{db.close();}
});

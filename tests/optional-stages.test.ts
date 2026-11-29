import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {startTask,runTask} from "../src/production.js";
test("optional audit and graph are journaled separately and resume without repeated model calls",async()=>{
 const db=new NovelStore(":memory:");let calls=0,fail=true;try{
 const id=startTask(db,{model:"mock",title:"一",goal:"写",query:"",scene:"daily",profile:"quick",verifySemantics:true,extractGraph:true});
 const provider={async generate(req:{instructions:string}){calls++;if(req.instructions.includes("语义一致性核验"))return "[]";if(req.instructions.includes("叙事图谱增量")){if(fail)throw Error("quota");return "{}";}if(req.instructions.includes("提取本章"))return "[]";return "她回家。";}};
 await assert.rejects(runTask(db,id,provider),/quota/);assert.equal(calls,4);assert.ok(db.job(id)?.stages["semantic-audit"]);assert.equal(db.chapterCount(),0);
 fail=false;const r=await runTask(db,id,provider);assert.equal(calls,5);assert.ok(r.candidate.semanticAudit);assert.ok(r.candidate.graph);assert.equal(db.chapterCount(),0);db.commit("current",true,id);assert.equal(db.chapterCount(),1);
 }finally{db.close();}
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveTaskLength} from "../src/task-length.js";
import {defaultConfig} from "../src/project-config.js";
import {NovelStore} from "../src/store.js";
import {startTask,runTask} from "../src/production.js";
test("task length follows explicit range or short-scene intent; conflict is rejected",()=>{
 assert.deepEqual(resolveTaskLength("写一个短场景",defaultConfig),{min:200,max:600});
 assert.deepEqual(resolveTaskLength("正文 300–500 汉字",defaultConfig),{min:300,max:500});
 assert.deepEqual(resolveTaskLength("写完整章节",defaultConfig),{min:1800,max:2600});
 assert.throws(()=>resolveTaskLength("正文 300–500 汉字",defaultConfig,{min:1800,max:2600}),/conflicts/);
 assert.throws(()=>resolveTaskLength("300–500字，600–800字",defaultConfig),/Conflicting/);
});
test("task length is frozen into context, draft and audit",async()=>{
 const db=new NovelStore(":memory:");try{
 const id=startTask(db,{model:"mock",title:"一",query:"",goal:"写一个短场景",scene:"daily",profile:"quick",length:{min:4,max:10}});
 const r=await runTask(db,id,{async generate(req){if(req.instructions.includes("提取本章"))return "[]";assert.ok(req.context.includes("4–10"));return "她走进了屋子。";}});
 assert.deepEqual(r.candidate.length,{min:4,max:10});assert.ok(!r.findings.some(x=>x.code==="length"));assert.deepEqual(db.loadDraft("current")?.length,r.candidate.length);
 }finally{db.close();}
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {runTask,startTask} from "../src/production.js";
import {diffLines} from "../src/diff.js";
import {baseline,routeSkills} from "../src/skills.js";
test("quota failure preserves manuscript without silently approving it",async()=>{
 const db=new NovelStore(":memory:");
 try{
 const id=startTask(db,{model:"fixture",goal:"写",query:"",scene:"daily",title:"第一章"});
 let n=0;await assert.rejects(runTask(db,id,{async generate(){if(++n===1)return "plan";if(n===2)return "已经生成的正文";throw Error("quota");}}),/quota/);
 assert.equal(db.loadDraft("current"),undefined);
 assert.equal(db.recoverJob(id).body,"已经生成的正文");
 assert.equal(db.workingCopy()?.body,"已经生成的正文");
 assert.equal(db.job(id)?.status,"discarded");
 assert.equal(db.chapterCount(),0);
 }finally{db.close();}
});
test("line diff and multi-scene route preserve unrelated text",()=>{
 assert.deepEqual(diffLines("甲\n乙\n丙","甲\n丁\n丙").map(x=>[x.kind,x.text]),[["same","甲"],["remove","乙"],["add","丁"],["same","丙"]]);
 const ids=routeSkills(baseline,"audit",["combat","mystery"],1000).chosen.map(m=>m.id);
 assert.ok(ids.includes("combat-clarity")&&ids.includes("mystery-evidence"));assert.equal(new Set(ids).size,ids.length);
});

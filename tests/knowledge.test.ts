import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {exportProject,restoreProject} from "../src/project-backup.js";
test("proposed/rejected/future canon cannot leak into mandatory or lexical or semantic context",async()=>{
 const a=new NovelStore(":memory:"),b=new NovelStore(":memory:");
 try{
 for(const status of ["canonical","planned","proposed","rejected"] as const)a.putDocument(status,status,"密钥"+status,true,{status,category:"outline",effectiveChapter:0});
 a.putDocument("future","未来","未来密钥",false,{status:"canonical",category:"world",effectiveChapter:10});
 const text=a.context("密钥",2,true).map(r=>r.text).join("\n");
 assert.ok(text.includes("密钥canonical"));assert.ok(text.includes("未来规划，非已发生事实"));assert.ok(!text.includes("密钥rejected"));assert.ok(!text.includes("密钥proposed"));assert.ok(!text.includes("未来密钥"));
 await a.buildEmbeddings({model:"fixture",async embed(x){return x.map(()=>[1,0]);}});
 assert.equal((await a.semanticContext("密钥",2,{model:"fixture",async embed(x){return x.map(()=>[1,0]);}})).length,0);
 restoreProject(b,exportProject(a));assert.deepEqual(b.documents(),a.documents());
 }finally{a.close();b.close();}
});

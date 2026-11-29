import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {compileContext} from "../src/context.js";
import {targetedRevision} from "../src/targeted-revision.js";
test("large corpus cannot crowd out canonical results with rejected documents",()=>{
 const db=new NovelStore(":memory:");try{
 db.putDocument("canon","旧约","赤色铜牌秘密",false);
 for(let i=0;i<250;i++)db.putDocument("bad"+i,"废弃","赤色铜牌秘密",false,{status:"rejected",category:"world",effectiveChapter:0});
 assert.ok(db.context("赤色铜牌",2,true).some(r=>r.source.startsWith("document:canon")));
 assert.ok(!db.context("赤色铜牌",2,true).some(r=>r.source.startsWith("document:bad")));
 }finally{db.close();}
});
test("duplicate optional context is omitted without discarding required sources",()=>{
 const r=compileContext([{id:"a",source:"a",text:"相同资料",score:10,required:true},{id:"b",source:"b",text:"相同资料",score:1,required:false}],4000);
 assert.deepEqual(r.included,["a"]);assert.ok(r.trace.find(x=>x.id==="b")?.reason.includes("duplicate-content"));
});
test("one-call selection edit preserves surrounding text and refuses ambiguous selection",async()=>{
 let calls=0;const p={async generate(){calls++;return JSON.stringify([{quote:"旧句",replacement:"新句"}]);}};
 assert.equal(await targetedRevision(p,"前文旧句后文","旧句","润色",""),"前文新句后文");assert.equal(calls,1);
 await assert.rejects(targetedRevision(p,"旧句旧句","旧句","润色",""),/exactly once/);assert.equal(calls,1);
});

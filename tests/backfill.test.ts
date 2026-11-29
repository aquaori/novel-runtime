import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore,type Candidate} from "../src/store.js";
test("historical backfill does not read later chapters or mutate manuscript, verifies later history",()=>{
 const db=new NovelStore(":memory:");
 try{
 db.importChapters([{title:"一",body:"许舟拿到铜牌。"},{title:"二",body:"他去了海边。"}],true);
 const c:Candidate={chapter:db.chapter(1)!,expectedRevision:db.revision(),events:[{id:"e1",chapter:1,entityId:"许舟",field:"object",value:"铜牌",source:{chapterId:"1",quote:"拿到铜牌"},status:"draft"}]};
 assert.ok(!db.historicalContext(1).some(r=>r.text.includes("海边")));
 assert.throws(()=>db.commitBackfill(c,false),/approval/);
 db.commitBackfill(c,true);assert.equal(db.state().get("许舟")?.get("object"),"铜牌");assert.equal(db.chapter(1)?.body,"许舟拿到铜牌。");
 assert.throws(()=>db.commitBackfill({...c,expectedRevision:db.revision()},true),/already/);
 }finally{db.close();}
});

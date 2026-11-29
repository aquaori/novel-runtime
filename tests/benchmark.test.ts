import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {compileContext} from "../src/context.js";
test("long-range fixture: early promise retrieved after 100 chapters, bounded context",()=>{
 const db=new NovelStore(":memory:");
 db.putDocument("promise","第1章人物承诺","岑迟答应许舟不独自进入禁区。");
 for(let n=1;n<=100;n++){
  db.saveDraft("d",{chapter:{number:n,title:"第"+n+"章",body:"普通日常内容。".repeat(50)},events:[],expectedRevision:db.revision()});
  db.commit("d",true);
 }
 const c=compileContext(db.context("岑迟 禁区"),5000);
 assert.ok(c.included.includes("promise"));assert.ok(c.included.includes("chapter:100"));assert.ok(c.estimatedUnits<=5000);assert.ok(!c.included.includes("chapter:2"));db.close();
});

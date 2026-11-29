import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {compileContext} from "../src/context.js";
test("1000-chapter corpus retains a distant clue and restores archived canon",()=>{
 const db=new NovelStore(":memory:"),copy=new NovelStore(":memory:");try{
 const chapters=Array.from({length:1000},(_,i)=>({title:"第"+(i+1)+"章",body:i===2?"青铜钥匙藏在潮湿石井下。":"日常对话与行动。".repeat(100)+i}));
 db.importChapters(chapters,true);
 const context=compileContext(db.context("青铜钥匙 石井",2,true),10000,8000);
 assert.ok(context.text.includes("青铜钥匙藏在潮湿石井下"));
 assert.ok(context.included.includes("chapter:1000"));assert.ok(context.estimatedTokens<=8000);
 copy.restoreArchive(db.archiveRows());assert.equal(copy.chapterCount(),1000);assert.equal(copy.chapter(3)?.body,chapters[2].body);assert.equal(copy.revision(),db.revision());
 }finally{db.close();copy.close();}
});

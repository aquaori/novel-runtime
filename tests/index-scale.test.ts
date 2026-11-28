import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {compileContext} from "../src/context.js";
test("500-chapter corpus retrieves early dependency from bounded index and removes stale chunks",()=>{
 const db=new NovelStore(":memory:");
 try{
 db.setEntities([{id:"剑士",aliases:["岑迟"],related:["铜牌"]},{id:"铜牌",aliases:["旧印"],related:[]}]);
 const items=Array.from({length:500},(_,i)=>({title:"第"+(i+1)+"章",body:(i===6?"旧印必须在雨夜开启。":"普通生活细节。")+"日常内容".repeat(400)}));
 db.importChapters(items,true);
 db.putDocument("old","设定","铜牌在此处");
 let result=compileContext(db.context("岑迟",2,true),16000,16000);
 assert.ok(result.text.includes("旧印必须在雨夜开启"));assert.ok(result.included.includes("chapter:500"));assert.ok(result.trace.length<200);
 db.putDocument("old","设定","不相关内容");result=compileContext(db.context("铜牌",2,true),16000,16000);
 assert.ok(!result.text.includes("铜牌在此处"));
 assert.equal(db.chapterList().length,500);assert.equal(db.chapter(7)?.body.startsWith("旧印"),true);
 }finally{db.close();}
});

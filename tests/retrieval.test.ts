import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {compileContext} from "../src/context.js";
import {splitText,validateEntities} from "../src/retrieval.js";
test("aliases and dependency expansion retrieve an old chapter chunk",()=>{
 const db=new NovelStore(":memory:");
 try{
 db.setEntities([{id:"岑迟",aliases:["剑士"],related:["铜牌"]},{id:"铜牌",aliases:["遗物"],related:[]}]);
 db.putDocument("old","早期事件","无关内容".repeat(1000)+"\n遗物是解除封印的条件。");
 db.putDocument("rules","规则","封印必须遵循条件。",true);
 const c=compileContext(db.context("剑士准备解除封印",2,true),5000,4000);
 assert.ok(c.text.includes("遗物是解除封印的条件"));assert.ok(c.trace.some(x=>x.source.startsWith("document:old#")&&x.included));
 assert.ok(c.estimatedTokens<=4000);assert.ok(c.included.includes("rules"));
 assert.throws(()=>validateEntities([{id:"x",aliases:[],related:["missing"]}]),/Unknown/);
 }finally{db.close();}
});
test("chunk offsets preserve text and surrogate pairs",()=>{
 const text="甲".repeat(1199)+"😀"+"乙".repeat(1300);
 const chunks=splitText(text);
 assert.equal(chunks.map(c=>c.text).join(""),text);
 for(const c of chunks)assert.equal(text.slice(c.start,c.end),c.text);
});

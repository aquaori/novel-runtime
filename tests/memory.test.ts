import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {memoryRecords} from "../src/memory.js";
test("approved memory references exact chapter version and becomes stale after rewrite",()=>{
 const db=new NovelStore(":memory:");
 try{
 db.importChapters(Array.from({length:5},(_,i)=>({title:"第"+(i+1)+"章",body:"原始正文"+i})),true);
 assert.throws(()=>db.saveSummary({id:"s",start:1,end:2,text:"秘密"},db.revision(),false),/approval/);
 db.saveSummary({id:"s",start:1,end:2,text:"秘密"},db.revision(),true);
 assert.ok(db.summaryStatus()[0].valid);
 assert.equal(memoryRecords(db.summaryStatus().filter(s=>s.valid),"秘密",5,2).length,1);
 db.reviseCanon({chapter:{number:1,title:"一",body:"新的正文"},events:[],expectedRevision:db.revision()},true);
 assert.equal(db.summaryStatus()[0].valid,false);
 assert.equal(memoryRecords(db.summaryStatus().filter(s=>s.valid),"秘密",5,2).length,0);
 }finally{db.close();}
});

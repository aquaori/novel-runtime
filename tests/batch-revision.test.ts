import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore,type Candidate} from "../src/store.js";
test("multi-chapter rewrite resolves downstream preconditions atomically and archives originals",()=>{
 const db=new NovelStore(":memory:");try{
 db.importChapters([{title:"一",body:"她持剑"},{title:"二",body:"她用剑"},{title:"三",body:"她休息"}],true);
 const make=(n:number,body:string,value:string,previousValue?:string):Candidate=>({chapter:{number:n,title:n===1?"一":"二",body},expectedRevision:db.revision(),events:[{id:"e"+n,chapter:n,entityId:"她",field:"武器",value,previousValue,source:{chapterId:String(n),quote:body},status:"draft"}]});
 db.commitBackfill(make(1,"她持剑","剑"),true);db.commitBackfill(make(2,"她用剑","剑","剑"),true);
 const rev=db.revision(),a=make(1,"她持刀","刀"),b=make(2,"她用刀","刀","刀");
 assert.throws(()=>db.reviseCanon(a,true),/precondition/);
 assert.throws(()=>db.reviseBatch([a,b],rev,false),/approval/);
 assert.throws(()=>db.reviseBatch([a,{...b,events:[{...b.events[0],source:{chapterId:"2",quote:"fake"}}]}],rev,true),/evidence/);
 assert.equal(db.chapter(1)?.body,"她持剑");assert.equal(db.revision(),rev);
 db.reviseBatch([a,b],rev,true);assert.equal(db.state().get("她")?.get("武器"),"刀");assert.equal(db.canonVersions(2)[0].candidate.chapter.body,"她用剑");assert.deepEqual(db.pendingHistoryReview(),[3]);assert.equal(db.revision(),rev+1);
 }finally{db.close();}
});

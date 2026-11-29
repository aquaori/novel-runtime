import {test} from "node:test";
import assert from "node:assert/strict";
import {parseReview,applyEdits} from "../src/review.js";
import {NovelStore} from "../src/store.js";
import {runTask,startTask} from "../src/production.js";
test("review requires exact evidence, repairs cannot overwrite unrelated passages",()=>{
 const body="甲回家。乙在楼上。";
 const issue={category:"continuity",severity:"major",quote:"乙在楼上。",explanation:"位置不一致",instruction:"修正位置"};
 assert.equal(parseReview(JSON.stringify([issue]),body).structured,true);
 assert.equal(parseReview(JSON.stringify([{...issue,quote:"不存在"}]),body).structured,false);
 assert.equal(applyEdits(body,JSON.stringify([{quote:issue.quote,replacement:"乙在楼下。"}]),[issue.quote]),"甲回家。乙在楼下。");
 assert.throws(()=>applyEdits(body,JSON.stringify([{quote:"甲回家。",replacement:"甲离开。"}]),[issue.quote]),/outside/);
});
test("bounded repair keeps non-targeted text and only accepts improvement",async()=>{
 const db=new NovelStore(":memory:");
 try{
 db.setSetting("project-config",JSON.stringify({autoRevision:1}));
 const id=startTask(db,{model:"mock",goal:"write",query:"",scene:"daily",title:"one"});
 let calls=0;
 const outputs=["plan","甲回家。乙在楼上。",JSON.stringify([{category:"continuity",severity:"major",quote:"乙在楼上。",explanation:"位置",instruction:"修正"}]),JSON.stringify([{quote:"乙在楼上。",replacement:"乙在楼下。"}]),"[]","[]"];
 const r=await runTask(db,id,{async generate(){return outputs[calls++];}});
 assert.equal(r.candidate.chapter.body,"甲回家。乙在楼下。");assert.equal(calls,6);assert.equal(r.candidate.report?.issues.length,0);assert.ok(r.candidate.trace?.length);
 }finally{db.close();}
});

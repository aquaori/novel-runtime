import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {auditCandidate} from "../src/audit.js";
import type {NarrativeEvent} from "../src/narrative.js";
test("materialized state and explicit resource rule share atomic commit",()=>{
 const db=new NovelStore(":memory:");
 try{
 db.setConstraints([{id:"mana",type:"range",entity:"hero",field:"resource:mana",min:0,max:10}]);
 const event:NarrativeEvent={id:"a",chapter:1,entityId:"hero",kind:"resource",field:"mana",value:"-1",source:{chapterId:"1",quote:"耗尽"},status:"draft"};
 const c={chapter:{number:1,title:"一",body:"耗尽"},events:[event],expectedRevision:db.revision()};
 assert.ok(auditCandidate(c,[],0,100,db.constraints()).some(f=>f.code==="rule:mana"));
 db.saveDraft("current",c);assert.throws(()=>db.commit("current",true),/mana/);
 assert.equal(db.latestEvents().length,0);assert.equal(db.chapters().length,0);
 db.saveDraft("current",{...c,events:[{...event,value:"0"}]});db.commit("current",true);
 assert.equal(db.state().get("hero")?.get("resource:mana"),"0");assert.deepEqual(db.state(),db.state(1));
 }finally{db.close();}
});

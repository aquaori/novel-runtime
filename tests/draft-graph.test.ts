import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore,type Candidate} from "../src/store.js";
import {prepareDraftGraph} from "../src/graph-extraction.js";
test("draft graph remains a proposal and commits atomically with new chapter",async()=>{
 const db=new NovelStore(":memory:");try{
 const c:Candidate={chapter:{number:1,title:"一",body:"她打开门。"},events:[],expectedRevision:db.revision()};
 const result=await prepareDraftGraph(db,{async generate(){return JSON.stringify({points:[{id:"p",title:"开门",chapter:1,tick:1,actors:["她"],causes:[],quote:"打开门"}]});}},c);
 db.saveDraft("current",result);assert.equal(db.storyGraph().points.length,0);assert.throws(()=>db.commit("current",false),/approval/);
 db.commit("current",true);assert.equal(db.storyGraph().points.length,1);assert.equal(db.chapterCount(),1);
 const bad:Candidate={chapter:{number:2,title:"二",body:"她离开。"},events:[],expectedRevision:db.revision(),graph:{places:[],routes:[],points:[],revelations:[],foreshadows:[]}};
 db.saveDraft("current",bad);assert.throws(()=>db.commit("current",true),/altered/);assert.equal(db.chapterCount(),1);
 }finally{db.close();}
});

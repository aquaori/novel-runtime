import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
test("multi-operation proposal is atomic; queued writing task cannot generate or commit canon",()=>{
 const db=new NovelStore(":memory:");try{
 const change={kind:"batch",changes:[{kind:"knowledge",documents:[{id:"a",title:"设定",body:"正文",required:false,status:"proposed",category:"notes",effectiveChapter:0}]},{kind:"storyGraph",graph:{points:[{id:"p",title:"事件",chapter:1,tick:0,actors:[],causes:[],quote:"不存在"}]}}]};
 db.saveProposal("bad",{id:"bad",revision:db.revision(),description:"batch",change});assert.throws(()=>db.applyProposal("bad",true),/graph/);assert.equal(db.document("a"),undefined);assert.equal(db.proposal("bad")?.status,"pending");
 db.saveProposal("task",{id:"task",revision:db.revision(),description:"task",change:{kind:"writingTask",title:"一",goal:"写",query:""}});db.applyProposal("task",true);
 assert.equal(db.chapterCount(),0);assert.equal(db.loadDraft("current"),undefined);assert.ok(db.getSetting("copilot-writing-task")?.includes("写"));
 }finally{db.close();}
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {NovelStore} from "../src/store.js";
import type {NarrativeEvent} from "../src/narrative.js";
test("beliefs are isolated; active foreshadowing recalled; fork replays prefix",()=>{
 const root=mkdtempSync(join(tmpdir(),"novel-fork-")),src=join(root,"main.db"),dst=join(root,"branch.db");
 const store=new NovelStore(src);
 try{
  const e:NarrativeEvent={id:"e1",chapter:1,entityId:"许舟",field:"身份",value:"普通学生",status:"draft",source:{chapterId:"1",quote:"学生"}};
  store.saveDraft("a",{chapter:{number:1,title:"一",body:"许舟是学生。他相信岑迟是老师。铜牌有异样。"},expectedRevision:store.revision(),events:[e,{...e,id:"e2",kind:"belief",value:"岑迟是老师",source:{chapterId:"1",quote:"相信岑迟是老师"}},{...e,id:"e3",kind:"foreshadowing",field:"铜牌",value:"unresolved",source:{chapterId:"1",quote:"铜牌有异样"}}]});store.commit("a",true);
  assert.equal(store.state().get("许舟")?.get("身份"),"普通学生");
  assert.equal(store.state().get("许舟")?.get("belief:身份"),"岑迟是老师");
  assert.ok(store.context("").some(r=>r.id==="state:e3"));
  store.saveDraft("a",{chapter:{number:2,title:"二",body:"许舟转学。"},expectedRevision:store.revision(),events:[{...e,id:"e4",chapter:2,value:"转校学生",previousValue:"普通学生",source:{chapterId:"2",quote:"转学"}}]});store.commit("a",true);
  store.fork(dst,1);const branch=new NovelStore(dst);assert.equal(branch.chapters().length,1);assert.equal(branch.state().get("许舟")?.get("身份"),"普通学生");assert.equal(store.state().get("许舟")?.get("身份"),"转校学生");branch.close();
 }finally{store.close();rmSync(root,{recursive:true,force:true});}
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {exportProject,restoreProject,parseBackup} from "../src/project-backup.js";
test("portable backup round-trip preserves canon and knowledge, excludes drafts and settings",()=>{
 const a=new NovelStore(":memory:"),b=new NovelStore(":memory:");
 try{
  a.putDocument("world","设定","城市在天幕下",true);
  a.setSetting("secret","not portable");
  a.saveDraft("current",{chapter:{number:1,title:"第一章",body:"许舟拿起了剑。"},events:[{id:"e1",chapter:1,entityId:"许舟",field:"weapon",value:"剑",source:{chapterId:"1",quote:"拿起了剑"},status:"draft"}],expectedRevision:a.revision()});a.commit("current",true);
  a.saveDraft("current",{chapter:{number:2,title:"草稿",body:"draft"},events:[],expectedRevision:a.revision()});
  const p=JSON.parse(JSON.stringify(exportProject(a)));restoreProject(b,p);
  assert.deepEqual(exportProject(b),p);assert.equal(b.getSetting("secret"),undefined);assert.equal(b.loadDraft("current"),undefined);
  assert.throws(()=>restoreProject(b,p),/empty store/);
  p.events[0].source.quote="假证据";assert.throws(()=>parseBackup(p),/evidence/);
 }finally{a.close();b.close();}
});

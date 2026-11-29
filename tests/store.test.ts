import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore,type Candidate} from "../src/store.js";
import {auditCandidate} from "../src/audit.js";
import {baseline,routeSkills} from "../src/skills.js";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
function sample(rev:number):Candidate{return {expectedRevision:rev,chapter:{number:1,title:"一",body:"岑迟回到家。"},events:[{id:"e1",chapter:1,entityId:"cenci",field:"location",value:"home",status:"draft",source:{chapterId:"1",quote:"回到家"}}]};}
test("durable approval, retrieval, and state replay",()=>{
 const dir=mkdtempSync(join(tmpdir(),"novel-"));const path=join(dir,"novel.sqlite");
 try{let db=new NovelStore(path);
 db.putDocument("rule","世界规则","岑迟不能飞行",true);
 db.saveDraft("a",sample(db.revision()));
 assert.throws(()=>db.commit("a",false),/approval/);
 assert.equal(db.chapters().length,0);db.close();
 db=new NovelStore(path);db.commit("a",true);
 assert.equal(db.state().get("cenci")?.get("location"),"home");
 assert.ok(db.context("岑迟").some(r=>r.id==="chapter:1"));assert.ok(db.context("岑迟").some(r=>r.id==="rule"));db.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("stale and unsupported events cannot commit",()=>{
 const db=new NovelStore(":memory:");
 const c=sample(db.revision());db.saveDraft("a",c);db.putDocument("x","设定","内容");
 assert.throws(()=>db.commit("a",true),/Stale/);
 c.expectedRevision=db.revision();c.events[0].source.quote="不存在";
 db.saveDraft("a",c);assert.throws(()=>db.commit("a",true),/evidence/);
 assert.equal(db.chapters().length,0);assert.equal(db.events().length,0);assert.ok(auditCandidate(c,[]).some(f=>f.severity==="error"));db.close();
});
test("GPT writing stage does not load audit modules",()=>{
 assert.equal(routeSkills(baseline,"write","combat",1000).chosen.length,0);
 assert.deepEqual(routeSkills(baseline,"audit","combat",1000).chosen.map(m=>m.id),["language-audit","combat-clarity"]);
});
test("direct chapter save commits the edited candidate atomically",()=>{
 const db=new NovelStore(":memory:");
 try{
  const draft=sample(db.revision());
  db.saveDraft("current",draft);
  const invalid={...draft,chapter:{...draft.chapter,body:"岑迟去了码头。"}};
  assert.throws(()=>db.commit("current",false,undefined,invalid),/approval/);
  assert.throws(()=>db.commit("current",true,undefined,invalid),/evidence/);
  assert.deepEqual(db.loadDraft("current"),draft);
  assert.equal(db.chapters().length,0);
  const edited={...draft,chapter:{...draft.chapter,body:"岑迟推开院门，回到家。"}};
  db.commit("current",true,undefined,edited);
  assert.deepEqual(db.chapter(1),edited.chapter);
  assert.equal(db.loadDraft("current"),undefined);
  db.commit("current",true,undefined,{
   expectedRevision:db.revision(),chapter:{number:2,title:"二",body:"雨停了。"},events:[],
  });
  db.reviseCanon({...edited,expectedRevision:db.revision(),chapter:{...edited.chapter,title:"归家"}},true,true);
  assert.deepEqual(db.pendingHistoryReview(),[]);
  assert.equal(db.canonVersions(1)[0]?.candidate.chapter.title,"一");
 }finally{db.close();}
});

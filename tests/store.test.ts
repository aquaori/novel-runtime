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

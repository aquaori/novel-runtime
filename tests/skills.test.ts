import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {importNovelSkill,modulesForChapter,importDeepReference} from "../src/skill-import.js";
import {routeSkills} from "../src/skills.js";
test("all execution modules imported, chapter/scene routes and strict writing",()=>{
 const root=mkdtempSync(join(tmpdir(),"skill-"));
 try{
  const refs=join(root,"references");mkdirSync(refs);mkdirSync(join(refs,"library"));
  writeFileSync(join(root,"SKILL.md"),"---\nname: novel-writing\n---");
  for(const id of ["A",...Array.from({length:18},(_,i)=>String(i).padStart(2,"0"))])writeFileSync(join(refs,id+"-test.md"),id+" 内容");
  const modules=importNovelSkill(root,true);
  assert.equal(modules.length,19);
  const chosen=routeSkills(modulesForChapter(modules,2),"plan","strategy",1000).chosen.map(m=>m.id);
  assert.ok(chosen.includes("00"));assert.ok(chosen.includes("01"));assert.ok(chosen.includes("08"));assert.ok(!chosen.includes("02"));
  assert.ok(routeSkills(modules,"write","combat",1000).chosen.some(m=>m.id==="A"));
  const deep=join(refs,"library","test.md");writeFileSync(deep,"reference");
  assert.ok(importDeepReference(root,deep).id.startsWith("deep:"));
  assert.throws(()=>importDeepReference(root,join(root,"SKILL.md")),/inside/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

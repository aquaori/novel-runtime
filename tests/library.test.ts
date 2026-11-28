import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {ProjectLibrary,parseVolumes,parseImportedChapter} from "../src/library.js";
import {NovelStore} from "../src/store.js";
test("independent projects, explicit atomic chapter imports and volume ordering",()=>{
 const root=mkdtempSync(join(tmpdir(),"novels-"));
 const library=new ProjectLibrary(root);const a=library.create(),b=library.create();
 const x=new NovelStore(join(library.path(a),"novel.sqlite")),y=new NovelStore(join(library.path(b),"novel.sqlite"));
 try{
 assert.throws(()=>library.path("../secret"),/Invalid/);
 assert.throws(()=>x.importChapters([{title:"one",body:"正文"},{title:"bad",body:""}],true),/Invalid/);
 assert.equal(x.chapterCount(),0);
 x.importChapters([parseImportedChapter("one","# 第一章\n\n正文")],true);
 assert.equal(x.chapters()[0].title,"第一章");assert.equal(y.chapterCount(),0);
 x.setVolumes([{title:"卷一",startChapter:1},{title:"卷二",startChapter:10}]);
 assert.throws(()=>parseVolumes([{title:"bad",startChapter:2}]),/ascending/);
 assert.equal(x.volumes().length,2);
 }finally{x.close();y.close();rmSync(root,{recursive:true,force:true});}
});
test("working copy is separate from audited candidate and bounded draft versions",()=>{
 const db=new NovelStore(":memory:");
 try{
 db.saveWorkingCopy("一","手稿",1);assert.equal(db.loadDraft("current"),undefined);
 const c={chapter:{number:1,title:"一",body:"验收稿"},events:[],expectedRevision:db.revision()};
 db.saveDraft("current",c);assert.equal(db.workingCopy(),undefined);
 db.saveWorkingCopy("一","改过的稿",1);assert.equal(db.loadDraft("current")?.chapter.body,"验收稿");
 db.saveDraft("current",{...c,chapter:{...c.chapter,body:"修改稿"}});assert.equal(db.versions(1).length,2);
 db.commit("current",true);assert.equal(db.workingCopy(),undefined);assert.equal(db.versions(1).length,2);
 }finally{db.close();}
});

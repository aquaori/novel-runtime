import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
test("branch archive preserves exact revision, drafts, jobs and author history without credentials",()=>{
 const source=new NovelStore(":memory:"),dest=new NovelStore(":memory:");try{
 source.importChapters([{title:"一",body:"她回家。"}],true);
 source.appendCopilot("user","讨论剧情");source.appendCopilot("assistant","建议");
 source.beginJob("job",{model:"mock"},true);source.stage("job","write",{chapter:{number:2,title:"二",body:"灯亮了。"}});source.setJobStatus("job","failed");
 source.saveWorkingCopy("二","工作稿",2);source.setSetting("credentials","not-exported");
 const raw=source.archiveRows();assert.ok(!JSON.stringify(raw).includes("not-exported"));dest.restoreArchive(raw);
 assert.deepEqual(dest.archiveRows(),raw);assert.equal(dest.revision(),source.revision());assert.equal(dest.workingCopy()?.body,"工作稿");assert.equal(dest.job("job")?.status,"failed");
 }finally{source.close();dest.close();}
});
test("archive rejects unknown settings and rolls back all inserts",()=>{
 const source=new NovelStore(":memory:"),dest=new NovelStore(":memory:");try{
 source.importChapters([{title:"一",body:"正文"}],true);const raw=source.archiveRows();raw.rows.settings.push({key:"credentials",value:"bad"});
 assert.throws(()=>dest.restoreArchive(raw),/Forbidden/);assert.equal(dest.chapterCount(),0);assert.equal(dest.revision(),0);
 }finally{source.close();dest.close();}
});

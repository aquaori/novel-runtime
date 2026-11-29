import {test} from "node:test";
import assert from "node:assert/strict";
import {parseBookArchive} from "../src/book-archive.js";
import {NovelStore} from "../src/store.js";
test("book archive requires main, refuses path traversal and Windows case collisions",()=>{
 const archive={format:"novel-runtime/archive-v1",revision:0,rows:{}};
 const a={format:"novel-runtime/book-v1",title:"书",activeBranch:"main",branches:[{name:"main",archive}]};
 assert.equal(parseBookArchive(a).title,"书");
 assert.throws(()=>parseBookArchive({...a,branches:[...a.branches,{name:"../x",archive}]}),/branch/);
 assert.throws(()=>parseBookArchive({...a,branches:[...a.branches,{name:"MAIN",archive}]}),/branch/);
});
test("latest batch rollback restores prior text and preserves another revision",()=>{
 const db=new NovelStore(":memory:");try{
 db.importChapters([{title:"一",body:"旧文"},{title:"二",body:"旧文二"}],true);
 const r=db.revision();db.reviseBatch([{chapter:{number:1,title:"一",body:"新文"},events:[],expectedRevision:r},{chapter:{number:2,title:"二",body:"新文二"},events:[],expectedRevision:r}],r,true);
 const h=db.revisionBatches()[0];db.restoreRevisionBatch(h.id,db.revision(),true);
 assert.equal(db.chapter(1)?.body,"旧文");assert.equal(db.chapter(2)?.body,"旧文二");assert.equal(db.revisionBatches().length,2);
 const copy=new NovelStore(":memory:");try{copy.restoreArchive(db.archiveRows());assert.deepEqual(copy.revisionBatches(),db.revisionBatches());}finally{copy.close();}
 }finally{db.close();}
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore,type Candidate} from "../src/store.js";
import {startTask} from "../src/production.js";
test("historical rewrite archives old text and requires downstream review; failed replay rolls back",()=>{
 const db=new NovelStore(":memory:");
 try{
 db.importChapters([{title:"一",body:"他拿了剑。"},{title:"二",body:"他带着剑回家。"}],true);
 const c:Candidate={chapter:db.chapter(1)!,events:[{id:"e",chapter:1,entityId:"hero",field:"weapon",value:"剑",source:{chapterId:"1",quote:"拿了剑"},status:"draft"}],expectedRevision:db.revision()};
 db.commitBackfill(c,true);
 db.commitBackfill({chapter:db.chapter(2)!,events:[{...c.events[0],id:"e2",chapter:2,previousValue:"剑",source:{chapterId:"2",quote:"带着剑"}}],expectedRevision:db.revision()},true);
 const revised={chapter:{...c.chapter,body:"他拿了刀。"},events:[{...c.events[0],id:"new",value:"刀",source:{chapterId:"1",quote:"拿了刀"}}],expectedRevision:db.revision()};
 assert.throws(()=>db.reviseCanon(revised,true),/precondition/);assert.equal(db.chapter(1)?.body,c.chapter.body);assert.equal(db.canonVersions(1).length,0);
 const good={...revised,chapter:{...c.chapter,body:"他拿了剑。天亮了。"},events:[c.events[0]]};
 assert.throws(()=>db.reviseCanon(good,false),/approval/);
 db.reviseCanon(good,true);assert.deepEqual(db.pendingHistoryReview(),[2]);assert.equal(db.canonVersions(1)[0].candidate.chapter.body,c.chapter.body);
 assert.throws(()=>startTask(db,{model:"mock",goal:"write",query:"",scene:"daily",title:"三"}),/review/i);
 db.acknowledgeHistory(2,db.revision(),true);
 assert.equal(db.pendingHistoryReview().length,0);
 }finally{db.close();}
});

import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {startTask,runTask} from "../src/production.js";
import type {ModelProvider} from "../src/provider.js";
test("failed model stage resumes without repeating saved plan and draft",async()=>{
 const db=new NovelStore(":memory:");let calls=0;
 const p:ModelProvider={async generate(){calls++;if(calls===1)return "plan";if(calls===2)return "她推开门。";if(calls===3)throw new Error("offline");if(calls===4)return "review";return "[]";}};
 const id=startTask(db,{model:"mock",goal:"write",query:"",scene:"daily",title:"one"});
 await assert.rejects(runTask(db,id,p),/offline/);
 assert.deepEqual(Object.keys(db.job(id)!.stages),["context","plan","write"]);
 const r=await runTask(db,id,p);assert.equal(calls,5);assert.equal(r.candidate.chapter.body,"她推开门。");assert.equal(db.chapters().length,0);
 db.commit("current",true,id);assert.equal(db.chapters().length,1);assert.equal(db.job(id)?.status,"committed");db.close();
});

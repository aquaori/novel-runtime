import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {NovelStore} from "../src/store.js";
test("legacy schema upgrades without rewriting canon and indexes old documents",()=>{
 const dir=mkdtempSync(join(tmpdir(),"legacy-novel-")),file=join(dir,"novel.sqlite");
 const old=new DatabaseSync(file);
 old.exec("CREATE TABLE chapters(number INTEGER PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,digest TEXT NOT NULL);CREATE TABLE documents(id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,required INTEGER NOT NULL);INSERT INTO chapters VALUES(1,'旧章','早期铜牌','old');INSERT INTO documents VALUES('world','设定','世界天幕',1);");old.close();
 const db=new NovelStore(file);
 try{assert.equal(db.chapter(1)?.body,"早期铜牌");assert.equal(db.document("world")?.status,"canonical");assert.ok(db.context("铜牌",2,true).some(r=>r.text.includes("铜牌")));assert.deepEqual(db.plan(),[]);assert.deepEqual(db.storyGraph().points,[]);}finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

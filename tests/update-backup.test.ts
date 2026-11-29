import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,writeFileSync,mkdirSync,existsSync,rmSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {snapshotProjects,parseWorkspace} from "../src/update-backup.js";
test("pre-update backup snapshots live WAL and branches without credential files",async()=>{
 const root=mkdtempSync(join(tmpdir(),"nr-backup-"));let db:DatabaseSync|undefined;
 try{
 mkdirSync(join(root,"branches"));db=new DatabaseSync(join(root,"novel.sqlite"));db.exec("PRAGMA journal_mode=WAL; CREATE TABLE manuscript(body TEXT); INSERT INTO manuscript VALUES('unsaved-to-main-file');");
 const branch=new DatabaseSync(join(root,"branches","alternate.sqlite"));branch.exec("CREATE TABLE state(v TEXT); INSERT INTO state VALUES('branch');");branch.close();
 writeFileSync(join(root,"credentials.enc"),"secret");const dest=(await snapshotProjects(root,"1.0.0-rc.3","1.0.0-rc.4",{project:"legacy",branch:"alternate"}))!;
 assert.ok(!existsSync(join(dest,"credentials.enc")));assert.equal(JSON.parse(readFileSync(join(dest,"backup.json"),"utf8")).files.length,2);
 const copy=new DatabaseSync(join(dest,"novel.sqlite"),{readOnly:true});assert.equal(copy.prepare("SELECT body FROM manuscript").get()?.body,"unsaved-to-main-file");copy.close();
 assert.ok(existsSync(join(dest,"branches","alternate.sqlite")));assert.throws(()=>parseWorkspace({project:"../",branch:"main"}),/workspace/);
 }finally{db?.close();rmSync(root,{recursive:true,force:true});}
});
test("empty library does not create an unnecessary snapshot",async()=>{const root=mkdtempSync(join(tmpdir(),"nr-empty-"));try{assert.equal(await snapshotProjects(root,"old","new",{project:"legacy",branch:"main"}),undefined);}finally{rmSync(root,{recursive:true,force:true});}});

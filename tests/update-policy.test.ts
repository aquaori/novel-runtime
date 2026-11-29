import {test} from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {chooseRelease,compareVersions,verifiedManifest,verifyUpdateMetadata,verifyInstaller,manifestDigest} from "../src/update-policy.js";
test("release channels select newest eligible version and never downgrade",()=>{
 const releases=["1.0.0-rc.3","1.0.0-rc.10","1.0.0","1.1.0-beta.2"].map(v=>({tag_name:"v"+v,prerelease:v.includes("-"),draft:false}));
 releases.push({tag_name:"v99.0.0",prerelease:false,draft:true});
 assert.equal(compareVersions("1.0.0-rc.10","1.0.0-rc.3"),1);
 assert.equal(chooseRelease(releases,"1.0.0-rc.4","stable"),"1.0.0");
 assert.equal(chooseRelease(releases,"1.0.0-rc.4","preview"),"1.1.0-beta.2");
 assert.equal(chooseRelease(releases,"2.0.0","preview"),undefined);
});
test("manifest, metadata and installer are independently verified; tampering fails",async()=>{
 const {publicKey,privateKey}=generateKeyPairSync("ed25519"),pem=publicKey.export({type:"spki",format:"pem"}).toString();
 const file=Buffer.from("synthetic installer"),version="1.0.0-rc.5",name="Novel-Runtime-Setup-"+version+".exe";
 const bytes=Buffer.from(JSON.stringify({schema:1,repository:"aquaori/novel-runtime",version,channel:"preview",file:name,size:file.length,sha512:manifestDigest(file),metadataSha512:manifestDigest(Buffer.from("yaml"))}));
 const sig=sign(null,bytes,privateKey),m=verifiedManifest(bytes,sig,pem,version,"1.0.0-rc.4","preview");
 assert.throws(()=>verifiedManifest(Buffer.concat([bytes,Buffer.from(" ")]),sig,pem,version,"1.0.0-rc.4","preview"),/signature/);
 assert.throws(()=>verifiedManifest(bytes,sig,pem,version,"1.0.0-rc.6","preview"),/manifest/);
 assert.throws(()=>verifiedManifest(bytes,sig,pem,version,"1.0.0-rc.4","stable"),/manifest/);
 assert.throws(()=>verifiedManifest(bytes,sig,"",version,"1.0.0-rc.4","preview"),/signature/);
 const metadata={version,files:[{url:name,sha512:m.sha512,size:m.size}]};verifyUpdateMetadata(m,metadata);
 assert.throws(()=>verifyUpdateMetadata(m,{...metadata,files:[{...metadata.files[0],url:"https://malicious.example/x.exe"}]}),/metadata/);
 assert.throws(()=>verifyUpdateMetadata(m,{...metadata,packages:{x64:{}}}),/metadata/);
 const dir=mkdtempSync(join(tmpdir(),"update-check-"));try{const path=join(dir,name);writeFileSync(path,file);await verifyInstaller(path,m);writeFileSync(path,Buffer.alloc(file.length));await assert.rejects(verifyInstaller(path,m),/integrity/);}finally{rmSync(dir,{recursive:true,force:true});}
});

import {chooseRelease,parseVersion,releaseBase,verifiedManifest,verifyUpdateMetadata,verifyInstaller,manifestDigest,updateRepository,type UpdateManifest,type UpdateChannel,type UpdateStatus} from "./update-policy.js";
export interface UpdatePorts {
 read(url:string,limit:number):Promise<Buffer>;
 checkMetadata(base:string,oldBase:string):Promise<unknown>;
 download():Promise<string[]>;
 install():void;
 saveChannel(channel:UpdateChannel):void;
 notify(status:UpdateStatus):void;
 unlock():void;
}
function message(e:unknown){return e instanceof Error?e.message.slice(0,300):"Update failed";}
export class UpdateRuntime {
 private status:UpdateStatus;
 private manifest?:UpdateManifest;private file?:string;private enabled=false;
 constructor(version:string,channel:UpdateChannel,private publicKey:string,private io:UpdatePorts,disabledReason?:string){
  parseVersion(version);
  this.status={phase:disabledReason||!publicKey.trim()?"disabled":"idle",version,channel,message:disabledReason||(!publicKey.trim()?"此构建未配置可信更新公钥，请安装签名发布版":undefined)};
  this.enabled=this.status.phase==="idle";
 }
 progress(percent:number){if(this.status.phase==="downloading"&&Number.isFinite(percent))this.set({percent:Math.max(0,Math.min(100,percent))});}
 installerError(e:unknown){if(this.status.phase==="installing"){this.fail(e);this.io.unlock();}}
 get(){return {...this.status};}
 private set(change:Partial<UpdateStatus>){this.status={...this.status,...change};this.io.notify(this.get());return this.get();}
 private fail(e:unknown){this.manifest=undefined;this.file=undefined;return this.set({phase:"error",message:message(e),percent:undefined,target:undefined});}
 private active(){return ["checking","downloading","installing"].includes(this.status.phase);}
 channel(value:unknown){if(value!=="stable"&&value!=="preview")throw Error("Invalid update channel");if(!this.enabled||this.active())throw Error("Update operation unavailable");this.io.saveChannel(value);this.manifest=undefined;this.file=undefined;this.set({phase:"idle",channel:value,target:undefined,percent:undefined,message:undefined});return this.check();}
 async check(){
  if(!this.enabled||this.active()||this.status.phase==="ready"||this.status.phase==="available")return this.get();
  this.set({phase:"checking",message:undefined,target:undefined,percent:undefined});this.manifest=undefined;this.file=undefined;
  try{
   const current=this.status.version,channel=this.status.channel;
   const list=JSON.parse((await this.io.read("https://api.github.com/repos/"+updateRepository+"/releases?per_page=100",2*1024*1024)).toString("utf8"));
   const version=chooseRelease(list,current,channel);if(!version)return this.set({phase:"current"});
   const base=releaseBase(version),bytes=await this.io.read(base+"update-manifest.json",16384),sig=await this.io.read(base+"update-manifest.sig",64);
   const manifest=verifiedManifest(bytes,sig,this.publicKey,version,current,channel);
   const metadata=await this.io.read(base+"latest.yml",65536);if(manifestDigest(metadata)!==manifest.metadataSha512)throw Error("Update metadata signature digest mismatch");
   const metadataInfo=await this.io.checkMetadata(base,releaseBase(current));
   verifyUpdateMetadata(manifest,metadataInfo);
   this.manifest=manifest;return this.set({phase:"available",target:version});
  }catch(e){return this.fail(e);}
 }
 async download(){
  if(!this.enabled||this.status.phase!=="available"||!this.manifest)throw Error("No verified update available");
  const m=this.manifest;this.set({phase:"downloading",percent:0,message:undefined});
  try{
   const paths=await this.io.download();if(paths.length!==1)throw Error("Unexpected update package count");
   await verifyInstaller(paths[0],m);this.file=paths[0];return this.set({phase:"ready",percent:100});
  }catch(e){return this.fail(e);}
 }
 async install(backup:()=>Promise<string|undefined>){
  if(!this.enabled||this.status.phase!=="ready"||!this.manifest||!this.file)throw Error("No verified installer");
  this.set({phase:"installing",message:undefined});
  try{
   await verifyInstaller(this.file,this.manifest);
   const path=await backup();this.set({backup:path});
   await verifyInstaller(this.file,this.manifest);
   // No auto-install on unrelated exits. Explicit install after data backup and save.
   this.io.install();return this.get();
  }catch(e){this.io.unlock();return this.fail(e);}
 }
}

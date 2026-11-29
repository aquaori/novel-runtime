import {app} from "electron";
import updater from "electron-updater";
import {readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {chooseRelease,parseVersion,releaseBase,verifiedManifest,verifyUpdateMetadata,verifyInstaller,manifestDigest,updateRepository,type UpdateManifest,type UpdateChannel,type UpdateStatus} from "../src/update-policy.js";
import {atomicText} from "../src/update-backup.js";
const {autoUpdater}=updater;
function message(e:unknown){return e instanceof Error?e.message.slice(0,300):"Update failed";}
async function bounded(url:string,limit:number):Promise<Buffer>{
 const response=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{"User-Agent":"Novel-Runtime-Updater","Accept":"application/octet-stream"}});
 const final=new URL(response.url);
 if(!response.ok||final.protocol!=="https:"||!["api.github.com","github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"].includes(final.hostname)||!response.body)throw Error("Update service HTTP "+response.status);
 const reader=response.body.getReader(),parts:Buffer[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error("Update response too large");parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return Buffer.concat(parts);
}
export class UpdateManager {
 private status:UpdateStatus;
 private manifest?:UpdateManifest;private file?:string;private publicKey="";private timer?:ReturnType<typeof setInterval>;private first?:ReturnType<typeof setTimeout>;private enabled=false;
 constructor(private root:string,trustPath:string,demo:boolean,private notify:(s:UpdateStatus)=>void,private unlock:()=>void){
  const version=app.getVersion(),defaultChannel=parseVersion(version).preview?"preview":"stable";let channel:UpdateChannel=defaultChannel;
  try{const value=JSON.parse(readFileSync(join(root,"update-settings.json"),"utf8"));if(value.channel==="stable"||value.channel==="preview")channel=value.channel;}catch{}
  this.status={phase:"disabled",version,channel};
  if(demo||!app.isPackaged||process.platform!=="win32"||process.arch!=="x64"||process.env.PORTABLE_EXECUTABLE_FILE||!existsSync(join(process.resourcesPath,"app-update.yml"))){this.status.message="仅正式 Windows NSIS 安装版支持自动更新";return;}
  try{this.publicKey=JSON.parse(readFileSync(trustPath,"utf8")).publicKey??"";}catch{}
  if(!this.publicKey.trim()){this.status.message="此构建未配置可信更新公钥，请安装签名发布版";return;}
  this.enabled=true;this.status.phase="idle";
  autoUpdater.autoDownload=false;autoUpdater.autoInstallOnAppQuit=false;autoUpdater.allowPrerelease=true;autoUpdater.allowDowngrade=false;autoUpdater.disableWebInstaller=true;
  autoUpdater.logger=null;
  autoUpdater.on("download-progress",p=>{if(this.status.phase==="downloading")this.set({percent:Math.max(0,Math.min(100,p.percent))});});
  autoUpdater.on("error",e=>{if(this.status.phase==="installing"){this.fail(e);this.unlock();}});
  this.first=setTimeout(()=>void this.check(),10000);this.timer=setInterval(()=>void this.check(),30*60*1000);this.first.unref();this.timer.unref();
 }
 get(){return {...this.status};}
 private set(change:Partial<UpdateStatus>){this.status={...this.status,...change};this.notify(this.get());return this.get();}
 private fail(e:unknown){this.manifest=undefined;this.file=undefined;return this.set({phase:"error",message:message(e),percent:undefined,target:undefined});}
 private active(){return ["checking","downloading","installing"].includes(this.status.phase);}
 channel(value:unknown){if(value!=="stable"&&value!=="preview")throw Error("Invalid update channel");if(!this.enabled||this.active())throw Error("Update operation unavailable");atomicText(join(this.root,"update-settings.json"),JSON.stringify({channel:value}));this.manifest=undefined;this.file=undefined;this.set({phase:"idle",channel:value,target:undefined,percent:undefined,message:undefined});return this.check();}
 async check(){
  if(!this.enabled||this.active()||this.status.phase==="ready"||this.status.phase==="available")return this.get();
  this.set({phase:"checking",message:undefined,target:undefined,percent:undefined});this.manifest=undefined;this.file=undefined;
  try{
   const current=this.status.version,channel=this.status.channel;
   const list=JSON.parse((await bounded("https://api.github.com/repos/"+updateRepository+"/releases?per_page=100",2*1024*1024)).toString("utf8"));
   const version=chooseRelease(list,current,channel);if(!version)return this.set({phase:"current"});
   const base=releaseBase(version),bytes=await bounded(base+"update-manifest.json",16384),sig=await bounded(base+"update-manifest.sig",64);
   const manifest=verifiedManifest(bytes,sig,this.publicKey,version,current,channel);
   const metadata=await bounded(base+"latest.yml",65536);if(manifestDigest(metadata)!==manifest.metadataSha512)throw Error("Update metadata signature digest mismatch");
   autoUpdater.setFeedURL({provider:"generic",url:base,channel:"latest"});autoUpdater.channel="latest";autoUpdater.allowDowngrade=false;autoUpdater.allowPrerelease=true;
   autoUpdater.previousBlockmapBaseUrlOverride=releaseBase(current);
   const result=await autoUpdater.checkForUpdates();if(!result)throw Error("Update provider unavailable");
   verifyUpdateMetadata(manifest,result.updateInfo);
   this.manifest=manifest;return this.set({phase:"available",target:version});
  }catch(e){return this.fail(e);}
 }
 async download(){
  if(!this.enabled||this.status.phase!=="available"||!this.manifest)throw Error("No verified update available");
  const m=this.manifest;this.set({phase:"downloading",percent:0,message:undefined});
  try{
   const paths=await autoUpdater.downloadUpdate();if(paths.length!==1)throw Error("Unexpected update package count");
   await verifyInstaller(paths[0],m);this.file=paths[0];return this.set({phase:"ready",percent:100});
  }catch(e){return this.fail(e);}
 }
 async install(backup:()=>string|undefined){
  if(!this.enabled||this.status.phase!=="ready"||!this.manifest||!this.file)throw Error("No verified installer");
  this.set({phase:"installing",message:undefined});
  try{
   await verifyInstaller(this.file,this.manifest);
   const path=backup();this.set({backup:path});
   // No auto-install on unrelated exits. Explicit install after data backup and save.
   autoUpdater.quitAndInstall(true,true);return this.get();
  }catch(e){this.unlock();return this.fail(e);}
 }
 stop(){if(this.first)clearTimeout(this.first);if(this.timer)clearInterval(this.timer);}
}

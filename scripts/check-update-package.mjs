import {readFileSync,statSync,createReadStream,writeFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {createHash,createPublicKey} from "node:crypto";
import yaml from "js-yaml";
import asar from "@electron/asar";
export async function inspectPackage(dir,version){
 const file="Novel-Runtime-Setup-"+version+".exe",path=join(dir,file),size=statSync(path).size;
 if(!Number.isSafeInteger(size)||size<1||size>1024*1024*1024)throw Error("Invalid installer size");
 for(const name of [file+".blockmap","Novel-Runtime-Portable-"+version+".exe"])if(statSync(join(dir,name)).size<1)throw Error("Missing release file "+name);
 const hash=createHash("sha512");for await(const chunk of createReadStream(path))hash.update(chunk);
 const sha512=hash.digest("base64"),metadata=readFileSync(join(dir,"latest.yml"));
 if(metadata.length>65536)throw Error("Invalid update metadata size");
 const y=yaml.load(metadata.toString("utf8"));
 if(!y||y.version!==version||!Array.isArray(y.files)||y.files.length!==1||y.packages!==undefined||y.files[0].url!==file||y.files[0].sha512!==sha512||y.files[0].size!==size||(y.path!==undefined&&y.path!==file)||(y.sha512!==undefined&&y.sha512!==sha512))throw Error("Builder metadata does not match actual installer");
 return {schema:1,repository:"aquaori/novel-runtime",version,channel:version.includes("-")?"preview":"stable",file,size,sha512,metadataSha512:createHash("sha512").update(metadata).digest("base64")};
}
export function verifyEmbeddedTrust(dir,expected){
 const resources=join(dir,"win-unpacked","resources"),archive=join(resources,"app.asar");
 if(!existsSync(join(resources,"app-update.yml")))throw Error("Missing packaged updater configuration");
 const trust=JSON.parse(asar.extractFile(archive,"dist/update-trust.json").toString("utf8"));
 const canonical=key=>key?createPublicKey(key).export({type:"spki",format:"pem"}).toString():"";
 if(canonical(trust.publicKey)!==canonical(expected))throw Error("Packaged public key does not match build configuration");
 writeFileSync(join(dir,"update-trust.json"),JSON.stringify({publicKey:canonical(trust.publicKey)}));
}
if(process.argv[1]?.replaceAll("\\","/").endsWith("/check-update-package.mjs")){
 const dir=process.argv[2]??"release",version=JSON.parse(readFileSync("package.json","utf8")).version;
 await inspectPackage(dir,version);verifyEmbeddedTrust(dir,process.env.NR_UPDATE_PUBLIC_KEY??"");console.log("NSIS installer, portable, blockmap, channel metadata and packaged trust verified");
}

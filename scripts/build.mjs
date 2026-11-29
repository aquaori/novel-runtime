import {build} from "esbuild";
import {mkdir,copyFile,writeFile} from "node:fs/promises";
import {createPublicKey} from "node:crypto";
await mkdir("dist",{recursive:true});
let publicKey="";if(process.env.NR_UPDATE_PUBLIC_KEY){const key=createPublicKey(process.env.NR_UPDATE_PUBLIC_KEY);if(key.asymmetricKeyType!=="ed25519")throw Error("Update public key must be Ed25519");publicKey=key.export({type:"spki",format:"pem"}).toString();}
await writeFile("dist/update-trust.json",JSON.stringify({publicKey}));
await build({entryPoints:["desktop/main.ts"],outfile:"dist/main.mjs",bundle:true,platform:"node",format:"esm",packages:"external",target:"node22"});
await build({entryPoints:["desktop/preload.ts"],outfile:"dist/preload.cjs",bundle:true,platform:"node",format:"cjs",external:["electron"],target:"node22"});
await build({entryPoints:["desktop/renderer.tsx"],outfile:"dist/renderer.js",bundle:true,platform:"browser",format:"iife",target:"chrome130"});
await Promise.all(["index.html","style.css"].map(f=>copyFile("desktop/"+f,"dist/"+f)));

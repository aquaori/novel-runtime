import {build} from "esbuild";
import {mkdir,copyFile} from "node:fs/promises";
await mkdir("dist",{recursive:true});
await build({entryPoints:["desktop/main.ts"],outfile:"dist/main.mjs",bundle:true,platform:"node",format:"esm",packages:"external",target:"node22"});
await build({entryPoints:["desktop/preload.ts"],outfile:"dist/preload.cjs",bundle:true,platform:"node",format:"cjs",external:["electron"],target:"node22"});
await build({entryPoints:["desktop/renderer.tsx"],outfile:"dist/renderer.js",bundle:true,platform:"browser",format:"iife",target:"chrome130"});
await Promise.all(["index.html","style.css"].map(f=>copyFile("desktop/"+f,"dist/"+f)));

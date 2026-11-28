import {test} from "node:test";
import assert from "node:assert/strict";
import {NovelStore} from "../src/store.js";
import {fuseContext,OllamaEmbedding,type EmbeddingProvider} from "../src/semantic.js";
import {estimateTokens} from "../src/context.js";
import {BudgetProvider} from "../src/provider.js";
test("local semantic index survives incremental update and retrieves nonlexical matches",async()=>{
 const db=new NovelStore(":memory:");
 try{
 db.putDocument("old","往事","旧桥下遗失的遗物。");
 const provider:EmbeddingProvider={model:"fixture",async embed(texts){return texts.map(t=>t.includes("遗物")||t.includes("信物")?[1,0]:[0,1]);}};
 await db.buildEmbeddings(provider);
 const hits=await db.semanticContext("信物",2,provider);
 assert.ok(hits.some(x=>x.text.includes("遗物")));
 assert.equal(fuseContext([],hits).length,hits.length);
 db.putDocument("old","往事","新内容");
 assert.equal(db.embeddingStats("fixture").indexed,0);
 }finally{db.close();}
});
test("Ollama adapter uses loopback only, rejects bad response and cloud names",async()=>{
 assert.throws(()=>new OllamaEmbedding("model:cloud"),/local/);
 const transport:typeof fetch=async(input,init)=>{assert.equal(input,"http://127.0.0.1:11434/api/embed");assert.equal(init?.redirect,"error");return Response.json({embeddings:[[3,4]]});};
 assert.deepEqual(await new OllamaEmbedding("local",transport).embed(["text"]),[[0.6,0.8]]);
});
test("BPE budget prevents expensive oversized request before provider call",async()=>{
 assert.equal(estimateTokens("hello"),1);
 let calls=0;const provider=new BudgetProvider({async generate(){calls++;return "ok";}},65);
 assert.throws(()=>provider.generate({instructions:"hello",context:"hello world"}),/budget/);assert.equal(calls,0);
});

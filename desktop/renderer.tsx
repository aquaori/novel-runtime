import React,{useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import type {Candidate,Chapter} from "../src/store.js";
import type {Finding} from "../src/audit.js";
type Status={chapters:Chapter[];revision:number;account:string|null;draft:Candidate|null};
type Result={candidate:Candidate;review?:string;included?:string[];findings:Finding[]};
type Api={status():Promise<Status>;login():Promise<unknown>;forget():Promise<unknown>;models():Promise<{slug:string;name:string}[]>;document(a:unknown):Promise<unknown>;generate(a:unknown):Promise<Result>;prepare(a:unknown):Promise<Result>;commit(a:unknown):Promise<Chapter[]>;export():Promise<boolean>};
const api=(window as unknown as {novel:Api}).novel;
function App(){
 const [status,setStatus]=useState<Status|null>(null),[models,setModels]=useState<{slug:string;name:string}[]>([]),[model,setModel]=useState("");
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[goal,setGoal]=useState(""),[query,setQuery]=useState(""),[scene,setScene]=useState("daily");
 const [docId,setDocId]=useState("world"),[docTitle,setDocTitle]=useState("世界观"),[docBody,setDocBody]=useState(""),[required,setRequired]=useState(true);
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[selected,setSelected]=useState<Chapter|null>(null);
 async function load(){const s=await api.status();setStatus(s);if(s.draft){setResult({candidate:s.draft,findings:[]});setTitle(s.draft.chapter.title);setBody(s.draft.chapter.body);}else setTitle("第"+(s.chapters.length+1)+"章");if(s.account){const m=await api.models();setModels(m);setModel(old=>m.some(x=>x.slug===old)?old:m[0]?.slug??"");}}
 async function run(f:()=>Promise<unknown>){setBusy(true);setError("");try{await f();}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
 useEffect(()=>{void run(load);},[]);
 function apply(r:Result){setResult(r);setTitle(r.candidate.chapter.title);setBody(r.candidate.chapter.body);setSelected(null);}
 const dirty=!!result&&(result.candidate.chapter.body!==body||result.candidate.chapter.title!==title);
 return <div className="shell">
 <aside><h2>Novel Runtime</h2><small>长篇小说工作台</small><h3>正式章节</h3>{status?.chapters.map(c=><button key={c.number} onClick={()=>setSelected(c)}>{c.title}</button>)}<button onClick={()=>setSelected(null)}>当前草稿</button><button disabled={busy} onClick={()=>run(()=>api.export())}>导出 Markdown</button>
 <h3>知识库录入</h3><input value={docId} onChange={e=>setDocId(e.target.value)} placeholder="文档 ID"/><input value={docTitle} onChange={e=>setDocTitle(e.target.value)} placeholder="标题"/><textarea value={docBody} onChange={e=>setDocBody(e.target.value)} placeholder="粘贴设定、人物、伏笔等"/><label><input type="checkbox" checked={required} onChange={e=>setRequired(e.target.checked)}/> 必须加载</label><button disabled={busy||!docBody.trim()} onClick={()=>run(async()=>{await api.document({id:docId,title:docTitle,body:docBody,required});setDocBody("");setStatus(await api.status());})}>保存知识</button></aside>
 <main><header><span>{status?.account??"未连接 ChatGPT"}</span><button disabled={busy} onClick={()=>run(async()=>{await api.login();await load();})}>Continue with ChatGPT</button>{status?.account&&<button disabled={busy} onClick={()=>run(async()=>{await api.forget();setModels([]);setModel("");await load();})}>清除本地登录</button>}</header>
 {error&&<p role="alert" className="error">{error}</p>}
 {selected?<article><h1>{selected.title}</h1><div className="prose">{selected.body}</div></article>:<>
 <section className="task"><label>模型<select value={model} onChange={e=>setModel(e.target.value)}>{models.map(m=><option key={m.slug} value={m.slug}>{m.name}</option>)}</select></label><label>场景<select value={scene} onChange={e=>setScene(e.target.value)}>{["daily","combat","mystery","relationship","transition"].map((s,i)=><option key={s} value={s}>{["日常","战斗","悬疑","关系","过渡"][i]}</option>)}</select></label><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="相关人物、事件、伏笔（空格分隔）"/><textarea value={goal} onChange={e=>setGoal(e.target.value)} placeholder="本章目标及明确约束"/><button disabled={busy||!model||!goal.trim()} onClick={()=>run(async()=>apply(await api.generate({model,goal,query,scene,title})))}>规划并创作</button></section>
 <input className="chapter-title" value={title} onChange={e=>setTitle(e.target.value)}/><textarea className="editor" value={body} onChange={e=>setBody(e.target.value)} placeholder="正文草稿将在这里出现"/>
 <footer><span>{(body.match(/\p{Script=Han}/gu)??[]).length} 汉字 · {busy?"执行中":dirty?"修改未重新验收":"草稿"}</span><button disabled={busy||!model||!result||!dirty} onClick={()=>run(async()=>apply(await api.prepare({model,body,title,query})))}>重新提取状态</button><button disabled={busy||dirty||!result||result.findings.some(f=>f.severity==="error")} onClick={()=>run(async()=>{if(!confirm("确认正文及右侧全部状态变更？"))return;await api.commit({approved:true,body,title});setResult(null);setBody("");await load();})}>确认并提交</button></footer></>}
 </main><aside className="inspector"><h3>Harness Inspector</h3><small>Canon revision {status?.revision??0}</small><h3>已加载资料</h3>{result?.included?.map(x=><p key={x}>{x}</p>)}<h3>文学审稿</h3><pre>{result?.review??"暂无审稿"}</pre><h3>一致性检查</h3>{result?.findings.map((f,i)=><p className={f.severity==="error"?"error":""} key={i}>{f.severity}: {f.message}</p>)}<h3>待确认状态变更</h3>{result?.candidate.events.map(e=><div key={e.id} className="event"><b>{e.entityId} · {e.field}</b><p>{e.value}</p><small>“{e.source.quote}”</small></div>)}</aside>
 </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);

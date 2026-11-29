import React,{useEffect,useState} from "react";
import type {LabSuite,LabConfig,LabReport,LabCase} from "../src/lab.js";
type Progress={path?:string;calls:number;cases:LabCase[];status:LabReport["status"]};
export interface LabApi{labRun(a:LabConfig):Promise<{path:string;report:LabReport}|null>;onLabProgress(fn:(data:Progress)=>void):()=>void;cancel():Promise<boolean>;}
const items:{id:LabSuite;label:string;desc:string;cost:number}[]=[
 {id:"offline",label:"离线核心回归",desc:"远程伏笔、状态事务、知识边界、档案、无效输出、SSE 和断点恢复",cost:0},
 {id:"connection",label:"流式模型连通性",desc:"真实授权、输出与增量一致性",cost:1},
 {id:"harness",label:"Harness 全链路",desc:"规划、正文、审稿、状态提取、语义核验、图谱、审批及选区修改",cost:7},
 {id:"memory",label:"长程记忆",desc:"第 300 章召回第 3 章的承诺",cost:1},
 {id:"consistency",label:"一致性正负例",desc:"已知矛盾与无矛盾文本",cost:2},
 {id:"recovery",label:"真实推理 + 人工故障注入",desc:"正文完成后模拟中断，确认恢复不重写",cost:2},
 {id:"benchmark",label:"三命题写作对照",desc:"原生 / 完整规则 / Adaptive；需要已导入 Skill",cost:18},
 {id:"embedding",label:"本机 Ollama 语义检索",desc:"使用已配置的本地嵌入模型，0 次 OpenAI 请求",cost:0}
];
export function LabPanel({api,model,demo,hasSkill,embeddingModel,onClose,run,busy,stage}:{api:LabApi;model:string;demo:boolean;hasSkill:boolean;embeddingModel?:string;onClose:()=>void;run:(fn:()=>Promise<unknown>)=>Promise<void>;busy:boolean;stage:string}){
 const [suites,setSuites]=useState<LabSuite[]>(["offline"]),[maxCalls,setMaxCalls]=useState(0),[imported,setImported]=useState(false),[progress,setProgress]=useState<Progress|null>(null),[result,setResult]=useState<{path:string;report:LabReport}|null>(null),[error,setError]=useState("");
 useEffect(()=>api.onLabProgress(setProgress),[]);
 const ceiling=items.filter(x=>suites.includes(x.id)).reduce((n,x)=>n+x.cost,0);
 function preset(n:number){setMaxCalls(n);setSuites(n===0?["offline"]:items.filter(x=>x.id!=="embedding"&&(x.id!=="benchmark"||n===60&&hasSkill)).map(x=>x.id));setImported(false);}
 const labels={pass:"通过",fail:"失败",skip:"跳过",blocked:"阻塞"};
 return <div className="studioBackdrop"><section className="studioWindow" role="dialog" aria-modal="true" aria-label="Lab Runner"><header><div><h2>Lab Runner · 本地验收</h2><small>{demo?"Demo：模拟模型，不代表真实推理通过":model?"当前模型："+model:"未选择模型，可运行离线测试"}</small></div><div className="toolbar">{busy&&<button onClick={()=>api.cancel()}>取消测试</button>}<button disabled={busy} onClick={onClose}>关闭</button></div></header><div className="studioBody studioPane">
 <p className="notice">所有测试使用合成小说和独立内存数据库。报告逐步写入所选目录，不上传、不修改真实小说。完整源码回归和 Playwright E2E 见使用文档。</p>
 <div className="toolbar"><button disabled={busy} onClick={()=>preset(0)}>离线 · 0 次</button><button disabled={busy||!model} onClick={()=>preset(20)}>标准 · 最多 20 次</button><button disabled={busy||!model} onClick={()=>preset(60)}>深度 · 最多 60 次</button></div>
 {items.map(x=><label key={x.id} className="checkRow"><input type="checkbox" checked={suites.includes(x.id)} disabled={busy||x.cost>0&&(!maxCalls||!model)||x.id==="benchmark"&&!hasSkill||x.id==="embedding"&&!embeddingModel} onChange={e=>setSuites(old=>e.target.checked?[...old,x.id]:old.filter(s=>s!==x.id))}/><span><b>{x.label}</b> · {x.desc} · {x.cost} 次</span></label>)}
 {suites.includes("benchmark")&&<label className="checkRow"><input type="checkbox" checked={imported} disabled={busy} onChange={e=>setImported(e.target.checked)}/>允许对照实验使用当前已导入的标准 Skill（不含深读参考）</label>}
 <p>所选用例预计上限 {ceiling} 次，硬上限 {maxCalls} 次。额度不足时跳过或停止真实请求；模拟故障不会故意消耗额度。</p>
 <button className="primary" disabled={busy||!suites.length||ceiling>maxCalls||ceiling>0&&!model||suites.includes("benchmark")&&!imported} onClick={()=>run(async()=>{setError("");setResult(null);setProgress(null);try{const r=await api.labRun({suites,maxCalls,model:ceiling?model:"",includeImportedSkill:imported&&suites.includes("benchmark"),embeddingModel:suites.includes("embedding")?embeddingModel:undefined});if(r)setResult(r);}catch(e){setError(e instanceof Error?e.message:String(e));}})}>运行验收</button>
 {busy&&<p role="status">{stage} · 已发起 {progress?.calls??0} 次请求</p>}{progress?.path&&!result&&<p>报告目录：{progress.path}</p>}{error&&<p role="alert" className="error">{error}</p>}
 {progress&&<section><h3>用例结果</h3><p>{progress.cases.filter(c=>c.status==="pass").length} 通过 / {progress.cases.length} 已记录</p>{progress.cases.map(c=><div className="studioCard" key={c.id}><b>{labels[c.status]} · {c.id}</b><p>{c.detail} · {c.ms} ms · {c.calls} 次</p></div>)}</section>}
 {result&&<section className="notice"><h3>报告已保存</h3><p>{result.path}</p><p>直接上传 lab-report.zip 给开发者；写作盲评仅提供 blind 目录，不要给评审完整 ZIP。</p><p>服务端返回用量：{result.report.requests.reduce((n,r)=>n+(r.usage?.totalTokens??0),0)} tokens（{result.report.requests.filter(r=>r.usage).length} 次有用量数据，缺失不等于零）。</p></section>}
 </div></section></div>;
}

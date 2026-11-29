import {benchmarkTasks,maxBenchCalls,type BenchMode} from "./benchmark.js";
export const labSuites=["offline","connection","harness","memory","consistency","recovery","benchmark","embedding"] as const;
export type LabSuite=typeof labSuites[number];
export interface LabCaseDefinition {id:string;suite:LabSuite;cost:number;label:string;}
export const labCases:readonly LabCaseDefinition[]=[
 {id:"offline-retrieval",suite:"offline",cost:0,label:"远程伏笔召回与废弃资料隔离"},
 {id:"offline-state-transaction",suite:"offline",cost:0,label:"状态约束与事务"},
 {id:"offline-knowledge-boundary",suite:"offline",cost:0,label:"角色知识边界"},
 {id:"offline-archive-summary",suite:"offline",cost:0,label:"档案恢复与摘要失效"},
 {id:"offline-proposal-gate",suite:"offline",cost:0,label:"提案审批"},
 {id:"offline-batch-rollback",suite:"offline",cost:0,label:"跨章修订回滚"},
 {id:"offline-invalid-output",suite:"offline",cost:0,label:"无效模型输出"},
 {id:"offline-stream-fault",suite:"offline",cost:0,label:"流式响应中断"},
 {id:"offline-journal-resume",suite:"offline",cost:0,label:"任务断点恢复"},
 {id:"local-semantic-retrieval",suite:"embedding",cost:0,label:"本机语义检索"},
 {id:"live-stream",suite:"connection",cost:1,label:"真实模型流式连通性"},
 {id:"live-harness",suite:"harness",cost:6,label:"真实 Harness 全链路"},
 {id:"live-targeted-edit",suite:"harness",cost:1,label:"选区定向修改"},
 {id:"live-distant-recall",suite:"memory",cost:1,label:"真实模型长程记忆"},
 {id:"live-semantic-positive",suite:"consistency",cost:1,label:"语义一致性正例"},
 {id:"live-semantic-negative",suite:"consistency",cost:1,label:"语义一致性负例"},
 {id:"live-resume",suite:"recovery",cost:2,label:"真实推理中断恢复"},
 ...benchmarkTasks.flatMap(t=>(["native","full","adaptive"] as BenchMode[]).map(mode=>({id:"benchmark-"+t.id+"-"+mode,suite:"benchmark" as const,cost:maxBenchCalls(mode),label:t.title+" · "+mode})))
];
export function selectedLabCases(suites:readonly LabSuite[],caseIds?:readonly string[]){
 return labCases.filter(c=>suites.includes(c.suite)&&(caseIds===undefined||caseIds.includes(c.id)));
}
export function labMaxCalls(suites:readonly LabSuite[],caseIds?:readonly string[]){
 return selectedLabCases(suites,caseIds).reduce((sum,c)=>sum+c.cost,0);
}
export function suitesForCases(ids:readonly string[]){return labSuites.filter(s=>labCases.some(c=>c.suite===s&&ids.includes(c.id)));}
export interface PreviousCase {id:string;status:"pass"|"fail"|"skip"|"blocked"|"unrun";detail:string;calls:number;}
export interface PreviousLab {id:string;version:string;model:string;mode:string;cases:PreviousCase[];unknownCases:number;}

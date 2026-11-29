import React, {createContext, useContext, useLayoutEffect, useState, useEffect} from "react";
import type {PlanNode, PlanLevel} from "../src/planner.js";
import {levels, planImpact, reorderScene, planDiagnostics} from "../src/planner.js";
import type {StoryGraph, StoryPoint, GraphIssue} from "../src/story-graph.js";
import type {Proposal,SingleChange} from "../src/proposals.js";
import type {CopilotResult} from "../src/copilot.js";
import type {Candidate, Chapter} from "../src/store.js";
import type {MemorySummary} from "../src/memory.js";
import type {EntityLink} from "../src/retrieval.js";
import type {Constraint} from "../src/constraints.js";
import type {Volume} from "../src/library.js";
import {EventEditor} from "./event-editor.js";
import {diffLines} from "../src/diff.js";
import {ContextMenu,type MenuItem,type ReferenceView} from "./redesign.js";
import type {NarrativeEvent} from "../src/narrative.js";
import {Dialog,DialogHeader,Icon, WorkspaceEmpty, type IconName, usePrompts} from "./ui.js";
type StudioData = {
  revision: number;
  plan: PlanNode[];
  planVersions: {id: number; nodes: PlanNode[]; created: number}[];
  messages: {id: number; role: string; content: string}[];
  copilotTrace: CopilotResult["trace"];
  writingTask: {title: string; goal: string; query: string} | null;
  proposals: {id: string; payload: Proposal}[];
  graph: StoryGraph;
  graphIssues: GraphIssue[];
  analytics: {
    chapters: number;
    chars: number;
    characters: {entity: string; chapters: number; lastSeen: number}[];
    unresolved: number;
    annotatedChapters: number;
  };
  summaries: (MemorySummary & {valid: boolean})[];
  latestEvents:NarrativeEvent[];
  historyReview: number[];
  chapters: {number: number; title: string; chars: number}[];
  documents: {id: string; title: string; status: string;category?:string}[];
  entities: EntityLink[];
  constraints: Constraint[];
  volumes: Volume[];
};
type Impact = {chapter: number; affected: number[]; review: number[]};
type AssistantData = Pick<
  StudioData,
  "revision" | "messages" | "copilotTrace" | "writingTask" | "proposals" | "documents" | "chapters" | "entities"
>;
export interface StudioApi {
  studioStatus(): Promise<StudioData>;
  assistantStatus(): Promise<AssistantData>;
  planImpact(a: unknown): Promise<ReturnType<typeof planImpact>>;
  planSave(a: unknown): Promise<unknown>;
  copilot(a: unknown): Promise<CopilotResult>;
  initialize(a: unknown): Promise<Proposal>;
  proposal(a: unknown): Promise<boolean>;
  storyGraph(a: unknown): Promise<GraphIssue[]>;
  graphExtract(a: unknown): Promise<Proposal>;
  summaryGenerate(a: unknown): Promise<{text: string; revision: number}>;
  summarySave(a: unknown): Promise<MemorySummary>;
  summaryDelete(a: unknown): Promise<boolean>;
  readChapter(n: number): Promise<Chapter>;
  readDocument(id:string):Promise<{id:string;title:string;body:string;status:string}>;
  canonVersions(n: number): Promise<{id: number; candidate: Candidate; created: number}[]>;
  revisionBatches(): Promise<{id: number; created: number; chapters: number[]; revision: number}[]>;
  rollbackBatch(a: unknown): Promise<unknown>;
  batchPrepare(a: unknown): Promise<Candidate>;
  batchImpact(a: unknown): Promise<{chapters: number[]; affected: number[]; review: number[]}>;
  batchCommit(a: unknown): Promise<unknown>;
  historyRevision(a: unknown): Promise<{candidate: Candidate; impact: Impact}>;
  historyImpact(a: Candidate): Promise<Impact>;
  historyCommit(a: unknown): Promise<Impact>;
  historyAcknowledge(a: unknown): Promise<boolean>;
  taskTrace(): Promise<{
    id: string;
    status: string;
    profile: string;
    stages: {name: string; value: unknown}[];
  } | null>;
  entities(a: unknown): Promise<unknown>;
  constraints(a: unknown): Promise<unknown>;
  volumes(a: unknown): Promise<unknown>;
  cancel(): Promise<boolean>;
}
const id = (): string => crypto.randomUUID();
const labels = {book: "全书", volume: "卷", arc: "剧情单元", chapter: "章节", scene: "场景"};
const csv = (s: string) =>
  s
    .split(/[,，、]/)
    .map((x) => x.trim())
    .filter(Boolean);
const StudioChanges = createContext<(dirty: boolean) => void>(() => {});
function useStudioChanges(dirty: boolean) {
  const setDirty = useContext(StudioChanges);
  useLayoutEffect(() => {
    setDirty(dirty);
    return () => setDirty(false);
  }, [dirty, setDirty]);
}
function Field({label, children}: {label: string; children: React.ReactNode}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Num({
  value,
  onChange,
  min = 0,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  label?: string;
}) {
  return (
    <input
      type="number"
      aria-label={label}
      min={min}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}
function PlanPanel({
  data,
  api,
  run,
  reload,
  disabled,
  useGoal,initialTarget,onPin,
}: {
  data: StudioData;
  initialTarget?:string;
  onPin?:(v:ReferenceView)=>void;
  api: StudioApi;
  run: (fn: () => Promise<void>) => void;
  reload: () => Promise<void>;
  disabled: boolean;
  useGoal: (goal: string) => void;
}) {
  const {confirmAction, notify} = usePrompts();
  const [nodes, setNodes] = useState(data.plan),
    [selected, setSelected] = useState(data.plan.find(n=>n.id===initialTarget)?.id??data.plan[0]?.id ?? ""),
    [impact, setImpact] = useState<ReturnType<typeof planImpact> | null>(null);
  const node = nodes.find((n) => n.id === selected),
    dirty = JSON.stringify(nodes) !== JSON.stringify(data.plan);
  const [checkpoint, setCheckpoint] = useState<{nodes: PlanNode[]; selected: string} | null>(null);
  const [planMenu,setPlanMenu]=useState<{x:number;y:number;items:MenuItem[]}|null>(null);
  useStudioChanges(dirty);
  function cancelPlanChanges() {
    setNodes(checkpoint?.nodes ?? data.plan);
    setSelected(
      checkpoint?.selected ??
        (data.plan.some((node) => node.id === selected) ? selected : (data.plan[0]?.id ?? "")),
    );
    setImpact(null);
    setCheckpoint(null);
  }
  const edit = (patch: Partial<PlanNode>) => {
    setNodes((old) => old.map((n) => (n.id === selected ? {...n, ...patch} : n)));
    setImpact(null);
  };
  function add(parent: PlanNode | undefined) {
    const level = parent ? levels[levels.indexOf(parent.level) + 1] : "book";
    if (!level) return;
    const next = {
      id: id(),
      parent: parent?.id ?? null,
      level,
      title: "新" + labels[level],
      goal: "",
      start: parent?.start ?? 1,
      end:
        level === "chapter" || level === "scene"
          ? (parent?.start ?? 1)
          : (parent?.end ?? Math.max(data.chapters.length + 1, 500)),
      dependsOn: [],
      status: "planned",
    } satisfies PlanNode;
    setCheckpoint({nodes, selected});
    setNodes([...nodes, next]);
    setSelected(next.id);
    setImpact(null);
  }
  function remove() {
    if (!node) return;
    if (nodes.some((n) => n.parent === node.id || n.dependsOn.includes(node.id))) {
      notify("请先移除子节点与依赖。");
      return;
    }
    setNodes(nodes.filter((n) => n.id !== node.id));
    setSelected("");
    setImpact(null);
  }
  const siblings =
    node?.level === "scene" ? nodes.filter((n) => n.parent === node.parent && n.level === "scene") : [];
  const sceneIndex = siblings.findIndex((n) => n.id === selected);
  function moveScene(offset: -1 | 1) {
    if (!node) return;
    const target = siblings[sceneIndex + offset];
    if (!target) return;
    setNodes(offset < 0 ? reorderScene(nodes, node.id, target.id) : reorderScene(nodes, target.id, node.id));
    setImpact(null);
  }
  function nodeMenu(ev:React.MouseEvent,n:PlanNode){ev.preventDefault();if(disabled)return;const siblings=nodes.filter(x=>x.parent===n.parent&&x.level==="scene"),at=siblings.findIndex(x=>x.id===n.id);const shift=(offset:number)=>{const target=siblings[at+offset];if(target){setNodes(offset<0?reorderScene(nodes,n.id,target.id):reorderScene(nodes,target.id,n.id));setImpact(null);}};setPlanMenu({x:ev.clientX,y:ev.clientY,items:[{label:"新增子节点",icon:"plus",disabled:n.level==="scene",run:()=>add(n)},{label:"以此目标开写",icon:"pen",disabled:!n.goal.trim(),run:()=>useGoal(n.goal)},{label:"在写作台分屏钉选",icon:"panel",disabled:!onPin,run:()=>onPin?.({title:n.title,detail:"大纲 · "+labels[n.level]+" · "+n.start+"–"+n.end+"章",body:n.goal})},{label:"上移场景",icon:"undo",separator:true,disabled:n.level!=="scene"||at<1,run:()=>shift(-1)},{label:"下移场景",icon:"redo",disabled:n.level!=="scene"||at===siblings.length-1,run:()=>shift(1)},...(["planned","completed","abandoned"] as const).map(status=>({label:"标为 "+({planned:"规划",completed:"完成",abandoned:"废弃"})[status],icon:"check" as const,disabled:n.status===status,run:()=>{setNodes(old=>old.map(x=>x.id===n.id?{...x,status}:x));setImpact(null);}})),{label:"删除节点…",icon:"trash",danger:true,separator:true,run:()=>{if(nodes.some(x=>x.parent===n.id||x.dependsOn.includes(n.id))){notify("请先移除子节点与依赖。");return;}setCheckpoint({nodes,selected});setNodes(old=>old.filter(x=>x.id!==n.id));if(selected===n.id)setSelected("");setImpact(null);}}]});}
  const walk = (parent: string | null, depth = 0): React.ReactNode =>
    nodes
      .filter((n) => n.parent === parent)
      .sort((a, b) => a.start - b.start || a.end - b.end)
      .map((n) => (
        <React.Fragment key={n.id}>
          <button
            aria-current={selected === n.id ? "true" : undefined}
            className={"planNode depth-" + depth + " " + (selected === n.id ? "active" : "")}
            draggable={!disabled && n.level === "scene"}
            onDragStart={(e) => e.dataTransfer.setData("text/plain", n.id)}
            onDragOver={(e) => {
              if (n.level === "scene") e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              try {
                setNodes(reorderScene(nodes, e.dataTransfer.getData("text/plain"), n.id));
                setImpact(null);
              } catch (err) {
                notify(err instanceof Error ? err.message : String(err));
              }
            }}
            onContextMenu={ev=>nodeMenu(ev,n)}
            onClick={() => setSelected(n.id)}
          >
            <small>
              {labels[n.level]} {n.start}–{n.end}
            </small>
            <b>
              <Icon name={n.level === "book" ? "book" : n.level === "scene" ? "page" : "outline"} size={15} />
              {n.title}
            </b>
            <span>{n.status === "completed" ? "完成" : n.status === "abandoned" ? "废弃" : "规划"}</span>
          </button>
          {walk(n.id, depth + 1)}
        </React.Fragment>
      ));
  return (
    <div className="studioSplit planWorkspace">{planMenu&&<ContextMenu {...planMenu} onClose={()=>setPlanMenu(null)}/>}
      <div className="studioList outlineRail">
        <div className="panelHeading">
          <h3>规划目录</h3>
          <small>{nodes.length} 个节点</small>
        </div>
        {nodes.length > 0 ? walk(null) : <p className="muted">新建大纲后在这里查找节点。</p>}
        {data.planVersions.length > 0 && (
          <details>
            <summary>历史版本</summary>
            {data.planVersions.map((v) => (
              <button
                key={v.id}
                disabled={disabled}
                onClick={() => {
                  setNodes(v.nodes);
                  setSelected(v.nodes[0]?.id ?? "");
                  setImpact(null);
                }}
              >
                恢复 {new Date(v.created).toLocaleString()} 至待编辑大纲
              </button>
            ))}
          </details>
        )}
      </div>
      <div className="studioPane outlineEditor">
        {node ? (
          <>
            <header className="outlineEditorHeader">
              <div>
                <small>{labels[node.level]}</small>
                <h2>{node.title}</h2>
              </div>
              {dirty && (
                <button className="quiet" disabled={disabled} onClick={cancelPlanChanges}>
                  {checkpoint ? "取消新建" : "撤销修改"}
                </button>
              )}
            </header>
            <Field label="标题">
              <input value={node.title} onChange={(e) => edit({title: e.target.value})} />
            </Field>
            <div className="fields2">
              <Field label="开始章">
                <Num min={1} value={node.start} onChange={(start) => edit({start})} />
              </Field>
              <Field label="结束章">
                <Num min={1} value={node.end} onChange={(end) => edit({end})} />
              </Field>
            </div>
            <Field label="剧情目标">
              <textarea rows={6} value={node.goal} onChange={(e) => edit({goal: e.target.value})} />
            </Field>
            <Field label="状态">
              <select value={node.status} onChange={(e) => edit({status: e.target.value as PlanNode["status"]})}>
                <option value="planned">规划</option>
                <option value="completed">完成</option>
                <option value="abandoned">废弃</option>
              </select>
            </Field>
            {nodes.length > 1 && (
              <Field label="依赖节点">
                <select
                  multiple
                  value={node.dependsOn}
                  onChange={(e) => edit({dependsOn: [...e.target.selectedOptions].map((o) => o.value)})}
                >
                  {nodes
                    .filter((n) => n.id !== node.id)
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {labels[n.level]} · {n.title}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            <div className="toolbar">
              <button disabled={disabled || node.level === "scene"} onClick={() => add(node)}>
                新增子节点
              </button>
              {node.level === "scene" && (
                <>
                  <button disabled={disabled || sceneIndex < 1} onClick={() => moveScene(-1)}>
                    上移场景
                  </button>
                  <button disabled={disabled || sceneIndex >= siblings.length - 1} onClick={() => moveScene(1)}>
                    下移场景
                  </button>
                </>
              )}
              <button disabled={disabled} onClick={remove}>
                删除节点
              </button>
              <button disabled={disabled||!onPin} onClick={()=>onPin?.({title:node.title,detail:"大纲 · "+labels[node.level]+" · "+node.start+"–"+node.end+"章",body:node.goal})}><Icon name="panel" size={15}/>钉选到写作台</button><button disabled={disabled || !node.goal.trim()} onClick={() => useGoal(node.goal)}>
                用于创作目标
              </button>
            </div>
          </>
        ) : (
          <WorkspaceEmpty
            icon="outline"
            title={nodes.length ? "选择一个规划节点" : "从全书大纲开始"}
            description={
              nodes.length
                ? "从左侧目录打开节点，编辑剧情目标或添加子节点。"
                : "写下全书的剧情目标，再逐步拆分成卷、剧情单元、章节和场景。"
            }
          >
            {!nodes.length && (
              <div className="outlineSteps" aria-label="大纲层级">
                {Object.values(labels).map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
            )}
            {!nodes.length && (
              <button className="primary" disabled={disabled} onClick={() => add(undefined)}>
                <Icon name="plus" size={16} />
                创建全书规划
              </button>
            )}
          </WorkspaceEmpty>
        )}
        {dirty && (
          <div className="toolbar outlineSave">
            <button
              disabled={disabled}
              onClick={() =>
                run(async () => {
                  setImpact(await api.planImpact({nodes, revision: data.revision}));
                })
              }
            >
              分析影响
            </button>
            <button
              className="primary"
              disabled={disabled}
              onClick={() =>
                run(async () => {
                  const i = await api.planImpact({nodes, revision: data.revision});
                  setImpact(i);
                  if (!(await confirmAction("将更新大纲，影响 " + i.affected.length + " 个节点。确认提交规划？")))
                    return;
                  await api.planSave({nodes, revision: data.revision, approved: true});
                  await reload();
                })
              }
            >
              确认大纲
            </button>
          </div>
        )}
        {planDiagnostics(nodes, data.chapters.length).length > 0 && (
          <details>
            <summary>计划进度提示</summary>
            {planDiagnostics(nodes, data.chapters.length).map((x, i) => (
              <p key={i}>
                {x.title} · {x.message}
              </p>
            ))}
          </details>
        )}
        {impact && (
          <div className="notice">
            变更 {impact.changed.length} 节点，依赖影响 {impact.affected.length} 节点。涉及已写章节：
            {impact.writtenRanges.map((r) => r.start + "–" + r.end).join("、") || "无"}。大纲修改不会自动重写正文。
          </div>
        )}
      </div>
    </div>
  );
}
export type AssistantControls = {
  models: {slug: string; name: string}[];
  onModelChange: (model: string) => void;
  message: string;
  onMessageChange: (message: string) => void;
  onConnect: () => void;
};
function CopilotPanel({
  data,
  api,
  run,
  reload,
  disabled,
  model,
  useGoal,
  controls,
}: {
  data: AssistantData;
  api: StudioApi;
  run: (fn: () => Promise<void>) => void;
  reload: () => Promise<void>;
  disabled: boolean;
  model: string;
  useGoal: (goal: string) => void;
  controls: AssistantControls;
}) {
  const {confirmAction} = usePrompts();
  const [view, setView] = useState<"chat" | "proposals" | "trace">("chat");
  const [reviewProposal,setReviewProposal]=useState<{id:string;payload:Proposal;before:string;after:string;revision:number}|null>(null);
  async function previewProposal(id:string,payload:Proposal){
    const snapshot=await api.studioStatus();
    const changes=payload.change.kind==="batch"?payload.change.changes:[payload.change];
    const before:unknown[]=[],after:unknown[]=[];
    for(const c of changes as SingleChange[]){
      if(c.kind==="knowledge"){
        const docs=await Promise.all(c.documents.filter(d=>snapshot.documents.some(x=>x.id===d.id)).map(d=>api.readDocument(d.id)));
        before.push({kind:c.kind,documents:docs});after.push(c);
      }else{
        const old=c.kind==="outline"?snapshot.plan:c.kind==="entities"?snapshot.entities:c.kind==="constraints"?snapshot.constraints:c.kind==="storyGraph"?snapshot.graph:snapshot.writingTask;
        before.push({kind:c.kind,value:old});after.push({kind:c.kind,value:c.kind==="outline"?c.nodes:c.kind==="entities"?c.entities:c.kind==="constraints"?c.constraints:c.kind==="storyGraph"?c.graph:c});
      }
    }
    setReviewProposal({id,payload,before:JSON.stringify(before,null,2),after:JSON.stringify(after,null,2),revision:snapshot.revision});
  }
  const [trace, setTrace] = useState<Awaited<ReturnType<StudioApi["taskTrace"]>>>(null);
  const [ids, setIds] = useState<string[]>([]);
  const thread = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view === "chat" && data.messages.length && thread.current)
      thread.current.scrollTop = thread.current.scrollHeight;
  }, [view, data.messages.length]);

  function send() {
    if (disabled || !model || !controls.message.trim()) return;
    run(async () => {
      await api.copilot({model, message: controls.message, maxCalls: 5});
      controls.onMessageChange("");
      await reload();
    });
  }

  function proposalCards(){return data.proposals.map(({id,payload})=><section className="studioCard proposalCard" key={id}><header><span className="proposalIcon"><Icon name="spark" size={15}/></span><h4>{payload.description}</h4></header><small>{payload.change.kind} · revision {payload.revision}</small><span className={payload.revision===data.revision?"draftStamp":"reviewBadge"}>{payload.revision===data.revision?"待审批":"提案已过期"}</span>{payload.change.kind==="knowledge"?payload.change.documents.map(d=><details key={d.id}><summary>{d.title} · {d.status}</summary><pre>{d.body}</pre></details>):<details><summary>展开完整变更</summary><pre>{JSON.stringify(payload.change,null,2)}</pre></details>}<div className="toolbar proposalActions"><button disabled={disabled} onClick={()=>run(()=>previewProposal(id,payload))}>查看差异</button><button className="primary" disabled={disabled||payload.revision!==data.revision} onClick={()=>run(async()=>{if(!(await confirmAction("确认将此完整提案应用到正式工程？")))return;await api.proposal({id,approved:true});await reload();})}><Icon name="check" size={14}/>批准</button><button disabled={disabled} onClick={()=>run(async()=>{await api.proposal({id,reject:true});await reload();})}>拒绝</button></div></section>);}
  return (
    <section className="assistantPanel" aria-label="AI 助手">
      {reviewProposal&&<Dialog label="提案差异审批" className="proposalReviewDialog" onClose={()=>{if(!disabled)setReviewProposal(null);}}><DialogHeader title="提案差异审批" detail={reviewProposal.payload.description} onClose={()=>setReviewProposal(null)} closeDisabled={disabled}/><div className="proposalReviewMeta"><span className="draftStamp">待作者审批</span><span>Revision {reviewProposal.payload.revision} · 当前 {reviewProposal.revision}</span></div><div className="proposalReviewScroll"><div className="proposalDiffGrid"><section><h3>现有工程内容</h3><pre>{reviewProposal.before}</pre></section><section><h3>拟议变更</h3><pre>{reviewProposal.after}</pre></section></div><h3>变更明细</h3><div className="diff proposalDiff">{diffLines(reviewProposal.before,reviewProposal.after).map((line,i)=><div key={i} className={line.kind}>{line.kind==="add"?"+ ":line.kind==="remove"?"− ":"  "}{line.text||" "}</div>)}</div></div><div className="dialogActions"><small className="muted">作者批准后才写入工程；旧提案不可覆盖新修订。</small><button disabled={disabled} onClick={()=>run(async()=>{await api.proposal({id:reviewProposal.id,reject:true});setReviewProposal(null);await reload();})}>拒绝提案</button><button className="primary" disabled={disabled||reviewProposal.revision!==reviewProposal.payload.revision||data.revision!==reviewProposal.payload.revision} onClick={()=>run(async()=>{if(!await confirmAction("确认将此完整提案应用到正式工程？"))return;await api.proposal({id:reviewProposal.id,approved:true});setReviewProposal(null);await reload();})}>批准提案</button></div></Dialog>}
      <nav className="assistantTabs" aria-label="AI 助手页面">
        <button aria-pressed={view === "chat"} onClick={() => setView("chat")}>
          对话
        </button>
        <button aria-pressed={view === "proposals"} onClick={() => setView("proposals")}>
          提案
          {data.proposals.length > 0 && <span className="inlineCount">{data.proposals.length}</span>}
        </button>
        <button aria-pressed={view === "trace"} onClick={() => setView("trace")}>
          任务轨迹
        </button>
      </nav>
      <div className="assistantChat" hidden={view !== "chat"}>
        <div className="chatThread" ref={thread} role="log" aria-label="写作对话">
          {data.messages.length === 0 && (
            <div className="assistantIntro">
              <span className="emptyIcon">
                <Icon name="spark" size={24} />
              </span>
              <h3>讨论这一章</h3>
              <p>可以让 AI 帮你梳理人物动机、推敲伏笔，或拟一个下一章的写作目标。</p>
            </div>
          )}
          {data.messages.map((message) => (
            <article key={message.id} className={"chatMessage " + message.role}>
              <small>{message.role === "user" ? "你" : "AI 助手"}</small>
              <div>{message.content}</div>
            </article>
          ))}
          {view==="chat"&&data.proposals.length>0&&<div className="proposalQueue"><div className="panelHeading"><h3>待审批提案</h3><span className="stateBadge">{data.proposals.length} 项</span></div>{proposalCards()}</div>}
          {disabled && <small role="status">正在处理…</small>}
        </div>
        <form
          className="chatComposer"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <textarea
            aria-label="作者协作消息"
            value={controls.message}
            disabled={disabled}
            onChange={(event) => controls.onMessageChange(event.target.value)}
            rows={3}
            placeholder="和 AI 讨论这部小说…"
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
          />
          <div className="composerReferences">{(data.documents.length+data.chapters.length+data.entities.length)>0&&<select aria-label="引用设定文档" value="" disabled={disabled} onChange={ev=>{if(ev.target.value)controls.onMessageChange(controls.message+" @"+ev.target.value+" ");}}><option value="">＋ 添加引用</option><optgroup label="设定文档">{data.documents.map(d=><option key={d.id} value={d.title}>{d.title}</option>)}</optgroup><optgroup label="正式章节">{data.chapters.map(c=><option key={c.number} value={"第"+c.number+"章 "+c.title}>第{c.number}章 {c.title}</option>)}</optgroup><optgroup label="人物与实体">{data.entities.map(e=><option key={e.id} value={e.id}>{e.id}</option>)}</optgroup></select>}<small>Ctrl + Enter 发送</small></div>
          <div className="composerActions">
            {controls.models.length > 0 ? (
              <select
                aria-label="对话模型"
                value={model}
                disabled={disabled}
                onChange={(event) => controls.onModelChange(event.target.value)}
              >
                {controls.models.map((option) => (
                  <option key={option.slug} value={option.slug}>
                    {option.name}
                  </option>
                ))}
              </select>
            ) : (
              <button type="button" className="quiet" disabled={disabled} onClick={controls.onConnect}>
                连接模型
              </button>
            )}
            <button type="submit" className="primary" disabled={disabled || !model || !controls.message.trim()}>
              发送
              <Icon name="arrow" size={15} />
            </button>
          </div>
        </form>
      </div>
      <div hidden={view !== "proposals"} className="assistantScroll">
        <div className="assistantProposals">
          <div className="panelHeading">
            <h3>待确认变更</h3>
            <span className="stateBadge">{data.proposals.length} 项</span>
          </div>
          {data.proposals.length === 0 && (
            <p className="panelBlank">协作生成的提案会出现在这里，由作者确认后写入工程。</p>
          )}
          {view==="proposals"&&proposalCards()}
          {data.writingTask && (
            <section className="studioCard">
              <h3>已批准创作任务</h3>
              <b>{data.writingTask.title}</b>
              <p>{data.writingTask.goal}</p>
              <button
                disabled={disabled}
                onClick={() => useGoal(data.writingTask!.goal + "\n相关检索：" + data.writingTask!.query)}
              >
                用于写作目标
              </button>
            </section>
          )}
          <h3 className="panelDivider">整理资料</h3>
          <p className="muted">
            {data.documents.length ? "勾选资料以生成知识提案，预计 1 次模型请求。" : "可先在知识库录入或导入设定。"}
          </p>
          {data.documents.map((d) => (
            <label className="checkRow" key={d.id}>
              <input
                type="checkbox"
                checked={ids.includes(d.id)}
                onChange={(e) => setIds(e.target.checked ? [...ids, d.id] : ids.filter((x) => x !== d.id))}
              />
              {d.title} · {d.status}
            </label>
          ))}
          <button
            disabled={disabled || !model || !ids.length || ids.length > 30}
            onClick={() =>
              run(async () => {
                await api.initialize({model, ids});
                await reload();
              })
            }
          >
            整理选中资料
          </button>
        </div>
      </div>
      <div hidden={view !== "trace"} className="assistantScroll assistantTrace">
        <button disabled={disabled} onClick={() => run(async () => setTrace(await api.taskTrace()))}>
          读取最近任务
        </button>
        {trace && (
          <>
            <p>
              {trace.status} · {trace.profile}
            </p>
            {trace.stages.map((stage) => (
              <details key={stage.name}>
                <summary>{stage.name}</summary>
                <pre>{JSON.stringify(stage.value, null, 2)}</pre>
              </details>
            ))}
          </>
        )}
        {data.copilotTrace.map((entry, index) => (
          <details key={index}>
            <summary>{entry.name}</summary>
            <pre>{JSON.stringify(entry, null, 2)}</pre>
          </details>
        ))}
      </div>
    </section>
  );
}

function TimelinePanel({
  data,
  api,
  run,
  reload,
  disabled,
  model,
}: {
  data: StudioData;
  api: StudioApi;
  run: (fn: () => Promise<void>) => void;
  reload: () => Promise<void>;
  disabled: boolean;
  model: string;
}) {
  const {confirmAction} = usePrompts();
  const [graph, setGraph] = useState(data.graph),
    [pointId, setPointId] = useState(data.graph.points[0]?.id??""),
    [placeName, setPlaceName] = useState(""),
    [rangeStart, setRangeStart] = useState(1),
    [rangeEnd, setRangeEnd] = useState(Math.min(5, Math.max(1, data.chapters.length)));
  const [sheet, setSheet] = useState<"event" | "places" | "knowledge" | "clues">("event");
  useStudioChanges(JSON.stringify(graph) !== JSON.stringify(data.graph) || !!placeName.trim());
  const point = graph.points.find((p) => p.id === pointId),
    edit = (change: Partial<StoryPoint>) =>
      setGraph((g) => ({...g, points: g.points.map((p) => (p.id === pointId ? {...p, ...change} : p))}));
  const pointOptions = graph.points.map((p) => (
    <option key={p.id} value={p.id}>
      {p.title} · 第{p.chapter}章
    </option>
  ));
  const placeOptions = graph.places.map((p) => (
    <option key={p.id} value={p.id}>
      {p.title}
    </option>
  ));
  return (
    <div className="studioSplit timelineWorkspace">
      <div className="studioList timelineRail">
        <div className="panelHeading">
          <h3>故事时间线</h3>
          <small>{graph.points.length} 个事件</small>
        </div>
        {graph.points.length === 0 && (
          <p className="panelBlank">
            {data.chapters.length ? "添加事件，或从正式正文提取提案。" : "提交正式章节后，即可标注故事事件。"}
          </p>
        )}
        {graph.points.length > 0 && <small>按故事内时间排序，独立于章节顺序。</small>}
        {graph.points.length > 0 && (
          <div className="timelineTrack">
            {[...graph.points]
              .sort((a, b) => a.tick - b.tick)
              .map((p) => (
                <button
                  className={"timelineEntry " + (pointId === p.id ? "active" : "")}
                  aria-current={pointId === p.id ? "true" : undefined}
                  key={p.id}
                  onClick={() => {
                    setPointId(p.id);
                    setSheet("event");
                  }}
                >
                  <small>
                    T{p.tick} · 第{p.chapter}章
                  </small>
                  <b>{p.title}</b>
                  <span>{p.actors.join("、")}</span>
                </button>
              ))}
          </div>
        )}
        <button
          disabled={disabled || !data.chapters.length}
          onClick={() => {
            const next: StoryPoint = {
              id: id(),
              title: "新事件",
              chapter: data.chapters.length,
              tick: Math.max(0, ...graph.points.map((p) => p.tick)) + 1,
              actors: [],
              causes: [],
              quote: "",
            };
            setGraph({...graph, points: [...graph.points, next]});
            setPointId(next.id);
            setSheet("event");
          }}
        >
          新增时间点
        </button>
        {!!data.chapters.length && (
          <>
            <h3>从正式正文提议标注</h3>
            <div className="toolbar">
              <Num min={1} label="提取起始章" value={rangeStart} onChange={setRangeStart} />
              <Num min={1} label="提取结束章" value={rangeEnd} onChange={setRangeEnd} />
            </div>
            <button
              disabled={disabled || !model || !data.chapters.length}
              onClick={() =>
                run(async () => {
                  if (!(await confirmAction("使用模型从选中章节提议图谱？可以在稿件的 AI 助手提案中批准。")))
                    return;
                  await api.graphExtract({start: rangeStart, end: rangeEnd, model});
                  await reload();
                })
              }
            >
              提取叙事图谱提案
            </button>
          </>
        )}
        <h3 className="panelDivider">叙事统计</h3>
        <dl className="labStats">
          <div>
            <dt>正式章节</dt>
            <dd>{data.analytics.chapters}</dd>
          </div>
          <div>
            <dt>已标注</dt>
            <dd>{data.analytics.annotatedChapters}</dd>
          </div>
          <div>
            <dt>未回收伏笔</dt>
            <dd>{data.analytics.unresolved}</dd>
          </div>
        </dl>
        {data.analytics.characters.map((c) => (
          <p key={c.entity}>
            {c.entity} · {c.chapters} 章 · 最近第{c.lastSeen}章
          </p>
        ))}
      </div>
      <div className="studioPane graphInspector">
        <div className="inspectorHeading">
          <h3>图谱记录</h3>
        </div>
        <nav className="graphTabs" aria-label="图谱记录类型">
          {(
            [
              ["event", "事件"],
              ["places", "地点"],
              ["knowledge", "人物信息"],
              ["clues", "伏笔"],
            ] as const
          ).map(([key, label]) => (
            <button key={key} aria-pressed={sheet === key} onClick={() => setSheet(key)}>
              {label}
            </button>
          ))}
        </nav>
        {sheet === "event" && !point && (
          <WorkspaceEmpty
            icon="graph"
            title="选择时间线上的事件"
            description={
              data.chapters.length
                ? "选择或新增事件后，可在这里核对因果与原文证据。"
                : "正式章节提交后，可从正文标注故事时间线。"
            }
          />
        )}

        {point && (
          <section className="studioCard" hidden={sheet !== "event"}>
            <h3>事件详情</h3>
            <Field label="名称">
              <input value={point.title} onChange={(e) => edit({title: e.target.value})} />
            </Field>
            <div className="fields2">
              <Field label="出处章节">
                <Num min={1} value={point.chapter} onChange={(chapter) => edit({chapter})} />
              </Field>
              <Field label="故事时间">
                <Num value={point.tick} onChange={(tick) => edit({tick})} />
              </Field>
            </div>
            <Field label="地点">
              <select value={point.place ?? ""} onChange={(e) => edit({place: e.target.value || undefined})}>
                <option value="">未指定</option>
                {placeOptions}
              </select>
            </Field>
            <Field label="参与人物（逗号分隔）">
              <input
                key={point.id}
                defaultValue={point.actors.join(",")}
                onBlur={(e) => edit({actors: csv(e.target.value)})}
              />
            </Field>
            <Field label="前置原因">
              <select
                multiple
                value={point.causes}
                onChange={(e) => edit({causes: [...e.target.selectedOptions].map((o) => o.value)})}
              >
                {graph.points
                  .filter((p) => p.id !== point.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="逐字原文证据">
              <textarea value={point.quote} onChange={(e) => edit({quote: e.target.value})} />
            </Field>
            <button
              disabled={disabled}
              onClick={async () => {
                if (!(await confirmAction("删除事件及引用它的因果、获知和伏笔关联？"))) return;
                setGraph({
                  ...graph,
                  points: graph.points
                    .filter((p) => p.id !== point.id)
                    .map((p) => ({...p, causes: p.causes.filter((x) => x !== point.id)})),
                  revelations: graph.revelations.filter((r) => r.point !== point.id && r.sourcePoint !== point.id),
                  knowledgeUses: (graph.knowledgeUses ?? []).filter((r) => r.point !== point.id),
                  foreshadows: graph.foreshadows.filter((f) => f.setup !== point.id && f.payoff !== point.id),
                });
                setPointId("");
              }}
            >
              删除事件
            </button>
          </section>
        )}
        <section className="studioCard" hidden={sheet !== "places"}>
          <h3>地点与移动</h3>
          {graph.places.map((p) => (
            <div className="toolbar" key={p.id}>
              <input
                value={p.title}
                onChange={(e) =>
                  setGraph((g) => ({
                    ...g,
                    places: g.places.map((x) => (x.id === p.id ? {...x, title: e.target.value} : x)),
                  }))
                }
              />
              <button
                disabled={
                  disabled ||
                  graph.points.some((x) => x.place === p.id) ||
                  graph.routes.some((r) => r.from === p.id || r.to === p.id)
                }
                onClick={() => setGraph((g) => ({...g, places: g.places.filter((x) => x.id !== p.id)}))}
              >
                删除
              </button>
            </div>
          ))}
          <div className="toolbar">
            <input placeholder="地点名称" value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
            <button
              disabled={disabled || !placeName.trim()}
              onClick={() => {
                setGraph((g) => ({...g, places: [...g.places, {id: id(), title: placeName}]}));
                setPlaceName("");
              }}
            >
              新增地点
            </button>
          </div>
          {graph.routes.map((r, i) => (
            <div className="toolbar" key={i}>
              <select
                value={r.from}
                onChange={(e) =>
                  setGraph((g) => ({
                    ...g,
                    routes: g.routes.map((x, j) => (j === i ? {...x, from: e.target.value} : x)),
                  }))
                }
              >
                {placeOptions}
              </select>
              <span>→</span>
              <select
                value={r.to}
                onChange={(e) =>
                  setGraph((g) => ({
                    ...g,
                    routes: g.routes.map((x, j) => (j === i ? {...x, to: e.target.value} : x)),
                  }))
                }
              >
                {placeOptions}
              </select>
              <Num
                value={r.minTicks}
                onChange={(minTicks) =>
                  setGraph((g) => ({...g, routes: g.routes.map((x, j) => (j === i ? {...x, minTicks} : x))}))
                }
              />
              <button
                disabled={disabled}
                onClick={() => setGraph((g) => ({...g, routes: g.routes.filter((_, j) => j !== i)}))}
              >
                删除
              </button>
            </div>
          ))}
          <button
            disabled={disabled || graph.places.length < 2}
            onClick={() =>
              setGraph((g) => ({
                ...g,
                routes: [...g.routes, {from: g.places[0].id, to: g.places[1].id, minTicks: 1}],
              }))
            }
          >
            新增单向移动约束
          </button>
        </section>
        <section className="studioCard" hidden={sheet !== "knowledge"}>
          <h3>角色获知</h3>
          {graph.revelations.map((r, i) => (
            <div key={r.id} className="studioCard">
              <Field label="人物">
                <input
                  value={r.person}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      revelations: g.revelations.map((x, j) => (j === i ? {...x, person: e.target.value} : x)),
                    }))
                  }
                />
              </Field>
              <Field label="获知事实">
                <input
                  value={r.fact}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      revelations: g.revelations.map((x, j) => (j === i ? {...x, fact: e.target.value} : x)),
                    }))
                  }
                />
              </Field>
              <Field label="获知事件">
                <select
                  value={r.point}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      revelations: g.revelations.map((x, j) => (j === i ? {...x, point: e.target.value} : x)),
                    }))
                  }
                >
                  {pointOptions}
                </select>
              </Field>
              <Field label="事实来源">
                <select
                  value={r.sourcePoint}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      revelations: g.revelations.map((x, j) => (j === i ? {...x, sourcePoint: e.target.value} : x)),
                    }))
                  }
                >
                  {pointOptions}
                </select>
              </Field>
              <button
                disabled={disabled}
                onClick={() => setGraph((g) => ({...g, revelations: g.revelations.filter((x) => x.id !== r.id)}))}
              >
                删除
              </button>
            </div>
          ))}
          <button
            disabled={disabled || !graph.points.length}
            onClick={() =>
              setGraph((g) => ({
                ...g,
                revelations: [
                  ...g.revelations,
                  {id: id(), person: "", fact: "", point: g.points[0].id, sourcePoint: g.points[0].id},
                ],
              }))
            }
          >
            新增获知记录
          </button>
        </section>
        <section className="studioCard" hidden={sheet !== "knowledge"}>
          <h3>角色使用信息</h3>
          {(graph.knowledgeUses ?? []).map((u, i) => (
            <div className="studioCard" key={u.id}>
              <Field label="人物">
                <input
                  value={u.person}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      knowledgeUses: (g.knowledgeUses ?? []).map((x, j) =>
                        j === i ? {...x, person: e.target.value} : x,
                      ),
                    }))
                  }
                />
              </Field>
              <Field label="使用事实（与获知记录一致）">
                <input
                  value={u.fact}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      knowledgeUses: (g.knowledgeUses ?? []).map((x, j) =>
                        j === i ? {...x, fact: e.target.value} : x,
                      ),
                    }))
                  }
                />
              </Field>
              <Field label="使用事件">
                <select
                  value={u.point}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      knowledgeUses: (g.knowledgeUses ?? []).map((x, j) =>
                        j === i ? {...x, point: e.target.value} : x,
                      ),
                    }))
                  }
                >
                  {pointOptions}
                </select>
              </Field>
              <button
                disabled={disabled}
                onClick={() =>
                  setGraph((g) => ({...g, knowledgeUses: (g.knowledgeUses ?? []).filter((x) => x.id !== u.id)}))
                }
              >
                删除
              </button>
            </div>
          ))}
          <button
            disabled={disabled || !graph.points.length}
            onClick={() =>
              setGraph((g) => ({
                ...g,
                knowledgeUses: [
                  ...(g.knowledgeUses ?? []),
                  {id: id(), person: "", fact: "", point: g.points[0].id},
                ],
              }))
            }
          >
            新增信息使用记录
          </button>
        </section>
        <section className="studioCard" hidden={sheet !== "clues"}>
          <h3>伏笔台账</h3>
          {graph.foreshadows.map((f, i) => (
            <div key={f.id} className="studioCard">
              <Field label="伏笔标题">
                <input
                  value={f.title}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      foreshadows: g.foreshadows.map((x, j) => (j === i ? {...x, title: e.target.value} : x)),
                    }))
                  }
                />
              </Field>
              <Field label="埋设事件">
                <select
                  value={f.setup}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      foreshadows: g.foreshadows.map((x, j) => (j === i ? {...x, setup: e.target.value} : x)),
                    }))
                  }
                >
                  {pointOptions}
                </select>
              </Field>
              <Field label="回收事件">
                <select
                  value={f.payoff ?? ""}
                  onChange={(e) =>
                    setGraph((g) => ({
                      ...g,
                      foreshadows: g.foreshadows.map((x, j) =>
                        j === i ? {...x, payoff: e.target.value || undefined} : x,
                      ),
                    }))
                  }
                >
                  <option value="">未回收</option>
                  {pointOptions}
                </select>
              </Field>
              <Field label="计划回收章（0=无）">
                <Num
                  value={f.dueChapter ?? 0}
                  onChange={(n) =>
                    setGraph((g) => ({
                      ...g,
                      foreshadows: g.foreshadows.map((x, j) => (j === i ? {...x, dueChapter: n || undefined} : x)),
                    }))
                  }
                />
              </Field>
              <button
                disabled={disabled}
                onClick={() => setGraph((g) => ({...g, foreshadows: g.foreshadows.filter((x) => x.id !== f.id)}))}
              >
                删除
              </button>
            </div>
          ))}
          <button
            disabled={disabled || !graph.points.length}
            onClick={() =>
              setGraph((g) => ({
                ...g,
                foreshadows: [...g.foreshadows, {id: id(), title: "新伏笔", setup: g.points[0].id}],
              }))
            }
          >
            新增伏笔
          </button>
        </section>
        {data.graphIssues.map((i, n) => (
          <p className={i.severity === "error" ? "error" : "notice"} key={n}>
            {i.message}
          </p>
        ))}
        <button
          className="primary"
          disabled={disabled || JSON.stringify(graph) === JSON.stringify(data.graph)}
          onClick={() =>
            run(async () => {
              if (!(await confirmAction("确认这些结构化叙事记录？"))) return;
              await api.storyGraph({graph, revision: data.revision, approved: true});
              await reload();
            })
          }
        >
          验证并保存叙事图谱
        </button>
      </div>
    </div>
  );
}
function MetaPanel({
  data,
  api,
  run,
  reload,
  disabled,initialTarget,onPin,
}: {
  initialTarget?:string;
  onPin?:(v:ReferenceView)=>void;
  data: StudioData;
  api: StudioApi;
  run: (fn: () => Promise<void>) => void;
  reload: () => Promise<void>;
  disabled: boolean;
}) {
  const {confirmAction} = usePrompts();
  const [entities, setEntities] = useState(data.entities),
    [constraints, setConstraints] = useState(data.constraints),
    [volumes, setVolumes] = useState(data.volumes);
  useStudioChanges(
    JSON.stringify([entities, constraints, volumes]) !==
      JSON.stringify([data.entities, data.constraints, data.volumes]),
  );
  const [entityMenu,setEntityMenu]=useState<{x:number;y:number;items:MenuItem[]}|null>(null);
  const [entityIndex, setEntityIndex] = useState(Math.max(0,data.entities.findIndex(e=>e.id===initialTarget))),
    entity = entities[entityIndex];
  const [dossierDoc,setDossierDoc]=useState<{title:string;body:string;status:string}|null>(null);
  const docId=entity?data.documents.find(d=>d.category==="character"&&[entity.id,...entity.aliases].includes(d.title))?.id:undefined;
  useEffect(()=>{let active=true;setDossierDoc(null);if(docId)void api.readDocument(docId).then(d=>{if(active)setDossierDoc(d)}).catch(()=>{});return()=>{active=false};},[api,docId]);
  const currentEvents=(data.latestEvents??[]).filter(e=>e.entityId===entity?.id);
  function pinEntity(e:EntityLink){run(async()=>{const match=data.documents.find(d=>d.category==="character"&&[e.id,...e.aliases].includes(d.title));const doc=match?await api.readDocument(match.id):null;const state=(data.latestEvents??[]).filter(x=>x.entityId===e.id).map(x=>x.field+"："+x.value+"（第"+x.chapter+"章）");onPin?.({title:e.id,detail:"人物与实体 · 只读档案",body:[doc?.body,"别名："+e.aliases.join("、"),"关联："+e.related.join("、"),...state].filter(Boolean).join("\n\n")});});}
  const [allRules,setAllRules]=useState(false);
  const updateEntity = (change: Partial<EntityLink>) =>
    setEntities((old) => old.map((x, i) => (i === entityIndex ? {...x, ...change} : x)));
  const updateRule = (i: number, change: Partial<Constraint>) =>
    setConstraints((old) => old.map((x, j) => (j === i ? ({...x, ...change} as Constraint) : x)));
  const resetRule = (i: number, type: Constraint["type"]) => {
    const {id, entity, field} = constraints[i],
      base = {id, entity, field};
    const next: Constraint =
      type === "enum"
        ? {...base, type, values: [""]}
        : type === "range"
          ? {...base, type, min: 0, max: 100}
          : type === "transition"
            ? {...base, type, from: "", to: ""}
            : {...base, type, value: "", otherEntity: "", otherField: "", otherValue: ""};
    setConstraints((old) => old.map((x, j) => (j === i ? next : x)));
  };
  function save(kind: "entities" | "constraints" | "volumes", value: unknown) {
    run(async () => {
      if (!(await confirmAction("确认更新当前工程的 " + kind + " 配置？"))) return;
      await api[kind](value);
      await reload();
    });
  }
  const shown = entities.slice(0, 35),
    positions = new Map(
      shown.map((e, i) => [
        e.id,
        {
          x: 230 + 170 * Math.cos((i / Math.max(1, shown.length)) * Math.PI * 2),
          y: 165 + 120 * Math.sin((i / Math.max(1, shown.length)) * Math.PI * 2),
        },
      ]),
    );
  return (
    <div className="studioSplit referenceWorkspace">{entityMenu&&<ContextMenu {...entityMenu} onClose={()=>setEntityMenu(null)}/>}
      <div className="studioList">
        <h3>人物与依赖</h3>
        {entities.map((e, i) => (
          <button
            className={"planNode " + (i === entityIndex ? "active" : "")}
            key={i}
            onContextMenu={ev=>{ev.preventDefault();if(disabled)return;setEntityMenu({x:ev.clientX,y:ev.clientY,items:[{label:"打开实体档案",icon:"book",run:()=>setEntityIndex(i)},{label:"在写作台分屏钉选",icon:"panel",disabled:!onPin,run:()=>pinEntity(e)},{label:"复制引用 @"+e.id,icon:"quote",run:()=>void navigator.clipboard.writeText("@"+e.id).catch(()=>{})},{label:"删除条目（待保存）",icon:"trash",danger:true,separator:true,run:()=>{setEntities(old=>old.filter((_,j)=>j!==i).map(x=>({...x,related:x.related.filter(r=>r!==e.id)})));setEntityIndex(0);}}]});}}
            onClick={() => setEntityIndex(i)}
          >
            <b>{e.id || "新实体"}</b>
            <small>{e.aliases.join("、")}</small>
          </button>
        ))}
        <button
          disabled={disabled}
          onClick={() => {
            setEntityIndex(entities.length);
            setEntities([...entities, {id: "", aliases: [], related: []}]);
          }}
        >
          新增实体
        </button>
      </div>
      <div className="studioPane">
        {entity&&<section className="studioCard dossierHeader"><span className="entityAvatar">{entity.id.slice(0,1)||"?"}</span><div><h2>{entity.id||"新实体"}</h2><small>人物与实体 · 本地故事圣经</small><div className="entityAliases">{entity.aliases.map((alias,i)=><span className="draftStamp" key={i}>{alias}</span>)}</div></div><div className="dossierStats"><div><small>出场章节</small><b>{data.analytics.characters.find(c=>c.entity===entity.id)?.chapters??0}</b></div><div><small>最近出场</small><b>{data.analytics.characters.find(c=>c.entity===entity.id)?.lastSeen??"—"}</b></div><div><small>关联实体</small><b>{entity.related.length}</b></div></div></section>}
        <div className="dossierColumns">
        {entity && (
          <section className="studioCard">
            <div className="panelHeading"><h3>实体档案</h3><button disabled={disabled||!onPin} onClick={()=>pinEntity(entity)}><Icon name="panel" size={15}/>钉选到写作台</button></div>{dossierDoc&&<div className="entityDocument"><h4>基础设定 · {dossierDoc.status}</h4><div className="referenceText">{dossierDoc.body}</div></div>}
            <Field label="唯一名称">
              <input
                value={entity.id}
                onChange={(e) => {
                  const previous = entity.id,
                    next = e.target.value;
                  setEntities((old) =>
                    old.map((x, i) =>
                      i === entityIndex
                        ? {...x, id: next}
                        : {...x, related: x.related.map((r) => (r === previous ? next : r))},
                    ),
                  );
                }}
              />
            </Field>
            <Field label="别名（逗号分隔）">
              <textarea
                defaultValue={entity.aliases.join("，")}
                key={"aliases-" + entityIndex}
                onBlur={(e) => updateEntity({aliases: csv(e.target.value)})}
              />
            </Field>
            <Field label="关联实体">
              <select
                multiple
                value={entity.related}
                onChange={(e) => updateEntity({related: [...e.target.selectedOptions].map((o) => o.value)})}
              >
                {entities
                  .filter((_, i) => i !== entityIndex)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.id}
                    </option>
                  ))}
              </select>
            </Field>
            <button
              disabled={disabled}
              onClick={() => {
                setEntities((old) =>
                  old
                    .filter((_, i) => i !== entityIndex)
                    .map((x) => ({...x, related: x.related.filter((r) => r !== entity.id)})),
                );
                setEntityIndex(0);
              }}
            >
              删除实体
            </button>
          </section>
        )}
        <button
          className="primary"
          disabled={disabled || JSON.stringify(entities) === JSON.stringify(data.entities)}
          onClick={() => save("entities", entities)}
        >
          保存人物与依赖
        </button>
        <section className="studioCard entityGraphCard">        <h3>实体关系图</h3>
        <svg className="relationshipGraph" viewBox="0 0 460 330" role="img" aria-label="实体关系图">
          {shown.flatMap((e) =>
            e.related
              .filter((r) => positions.has(r))
              .map((r) => {
                const a = positions.get(e.id)!,
                  b = positions.get(r)!;
                return <line key={e.id + ":" + r} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
              }),
          )}
          {shown.map((e) => {
            const a = positions.get(e.id)!;
            return (
              <g key={e.id}>
                <circle cx={a.x} cy={a.y} r={18} />
                <text x={a.x} y={a.y + 31} textAnchor="middle" fontSize="12">
                  {e.id.slice(0, 12)}
                </text>
              </g>
            );
          })}
        </svg>
        {entities.length > 35 && <small>图仅显示前35项，完整数据见列表。</small>}
</section>
        </div>
        {entity&&<section className="studioCard"><h3>最新史实状态</h3>{currentEvents.length?<div className="entityStates">{currentEvents.map(e=><article key={e.id}><b>{e.field} · {e.value}</b><small>第 {e.chapter} 章 · {e.kind??"state"}</small><p>{e.source.quote}</p></article>)}</div>:<p className="muted">该实体尚无已入库的状态记录。</p>}</section>}
        <div className="panelHeading"><h3>{entity&&!allRules?"人物状态约束":"世界规则"}</h3>{entity&&<button aria-pressed={allRules} onClick={()=>setAllRules(v=>!v)}>{allRules?"仅当前人物":"查看全部规则"}</button>}</div>
        {constraints.map((r, i) => (
          <section className="studioCard" key={i} hidden={!!entity&&!allRules&&r.entity!==entity.id}>
            <div className="fields2">
              <Field label="规则 ID">
                <input value={r.id} onChange={(e) => updateRule(i, {id: e.target.value})} />
              </Field>
              <Field label="类型">
                <select value={r.type} onChange={(e) => resetRule(i, e.target.value as Constraint["type"])}>
                  <option value="enum">允许值</option>
                  <option value="range">数值范围</option>
                  <option value="transition">禁止转换</option>
                  <option value="requires">前置条件</option>
                </select>
              </Field>
              <Field label="实体">
                <input value={r.entity} onChange={(e) => updateRule(i, {entity: e.target.value})} />
              </Field>
              <Field label="状态字段">
                <input value={r.field} onChange={(e) => updateRule(i, {field: e.target.value})} />
              </Field>
            </div>
            {r.type === "enum" ? (
              <Field label="允许值（逗号分隔）">
                <textarea
                  key={"enum-" + i}
                  defaultValue={r.values.join("，")}
                  onBlur={(e) => updateRule(i, {values: csv(e.target.value)})}
                />
              </Field>
            ) : r.type === "range" ? (
              <div className="fields2">
                <Field label="最小值">
                  <Num min={-1000000000} value={r.min} onChange={(min) => updateRule(i, {min})} />
                </Field>
                <Field label="最大值">
                  <Num min={-1000000000} value={r.max} onChange={(max) => updateRule(i, {max})} />
                </Field>
              </div>
            ) : r.type === "transition" ? (
              <div className="fields2">
                <Field label="禁止从">
                  <input value={r.from} onChange={(e) => updateRule(i, {from: e.target.value})} />
                </Field>
                <Field label="转换到">
                  <input value={r.to} onChange={(e) => updateRule(i, {to: e.target.value})} />
                </Field>
              </div>
            ) : (
              <>
                {(["value", "otherEntity", "otherField", "otherValue"] as const).map((key, j) => (
                  <Field key={key} label={["目标值", "前置实体", "前置字段", "前置值"][j]}>
                    <input value={r[key]} onChange={(e) => updateRule(i, {[key]: e.target.value})} />
                  </Field>
                ))}
              </>
            )}
            <button disabled={disabled} onClick={() => setConstraints((old) => old.filter((_, j) => i !== j))}>
              删除规则
            </button>
          </section>
        ))}
        <div className="toolbar">
          <button
            disabled={disabled}
            onClick={() =>
              setConstraints([
                ...constraints,
                {id: id(), entity: "", field: "resource:mana", type: "range", min: 0, max: 100},
              ])
            }
          >
            新增规则
          </button>
          <button
            className="primary"
            disabled={disabled || JSON.stringify(constraints) === JSON.stringify(data.constraints)}
            onClick={() => save("constraints", constraints)}
          >
            保存规则
          </button>
        </div>
        <h3>分卷边界</h3>
        {volumes.map((v, i) => (
          <div key={i} className="toolbar">
            <input
              value={v.title}
              onChange={(e) =>
                setVolumes((old) => old.map((x, j) => (i === j ? {...x, title: e.target.value} : x)))
              }
            />
            <Num
              min={1}
              value={v.startChapter}
              onChange={(startChapter) =>
                setVolumes((old) => old.map((x, j) => (i === j ? {...x, startChapter} : x)))
              }
            />
            <button disabled={disabled} onClick={() => setVolumes((old) => old.filter((_, j) => i !== j))}>
              删除
            </button>
          </div>
        ))}
        <div className="toolbar">
          <button
            disabled={disabled}
            onClick={() =>
              setVolumes([
                ...volumes,
                {title: "新卷", startChapter: volumes.length ? volumes.at(-1)!.startChapter + 1 : 1},
              ])
            }
          >
            新增卷
          </button>
          <button
            className="primary"
            disabled={disabled || JSON.stringify(volumes) === JSON.stringify(data.volumes)}
            onClick={() => save("volumes", volumes)}
          >
            保存分卷
          </button>
        </div>
      </div>
    </div>
  );
}
function MemoryPanel({
  data,
  api,
  run,
  reload,
  disabled,
  model,
}: {
  data: StudioData;
  api: StudioApi;
  run: (fn: () => Promise<void>) => void;
  reload: () => Promise<void>;
  disabled: boolean;
  model: string;
}) {
  const {confirmAction} = usePrompts();
  const [summary, setSummary] = useState({
    id: id(),
    start: 1,
    end: Math.min(5, Math.max(1, data.chapters.length)),
    text: "",
  });
  const savedSummary = data.summaries.find((s) => s.id === summary.id);
  useStudioChanges(
    savedSummary
      ? summary.text !== savedSummary.text ||
          summary.start !== savedSummary.start ||
          summary.end !== savedSummary.end
      : !!summary.text.trim(),
  );
  return (
    <div className="studioSplit memoryWorkspace">
      <div className="studioList">
        <div className="panelHeading"><h3>摘要区间</h3><small>{data.summaries.length} 条</small></div>
        <div className="memoryFilters"><span>全部 {data.summaries.length}</span><span>有效 {data.summaries.filter(s=>s.valid).length}</span><span>失效 {data.summaries.filter(s=>!s.valid).length}</span></div>
        {data.summaries.map((s) => (
          <button
            className={"planNode memoryItem "+(s.id===summary.id?"active ":"")+(!s.valid?"invalid":"")}
            key={s.id}
            onClick={() => setSummary({id: s.id, start: s.start, end: s.end, text: s.text})}
          >
            <b>
              第{s.start}–{s.end}章
            </b>
            <small>{s.valid ? "有效" : "原文已修改，摘要失效"}</small>
          </button>
        ))}
        <button
          onClick={() =>
            setSummary({id: id(), start: 1, end: Math.max(1, Math.min(5, data.chapters.length)), text: ""})
          }
        >
          新建摘要
        </button>
      </div>
      <div className="studioPane">
        <section className="studioCard memoryDetail"><div className="panelHeading"><h2>第 {summary.start}–{summary.end} 章 · 历史摘要</h2><span className={savedSummary?.valid?"draftStamp":"reviewBadge"}>{savedSummary?savedSummary.valid?"有效":"已失效":"未保存"}</span></div>
        {savedSummary&&!savedSummary.valid&&<p className="notice">正式原文已改变，当前摘要不再参与上下文。请核对原文后重新生成或更新。</p>}
        {savedSummary&&<p className="muted">原文校验指纹：<code>{savedSummary.digest.slice(0,16)}…</code></p>}
        <div className="fields2">
          <Field label="起始章">
            <Num min={1} value={summary.start} onChange={(start) => setSummary({...summary, start})} />
          </Field>
          <Field label="结束章">
            <Num min={1} value={summary.end} onChange={(end) => setSummary({...summary, end})} />
          </Field>
        </div>
        <p className="muted">
          每个摘要最多覆盖 50 章，原文摘要指纹变化后自动退出上下文。可分小段生成以满足模型预算。
        </p>
        <h3>原文覆盖范围</h3><div className="memorySourceTable"><table><thead><tr><th>章节</th><th>正式标题</th><th>字数</th></tr></thead><tbody>{data.chapters.filter(c=>c.number>=summary.start&&c.number<=summary.end).map(c=><tr key={c.number}><td>第 {c.number} 章</td><td>{c.title}</td><td>{c.chars.toLocaleString()}</td></tr>)}</tbody></table></div>
        <h3>当前摘要正文</h3>
        <textarea
          aria-label="章节摘要"
          rows={12}
          value={summary.text}
          onChange={(e) => setSummary({...summary, text: e.target.value})}
        />
        <div className="toolbar">
          <button
            disabled={disabled || !model || !data.chapters.length}
            onClick={() =>
              run(async () => {
                const r = await api.summaryGenerate({model, start: summary.start, end: summary.end});
                setSummary({...summary, text: r.text});
              })
            }
          >
            生成摘要提案
          </button>
          <button
            className="primary"
            disabled={disabled || !summary.text.trim()}
            onClick={() =>
              run(async () => {
                if (!(await confirmAction("已核对摘要与原文，确认保存？"))) return;
                await api.summarySave({...summary, revision: data.revision, approved: true});
                await reload();
              })
            }
          >
            确认摘要
          </button>
          {data.summaries.some((s) => s.id === summary.id) && (
            <button
              disabled={disabled}
              onClick={() =>
                run(async () => {
                  if (await confirmAction("删除此摘要？")) {
                    await api.summaryDelete({id: summary.id, revision: data.revision, approved: true});
                    await reload();
                  }
                })
              }
            >
              删除
            </button>
          )}
        </div></section>
      </div>
    </div>
  );
}
function BatchPanel({
  data,
  api,
  run,
  reload,
  disabled,
  model,
}: {
  data: StudioData;
  api: StudioApi;
  run: (fn: () => Promise<void>) => void;
  reload: () => Promise<void>;
  disabled: boolean;
  model: string;
}) {
  const {confirmAction} = usePrompts();
  const [number, setNumber] = useState(1),
    [edit, setEdit] = useState<Chapter | null>(null),
    [batch, setBatch] = useState<Candidate[]>([]),
    [impact, setImpact] = useState<{chapters: number[]; affected: number[]; review: number[]} | null>(null);
  const [graphText, setGraphText] = useState(""),
    [useGraph, setUseGraph] = useState(false),
    [history, setHistory] = useState<{id: number; created: number; chapters: number[]; revision: number}[]>([]),
    [eventChapter, setEventChapter] = useState<number | null>(null);
  const [opened, setOpened] = useState<Chapter | null>(null);
  const [step,setStep]=useState(1);
  const [verified,setVerified]=useState("");
  useStudioChanges(
    batch.length > 0 ||
      useGraph ||
      !!(edit && opened && (edit.body !== opened.body || edit.title !== opened.title)),
  );
  function add(extract: boolean) {
    if (!edit) return;
    run(async () => {
      const c = await api.batchPrepare({...edit, revision: data.revision, extract, model});
      setBatch((old) =>
        [...old.filter((x) => x.chapter.number !== c.chapter.number), c].sort(
          (a, b) => a.chapter.number - b.chapter.number,
        ),
      );
      setImpact(null);setVerified("");setStep(1);
    });
  }
  const payload = () => ({
    candidates: batch,
    revision: data.revision,
    ...(useGraph ? {graph: JSON.parse(graphText)} : {}),
  });
  const validated=!!impact&&verified===JSON.stringify(payloadSafe());
  function payloadSafe(){try{return payload();}catch{return null;}}
  return (
    <div className="studioSplit revisionWorkspace batchWorkspace">
      <div className="studioList">
        <h3>原子修订批次</h3>
        <button disabled={disabled} onClick={() => run(async () => setHistory(await api.revisionBatches()))}>
          查看修订批次历史
        </button>
        {history.map((h, i) => (
          <div className="studioCard" key={h.id}>
            <small>
              {new Date(h.created).toLocaleString()} · 第 {h.chapters.join("、")} 章
            </small>
            {i === 0 && (
              <button
                disabled={disabled}
                onClick={() =>
                  run(async () => {
                    if (await confirmAction("将最新批次的原稿、状态与图谱作为新修订恢复？仍需通过完整校验。")) {
                      await api.rollbackBatch({id: h.id, revision: data.revision, approved: true});
                      await reload();
                    }
                  })
                }
              >
                回滚最新批次
              </button>
            )}
          </div>
        ))}
        <p>一次提交多章，同时验证后续状态及图谱。</p>
        <div className="toolbar">
          <Num min={1} label="章节编号" value={number} onChange={setNumber} />
          <button
            disabled={disabled}
            onClick={() =>
              run(async () => {
                const chapter =
                  batch.find((c) => c.chapter.number === number)?.chapter ?? (await api.readChapter(number));
                setOpened(chapter);
                setEdit(chapter);
              })
            }
          >
            打开章节
          </button>
        </div>
        {batch.map((c) => (
          <section key={c.chapter.number} className="studioCard">
            <button
              onClick={() => {
                setOpened(c.chapter);
                setEdit(c.chapter);
              }}
            >
              {c.chapter.title}
            </button>
            <small> · {c.events.length} 项状态</small>
            <button
              disabled={disabled}
              onClick={() => {
                setBatch((old) => old.filter((x) => x !== c));
                setImpact(null);
              }}
            >
              移除
            </button>
          </section>
        ))}
      </div>
      <div className="studioPane">
        <nav className="batchSteps" aria-label="跨章修订流程">{["选取与编辑","全局影响校验","原子提交 / 回滚"].map((label,i)=><button key={label} disabled={disabled||(i>0&&!validated)} aria-current={step===i+1?"step":undefined} onClick={()=>setStep(i+1)}><span>{i+1}</span><b>{label}</b>{i<2&&<Icon name="chevron" size={15}/>}</button>)}</nav>
        {step===1&&<section className="studioCard batchEditCard"><div className="panelHeading"><h3>选择修订章节</h3><span className="draftStamp">{batch.length} 章已准备</span></div>
        <div className="batchChapterTable"><table><thead><tr><th>章节</th><th>标题</th><th>状态</th></tr></thead><tbody>{data.chapters.map(ch=><tr key={ch.number} onClick={()=>setNumber(ch.number)}><td>{ch.number}</td><td><button className="quiet" disabled={disabled} onClick={()=>{setNumber(ch.number);run(async()=>{const item=batch.find(c=>c.chapter.number===ch.number)?.chapter??await api.readChapter(ch.number);setOpened(item);setEdit(item);})}}>{ch.title}</button></td><td>{batch.some(c=>c.chapter.number===ch.number)?"已准备":"未选择"}</td></tr>)}</tbody></table></div>
        {edit && (
          <>
            <Field label="修订标题">
              <input value={edit.title} onChange={(e) => setEdit({...edit, title: e.target.value})} />
            </Field>
            <textarea
              className="historyEditor"
              aria-label="批次正文"
              value={edit.body}
              onChange={(e) => setEdit({...edit, body: e.target.value})}
            />
            <div className="toolbar">
              <button disabled={disabled} onClick={() => add(false)}>
                保留旧状态加入批次
              </button>
              <button disabled={disabled || !model} onClick={() => add(true)}>
                提取新状态加入批次
              </button>
            </div>
          </>
        )}
        {batch.map((c) => (
          <details key={c.chapter.number}>
            <summary>第{c.chapter.number}章状态提议</summary>
            <button disabled={disabled} onClick={() => setEventChapter(c.chapter.number)}>
              编辑本章状态提议
            </button>
            {eventChapter === c.chapter.number && (
              <EventEditor
                key={c.chapter.number}
                events={c.events}
                chapter={c.chapter.number}
                body={c.chapter.body}
                busy={disabled}
                onClose={() => setEventChapter(null)}
                onSave={(events) => {
                  setBatch((old) => old.map((x) => (x.chapter.number === c.chapter.number ? {...x, events} : x)));
                  setImpact(null);
                  setEventChapter(null);
                }}
              />
            )}
            {c.events.map((e) => (
              <p key={e.id}>
                {e.entityId} · {e.field}：{e.value} · {e.source.quote}
              </p>
            ))}
          </details>
        ))}
        <label className="checkRow">
          <input
            type="checkbox"
            checked={useGraph}
            onChange={(e) => {
              setUseGraph(e.target.checked);
              setGraphText(JSON.stringify(data.graph, null, 2));
              setImpact(null);
            }}
          />{" "}
          同时替换受影响的叙事图谱（高级）
        </label>
        {useGraph && (
          <textarea
            rows={10}
            value={graphText}
            onChange={(e) => {
              setGraphText(e.target.value);
              setImpact(null);
            }}
          />
        )}
        <div className="toolbar">
          <button className="primary"
            disabled={disabled || !batch.length || !!(edit&&opened&&(edit.body!==opened.body||edit.title!==opened.title)&&!batch.some(c=>JSON.stringify(c.chapter)===JSON.stringify(edit)))}
            onClick={() => run(async () => {const request=payload();const response=await api.batchImpact(request);setImpact(response);setVerified(JSON.stringify(request));setStep(2);})}
          >
            验证完整批次
          </button>
        </div></section>}
        {step===2&&impact&&<section className="studioCard batchImpactCard"><div className="panelHeading"><h3>全局影响校验结果</h3><span className={validated?"draftStamp":"reviewBadge"}>{validated?"已验证":"需要重新验证"}</span></div><div className="batchMetrics">{[["修订章节",impact.chapters.length],["直接关联",impact.affected.length],["待复核章节",impact.review.length]].map(([label,value])=><div key={label}><small>{label}</small><b>{value}</b></div>)}</div><h3>影响范围</h3><table className="memorySourceTable"><thead><tr><th>类型</th><th>章节</th></tr></thead><tbody><tr><td>修订</td><td>{impact.chapters.join("、")||"无"}</td></tr><tr><td>直接关联</td><td>{impact.affected.join("、")||"无"}</td></tr><tr><td>待复核</td><td>{impact.review.join("、")||"无"}</td></tr></tbody></table><p className="notice">待复核章节会保留复核标记；只有经过作者确认的批次才会提交。</p><div className="toolbar"><button onClick={()=>setStep(1)}>返回编辑</button><button className="primary" disabled={!validated||disabled} onClick={()=>setStep(3)}>进入提交确认</button></div></section>}
        {step===3&&impact&&<section className="studioCard batchImpactCard"><div className="panelHeading"><h3>原子提交预览</h3><span className={validated?"draftStamp":"reviewBadge"}>{validated?"已验证":"校验已过期"}</span></div><p>当前工程 revision {data.revision} · {batch.length} 章 · {batch.reduce((n,c)=>n+c.events.length,0)} 项状态变更</p><div className="memorySourceTable"><table><thead><tr><th>章节</th><th>标题</th><th>状态变更</th></tr></thead><tbody>{batch.map(c=><tr key={c.chapter.number}><td>{c.chapter.number}</td><td>{c.chapter.title}</td><td>{c.events.length}</td></tr>)}</tbody></table></div><p className="notice">本批改动将一次性提交。提交后可从修订批次历史回滚最新批次。</p><div className="toolbar"><button disabled={disabled} onClick={()=>setStep(2)}>返回影响校验</button>
          <button
            className="primary"
            disabled={disabled || !validated}
            onClick={() =>
              run(async () => {
                if (!(await confirmAction("确认提交这些章节和关联状态？所有改动将一次性提交。"))) return;
                await api.batchCommit({...payload(), approved: true});
                await reload();
              })
            }
          >
            提交原子修订
          </button>
        </div>
        {impact && (
          <p className="notice">
            修订 {impact.chapters.join("、")}；直接关联 {impact.affected.join("、") || "无"}；待复核{" "}
            {impact.review.length} 章。
          </p>
        )}</section>}
      </div>
    </div>
  );
}
function HistoryPanel({
  data,
  api,
  run,
  reload,
  disabled,
  initialChapter,
  openInManuscript,
}: {
  data: StudioData;
  api: StudioApi;
  run: (fn: () => Promise<void>) => void;
  reload: () => Promise<void>;
  disabled: boolean;
  initialChapter?: number;
  openInManuscript: (number: number, replacement?: Chapter) => void;
}) {
  const [number, setNumber] = useState(initialChapter ?? data.chapters[0]?.number ?? 1);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [versions, setVersions] = useState<Awaited<ReturnType<StudioApi["canonVersions"]>>>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [diffView,setDiffView]=useState<"split"|"inline"|"read">("split");
  const [onlyChanges,setOnlyChanges]=useState(false);
  const prior = versions.find((version) => version.id === chosen);
  async function open(n: number) {
    const [current, previous] = await Promise.all([api.readChapter(n), api.canonVersions(n)]);
    setNumber(n);
    setChapter(current);
    setVersions(previous);
    setChosen(null);
  }
  useEffect(() => {
    if (initialChapter) run(() => open(initialChapter));
  }, []);
  return (
    <div className="studioSplit revisionWorkspace">
      <aside className="studioList" aria-label="章节版本目录">
        <div className="panelHeading">
          <h3>章节</h3>
          <small>{data.chapters.length} 章</small>
        </div>
        {data.chapters.length > 0 && (
          <div className="chapterOpen">
            <select
              aria-label="选择正式章节"
              value={number}
              disabled={disabled}
              onChange={(e) => setNumber(Number(e.target.value))}
            >
              {data.chapters.map((item) => (
                <option key={item.number} value={item.number}>
                  {item.title}
                </option>
              ))}
            </select>
            <button disabled={disabled} onClick={() => run(() => open(number))}>
              查看版本
            </button>
          </div>
        )}
        {data.historyReview.length > 0 && (
          <>
            <h3>待复核章节</h3>
            {data.historyReview.map((n) => (
              <button key={n} disabled={disabled} onClick={() => run(() => open(n))}>
                第 {n} 章
              </button>
            ))}
          </>
        )}
        {chapter && (
          <>
            <h3>版本记录</h3>
            <button aria-current={chosen === null ? "true" : undefined} onClick={() => setChosen(null)}>
              当前版本
            </button>
            {versions.map((version) => (
              <button
                key={version.id}
                aria-current={chosen === version.id ? "true" : undefined}
                onClick={() => setChosen(version.id)}
              >
                {new Date(version.created).toLocaleString()}
              </button>
            ))}
          </>
        )}
      </aside>
      <section className="studioPane">
        {!chapter ? (
          <WorkspaceEmpty
            icon="history"
            title={data.chapters.length ? "检查章节的保存记录" : "暂无已保存章节"}
            description={
              data.chapters.length
                ? "选择章节即可查看它的当前版本与归档版本。"
                : "保存第一章后，后续修改会在这里留下版本记录。"
            }
          />
        ) : (
          <>
            <header className="outlineEditorHeader">
              <div>
                <small>{prior ? "归档版本" : "当前版本"}</small>
                <h2>{prior?.candidate.chapter.title ?? chapter.title}</h2>
              </div>
              <button
                disabled={disabled}
                onClick={() => openInManuscript(chapter.number, prior?.candidate.chapter)}
              >
                {prior ? "载入到稿件" : "在稿件中打开"}
              </button>
            </header>
            {data.historyReview.includes(chapter.number) && (
              <div className="notice">
                <p>这一章可能受前文改动影响。</p>
                <button
                  disabled={disabled}
                  onClick={() =>
                    run(async () => {
                      await api.historyAcknowledge({
                        number: chapter.number,
                        revision: data.revision,
                        approved: true,
                      });
                      await reload();
                    })
                  }
                >
                  标记已复核
                </button>
              </div>
            )}
            {prior&&<div className="versionComparisonToolbar"><div><b>对比版本</b><span className="versionTag">A · {new Date(prior.created).toLocaleString()}</span><span className="versionTag">B · 当前版本</span></div><div><label className="checkRow"><input type="checkbox" checked={onlyChanges} onChange={e=>setOnlyChanges(e.target.checked)}/>仅显示差异</label><select aria-label="版本对比模式" value={diffView} onChange={e=>setDiffView(e.target.value as typeof diffView)}><option value="split">并排对照</option><option value="inline">行内 Diff</option><option value="read">纯净阅读</option></select></div></div>}
            {prior&&diffView==="split"?<div className="versionSplit" aria-label="并排版本对比">{(["A","B"] as const).map(side=><article key={side}><header><span>{side}</span><b>{side==="A"?"归档版本":"当前版本"}</b><small>{side==="A"?new Date(prior.created).toLocaleString():"当前"}</small></header><h2>{side==="A"?prior.candidate.chapter.title:chapter.title}</h2>{diffLines(prior.candidate.chapter.body,chapter.body).filter(line=>(side==="A"?line.kind!=="add":line.kind!=="remove")&&(!onlyChanges||line.kind==="add"||line.kind==="remove")).map((line,i)=><p key={i} className={line.kind}>{line.text||" "}</p>)}</article>)}</div>:prior&&diffView==="inline"? (
              <div className="preview diff versionDiff" aria-label="与当前版本的差异">
                {diffLines(prior.candidate.chapter.body, chapter.body).filter(l=>!onlyChanges||l.kind==="add"||l.kind==="remove").map((line, index) => (
                  <div key={index} className={line.kind}>
                    {line.kind === "add" ? "+ " : line.kind === "remove" ? "− " : "  "}
                    {line.text}
                  </div>
                ))}
              </div>
            ) : (
              <div className="versionProse">{chapter.body}</div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export const studioViews = [
  {id: "plan", label: "大纲规划", icon: "outline", detail: "组织全书、分卷、剧情单元、章节与场景"},
  {id: "timeline", label: "叙事图谱", icon: "graph", detail: "梳理事件顺序、地点与因果"},
  {id: "meta", label: "知识与规则", icon: "archive", detail: "维护人物、世界设定和分卷"},
  {id: "memory", label: "历史记忆", icon: "book", detail: "整理可用于后续创作的章节摘要"},
  {id: "history", label: "版本历史", icon: "history", detail: "查看章节保存记录、比较版本和复核关联章节"},
  {id: "batch", label: "跨章修订", icon: "page", detail: "统一校验一组章节的正文与状态"},
] as const satisfies readonly {id: string; label: string; icon: IconName; detail: string}[];
export type StudioPage = (typeof studioViews)[number]["id"];

const ignoreDirty = () => {};
export function AuthorStudio({
  api,
  model,
  busy,
  run: outerRun,
  onChange,
  onGoal,
  page,
  initialChapter,
  onDirtyChange,
  assistant,
  onOpenChapter,initialTarget,onPinReference,
}: {
  api: StudioApi;
  model: string;
  busy: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  onChange: () => Promise<void>;
  onGoal: (s: string) => void;
  page: StudioPage | "assistant";
  initialChapter?: number;
  initialTarget?:string;
  onPinReference?:(v:ReferenceView)=>void;
  onDirtyChange?: (dirty: boolean) => void;
  assistant?: AssistantControls;
  onOpenChapter?: (number: number, replacement?: Chapter) => void;
}) {
  const [data, setData] = useState<StudioData | AssistantData | null>(null),
    [epoch, setEpoch] = useState(0),
    [error, setError] = useState("");
  const assistantActive = page === "assistant";
  const [loadAttempt, setLoadAttempt] = useState(0);
  async function reload() {
    setData(await (assistantActive ? api.assistantStatus() : api.studioStatus()));
    setEpoch((x) => x + 1);
    await onChange();
  }
  const run = (fn: () => Promise<void>) => {
    void outerRun(async () => {
      setError("");
      try {
        await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  };
  useEffect(() => {
    let active = true;
    void (assistantActive ? api.assistantStatus() : api.studioStatus())
      .then((snapshot) => {
        if (active) setData(snapshot);
      })
      .catch((error) => {
        if (active) setError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, [api, assistantActive, loadAttempt]);
  const shared = {api, run, reload, disabled: busy};
  let panel: React.ReactNode = (
    <div className="studioPane">
      <p role="status">{error ? "页面未能加载" : assistantActive ? "正在加载对话…" : "正在加载页面…"}</p>
      {error && <button onClick={() => {setError("");setLoadAttempt(value => value + 1);}}>重新加载</button>}
    </div>
  );
  if (data && assistantActive && assistant) {
    panel = <CopilotPanel data={data} {...shared} model={model} useGoal={onGoal} controls={assistant} />;
  } else if (data && "plan" in data) {
    const panelProps = {data, ...shared};
    switch (page) {
      case "plan":
        panel = <PlanPanel {...panelProps} useGoal={onGoal} initialTarget={initialTarget} onPin={onPinReference}/>;
        break;
      case "timeline":
        panel = <TimelinePanel {...panelProps} model={model} />;
        break;
      case "meta":
        panel = <MetaPanel {...panelProps} initialTarget={initialTarget} onPin={onPinReference}/>;
        break;
      case "memory":
        panel = <MemoryPanel {...panelProps} model={model} />;
        break;
      case "history":
        panel = onOpenChapter && (
          <HistoryPanel {...panelProps} initialChapter={initialChapter} openInManuscript={onOpenChapter} />
        );
        break;
      case "batch":
        panel = <BatchPanel {...panelProps} model={model} />;
        break;
    }
  }
  return (
    <div className={assistant ? "assistantBody" : "studioBody"} data-page={page}>
      {error && (
        <p role="alert" className="error dialogError">
          {error.replace(/^Error invoking remote method '[^']+': Error: /, "")}
        </p>
      )}
      <StudioChanges.Provider key={assistant ? "assistant" : epoch} value={onDirtyChange ?? ignoreDirty}>
        {panel}
      </StudioChanges.Provider>
    </div>
  );
}

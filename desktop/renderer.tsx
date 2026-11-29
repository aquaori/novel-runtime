import React, {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import type {Candidate, Chapter, WorkingCopy} from "../src/store.js";
import type {Volume} from "../src/library.js";
import type {EntityLink} from "../src/retrieval.js";
import type {Constraint} from "../src/constraints.js";
import type {CompiledContext} from "../src/context.js";
import {defaultKnowledge, knowledgeStatuses, knowledgeCategories, type KnowledgeMeta} from "../src/knowledge.js";
import type {Finding} from "../src/audit.js";
import type {ProjectConfig} from "../src/project-config.js";
import type {NarrativeEvent} from "../src/narrative.js";
import type {PlanNode} from "../src/planner.js";
import {sceneTypes, type Scene} from "../src/skills.js";
import {diffLines} from "../src/diff.js";
import {AuthorStudio, type StudioApi, type StudioPage, studioViews} from "./studio.js";
import {ManuscriptEditor} from "./rich-editor.js";
import {EventEditor} from "./event-editor.js";
import {LabPanel, type LabApi} from "./lab-panel.js";
import {Dialog, DialogHeader, Icon, type IconName, usePrompts, PromptProvider, PanelResize, useTheme} from "./ui.js";
import {UpdatePanel, type UpdateApi} from "./update-panel.js";
import {resolveTaskLength} from "../src/task-length.js";
import {chooseProfile, callCeiling, type WorkflowChoice} from "../src/adaptive.js";
import {CommandPalette, ContextMenu, type Command, type MenuItem, type ReferenceView} from "./redesign.js";
type Status = {
  historyReview: number[];
  embedding: {indexed: number; total: number} | null;
  project: string;
  projects: {id: string; title: string}[];
  volumes: Volume[];
  plan:PlanNode[];
  working: WorkingCopy | null;
  entities: EntityLink[];
  constraints: Constraint[];
  latestEvents: NarrativeEvent[];
  usage: {stage: string; model: string; input: number; output: number; total: number; calls: number}[];
  findings: Finding[];
  chapters: {number: number; title: string; chars: number}[];
  documents: ({id: string; title: string; required: boolean; chars: number} & KnowledgeMeta)[];
  revision: number;
  account: string | null;
  draft: Candidate | null;
  job: {
    id: string;
    status: string;
    stages: string[];
    model: string;
    recoverable?: boolean;
    review?: string;
    included?: string[];
  } | null;
  skill: string[];
  branch: string;
  branches: string[];
  branchInfo: {name:string;parent:string|null;through:number|null;chapters:number|null}[];
  config: ProjectConfig;
  demo: boolean;
  accounts: {id: string; label: string; connected: boolean}[];
  activeAccount: string | null;
};
type Result = {candidate: Candidate; review?: string; included?: string[]; findings: Finding[]};
type Api = {
  saveChapter(a: unknown): Promise<Chapter>;
  exportChapter(n:number):Promise<boolean>;
  deleteChapter(a:unknown):Promise<{path:string}|null>;
  archiveBranch(a:unknown):Promise<{path:string}|null>;
  archiveProject(a:unknown):Promise<{path:string}|null>;
  bookArchive(): Promise<boolean>;
  bookRestore(): Promise<boolean>;
  quickEdit(a: unknown): Promise<string>;
  archive(): Promise<boolean>;
  semanticAudit(a: unknown): Promise<Result>;
  draftGraph(a: unknown): Promise<Result>;
  backfill(a: unknown): Promise<Candidate>;
  backfillCommit(a: unknown): Promise<boolean>;
  benchmark(a: unknown): Promise<{id: string; path: string} | null>;
  recover(): Promise<Chapter>;
  embed(): Promise<{indexed: number; total: number}>;
  readChapter(n: number): Promise<Chapter>;
  readDocument(id: string): Promise<{id: string; title: string; body: string; required: boolean} & KnowledgeMeta>;
  project(a: unknown): Promise<boolean>;
  volumes(a: unknown): Promise<boolean>;
  entities(a: unknown): Promise<boolean>;
  constraints(a: unknown): Promise<boolean>;
  inspect(a: unknown): Promise<CompiledContext>;
  versions(a: number): Promise<{id: number; candidate: Candidate; created: number}[]>;
  history(a: number): Promise<{entity: string; field: string; value: string}[]>;
  working(a: unknown): Promise<boolean>;
  importChapters(): Promise<number>;
  manual(a: unknown): Promise<Result>;
  backup(): Promise<boolean>;
  restore(a: unknown): Promise<boolean>;
  deepReference(): Promise<boolean>;
  clearDeep(): Promise<boolean>;
  onProgress(cb: (type: string, data: string) => void): () => void;
  usage(): Promise<void>;
  config(a: ProjectConfig): Promise<boolean>;
  branch(a: unknown): Promise<boolean>;
  importDocuments(): Promise<number>;
  cancel(): Promise<boolean>;
  revise(a: unknown): Promise<Result>;
  events(a: unknown): Promise<Result>;
  skill(a: unknown): Promise<boolean>;
  deleteDocument(id: string): Promise<boolean>;
  resume(): Promise<Result>;
  discard(): Promise<boolean>;
  status(): Promise<Status>;
  login(a?: unknown): Promise<unknown>;
  selectAccount(id: string): Promise<unknown>;
  forget(): Promise<{revoked: boolean}>;
  models(): Promise<{slug: string; name: string}[]>;
  document(a: unknown): Promise<unknown>;
  generate(a: unknown): Promise<Result>;
  prepare(a: unknown): Promise<Result>;
  commit(a: unknown): Promise<unknown>;
  export(): Promise<boolean>;
};
const api = (window as unknown as {novel: Api & StudioApi & LabApi & UpdateApi}).novel;
const sceneLabels = Object.fromEntries(
  sceneTypes.map((scene, index) => [
    scene,
    [
      "日常",
      "战斗",
      "悬疑",
      "关系",
      "过渡",
      "智斗",
      "时间跳跃",
      "探索",
      "群像",
      "高潮",
      "结局",
      "卷结构",
      "中段节奏",
    ][index],
  ]),
);
type DeskTab = "assistant" | "compose" | "review" | "reference";
type WorkspacePage = "manuscript" | "knowledge" | "lab" | "branches" | StudioPage;
const workspaces: {page: WorkspacePage; label: string; icon: IconName}[] = [
  {page: "manuscript", label: "稿件", icon: "pen"},
  {page: "knowledge", label: "知识库", icon: "archive"},
  {page: "history", label: "版本历史", icon: "history"},
];
const workspaceGroups = [
  [
    {page: "history", label: "章节版本"},
    {page: "batch", label: "跨章修订"},
    {page: "branches", label: "剧情分支管理"},
  ],
  [
    {page: "knowledge", label: "世界观与设定"},
    {page: "plan", label: "大纲规划"},
    {page: "meta", label: "人物与实体"},
    {page: "timeline", label: "叙事图谱"},
    {page: "memory", label: "长程记忆"},
  ],
] satisfies {page: WorkspacePage; label: string}[][];

const stageNames: Record<string, string> = {
  plan: "正在规划",
  write: "正在创作",
  review: "正在审稿",
  events: "正在提取状态",
  audit: "正在核验",
  graph: "正在提取图谱",
  revision: "正在修订",
};
const modelPreference = "novel-runtime.preferred-model";
function preferredModel() {
  try {
    return localStorage.getItem(modelPreference) ?? "";
  } catch {
    return "";
  }
}

function layoutWidth(key: string, fallback: number, min: number, max: number) {
  try {
    const width = Number(localStorage.getItem("novel-runtime." + key));
    return width >= min && width <= max ? width : fallback;
  } catch {
    return fallback;
  }
}
function App() {
  const {confirmAction} = usePrompts();
  const {theme, toggleTheme} = useTheme();
  const [deskTab, setDeskTab] = useState<DeskTab>("assistant");
  const inspectorActive=deskTab==="review"||deskTab==="reference";
  const [inspectorWidth,setInspectorWidth]=useState(()=>layoutWidth("inspector",608,340,760));
  const [eventSeed,setEventSeed]=useState<{quote:string;kind:NarrativeEvent["kind"]}|null>(null);
  const [locate,setLocate]=useState<{text:string;nonce:number}|null>(null);
  const [assistantMessage, setAssistantMessage] = useState("");
  const [paletteOpen,setPaletteOpen]=useState(false);
  const [menu,setMenu]=useState<{x:number;y:number;items:MenuItem[];heading?:string;width?:number}|null>(null);
  const [tabs,setTabs]=useState<number[]>([]);
  const [referenceView,setReferenceView]=useState<ReferenceView|null>(null);
  const [closedVolumes,setClosedVolumes]=useState<number[]>([]);
  const [onlyReview,setOnlyReview]=useState(false);
  const [settingsSection,setSettingsSection]=useState<"account"|"skill"|"parameters"|"library"|"lab"|"appearance">("account");
  const [settingsConfig,setSettingsConfig]=useState<ProjectConfig|null>(null);
  const [appearance,setAppearance]=useState(()=>{try{const a=JSON.parse(localStorage.getItem("novel-runtime.appearance")||"null");return {font:a?.font==="sans"?"sans":"serif",size:[15,16,17,18,20,22].includes(a?.size)?Number(a.size):17,width:[620,720,780,860,960].includes(a?.width)?Number(a.width):780}}catch{return {font:"serif",size:17,width:780}}});
  useEffect(()=>{try{localStorage.setItem("novel-runtime.appearance",JSON.stringify(appearance))}catch{}},[appearance]);
  const [toast,setToast]=useState("");
  const [volumeEdit,setVolumeEdit]=useState<{original:number|null;title:string;start:number}|null>(null);
  const [branchSelection,setBranchSelection]=useState("");
  const [docCategoryFilter,setDocCategoryFilter]=useState("");
  const [docStatusFilter,setDocStatusFilter]=useState("");
  const [docSearch,setDocSearch]=useState("");
  const [rewrite,setRewrite]=useState<{scope:string;chapter:Chapter;selection:string;instruction:string;next?:string}|null>(null);
  const [referenceWidth,setReferenceWidth]=useState(270);
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth > 960),
    [shelfOpen, setShelfOpen] = useState(false),
    [shelfCollapsed, setShelfCollapsed] = useState(false);
  const [shelfWidth, setShelfWidth] = useState(() => layoutWidth("shelf", 260, 176, 360));
  const [deskWidth, setDeskWidth] = useState(() => layoutWidth("desk", 370, 290, 560));
  useEffect(() => {
    try {
      localStorage.setItem("novel-runtime.shelf", String(shelfWidth));
      localStorage.setItem("novel-runtime.desk", String(deskWidth));
      localStorage.setItem("novel-runtime.inspector",String(inspectorWidth));
    } catch {}
  }, [shelfWidth, deskWidth,inspectorWidth]);
  const [utility, setUtility] = useState<"project" | "settings" | null>(null);
  const [restoreName, setRestoreName] = useState("");
  const skipTarget = useRef<HTMLElement>(null);
  const workspaceTarget = useRef<HTMLElement>(null);
  const [route, setRoute] = useState<{page: WorkspacePage; chapter?: number;target?:string}>({page: "manuscript"});
  const [workspaceDirty, setWorkspaceDirty] = useState(false);
  const manuscriptActive = route.page === "manuscript";
  const studioView = studioViews.find((view) => view.id === route.page);
  const workspaceGroup = workspaceGroups.find((group) => group.some((view) => view.page === route.page));
  const activeNav = workspaceGroup?.[0]?.page ?? route.page;
  const [guide, setGuide] = useState(false),
    [focusMode, setFocusMode] = useState(false);
  const [profile, setProfile] = useState<WorkflowChoice>("standard"),
    [verifySemantics, setVerifySemantics] = useState(false),
    [extractGraph, setExtractGraph] = useState(false),
    [lengthMode, setLengthMode] = useState("auto"),
    [minLength, setMinLength] = useState(200),
    [maxLength, setMaxLength] = useState(600);
  const [status, setStatus] = useState<Status | null>(null),
    [models, setModels] = useState<{slug: string; name: string}[]>([]),
    [model, setModel] = useState(preferredModel);
  useEffect(() => {
    if (!models.some((option) => option.slug === model)) return;
    try {
      localStorage.setItem(modelPreference, model);
    } catch {}
  }, [model, models]);
  const [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [goal, setGoal] = useState(""),
    [query, setQuery] = useState(""),
    [scene, setScene] = useState("daily"),
    [extraScenes, setExtraScenes] = useState<Scene[]>([]);
  const [docId, setDocId] = useState("world"),
    [docTitle, setDocTitle] = useState("世界观"),
    [docBody, setDocBody] = useState(""),
    [required, setRequired] = useState(true),
    [docMeta, setDocMeta] = useState<KnowledgeMeta>(defaultKnowledge),
    [docDirty, setDocDirty] = useState(false);
  const [configEdit, setConfigEdit] = useState<ProjectConfig | null>(null);
  const [backfill, setBackfill] = useState<Candidate | null>(null);
  const [chapterFilter, setChapterFilter] = useState(""),
    [benchTask, setBenchTask] = useState("T01"),
    [benchMode, setBenchMode] = useState("native"),
    [benchResult, setBenchResult] = useState("");
  const [projectName, setProjectName] = useState(""),
    [contextPreview, setContextPreview] = useState<CompiledContext | null>(null),
    [versions, setVersions] = useState<{id: number; candidate: Candidate; created: number}[] | null>(null),
    [historical, setHistorical] = useState<{entity: string; field: string; value: string}[] | null>(null),
    [historyAt, setHistoryAt] = useState(0),
    [selection, setSelection] = useState(""),
    [saved, setSaved] = useState("");
  const chapterTitleRef = useRef<HTMLInputElement>(null);
  const [formatToolbar, setFormatToolbar] = useState<HTMLDivElement | null>(null);
  const [chapterEdits, setChapterEdits] = useState<Record<number, Chapter>>({});
  const [historyEvidence, setHistoryEvidence] = useState<Candidate | null>(null);
  const [feedback, setFeedback] = useState(""),
    [stream, setStream] = useState(""),
    [stage, setStage] = useState(""),
    [branchName, setBranchName] = useState(""),
    [forkAt, setForkAt] = useState(0),
    [editingEvents, setEditingEvents] = useState(false);
  const [result, setResult] = useState<Result | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<Chapter | null>(null);
  async function load() {
    const s = await api.status();
    setStatus(s);
    if (s.draft) {
      setResult({
        candidate: s.draft,
        findings: s.findings,
        review: s.draft.review ?? s.job?.review,
        included: s.draft.included ?? s.job?.included,
      });
      setTitle(s.draft.chapter.title);
      setBody(s.draft.chapter.body);
    } else {
      setTitle("第" + (s.chapters.length + 1) + "章");
      setResult(null);
      setBody("");
    }
    if (s.working && s.working.number === s.chapters.length + 1) {
      setTitle(s.working.title);
      setBody(s.working.body);
      setSaved("已恢复工作副本");
    } else setSaved("");
    setDeskTab(s.draft ? "review" : "assistant");
    setBackfill(null);
    setContextPreview(null);
    setVersions(null);
    setHistorical(null);
    setHistoryAt(s.chapters.length);
    setSelection("");
    setForkAt(s.chapters.length);
    if (s.account) {
      const m = await api.models();
      setModels(m);
      setModel((old) => (m.some((x) => x.slug === old) ? old : (m[0]?.slug ?? "")));
    }
  }
  async function run(f: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setStream("");
    setStage("");
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      try {
        setStatus(await api.status());
      } catch {}
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(load);
    return api.onProgress((type, data) => {
      if (type === "stage") {
        setStage(data);
        if (data === "write") setStream("");
      } else setStream((old) => old + data);
    });
  }, []);
  const taskLength =
    lengthMode === "custom"
      ? {min: minLength, max: maxLength}
      : lengthMode === "chapter" && status
        ? {min: status.config.minChars, max: status.config.maxChars}
        : lengthMode === "scene"
          ? {min: 200, max: 600}
          : lengthMode === "paragraph"
            ? {min: 80, max: 300}
            : undefined;
  let lengthHint = "";
  let lengthInvalid = false;
  try {
    if (status) {
      const l = resolveTaskLength(goal, status.config, taskLength);
      lengthHint = l.min + "–" + l.max + " 汉字";
    }
  } catch (e) {
    lengthInvalid = true;
    lengthHint = e instanceof Error ? e.message : String(e);
  }
  function apply(r: Result) {
    showDesk("review");
    setSaved("");
    setSelection("");
    setEditingEvents(false);
    setResult(r);
    setTitle(r.candidate.chapter.title);
    setBody(r.candidate.chapter.body);
    setSelected(null);
  }
  const dirty = !!result && (result.candidate.chapter.body !== body || result.candidate.chapter.title !== title);
  const stale = !!result && result.candidate.expectedRevision !== status?.revision;
  const scope = status ? status.project + "/" + status.branch + "/" + (status.chapters.length + 1) : "";
  async function saveWorking() {
    if (!status || selected || (!body && !dirty && !status.working) || (result && !dirty && saved !== "待保存"))
      return;
    await api.working({
      project: status.project,
      branch: status.branch,
      number: status.chapters.length + 1,
      title,
      body,
    });
    setSaved("已自动保存");
  }
  useEffect(() => {
    if (
      !status ||
      busy ||
      selected ||
      (!body && !dirty && !status.working) ||
      (result && !dirty && saved !== "待保存")
    )
      return;
    const t = setTimeout(() => {
      void saveWorking().catch(() => setSaved("自动保存未完成，请稍后重试"));
    }, 600);
    return () => clearTimeout(t);
  }, [scope, title, body, dirty, busy, selected]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if(e.key==="Escape"&&focusMode){e.preventDefault();setFocusMode(false);return;}
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "k" && utility!=="project" && !guide && !configEdit && !volumeEdit && !rewrite) { e.preventDefault();setPaletteOpen(true); } else if(k==="f" && e.shiftKey && manuscriptActive){e.preventDefault();setFocusMode(v=>!v);} else if (k === "s") {
        e.preventDefault();
        if(manuscriptActive && !utility && !guide && !configEdit && !busy){if(selected)showDesk("review");else void saveWorking().then(()=>setToast("草稿已保存到本地")).catch(e=>setError(String(e)));}
      } else if (k === "n" && !utility && !guide && !configEdit) {
        e.preventDefault();
        void newChapter();
      } else if (k === "f" && !utility && !guide && !configEdit) {
        e.preventDefault();
        setFocusMode(false);
        setShelfCollapsed(false);
        setShelfOpen(true);
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>('input[aria-label="搜索章节"]')?.focus(),
        );
      } else if (k === "j" && e.shiftKey && !busy && !utility && !guide && !configEdit) {
        e.preventDefault();
        void openAssistant();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [
    busy,
    selected,
    route,
    workspaceDirty,
    utility,
    guide,
    configEdit,
    focusMode, volumeEdit, rewrite,
    scope,
    title,
    body,
    dirty,
    chapterEdits,
    historyEvidence,
    status?.revision,
  ]);
  async function switchTo(action: () => Promise<unknown>) {
    if (
      (docDirty || workspaceDirty || Object.keys(chapterEdits).length > 0) &&
      !(await confirmAction("切换工程会放弃未保存的修改。继续吗？"))
    )
      return;
    await saveWorking();
    await action();
    setSelected(null);
    resetKnowledge("world", "世界观");
    setChapterEdits({});
    setHistoryEvidence(null);
    setWorkspaceDirty(false);
    await load();
  }
  function resetKnowledge(id = "", title = "") {
    setDocId(id);
    setDocTitle(title);
    setDocBody("");
    setDocMeta(defaultKnowledge);
    setRequired(true);
    setDocDirty(false);
  }
  async function readKnowledge(id: string) {
    const doc = await api.readDocument(id);
    setDocId(doc.id);
    setDocTitle(doc.title);
    setDocBody(doc.body);
    setRequired(doc.required);
    setDocMeta({status: doc.status, category: doc.category, effectiveChapter: doc.effectiveChapter});
    setDocDirty(false);
  }
  const activeForeshadowing =
    status?.latestEvents.filter((e) => e.kind === "foreshadowing" && e.value !== "resolved") ?? [];
  async function changeWorkspace(page: WorkspacePage, chapter?: number,target?:string) {
    if (route.page === page && (chapter === undefined || route.chapter === chapter)&&target===route.target) {
      setShelfOpen(false);
      setUtility(null);
      return true;
    }
    if (
      workspaceDirty &&
      !(await confirmAction("离开此页会放弃未保存的修改。", {
        title: "还有未保存的修改",
        action: "放弃并离开",
        destructive: true,
      }))
    )
      return false;
    setWorkspaceDirty(false);
    setRoute({page, chapter,target});
    setShelfOpen(false);
    setFocusMode(false);
    setUtility(null);
    requestAnimationFrame(() => (page === "manuscript" ? skipTarget.current : workspaceTarget.current)?.focus());
    return true;
  }
  function openWorkspace(page: WorkspacePage, chapter?: number) {
    if (busy || !status) return;
    const initialDocument =
      page === "knowledge" && !docDirty && !docBody && docId
        ? (status.documents.find((doc) => doc.id === docId) ?? status.documents[0])
        : undefined;
    if ((manuscriptActive && page !== "manuscript") || initialDocument) {
      void run(async () => {
        if (manuscriptActive) await saveWorking();
        if (initialDocument) await readKnowledge(initialDocument.id);
        await changeWorkspace(page, chapter);
      });
    } else changeWorkspace(page, chapter);
  }
  async function openDraft() {
    if (busy || !(await changeWorkspace("manuscript"))) return false;
    setSelected(null);
    setSelection("");
    setHistoryEvidence(null);
    if (selected) setDeskTab("assistant");
    return true;
  }
  async function openAssistant() {
    if (!busy && (await changeWorkspace("manuscript"))) showDesk("assistant");
  }
  useEffect(() => {
    setAssistantMessage("");
    setChapterEdits({});
    setHistoryEvidence(null);
    setTabs([]);setReferenceView(null);setClosedVolumes([]);setMenu(null);setRewrite(null);setVolumeEdit(null);setBranchSelection("");
  }, [status?.project, status?.branch]);
  function showDesk(tab: typeof deskTab) {
    setDeskTab(tab);
    setPanelOpen(true);
    setShelfOpen(false);
    setFocusMode(false);
  }
  const chapterNumber = selected?.number ?? (status?.chapters.length ?? 0) + 1;
  const activeChapter: Chapter = selected
    ? (chapterEdits[selected.number] ?? selected)
    : {number: chapterNumber, title, body};
  const chapterChanged = selected
    ? activeChapter.title !== selected.title || activeChapter.body !== selected.body
    : !!body.trim();
  const allowSave =
    !!status && !busy && chapterChanged && !!activeChapter.title.trim() && !!activeChapter.body.trim();
  function updateChapter(change: Partial<Pick<Chapter, "title" | "body">>) {
    if (selected) {
      setChapterEdits((previous) => ({
        ...previous,
        [selected.number]: {...(previous[selected.number] ?? selected), ...change},
      }));
      setHistoryEvidence(null);
    } else {
      if (change.title !== undefined) setTitle(change.title);
      if (change.body !== undefined) setBody(change.body);
      setSaved("待保存");
    }
  }
  function beginMark(text:string,kind:NarrativeEvent["kind"]="state"){
    if(busy||!status||!text.trim()||!activeChapter.body.includes(text))return;
    setSelection(text);showDesk("review");
    if(selected){if(!chapterChanged){setToast("请先修改正式章节，再提交带有新证据的版本。");return;}void run(async()=>{const checked=await api.historyRevision({...activeChapter,revision:status.revision,extract:false,model});setHistoryEvidence(checked.candidate);setEventSeed({quote:text,kind});setEditingEvents(true);});return;}
    void run(async()=>{if(!result||result.candidate.chapter.body!==body||result.candidate.chapter.title!==title){apply(await api.manual({title,body}));setStatus(await api.status());}
      setEventSeed({quote:text,kind});setEditingEvents(true);});
  }
  function beginRewrite(text=selection) {
    if(busy||!activeChapter.body.trim())return;
    setRewrite({scope,chapter:{...activeChapter},selection:text||activeChapter.body,instruction:feedback});
  }
  const rewriteCurrent=!!rewrite&&rewrite.scope===scope&&rewrite.chapter.number===activeChapter.number&&rewrite.chapter.title===activeChapter.title&&rewrite.chapter.body===activeChapter.body;
  async function pinReference(view:ReferenceView){if(busy)return;if(await changeWorkspace("manuscript")){setReferenceView(view);setFocusMode(false);}}
  function openStudioTarget(page:"meta"|"plan",target:string){if(busy||!status)return;void run(async()=>{await saveWorking();await changeWorkspace(page,undefined,target);});}
  async function pinDocument(documentId:string){
    const currentScope=scope;
    await run(async()=>{
      const doc=await api.readDocument(documentId);
      if(!(await changeWorkspace("manuscript"))||currentScope!==scope)return;
      setReferenceView({title:doc.title,detail:"故事圣经 · 只读参考",body:doc.body});
    });
  }
  function saveActiveChapter() {
    if (!allowSave || !status || blockingFindings) return;
    const source = selected;
    void run(async () => {
      const pendingEvents=selected?historyEvidence?.events.length:result?.candidate.events.length;
      const approved=await confirmAction("将第 "+chapterNumber+" 章「"+activeChapter.title+"」"+(source?"保存为新的正式版本？旧版本会保留。":"审核并写入正式史实？"),{title:"审核并保存为正式章节",action:"确认入库",detail:"正文 "+chars.toLocaleString()+" 汉字 · "+(pendingEvents??0)+" 项待确认状态记录\n"+(result&&result.candidate.chapter.body===activeChapter.body&&result.candidate.expectedRevision===status.revision?"当前候选稿存在验收记录，入库时仍将重新校验。":"当前正文将由入库接口执行最终一致性校验。")+"\n正式版本需要作者明确批准。"});
      if(!approved)return;
      const matchingEvidence =
        historyEvidence?.chapter.number === chapterNumber &&
        historyEvidence.chapter.title === activeChapter.title &&
        historyEvidence.chapter.body === activeChapter.body
          ? historyEvidence
          : undefined;
      const chapter = await api.saveChapter({
        ...activeChapter,
        revision: status.revision,
        approved: true,
        evidence: matchingEvidence,
      });
      if (source) {
        setStatus(await api.status());
        setChapterEdits((previous) => {
          const next = {...previous};
          delete next[chapter.number];
          return next;
        });
      } else await load();
      setHistoryEvidence(null);
      setSelection("");
      setSelected(chapter);
      setTabs(old=>old.includes(chapter.number)?old:[...old,chapter.number]);
      setSaved("章节已保存");setToast("正式章节已保存");
    });
  }
  async function openChapter(number: number, replacement?: Chapter) {
    if (busy || !(await changeWorkspace("manuscript"))) return;
    await run(async () => {
      if (
        replacement &&
        chapterEdits[number] &&
        !(await confirmAction("载入历史版本会替换这章未保存的修改。", {title: "载入历史版本", action: "载入版本"}))
      )
        return;
      await saveWorking();
      const chapter = await api.readChapter(number);
      if (replacement) setChapterEdits((previous) => ({...previous, [number]: {...replacement, number}}));
      setSelected(chapter);
      setTabs(old=>old.includes(number)?old:[...old,number]);
      setBackfill(null);
      setHistoryEvidence(null);
      setSelection("");
    });
  }
  async function newChapter() {
    if (!(await openDraft())) return;
    showDesk("compose");
    requestAnimationFrame(() => {
      chapterTitleRef.current?.focus();
      chapterTitleRef.current?.select();
    });
  }

  const visibleChapters =
    status?.chapters.filter(c=>!onlyReview||status.historyReview.includes(c.number)).filter(
      (c) =>
        !chapterFilter ||
        c.title.toLowerCase().includes(chapterFilter.toLowerCase()) ||
        String(c.number) === chapterFilter,
    ) ?? [];
  const chars = (activeChapter.body.match(/\p{Script=Han}/gu) ?? []).length;
  const progressLabel = stageNames[stage] ?? (stage || "正在处理");
  const bookTitle = status?.config.title ?? "小说工作区";
  const activeDraft = selected ? null : result;
  const findingsCount = activeDraft?.findings.length ?? 0;
  const blockingFindings=!!activeDraft&&activeDraft.candidate.chapter.body===activeChapter.body&&activeDraft.candidate.chapter.title===activeChapter.title&&activeDraft.candidate.expectedRevision===status?.revision&&activeDraft.findings.some(f=>f.severity==="error");
  const eventCount = activeDraft?.candidate.events.length ?? 0;
  const totalChars=status?.chapters.reduce((n,c)=>n+c.chars,0)??0;
  const volumeFor=(number:number)=>[...(status?.volumes??[])].filter(v=>v.startChapter<=number).sort((a,b)=>b.startChapter-a.startChapter)[0];
  const commands:Command[]=[
    {group:"最近访问",label:title||"当前草稿",detail:"本地草稿",icon:"pen",run:()=>void openDraft()},
    ...(status?.chapters??[]).map(c=>({group:"章节",label:c.title,detail:"第 "+c.number+" 章 · "+c.chars.toLocaleString()+" 字",icon:"page" as const,run:()=>void openChapter(c.number)})),
    ...(status?.documents??[]).map(d=>({group:"设定",label:d.title,detail:d.category,icon:"book" as const,run:()=>void run(async()=>{if(docDirty&&!(await confirmAction("放弃未保存的知识库输入？")))return;await saveWorking();await readKnowledge(d.id);await changeWorkspace("knowledge");})})),
    ...(status?.entities??[]).map(entity=>({group:"人物",label:entity.id,detail:entity.aliases.join("、"),icon:"book" as const,run:()=>openStudioTarget("meta",entity.id)})),
    ...(status?.plan??[]).map(node=>({group:"大纲",label:node.title,detail:node.goal,icon:"outline" as const,run:()=>openStudioTarget("plan",node.id)})),
    {group:"动作",label:"关闭分屏参考",icon:"panel",run:()=>setReferenceView(null)},
    {group:"动作",label:"钉选当前章节参考",icon:"panel",run:()=>{if(selected)void pinChapter(selected.number);else setToast("请先打开正式章节")}},
    {group:"动作",label:"新建分卷",icon:"archive",run:()=>{if(status)setVolumeEdit({original:null,title:"",start:status.volumes.length?status.chapters.length+1:1})}},
    {group:"动作",label:"新建章节",icon:"plus",shortcut:"Ctrl + N",run:()=>void newChapter()},
    {group:"动作",label:"切换专注模式",icon:"focus",shortcut:"Ctrl + Shift + F",run:()=>{if(manuscriptActive)setFocusMode(v=>!v)}},
    {group:"动作",label:"打开设置",icon:"settings",run:()=>setUtility("settings")},
    {group:"动作",label:"切换小说与分支",icon:"branch",run:()=>setUtility("project")},
    {group:"动作",label:"打开 Lab Runner",icon:"flask",run:()=>openWorkspace("lab")},
    {group:"动作",label:"导出整书 Markdown",icon:"archive",run:()=>void run(()=>api.export())},
    {group:"动作",label:"切换浅色 / 深色主题",icon:"sun",run:toggleTheme},
  ];
  async function pinChapter(number:number){try{const c=await api.readChapter(number);if(await changeWorkspace("manuscript"))setReferenceView({title:c.title,detail:"正式章节 · 只读参考",body:c.body});}catch(e){setError(String(e));}}
  function chapterMenu(e:React.MouseEvent,number?:number){
    e.preventDefault();if(busy)return;
    const items:MenuItem[]=number===undefined?[
      {label:"打开草稿",icon:"pen",run:()=>void openDraft()},
      {label:"审核并保存为正式章节",icon:"check",run:()=>void openDraft().then(ok=>{if(ok)showDesk("review")})},
      {label:"放弃草稿…",icon:"trash",danger:true,separator:true,run:()=>void run(async()=>{if(await confirmAction("当前工作副本及创作任务将被清除。",{title:"放弃草稿",action:"放弃草稿",destructive:true})){await api.discard();await load();}})},
    ]:[
      {label:"在新标签页打开",icon:"open",run:()=>void openChapter(number)},
      {label:"在分屏中对照打开",icon:"panel",run:()=>void pinChapter(number)},
      {label:"重命名标题",icon:"pen",separator:true,run:()=>void openChapter(number).then(()=>requestAnimationFrame(()=>chapterTitleRef.current?.focus()))},
      {label:"查看版本历史",icon:"history",run:()=>openWorkspace("history",number)},
      {label:"提取历史状态…",icon:"graph",run:()=>void openChapter(number).then(()=>showDesk("review"))},
      {label:"导出本章 Markdown",icon:"download",separator:true,run:()=>void run(()=>api.exportChapter(number))},
      {label:"删除章节…",icon:"trash",danger:true,separator:true,disabled:number!==status?.chapters.length,detail:number!==status?.chapters.length?"仅支持安全回退末章":"自动归档后回退末章",run:()=>void removeChapter(number)},
    ];setMenu({x:e.clientX,y:e.clientY,items});
  }
  async function removeChapter(number:number){if(!status||busy)return;if(Object.keys(chapterEdits).length||docDirty||workspaceDirty){setError("请先处理未保存修改");return;}await run(async()=>{await saveWorking();const result=await api.deleteChapter({number,project:status.project,branch:status.branch,revision:status.revision,approved:true});if(result){setSelected(null);setTabs(old=>old.filter(n=>n!==number));setReferenceView(null);await load();setToast("末章已归档并安全回退");}});}
  function closeTab(number:number){if(chapterEdits[number]){setToast("请先处理本章未提交的修改");return;}setTabs(old=>old.filter(n=>n!==number));if(selected?.number===number)void openDraft();}
  function tabMenu(ev:React.MouseEvent,number:number){ev.preventDefault();if(busy)return;const closeMany=(numbers:number[])=>{if(numbers.some(n=>chapterEdits[n])){setToast("请先处理未提交的章节修改");return;}setTabs(old=>old.filter(n=>!numbers.includes(n)));if(selected&&numbers.includes(selected.number))void openDraft();};setMenu({x:ev.clientX,y:ev.clientY,items:[{label:"向右分屏对照",icon:"panel",run:()=>void pinChapter(number)},{label:"关闭当前",icon:"close",separator:true,run:()=>closeTab(number)},{label:"关闭其他",icon:"close",run:()=>closeMany(tabs.filter(n=>n!==number))},{label:"关闭右侧",icon:"close",run:()=>closeMany(tabs.slice(tabs.indexOf(number)+1))}]});}
  function newMenu(ev:React.MouseEvent){ev.preventDefault();if(busy||!status)return;const rect=ev.currentTarget.getBoundingClientRect();setMenu({x:rect.left,y:rect.bottom+5,heading:"新建",width:232,items:[{label:"新建章节",icon:"page",shortcut:"Ctrl + N",run:()=>void newChapter()},{label:"新建分卷",icon:"archive",run:()=>setVolumeEdit({original:null,title:"",start:status.volumes.length?status.chapters.length+1:1})}]});}
  function volumeMenu(ev:React.MouseEvent,v:Volume){ev.preventDefault();if(busy||!status)return;setMenu({x:ev.clientX,y:ev.clientY,items:[{label:"在此卷新建章节",icon:"plus",disabled:volumeFor(status.chapters.length+1)?.startChapter!==v.startChapter,detail:"只允许在末尾卷追加新章",run:()=>void newChapter()},{label:"重命名分卷",icon:"pen",run:()=>setVolumeEdit({original:v.startChapter,title:v.title,start:v.startChapter})},{label:"修改起始章",icon:"outline",run:()=>setVolumeEdit({original:v.startChapter,title:v.title,start:v.startChapter})},{label:"删除分卷（保留章节）",icon:"trash",danger:true,separator:true,run:()=>void run(async()=>{if(!await confirmAction("只移除分卷边界，所有正式章节与正文均保留。",{title:"删除分卷",action:"删除分卷",destructive:true}))return;const next=status.volumes.filter(x=>x.startChapter!==v.startChapter);if(next.length&&next[0].startChapter!==1)next[0]={...next[0],startChapter:1};await api.volumes(next);setStatus(await api.status());setToast("分卷边界已更新");})}]});}
  async function saveVolume(){if(!volumeEdit||!status||busy)return;const edit=volumeEdit;await run(async()=>{const next=[...status.volumes.filter(v=>v.startChapter!==edit.original),{title:edit.title.trim(),startChapter:edit.start}].sort((a,b)=>a.startChapter-b.startChapter);if(!edit.title.trim()||edit.start<1||edit.start>status.chapters.length+1||!Number.isSafeInteger(edit.start)||next[0].startChapter!==1||new Set(next.map(v=>v.startChapter)).size!==next.length)throw Error("分卷标题不可为空，首卷必须从第 1 章开始，起始章不可重复");if(!await confirmAction("更新分卷边界？章节正文不会改变。"))return;await api.volumes(next);setStatus(await api.status());setVolumeEdit(null);setToast("分卷已保存");});}
  function documentMenu(ev:React.MouseEvent,id:string){ev.preventDefault();if(busy||!status)return;const doc=status.documents.find(d=>d.id===id);if(!doc)return;setMenu({x:ev.clientX,y:ev.clientY,items:[{label:"在写作台分屏钉选",icon:"panel",run:()=>void pinDocument(id)},{label:"切换生效状态",icon:"check",run:()=>void run(async()=>{if(docDirty&&!await confirmAction("放弃未保存的文档修改？"))return;await readKnowledge(id);requestAnimationFrame(()=>document.querySelector<HTMLSelectElement>('.knowledgeEditor select[aria-label="知识状态"]')?.focus());})},{label:"复制引用 @"+doc.title,icon:"quote",run:()=>void navigator.clipboard.writeText("@"+doc.title).then(()=>setToast("引用已复制")).catch(()=>setError("无法访问剪贴板"))},{label:"删除条目…",icon:"trash",danger:true,separator:true,run:()=>void run(async()=>{if(!await confirmAction("删除「"+doc.title+"」？",{title:"删除知识文档",action:"删除文档",destructive:true}))return;await api.deleteDocument(id);if(docId===id)resetKnowledge();setStatus(await api.status());})}]});}
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),3000);return()=>clearTimeout(t)},[toast]);
  const workspaceTitle = studioView?.label ?? (route.page === "knowledge" ? "知识库" : route.page==="branches"?"剧情分支管理":"Lab Runner");
  const workspaceIcon: IconName = studioView?.icon ?? (route.page === "knowledge" ? "archive" : route.page==="branches"?"branch":"flask");
  const settingPages=[{id:"account",title:"模型与账户",icon:"settings",detail:"授权、账户与用量"},{id:"skill",title:"写作 Skill 与语言基线",icon:"pen",detail:"写作规范、深读参考"},{id:"parameters",title:"项目与篇幅参数",icon:"outline",detail:"字数、预算与检索"},{id:"library",title:"书架、导出与备份",icon:"book",detail:"工程管理与安全恢复"},{id:"lab",title:"Lab Runner 本地验收",icon:"flask",detail:"本地回归与写作对照"},{id:"appearance",title:"外观、快捷键与更新",icon:"panel",detail:"编辑器与软件更新"}] as const;
  const settingsPage=settingPages.find(p=>p.id===settingsSection)!;
  useEffect(()=>{if(utility==="settings"&&status)setSettingsConfig({...status.config});},[utility,status?.project,status?.branch,status?.config]);
  const settingsDirty=!!settingsConfig&&!!status&&JSON.stringify(settingsConfig)!==JSON.stringify(status.config);
  async function selectSetting(section:typeof settingsSection){
    if(busy)return;
    if(settingsDirty&&!(await confirmAction("尚未保存项目参数，放弃修改？")))return;
    if(status)setSettingsConfig({...status.config});
    setSettingsSection(section);
  }
  const closeUtility = () => {
    if(busy)return;
    if(utility==="settings"&&settingsDirty){void confirmAction("放弃尚未保存的项目参数？").then(ok=>{if(ok)setUtility(null)});return;}
    setUtility(null);
  };
  const settingsActive=utility==="settings";
  const branchRows=status?.branchInfo??[];

  return (
    <div
      style={{"--shelf-user": shelfWidth + "px", "--desk-user": (inspectorActive?inspectorWidth:deskWidth) + "px","--nr-paper-width":appearance.width+"px","--nr-prose-size":appearance.size+"px","--nr-prose-font":appearance.font==="sans"?"var(--font-ui)":"var(--font-serif)"} as React.CSSProperties}
      className={
        "appShell" +
        (focusMode ? " isFocused" : "") +
        (panelOpen ? " hasDesk" : "")+(inspectorActive?" inspectorMode":"") +
        (shelfOpen ? " hasShelf" : "") +
        (shelfCollapsed ? " shelfCollapsed" : "") +
        (manuscriptActive&&!settingsActive ? "" : " isWorkspace")
      }
    >
      <a
        className="skipLink"
        href="#manuscript"
        onClick={(e) => {
          e.preventDefault();
          (manuscriptActive ? skipTarget.current : workspaceTarget.current)?.focus();
        }}
      >
        跳到主要内容
      </a>
      <header className="appHeader">
        <div className="appIdentity">
          <button
            className="iconButton shelfToggle"
            aria-label="切换章节目录"
            title="切换章节目录"
            aria-controls="novel-shelf"
            aria-expanded={window.innerWidth <= 960 ? shelfOpen : !shelfCollapsed}
            onClick={() => {
              setFocusMode(false);
              if (window.innerWidth <= 960) {
                setShelfOpen((v) => !v);
              } else {
                setShelfCollapsed((v) => !v);
              }
            }}
          >
            <Icon name="sidebar" size={17} />
          </button>
          <span className="brandMark" aria-hidden="true">
            <Icon name="book" size={14} />
          </span>
          <span className="brandName">Novel Runtime</span>
          <span className="headerDivider" aria-hidden="true" />
          <div className="appLocation">
            <button
              className="workspaceSwitch"
              disabled={busy || !status}
              onClick={() => setUtility("project")}
              aria-label="管理小说与分支"
              title="管理小说与分支"
            >
              <span className="locationTitle">{bookTitle}</span>
              <span className="branchName">
                <Icon name="branch" size={12} />
                <span>{status?.branch ?? "main"}</span>
              </span>
              <Icon name="down" size={12} />
            </button>
            {status?.demo && <span className="demoStatus">{status.account}</span>}
          </div>
        </div>
        <div className="headerBreadcrumb"><Icon name="chevron" size={12}/>{settingsActive?"设置与工程中心 / "+settingsPage.title:manuscriptActive?"写作工作台":workspaceTitle}{manuscriptActive&&!settingsActive&&<><Icon name="chevron" size={12}/>第 {chapterNumber} 章</>}</div>
        <div className="appActions">
          {manuscriptActive&&!settingsActive&&<><div className="headerModes"><button className="current" onClick={()=>void openDraft()}><Icon name="pen" size={14}/>写作</button><button onClick={()=>openWorkspace("plan")}>大纲</button><button onClick={()=>{document.querySelector<HTMLButtonElement>('.viewChoices button:last-child')?.click();}}>预览</button></div><button className="quiet titleHistory" onClick={()=>openWorkspace("history",selected?.number)}><Icon name="history" size={16}/>历史记录</button><button className="quiet headerSave" disabled={busy||!status} onClick={()=>{if(selected)showDesk("review");else void saveWorking().then(()=>setToast("草稿已保存到本地")).catch(e=>setError(String(e)));}}><Icon name="check" size={15}/>{selected?(chapterChanged?"待提交修改":"已保存正式章"):(saved==="待保存"?"保存草稿":"已保存草稿")}</button></>}
          {manuscriptActive && !settingsActive && (
            <>
              <button
                className="quiet focusButton"
                aria-label={focusMode ? "退出专注（标题栏）" : "专注模式"}
                aria-pressed={focusMode}
                onClick={() => setFocusMode((v) => !v)}
              >
                <Icon name="focus" size={15} />
                <span>{focusMode ? "退出专注" : "专注模式"}</span>
              </button>
              <button
                className="iconButton"
                aria-label="切换写作侧栏"
                title="切换写作侧栏"
                aria-controls="writing-desk"
                aria-expanded={panelOpen && !focusMode}
                onClick={() => {
                  setShelfOpen(false);
                  if (focusMode) {
                    setFocusMode(false);
                    setPanelOpen(true);
                  } else setPanelOpen((v) => !v);
                }}
              >
                <Icon name="panel" size={17} />
              </button>
            </>
          )}
          <button
            className="iconButton"
            aria-label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
            title={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
            onClick={toggleTheme}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} size={17} />
          </button>
          <button
            className="iconButton"
            aria-label="设置"
            title="设置"
            disabled={busy}
            onClick={() => setUtility("settings")}
          >
            <Icon name="settings" size={17} />
          </button>
          <UpdatePanel
            api={api}
            blocked={
              busy ||
              !status ||
              docDirty ||
              workspaceDirty ||
              Object.keys(chapterEdits).length > 0 ||
              !!(guide || utility || configEdit || backfill || editingEvents)
            }
            install={async () => {
              if (
                !status ||
                busy ||
                docDirty ||
                workspaceDirty ||
                Object.keys(chapterEdits).length > 0 ||
                guide ||
                utility ||
                configEdit ||
                backfill ||
                editingEvents
              )
                throw Error("请先保存并关闭编辑面板");
              setBusy(true);
              try {
                await saveWorking();
                return await api.updateInstall({
                  approved: true,
                  project: status.project,
                  branch: status.branch,
                  revision: status.revision,
                });
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
      </header>

      <aside className="activityRail" aria-label="主工作区导航">
        <nav className="railNav" aria-label="创作导航">
          {workspaces.map(({page, label, icon}) => (
            <button
              className={"railButton" + (activeNav === page ? " current" : "")}
              key={page}
              title={label}
              aria-label={label}
              aria-current={activeNav === page ? "page" : undefined}
              disabled={busy || !status}
              onClick={() => openWorkspace(page)}
            >
              <Icon name={icon} size={19} />
              <span className="railLabel">{({manuscript:"写作",plan:"大纲",timeline:"图谱",history:"历史版本",knowledge:"故事圣经"} as Partial<Record<WorkspacePage,string>>)[page]??label}</span>
            </button>
          ))}
        </nav>
        <div className="railFooter"><button className={"railButton"+(settingsActive?" current":"")} aria-label="设置与工程中心" onClick={()=>setUtility("settings")}><Icon name="settings" size={19}/><span className="railLabel">设置</span></button><button className="railButton" aria-label="全局命令面板" title="全局命令面板 Ctrl+K" onClick={()=>setPaletteOpen(true)}><Icon name="search" size={19}/><span className="railLabel">检索</span></button>
          <button
            className={"railButton" + (route.page === "lab" ? " current" : "")}
            title="Lab Runner · 本地验收"
            aria-label="Lab Runner · 本地验收"
            aria-current={route.page === "lab" ? "page" : undefined}
            disabled={busy || !status}
            onClick={() => openWorkspace("lab")}
          >
            <Icon name="flask" size={18} />
            <span className="railLabel">实验室</span>
          </button>
          <button
            className="railButton"
            title="使用指南 · 快捷键"
            disabled={busy}
            onClick={() => setGuide(true)}
          >
            <Icon name="help" size={18} />
            <span className="railLabel">帮助</span>
          </button>
        </div>
      </aside>

      <aside className="shelf" id="novel-shelf" aria-label="小说导航">
        <PanelResize side="left" width={shelfWidth} min={176} max={360} onResize={setShelfWidth} />
        <div className="shelfScroll">
          <section className="chapterShelf" aria-label="章节目录">
            <div className="shelfHeading">
              <h2>
                书稿 <small className="shelfLocal">（本地）</small>
                <span className="shelfCount">{status?.chapters.length ?? 0}</span>
              </h2>
              <button
                className="iconButton"
                aria-label="新建章节"
                title="新建章节"
                disabled={busy || !status}
                onClick={() => void newChapter()}
              >
                <Icon name="plus" size={16} />
              </button>
            </div>
            <label className="chapterSearch">
              <Icon name="search" size={14} />
              <input
                aria-label="搜索章节"
                placeholder="搜索章节…"
                value={chapterFilter}
                onChange={(e) => setChapterFilter(e.target.value)}
              />
            </label>
            <div className="binderActions"><button className="primary" disabled={busy||!status} onClick={newMenu}><Icon name="plus" size={15}/>新建 <Icon name="down" size={12}/></button><button aria-label="全部展开或折叠分卷" title="全部展开或折叠分卷" onClick={()=>setClosedVolumes(old=>old.length?[]:(status?.volumes??[]).map(v=>v.startChapter))}><Icon name="outline" size={16}/></button><button aria-label="仅显示待复核章节" title="仅显示待复核章节" aria-pressed={onlyReview} onClick={()=>setOnlyReview(v=>!v)}><Icon name="search" size={16}/></button><button aria-label="分卷管理" title="分卷管理" onClick={()=>openWorkspace("meta")}><Icon name="menu" size={16}/></button></div>
            <div className="binderBook"><Icon name="book" size={16}/><b>{bookTitle}</b><small>{totalChars.toLocaleString()} 字</small></div>
            <div className="binderLinks"><button aria-label="大纲规划" onClick={()=>openWorkspace("plan")}><Icon name="outline" size={15}/>章节大纲</button><button onClick={()=>openWorkspace("meta")}><Icon name="graph" size={15}/>人物与规则</button><button onClick={()=>openWorkspace("knowledge")}><Icon name="archive" size={15}/>世界设定</button></div>
            <div className="chapterList"><div className="binderSectionLabel">当前草稿</div>
              <button
                className={"chapterRow" + (manuscriptActive && !selected ? " current" : "")}
                aria-current={manuscriptActive && !selected ? "true" : undefined}
                onClick={openDraft}
                onContextMenu={e=>chapterMenu(e)}
              >
                <Icon name="pen" size={14} />
                <span>{title || "第" + ((status?.chapters.length ?? 0) + 1) + "章"}</span>
                <span className="chapterBadge">草稿</span>
              </button>
              <div className="binderSectionLabel canonLabel">正式章节 <span>Canon</span></div>
              {visibleChapters.map((c) => (
                <React.Fragment key={c.number}>
                  {status?.volumes
                    .filter((v) => v.startChapter === c.number)
                    .map((v) => (
                      <button className="volumeLabel" key={v.startChapter} onContextMenu={ev=>volumeMenu(ev,v)} aria-expanded={!closedVolumes.includes(v.startChapter)} onClick={()=>setClosedVolumes(old=>old.includes(v.startChapter)?old.filter(n=>n!==v.startChapter):[...old,v.startChapter])}><Icon name={closedVolumes.includes(v.startChapter)?"chevron":"down"} size={13}/><Icon name="archive" size={15}/>{v.title}</button>
                    ))}
                  {(!closedVolumes.includes(volumeFor(c.number)?.startChapter??-1)||!!chapterFilter)&&<button
                    className={"chapterRow canonRow" + (manuscriptActive && selected?.number === c.number ? " current" : "")}
                    aria-current={manuscriptActive && selected?.number === c.number ? "true" : undefined}
                    disabled={busy}
                    onClick={() => void openChapter(c.number)}
                    onContextMenu={e=>chapterMenu(e,c.number)} aria-label={chapterEdits[c.number]?.title??c.title}
                  >
                    <Icon name="page" size={14} />
                    <span>{chapterEdits[c.number]?.title ?? c.title}</span>
                    {chapterEdits[c.number] && <span className="unsavedDot" aria-label="未保存" />}
                    {status?.historyReview.includes(c.number)&&<span className="reviewBadge">复核</span>}<small className="chapterWords">{c.chars.toLocaleString()}</small>
                  </button>}
                </React.Fragment>
              ))}
              {status?.volumes.filter(v=>v.startChapter>status.chapters.length).map(v=><button className="volumeLabel" key={v.startChapter} onContextMenu={ev=>volumeMenu(ev,v)} onClick={()=>setVolumeEdit({original:v.startChapter,title:v.title,start:v.startChapter})}><Icon name="archive" size={15}/>{v.title}<small>待写</small></button>)}
              {status && !visibleChapters.length && (
                <p className="shelfEmpty">{chapterFilter ? "没有匹配的章节" : "提交的章节会出现在这里"}</p>
              )}
            </div>
          </section><section className="binderStatistics"><header><Icon name="outline" size={16}/><b>写作统计</b></header><div><span>正式章节<strong>{status?.chapters.length??0}</strong></span><span>累计字数<strong>{totalChars.toLocaleString()}</strong></span></div><div className="binderStatsFoot">当前草稿 <b>{selected?"—":chars.toLocaleString()+" 字"}</b></div></section>
        </div>
      </aside>

      <main hidden={!manuscriptActive||settingsActive} className="manuscript" id="manuscript" tabIndex={-1} ref={skipTarget}>
        {focusMode&&<button className="focusExit" aria-label="退出专注" onClick={()=>setFocusMode(false)}>退出专注模式 · Esc</button>}
        <nav className="editorTabs" aria-label="编辑器标签页"><button className={!selected?"active":""} aria-label="打开草稿标签页" onClick={()=>void openDraft()}><Icon name="pen" size={15}/>{title||"当前草稿"}</button>{tabs.map(n=><div className={"editorTab"+(selected?.number===n?" active":"")} key={n} onContextMenu={e=>tabMenu(e,n)}><button aria-label={"打开标签页："+(status?.chapters.find(c=>c.number===n)?.title??n)} onClick={()=>void openChapter(n)}><Icon name="page" size={15}/>{status?.chapters.find(c=>c.number===n)?.title??("第 "+n+" 章")}</button><button className="tabClose" aria-label={"关闭第 "+n+" 章标签页"} onClick={()=>closeTab(n)}><Icon name="close" size={12}/></button></div>)}{referenceView&&<div className="editorTab"><Icon name="book" size={15}/>{referenceView.title}<button className="tabClose" aria-label="关闭参考" onClick={()=>setReferenceView(null)}><Icon name="close" size={12}/></button></div>}<button className="tabAdd" aria-label="打开其他章节或设定" onClick={()=>setPaletteOpen(true)}><Icon name="plus" size={16}/></button></nav>
        <header className="documentHeader">
          <div className="documentTrail">
            <Icon name="page" size={16} />
            <h1>稿件</h1>
            <Icon name="chevron" size={12} />
            <span className="chapterPill">第 {chapterNumber} 章</span>
          </div>
          <div className="documentFormatting" ref={setFormatToolbar} />
          <div className="documentActions">
            {busy && stage && (
              <button className="quiet" onClick={() => api.cancel()}>
                停止
              </button>
            )}
            {selected && (
              <button
                className="quiet chapterVersions"
                aria-label="版本"
                title="版本"
                disabled={busy}
                onClick={() => openWorkspace("history", selected.number)}
              >
                <Icon name="history" size={16} />
                <span>版本</span>
              </button>
            )}
            <button className="primary saveChapter" aria-label="保存章节" disabled={!allowSave||blockingFindings} onClick={saveActiveChapter}>
              <Icon name="check" size={16} />
              {selected?"保存新版本":"审核并保存为正式章节"}
            </button>
          </div>
        </header>
        {selected&&chapterChanged&&<div className="canonChangeBar"><Icon name="history" size={20}/><div><b>正式章节有未提交的修改</b><small>已入库版本保持不变，重新核对后保存新版本。</small></div><button disabled={busy} onClick={()=>void run(async()=>{if(await confirmAction("放弃对本章的未提交修改？")){setChapterEdits(old=>{const next={...old};delete next[selected.number];return next});setHistoryEvidence(null);}})}>放弃修改</button><button disabled={busy} onClick={()=>showDesk("review")}>重新核对</button><button className="primary" disabled={!allowSave||blockingFindings} onClick={saveActiveChapter}>保存新版本</button></div>}
        <div className="editorSplit">{referenceView&&<aside className="pinnedReference" style={{width:referenceWidth}}><header><Icon name="book" size={16}/><b>钉选参考</b><button className="iconButton" aria-label="取消钉选" onClick={()=>setReferenceView(null)}><Icon name="close" size={15}/></button></header><h2>{referenceView.title}</h2><small>{referenceView.detail}</small><div className="referenceText">{referenceView.body}</div></aside>}{referenceView&&<div className="referenceResize" role="separator" aria-orientation="vertical" aria-label="调整分屏参考宽度" tabIndex={0} onPointerDown={ev=>{ev.currentTarget.setPointerCapture(ev.pointerId);ev.preventDefault()}} onPointerMove={ev=>{if(ev.currentTarget.hasPointerCapture(ev.pointerId))setReferenceWidth(w=>Math.max(190,Math.min(480,w+ev.movementX)))}} onKeyDown={ev=>{if(ev.key==="ArrowLeft"||ev.key==="ArrowRight"){ev.preventDefault();setReferenceWidth(w=>Math.max(190,Math.min(480,w+(ev.key==="ArrowRight"?16:-16))))}}}/>}
        <div className="manuscriptScroll">
          {!!status?.historyReview.length && (
            <div className="notice">
              有 {status.historyReview.length} 章受之前的修改影响，等待复核。
              <button disabled={busy} onClick={() => openWorkspace("history")}>
                查看受影响章节
              </button>
            </div>
          )}
          {error && !utility && !configEdit && (
            <p role="alert" className="error manuscriptAlert">
              {error.replace(/^Error invoking remote method '[^']+': Error: /, "")}
            </p>
          )}
          <article className="paper chapterPaper" aria-label="章节编辑">
            <div className="paperIndex">
              <span className="folioRule" />{volumeFor(chapterNumber)?.title??bookTitle} · 第 {chapterNumber} 章<span className="paperMeta"><span className={selected?"canonStamp":"draftStamp"}>{selected?"Canon":"草稿"}</span><small>{chars.toLocaleString()} 字</small></span>
            </div>
            <input
              ref={chapterTitleRef}
              disabled={busy}
              aria-label="章节标题"
              className="chapter-title"
              value={activeChapter.title}
              onChange={(event) => updateChapter({title: event.target.value})}
            />
            <ManuscriptEditor
              key={scope + ":" + (selected?.number ?? "new")}
              body={activeChapter.body}
              disabled={busy}
              toolbarHost={formatToolbar}
              onChange={(text) => updateChapter({body: text})}
              onSelection={setSelection}
              onRewrite={beginRewrite}
              locate={locate}
              onMark={beginMark}
              onLookup={(text)=>{setQuery(text);showDesk("reference");void run(async()=>{setContextPreview(await api.inspect({query:text,goal,profile,length:taskLength,scenes:[scene,...extraScenes]}));requestAnimationFrame(()=>document.getElementById("inspector-context")?.scrollIntoView({block:"start"}));});}}
              stream={!selected && busy ? stream : ""}
            />
          </article>
        </div></div>
        <footer className="documentFooter">
          <div className="documentStatus">
            <span>{chars.toLocaleString()} 汉字</span>
            <span className="saveState" role="status">
              {busy ? (
                <>
                  <span className="statusDot" />
                  {progressLabel}
                </>
              ) : selected ? (
                chapterChanged ? (
                  "有未保存的修改"
                ) : (
                  <>
                    <Icon name="check" size={14} />
                    已保存
                  </>
                )
              ) : (
                saved || "草稿"
              )}
            </span>
          </div>
          {!selected && (result || status?.job || body) && (
            <button
              className="quiet danger discardDraft"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  if (
                    !(await confirmAction("当前工作副本及创作任务将被清除。", {
                      title: "放弃草稿",
                      action: "放弃草稿",
                      destructive: true,
                    }))
                  )
                    return;
                  await api.discard();
                  await load();
                })
              }
            >
              放弃草稿
            </button>
          )}
        </footer>
      </main>

      <aside hidden={!manuscriptActive} className={"desk"+(inspectorActive?" inspectorDesk":"")} id="writing-desk" aria-label="写作侧栏">
        <PanelResize side="right" width={inspectorActive?inspectorWidth:deskWidth} min={inspectorActive?340:285} max={inspectorActive?760:570} onResize={inspectorActive?setInspectorWidth:setDeskWidth} />
        <div className="deskHeading">
          <span className="deskMark">
            <Icon
              name={
                deskTab === "assistant" || deskTab === "compose"
                  ? "spark"
                  : deskTab === "review"
                    ? "check"
                    : "archive"
              }
            />
          </span>
          <h2>写作助手</h2>
          <button className="iconButton" aria-label="收起写作侧栏" onClick={() => setPanelOpen(false)}>
            <Icon name="close" size={15} />
          </button>
        </div>
        <nav className="deskPrimaryTabs" aria-label="创作与校验"><button aria-label="AI 助手" aria-pressed={!inspectorActive} onClick={()=>showDesk("assistant")}><Icon name="spark" size={17}/>Copilot 助手</button><button aria-label="审阅" aria-pressed={inspectorActive} onClick={()=>showDesk("review")}><Icon name="check" size={17}/>Inspector 检查器{findingsCount+eventCount>0&&<span className="inlineCount">{findingsCount+eventCount}</span>}</button></nav>
        {!inspectorActive&&<nav className="deskModes" aria-label="创作模式"><button aria-pressed={deskTab==="assistant"} onClick={()=>showDesk("assistant")}>自由讨论</button><button aria-label="生成" aria-pressed={deskTab==="compose"} disabled={!!selected} onClick={()=>showDesk("compose")}>规划并生成本章</button></nav>}
        <div className="deskScroll" data-mode={deskTab}>
          {manuscriptActive && deskTab === "assistant" && status && (
            <AuthorStudio
              key={status.project + ":" + status.branch}
              page="assistant"
              api={api}
              model={model}
              busy={busy}
              run={run}
              assistant={{
                models,
                onModelChange: setModel,
                message: assistantMessage,
                onMessageChange: setAssistantMessage,
                onConnect: () => setUtility("settings"),
              }}
              onChange={async () => {
                setStatus(await api.status());
              }}
              onGoal={(text) => {
                setSelected(null);
                setGoal(text);
                showDesk("compose");
              }}
            />
          )}
          <div hidden={deskTab !== "compose"} className="deskPage">
            <section className="deskSection">
              <h3>创作任务</h3>
              <label>
                写作目标
                <textarea value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="本章目标及明确约束" />
              </label>
              <label>
                检索线索
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="相关人物、事件、伏笔（空格分隔）"
                />
              </label>
              <div className="fieldGrid">
                <label>
                  模型
                  <select disabled={busy} value={model} onChange={(e) => setModel(e.target.value)}>
                    {!models.length && <option value="">未连接模型</option>}
                    {models.map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  场景
                  <select
                    disabled={busy}
                    value={scene}
                    onChange={(e) => {
                      const next = e.target.value;
                      setScene(next);
                      setExtraScenes((old) => old.filter((x) => x !== next));
                    }}
                  >
                    {sceneTypes.map((s, i) => (
                      <option key={s} value={s}>
                        {
                          [
                            "日常",
                            "战斗",
                            "悬疑",
                            "关系",
                            "过渡",
                            "智斗",
                            "时间跳跃",
                            "探索",
                            "群像",
                            "高潮",
                            "结局",
                            "卷结构",
                            "中段节奏",
                          ][i]
                        }
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="fieldGrid">
                <label>
                  执行模式
                  <select
                    disabled={busy}
                    aria-label="执行模式"
                    value={profile}
                    onChange={(e) => setProfile(e.target.value as WorkflowChoice)}
                  >
                    <option value="quick">快速（2次）</option>
                    <option value="standard">常规</option>
                    <option value="deep">深度</option>
                    <option value="auto">自动</option>
                  </select>
                </label>
                <label>
                  本次创作篇幅
                  <select
                    aria-label="本次创作篇幅"
                    disabled={busy}
                    value={lengthMode}
                    onChange={(e) => setLengthMode(e.target.value)}
                  >
                    <option value="auto">自动</option>
                    <option value="chapter">完整章节</option>
                    <option value="scene">短场景</option>
                    <option value="paragraph">过渡段落</option>
                    <option value="custom">自定义</option>
                  </select>
                </label>
              </div>
              {lengthMode === "custom" && (
                <div className="toolbar">
                  <label>
                    最少汉字
                    <input
                      type="number"
                      min={1}
                      max={20000}
                      value={minLength}
                      onChange={(e) => setMinLength(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    最多汉字
                    <input
                      type="number"
                      min={1}
                      max={20000}
                      value={maxLength}
                      onChange={(e) => setMaxLength(Number(e.target.value))}
                    />
                  </label>
                </div>
              )}
              <small className={lengthInvalid ? "error" : ""}>{lengthHint}</small>
            </section>
            <details className="deskOptions" open>
              <summary>生成选项</summary>
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={verifySemantics}
                  disabled={busy}
                  onChange={(e) => setVerifySemantics(e.target.checked)}
                />
                双向证据核验（+1）
              </label>
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={extractGraph}
                  disabled={busy}
                  onChange={(e) => setExtractGraph(e.target.checked)}
                />
                自动提取叙事图谱（+1）
              </label>
              <label>
                附加戏型
                <select
                  aria-label="附加戏型"
                  value=""
                  disabled={busy || extraScenes.length >= 3}
                  onChange={(e) => {
                    const x = e.target.value as Scene;
                    if (x && !extraScenes.includes(x) && x !== scene) setExtraScenes([...extraScenes, x]);
                  }}
                >
                  <option value="">选择（最多3项）</option>
                  {sceneTypes
                    .filter((x) => x !== scene && !extraScenes.includes(x))
                    .map((x) => (
                      <option key={x} value={x}>
                        {sceneLabels[x]}
                      </option>
                    ))}
                </select>
              </label>
              <div className="scene-tags">
                {extraScenes.map((x) => (
                  <button key={x} onClick={() => setExtraScenes(extraScenes.filter((y) => y !== x))}>
                    {sceneLabels[x]} ×
                  </button>
                ))}
              </div>
            </details>
          </div>
          <div hidden={!inspectorActive} className="deskPage inspectorSections">
            <div className={"inspectorSummary "+(blockingFindings?"blocked":"")}><Icon name={blockingFindings?"alert":"check"} size={20}/><div><b>{blockingFindings?"存在阻断项":activeDraft&&!dirty&&!stale?"当前候选稿已完成检查":"等待核验"}</b><small>{blockingFindings?"处理问题后才能入库":activeDraft&&!dirty&&!stale?"请审核状态变更与引用证据":"检查结果以实际验收记录为准"}</small></div><span>{findingsCount} 项检查</span></div>
            <section className="deskSection">
              <h3>待确认状态变更</h3>
              {!activeDraft && !backfill && !historyEvidence && <p className="muted">暂无状态提议。</p>}
              {selected && (
                <>
                  <button
                    disabled={busy || !model || !chapterChanged}
                    onClick={() =>
                      run(async () => {
                        if (
                          !status ||
                          !(await confirmAction("用当前模型核对改动后的正文与状态记录。", {
                            title: "重新核对状态",
                            action: "开始核对",
                          }))
                        )
                          return;
                        const checked = await api.historyRevision({
                          ...activeChapter,
                          revision: status.revision,
                          extract: true,
                          model,
                        });
                        setHistoryEvidence(checked.candidate);
                      })
                    }
                  >
                    重新核对状态
                  </button>
                  {historyEvidence && <small>已核对 {historyEvidence.events.length} 项。保存章节时应用。</small>}
                  {!chapterChanged && (
                    <button
                      disabled={busy || !model}
                      onClick={() =>
                        run(async () => {
                          if (await confirmAction("为已保存的章节提取状态记录。"))
                            setBackfill(await api.backfill({number: selected.number, model}));
                        })
                      }
                    >
                      提取历史状态
                    </button>
                  )}
                </>
              )}
              {!selected && !activeDraft && !!body.trim() && (
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      apply(await api.manual({title, body}));
                      setStatus(await api.status());
                      setEditingEvents(true);
                    })
                  }
                >
                  添加状态记录
                </button>
              )}
              {backfill && (
                <section>
                  <p>
                    历史章 {backfill.chapter.number} · {backfill.events.length} 项提议
                  </p>
                  {backfill.events.map((e) => (
                    <div key={e.id} className="event">
                      <b>
                        {e.entityId} · {e.field}
                      </b>
                      <p>{e.value}</p>
                      <small>{e.source.quote}</small>
                      <button
                        disabled={busy}
                        onClick={() =>
                          setBackfill({...backfill, events: backfill.events.filter((x) => x.id !== e.id)})
                        }
                      >
                        移除此项
                      </button>
                    </div>
                  ))}
                  <button
                    disabled={busy || !backfill.events.length}
                    onClick={() =>
                      run(async () => {
                        if (!(await confirmAction("确认回填这些状态？将重新验证后续历史。"))) return;
                        await api.backfillCommit({candidate: backfill, approved: true});
                        setBackfill(null);
                        setStatus(await api.status());
                      })
                    }
                  >
                    确认历史回填
                  </button>
                  <button onClick={() => setBackfill(null)}>放弃回填</button>
                </section>
              )}
              {activeDraft && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setEditingEvents(true);
                  }}
                >
                  编辑状态变更
                </button>
              )}
              {editingEvents&&selected&&historyEvidence&&<EventEditor key={"canon-"+selected.number} events={historyEvidence.events} initial={eventSeed} chapter={selected.number} body={activeChapter.body} busy={busy} onClose={()=>{setEditingEvents(false);setEventSeed(null);}} onSave={events=>{setHistoryEvidence({...historyEvidence,events});setEditingEvents(false);setEventSeed(null);}}/>}
              {editingEvents && activeDraft && (
                <EventEditor
                  events={activeDraft.candidate.events}
                  initial={eventSeed}
                  chapter={activeDraft.candidate.chapter.number}
                  body={body}
                  busy={busy}
                  onClose={() => {setEditingEvents(false);setEventSeed(null);}}
                  onSave={(events) =>
                    run(async () => {
                      const updated = await api.events({events, title, body});
                      setResult((old) => ({...updated, review: old?.review, included: old?.included}));
                      setEditingEvents(false);setEventSeed(null);
                    })
                  }
                />
              )}
              {activeDraft && !dirty && !stale && (
                <details>
                  <summary>本章叙事图谱（可选）</summary>
                  <p>从验收稿提取时间、位置、因果与获知信息，逐项核对。新增图谱会和正式正文一起提交。</p>
                  <button
                    disabled={busy || !model}
                    onClick={() =>
                      run(async () => {
                        if (!(await confirmAction("执行一次额外模型提取？"))) return;
                        const r = await api.draftGraph({model});
                        setResult(r);
                      })
                    }
                  >
                    提取本章叙事图谱
                  </button>
                  {activeDraft.candidate.graph && (
                    <>
                      <pre className="preview">{JSON.stringify(activeDraft.candidate.graph, null, 2)}</pre>
                      <button
                        disabled={busy}
                        onClick={() => run(async () => setResult(await api.draftGraph({remove: true})))}
                      >
                        移除本章图谱提案
                      </button>
                    </>
                  )}
                </details>
              )}
              {!!(activeDraft?.candidate.events.length||historyEvidence?.events.length)&&<div className="inspectorTableScroll"><table className="inspectorEvents"><thead><tr><th>实体 / 字段</th><th>旧状态</th><th>新状态</th><th>证据</th></tr></thead><tbody>{(activeDraft?.candidate.events??historyEvidence?.events??[]).map(e=><tr key={e.id}><td><b>{e.entityId}</b><small>{e.field}</small></td><td>{e.previousValue??e.observedPreviousValue??"—"}</td><td>{e.value}</td><td><span className={activeChapter.body.includes(e.source.quote)?"draftStamp":"reviewBadge"}>{activeChapter.body.includes(e.source.quote)?"已定位":"待核对"}</span></td></tr>)}</tbody></table></div>}
              {(activeDraft?.candidate.events??historyEvidence?.events??[]).map(e=><details key={e.id} className="inspectorEvidence"><summary>{e.entityId} · {e.field} · 原文证据</summary><p>“{e.source.quote}”</p><div className="toolbar"><button disabled={!activeChapter.body.includes(e.source.quote)} onClick={()=>setLocate({text:e.source.quote,nonce:Date.now()})}>定位原文</button><button onClick={()=>{setSelection(e.source.quote);beginRewrite(e.source.quote);}}>按证据改写</button></div></details>)}
            </section>
            <section className="deskSection">
              <h3>文学审稿</h3>
              {activeDraft?.candidate.report?.structured ? (
                activeDraft.candidate.report.issues.length ? (
                  activeDraft.candidate.report.issues.map((x, i) => (
                    <div className="event" key={i}>
                      <b>
                        {x.category} · {x.severity}
                      </b>
                      <p>{x.explanation}</p>
                      <small>{x.quote}</small>
                      <p>{x.instruction}</p><div className="toolbar"><button disabled={!x.quote||!activeChapter.body.includes(x.quote)} onClick={()=>setLocate({text:x.quote,nonce:Date.now()})}>定位原文</button><button disabled={busy||!x.quote} onClick={()=>{beginRewrite(x.quote);setRewrite(old=>old?{...old,instruction:x.instruction}:old);}}>AI 改写</button></div>
                    </div>
                  ))
                ) : (
                  <p>未发现有证据的审稿问题。</p>
                )
              ) : (
                <pre>{activeDraft?.review ?? "暂无审稿"}</pre>
              )}
            </section>
            <section className="deskSection">
              <h3>一致性检查</h3>
              {activeDraft && !dirty && !stale && (
                <>
                  <button
                    disabled={busy || !model}
                    onClick={() =>
                      run(async () => {
                        if (await confirmAction("使用一次额外模型请求核验双向证据？"))
                          setResult(await api.semanticAudit({model, query, goal}));
                      })
                    }
                  >
                    语义一致性核验
                  </button>
                  {activeDraft.candidate.semanticAudit && (
                    <section>
                      <small>
                        核验资料 {activeDraft.candidate.semanticAudit.checkedReferences} 项，过滤无效提议{" "}
                        {activeDraft.candidate.semanticAudit.rejected} 项；以下均为待作者判断的模型提议。
                      </small>
                      {activeDraft.candidate.semanticAudit.conflicts.map((x, i) => (
                        <div className="event" key={i}>
                          <b>{x.category}</b>
                          <p>{x.explanation}</p>
                          <small>正文：{x.quote}</small><div className="toolbar"><button disabled={!x.quote||!activeChapter.body.includes(x.quote)} onClick={()=>setLocate({text:x.quote,nonce:Date.now()})}>定位原文</button><button disabled={busy||!x.quote} onClick={()=>{beginRewrite(x.quote);setRewrite(old=>old?{...old,instruction:x.explanation}:old);}}>AI 改写</button></div>
                          <p>
                            {x.referenceId}：{x.referenceQuote}
                          </p>
                        </div>
                      ))}
                    </section>
                  )}
                </>
              )}
              {activeDraft?.findings.map((f, i) => (
                <p className={f.severity === "error" ? "error" : ""} key={i}>
                  {f.severity}: {f.message}
                </p>
              ))}
            </section>
          </div>
          <div hidden={!inspectorActive} className="deskPage inspectorSections">
            <section className="deskSection" id="inspector-context">
              <h3>检索上下文与引用证据</h3>
              <label className="field"><span>检索关键词</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="人物、地点或事件"/></label>
              {status?.embedding && (
                <>
                  <small>
                    本地向量索引 {status.embedding.indexed}/{status.embedding.total}
                  </small>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        if (!(await confirmAction("使用本机 Ollama 服务处理小说分块？请确认模型在本地运行。")))
                          return;
                        await api.embed();
                        setStatus(await api.status());
                      })
                    }
                  >
                    建立/补全向量索引
                  </button>
                </>
              )}
              <button
                disabled={busy}
                onClick={() =>
                  run(async () =>
                    setContextPreview(
                      await api.inspect({
                        query,
                        goal,
                        profile,
                        length: taskLength,
                        scenes: [scene, ...extraScenes],
                      }),
                    ),
                  )
                }
              >
                预览检索
              </button>
              <div className="contextBudget"><div><small>Token 预算（估算）</small><b>{(result?.candidate.estimatedTokens??contextPreview?.estimatedTokens??0).toLocaleString()} / {status?.config.tokenBudget??status?.config.contextBudget??"—"}</b></div><progress aria-label="知识上下文估算 Token 使用量" max={Math.max(1,status?.config.tokenBudget??status?.config.contextBudget??1)} value={Math.min(status?.config.tokenBudget??status?.config.contextBudget??1,result?.candidate.estimatedTokens??contextPreview?.estimatedTokens??0)}/></div>
              {(contextPreview?.trace ?? result?.candidate.trace)?.slice(0, 100).map((x) => (
                <details key={x.id}>
                  <summary>
                    {x.included ? "✓" : "–"} {x.source}
                  </summary>
                  <small>
                    {x.layer} · {x.estimatedTokens.toLocaleString()} tokens · {x.reason.join(" / ")}
                  </small>
                </details>
              ))}
              {contextPreview && (
                <details>
                  <summary>完整预览</summary>
                  <pre className="preview">{contextPreview.text}</pre>
                </details>
              )}
              {!result?.candidate.trace && !contextPreview && result?.included?.map((x) => <p key={x}>{x}</p>)}
            </section>
<details className="deskSection inspectorRewrite"><summary>AI 改写</summary>
              <small>{selection ? "改写当前选中文字。" : "改写整章，或先在正文中选择片段。"}</small>
              <label>
                修改要求
                <textarea
                  placeholder="例如：压短对白，保留人物语气"
                  value={feedback}
                  disabled={busy}
                  onChange={(event) => setFeedback(event.target.value)}
                />
              </label>
              <button
                className="primary"
                disabled={
                  busy ||
                  !model ||
                  !feedback.trim() ||
                  !activeChapter.body.trim() ||
                  (selection || activeChapter.body).length > 10000
                }
                onClick={() =>
                  run(async () => {
                    const next = await api.quickEdit({
                      model,
                      title: activeChapter.title,
                      body: activeChapter.body,
                      query,
                      feedback,
                      selection: selection || activeChapter.body,
                    });
                    setRewrite({scope,chapter:{...activeChapter},selection:selection||activeChapter.body,instruction:feedback,next});
                  })
                }
              >
                改写{selection ? "选中文字" : "本章"}
              </button>
              {(selection || activeChapter.body).length > 10000 && <small>请选择不超过 10000 字符的片段。</small>}
            </details>
            <section className="deskSection">
              <h3>叙事状态</h3>
              <label>
                历史章{" "}
                <input
                  type="number"
                  min="0"
                  max={status?.chapters.length ?? 0}
                  value={historyAt}
                  onChange={(e) => setHistoryAt(Number(e.target.value))}
                />
              </label>
              <button disabled={busy} onClick={() => run(async () => setHistorical(await api.history(historyAt)))}>
                查询历史状态
              </button>
              {historical?.map((e, i) => (
                <p key={i}>
                  {e.entity} · {e.field}: {e.value}
                </p>
              ))}
              <details>
                <summary>未回收伏笔 ({activeForeshadowing.length})</summary>
                {activeForeshadowing.map((e) => (
                  <p key={e.id}>
                    {e.entityId} · {e.field} · 第{e.chapter}章
                  </p>
                ))}
              </details>
            </section>
            <section className="deskSection">
              <h3>稿件历史</h3>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () =>
                    setVersions(await api.versions(selected?.number ?? (status?.chapters.length ?? 0) + 1)),
                  )
                }
              >
                查看版本
              </button>
              {versions?.map((v) => (
                <details key={v.id}>
                  <summary>
                    {new Date(v.created).toLocaleString()} · {v.candidate.chapter.body.length} 字符
                  </summary>
                  <div className="preview diff">
                    {diffLines(v.candidate.chapter.body, selected?.body ?? body).map((line, i) => (
                      <div key={i} className={line.kind}>
                        {line.kind === "add" ? "+ " : line.kind === "remove" ? "− " : "  "}
                        {line.text || " "}
                      </div>
                    ))}
                  </div>
                  {!selected && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        setBody(v.candidate.chapter.body);
                        setTitle(v.candidate.chapter.title);
                        setSaved("待保存");
                      }}
                    >
                      恢复到工作副本（需重新验收）
                    </button>
                  )}
                </details>
              ))}
            </section>
            <section className="deskSection">
              <h3>模型实际用量</h3>
              {status?.usage.map((u, i) => (
                <p key={i}>
                  {u.stage}: {u.input} 入 / {u.output} 出 ({u.calls} 次)
                </p>
              ))}
              <small>仅记录服务端返回的用量，非订阅余额。</small>
            </section>
          </div>
        </div>
        {inspectorActive&&<div className="inspectorFooter"><small className={blockingFindings?"error":"muted"}>{blockingFindings?"存在阻断项，请处理后重新核验。":allowSave?"等待作者确认正式入库":"暂无可提交修改"}</small><button className="primary" disabled={!allowSave||blockingFindings} onClick={saveActiveChapter}><Icon name="check" size={16}/>{selected?"审核并保存新版本":"审核并保存为正式章节（Canon）"}</button></div>}
        {deskTab === "compose" && !selected && (
          <div className="deskRun">
            <small>
              最多{" "}
              {callCeiling(
                chooseProfile(profile, [scene as Scene, ...extraScenes]),
                status?.config.autoRevision ?? 0,
              ) +
                Number(verifySemantics) +
                Number(extractGraph)}{" "}
              次模型请求
            </small>
            <button
              className="primary generateButton"
              disabled={
                busy || lengthInvalid || !model || !goal.trim() || !!result || !!status?.historyReview.length
              }
              onClick={() =>
                run(async () => {
                  if (body.trim() && !(await confirmAction("生成会替换工作副本，确定继续？"))) return;
                  await saveWorking();
                  apply(
                    await api.generate({
                      model,
                      goal,
                      query,
                      scene,
                      extraScenes,
                      title,
                      profile,
                      verifySemantics,
                      extractGraph,
                      length: taskLength,
                    }),
                  );
                  setStatus(await api.status());
                })
              }
            >
              <Icon name="spark" />
              规划并创作
            </button>
            {status?.job && ["pending", "running", "failed"].includes(status.job.status) && (
              <button
                disabled={busy || !status.account}
                onClick={() =>
                  run(async () => {
                    apply(await api.resume());
                    setStatus(await api.status());
                  })
                }
              >
                恢复任务（{status.job.stages.join(" → ")}）
              </button>
            )}
            {status?.job?.recoverable && (
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (
                      !(await confirmAction(
                        "结束原任务并取回已生成正文为工作副本？未完成审稿与事件提取，不会进入正式历史。",
                      ))
                    )
                      return;
                    await api.recover();
                    await load();
                  })
                }
              >
                取回已生成正文
              </button>
            )}
          </div>
        )}
      </aside>

      {!manuscriptActive && !settingsActive && (
        <main
          className="workspaceMain"
          data-page={route.page}
          aria-labelledby="workspace-title"
          tabIndex={-1}
          ref={workspaceTarget}
        >
          
          <div className={workspaceGroup?"workspaceBody grouped":"workspaceBody"}>
          {workspaceGroup && (
            <nav className="workspaceTabs" aria-label={workspaceGroup[0]?.label}>
              <h3>{activeNav==="knowledge"?"故事圣经":"历史与版本"}</h3>
              <button className="workspaceSearch" onClick={()=>setPaletteOpen(true)}><Icon name="search" size={15}/>搜索条目… <kbd>Ctrl + K</kbd></button>
              {workspaceGroup.map((view) => (
                <button
                  key={view.page}
                  aria-current={route.page === view.page ? "page" : undefined}
                  disabled={busy}
                  onClick={() => openWorkspace(view.page)}
                >
                  <Icon name={studioViews.find(v=>v.id===view.page)?.icon??"book"} size={16}/>{view.label}
                </button>
              ))}

            </nav>
          )}
          <div className="workspaceContent">
          <header className="workspaceHeader">
            <div className="workspaceTitle">
              <span className="workspaceIcon">
                <Icon name={workspaceIcon} size={23} />
              </span>
              <div>
                <h1 id="workspace-title">{workspaceTitle}</h1>
                <p>
                  {studioView?.detail ??
                    (route.page === "knowledge"
                      ? "管理世界观、人物设定和创作资料"
                      : "运行本地回归、模型连通性与写作对照")}
                </p>
              </div>
            </div>
            <div className="toolbar workspaceActions">
              {busy && <button onClick={() => api.cancel()}>停止任务</button>}
              <button className="quiet" disabled={busy} onClick={() => void changeWorkspace("manuscript")}>
                返回稿件
              </button>
            </div>
          </header>
          {error && !utility && !configEdit && (
            <p className="error workspaceError" role="alert">
              {error}
            </p>
          )}
          {studioView && (
            <AuthorStudio
              key={[status?.project, status?.branch, route.page, route.chapter,route.target].join(":")}
              api={api}
              model={model}
              busy={busy}
              run={run}
              page={studioView.id}
              initialChapter={route.chapter}
              initialTarget={route.target}
              onPinReference={v=>void pinReference(v)}
              onDirtyChange={setWorkspaceDirty}
              onOpenChapter={(number, replacement) => void openChapter(number, replacement)}
              onChange={async () => {
                setStatus(await api.status());
                if (selected) setSelected(await api.readChapter(selected.number));
              }}
              onGoal={async (g) => {
                if (await changeWorkspace("manuscript")) {
                  setGoal(g);
                  setSelected(null);
                  showDesk("compose");
                }
              }}
            />
          )}
          {route.page==="branches"&&<div className="branchWorkspace">
            <section className="studioCard branchGraphCard"><div className="panelHeading"><h3>分支演进图</h3><button className="primary" disabled={busy} onClick={()=>setUtility("project")}><Icon name="plus" size={15}/>新建分支</button></div><p className="muted">每个分支拥有独立史实。仅展示本地保存的分叉来源。</p><div className="branchTimeline">{branchRows.map(b=><button key={b.name} className={"branchGraphNode"+((branchSelection||status?.branch)===b.name?" active":"")} onClick={()=>setBranchSelection(b.name)}><Icon name="branch" size={18}/><div><b>{b.name}</b><small>{b.name==="main"?"主分支":b.parent?b.parent+" / 第 "+(b.through??"—")+" 章":"来源未记录 · "+(b.through===null?"分叉点未知":"第 "+b.through+" 章分叉")}</small></div><span>{b.chapters??"—"} 章</span>{status?.branch===b.name&&<span className="draftStamp">当前</span>}</button>)}</div><small>已有旧分支缺失来源记录时，不推测父分支。</small></section>
            <section className="studioCard branchDetail">{(()=>{const b=branchRows.find(b=>b.name===(branchSelection||status?.branch));return b?<><h2>{b.name}</h2><div className="settingMetrics"><div><small>正式章节</small><b>{b.chapters??"—"}</b></div><div><small>分叉点</small><b>{b.through??"—"}</b></div></div><dl><dt>来源分支</dt><dd>{b.name==="main"?"—":b.parent??"未记录"}</dd><dt>状态</dt><dd>{b.name===status?.branch?"当前工作区":"独立分支"}</dd></dl><div className="notice">切换分支不会覆盖其他分支的正式史实。</div><button className="primary" disabled={busy||b.name===status?.branch} onClick={()=>void run(()=>switchTo(()=>api.branch({name:b.name})))}>切换分支</button><button disabled={busy||b.name!==status?.branch} onClick={()=>void run(()=>api.archive())}>导出档案</button><button disabled={busy} onClick={()=>setUtility("project")}>恢复档案</button><button className="danger" disabled={busy||b.name==="main"||b.name===status?.branch} onClick={()=>void run(async()=>{if(!status)return;const a=await api.archiveBranch({name:b.name,project:status.project,branch:status.branch,revision:status.revision,approved:true});if(a){setStatus(await api.status());setBranchSelection("");setToast("分支已归档");}})}>归档分支</button></>:<p>选择分支查看详情</p>})()}</section>
          </div>}
          {route.page === "lab" && (
            <LabPanel
              api={api}
              model={model}
              demo={!!status?.demo}
              hasSkill={!!status?.skill.includes("A")}
              embeddingModel={status?.config.embeddingModel}
              busy={busy}
              run={run}
              stage={stage}
            />
          )}
          {route.page === "knowledge" && (
            <div className="knowledgeLayout">
              <aside aria-label="知识文档">
                <h3>知识文档</h3>
                <button
                  disabled={busy}
                  onClick={async () => {
                    if (docDirty && !(await confirmAction("放弃未保存的知识库输入？"))) return;
                    resetKnowledge();
                  }}
                >
                  <Icon name="plus" size={16} />
                  新建文档
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await api.importDocuments();
                      setStatus(await api.status());
                    })
                  }
                >
                  导入 Markdown / TXT
                </button>
                {!status?.documents.length && <p className="muted">导入设定，或在此新建一份文档。</p>}
                <div className="knowledgeFilters"><input aria-label="搜索知识文档" placeholder="搜索条目…" value={docSearch} onChange={ev=>setDocSearch(ev.target.value)}/><select aria-label="文档类别筛选" value={docCategoryFilter} onChange={ev=>setDocCategoryFilter(ev.target.value)}><option value="">全部类别</option>{knowledgeCategories.map(k=><option key={k} value={k}>{({charter:"创作纲领",world:"世界观",character:"人物",outline:"大纲",foreshadow:"伏笔",style:"语言风格",notes:"笔记"})[k]}</option>)}</select><select aria-label="文档状态筛选" value={docStatusFilter} onChange={ev=>setDocStatusFilter(ev.target.value)}><option value="">全部状态</option>{knowledgeStatuses.map(k=><option key={k} value={k}>{({canonical:"正式",planned:"规划",proposed:"待定",rejected:"废弃"})[k]}</option>)}</select></div>
                {status?.documents.filter(d=>(!docCategoryFilter||d.category===docCategoryFilter)&&(!docStatusFilter||d.status===docStatusFilter)&&d.title.toLowerCase().includes(docSearch.toLowerCase())).map((d) => (
                  <button
                    className="documentLink"
                    onContextMenu={ev=>documentMenu(ev,d.id)}
                    key={d.id}
                    aria-current={docId === d.id ? "true" : undefined}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        if (docDirty && !(await confirmAction("打开文档并放弃未保存的修改？"))) return;
                        await readKnowledge(d.id);
                      })
                    }
                  >
                    {d.title} · {d.status}
                  </button>
                ))}
              </aside>
              <section className="knowledgeEditor" aria-label="文档编辑">
                <div className="knowledgeEditorHeading">
                  <h2>{docTitle || "新知识文档"}</h2>
                  <small>{docDirty ? "未保存" : docBody ? "已载入" : "待录入"}</small>
                </div>
                <div className="formGrid">
                  <label>
                    文档 ID
                    <input
                      value={docId}
                      onChange={(e) => {
                        setDocId(e.target.value);
                        setDocDirty(true);
                      }}
                      placeholder="文档 ID"
                    />
                  </label>
                  <label>
                    文档标题
                    <input
                      value={docTitle}
                      onChange={(e) => {
                        setDocTitle(e.target.value);
                        setDocDirty(true);
                      }}
                      placeholder="标题"
                    />
                  </label>
                  <label className="fullField">
                    正文
                    <textarea
                      value={docBody}
                      onChange={(e) => {
                        setDocBody(e.target.value);
                        setDocDirty(true);
                      }}
                      placeholder="粘贴设定、人物、伏笔等"
                    />
                  </label>
                  <label>
                    知识状态
                    <select
                      aria-label="知识状态"
                      value={docMeta.status}
                      onChange={(e) => {
                        setDocMeta({...docMeta, status: e.target.value as KnowledgeMeta["status"]});
                        setDocDirty(true);
                      }}
                    >
                      {knowledgeStatuses.map((x, i) => (
                        <option key={x} value={x}>
                          {["正式设定", "未来规划", "待定方案", "已废弃"][i]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    类别
                    <select
                      aria-label="知识类别"
                      value={docMeta.category}
                      onChange={(e) => {
                        setDocMeta({...docMeta, category: e.target.value as KnowledgeMeta["category"]});
                        setDocDirty(true);
                      }}
                    >
                      {knowledgeCategories.map((x, i) => (
                        <option key={x} value={x}>
                          {["创作纲领", "世界观", "人物", "大纲", "伏笔", "语言风格", "笔记"][i]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    正式生效章{" "}
                    <input
                      type="number"
                      min="0"
                      value={docMeta.effectiveChapter}
                      onChange={(e) => {
                        setDocMeta({...docMeta, effectiveChapter: Number(e.target.value)});
                        setDocDirty(true);
                      }}
                    />
                  </label>
                  <label className="checkRow">
                    <input
                      type="checkbox"
                      checked={required}
                      onChange={(e) => {
                        setRequired(e.target.checked);
                        setDocDirty(true);
                      }}
                    />{" "}
                    必须加载
                  </label>
                  <div className="dialogActions fullField">
                    <button disabled={busy||!status?.documents.some(doc=>doc.id===docId)} onClick={()=>void pinDocument(docId)}><Icon name="panel" size={16}/>分屏阅读</button>
                    <button
                      className="primary"
                      disabled={busy || !docDirty || !docId.trim() || !docTitle.trim() || !docBody.trim()}
                      onClick={() =>
                        run(async () => {
                          await api.document({id: docId, title: docTitle, body: docBody, required, meta: docMeta});
                          setDocDirty(false);
                          setStatus(await api.status());
                        })
                      }
                    >
                      保存知识
                    </button>
                    {docDirty && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            if (!(await confirmAction("放弃未保存的知识库输入？"))) return;
                            if (status?.documents.some((doc) => doc.id === docId)) await readKnowledge(docId);
                            else resetKnowledge();
                          })
                        }
                      >
                        放弃未保存的知识库输入
                      </button>
                    )}
                    <button
                      className="danger"
                      disabled={busy || !status?.documents.some((d) => d.id === docId)}
                      onClick={() =>
                        run(async () => {
                          if (await confirmAction("删除此知识文档？")) {
                            await api.deleteDocument(docId);
                            resetKnowledge();
                            setStatus(await api.status());
                          }
                        })
                      }
                    >
                      删除所选知识
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
          </div></div>
        </main>
      )}

      {volumeEdit&&<Dialog label="分卷管理" className="volumeDialog" onClose={()=>{if(!busy)setVolumeEdit(null)}}><DialogHeader title={volumeEdit.original===null?"新建分卷":"编辑分卷"} onClose={()=>setVolumeEdit(null)} closeDisabled={busy}/><div className="volumeForm"><label>分卷名称<input data-initial-focus value={volumeEdit.title} onChange={ev=>setVolumeEdit({...volumeEdit,title:ev.target.value})}/></label><label>起始章<input type="number" min={1} max={(status?.chapters.length??0)+1} value={volumeEdit.start} onChange={ev=>setVolumeEdit({...volumeEdit,start:Number(ev.target.value)})}/></label><small>首卷从第 1 章开始，修改卷边界不会删除正文。</small>{error&&<p className="error">{error}</p>}</div><footer className="dialogActions"><button disabled={busy} onClick={()=>setVolumeEdit(null)}>取消</button><button className="primary" disabled={busy||!volumeEdit.title.trim()} onClick={()=>void saveVolume()}>保存分卷</button></footer></Dialog>}
      {rewrite&&<Dialog label="AI 局部改写" className="rewriteDialog" onClose={()=>{if(!busy)setRewrite(null);}}>
        <DialogHeader title="AI 局部改写" detail={rewrite.chapter.title+" · "+rewrite.selection.length.toLocaleString()+" 字符"} closeDisabled={busy} onClose={()=>setRewrite(null)}/>
        <div className="rewriteBody">
          <label>改写要求<textarea data-initial-focus value={rewrite.instruction} disabled={busy} onChange={ev=>setRewrite(old=>old?{...old,instruction:ev.target.value,next:undefined}:null)} placeholder="保留人物语气与既有设定，调整选中文字…"/></label>
          <div className="rewriteSection"><header><Icon name="page" size={16}/>原文 · 选区</header><p>{rewrite.selection}</p></div>
          {rewrite.next!==undefined&&<div className="rewriteSection"><header><Icon name="spark" size={16}/>修改建议 · 正文差异</header><div className="rewriteDiff">{diffLines(rewrite.chapter.body,rewrite.next).map((line,i)=><div key={i} className={line.kind}>{line.kind==="add"?"+ ":line.kind==="remove"?"− ":"  "}{line.text||" "}</div>)}</div></div>}
          {!rewriteCurrent&&<p className="notice">正文或工程已变化，请关闭并重新生成建议。</p>}
          {error&&<p className="error" role="alert">{error}</p>}
          <small className="muted">接受只会修改当前编辑副本，正式史实仍须由作者审核提交。</small>
        </div>
        <footer className="dialogActions"><button disabled={busy} onClick={()=>setRewrite(null)}>{rewrite.next===undefined?"取消":"拒绝"}</button>{rewrite.next===undefined?<button className="primary" disabled={busy||!model||!rewrite.instruction.trim()||!rewriteCurrent||rewrite.selection.length>10000} onClick={()=>void run(async()=>{const next=await api.quickEdit({model,title:rewrite.chapter.title,body:rewrite.chapter.body,query,feedback:rewrite.instruction,selection:rewrite.selection});setRewrite(old=>old===rewrite?{...old,next}:old);})}><Icon name="spark" size={15}/>{busy?"正在改写…":"生成修改建议"}</button>:<button className="primary" disabled={busy||!rewriteCurrent} onClick={()=>{if(rewriteCurrent&&rewrite.next!==undefined){updateChapter({body:rewrite.next});setSelection("");setFeedback("");setRewrite(null);setToast("已接受改写，尚未提交正式版本");}}}>接受修改</button>}</footer>
      </Dialog>}
      {paletteOpen&&<CommandPalette commands={commands} disabled={busy} onClose={()=>setPaletteOpen(false)}/>}
      {menu&&<ContextMenu {...menu} onClose={()=>setMenu(null)}/>}
      {toast&&<div className="nrToast" role="status"><Icon name="check" size={20}/><span>{toast}</span><button className="iconButton" aria-label="关闭通知" onClick={()=>setToast("")}><Icon name="close" size={14}/></button></div>}
      {utility === "project" && (
        <Dialog label="小说与分支" className="managementDialog" onClose={closeUtility}>
          <DialogHeader title="小说与分支" detail={bookTitle} onClose={closeUtility} closeDisabled={busy} />
          <section className="branchOverview"><h3>剧情分支管理</h3><div className="branchMap">{branchRows.map(b=><button key={b.name} disabled={busy||b.name===status?.branch} className={"branchNode"+(b.name===status?.branch?" current":"")} onClick={()=>void run(()=>switchTo(()=>api.branch({name:b.name})))}><Icon name="branch" size={18}/><span><b>{b.name}</b><small>{b.name==="main"?"主分支":(b.parent??"来源未记录")+" · "+(b.through===null?"分叉点未记录":"第 "+b.through+" 章分叉")}</small></span><span>{b.chapters??"—"} 章</span></button>)}</div></section>
          {error && (
            <p className="error dialogError" role="alert">
              {error}
            </p>
          )}
          <div className="managementGrid">
            <section>
              <h3>小说工程</h3>
              <select
                aria-label="当前小说"
                value={status?.project ?? "legacy"}
                disabled={busy}
                onChange={(e) => {
                  const id = e.target.value;
                  void run(() => switchTo(() => api.project({id})));
                }}
              >
                {status?.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <label>
                新小说书名
                <input
                  placeholder="新小说书名"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </label>
              <button
                className="primary"
                disabled={busy || !projectName.trim()}
                onClick={() =>
                  run(async () => {
                    await switchTo(() => api.project({create: true, title: projectName}));
                    setProjectName("");
                  })
                }
              >
                创建小说
              </button>
            </section>
            <section>
              <h3>剧情分支</h3>
              <select
                aria-label="当前分支"
                value={status?.branch ?? "main"}
                disabled={busy}
                onChange={(e) => {
                  const name = e.target.value;
                  void run(() => switchTo(() => api.branch({name})));
                }}
              >
                {status?.branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
              <label>
                新分支名
                <input placeholder="新分支名" value={branchName} onChange={(e) => setBranchName(e.target.value)} />
              </label>
              <label>
                从第{" "}
                <input
                  type="number"
                  min={0}
                  max={status?.chapters.length ?? 0}
                  value={forkAt}
                  onChange={(e) => setForkAt(Number(e.target.value))}
                />{" "}
                章分支
              </label>
              <button
                disabled={busy || !branchName.trim()}
                onClick={() =>
                  run(async () => {
                    if (!(await confirmAction("新分支将继承指定章节及当前知识文档，请检查其中是否包含后续剧情。")))
                      return;
                    await switchTo(() => api.branch({name: branchName, fork: true, through: forkAt}));
                    setBranchName("");
                  })
                }
              >
                创建分支
              </button>
            </section>
            <section>
              <h3>项目配置</h3>
              {status && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setUtility(null);
                    setConfigEdit({...status.config});
                  }}
                >
                  书名与篇幅设置
                </button>
              )}
              <button disabled={busy} onClick={() => openWorkspace("meta")}>
                分卷设置
              </button>
              <button
                disabled={busy || !!result || !!body}
                onClick={() =>
                  run(async () => {
                    await api.importChapters();
                    await load();
                  })
                }
              >
                批量导入已有章节
              </button>
              {body && <small>请先处理当前草稿，再批量导入章节。</small>}
            </section>
            <section>
              <h3>导出、备份与恢复</h3>
              <button disabled={busy} onClick={() => run(() => api.export())}>
                导出 Markdown
              </button>
              <button disabled={busy} onClick={() => run(() => api.backup())}>
                备份正式项目 JSON
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    await api.archive();
                  })
                }
              >
                备份完整分支档案
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    await api.bookArchive();
                  })
                }
              >
                备份整本小说（所有分支）
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    if (
                      Object.keys(chapterEdits).length &&
                      !(await confirmAction("打开恢复工程会离开当前未保存章节。"))
                    )
                      return;
                    if (await api.bookRestore()) {
                      setSelected(null);
                      await load();
                    }
                  })
                }
              >
                恢复整本小说为新工程
              </button>
              <label>
                恢复用的新分支名
                <input value={restoreName} onChange={(e) => setRestoreName(e.target.value)} />
              </label>
              <button
                disabled={busy || !restoreName.trim()}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    if (
                      Object.keys(chapterEdits).length &&
                      !(await confirmAction("切换到恢复分支会离开当前未保存章节。"))
                    )
                      return;
                    if (await api.restore({name: restoreName})) {
                      setSelected(null);
                      setRestoreName("");
                      await load();
                    }
                  })
                }
              >
                恢复备份至新分支
              </button>
            </section>
          </div>
        </Dialog>
      )}

      {settingsActive&&(
        <main className="workspaceMain settingsMain" aria-label="设置" ref={workspaceTarget} tabIndex={-1}>
          <div className="settingsPageLayout">
            <nav className="settingsNavigation" aria-label="设置分类">
              <h3>设置与工程中心</h3>
              <button className="workspaceSearch" onClick={()=>setPaletteOpen(true)}><Icon name="search" size={15}/>搜索设置… <kbd>Ctrl + K</kbd></button>
              {settingPages.map(page=><button key={page.id} disabled={busy} aria-current={settingsSection===page.id?"page":undefined} onClick={()=>void selectSetting(page.id)}><Icon name={page.icon} size={18}/><span><b>{page.title}</b><small>{page.detail}</small></span></button>)}
              <button className="settingsBack" aria-label="关闭" disabled={busy} onClick={closeUtility}><Icon name="chevron" size={14}/>返回工作台</button>
            </nav>
            <div className="settingsPageContent">
              <header className="settingsTitle"><Icon name={settingsPage.icon} size={24}/><div><h1>{settingsPage.title}</h1><p>{settingsPage.detail}</p></div></header>
              {error&&<p className="error" role="alert">{error}</p>}
              <div className="settingsCards" hidden={settingsSection==="lab"}>
                            <section hidden={settingsSection!=="account"} className="settingCard accountCard">
              <h3>模型账户</h3>
              <p className="muted">{status?.account ?? "未连接 ChatGPT"}</p><div className="accountRows">{(status?.accounts??[]).map(a=><div key={a.id}><span className="accountAvatar">C</span><b>{a.label}</b><span className={a.connected?"draftStamp":"reviewBadge"}>{a.connected?"已授权":"需授权"}</span>{a.id===status?.activeAccount&&<small>主账户</small>}</div>)}</div>
              {!status?.demo && !!status?.accounts.length && (
                <select
                  aria-label="ChatGPT 账户"
                  disabled={busy}
                  value={status.activeAccount ?? ""}
                  onChange={(e) => {
                    const id = e.target.value;
                    void run(async () => {
                      await saveWorking();
                      await api.selectAccount(id);
                      await load();
                    });
                  }}
                >
                  <option value="" disabled>
                    选择账户
                  </option>
                  {status.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                      {a.connected ? "" : "（需授权）"}
                    </option>
                  ))}
                </select>
              )}
              {!status?.demo && (
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (
                        !(await confirmAction(
                          "连接后，仅在主动创作或审稿时向 OpenAI 发送所需的小说片段和指令。凭据只保存在本机加密存储。",
                        ))
                      )
                        return;
                      await saveWorking();
                      await api.login();
                      await load();
                    })
                  }
                >
                  Continue with ChatGPT
                </button>
              )}
              <button disabled={busy} onClick={() => run(() => api.usage())}>
                使用额度
              </button>
              {status?.account && !status.demo && (
                <>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        if (!(await confirmAction("添加另一个独立的 ChatGPT 账户？不会自动切换账户以规避额度。")))
                          return;
                        await saveWorking();
                        await api.login({newAccount: true});
                        await load();
                      })
                    }
                  >
                    添加账户
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await saveWorking();
                        const r = await api.forget();
                        setModels([]);
                        setModel("");
                        await load();
                        if (!r.revoked)
                          setError("已退出本地账户，未确认服务器撤销。请前往 ChatGPT 设置 → 用量断开连接。");
                      })
                    }
                  >
                    退出账户
                  </button>
                </>
              )}
            </section>
            <section hidden={settingsSection!=="skill"} className="settingCard skillCard">
              <h3>写作 Skill 与语言基线</h3>
              <p className="muted">
                {status?.skill.length ? "已启用模块 " + status.skill.join("、") : "尚未导入写作 Skill"}
              </p>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.skill({strict: false});
                    setStatus(await api.status());
                  })
                }
              >
                导入 Skill（轻介入）
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.skill({strict: true});
                    setStatus(await api.status());
                  })
                }
              >
                导入 Skill（严格语言基线）
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.deepReference();
                    setStatus(await api.status());
                  })
                }
              >
                选择一篇深读参考
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.clearDeep();
                    setStatus(await api.status());
                  })
                }
              >
                移除深读参考
              </button>
            </section>
            
                {settingsSection==="account"&&<><section className="settingCard usageCard"><h3>用量概览</h3><div className="settingMetrics"><div><small>当前任务请求</small><b>{status?.usage.reduce((n,u)=>n+u.calls,0)??0}</b></div><div><small>当前任务 Token</small><b>{(status?.usage.reduce((n,u)=>n+u.total,0)??0).toLocaleString()}</b></div></div><p className="notice">仅统计服务端实际返回的任务用量，订阅剩余额度请前往账户用量页面。</p><button onClick={()=>void run(()=>api.usage())}>查看明细</button></section><section className="settingCard wide"><h3>本地嵌入模型 · Ollama</h3><p>服务地址：127.0.0.1:11434</p><p>当前模型：{status?.config.embeddingModel||"未配置"}</p><button onClick={()=>void selectSetting("parameters")}>配置本地检索模型</button></section></>}
                {settingsSection==="parameters"&&settingsConfig&&<section className="settingCard wide"><h3>项目资料与篇幅预算</h3><div className="formGrid configGrid">
              <label>
                书名
                <input
                  value={settingsConfig.title}
                  onChange={(e) => setSettingsConfig({...settingsConfig, title: e.target.value})}
                />
              </label>
              {(
                [
                  ["targetChapters", "预计总章数"],
                  ["volumes", "卷数"],
                  ["minChars", "单章最少汉字"],
                  ["maxChars", "单章最多汉字"],
                  ["mainlinePercent", "主线占比（%）"],
                  ["contextBudget", "知识上下文字符预算"],
                  ["recentChapters", "近期正文篇数"],
                  ["skillBudget", "Skill 字符预算"],
                  ["tokenBudget", "知识上下文估算 Token 上限"],
                  ["autoRevision", "自动局部修订次数（0–2）"],
                  ["requestBudget", "单次请求 BPE 预算"],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    min={key === "autoRevision" ? 0 : 1}
                    value={settingsConfig[key] ?? 0}
                    onChange={(e) => setSettingsConfig({...settingsConfig, [key]: Number(e.target.value)})}
                  />
                </label>
              ))}
              <label>
                本地 Ollama 嵌入模型（可选）
                <input
                  placeholder="留空关闭"
                  value={settingsConfig.embeddingModel ?? ""}
                  onChange={(e) => setSettingsConfig({...settingsConfig, embeddingModel: e.target.value})}
                />
              </label>
              <small className="fullField">仅向 127.0.0.1:11434 请求；需自行安装本地模型。</small>
            </div><progress max={Math.max(1,settingsConfig.targetChapters)} value={Math.min(settingsConfig.targetChapters,status?.chapters.length??0)}/><small>正式章节 {status?.chapters.length??0} / {settingsConfig.targetChapters}</small></section>}
                {settingsSection==="library"&&<div className="settingsLibrary wide"><section className="settingCard bookshelfRows"><h3>本地书架</h3>{status?.projects.map(book=><div className="bookshelfRow" key={book.id}><span className="bookCover"><Icon name="book" size={22}/></span><div><b>{book.id===status.project?bookTitle:book.title}</b><small>{book.id===status.project?"当前工程":"本地小说"}</small></div><button disabled={busy||book.id===status.project} onClick={()=>void run(()=>switchTo(()=>api.project({id:book.id})))}>切换小说</button><button className="danger" disabled={busy||book.id==="legacy"||book.id===status.project} onClick={()=>void run(async()=>{const a=await api.archiveProject({id:book.id,approved:true});if(a){setStatus(await api.status());setToast("工程已归档");}})}>归档工程</button></div>)}</section><div className="managementGrid settingsLibraryGrid">
            <section>
              <h3>小说工程</h3>
              <select
                aria-label="当前小说"
                value={status?.project ?? "legacy"}
                disabled={busy}
                onChange={(e) => {
                  const id = e.target.value;
                  void run(() => switchTo(() => api.project({id})));
                }}
              >
                {status?.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <label>
                新小说书名
                <input
                  placeholder="新小说书名"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                />
              </label>
              <button
                className="primary"
                disabled={busy || !projectName.trim()}
                onClick={() =>
                  run(async () => {
                    await switchTo(() => api.project({create: true, title: projectName}));
                    setProjectName("");
                  })
                }
              >
                创建小说
              </button>
            </section>
            <section>
              <h3>剧情分支</h3>
              <select
                aria-label="当前分支"
                value={status?.branch ?? "main"}
                disabled={busy}
                onChange={(e) => {
                  const name = e.target.value;
                  void run(() => switchTo(() => api.branch({name})));
                }}
              >
                {status?.branches.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
              <label>
                新分支名
                <input placeholder="新分支名" value={branchName} onChange={(e) => setBranchName(e.target.value)} />
              </label>
              <label>
                从第{" "}
                <input
                  type="number"
                  min={0}
                  max={status?.chapters.length ?? 0}
                  value={forkAt}
                  onChange={(e) => setForkAt(Number(e.target.value))}
                />{" "}
                章分支
              </label>
              <button
                disabled={busy || !branchName.trim()}
                onClick={() =>
                  run(async () => {
                    if (!(await confirmAction("新分支将继承指定章节及当前知识文档，请检查其中是否包含后续剧情。")))
                      return;
                    await switchTo(() => api.branch({name: branchName, fork: true, through: forkAt}));
                    setBranchName("");
                  })
                }
              >
                创建分支
              </button>
            </section>
            <section>
              <h3>项目配置</h3>
              {status && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setUtility(null);
                    setConfigEdit({...status.config});
                  }}
                >
                  书名与篇幅设置
                </button>
              )}
              <button disabled={busy} onClick={() => openWorkspace("meta")}>
                分卷设置
              </button>
              <button
                disabled={busy || !!result || !!body}
                onClick={() =>
                  run(async () => {
                    await api.importChapters();
                    await load();
                  })
                }
              >
                批量导入已有章节
              </button>
              {body && <small>请先处理当前草稿，再批量导入章节。</small>}
            </section>
            <section>
              <h3>导出、备份与恢复</h3>
              <button disabled={busy} onClick={() => run(() => api.export())}>
                导出 Markdown
              </button>
              <button disabled={busy} onClick={() => run(() => api.backup())}>
                备份正式项目 JSON
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    await api.archive();
                  })
                }
              >
                备份完整分支档案
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    await api.bookArchive();
                  })
                }
              >
                备份整本小说（所有分支）
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    if (
                      Object.keys(chapterEdits).length &&
                      !(await confirmAction("打开恢复工程会离开当前未保存章节。"))
                    )
                      return;
                    if (await api.bookRestore()) {
                      setSelected(null);
                      await load();
                    }
                  })
                }
              >
                恢复整本小说为新工程
              </button>
              <label>
                恢复用的新分支名
                <input value={restoreName} onChange={(e) => setRestoreName(e.target.value)} />
              </label>
              <button
                disabled={busy || !restoreName.trim()}
                onClick={() =>
                  run(async () => {
                    await saveWorking();
                    if (
                      Object.keys(chapterEdits).length &&
                      !(await confirmAction("切换到恢复分支会离开当前未保存章节。"))
                    )
                      return;
                    if (await api.restore({name: restoreName})) {
                      setSelected(null);
                      setRestoreName("");
                      await load();
                    }
                  })
                }
              >
                恢复备份至新分支
              </button>
            </section>
          </div></div>}
                {settingsSection==="appearance"&&<><section className="settingCard wide"><h3>外观与正文</h3><div className="appearanceFields"><label>界面主题<select aria-label="界面主题" value={theme} onChange={ev=>{if(ev.target.value!==theme)toggleTheme()}}><option value="light">浅色</option><option value="dark">深色</option></select></label><label>正文字体<select value={appearance.font} onChange={ev=>setAppearance(v=>({...v,font:ev.target.value}))}><option value="serif">Noto Serif SC / 宋体</option><option value="sans">Noto Sans SC / 黑体</option></select></label><label>字号<select value={appearance.size} onChange={ev=>setAppearance(v=>({...v,size:Number(ev.target.value)}))}>{[15,16,17,18,20,22].map(n=><option key={n}>{n}</option>)}</select></label><label>行宽<select value={appearance.width} onChange={ev=>setAppearance(v=>({...v,width:Number(ev.target.value)}))}>{[620,720,780,860,960].map(n=><option key={n}>{n}</option>)}</select></label></div><p className="appearancePreview">临川城的春雨来得毫无征兆。</p></section><section className="settingCard"><h3>快捷键</h3>{[["全局命令面板","Ctrl + K"],["保存草稿","Ctrl + S"],["专注模式","Ctrl + Shift + F"],["新建章节","Ctrl + N"],["关闭弹窗","Esc"]].map(([label,key])=><div className="settingsKey" key={key}><span>{label}</span><kbd>{key}</kbd></div>)}</section><section className="settingCard"><h3>软件更新</h3><UpdatePanel api={api} inline blocked={true} install={async()=>{throw Error("请返回工作台后完成安全更新")}}/><small>安装前返回工作台，保存所有工作副本。</small></section></>}
              </div>
              {settingsSection==="lab"&&<><LabPanel api={api} model={model} demo={!!status?.demo} hasSkill={!!status?.skill.includes("A")} embeddingModel={status?.config.embeddingModel} busy={busy} run={run} stage={stage}/><details className="settingCard labBench"><summary>独立匿名测试</summary><section hidden={settingsSection!=="lab"} className="settingCard testCard">
              <h3>独立匿名测试</h3>
              <label>
                命题
                <select aria-label="基准命题" value={benchTask} onChange={(e) => setBenchTask(e.target.value)}>
                  <option value="T01">最后一班渡船</option>
                  <option value="T02">第十七张照片</option>
                  <option value="T03">钟楼之下</option>
                </select>
              </label>
              <label>
                实验组
                <select aria-label="基准实验组" value={benchMode} onChange={(e) => setBenchMode(e.target.value)}>
                  <option value="native">原生（1次）</option>
                  <option value="full">完整规则注入（1次）</option>
                  <option value="adaptive">分阶段介入（最多4次）</option>
                </select>
              </label>
              <button
                disabled={busy || !model}
                onClick={() =>
                  run(async () => {
                    const r = await api.benchmark({model, task: benchTask, mode: benchMode});
                    if (r) setBenchResult(r.path);
                  })
                }
              >
                执行独立测试
              </button>
              <small>{benchResult || "只将匿名正文交给评审；private 目录保存映射和中间结果。"}</small>
            </section>
</details></>}
            </div>
          </div>
          <footer className="settingsFooter"><small>本地优先 · 正式工程配置按作者确认保存</small><button className="primary" disabled={busy||!settingsDirty||!settingsConfig} onClick={()=>void run(async()=>{if(settingsConfig){await api.config(settingsConfig);setStatus(await api.status());setToast("项目参数已保存")}})}><Icon name="check" size={15}/>保存项目设置</button></footer>
        </main>
      )}

      {guide && (
        <Dialog label="使用指南" className="guideDialog" onClose={() => setGuide(false)}>
          <DialogHeader title="使用指南" onClose={() => setGuide(false)} />
          <div className="guideContent">
            <ol>
              <li>从小说菜单创建工程，或导入已有章节和设定。</li>
              <li>在稿件页手写，或在写作侧栏填写目标并生成草稿。</li>
              <li>审阅正文和状态提议，确认后提交为正式章节。</li>
            </ol>
            <h3>快捷键</h3>
            <dl>
              <dt>保存工作副本</dt>
              <dd>
                <kbd>Ctrl / ⌘</kbd> + <kbd>S</kbd>
              </dd>
              <dt>搜索章节</dt>
              <dd>
                <kbd>Ctrl / ⌘</kbd> + <kbd>F</kbd>
              </dd>
              <dt>打开 AI 助手</dt>
              <dd>
                <kbd>Ctrl / ⌘</kbd> + <kbd>Shift</kbd> + <kbd>J</kbd>
              </dd>
              <dt>关闭对话框</dt>
              <dd>
                <kbd>Esc</kbd>
              </dd>
            </dl>
            <p className="muted">Demo 使用模拟模型。正式模型调用需要登录并有可用额度。</p>
          </div>
        </Dialog>
      )}
      {configEdit && (
        <Dialog
          label="项目参数"
          className="managementDialog"
          onClose={() => {
            if (!busy) setConfigEdit(null);
          }}
        >
          <form
            className="configForm"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api.config(configEdit);
                setConfigEdit(null);
                setStatus(await api.status());
              });
            }}
          >
            <DialogHeader title="项目参数" onClose={() => setConfigEdit(null)} closeDisabled={busy} />
            {error && (
              <p className="error dialogError" role="alert">
                {error}
              </p>
            )}
            <div className="formGrid configGrid">
              <label>
                书名
                <input
                  value={configEdit.title}
                  onChange={(e) => setConfigEdit({...configEdit, title: e.target.value})}
                />
              </label>
              {(
                [
                  ["targetChapters", "预计总章数"],
                  ["volumes", "卷数"],
                  ["minChars", "单章最少汉字"],
                  ["maxChars", "单章最多汉字"],
                  ["mainlinePercent", "主线占比（%）"],
                  ["contextBudget", "知识上下文字符预算"],
                  ["recentChapters", "近期正文篇数"],
                  ["skillBudget", "Skill 字符预算"],
                  ["tokenBudget", "知识上下文估算 Token 上限"],
                  ["autoRevision", "自动局部修订次数（0–2）"],
                  ["requestBudget", "单次请求 BPE 预算"],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    min={key === "autoRevision" ? 0 : 1}
                    value={configEdit[key] ?? 0}
                    onChange={(e) => setConfigEdit({...configEdit, [key]: Number(e.target.value)})}
                  />
                </label>
              ))}
              <label>
                本地 Ollama 嵌入模型（可选）
                <input
                  placeholder="留空关闭"
                  value={configEdit.embeddingModel ?? ""}
                  onChange={(e) => setConfigEdit({...configEdit, embeddingModel: e.target.value})}
                />
              </label>
              <small className="fullField">仅向 127.0.0.1:11434 请求；需自行安装本地模型。</small>
            </div>
            <div className="dialogActions">
              <button type="button" disabled={busy} onClick={() => setConfigEdit(null)}>
                取消
              </button>
              <button className="primary" disabled={busy} type="submit">
                保存
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <PromptProvider>
    <App />
  </PromptProvider>,
);

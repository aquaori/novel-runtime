import React, {useEffect, useState} from "react";
import type {LabConfig, LabReport, LabCase} from "../src/lab.js";
import {labCases, labMaxCalls, suitesForCases, type PreviousLab, type LabSuite} from "../src/lab-catalog.js";
import {Icon} from "./ui.js";
type Progress = {path?: string; calls: number; cases: LabCase[]; status: LabReport["status"]};
export interface LabApi {
  labRun(a: LabConfig): Promise<{path: string; report: LabReport} | null>;
  labImport(): Promise<PreviousLab | null>;
  onLabProgress(fn: (data: Progress) => void): () => void;
  cancel(): Promise<boolean>;
}
const items: {id: LabSuite; label: string}[] = [
  {id: "offline", label: "离线核心回归"},
  {id: "connection", label: "流式模型连通性"},
  {id: "harness", label: "Harness 全链路"},
  {id: "memory", label: "长程记忆"},
  {id: "consistency", label: "一致性正负例"},
  {id: "recovery", label: "真实推理 + 人工故障注入"},
  {id: "benchmark", label: "三命题写作对照"},
  {id: "embedding", label: "本机 Ollama 语义检索"},
];
const labels = {pass: "通过", fail: "失败", skip: "跳过", blocked: "阻塞", unrun: "未执行"};
export function LabPanel({
  api,
  model,
  demo,
  hasSkill,
  embeddingModel,
  run,
  busy,
  stage,
}: {
  api: LabApi;
  model: string;
  demo: boolean;
  hasSkill: boolean;
  embeddingModel?: string;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  busy: boolean;
  stage: string;
}) {
  const [ids, setIds] = useState<string[]>(labCases.filter((c) => c.suite === "offline").map((c) => c.id)),
    [maxCalls, setMaxCalls] = useState(0),
    [imported, setImported] = useState(false),
    [progress, setProgress] = useState<Progress | null>(null),
    [result, setResult] = useState<{path: string; report: LabReport} | null>(null),
    [error, setError] = useState(""),
    [previous, setPrevious] = useState<PreviousLab | null>(null);
  useEffect(() => api.onLabProgress(setProgress), []);
  const suites = suitesForCases(ids),
    ceiling = labMaxCalls(suites, ids);
  const needsSkill = labCases.some(
    (c) => ids.includes(c.id) && c.suite === "benchmark" && !c.id.endsWith("-native"),
  );
  const blocked =
    (ceiling > 0 && !model) ||
    (needsSkill && (!hasSkill || !imported)) ||
    (suites.includes("embedding") && !embeddingModel);
  function select(next: string[]) {
    setIds(next);
    const cost = labMaxCalls(suitesForCases(next), next);
    setMaxCalls(cost === 0 ? 0 : cost <= 20 ? 20 : 60);
  }
  function toggle(id: string, checked: boolean) {
    select(checked ? [...new Set([...ids, id])] : ids.filter((x) => x !== id));
  }
  function preset(n: number) {
    setPrevious(null);
    setMaxCalls(n);
    setIds(
      labCases
        .filter((c) =>
          n === 0
            ? c.suite === "offline"
            : c.suite !== "embedding" && (c.suite !== "benchmark" || (n === 60 && hasSkill)),
        )
        .map((c) => c.id),
    );
    setImported(false);
  }
  function importReport() {
    void run(async () => {
      setError("");
      try {
        const old = await api.labImport();
        if (!old) return;
        setPrevious(old);
        setResult(null);
        setProgress(null);
        setImported(false);
        select(old.cases.filter((c) => c.status === "fail").map((c) => c.id));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  }
  const previousStatus = new Map(previous?.cases.map((c) => [c.id, c]));
  return (
    <div className="labLayout">
      <section className="labCases" aria-label="验收用例">
        <h3>选择验收范围</h3>
        <p className="muted">报告写入所选目录。测试使用与当前小说隔离的合成数据。</p>
        <div className="toolbar">
          <button aria-pressed={!previous && maxCalls === 0} disabled={busy} onClick={() => preset(0)}>
            离线 · 0 次
          </button>
          <button aria-pressed={!previous && maxCalls === 20} disabled={busy || !model} onClick={() => preset(20)}>
            标准 · 最多 20 次
          </button>
          <button aria-pressed={!previous && maxCalls === 60} disabled={busy || !model} onClick={() => preset(60)}>
            深度 · 最多 60 次
          </button>
          <button disabled={busy} onClick={importReport}>
            导入历史报告
          </button>
        </div>
        {previous && (
          <section className="studioCard">
            <h3>历史报告 · {previous.version}</h3>
            <p>
              {previous.id} · {previous.mode} · {previous.model || "无模型"}
            </p>
            <p>
              通过 {previous.cases.filter((c) => c.status === "pass").length} · 失败{" "}
              {previous.cases.filter((c) => c.status === "fail").length} · 其余{" "}
              {previous.cases.filter((c) => !["pass", "fail"].includes(c.status)).length}
              {previous.unknownCases ? " · 未识别 " + previous.unknownCases + " 项" : ""}
            </p>
            {previous.model && previous.model !== model && (
              <p className="notice">本次使用当前选择的模型，与原报告不同，结果不可直接归因于代码修复。</p>
            )}
            <div className="toolbar">
              <button
                disabled={busy}
                onClick={() => select(previous.cases.filter((c) => c.status === "fail").map((c) => c.id))}
              >
                仅选失败项
              </button>
              <button
                disabled={busy}
                onClick={() => select(previous.cases.filter((c) => c.status !== "pass").map((c) => c.id))}
              >
                选择全部未通过项
              </button>
              <button disabled={busy} onClick={() => setPrevious(null)}>
                清除历史报告关联
              </button>
            </div>
            <small>默认只选失败用例。阻塞、跳过、未执行和已通过项均可自行勾选；不会自动执行。</small>
          </section>
        )}
        {items.map((x) => {
          const cases = labCases.filter((c) => c.suite === x.id),
            count = cases.filter((c) => ids.includes(c.id)).length;
          return (
            <details key={x.id} open={(!!previous && cases.some((c) => previousStatus.has(c.id))) || undefined}>
              <summary>
                {x.label} · {count}/{cases.length} 项 ·{" "}
                {cases.filter((c) => ids.includes(c.id)).reduce((n, c) => n + c.cost, 0)} 次
              </summary>
              <label className="checkRow">
                <input
                  type="checkbox"
                  checked={count === cases.length}
                  disabled={busy}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...new Set([...ids, ...cases.map((c) => c.id)])]
                        : ids.filter((id) => !cases.some((c) => c.id === id)),
                    )
                  }
                />
                全组选中
              </label>
              {cases.map((c) => {
                const old = previousStatus.get(c.id);
                return (
                  <label className="checkRow" key={c.id}>
                    <input
                      aria-label={c.id}
                      type="checkbox"
                      checked={ids.includes(c.id)}
                      disabled={busy}
                      onChange={(e) => toggle(c.id, e.target.checked)}
                    />
                    <span>
                      <b>{c.label}</b> · {c.id} · {c.cost} 次
                      {old && (
                        <>
                          <br />
                          <small>
                            上次：{labels[old.status]} · {old.detail}
                          </small>
                        </>
                      )}
                    </span>
                  </label>
                );
              })}
            </details>
          );
        })}
        {needsSkill && (
          <label className="checkRow">
            <input
              type="checkbox"
              checked={imported}
              disabled={busy || !hasSkill}
              onChange={(e) => setImported(e.target.checked)}
            />
            允许对照实验使用当前已导入的标准 Skill（不含深读参考）{!hasSkill ? "；请先导入 Skill" : ""}
          </label>
        )}
        {suites.includes("embedding") && !embeddingModel && (
          <p className="notice">本机语义检索需要先配置 Ollama 模型。</p>
        )}
      </section>
      <section className="labResults" aria-label="运行与结果">
        <h3>运行与结果</h3>
        <p className="muted">
          {demo ? "Demo 模拟模型" : model ? "当前模型：" + model : "未连接模型，可运行离线测试"}
        </p>
        <dl className="labStats">
          <div>
            <dt>已选用例</dt>
            <dd>{ids.length}</dd>
          </div>
          <div>
            <dt>预计调用</dt>
            <dd>{ceiling}</dd>
          </div>
          <div>
            <dt>调用上限</dt>
            <dd>{maxCalls}</dd>
          </div>
        </dl>
        <small>额度不足时会跳过或停止真实请求。</small>
        <button
          className="primary"
          disabled={busy || !ids.length || ceiling > maxCalls || blocked}
          onClick={() =>
            run(async () => {
              setError("");
              setResult(null);
              setProgress(null);
              try {
                const r = await api.labRun({
                  suites,
                  caseIds: ids,
                  sourceRunId: previous?.id,
                  maxCalls,
                  model: ceiling ? model : "",
                  includeImportedSkill: imported && needsSkill,
                  embeddingModel: suites.includes("embedding") ? embeddingModel : undefined,
                });
                if (r) setResult(r);
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              }
            })
          }
        >
          <Icon name="flask" size={16} />
          运行验收
        </button>
        {!busy && !progress && !result && <p className="labEmpty muted">运行后可在这里查看每项结果和报告位置。</p>}
        {busy && (
          <p role="status">
            {stage} · 已发起 {progress?.calls ?? 0} 次请求
          </p>
        )}
        {progress?.path && !result && <p>报告目录：{progress.path}</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {result && (
          <section className="labSaved" role="status">
            <h3>报告已保存</h3>
            <p>{result.path}</p>
            <p>写作盲评时请提供报告中的 blind 目录。</p>
            <p>
              已返回 {result.report.requests.reduce((n, r) => n + (r.usage?.totalTokens ?? 0), 0)} tokens，覆盖{" "}
              {result.report.requests.filter((r) => r.usage).length} 次请求。
            </p>
          </section>
        )}
        {progress && (
          <section>
            <h3>用例结果</h3>
            <p>
              {progress.cases.filter((c) => c.status === "pass").length} 通过 / {progress.cases.length} 已记录
            </p>
            {progress.cases.map((c) => (
              <div className="studioCard labCase" data-status={c.status} key={c.id}>
                <b>
                  {previousStatus.has(c.id) ? labels[previousStatus.get(c.id)!.status] + " → " : ""}
                  {labels[c.status]} · {c.id}
                </b>
                <p>
                  {c.detail} · {c.ms} ms · {c.calls} 次
                </p>
                {c.findings?.map((f, i) => (
                  <p key={i} className={f.severity === "error" ? "error" : ""}>
                    {f.code} · {f.message}
                  </p>
                ))}
              </div>
            ))}
          </section>
        )}
      </section>
    </div>
  );
}

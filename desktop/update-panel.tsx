import React, {useEffect, useRef, useState} from "react";
import type {UpdateStatus, UpdateChannel} from "../src/update-policy.js";
import {Icon, usePrompts} from "./ui.js";
export interface UpdateApi {
  updateStatus(): Promise<UpdateStatus>;
  updateCheck(): Promise<UpdateStatus>;
  updateDownload(): Promise<UpdateStatus>;
  updateChannel(channel: UpdateChannel): Promise<UpdateStatus>;
  updateInstall(a: {approved: boolean; project: string; branch: string; revision: number}): Promise<UpdateStatus>;
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void;
}
export function UpdatePanel({
  api,
  blocked,
  install,
  inline=false,
}: {
  api: UpdateApi;
  blocked: boolean;
  install: () => Promise<UpdateStatus>;
  inline?:boolean;
}) {
  const {confirmAction}=usePrompts();
  const [status, setStatus] = useState<UpdateStatus | null>(null),
    [expanded, setExpanded] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const panel = useRef<HTMLElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let mounted = true;
    const off = api.onUpdateStatus((s) => {
      if (mounted) setStatus(s);
    });
    void api
      .updateStatus()
      .then((s) => {
        if (mounted) setStatus(s);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      off();
    };
  }, [api]);
  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [expanded]);
  async function act(fn: () => Promise<UpdateStatus>) {
    setPending(true);
    setError("");
    try {
      setStatus(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }
  if (!status) return null;
  const labels = {
    disabled: "更新不可用",
    idle: "版本与更新",
    checking: "正在检查",
    current: "已是最新版本",
    available: "发现新版本 " + status.target,
    downloading: "正在下载 " + Math.floor(status.percent ?? 0) + "%",
    ready: "更新已就绪",
    installing: "正在安装",
    error: "更新暂不可用",
  };
  const locked = pending || ["checking", "downloading", "installing"].includes(status.phase);
  const showStatus = ["available", "ready", "downloading", "installing", "error"].includes(status.phase);
  const close = () => {
    setExpanded(false);
    trigger.current?.focus();
  };
  return (
    <section
      ref={panel}
      className={inline?"updateCorner inlineUpdate":"updateCorner"}
      aria-label="软件更新"
      onKeyDown={(event) => {
        if (event.key === "Escape" && expanded) {
          event.stopPropagation();
          close();
        }
      }}
    >
      {!inline&&<button
        ref={trigger}
        className={"updateIndicator " + (["available", "ready"].includes(status.phase) ? "hasUpdate" : "")}
        aria-label={labels[status.phase] + " · " + status.version}
        title={labels[status.phase]}
        aria-controls="update-popup"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <Icon name="refresh" size={15} />
        {showStatus && <span>{labels[status.phase]}</span>}
      </button>}
      {(expanded||inline) && (
        <div className="updatePopup" id="update-popup">
          {!inline&&<header className="panelHeading">
            <h3>软件更新</h3>
            <button className="iconButton" aria-label="关闭" title="关闭" onClick={close}>
              <Icon name="close" size={16} />
            </button>
          </header>}
          <small>当前版本 {status.version}</small>
          <label>
            发布通道
            <select
              aria-label="更新通道"
              value={status.channel}
              disabled={locked || status.phase === "disabled"}
              onChange={(e) => void act(() => api.updateChannel(e.target.value as UpdateChannel))}
            >
              <option value="stable">Stable · 稳定版</option>
              <option value="preview">Preview · 测试版</option>
            </select>
          </label>
          <p role="status">{labels[status.phase]}</p>
          {status.message && <p>{status.message}</p>}
          {status.phase === "downloading" && <progress value={status.percent ?? 0} max={100} />}
          {status.phase === "available" && (
            <button className="primary" disabled={pending} onClick={() => void act(() => api.updateDownload())}>
              后台下载更新
            </button>
          )}
          {status.phase === "ready" && (
            <>
              <button
                className="primary"
                disabled={blocked || pending}
                onClick={async () => {
                  if ((await confirmAction("保存当前稿件并备份全部小说数据库，然后关闭软件安装更新？"))) void act(install);
                }}
              >
                保存并重启更新
              </button>
              {blocked && <small>请先结束任务、关闭编辑弹窗并保存其中的修改。</small>}
            </>
          )}
          {!["disabled", "available", "downloading", "ready", "installing"].includes(status.phase) && (
            <button disabled={locked} onClick={() => void act(() => api.updateCheck())}>
              检查更新
            </button>
          )}
          {status.phase === "error" && <small>旧版仍可使用。可重试检查或手动从 GitHub Releases 下载安装包。</small>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <small>后台检查不会自动安装。安装时会创建本地 SQLite 快照。</small>
        </div>
      )}
    </section>
  );
}

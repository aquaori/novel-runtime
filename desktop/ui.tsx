import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type Confirmation = {
  title: string;
  message: string;
  detail?: string;
  action?: string;
  destructive?: boolean;
};
type PromptBridge = {
  setModalVisible?(visible: boolean): void;
  setTheme?(theme: "light" | "dark"): void;
  onConfirmRequest?(handler: (id: string, prompt: Confirmation) => void): () => void;
  confirmResult?(id: string, approved: boolean): void;
};
const promptBridge = (window as Window & {novel?: PromptBridge}).novel;

const themeStorageKey = "novel-runtime.theme";
export function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem(themeStorageKey);
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return "light";
  });
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    promptBridge?.setTheme?.(theme);
    try {
      localStorage.setItem(themeStorageKey, theme);
    } catch {}
  }, [theme]);
  const toggleTheme = useCallback(() => setTheme((prev) => (prev === "light" ? "dark" : "light")), []);
  return {theme, toggleTheme};
}

function syncWindowModal() {
  promptBridge?.setModalVisible?.(!!document.querySelector("dialog[open]"));
}

const paths = {
  book: "M4 19V5a2 2 0 0 1 2-2h13v17H6a2 2 0 0 1 0-4h13M8 7h7m-7 4h5",
  pen: "m13 6 5 5M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z",
  page: "M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6",
  outline: "M9 5h11M9 12h11M9 19h11M4 5h.1M4 12h.1M4 19h.1",
  archive: "M3 4h18v5H3zm2 5v11h14V9m-9 4h4",
  graph:
    "M7 7l10 4m-9 6 9-4M5 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm14 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  history: "M3 12a9 9 0 1 1 2.7 6.4M3 5v7h7m2-4v5l3 2",
  spark: "M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z",
  flask: "M9 3h6m-5 0v7L4.5 19a1.3 1.3 0 0 0 1.1 2h12.8a1.3 1.3 0 0 0 1.1-2L14 10V3M8 15h8",
  settings: "M4 7h16M4 17h16M9 4v6m6 4v6",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.1-1.5 2.4m0 3h.01",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1.5 4.5L20 20",
  plus: "M12 5v14M5 12h14",
  focus: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
  panel: "M3 5h18v14H3zm12 0v14",
  check: "m5 12 4 4L19 6",
  alert: "M12 3 2 20h20L12 3zm0 6v5m0 3h.01",
  chevron: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  branch:
    "M6 6v12m0-3c0-5 12-1 12-9M6 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm0 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM18 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
  refresh: "M20 7v5h-5M4 17v-5h5m10.5 2a8 8 0 0 1-13 4M4.5 10a8 8 0 0 1 13-4",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  quote: "M5 7h6v6H5zm0 6v1a4 4 0 0 1-3 4m13-11h6v6h-6zm0 6v1a4 4 0 0 1-3 4",
  line: "M4 12h16",
  undo: "m9 6-5 5 5 5m-5-5h11a5 5 0 0 1 5 5v2",
  redo: "m15 6 5 5-5 5m5-5H9a5 5 0 0 0-5 5v2",
  sun: "M12 4V2m0 20v-2M4.93 4.93 3.5 3.5m17 17-1.43-1.43M4 12H2m20 0h-2M4.93 19.07 3.5 20.5m17-17-1.43 1.43M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  moon: "M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z",
  sidebar: "M3 5h18v14H3zm6 0v14",
  trash:"M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7m4-7v7",
  open:"M13 5h6v6M19 5l-9 9M11 5H5v14h14v-6",
  download:"M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
} as const;

export type IconName = keyof typeof paths;

export function Icon({name, size = 18}: {name: IconName; size?: number}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function PanelResize({
  side,
  width,
  min,
  max,
  onResize,
}: {
  side: "left" | "right";
  width: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
}) {
  const drag = useRef<{start: number; width: number} | null>(null);
  const direction = side === "left" ? 1 : -1;
  const resize = (next: number) => onResize(Math.max(min, Math.min(max, Math.round(next))));
  return (
    <div
      tabIndex={0}
      role="separator"
      aria-orientation="vertical"
      aria-label={side === "left" ? "调整目录宽度" : "调整写作助手宽度"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      className={"panelResize " + side}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        drag.current = {start: event.clientX, width};
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
      }}
      onPointerMove={(event) => {
        if (drag.current) resize(drag.current.width + (event.clientX - drag.current.start) * direction);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === "Home") resize(min);
        else if (event.key === "End") resize(max);
        else if (event.key === "ArrowRight") resize(width + 16 * direction);
        else if (event.key === "ArrowLeft") resize(width - 16 * direction);
        else return;
        event.preventDefault();
      }}
    />
  );
}

export function Dialog({
  label,
  className = "",
  onClose,
  children,
}: {
  label: string;
  className?: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = ref.current!;
    const trigger = document.activeElement;
    element.showModal();
    element.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    syncWindowModal();
    return () => {
      element.close();
      syncWindowModal();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
    >
      {children}
    </dialog>
  );
}

export function DialogHeader({
  title,
  detail,
  onClose,
  closeDisabled = false,
}: {
  title: string;
  detail?: string;
  onClose: () => void;
  closeDisabled?: boolean;
}) {
  return (
    <header className="dialogHeader">
      <div>
        <h2>{title}</h2>
        {detail && <p>{detail}</p>}
      </div>
      <button
        type="button"
        className="iconButton dialogClose"
        aria-label="关闭"
        title="关闭"
        disabled={closeDisabled}
        onClick={onClose}
      >
        <Icon name="close" size={19} />
      </button>
    </header>
  );
}

export function WorkspaceEmpty({
  icon,
  title,
  description,
  children,
}: {
  icon: IconName;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="workspaceEmpty">
      <span className="emptyIcon">
        <Icon name={icon} size={23} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}

type Prompt = Confirmation & {notice?: boolean};
const PromptContext = createContext({
  confirmAction: (_message: string, _options?: Partial<Confirmation>): Promise<boolean> => Promise.resolve(false),
  notify: (_message: string): void => {},
});

export function usePrompts() {
  return useContext(PromptContext);
}

export function PromptProvider({children}: {children: ReactNode}) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const reply = useRef<((approved: boolean) => void) | null>(null);
  const ask = useCallback(
    (next: Prompt) =>
      new Promise<boolean>((resolve) => {
        if (reply.current) {
          resolve(false);
          return;
        }
        reply.current = resolve;
        setPrompt(next);
      }),
    [],
  );
  const actions = useMemo(
    () => ({
      confirmAction: (message: string, options: Partial<Confirmation> = {}) =>
        ask({title: "确认操作", message, ...options}),
      notify: (message: string) => {
        void ask({title: "提示", message, notice: true});
      },
    }),
    [ask],
  );
  function finish(approved: boolean) {
    const resolve = reply.current;
    reply.current = null;
    setPrompt(null);
    resolve?.(approved);
  }
  useEffect(
    () =>
      promptBridge?.onConfirmRequest?.((id, request) => {
        void ask(request).then((approved) => promptBridge.confirmResult?.(id, approved));
      }),
    [ask],
  );

  return (
    <PromptContext.Provider value={actions}>
      {children}
      {prompt && (
        <Dialog className="promptDialog" label={prompt.title} onClose={() => finish(false)}>
          <DialogHeader title={prompt.title} onClose={() => finish(false)} />
          <div className="promptBody">
            <p>{prompt.message}</p>
            {prompt.detail && <p className="muted">{prompt.detail}</p>}
          </div>
          <div className="dialogActions promptActions">
            {!prompt.notice && (
              <button data-initial-focus="" onClick={() => finish(false)}>
                取消
              </button>
            )}
            <button
              data-initial-focus={prompt.notice ? "" : undefined}
              className={prompt.destructive ? "dangerPrimary" : "primary"}
              onClick={() => finish(true)}
            >
              {prompt.action ?? (prompt.notice ? "知道了" : "确认")}
            </button>
          </div>
        </Dialog>
      )}
    </PromptContext.Provider>
  );
}

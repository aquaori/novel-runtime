import React, {useEffect, useRef, useState} from "react";
import {EditorContent, useEditor, useEditorState} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {Markdown} from "@tiptap/markdown";
import {Icon,usePrompts} from "./ui.js";
import {ContextMenu,type MenuItem} from "./redesign.js";
import {createPortal} from "react-dom";

export function ManuscriptEditor({
  body,
  onChange,
  onSelection,
  onRewrite,
  onMark,
  onLookup,
  disabled,
  stream,
  toolbarHost,locate,
}: {
  body: string;
  onChange: (body: string) => void;
  onSelection: (text: string) => void;
  onRewrite: (text:string)=>void;
  onMark: (text:string,kind?:"state"|"foreshadowing")=>void;
  locate?:{text:string;nonce:number}|null;
  onLookup: (text:string)=>void;
  disabled: boolean;
  stream: string;
  toolbarHost: HTMLElement | null;
}) {
  const [mode, setMode] = useState<"write" | "source" | "read">("write");
  const [searchOpen, setSearchOpen] = useState(false),
    [query, setQuery] = useState(""),
    [match, setMatch] = useState("");
  const source = useRef<HTMLTextAreaElement>(null),
    search = useRef<HTMLInputElement>(null);
  const applied = useRef(body);
  const {notify}=usePrompts();
  const [selectionMenu,setSelectionMenu]=useState<{x:number;y:number;items:MenuItem[]}|null>(null);
  const [bubble,setBubble]=useState<{text:string;left:number;top:number}|null>(null);
  const editor = useEditor({
    injectCSS: false,
    extensions: [StarterKit.configure({link: {openOnClick: false}}), Markdown],
    content: body,
    contentType: "markdown",
    editorProps: {
      attributes: {class: "inlineProse", role: "textbox", "aria-label": "章节正文", "aria-multiline": "true"},
    },
    onUpdate: ({editor: current}) => {
      const value = current.getMarkdown();
      applied.current = value;
      onChange(value);
    },
    onSelectionUpdate: ({editor: current}) => {
      const {from, to} = current.state.selection;
      const text = current.state.doc.textBetween(from, to, "\n");
      onSelection(text);
      if(from===to||!text.trim()){setBubble(null);return;}
      const position=current.view.coordsAtPos(from);
      setBubble({text,left:Math.max(8,Math.min(position.left,window.innerWidth-360)),top:Math.max(50,position.top-42)});
    },
  });
  useEffect(() => {
    if (!editor || body === applied.current) return;
    applied.current = body;
    editor.commands.setContent(body, {contentType: "markdown", emitUpdate: false});
  }, [editor, body]);
  useEffect(() => {
    editor?.setEditable(!disabled && mode === "write", false);
  }, [editor, disabled, mode]);
  useEffect(() => {
    if (searchOpen) search.current?.focus();
  }, [searchOpen]);
  useEffect(()=>{const hide=()=>setBubble(null);window.addEventListener("scroll",hide,true);window.addEventListener("resize",hide);return()=>{window.removeEventListener("scroll",hide,true);window.removeEventListener("resize",hide);}},[]);
  useEffect(()=>{if(!locate?.text||!editor)return;const text=locate.text;if(mode==="source"&&source.current){const at=body.indexOf(text);if(at>=0){source.current.focus();source.current.setSelectionRange(at,at+text.length);}return;}let at:number|undefined;editor.state.doc.descendants((node,pos)=>{if(!node.isTextblock||at!==undefined)return;const offset=node.textContent.indexOf(text);if(offset>=0)at=pos+1+offset;return false;});if(at!==undefined)editor.chain().focus().setTextSelection({from:at,to:at+text.length}).scrollIntoView().run();},[locate,editor]);
  const active = useEditorState({
    editor,
    selector: ({editor: current}) => ({
      bold: current?.isActive("bold") ?? false,
      italic: current?.isActive("italic") ?? false,
      heading: current?.isActive("heading", {level: 2}) ?? false,
      quote: current?.isActive("blockquote") ?? false,
      undo: current?.can().undo() ?? false,
      redo: current?.can().redo() ?? false,
    }),
  });
  function findNext() {
    if (!query) return;
    if (mode === "source" && source.current) {
      const el = source.current;
      const index = body.indexOf(query, el.selectionEnd);
      const at = index < 0 ? body.indexOf(query) : index;
      setMatch(at < 0 ? "未找到" : "已选中");
      if (at >= 0) {
        el.focus();
        el.setSelectionRange(at, at + query.length);
        onSelection(query);
      }
      return;
    }
    if (!editor) return;
    const occurrences: number[] = [];
    editor.state.doc.descendants((node, position) => {
      if (!node.isTextblock) return;
      const text = node.textContent;
      for (let index = text.indexOf(query); index >= 0; index = text.indexOf(query, index + query.length))
        occurrences.push(position + 1 + index);
      return false;
    });
    const at = occurrences.find((position) => position >= editor.state.selection.to) ?? occurrences[0];
    setMatch(at === undefined ? "未找到" : occurrences.length + " 处匹配");
    if (at !== undefined)
      editor
        .chain()
        .focus()
        .setTextSelection({from: at, to: at + query.length})
        .scrollIntoView()
        .run();
  }
  function chooseMode(next: typeof mode) {
    onSelection("");
    setMode(next);
  }
  const formatButtons = editor && (
    <>
      <button
        className="quiet"
        type="button"
        aria-pressed={active?.bold}
        aria-label="粗体"
        title="粗体"
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <b>B</b>
      </button>
      <button
        className="quiet"
        type="button"
        aria-pressed={active?.italic}
        aria-label="斜体"
        title="斜体"
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <i>I</i>
      </button>
      <button
        className="quiet"
        type="button"
        aria-pressed={active?.heading}
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleHeading({level: 2}).run()}
        aria-label="小标题"
        title="小标题"
      >
        H₂
      </button>
      <button
        className="quiet"
        type="button"
        aria-pressed={active?.quote}
        disabled={disabled}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        aria-label="引用"
        title="引用"
      >
        <Icon name="quote" size={15} />
      </button>
      <button
        className="quiet"
        type="button"
        disabled={disabled}
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
        aria-label="分隔线"
        title="分隔线"
      >
        <Icon name="line" size={15} />
      </button>
      <button
        className="quiet"
        type="button"
        disabled={disabled || !active?.undo}
        onClick={() => editor.chain().focus().undo().run()}
        aria-label="撤销"
        title="撤销"
      >
        <Icon name="undo" size={15} />
      </button>
      <button
        className="quiet"
        type="button"
        disabled={disabled || !active?.redo}
        onClick={() => editor.chain().focus().redo().run()}
        aria-label="重做"
        title="重做"
      >
        <Icon name="redo" size={15} />
      </button>
    </>
  );
  const views = [
    ["write", "编辑"],
    ["source", "Markdown"],
    ["read", "阅读"],
  ] as const;
  const toolbar = (
    <>
      <div className="inlineToolbar" role="toolbar" aria-label="正文格式与视图">
        {mode === "write" && editor && (
          <>
            <div className="formatGroup">{formatButtons}</div>
            <details
              className="formatMenu"
              onBlur={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))
                  event.currentTarget.open = false;
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") event.currentTarget.open = false;
              }}
            >
              <summary>
                格式
                <Icon name="down" size={12} />
              </summary>
              <div
                className="formatPopup"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("button"))
                    event.currentTarget.parentElement?.removeAttribute("open");
                }}
              >
                {formatButtons}
              </div>
            </details>
          </>
        )}
        <div className="viewGroup">
          <div className="viewChoices">
            {views.map(([key, label]) => (
              <button
                key={key}
                className="quiet"
                type="button"
                aria-pressed={mode === key}
                onClick={() => chooseMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            className="viewSelect"
            aria-label="正文视图"
            value={mode}
            onChange={(event) => chooseMode(event.target.value as typeof mode)}
          >
            {views.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="iconButton"
            type="button"
            aria-pressed={searchOpen}
            aria-label="查找正文"
            title="查找正文"
            onClick={() => setSearchOpen((active) => !active)}
          >
            <Icon name="search" size={15} />
          </button>
        </div>
      </div>
      {searchOpen && (
        <form
          className="inlineSearch"
          onSubmit={(event) => {
            event.preventDefault();
            findNext();
          }}
        >
          <input
            ref={search}
            aria-label="查找内容"
            placeholder="在正文中查找…"
            value={query}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSearchOpen(false);
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              setMatch("");
            }}
          />
          <button type="submit" disabled={!query}>
            下一处
          </button>
          <button
            type="button"
            className="iconButton"
            aria-label="关闭查找"
            title="关闭查找"
            onClick={() => setSearchOpen(false)}
          >
            <Icon name="close" size={14} />
          </button>
          <small role="status">{match}</small>
        </form>
      )}
    </>
  );
  return (
    <div className="inlineEditor" onContextMenu={ev=>{if(disabled||mode!=="write"||!editor)return;const {from,to}=editor.state.selection,text=editor.state.doc.textBetween(from,to,"\n");if(!text.trim())return;ev.preventDefault();const clip=async(cut:boolean)=>{try{await navigator.clipboard.writeText(text);if(cut&&editor.state.doc.textBetween(from,to,"\n")===text)editor.chain().focus().deleteRange({from,to}).run();}catch{notify("无法访问剪贴板");}};setBubble(null);setSelectionMenu({x:ev.clientX,y:ev.clientY,items:[{label:"AI 局部改写选中文字",icon:"spark",run:()=>onRewrite(text)},{label:"标为状态变更证据",icon:"check",run:()=>onMark(text)},{label:"标为伏笔",icon:"graph",run:()=>onMark(text,"foreshadowing")},{label:"复制",icon:"quote",separator:true,shortcut:"Ctrl + C",run:()=>void clip(false)},{label:"剪切",icon:"close",shortcut:"Ctrl + X",run:()=>void clip(true)},{label:"粘贴为纯文本",icon:"page",shortcut:"Ctrl + Shift + V",run:()=>void navigator.clipboard.readText().then(value=>{if(editor.state.doc.textBetween(from,to,"\n")===text)editor.chain().focus().setTextSelection({from,to}).insertContent({type:"text",text:value}).run()}).catch(()=>notify("无法访问剪贴板"))},{label:"在故事圣经中检索",icon:"search",separator:true,run:()=>onLookup(text)}]});}}>{selectionMenu&&<ContextMenu {...selectionMenu} onClose={()=>setSelectionMenu(null)}/>}
      {toolbarHost && createPortal(toolbar, toolbarHost)}
      {bubble&&mode==="write"&&!disabled&&!stream&&createPortal(<div className="selectionBubble" style={{left:bubble.left,top:bubble.top}} role="toolbar" aria-label="选区操作" onMouseDown={ev=>ev.preventDefault()}><button aria-label="选区粗体" onClick={()=>editor?.chain().focus().toggleBold().run()}><b>B</b></button><button aria-label="选区斜体" onClick={()=>editor?.chain().focus().toggleItalic().run()}><i>I</i></button><span className="bubbleDivider"/><button onClick={()=>{onRewrite(bubble.text);setBubble(null);}}><Icon name="spark" size={14}/>AI 改写</button><button onClick={()=>{onMark(bubble.text);setBubble(null);}}>状态变更</button><button onClick={()=>{onLookup(bubble.text);setBubble(null);}}><Icon name="search" size={14}/>检索</button></div>,document.body)}
      {stream ? (
        <div className="inlineProse liveProse" aria-live="off">
          {stream}
        </div>
      ) : (
        <>
          <div hidden={mode === "source"} className="richContent" data-read={mode === "read"}>
            <EditorContent editor={editor} />
            {!body && !disabled && mode === "write" && (
              <span className="prosePlaceholder" aria-hidden="true">
                开始写这一章…
              </span>
            )}
          </div>
          {mode === "source" && (
            <textarea
              ref={source}
              aria-label="章节 Markdown"
              className="editor sourceEditor"
              value={body}
              disabled={disabled}
              spellCheck={false}
              onChange={(event) => onChange(event.target.value)}
              onSelect={(event) => {
                const el = event.currentTarget;
                onSelection(el.value.slice(el.selectionStart, el.selectionEnd));
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

import React,{useState} from "react";
import {useEditor,EditorContent} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {Markdown} from "@tiptap/markdown";
import {diffLines} from "../src/diff.js";
// Explicit conversion: raw Markdown remains authoritative until the author applies a diff.
export function RichEditor({body,onApply,onClose,readOnly=false}:{body:string;onApply:(value:string)=>void;onClose:()=>void;readOnly?:boolean}){
 const [changed,setChanged]=useState(false),[preview,setPreview]=useState<string|null>(null),[error,setError]=useState("");
 const editor=useEditor({injectCSS:false,extensions:[StarterKit.configure({link:false}),Markdown],content:body,contentType:"markdown",editable:!readOnly,onUpdate:()=>{setChanged(true);setPreview(null);},editorProps:{attributes:{"aria-label":"富文本正文",class:"richProse"}}});
 if(!editor)return <div className="studioBackdrop"><div className="studioWindow"><p>正在初始化编辑器…</p><button onClick={onClose}>返回</button></div></div>;
 function review(){try{setPreview(editor!.getMarkdown());setError("");}catch(e){setError(e instanceof Error?e.message:String(e));}}
 return <div className="studioBackdrop"><section className="studioWindow richWindow" role="dialog" aria-label={readOnly?"阅读模式":"富文本编辑"}><header><div><h2>{readOnly?"阅读模式":"富文本编辑"}</h2><small>{readOnly?"只读，正式正文不会修改":"Markdown 是正式存储格式，格式转换后需检查差异"}</small></div><button onClick={()=>{if(!changed||confirm("放弃本次富文本修改？"))onClose();}}>返回</button></header>
 {!readOnly&&<nav className="richToolbar" aria-label="格式工具"><button aria-label="粗体" onClick={()=>editor.chain().focus().toggleBold().run()}><b>B</b></button><button aria-label="斜体" onClick={()=>editor.chain().focus().toggleItalic().run()}><i>I</i></button><button onClick={()=>editor.chain().focus().toggleHeading({level:2}).run()}>小标题</button><button onClick={()=>editor.chain().focus().toggleBlockquote().run()}>引用</button><button onClick={()=>editor.chain().focus().setHorizontalRule().run()}>分隔线</button><button onClick={()=>editor.chain().focus().undo().run()}>撤销</button><button onClick={()=>editor.chain().focus().redo().run()}>重做</button><button className="primary" disabled={!changed} onClick={review}>检查 Markdown 差异</button></nav>}
 <div className="richBody"><EditorContent editor={editor}/>{error&&<p role="alert" className="error">{error}</p>}</div>
 {preview!==null&&<section className="richDiff"><h3>转换后的差异</h3><div className="preview diff">{diffLines(body,preview).map((l,i)=><div className={l.kind} key={i}>{l.kind==="add"?"+ ":l.kind==="remove"?"− ":"  "}{l.text}</div>)}</div><div className="toolbar"><button onClick={()=>setPreview(null)}>返回编辑</button><button className="primary" disabled={preview===body} onClick={()=>{if(confirm("将预览中的 Markdown 应用到未提交工作副本？"))onApply(preview);}}>应用到工作副本</button></div></section>}
 </section></div>;
}

import {commandMatches} from "../src/command-search.js";
import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Dialog,Icon,type IconName} from "./ui.js";
export type Command={group:string;label:string;detail?:string;shortcut?:string;icon:IconName;run:()=>void};
export type MenuItem={label:string;icon:IconName;shortcut?:string;danger?:boolean;separator?:boolean;disabled?:boolean;detail?:string;run?:()=>void};
export type ReferenceView={title:string;detail:string;body:string};
export function CommandPalette({commands,onClose,disabled}:{commands:Command[];onClose:()=>void;disabled:boolean}){
const [query,setQuery]=useState(""),[active,setActive]=useState(0);
const list=commands.filter(c=>commandMatches(c.label,c.detail??"",c.group,query));
const refs=useRef<(HTMLButtonElement|null)[]>([]);
useEffect(()=>setActive(0),[query]);useEffect(()=>{refs.current[active]?.scrollIntoView({block:"nearest"})},[active]);
function invoke(i:number){if(disabled||!list[i])return;onClose();list[i].run()}
return <Dialog label="全局命令面板" className="commandPalette" onClose={onClose}><div className="paletteSearch"><Icon name="search" size={22}/><input data-initial-focus aria-label="搜索命令、章节和设定" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索章节、人物、设定或动作…" onKeyDown={e=>{if(e.key==="ArrowDown"){e.preventDefault();setActive(i=>Math.min(Math.max(0,list.length-1),i+1))}else if(e.key==="ArrowUp"){e.preventDefault();setActive(i=>Math.max(0,i-1))}else if(e.key==="Enter"){e.preventDefault();invoke(active)}}}/><kbd>Ctrl + K</kbd></div><div className="paletteResults">{[...new Set(list.map(c=>c.group))].map(g=><section key={g}><h3>{g}</h3>{list.filter(c=>c.group===g).map(c=>{const i=list.indexOf(c);return <button key={i} ref={el=>{refs.current[i]=el}} disabled={disabled} className={"paletteRow"+(i===active?" selected":"")} onMouseEnter={()=>setActive(i)} onClick={()=>invoke(i)}><span className="paletteIcon"><Icon name={c.icon} size={18}/></span><span className="paletteLabel"><b>{c.label}</b>{c.detail&&<small>{c.detail}</small>}</span>{c.shortcut&&<kbd>{c.shortcut}</kbd>}</button>})}</section>)}{!list.length&&<p className="paletteEmpty">没有匹配结果</p>}</div><footer className="paletteFooter"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 打开</span><span><kbd>Esc</kbd> 关闭</span><small>{list.length} 项结果</small></footer></Dialog>;
}
export function ContextMenu({x,y,items,onClose,heading,width}:{x:number;y:number;items:MenuItem[];onClose:()=>void;heading?:string;width?:number}){
const ref=useRef<HTMLDivElement>(null),[pos,setPos]=useState({left:x,top:y}),[active,setActive]=useState(items.findIndex(i=>!i.disabled));
const buttons=useRef<(HTMLButtonElement|null)[]>([]);
useLayoutEffect(()=>{const el=ref.current;if(el){const r=el.getBoundingClientRect();setPos({left:Math.max(8,Math.min(x,innerWidth-r.width-8)),top:Math.max(8,Math.min(y,innerHeight-r.height-8))});buttons.current[active]?.focus()}},[x,y]);
useEffect(()=>{const dismiss=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))onClose()};const resize=()=>onClose();document.addEventListener("pointerdown",dismiss);window.addEventListener("resize",resize);return()=>{document.removeEventListener("pointerdown",dismiss);window.removeEventListener("resize",resize)}},[onClose]);
function move(d:number){let i=active;for(let n=0;n<items.length;n++){i=(i+d+items.length)%items.length;if(!items[i].disabled){setActive(i);buttons.current[i]?.focus();break}}}
return createPortal(<div ref={ref} className="nrContextMenu" role="menu" aria-label={heading} style={{...pos,width}} onKeyDown={e=>{if(e.key==="Escape"||e.key==="Tab"){e.preventDefault();onClose()}else if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();move(e.key==="ArrowDown"?1:-1)}}}>{heading&&<div className="menuHeading">{heading}</div>}{items.map((m,i)=><React.Fragment key={i}>{m.separator&&<div role="separator" className="contextDivider"/>}<button ref={el=>{buttons.current[i]=el}} role="menuitem" disabled={m.disabled} title={m.detail} className={(m.danger?"dangerAction ":"")+(active===i?"active":"")} onMouseEnter={()=>{if(!m.disabled)setActive(i)}} onClick={()=>{onClose();m.run?.()}}><Icon name={m.icon} size={18}/><span>{m.label}</span>{m.shortcut&&<kbd>{m.shortcut}</kbd>}</button></React.Fragment>)}</div>,document.body);
}
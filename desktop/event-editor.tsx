import React, {useState} from "react";
import {eventKinds, type NarrativeEvent} from "../src/narrative.js";
import {Icon} from "./ui.js";

type EventEditorProps = {
  events: NarrativeEvent[];
  chapter: number;
  body: string;
  busy: boolean;
  initial?: {quote:string;kind:NarrativeEvent["kind"]}|null;
  onSave: (events: NarrativeEvent[]) => void;
  onClose: () => void;
};

export function EventEditor({events, chapter, body, busy, initial, onSave, onClose}: EventEditorProps) {
  const [list, setList] = useState<NarrativeEvent[]>(()=>initial&&events.length<100?[...events,{id:crypto.randomUUID(),chapter,entityId:"",kind:initial.kind??"state",field:"",value:"",source:{chapterId:String(chapter),quote:initial.quote},status:"draft"}]:events);
  const matchesSource = (event: NarrativeEvent) => !!event.source.quote.trim() && body.includes(event.source.quote);
  const valid = list.every(
    (event) => event.entityId.trim() && event.field.trim() && !event.field.includes(":") && matchesSource(event),
  );

  function patch(index: number, change: Partial<NarrativeEvent>) {
    setList((current) => current.map((event, i) => (i === index ? {...event, ...change} : event)));
  }
  function add() {
    setList((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        chapter,
        entityId: "",
        kind: "state",
        field: "",
        value: "",
        source: {chapterId: String(chapter), quote: ""},
        status: "draft",
      },
    ]);
  }

  return (
    <section className="eventForm" aria-label="状态提议编辑">
      <p className="muted">提交正式章节时写入状态。请从正文逐字引用证据。</p>
      {list.map((event, index) => (
        <div className="studioCard eventCard" key={event.id}>
          <div className="panelHeading">
            <strong>{event.entityId || "状态提议 " + (index + 1)}</strong>
            <button
              className="iconButton danger"
              disabled={busy}
              aria-label={"移除状态提议 " + (index + 1)}
              title="移除此项"
              onClick={() => setList((current) => current.filter((_, i) => i !== index))}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="fields2">
            <label>
              实体
              <input value={event.entityId} onChange={(e) => patch(index, {entityId: e.target.value})} />
            </label>
            <label>
              类型
              <select
                value={event.kind ?? "state"}
                onChange={(e) => patch(index, {kind: e.target.value as NarrativeEvent["kind"]})}
              >
                {eventKinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            字段
            <input value={event.field} onChange={(e) => patch(index, {field: e.target.value})} />
          </label>
          <label>
            新状态
            <textarea value={event.value} onChange={(e) => patch(index, {value: e.target.value})} />
          </label>
          <details open={event.previousValue || event.observedPreviousValue ? true : undefined}>
            <summary>前置状态（可选）</summary>
            <label>
              数据库前置值
              <input
                value={event.previousValue ?? ""}
                onChange={(e) => patch(index, {previousValue: e.target.value || undefined})}
              />
            </label>
            <label>
              正文观察前值
              <input
                value={event.observedPreviousValue ?? ""}
                onChange={(e) => patch(index, {observedPreviousValue: e.target.value || undefined})}
              />
            </label>
          </details>
          <label>
            原文证据
            <textarea
              value={event.source.quote}
              onChange={(e) => patch(index, {source: {chapterId: String(chapter), quote: e.target.value}})}
            />
          </label>
          <small className={matchesSource(event) ? "sourceMatch" : ""}>
            {matchesSource(event) ? "已匹配正文" : "需有效原文引用"}
          </small>
        </div>
      ))}
      <button disabled={busy || list.length >= 100} onClick={add}>
        <Icon name="plus" size={16} />
        新增状态提议
      </button>
      <div className="toolbar">
        <button disabled={busy} onClick={onClose}>
          取消
        </button>
        <button className="primary" disabled={busy || !valid} onClick={() => onSave(list)}>
          校验并保存
        </button>
      </div>
    </section>
  );
}

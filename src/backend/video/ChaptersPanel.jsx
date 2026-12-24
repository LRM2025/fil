import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { Section, Field, IconBtn, Label } from '../design/designFields.jsx';
import * as E from './edit.js';
import * as CH from './chapterMarks.js';
import { follow } from './follow.js';

/* Chapters in the video editor (chapterMarks.js): their row on the
   timeline, each a part from its start to the next one's, picked with a
   click and its start dragged by its left edge; and the inspector with one
   picked (its name, its start, every chapter, and the lines for a YouTube
   description). A chapter double-clicked, on the row or in the list,
   fills the timeline's view. The editor (VideoEditor.jsx) gives `ops`:
   addChapter(t, name), setChapter(id, patch, o), removeChapter(id),
   copyChapters(), zoomChapter(id), setDraft and commitDraft for a drag,
   select, seek. */

export const CH_ROW_H = 30;
const SNAP_PX = 8;
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const r2 = (n) => Math.round(n * 100) / 100;

/** The chapters' row on the timeline. `snapAt(t)`: shows (or with null
    hides) where a drag snapped, as the timeline does for clips. */
export function ChaptersRow({
  edit,
  sel,
  ops,
  clock,
  pps,
  x,
  width,
  snap,
  snapAt,
  can,
}) {
  const { openMenu } = useUI();
  const list = CH.chaptersOf(edit);
  const picked = CH.chapterOfSel(sel);
  // The chapter playing: drawn again when that changes, not on every frame.
  const nowId = useSyncExternalStore(
    clock.sub,
    () => CH.chapterAt(list, clock.get())?.id ?? null,
  );
  const now = list.find((c) => c.id === nowId) || null;
  // A chapter's start dragged by its left edge, between the ones either
  // side of it, snapping to the scenes' cuts, clips' edges and the
  // playhead (⌘ places it freely): one step to undo.
  const grab = (e, c) => {
    if (e.button !== 0 || !can) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    ops.select(['ch:' + c.id]);
    const base = edit;
    const room = CH.chapterRoom(base, c.id);
    if (!room) return;
    const x0 = e.clientX;
    const times = snap ? E.snapTimes(base, clock.get()) : [];
    let moved = false;
    follow(
      el,
      (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 3) return;
        moved = true;
        let to = c.at + (ev.clientX - x0) / pps;
        let at = null;
        if (times.length && !ev.metaKey)
          [to, at] = E.snapTo(to, times, SNAP_PX / pps);
        to = Math.min(room[1], Math.max(room[0], to));
        snapAt(at != null && Math.abs(at - to) < 1e-3 ? at : null);
        ops.setDraft(
          CH.setChapter(base, c.id, { at: E.onFrame(to, base.fps || 30) }),
        );
      },
      () => {
        snapAt(null);
        if (moved) ops.commitDraft();
      },
    );
  };
  const pick = (e, c) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    ops.select(['ch:' + c.id]);
  };
  const menu = (e, c) => {
    e.preventDefault();
    e.stopPropagation();
    ops.select(['ch:' + c.id]);
    openMenu(
      { x: e.clientX, y: e.clientY },
      [
        { v: 'rename', label: 'Rename', icon: 'pencil' },
        { v: 'go', label: 'Go to its start', icon: 'skip-back' },
        ...(can
          ? [
              {
                v: 'add',
                label: 'Add a chapter at the playhead',
                icon: 'bookmark',
                kbd: '⇧M',
              },
            ]
          : []),
        { sep: true },
        { v: 'copy', label: 'Copy for YouTube', icon: 'copy' },
        ...(can
          ? [
              { sep: true },
              {
                v: 'del',
                label: 'Delete chapter',
                icon: 'trash',
                kbd: '⌫',
                danger: true,
              },
            ]
          : []),
      ],
      (v) => {
        if (v === 'rename') ops.focusText();
        else if (v === 'go') ops.seek(c.at);
        else if (v === 'add') ops.addChapter();
        else if (v === 'copy') ops.copyChapters();
        else if (v === 'del') ops.removeChapter(c.id);
      },
    );
  };
  return (
    <div className="ve-row k-ch" style={{ height: CH_ROW_H }}>
      <div className="ve-head">
        <span className="ve-head-ic ve-ch-ic">
          <Icon name="bookmark" />
        </span>
        <button
          type="button"
          className="ve-head-name ve-cap-name"
          onClick={() => now && ops.select(['ch:' + now.id])}
        >
          Chapters · {list.length}
        </button>
        {can && (
          <span className="ve-head-acts">
            <button
              type="button"
              className="ve-hb"
              aria-label="Add a chapter at the playhead"
              data-tip="Add chapter"
              data-key="⇧M"
              onClick={() => ops.addChapter()}
            >
              <Icon name="plus" />
            </button>
          </span>
        )}
      </div>
      <div className="ve-lane" style={{ width }}>
        {list.map((c, i) => (
          <div
            key={c.id}
            data-chapter={c.id}
            className={
              've-ch' +
              (c.id === picked ? ' on' : '') +
              (c === now ? ' now' : '') +
              ((c.end - c.at) * pps < 44 ? ' is-thin' : '')
            }
            style={{
              left: x(c.at),
              width: Math.max(
                3,
                (c.end - c.at) * pps - (i + 1 < list.length ? 2 : 0),
              ),
            }}
            onPointerDown={(e) => pick(e, c)}
            onDoubleClick={() => ops.zoomChapter(c.id)}
            onContextMenu={(e) => menu(e, c)}
          >
            <span className="ve-ch-name">{CH.chapterName(c)}</span>
            {i > 0 && can && (
              <i className="ve-ch-grip" onPointerDown={(e) => grab(e, c)} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The inspector with a chapter picked (`id`): its name (typed in, or one
    to start from), its start, every chapter to go to, and the lines for a
    YouTube description with what YouTube needs. */
export function ChapterInspector({ edit, id, ops, clock, can, textRef }) {
  const t = useSyncExternalStore(clock.sub, clock.get);
  const list = CH.chaptersOf(edit);
  const c = list.find((x) => x.id === id);
  const [text, setText] = useState(c?.name || '');
  useEffect(() => setText(c?.name || ''), [c?.id, c?.name]);
  if (!c) return null;
  const first = c.n === 1;
  const room = CH.chapterRoom(edit, c.id);
  const playing = CH.chapterAt(list, t);
  const keep = () => {
    if (text.replace(/\s+/g, ' ').trim() !== c.name)
      ops.setChapter(c.id, { name: text });
  };
  const yt = CH.youtubeText(edit);
  const note = CH.youtubeNote(edit);
  return (
    <div className="ve-ch-insp">
      <header className="fz-head ve-ihead">
        <span className="fz-kind ve-ch-ic">
          <Icon name="bookmark" />
        </span>
        <span className="fz-who">
          <b className="lv-ellipsis">{CH.chapterName(c)}</b>
          <small>
            Chapter {c.n} of {list.length} · {E.lengthLabel(c.end - c.at)}
          </small>
        </span>
        {can && (
          <span className="fz-acts">
            <IconBtn
              icon="trash"
              tip="Delete chapter"
              onClick={() => ops.removeChapter(c.id)}
            />
          </span>
        )}
      </header>

      <Section title="Chapter">
        <label
          className={'fz-field text ve-ch-field' + (c.name ? ' set' : '')}
          style={{ gridColumn: '1 / -1' }}
        >
          <input
            ref={textRef}
            type="text"
            value={text}
            placeholder={`Chapter ${c.n}`}
            maxLength={E.CHAPTER_NAME_MAX}
            disabled={!can}
            spellCheck={false}
            aria-label="Chapter name"
            onChange={(e) => setText(e.target.value)}
            onBlur={keep}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setText(c.name);
                requestAnimationFrame(() => e.target.blur());
              }
            }}
          />
        </label>
        {can && (
          <div className="ve-ch-names" style={{ gridColumn: '1 / -1' }}>
            {CH.CHAPTER_NAMES.map((n) => (
              <button
                key={n}
                type="button"
                className={'ve-ch-chip' + (c.name === n ? ' on' : '')}
                aria-pressed={c.name === n}
                onClick={() => ops.setChapter(c.id, { name: n })}
              >
                {n}
              </button>
            ))}
          </div>
        )}
        <Field
          prefix="Start"
          tip={first ? 'Starts at 0:00' : 'Start'}
          unit=""
          suffix="s"
          step={0.1}
          min={0}
          col="a"
          disabled={!can || first}
          value={String(r2(c.at))}
          onChange={(s) =>
            num(s) != null &&
            room &&
            ops.setChapter(c.id, {
              at: Math.min(room[1], Math.max(room[0], num(s))),
            })
          }
        />
        <Field
          prefix="Length"
          tip="Length"
          unit=""
          suffix="s"
          col="b"
          disabled
          value={String(r2(c.end - c.at))}
          onChange={() => {}}
        />
        <button
          type="button"
          className="btn btn-sm ve-cap-act"
          style={{ gridColumn: 1 }}
          disabled={!can || !room || t < room[0] || t > room[1]}
          onClick={() =>
            ops.setChapter(c.id, { at: E.onFrame(t, edit.fps || 30) })
          }
        >
          <Icon name="bookmark" />
          Start here
        </button>
        <button
          type="button"
          className="btn btn-sm ve-cap-act"
          style={{ gridColumn: 2 }}
          onClick={() => ops.seek(c.at)}
        >
          <Icon name="skip-back" />
          Go to start
        </button>
        {first && (
          <Label tone="ve-hint">
            The first chapter starts at 0:00, as YouTube has it. Delete it and
            the next one does.
          </Label>
        )}
      </Section>

      <Section
        title={`All chapters · ${list.length}`}
        actions={
          can && (
            <IconBtn
              icon="plus"
              tip="Add chapter"
              onClick={() => ops.addChapter()}
            />
          )
        }
      >
        <div
          className="ve-cap-list ve-ch-list"
          role="listbox"
          aria-label="Chapters"
        >
          {list.map((x) => (
            <button
              key={x.id}
              type="button"
              role="option"
              aria-selected={x.id === c.id}
              className={
                've-cap-item' +
                (x.id === c.id ? ' on' : '') +
                (x === playing ? ' now' : '')
              }
              onClick={() => {
                ops.select(['ch:' + x.id]);
                ops.seek(x.at);
              }}
              onDoubleClick={() => ops.zoomChapter(x.id)}
            >
              <time>{CH.youtubeTime(x.at)}</time>
              <span>{CH.chapterName(x)}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section title="YouTube">
        <pre className="ve-ch-yt" style={{ gridColumn: '1 / -1' }}>
          {yt}
        </pre>
        <button
          type="button"
          className="fz-add ve-add-bg"
          onClick={() => ops.copyChapters()}
        >
          <Icon name="copy" />
          Copy for the description
        </button>
        <Label tone={note ? 've-hint ve-ch-warn' : 've-hint'}>
          {note ||
            'Paste them into the video’s description on YouTube, and it shows them as chapters.'}
        </Label>
      </Section>
    </div>
  );
}

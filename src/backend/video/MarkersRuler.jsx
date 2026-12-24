import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { Section, Field, IconBtn } from '../design/designFields.jsx';
import * as E from './edit.js';
import * as MK from './markers.js';
import { follow } from './follow.js';

/* Markers in the video editor (markers.js): their flags on the timeline's
   ruler, each picked with a click (the playhead to it), dragged along it,
   double-clicked to type its note there, and right-clicked for Rename,
   its colour, Make a chapter and Delete; and the inspector with one
   picked. The editor (VideoEditor.jsx) gives `ops`: addMarker(t),
   setMarker(id, patch, o), removeMarker(id), markerToChapter(id),
   setDraft and commitDraft for a drag, select, seek. */

const SNAP_PX = 8;
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const r2 = (n) => Math.round(n * 100) / 100;
/** The menu rows for a marker's colours (picked: `on`). */
const colorRows = (on) =>
  E.MARKER_COLORS.map((k) => ({
    v: 'color:' + k,
    label: MK.MARKER_COLOR_NAMES[k],
    on: on === k,
    icon: <i className={'ve-mk-dot c-' + k} />,
  }));

/** The markers' flags on the ruler. `x(t)` places a time on it; `snapAt(t)`
    shows (or with null hides) where a drag snapped. */
export function MarkerFlags({
  edit,
  sel,
  ops,
  x,
  pps,
  snap,
  clock,
  can,
  snapAt,
}) {
  const { openMenu } = useUI();
  const list = MK.markersOf(edit);
  const picked = MK.markerOfSel(sel);
  const [naming, setNaming] = useState(null);
  if (!list.length) return null;
  // Pressed: picked, the playhead to it; dragged along the ruler, snapping
  // to the clips' edges and the playhead (⌘ places it freely): one step
  // to undo.
  const press = (e, m) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    ops.select(['mk:' + m.id]);
    if (!can) return ops.seek(m.at);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const base = edit;
    const x0 = e.clientX;
    const times = snap
      ? E.snapTimes(base, clock.get()).filter((t) => Math.abs(t - m.at) > 1e-6)
      : [];
    let moved = false;
    follow(
      el,
      (ev) => {
        if (!moved && Math.abs(ev.clientX - x0) < 3) return;
        moved = true;
        let to = Math.max(0, m.at + (ev.clientX - x0) / pps);
        let at = null;
        if (times.length && !ev.metaKey)
          [to, at] = E.snapTo(to, times, SNAP_PX / pps);
        snapAt(at);
        ops.setDraft(
          MK.setMarker(base, m.id, { at: E.onFrame(to, base.fps || 30) }),
        );
      },
      () => {
        snapAt(null);
        if (moved) ops.commitDraft();
        else ops.seek(m.at);
      },
    );
  };
  const menu = (e, m) => {
    e.preventDefault();
    e.stopPropagation();
    ops.select(['mk:' + m.id]);
    openMenu(
      { x: e.clientX, y: e.clientY },
      [
        { h: MK.markerName(m) },
        ...(can
          ? [
              { v: 'rename', label: 'Rename', icon: 'pencil' },
              {
                label: 'Colour',
                icon: 'palette',
                items: colorRows(MK.colorOf(m)),
              },
              { v: 'chapter', label: 'Make a chapter', icon: 'bookmark' },
            ]
          : []),
        { v: 'go', label: 'Go to it', icon: 'flag' },
        ...(can
          ? [
              { sep: true },
              {
                v: 'del',
                label: 'Delete marker',
                icon: 'trash',
                kbd: '⌫',
                danger: true,
              },
            ]
          : []),
      ],
      (v) => {
        if (v === 'rename') setNaming(m.id);
        else if (v === 'go') ops.seek(m.at);
        else if (v === 'chapter') ops.markerToChapter(m.id);
        else if (v === 'del') ops.removeMarker(m.id);
        else if (String(v).startsWith('color:'))
          ops.setMarker(m.id, { color: String(v).slice(6) });
      },
    );
  };
  const rename = (el, m) => {
    setNaming(null);
    if (el.dataset.cancel) return;
    if (el.value.replace(/\s+/g, ' ').trim() !== (m.name || ''))
      ops.setMarker(m.id, { name: el.value });
  };
  return list.map((m) => (
    <span
      key={m.id}
      className={'ve-mk c-' + MK.colorOf(m) + (m.id === picked ? ' on' : '')}
      style={{ left: x(m.at) }}
    >
      <button
        type="button"
        className="ve-mk-flag"
        data-marker={m.id}
        aria-label={`Marker: ${MK.markerName(m)}`}
        data-tip={naming === m.id ? undefined : MK.markerName(m)}
        onPointerDown={(e) => press(e, m)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (can) setNaming(m.id);
        }}
        onContextMenu={(e) => menu(e, m)}
      >
        <svg viewBox="0 0 11 9" aria-hidden="true">
          <path d="M.5.5h10L8 4.5l2.5 4H.5z" />
        </svg>
      </button>
      {naming === m.id && (
        <input
          className="ve-mk-input"
          defaultValue={m.name || ''}
          maxLength={E.MARKER_NAME_MAX}
          placeholder="Note"
          aria-label="Marker note"
          autoFocus
          spellCheck={false}
          onFocus={(e) => e.currentTarget.select()}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') e.currentTarget.dataset.cancel = '1';
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
          onBlur={(e) => rename(e.currentTarget, m)}
        />
      )}
    </span>
  ));
}

/** The inspector with a marker picked (`id`): its note, its colour, where
    it is, Make a chapter, and every marker to go to. */
export function MarkerInspector({ edit, id, ops, clock, can, textRef }) {
  const t = useSyncExternalStore(clock.sub, clock.get);
  const list = MK.markersOf(edit);
  const m = list.find((x) => x.id === id);
  const [text, setText] = useState(m?.name || '');
  useEffect(() => setText(m?.name || ''), [m?.id, m?.name]);
  if (!m) return null;
  const keep = () => {
    if (text.replace(/\s+/g, ' ').trim() !== (m.name || ''))
      ops.setMarker(m.id, { name: text });
  };
  const fps = edit.fps || 30;
  return (
    <div className="ve-mk-insp">
      <header className="fz-head ve-ihead">
        <span className={'fz-kind ve-mk-ic c-' + MK.colorOf(m)}>
          <Icon name="flag" />
        </span>
        <span className="fz-who">
          <b className="lv-ellipsis">{MK.markerName(m)}</b>
          <small>
            Marker {m.n} of {list.length} · {E.timecode(m.at, fps)}
          </small>
        </span>
        {can && (
          <span className="fz-acts">
            <IconBtn
              icon="trash"
              tip="Delete marker"
              onClick={() => ops.removeMarker(m.id)}
            />
          </span>
        )}
      </header>

      <Section title="Marker">
        <label
          className={'fz-field text ve-ch-field' + (m.name ? ' set' : '')}
          style={{ gridColumn: '1 / -1' }}
        >
          <input
            ref={textRef}
            type="text"
            value={text}
            placeholder="A note, such as Fix the colour"
            maxLength={E.MARKER_NAME_MAX}
            disabled={!can}
            spellCheck={false}
            aria-label="Marker note"
            onChange={(e) => setText(e.target.value)}
            onBlur={keep}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setText(m.name || '');
                requestAnimationFrame(() => e.target.blur());
              }
            }}
          />
        </label>
        <div
          className="ve-mk-colors"
          style={{ gridColumn: '1 / -1' }}
          role="radiogroup"
          aria-label="Colour"
        >
          {E.MARKER_COLORS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={MK.colorOf(m) === k}
              aria-label={MK.MARKER_COLOR_NAMES[k]}
              data-tip={MK.MARKER_COLOR_NAMES[k]}
              className={
                've-mk-swatch c-' + k + (MK.colorOf(m) === k ? ' on' : '')
              }
              disabled={!can}
              onClick={() => ops.setMarker(m.id, { color: k })}
            />
          ))}
        </div>
        <Field
          prefix="At"
          tip="Where it is"
          unit=""
          suffix="s"
          step={0.1}
          min={0}
          col="a"
          disabled={!can}
          value={String(r2(m.at))}
          onChange={(s, o) =>
            num(s) != null &&
            ops.setMarker(
              m.id,
              { at: E.onFrame(Math.max(0, num(s)), fps) },
              { merge: o?.merge && 'mk-at-' + m.id },
            )
          }
        />
        <button
          type="button"
          className="btn btn-sm ve-cap-act"
          style={{ gridColumn: 2 }}
          disabled={!can || Math.abs(t - m.at) < 1e-3}
          onClick={() => ops.setMarker(m.id, { at: E.onFrame(t, fps) })}
        >
          <Icon name="flag" />
          Move here
        </button>
        {can && (
          <button
            type="button"
            className="fz-add ve-add-bg"
            onClick={() => ops.markerToChapter(m.id)}
          >
            <Icon name="bookmark" />
            Make a chapter
          </button>
        )}
      </Section>

      <Section
        title={`All markers · ${list.length}`}
        actions={
          can && (
            <IconBtn
              icon="plus"
              tip="Add marker"
              onClick={() => ops.addMarker()}
            />
          )
        }
      >
        <div
          className="ve-cap-list ve-ch-list"
          role="listbox"
          aria-label="Markers"
        >
          {list.map((x) => (
            <button
              key={x.id}
              type="button"
              role="option"
              aria-selected={x.id === m.id}
              className={'ve-cap-item' + (x.id === m.id ? ' on' : '')}
              onClick={() => {
                ops.select(['mk:' + x.id]);
                ops.seek(x.at);
              }}
            >
              <time>
                <i className={'ve-mk-dot c-' + MK.colorOf(x)} />
                {E.timecode(x.at, fps)}
              </time>
              <span>{MK.markerName(x)}</span>
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Avatar, Icon } from './ui.jsx';
import { since } from './siteStatus.js';
import { day, stretchTime } from './design/versions.js';
import {
  describe,
  sameAsNow,
  versionTime,
  versionWhen,
  whoOf,
} from './nodeHistory.js';
import { modelLabel, MODELS } from '../../server/models.js';

/* Who made a canvas node and changed it, and its version history, as in Figma
   (nodeHistory.js): - NodeStamp: on the node, above its right edge, the version
   shown on it; it opens the history. - NodeWho: who made it and who changed it
   last, and when, in the inspector's own section, with the history's button.
   - NodeHistory: the right panel's Version history for one node, newest
     first and by day: who did what when, a stretch of edits as one. Clicking a
     version shows the node as it was then, on the canvas; Restore brings it
     back as a new version. */

/** A face for `who` (whoOf), small. */
function Face({ who, size = 16 }) {
  return (
    <Avatar
      name={who.name}
      src={who.photo}
      color={who.color || 'var(--t3)'}
      className="pav lv-av lv-nh-face"
      size={size}
    />
  );
}

/** On the node: `viewing`, the version shown on it; it opens the history. */
export function NodeStamp({ viewing, onOpen }) {
  return (
    <button
      type="button"
      className="lv-nstamp"
      aria-label="Version history"
      data-tip="Version history"
      onClick={onOpen}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Icon name="history" />
      <span className="lv-ellipsis">{versionWhen(viewing.saved_at)}</span>
    </button>
  );
}

/** In the inspector: who made it and who last changed it, and its
    Version history. */
export function NodeWho({ stamp, onHistory }) {
  const row = (label, who, at) => (
    <div className="lv-nwho-r">
      <Face who={who} size={20} />
      <span className="lv-nwho-t">
        <b className="lv-ellipsis">{who.by || who.name}</b>
        <small>
          {label}
          {at ? ` ${since(at)}` : ''}
        </small>
      </span>
    </div>
  );
  return (
    <section className="ps lv-nwho">
      <div className="ps-h">History</div>
      {stamp?.made && row('Made', stamp.made, stamp.madeAt)}
      {stamp?.edited && row('Edited', stamp.edited, stamp.editedAt)}
      {!stamp && (
        <p className="ps-p">
          Made before Fil kept who made what. Changes from now on are kept.
        </p>
      )}
      <button type="button" className="btn" onClick={onHistory}>
        <Icon name="history" />
        Version history
      </button>
    </section>
  );
}

/** A model's name, by the endpoint a node stores or its short id. */
function modelName(m) {
  const label = modelLabel(m);
  if (label !== m) return label;
  for (const list of Object.values(MODELS))
    for (const x of list) if (x.id === m) return x.name;
  return m;
}
/** A version's words: the text or prompt it held, short, or else the
    model a generation node had. */
const snippet = (c) => {
  for (const k of ['prompt', 'text', 'body', 'note']) {
    const v = c?.[k];
    if (typeof v === 'string' && v.trim())
      return v.trim().replace(/\s+/g, ' ').slice(0, 140);
  }
  return typeof c?.model === 'string' && c.model ? modelName(c.model) : '';
};

/**
 * The right panel's Version history for node `node` ({ id, name, c }):
 * `load(id)` reads its versions (newest first), again as `version` (its
 * row's) changes; `person(id)` names someone; `viewing` is the version shown
 * on the canvas, `onView(v)` shows one (null: the node as it is);
 * `onRestore(v)` brings one back (only when `editable`).
 */
export function NodeHistory({
  node,
  version,
  load,
  person,
  viewing,
  onView,
  onRestore,
  onClose,
  editable,
}) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const id = node?.id;
  useEffect(() => {
    let on = true;
    setRows(null);
    setError('');
    return () => {
      on = false;
    };
  }, [id]);
  useEffect(() => {
    if (!id) return;
    let on = true;
    load(id).then(
      (r) => on && setRows(r || []),
      (e) => {
        if (!on) return;
        setRows((prev) => prev || []);
        setError(e?.message || 'The history couldn’t be read.');
      },
    );
    return () => {
      on = false;
    };
    // Each new version of the node reads it again.
  }, [id, version, load]);
  const groups = [];
  for (const v of rows || []) {
    const name = day(v.saved_at);
    if (groups.at(-1)?.name !== name) groups.push({ name, list: [] });
    groups.at(-1).list.push(v);
  }
  const restore = async (v) => {
    if (busy) return;
    setBusy(true);
    try {
      await onRestore(v);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="lv-nh" aria-label="Version history">
      <header className="lv-nh-h">
        <span className="lv-nh-ic">
          <Icon name="history" />
        </span>
        <div className="lv-nh-t">
          <b>Version history</b>
          <small className="lv-ellipsis">{node?.name}</small>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close version history"
          data-tip="Close"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </header>
      {rows == null && (
        <div className="lv-nh-skel" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} />
          ))}
        </div>
      )}
      {error && <p className="ps-p lv-nh-note lv-nh-bad">{error}</p>}
      {rows && !rows.length && !error && (
        <p className="ps-p lv-nh-note">
          No versions yet: this node was made before Fil kept them. Every change
          from now on is a version here.
        </p>
      )}
      {groups.map((g) => (
        <section key={g.name} className="lv-nh-day">
          <h3>{g.name}</h3>
          {g.list.map((v) => {
            const d = describe(v, { versions: rows });
            const who = whoOf(v.edited_by, v.edited_by_agent, person);
            const current = v === rows[0];
            const on = viewing?.id === v.id;
            const words = snippet(v.content);
            const many = v.saves > 1;
            const same = !current && node && sameAsNow(node.c, v);
            return (
              <div
                key={v.id}
                className={
                  'lv-nh-v' + (on ? ' on' : '') + (current ? ' now' : '')
                }
              >
                <button
                  type="button"
                  className="lv-nh-vb"
                  aria-pressed={on}
                  onClick={() => onView(current || on ? null : v)}
                >
                  <Face who={who} size={22} />
                  <span className="lv-nh-vt">
                    <b>
                      <span className="lv-ellipsis">{d.title}</span>
                      {current && <em>Current</em>}
                    </b>
                    {words && <span className="lv-nh-q">{words}</span>}
                    <small>
                      {who.by || who.name}
                      {' · '}
                      {many
                        ? `${stretchTime([{ at: v.saved_at }, { at: v.started_at }], versionTime)} · ${v.saves} saves`
                        : versionTime(v.saved_at)}
                    </small>
                  </span>
                </button>
                {on && editable && (
                  <div className="lv-nh-acts">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busy || same}
                      onClick={() => restore(v)}
                    >
                      {busy ? <span className="spin" /> : <Icon name="undo" />}
                      {same ? 'Same as now' : 'Restore this version'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {rows?.length >= 100 && (
        <p className="ps-p lv-nh-note">
          Fil keeps a node’s newest 100 versions.
        </p>
      )}
    </div>
  );
}

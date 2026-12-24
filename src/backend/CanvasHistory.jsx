import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase as db, unwrap } from './supabase.js';
import { Avatar, Icon } from './ui.jsx';
import { NodeLink } from './ChatPanel.jsx';
import HistoryWords from './HistoryWords.jsx';
import { day } from './design/versions.js';
import { versionTime, whoOf } from './nodeHistory.js';
import { PAGE, VERSION_COLS, feedOf, versionEvents } from './canvasHistory.js';

/* The left panel's History tab (canvasHistory.js): what was done on the
   canvas, by you and by agents, newest first, as a chat's messages: a name,
   then a sentence of what they did, naming its nodes as the chat does,
   with their pictures, each bringing one into view. Read again as the
   canvas changes while it's open. */

/**
 * `rows` are the canvas's items (id → row), `contentOf(id)` one's content
 * now; `person(id)` names someone.
 * `itemOf(id)` is what a line shows for an item: { n, i } for a node (its
 * chip), { icon, label } for a section or a page, or null once it's gone.
 * `onItem(id)` and `onNote(id)` bring them into view.
 */
export default function CanvasHistory({
  canvasId,
  rows,
  contentOf,
  person,
  itemOf,
  onItem,
  onNote,
}) {
  const [versions, setVersions] = useState(() => new Map());
  const [loaded, setLoaded] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const oldest = useRef(null);
  // Something changed on the canvas (not a node moved): a node's stamp, or
  // one added or taken away.
  const changed = useMemo(() => {
    let at = '';
    for (const r of rows.values()) {
      const t = r.edited_at || r.created_at || '';
      if (t > at) at = t;
    }
    return at + ':' + rows.size;
  }, [rows]);
  const read = (before) => {
    let q = db
      .from('canvas_item_versions')
      .select(VERSION_COLS)
      .eq('canvas_id', canvasId)
      .neq('kind', 'start');
    if (before != null) q = q.lt('seq', before);
    return q.order('seq', { ascending: false }).limit(PAGE).then(unwrap);
  };
  const take = (list, older) => {
    setVersions((was) => {
      const next = new Map(was);
      for (const v of list) next.set(v.id, v);
      return next;
    });
    if (older || oldest.current == null) {
      setMore(list.length === PAGE);
      if (list.length) oldest.current = list.at(-1).seq;
    }
  };
  useEffect(() => {
    setVersions(new Map());
    setLoaded(false);
    setMore(false);
    setError('');
    oldest.current = null;
  }, [canvasId]);
  // The newest, again as the canvas changes: new versions, and the last
  // one someone's still adding edits to.
  useEffect(() => {
    let on = true;
    const t = setTimeout(
      () =>
        read(null).then(
          (list) => {
            if (!on) return;
            take(list, false);
            setLoaded(true);
            setError('');
          },
          (e) => {
            if (!on) return;
            setLoaded(true);
            setError(e?.message || 'History couldn’t be read.');
          },
        ),
      loaded ? 800 : 0,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
    // read/take are this render's; what matters is the canvas and its changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasId, changed]);
  const earlier = async () => {
    if (busy) return;
    setBusy(true);
    try {
      take(await read(oldest.current), true);
    } catch (e) {
      setError(e?.message || 'History couldn’t be read.');
    } finally {
      setBusy(false);
    }
  };
  const days = useMemo(() => {
    const vs = [...versions.values()];
    return feedOf(versionEvents(vs, contentOf), day);
    // contentOf reads the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions, rows]);

  if (!loaded)
    return (
      <div className="lv-hist-wait" aria-busy="true">
        <span className="spin" style={{ width: 14, height: 14 }} />
      </div>
    );
  const chip = (x) => {
    const it = !x.gone && x.id ? itemOf(x.id) : null;
    if (it?.n)
      return (
        <NodeLink
          key={x.id}
          n={it.n}
          i={it.i}
          label={it.n.name}
          onOpen={onItem}
        />
      );
    if (it)
      return (
        <button
          key={x.id}
          type="button"
          className="lv-chat-node"
          onClick={() => onItem(x.id)}
        >
          <Icon name={it.icon} />
          <span className="lv-ellipsis">{it.label}</span>
        </button>
      );
    return (
      <span key={x.id || x.label} className="lv-chat-node gone">
        <span className="lv-ellipsis">
          {x.label || 'A node no longer here'}
        </span>
      </span>
    );
  };
  return (
    <div className="lv-hist">
      {error && (
        <p className="as-note lv-hist-err" role="alert">
          {error}
        </p>
      )}
      {!days.length && !error && (
        <p className="as-note">
          Nothing has happened here yet. What you add, change and generate shows
          up here, newest first.
        </p>
      )}
      {days.map((d) => (
        <section key={d.day} className="lv-hist-day">
          <h3 className="ly-sec">{d.day}</h3>
          {d.groups.map((g) => {
            const who = whoOf(g.who, g.agent, person);
            return (
              <article key={g.id} className="lv-hist-g">
                <div className="lv-hist-by">
                  {who.agent && !who.id ? (
                    <span className="lv-hist-av lv-hist-bot" aria-hidden="true">
                      <Icon name="spark" />
                    </span>
                  ) : (
                    <Avatar
                      name={who.name}
                      src={who.photo}
                      color={who.color}
                      className="pav lv-av lv-hist-av"
                      size={18}
                    />
                  )}
                  <b className="lv-ellipsis">{who.by || who.name}</b>
                  <time dateTime={g.at}>{versionTime(g.at)}</time>
                </div>
                <p className="lv-hist-msg">
                  <HistoryWords
                    lines={g.lines}
                    chip={chip}
                    onQuote={(l) => onNote(l.ann)}
                  />
                </p>
              </article>
            );
          })}
        </section>
      ))}
      {more && (
        <button
          type="button"
          className="btn lv-hist-earlier"
          disabled={busy}
          onClick={earlier}
        >
          {busy ? (
            <span className="spin" style={{ width: 11, height: 11 }} />
          ) : null}
          Show earlier
        </button>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import {
  readData,
  writeData,
  dataKind,
  dataSummary,
  fieldValue,
} from './siteData.js';
import { assetLinks, SLOT_FILL } from './pageAssets.js';
import { onFlush } from './siteLive.js';
import { richPlain } from './design/dataBind.js';

/* Site data shown as what it is: its collections and entries as tables,
   on a canvas node (a glance, where a cell is typed into) and in the full
   view (to read). All of it is edited in the Design tab's data editor. */

const ASSET_RE = /^facet:asset\/([0-9a-f-]{36})$/;

/** The data in `asset`, read: { data, id } or { error }. `pageText` reads
    the file (media.jsx's, passed in to keep this module light). */
export function useDataFile(asset, pageText) {
  const [state, setState] = useState(null);
  const { id, url } = asset;
  useEffect(() => {
    let on = true;
    // Another file starts afresh; a new link to this one keeps what's read.
    setState((s) => (s?.id === id ? s : null));
    if (!url) return;
    pageText({ id, url })
      .then(
        (t) =>
          on &&
          setState({
            data: readData(t, dataKind(asset.mime_type) || 'json', asset.name),
            id,
          }),
      )
      .catch(
        (e) =>
          on &&
          setState({
            error: e?.plain ? e.message : 'This data couldn’t be read.',
          }),
      );
    return () => {
      on = false;
    };
    // The file, by its id, once it has a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!url]);
  return state;
}

/** Library images the data shows, as links. */
function useImageLinks(data, workspaceId) {
  const ids = useMemo(() => {
    const out = new Set();
    for (const c of data?.collections || [])
      for (const f of c.fields)
        if (f.type === 'image')
          for (const it of c.items)
            if (ASSET_RE.test(String(it[f.key] || '')))
              out.add(ASSET_RE.exec(it[f.key])[1]);
    return [...out];
  }, [data]);
  const [links, setLinks] = useState(new Map());
  useEffect(() => {
    if (!ids.length || !workspaceId) return;
    let on = true;
    assetLinks(workspaceId, ids).then((m) => on && setLinks(m));
    return () => {
      on = false;
    };
  }, [ids.join(), workspaceId]);
  return (v) => {
    const s = String(v || '');
    // (An empty spot, or one a picture being made goes in.)
    if (/^facet:slot(#[a-z0-9]+)?$/.test(s)) return SLOT_FILL;
    const id = ASSET_RE.exec(s)?.[1];
    return id ? links.get(id) || null : /^https:\/\//.test(s) ? s : null;
  };
}

const cellText = (v) =>
  v == null
    ? ''
    : Array.isArray(v)
      ? v.join(', ')
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);

// Fields typed into on a tile; the others (an image, rich text, JSON, a
// reference) open the data editor.
const TYPED = new Set(['text', 'number', 'date', 'link', 'tags', 'boolean']);
/** What names an entry in a version's note: its title-like field. */
const entryName = (it, i) =>
  String(
    [it.name, it.title, it.label, it.slug, it.id].find(
      (v) => v != null && String(v).trim(),
    ) ?? `Entry ${i + 1}`,
  ).slice(0, 40);
/** What an entry is known by, wherever it moves: its id, slug or key. */
const identOf = (e) => e?.id ?? e?.slug ?? e?.key ?? null;
/** `data` with the entry `cell` names (by `ident`, else at `row`) of
    collection `key` given `value` for `field`; as it was when that entry
    is gone. */
const withCell = (data, { key, ident, row, field, value }) => ({
  ...data,
  collections: data.collections.map((x) => {
    if (x.key !== key) return x;
    const at =
      ident != null ? x.items.findIndex((e) => identOf(e) === ident) : row;
    return at < 0 || !x.items[at]
      ? x
      : {
          ...x,
          items: x.items.map((e, k) =>
            k === at ? { ...e, [field]: value } : e,
          ),
        };
  }),
});

// Cells typed in a row are saved together: a moment after the last one,
// once no cell is being typed in (as Tab goes from cell to cell), and
// never later than MAX_WAIT after the first.
const QUIET = 1200;
const MAX_WAIT = 15000;
/** A version's note for the cells it saves: "Products › Honey › Name,
    Price; Oils › Name", each entry by what it was called when it was first
    typed in. */
function noteOf(cells) {
  const colls = new Map();
  for (const x of cells) {
    const entries = colls.get(x.coll) || new Map();
    colls.set(x.coll, entries);
    const at = `${x.key}:${x.ident ?? '#' + x.row}`;
    if (!entries.has(at)) entries.set(at, { name: x.entry, fields: [] });
    const e = entries.get(at);
    if (!e.fields.includes(x.fieldName)) e.fields.push(x.fieldName);
  }
  const s = [...colls]
    .map(
      ([coll, entries]) =>
        `${coll} › ${[...entries.values()].map((e) => `${e.name} › ${e.fields.join(', ')}`).join('; ')}`,
    )
    .join('; ');
  return s.length > 120 ? s.slice(0, 119) + '…' : s;
}

/** Site data: a summary and its first collection on a tile, or every
    collection as a table to read in the full view. With `edit` ({ save(
    base, text, note) → the new version or null, open(), live(data),
    shown(data) }), a tile's cell is typed into on a double-click, shown at
    once (`live` hears the data as the tile shows it, typing and all, for
    the pages it feeds, then null; `shown`, the cells typed in) and saved,
    a moment's cells at a time, as a new version. `still`: only
    a picture, inside a button of its own (the command menu's, the chat's),
    so its collection is named, not picked. `shown`: the data as it's
    being typed in elsewhere (its node's tile), shown instead. */
export function DataPreview({
  asset,
  pageText,
  interactive = false,
  edit,
  still = false,
  shown: elsewhere = null,
  prefer = null,
}) {
  const { openMenu, toast } = useUI();
  const state = useDataFile(asset, pageText);
  // Cells typed here that the canvas doesn't show yet. They're saved
  // together a moment after the last (QUIET), on the last version saved
  // (`saved`: its data and version, `mine` once it's one of theirs), so a
  // save that fails drops out alone. The tile shows them (`local`) until
  // the canvas shows the last version saved (`until`) or a newer one made
  // elsewhere.
  const [local, setLocal] = useState(null);
  const saved = useRef(null);
  const waiting = useRef([]);
  const queue = useRef(Promise.resolve());
  // The versions these saves took the place of; the file shown when the
  // last of them was saved; the newest version shown that isn't theirs (a
  // change made elsewhere meanwhile, which a cell is then saved on).
  const replaced = useRef(new Set());
  const drained = useRef(null);
  const theirs = useRef(null);
  const shownNow = useRef(asset);
  const fresh = state?.data && state.id === asset.id ? state.data : null;
  useEffect(() => {
    shownNow.current = asset;
    if (
      fresh &&
      !replaced.current.has(asset.id) &&
      saved.current?.asset.id !== asset.id
    )
      theirs.current = { data: fresh, asset };
  });
  // The canvas caught up: it shows the last version saved, or one these
  // saves didn't replace, or another than when they were done.
  const caught =
    !!local &&
    !waiting.current.length &&
    !!fresh &&
    (asset.id === local.until ||
      !replaced.current.has(asset.id) ||
      asset.id !== drained.current);
  useEffect(() => {
    if (!caught || waiting.current.length) return;
    setLocal(null);
    saved.current = null;
  }, [caught]);
  // The data last shown, kept while a new version of it loads.
  const last = useRef(null);
  const data =
    (local && !caught ? local.data : elsewhere || fresh) ||
    (state?.error ? null : last.current);
  if (data) last.current = data;
  const [tab, setTab] = useState(null);
  // The cell being typed in: { row, key, s } (s.done once it's ended, so
  // the blur that follows doesn't save it again).
  const [typing, setTyping] = useState(null);
  const typingRef = useRef(null);
  typingRef.current = typing;
  // What's typed so far ({ s, key, ident, row, field, type, value }), a
  // moment after each key, for the pages it feeds.
  const [draft, setDraft] = useState(null);
  const draftTimer = useRef(0);
  const typed = typing && draft?.s === typing.s ? draft : null;
  // The data as the tile shows it, typing and all; null when it shows its
  // file as it is.
  const liveData = useMemo(() => {
    const shown = local && !caught ? local.data : null;
    if (!typed || !data) return shown;
    return withCell(shown || data, {
      ...typed,
      value: fieldValue(typed.value, typed.type),
    });
    // `data` is what's shown when there's nothing local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [local, caught, typed]);
  const liveRef = useRef(null);
  liveRef.current = edit?.live;
  useEffect(() => {
    liveRef.current?.(liveData);
  }, [liveData]);
  // The cells typed in (not what's being typed), shown before they save.
  const typedIn = local && !caught ? local.data : null;
  const typedInRef = useRef(null);
  typedInRef.current = edit?.shown;
  useEffect(() => {
    typedInRef.current?.(typedIn);
  }, [typedIn]);
  const editRef = useRef(edit);
  editRef.current = edit;
  // When the first cell waiting was typed, and the save that's due.
  const first = useRef(0);
  const timer = useRef(0);
  /** The tile shows the cells waiting, on the last version saved. */
  const show = () =>
    saved.current &&
    setLocal({
      data: waiting.current.reduce(withCell, saved.current.data),
      until: saved.current.mine ? saved.current.asset.id : null,
    });
  /** The cells waiting now, saved as one version. */
  const run = async () => {
    const cells = waiting.current;
    let at = saved.current;
    if (!cells.length || !at) return;
    // A version made elsewhere meanwhile: they go on it.
    const t2 = theirs.current;
    if (t2 && t2.asset.id !== at.asset.id && !replaced.current.has(t2.asset.id))
      at = { ...at, data: t2.data, asset: t2.asset };
    const next = cells.reduce(withCell, at.data);
    let out = null;
    try {
      replaced.current.add(at.asset.id);
      out = await editRef.current.save(
        at.asset,
        writeData(next),
        noteOf(cells),
      );
    } catch {
      out = null;
    }
    waiting.current = waiting.current.filter((x) => !cells.includes(x));
    if (out?.asset)
      saved.current = { data: next, asset: out.asset, mine: true };
    else if (at !== saved.current && saved.current)
      saved.current = { ...at, mine: saved.current.mine };
    if (!waiting.current.length) drained.current = shownNow.current.id;
    // Nothing saved after all: the file as it was.
    if (!waiting.current.length && !saved.current?.mine) {
      saved.current = null;
      return setLocal(null);
    }
    show();
  };
  /** Saves what's waiting now, after any save on its way (one that throws
      doesn't stop the ones after it). */
  const flush = () => {
    clearTimeout(timer.current);
    queue.current = queue.current.then(run).catch(() => {});
  };
  /** Saves what's waiting a moment after the last cell, once no cell is
      being typed in, or MAX_WAIT after the first. */
  const later = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () =>
        typingRef.current && Date.now() - first.current < MAX_WAIT
          ? later()
          : flush(),
      Math.max(0, Math.min(QUIET, first.current + MAX_WAIT - Date.now())),
    );
  };
  // The full view opening on a page this feeds: saved now.
  useEffect(
    () => (edit ? onFlush(() => waiting.current.length && flush()) : undefined),
    [!!edit],
  );
  useEffect(() => {
    // Put away (the browser tab hidden): saved now.
    const hide = () =>
      document.visibilityState === 'hidden' &&
      waiting.current.length &&
      flush();
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      // Gone (the node deleted, the canvas left): what's typed saves now,
      // and its pages show their own data.
      if (waiting.current.length) flush();
      clearTimeout(draftTimer.current);
      liveRef.current?.(null);
    };
    // Once: it reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // (Not while a newer version is still loading: typed on the old one,
  // it would undo what that version changed.)
  const typable = !!edit && !interactive && (!!local || !!fresh);
  useEffect(() => {
    if (!typable) setTyping(null);
  }, [typable]);
  const image = useImageLinks(data, asset.workspace_id);
  if (!data && !state?.error)
    return (
      <div className="lv-data">
        <span className="lv-ph">
          <span className="spin" />
        </span>
      </div>
    );
  if (!data)
    return (
      <div className="lv-data">
        <span className="lv-ph lv-data-err">
          <Icon name="warn" />
          {state.error}
        </span>
      </div>
    );
  // The one picked, else the first of those `prefer` names (a page's: the
  // collections it shows), else the first list.
  const c =
    data.collections.find((x) => x.key === tab) ||
    (prefer || [])
      .map((k) => data.collections.find((x) => x.key === k))
      .find(Boolean) ||
    data.collections.find((x) => x.list) ||
    data.collections[0];
  const fields = interactive ? c?.fields || [] : (c?.fields || []).slice(0, 4);
  const rows = interactive ? c?.items || [] : (c?.items || []).slice(0, 6);
  const canType = typable;
  /** The entry being typed in (`t`: its row, ident and what it held)'s
    `f` set to `value`, shown, and saved with the cells typed after it. */
  const commit = (t, f, value) => {
    setTyping(null);
    // The entry, wherever it is now (one with no id at its row, unless
    // entries came or went meanwhile).
    const row =
      t.ident != null
        ? c.items.findIndex((e) => identOf(e) === t.ident)
        : t.row;
    const it = c.items[row];
    if (!it || (t.ident == null && t.count !== c.items.length))
      return void toast('That entry moved while you typed. Type it again.', {
        bad: true,
      });
    if (typeof value === 'string' && value === cellText(it[f.key])) return;
    const value1 = fieldValue(value, f.type);
    if (JSON.stringify(value1 ?? null) === JSON.stringify(it[f.key] ?? null))
      return;
    // (An entry typed in before, by what it was called then.)
    const named = waiting.current.find(
      (x) =>
        x.key === c.key &&
        (t.ident != null
          ? x.ident === t.ident
          : x.ident == null && x.row === row),
    );
    const cell = {
      key: c.key,
      ident: t.ident,
      row,
      field: f.key,
      value: value1,
      coll: c.name,
      entry: named?.entry ?? entryName(it, row),
      fieldName: f.name,
    };
    if (!saved.current)
      saved.current = { data: fresh || data, asset, mine: false };
    if (!waiting.current.length) first.current = Date.now();
    waiting.current = [...waiting.current, cell];
    show();
    later();
  };
  /** Typing in entry `row`'s `key`, with what finds it again. */
  const typingAt = (row, key) => ({
    row,
    key,
    ident: identOf(c.items[row]),
    count: c.items.length,
    s: { done: false },
  });
  /** The cell after (or before) `row`'s `key` that can be typed in. */
  const step = (row, key, back) => {
    const cells = rows.flatMap((_, r) =>
      fields
        .filter((f) => TYPED.has(f.type) && f.type !== 'boolean')
        .map((f) => ({ row: r, key: f.key })),
    );
    const at = cells.findIndex((x) => x.row === row && x.key === key);
    const to = cells[at + (back ? -1 : 1)];
    return to ? typingAt(to.row, to.key) : null;
  };
  const pickCollection = (el) =>
    openMenu(
      el,
      [
        { h: `${data.collections.length} collections` },
        ...data.collections.map((x) => ({
          label: x.name,
          sub: `${x.items.length} ${x.items.length === 1 ? 'entry' : 'entries'}`,
          v: x.key,
          icon: 'database',
          on: x === c,
        })),
      ],
      setTab,
    );
  return (
    <div
      className={
        'lv-data' + (interactive ? ' live' : '') + (canType ? ' ed' : '')
      }
    >
      <div className="lv-data-h">
        <Icon name="database" />
        <b className="lv-data-sum">{dataSummary(data)}</b>
        {interactive && data.collections.length > 1 && (
          <span className="seg lv-data-tabs" role="tablist">
            {data.collections.map((x) => (
              <button
                key={x.key}
                type="button"
                role="tab"
                aria-selected={x === c}
                className={x === c ? 'on' : undefined}
                onClick={() => setTab(x.key)}
              >
                {x.name}
              </button>
            ))}
          </span>
        )}
        {!interactive && !still && c && data.collections.length > 1 ? (
          <button
            type="button"
            className="lv-data-pick"
            aria-haspopup="menu"
            data-tip="Show another collection"
            onClick={(e) => {
              // Its menu, not the tile's click (a Library tile opens the file).
              e.stopPropagation();
              pickCollection(e.currentTarget);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <span className="lv-ellipsis">{c.name}</span>
            <Icon name="chev-d" />
          </button>
        ) : (
          !interactive && c && <small>{c.name}</small>
        )}
      </div>
      {c && (
        <div className="lv-data-t">
          <table>
            <thead>
              <tr>
                {fields.map((f) => (
                  <th key={f.key}>{f.key}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((it, i) => (
                <tr key={i}>
                  {fields.map((f) => {
                    const v = it[f.key];
                    const url = f.type === 'image' && image(v);
                    const on =
                      typing && typing.row === i && typing.key === f.key;
                    // (Rich text reads as its words, not its tags.)
                    const words =
                      f.type === 'richtext' || f.type === 'markdown'
                        ? richPlain(v)
                        : cellText(v);
                    const shown = url ? (
                      <img src={url} alt="" loading="lazy" />
                    ) : f.type === 'boolean' ? (
                      v ? (
                        '✓'
                      ) : (
                        '—'
                      )
                    ) : (
                      words.slice(0, interactive ? 160 : 40)
                    );
                    if (!canType) return <td key={f.key}>{shown}</td>;
                    const typed = TYPED.has(f.type);
                    return (
                      <td
                        key={f.key}
                        className={'ed' + (on ? ' on' : '')}
                        data-tip={
                          on
                            ? undefined
                            : f.type === 'boolean'
                              ? 'Double-click to switch'
                              : typed
                                ? 'Double-click to edit'
                                : 'Double-click to edit in the data editor'
                        }
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (f.type === 'boolean')
                            return commit(typingAt(i, f.key), f, !v);
                          if (!typed) return edit.open();
                          setTyping(typingAt(i, f.key));
                        }}
                      >
                        {on ? (
                          <input
                            className="lv-data-in"
                            aria-label={`${f.name} of ${entryName(it, i)}`}
                            autoFocus
                            defaultValue={cellText(v)}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              // Shown on its pages a moment after each key.
                              const value = e.currentTarget.value;
                              const t = typing;
                              clearTimeout(draftTimer.current);
                              draftTimer.current = setTimeout(
                                () =>
                                  setDraft({
                                    s: t.s,
                                    key: c.key,
                                    ident: t.ident,
                                    row: i,
                                    field: f.key,
                                    type: f.type,
                                    value,
                                  }),
                                90,
                              );
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onBlur={(e) => {
                              if (typing.s.done) return;
                              typing.s.done = true;
                              commit(typing, f, e.currentTarget.value);
                            }}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              // (Enter that ends a word being composed.)
                              if (e.nativeEvent.isComposing) return;
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                typing.s.done = true;
                                setTyping(null);
                              } else if (e.key === 'Enter' || e.key === 'Tab') {
                                e.preventDefault();
                                typing.s.done = true;
                                const value = e.currentTarget.value;
                                const to =
                                  e.key === 'Tab'
                                    ? step(i, f.key, e.shiftKey)
                                    : null;
                                commit(typing, f, value);
                                if (to) setTyping(to);
                              }
                            }}
                          />
                        ) : (
                          shown
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!interactive &&
            c.items.length > rows.length &&
            (canType ? (
              <button
                type="button"
                className="lv-data-more"
                onClick={edit.open}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                + {c.items.length - rows.length} more · Edit data
              </button>
            ) : (
              <small className="lv-data-more">
                + {c.items.length - rows.length} more
              </small>
            ))}
        </div>
      )}
    </div>
  );
}

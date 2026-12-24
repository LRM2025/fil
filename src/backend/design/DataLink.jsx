import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { api } from '../supabase.js';
import { since } from '../siteStatus.js';
import { FIELD_TYPES, isRef } from '../siteData.js';
import {
  autoMap,
  keyColumn,
  fieldKeyFor,
  syncCollection,
  sourceName,
} from '../dataSources.js';

/* A list of the site's data kept in step with a link (src/backend/
   dataSources.js, server/dataSync.js): a Google Sheet, a CSV or a JSON
   file. In the data editor (DataEditor.jsx), a list's link button opens
   LinkDialog: the link is read on the server, its columns matched to the
   list's fields by name (each can fill another field, a new one, or none,
   with its type), and what the first import would do is shown before it's
   done. Linked, the list shows LinkStrip under its header: where it comes
   from, when it last synced (or why it couldn't, beside the last good
   sync), Sync now, and how often it syncs by itself. */

/** Site data node `node`'s link request `op` (read, status, sync,
    schedule) on canvas `where` ({ workspaceId, canvasId }). */
export const dataSource = (where, node, op, extra = {}) =>
  api('dataSource', {
    op,
    workspaceId: where.workspaceId,
    canvasId: where.canvasId,
    node,
    ...extra,
  });

/** How node `node`'s lists sync, read from the server while `on`:
    { syncs: { [collection]: { every, dueAt, lastOk, lastTried, error } },
    pending (before Fil's database has them), put(collection, sync) }. */
export function useDataLinks(where, node, on) {
  const [state, setState] = useState({ syncs: {}, pending: false });
  useEffect(() => {
    if (!on || !where || !node) return;
    let alive = true;
    dataSource(where, node, 'status')
      .then(
        (r) =>
          alive && setState({ syncs: r.syncs || {}, pending: !!r.pending }),
      )
      .catch(() => {});
    return () => {
      alive = false;
    };
    // The canvas and node stand for `where`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, where?.canvasId, node]);
  return {
    ...state,
    put: (key, sync) =>
      setState((s) => ({ ...s, syncs: { ...s.syncs, [key]: sync } })),
    waits: () => setState((s) => ({ ...s, pending: true })),
  };
}

const EVERY_LABEL = { hour: 'Every hour', day: 'Every day' };
const later = (a, b) =>
  !a ? b : !b ? a : Date.parse(a) > Date.parse(b) ? a : b;
/** "Rich text", "Products", "a, b and 3 more". */
const few = (names, n = 3) =>
  names.length <= n
    ? names.join(', ')
    : `${names.slice(0, n).join(', ')} and ${names.length - n} more`;

/** Where linked list `c` comes from and how its syncs go, under its
    header. `sync` is its row (useDataLinks'), `failed` a Sync now that
    didn't work here ({ error, at }). */
export function LinkStrip({
  c,
  src,
  sync,
  failed,
  pending,
  syncing,
  onSync,
  onEvery,
  onRemap,
  onUnlink,
}) {
  const { openMenu } = useUI();
  const last = later(sync?.lastOk, src.syncedAt);
  // The newest failure, unless a sync worked since.
  const fail =
    failed && (!last || Date.parse(failed.at) >= Date.parse(last))
      ? failed.error
      : sync?.error &&
          (!last ||
            !sync.lastTried ||
            Date.parse(sync.lastTried) >= Date.parse(last))
        ? sync.error
        : null;
  const every = sync?.every || null;
  const menu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: 'Sync by itself' },
        ...['hour', 'day'].map((v) => ({
          label: EVERY_LABEL[v],
          v,
          on: every === v,
          disabled: pending,
          sub: pending ? 'After Fil’s next update' : undefined,
        })),
        { label: 'Only when I sync', v: 'off', on: !every },
        { sep: true },
        { label: 'Change columns…', v: 'map', icon: 'table' },
        { label: 'Open the source', v: 'open', icon: 'external' },
        { sep: true },
        { label: 'Unlink', v: 'unlink', icon: 'unlink' },
      ],
      (v) => {
        if (v === 'hour' || v === 'day') onEvery(v);
        if (v === 'off') onEvery(null);
        if (v === 'map') onRemap();
        // (The address is in the page's own data: only a web one opens.)
        if (v === 'open' && /^https?:\/\//i.test(src.url))
          window.open(src.url, '_blank', 'noopener,noreferrer');
        if (v === 'unlink') onUnlink();
      },
    );
  const when = [
    last ? `Synced ${since(last)}` : 'Not synced yet',
    pending
      ? 'syncing by itself turns on with Fil’s next update'
      : every
        ? EVERY_LABEL[every].toLowerCase()
        : 'when you sync',
  ].join(' · ');
  return (
    <div
      className={'dz-src' + (fail ? ' bad' : '')}
      role="status"
      aria-label={`${c.name} sync`}
    >
      <Icon name={fail ? 'warn' : 'table'} />
      <span className="dz-src-t">
        <b>
          {fail
            ? `Couldn’t sync with ${sourceName(src)}`
            : `Kept in step with ${sourceName(src)}`}
        </b>
        <small>
          {fail
            ? `${fail}${last ? ` Last good sync ${since(last)}.` : ''}`
            : when}
        </small>
      </span>
      <button
        type="button"
        className="btn btn-sm"
        disabled={syncing}
        onClick={onSync}
      >
        {syncing ? <span className="spin" /> : <Icon name="refresh" />}
        Sync now
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Sync options"
        data-tip="Options"
        onClick={menu}
      >
        <Icon name="dots" />
      </button>
    </div>
  );
}

/** The link and its columns for list `c` of `model` (the data as edited):
    its rows read on the server, mapped and previewed, then `onDone({ table,
    src, types, every })`. `src` and `every` are its link and sync when
    it has one (Change columns…). `labels` names the field types. */
export function LinkDialog({
  c,
  model,
  src = null,
  every: everyNow = null,
  where,
  node,
  labels,
  pending,
  onDone,
  onClose,
}) {
  const [url, setUrl] = useState(src?.url || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [table, setTable] = useState(null);
  const [map, setMap] = useState({});
  const [types, setTypes] = useState({});
  const [key, setKey] = useState(null);
  const [every, setEvery] = useState(
    src ? everyNow || 'off' : pending ? 'off' : 'hour',
  );
  const read = async (path = null, first = true) => {
    if (!url.trim()) return;
    setBusy(true);
    setError('');
    try {
      const t = await dataSource(where, node, 'read', {
        url: url.trim(),
        ...(path != null
          ? { path }
          : src?.path != null && first
            ? { path: src.path }
            : {}),
      });
      const own = src && src.url === t.source.url ? src : null;
      // Its columns as they were mapped, the new ones by name.
      const m = {
        ...autoMap(t.columns, c),
        ...Object.fromEntries(
          Object.entries(own?.map || {}).filter(([col]) =>
            t.columns.includes(col),
          ),
        ),
      };
      setTable(t);
      setMap(m);
      setTypes({});
      setKey(
        own?.key && t.columns.includes(own.key) && m[own.key]
          ? own.key
          : keyColumn(t.columns, t.rows, m),
      );
    } catch (e) {
      setError(e?.message || 'That link couldn’t be read.');
    } finally {
      setBusy(false);
    }
  };
  // Changing a link's columns starts from what it reads now.
  useEffect(() => {
    if (src) read(null, true);
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const link = table && {
    url: table.source.url,
    kind: table.source.kind,
    ...(table.path != null && table.kind === 'json'
      ? { path: table.path }
      : {}),
    key,
    map,
  };
  const preview = useMemo(() => {
    if (!table) return null;
    try {
      return syncCollection(model, c.key, table, link, { types });
    } catch (e) {
      return { error: e?.message || 'Those rows can’t be used.' };
    }
    // `link` is made from these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, model, c.key, key, map, types]);
  const fieldOf = (k) =>
    preview?.collection?.fields.find((f) => f.key === k) ||
    c.fields.find((f) => f.key === k) ||
    null;
  const typeValue = (f) =>
    f ? (isRef(f.type) && f.to ? `${f.type}:${f.to}` : f.type) : 'text';
  const lists = model.collections.filter((x) => x.list);
  const used = (col) =>
    new Set(
      Object.entries(map)
        .filter(([x, k]) => x !== col && k)
        .map(([, k]) => k),
    );
  const sample = (col) => {
    const v = table.rows.find((r) => r[col] != null && r[col] !== '')?.[col];
    const s =
      v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return s.length > 40 ? s.slice(0, 39) + '…' : s;
  };
  // Escape closes it, wherever focus is (a menu open in it closes first).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const esc = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.menu.on')) return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current();
    };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, []);
  const count = table?.rows.length || 0;
  const title = !table
    ? `Keep ${c.name} in step with a sheet`
    : src
      ? `${c.name}’s columns from ${sourceName(link)}`
      : `Bring in ${count === 1 ? '1 row' : `${count.toLocaleString()} rows`} from ${sourceName(link)}`;
  return (
    <div
      className="scrim on dz-ask"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="modal dz-ask-b dz-import dz-link">
        <b>{title}</b>
        {!table ? (
          <>
            <p>
              Paste a Google Sheet’s share link, or a link to a CSV or JSON
              file. Fil reads it and shows what would change first; from then on{' '}
              {c.name} follows it, row for row.
            </p>
            <input
              className="input dz-link-in"
              type="url"
              value={url}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              aria-label="Link to a sheet, CSV or JSON file"
              spellCheck={false}
              autoFocus
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') read();
              }}
            />
            {error && <p className="dz-link-bad">{error}</p>}
            {busy && src && <p>Reading {sourceName(src)}…</p>}
            <div className="dz-ask-row">
              <button
                type="button"
                className="btn btn-sm btn-plain"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy || !url.trim()}
                onClick={() => read()}
              >
                {busy ? <span className="spin" /> : null}
                Read
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Each row is an entry of {c.name}, known by the column you choose.
              Columns fill the fields named like them; change any below.
            </p>
            {table.kind === 'json' && table.paths.length > 1 && (
              <label className="dz-link-row">
                <span>List</span>
                <select
                  className="input"
                  value={table.path ?? ''}
                  disabled={busy}
                  onChange={(e) => read(e.target.value, false)}
                >
                  {table.paths.map((p) => (
                    <option key={p.path} value={p.path}>
                      {(p.path || 'The whole file') + ` (${p.rows})`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="dz-map" role="table" aria-label="Columns">
              <div className="dz-map-h" role="row">
                <span role="columnheader">Column</span>
                <span role="columnheader">Fills</span>
                <span role="columnheader">Type</span>
              </div>
              <div className="dz-map-b">
                {table.columns.map((col) => {
                  const k = map[col] || '';
                  const taken = used(col);
                  const fresh = fieldKeyFor(col, c.fields, taken);
                  const f = k && fieldOf(k);
                  return (
                    <div className="dz-map-r" role="row" key={col}>
                      <span className="dz-map-col" role="cell" title={col}>
                        <b>{col}</b>
                        <small>{sample(col) || '—'}</small>
                      </span>
                      <select
                        className="input"
                        role="cell"
                        aria-label={`Field ${col} fills`}
                        value={k}
                        onChange={(e) =>
                          setMap((m) => ({
                            ...m,
                            [col]: e.target.value || null,
                          }))
                        }
                      >
                        {c.fields.map((x) => (
                          <option
                            key={x.key}
                            value={x.key}
                            disabled={taken.has(x.key)}
                          >
                            {x.key}
                          </option>
                        ))}
                        {fresh && !c.fields.some((x) => x.key === fresh) && (
                          <option value={fresh}>New field “{fresh}”</option>
                        )}
                        {k &&
                          !c.fields.some((x) => x.key === k) &&
                          k !== fresh && (
                            <option value={k}>New field “{k}”</option>
                          )}
                        <option value="">Leave out</option>
                      </select>
                      <select
                        className="input"
                        role="cell"
                        aria-label={`Type of ${k || col}`}
                        disabled={!k}
                        value={k ? types[k] || typeValue(f) : ''}
                        onChange={(e) =>
                          setTypes((t) => ({ ...t, [k]: e.target.value }))
                        }
                      >
                        {!k && <option value="">—</option>}
                        {FIELD_TYPES.flatMap((t) =>
                          isRef(t)
                            ? lists.map((x) => (
                                <option
                                  key={`${t}:${x.key}`}
                                  value={`${t}:${x.key}`}
                                >
                                  {labels[t]} to {x.name}
                                </option>
                              ))
                            : [
                                <option key={t} value={t}>
                                  {labels[t] || t}
                                </option>,
                              ],
                        )}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
            <label className="dz-link-row">
              <span>Entries are known by</span>
              <select
                className="input"
                value={key || ''}
                onChange={(e) => setKey(e.target.value)}
              >
                {!key && <option value="">Choose a column</option>}
                {table.columns
                  .filter((col) => map[col])
                  .map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
              </select>
            </label>
            <ul className="dz-import-l" aria-label="What changes">
              {preview?.error ? (
                <li className="bad">
                  <Icon name="warn" />
                  <span>{preview.error}</span>
                </li>
              ) : (
                preview && (
                  <>
                    {preview.added.length > 0 && (
                      <li>
                        <Icon name="plus" />
                        <span>
                          Adds{' '}
                          {preview.added.length === 1
                            ? '1 entry'
                            : `${preview.added.length} entries`}
                          : <b>{few(preview.added)}</b>
                        </span>
                      </li>
                    )}
                    {preview.updated.length > 0 && (
                      <li>
                        <Icon name="rotate-cw" />
                        <span>
                          Changes {preview.updated.length}:{' '}
                          <b>{few(preview.updated)}</b>
                        </span>
                      </li>
                    )}
                    {preview.removed.length > 0 && (
                      <li className={preview.drastic ? 'bad' : undefined}>
                        <Icon name="minus" />
                        <span>
                          Takes out{' '}
                          {preview.removed.length === 1
                            ? '1 entry'
                            : `${preview.removed.length} entries`}{' '}
                          the source doesn’t have: <b>{few(preview.removed)}</b>
                        </span>
                      </li>
                    )}
                    {preview.same > 0 && (
                      <li>
                        <Icon name="check" />
                        <span>
                          {preview.same === 1
                            ? '1 entry stays as it is'
                            : `${preview.same} entries stay as they are`}
                        </span>
                      </li>
                    )}
                    {!preview.changed && (
                      <li>
                        <Icon name="check" />
                        <span>{c.name} has this already: nothing changes.</span>
                      </li>
                    )}
                    {(preview.skipped.blank > 0 ||
                      preview.skipped.twice > 0) && (
                      <li>
                        <Icon name="warn" />
                        <span>
                          {[
                            preview.skipped.blank &&
                              `${preview.skipped.blank === 1 ? '1 row has' : `${preview.skipped.blank} rows have`} no ${key}`,
                            preview.skipped.twice &&
                              `${preview.skipped.twice === 1 ? '1 row repeats' : `${preview.skipped.twice} rows repeat`} a ${key}`,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                          , so{' '}
                          {preview.skipped.blank + preview.skipped.twice === 1
                            ? 'it’s'
                            : 'they’re'}{' '}
                          left out
                        </span>
                      </li>
                    )}
                  </>
                )
              )}
            </ul>
            <label className="dz-link-row">
              <span>Then sync</span>
              <select
                className="input"
                value={every}
                onChange={(e) => setEvery(e.target.value)}
              >
                <option value="hour" disabled={pending}>
                  Every hour
                </option>
                <option value="day" disabled={pending}>
                  Every day
                </option>
                <option value="off">Only when I press Sync now</option>
              </select>
            </label>
            {pending && (
              <p className="dz-link-note">
                Syncing by itself turns on with Fil’s next update. Sync now
                works already.
              </p>
            )}
            {error && <p className="dz-link-bad">{error}</p>}
            <div className="dz-ask-row">
              {!src && (
                <button
                  type="button"
                  className="btn btn-sm btn-plain dz-note"
                  disabled={busy}
                  onClick={() => setTable(null)}
                >
                  Back
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-plain"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy || !preview || !!preview.error}
                onClick={() =>
                  onDone({
                    table,
                    src: link,
                    types,
                    every: every === 'off' ? null : every,
                  })
                }
              >
                {src
                  ? 'Apply'
                  : preview?.changed
                    ? 'Import and keep in step'
                    : 'Keep in step'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { money } from '../../data/money.js';
import { Icon, useUI } from '../ui.jsx';
import { pageText } from '../media.jsx';
import { usePageLinks } from '../pageAssets.js';
import { guardLinks, usePreviewLinks } from '../previewLinks.js';
import { modelLabel, MODELS } from '../../../server/models.js';
import {
  VERSION_NAME_MAX,
  groupVersions,
  day,
  stretchTime,
} from './versions.js';
export { groupVersions };

/* The Design tab's version history, as Figma's: the open file's important
   times and events, newest first and grouped by day: each stretch of
   someone's editing (the Design tab saves as it goes, so a stretch is many
   saves, opened to see each) and, on their own, what else made a version
   (generated, an AI edit with what was asked, restored, updated from its
   design system or data…), who and when.
   Clicking one shows it; the file's own top bar then offers to restore it.
   Versions come from version_chain (the files each was made from). */

/** A model's name, by the endpoint a run stores or its short id. */
function modelName(m) {
  const label = modelLabel(m);
  if (label !== m) return label;
  for (const list of Object.values(MODELS))
    for (const x of list) if (x.id === m) return x.name;
  return m;
}

/** A version's title, the line under it and its icon: its name, when it has
    one, with what it was under that. */
export function describeVersion(v) {
  const auto = autoDescribe(v);
  return v.name
    ? {
        title: v.name,
        icon: 'bookmark',
        detail: auto.detail ? `${auto.title}: ${auto.detail}` : auto.title,
      }
    : auto;
}
function autoDescribe(v) {
  const model = v.model && !/^edit\//.test(v.model) ? modelName(v.model) : '';
  switch (v.kind) {
    case 'design':
      return { title: 'Edited', icon: 'pencil', detail: v.note };
    case 'restore':
      return { title: 'Restored', icon: 'history', detail: v.note };
    case 'edit':
      return { title: 'Pictures changed', icon: 'image', detail: v.note };
    case 'sync':
      // Updated from its data or design system, its links, its parts.
      return /^Updated from /.test(v.note || '')
        ? { title: v.note, icon: 'layers' }
        : { title: 'Updated', icon: 'layers', detail: v.note };
    case 'create':
      return { title: v.note || 'Created', icon: 'plus' };
    case 'revision':
      return {
        title: model ? `AI edit · ${model}` : 'AI edit',
        icon: 'wand',
        detail: v.prompt,
        quote: true,
      };
    case 'generated':
      return {
        title: model ? `Generated · ${model}` : 'Generated',
        icon: 'spark',
        detail: v.prompt,
        quote: true,
      };
    case 'upload':
      return { title: 'Uploaded', icon: 'upload', detail: v.note };
    default:
      return { title: 'Version', icon: 'history', detail: v.note };
  }
}

export const versionTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** "Oct 8, 14:02": a version's name in a note or a banner. */
export const versionWhen = (iso) =>
  `${new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${versionTime(iso)}`;

// The most versions read at once (version_chain's); past them, more on asking.
const PAGE = 200;
/** Whether versions as read (newest first) stop at the most read at once
    with older ones before them. */
const hasMore = (got) => {
  const own = got.filter((x) => 'from' in x);
  const last = own.at(-1);
  return own.length >= PAGE && !!last?.from && last.kind !== 'create';
};
/** A page's branches, above its versions (branches.js); an app's too
    (`b.noun`: what it's a branch of). */
function BranchList({ b }) {
  const noun = b.noun || 'page';
  const { openMenu } = useUI();
  const [naming, setNaming] = useState(null);
  const go = () => {
    const name = String(naming || '').trim();
    setNaming(null);
    if (name) b.onNew(name);
  };
  return (
    <section className="dz-branches">
      <div className="dz-branches-h">
        <b>Branches</b>
        <button
          type="button"
          className="btn btn-sm btn-plain"
          onClick={() => setNaming('')}
        >
          <Icon name="plus" />
          New branch
        </button>
      </div>
      {naming != null && (
        <input
          autoFocus
          className="fz-input dz-branch-name"
          aria-label="The branch’s name"
          placeholder="Darker hero"
          value={naming}
          maxLength={40}
          onChange={(e) => setNaming(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') go();
            if (e.key === 'Escape') setNaming(null);
          }}
          onBlur={go}
        />
      )}
      {b.list.map((x) => (
        <div key={x.id} className={'dz-branch' + (b.on === x.id ? ' on' : '')}>
          <button
            type="button"
            className="dz-branch-open"
            onClick={() => (b.on === x.id ? b.onLeave() : b.onOpen(x))}
          >
            <Icon name="spline" />
            <span className="lv-ellipsis">{x.name}</span>
            {b.on === x.id && <small>You’re on it</small>}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={`${x.name} options`}
            data-tip="Options"
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                [
                  {
                    label: `Merge into the ${noun}`,
                    v: 'merge',
                    icon: 'check',
                  },
                  { label: 'Delete', v: 'del', icon: 'trash', danger: true },
                ],
                (v) => (v === 'merge' ? b.onMerge(x) : b.onDelete(x)),
              )
            }
          >
            <Icon name="dots" />
          </button>
        </div>
      ))}
      {!b.list.length && naming == null && (
        <p className="dz-hist-note">
          Try something without touching the {noun}, then merge it in.
        </p>
      )}
    </section>
  );
}

export default function DesignHistory({
  branches = null,
  load,
  more,
  current,
  viewing,
  onView,
  onClose,
  nameOf,
  refresh,
  running,
  viewWhileRunning = false,
  onName,
}) {
  const { toast } = useUI();
  const [rows, setRows] = useState(null);
  // Names given here, by run, over what was read; the version being named;
  // and only the named ones shown.
  const [given, setGiven] = useState({});
  const [naming, setNaming] = useState(null);
  const [onlyNamed, setOnlyNamed] = useState(false);
  // Older versions read on asking, and whether there may be more.
  const [older, setOlder] = useState([]);
  const [moreLeft, setMoreLeft] = useState(false);
  const [reading, setReading] = useState(false);
  // Stretches of editing opened to show each save, by their newest's job.
  const [open, setOpen] = useState(() => new Set());
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    setError('');
    load()
      .then((r) => {
        if (!on) return;
        // A new version (an autosave) adds to what's shown; versions read
        // before, and older ones asked for, stay.
        setRows((prev) => {
          const got = r || [];
          const seen = new Set(got.map((x) => x.jobId));
          return [
            ...got,
            ...(prev || []).filter((x) => !seen.has(x.jobId)),
          ].sort((a, b) => (a.at < b.at ? 1 : -1));
        });
        // At its most, the oldest of the file's own versions made from
        // another: there's more.
        setMoreLeft((m) => m || hasMore(r || []));
      })
      .catch((e) => {
        if (!on) return;
        setRows([]);
        setError(e?.message || 'The history couldn’t be read.');
      });
    return () => {
      on = false;
    };
    // A new version (a save, a restore) reloads it.
  }, [load, refresh]);
  const read = rows
    ? [...rows, ...older.filter((x) => !rows.some((r) => r.jobId === x.jobId))]
    : null;
  const all =
    read?.map((x) =>
      x.jobId in given ? { ...x, name: given[x.jobId] || undefined } : x,
    ) || null;
  const anyNamed = !!all?.some((x) => x.name);
  const saveName = async (v, name) => {
    setNaming(null);
    const clean = String(name).trim();
    if (clean === (v.name || '')) return;
    const ok = await onName?.(v, clean);
    if (ok === false)
      return toast('Only a file on a canvas can name its versions.', {
        quiet: true,
      });
    setGiven((g) => ({ ...g, [v.jobId]: clean }));
  };
  const showOlder = async () => {
    // The oldest of the file's own versions (a node's other runs have no
    // `from`): where older ones go on.
    const last = [...(all || [])].reverse().find((x) => 'from' in x);
    if (!more || !last || reading) return;
    setReading(true);
    try {
      const got = await more(last);
      setOlder((o) => [
        ...o,
        ...got.filter((r) => !all.some((x) => x.jobId === r.jobId)),
      ]);
      setMoreLeft(hasMore(got));
    } catch (e) {
      setError(e?.message || 'Older versions couldn’t be read.');
    } finally {
      setReading(false);
    }
  };
  const groups = [];
  const shown =
    onlyNamed && anyNamed ? all.filter((x) => x.name) : groupVersions(all);
  for (const v of shown) {
    const name = day(v.at);
    if (groups.at(-1)?.name !== name) groups.push({ name, list: [] });
    groups.at(-1).list.push(v);
  }
  // The file as it was first made, when the history goes back that far: so
  // the page before any edit is easy to find.
  const first =
    all && !moreLeft && all.length > 1
      ? all.reduce((a, b) => (b.at < a.at ? b : a))
      : null;
  /** One version's row; `sub` for a save inside a stretch. */
  const row = (v, { stretch = null, sub = false } = {}) => {
    const d = describeVersion(v);
    const isCurrent =
      v.assetId === current ||
      (stretch &&
        !open.has(v.jobId) &&
        stretch.some((x) => x.assetId === current));
    const on = viewing === v.assetId;
    const many = stretch?.length > 1;
    const original =
      !!first &&
      (v.jobId === first.jobId ||
        (stretch &&
          !open.has(v.jobId) &&
          stretch.some((x) => x.jobId === first.jobId)));
    if (naming === v.jobId)
      return (
        <form
          key={v.jobId}
          className="dz-ver-naming"
          onSubmit={(e) => {
            e.preventDefault();
            saveName(v, e.currentTarget.elements.name.value);
          }}
        >
          <input
            name="name"
            autoFocus
            maxLength={VERSION_NAME_MAX}
            defaultValue={v.name || ''}
            placeholder="Name this version"
            aria-label="Version name"
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => saveName(v, e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              setNaming(null);
            }}
          />
        </form>
      );
    return (
      <div
        key={v.jobId}
        className={'dz-ver-wrap' + (stretch ? ' in-stretch' : '')}
      >
        <button
          type="button"
          className={
            'dz-ver' +
            (on ? ' on' : '') +
            (isCurrent ? ' now' : '') +
            (sub ? ' sub' : '') +
            (v.name ? ' named' : '')
          }
          aria-pressed={on}
          disabled={!v.assetId || (running && !viewWhileRunning)}
          onClick={() => onView(v.assetId === current ? null : v)}
        >
          <span className="dz-ver-i">
            <Icon name={sub ? 'dot' : d.icon} />
          </span>
          <span className="dz-ver-b">
            <b>
              {sub ? `Saved ${versionTime(v.at)}` : d.title}
              {isCurrent && <em>Current</em>}
              {original && !isCurrent && <em className="is-first">Original</em>}
            </b>
            {(!sub || v.note) && d.detail && (
              <span className={'dz-ver-d' + (d.quote ? ' q' : '')}>
                {d.detail}
              </span>
            )}
            {!sub && (
              <small>
                {nameOf ? nameOf(v.by) : ''}
                {nameOf ? ' · ' : ''}
                {many
                  ? `${stretchTime(stretch, versionTime)} · ${stretch.length} ${v.fold === 'edit' ? 'saves' : 'updates'}`
                  : versionTime(v.at)}
                {v.credits > 0 ? ` · ${money(v.credits)}` : ''}
              </small>
            )}
          </span>
        </button>
        {onName && v.assetId && (
          <button
            type="button"
            className="fz-ib dz-ver-name"
            aria-label={v.name ? 'Rename this version' : 'Name this version'}
            data-tip={v.name ? 'Rename' : 'Name'}
            onClick={() => setNaming(v.jobId)}
          >
            <Icon name="pencil" />
          </button>
        )}
      </div>
    );
  };
  return (
    <div className="dz-hist">
      <header className="fz-head dz-hist-h">
        <span className="fz-kind">
          <Icon name="history" />
        </span>
        <div className="fz-who">
          <b>Version history</b>
          <small>
            {all
              ? `${all.length}${moreLeft ? '+' : ''} version${all.length === 1 ? '' : 's'}${shown.length < all.length ? ` · ${shown.length} moments` : ''}`
              : 'Loading…'}
          </small>
        </div>
        <button
          type="button"
          className="fz-ib"
          aria-label="Close version history"
          data-tip="Close (Esc)"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </header>
      {branches && <BranchList b={branches} />}
      {rows == null && (
        <div className="dz-hist-skel" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} />
          ))}
        </div>
      )}
      {error && <p className="fz-warn dz-hist-note">{error}</p>}
      {running && (
        <p className="dz-hist-note">
          {viewWhileRunning
            ? 'The agent is editing this page. Look at any version now; restore one once it’s done.'
            : 'The agent is editing this page. Versions open again when it’s done.'}
        </p>
      )}
      {rows && !rows.length && !error && (
        <p className="dz-hist-note">
          No earlier versions yet. Your changes save as you go, each a version
          here.
        </p>
      )}
      {anyNamed && (
        <div
          className="fz-seg dz-hist-only"
          role="group"
          aria-label="Which versions"
        >
          {[
            [false, 'All'],
            [true, 'Named'],
          ].map(([v, label]) => (
            <button
              key={label}
              type="button"
              className={onlyNamed === v ? 'on' : undefined}
              aria-pressed={onlyNamed === v}
              onClick={() => setOnlyNamed(v)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.name} className="dz-hist-day">
          <h3>{g.name}</h3>
          {g.list.map((v) =>
            v.saves?.length > 1 ? (
              <div
                key={v.jobId}
                className={'dz-stretch' + (open.has(v.jobId) ? ' open' : '')}
              >
                <div className="dz-stretch-h">
                  {row(v, { stretch: v.saves })}
                  <button
                    type="button"
                    className="fz-ib dz-stretch-t"
                    aria-expanded={open.has(v.jobId)}
                    aria-label={
                      open.has(v.jobId)
                        ? 'Hide each save'
                        : `Show each of ${v.saves.length} saves`
                    }
                    data-tip={
                      open.has(v.jobId) ? 'Hide each save' : 'Show each save'
                    }
                    onClick={() =>
                      setOpen((s) => {
                        const next = new Set(s);
                        if (next.has(v.jobId)) next.delete(v.jobId);
                        else next.add(v.jobId);
                        return next;
                      })
                    }
                  >
                    <Icon name={open.has(v.jobId) ? 'chev-u' : 'chev-d'} />
                  </button>
                </div>
                {open.has(v.jobId) &&
                  v.saves.slice(1).map((x) => row(x, { sub: true }))}
              </div>
            ) : (
              row(v)
            ),
          )}
        </section>
      ))}
      {moreLeft && more && (
        <button
          type="button"
          className="btn btn-sm dz-hist-more"
          disabled={reading}
          onClick={showOlder}
        >
          {reading ? <span className="spin" /> : <Icon name="history" />}
          Show older versions
        </button>
      )}
    </div>
  );
}

/** An earlier version shown where the file is, read-only: a page in its own
    sandboxed frame at the width being designed, an SVG as a picture. */
export function VersionPreview({ asset, kind, left, top, width, height, z }) {
  const [text, setText] = useState(null);
  // Its links stay on it (another site's open in a new tab).
  const frame = useRef(null);
  usePreviewLinks(frame);
  const { id, url } = asset;
  useEffect(() => {
    if (kind === 'svg') return;
    let on = true;
    setText(null);
    pageText({ id, url }).then(
      (t) => on && setText(t),
      () => on && setText(''),
    );
    return () => {
      on = false;
    };
  }, [id, url, kind]);
  const { html, ready } = usePageLinks(text, asset.workspace_id);
  return (
    <div
      className={'dz-frame dz-vframe' + (kind === 'svg' ? ' svg' : '')}
      style={{ left, top, width: width * z, height: height * z }}
    >
      {kind === 'svg' ? (
        <img
          src={url}
          alt={`Version of ${asset.name}`}
          style={{ width: width * z, height: height * z }}
        />
      ) : text === '' ? (
        <p className="lv-ed-note dz-spin">This version couldn’t be read.</p>
      ) : html && ready ? (
        <iframe
          title={`Version of ${asset.name}`}
          ref={frame}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={guardLinks(html)}
          style={{ width, height, transform: `scale(${z})` }}
        />
      ) : (
        <span className="spin dz-spin" aria-label="Opening the version" />
      )}
    </div>
  );
}

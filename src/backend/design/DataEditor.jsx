import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { pageText, downloadHref, downloadClick } from '../media.jsx';
import { assetLinks, SLOT_FILL } from '../pageAssets.js';
import {
  readData,
  writeData,
  dataKind,
  FIELD_TYPES,
  keyOf,
  mergeData,
  fieldValue as convert,
  slugOf,
  uniqueSlug,
  nameFieldOf,
  slugAfterRename,
  followsName,
  entryKeys,
  isRef,
  placeOf,
  csvImport,
  entryStatus,
  STATUS,
  PUBLISH_AT,
} from '../siteData.js';
import DesignPages, {
  pageActions,
  NameInput,
  EditorTitle,
  SavesAsYouGo,
} from './DesignPages.jsx';
import { FilMenu } from './FilMenu.jsx';
import { useAutosave, SaveState } from './autosave.jsx';
export { NameInput };
import { ImagePicker } from './ImagePicker.jsx';
import DesignHistory, {
  describeVersion,
  versionWhen,
} from './DesignHistory.jsx';
import { restoreWithSite } from './siteRestore.js';
import { dataNote } from './dataNote.js';
import { DataPreview } from '../dataView.jsx';
import RichText from './RichText.jsx';
import { richPlain } from './dataBind.js';
import {
  sourcesOf,
  withSource,
  syncCollection,
  syncSummary,
  sourceName,
} from '../dataSources.js';
import {
  LinkStrip,
  LinkDialog,
  useDataLinks,
  dataSource,
} from './DataLink.jsx';

/* A site's data, edited as a CMS (Framer's and Webflow's): its collections
   on the left, a list's entries as a table, and the entry chosen as a form
   of typed fields on the right; one entry (the site's own details) is just
   its form. Every change is undoable; Save makes a new version of the file
   and fills the data in again on every page it feeds. A list of a JSON file can be
   kept in step with a Google Sheet, a CSV or a JSON link (DataLink.jsx). */

const TYPE_ICON = {
  text: 'type',
  richtext: 'pilcrow',
  markdown: 'pilcrow',
  number: 'hash',
  boolean: 'check-c',
  date: 'clock',
  image: 'image',
  link: 'link',
  tags: 'layers',
  option: 'radio',
  reference: 'arrow-ne',
  references: 'stack-v',
  json: 'code',
};
const TYPE_LABEL = {
  text: 'Text',
  richtext: 'Rich text',
  markdown: 'Markdown',
  number: 'Number',
  boolean: 'Yes or no',
  date: 'Date',
  image: 'Image',
  link: 'Link',
  tags: 'Tags',
  option: 'Option',
  reference: 'Reference',
  references: 'Multi-reference',
  json: 'Data (JSON)',
};
// Types that only a JSON file keeps (in its "$fields").
const JSON_ONLY = new Set(['option', 'reference', 'references']);
const empty = (type) =>
  ({ number: 0, boolean: false, tags: [], references: [], json: {} })[type] ??
  '';
// An entry's name in lists: its name or title, else its first text.
const entryName = (c, it, i) => {
  const f =
    c.fields.find((x) => /^(name|title|label|heading)$/i.test(x.key)) ||
    c.fields.find((x) => x.type === 'text');
  const v = f && it?.[f.key];
  return typeof v === 'string' && v.trim() ? v.trim() : `Entry ${i + 1}`;
};
const ASSET_RE = /^facet:asset\/([0-9a-f-]{36})$/;

export default function DataEditor({
  asset,
  pageKey = null,
  pulse = 0,
  takeNews = () => [],
  newest = null,
  title,
  studio,
  onSave,
  onSaved,
  onDirty,
  ask: askSeq = 0,
  closeNote,
  active = true,
  tabs,
  onClose,
  library = [],
  data: dataApi,
  back,
  history,
  site = null,
}) {
  const { toast, openMenu } = useUI();
  const kind = dataKind(asset.mime_type) || 'json';
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  // The data as edited, with what undo and redo step through.
  const [model, setModel] = useState(null);
  // The model now, for history kept outside React's updaters (which run
  // twice in development).
  const modelRef = useRef(null);
  const put = (next) => {
    modelRef.current = next;
    setModel(next);
  };
  const hist = useRef({ done: [], undone: [], saved: null });
  // Versions saved here, so a newer one from elsewhere is known for one.
  const mine = useRef(new Set([asset.id]));
  const activeRef = useRef(active);
  activeRef.current = active;
  const [, bump] = useState(0);
  const base = useRef(asset);
  const [coll, setColl] = useState(null);
  const [row, setRow] = useState(0);
  const [saving, setSaving] = useState(false);
  const [askClose, setAskClose] = useState(false);
  const [picker, setPicker] = useState(null);
  const [q, setQ] = useState('');
  // A field or a new collection being named in place.
  const [naming, setNaming] = useState(null);
  // A CSV read to bring into the collection: what it would do, asked first.
  const [importing, setImporting] = useState(null);
  const csvInput = useRef(null);
  // A list's link being set (LinkDialog): { key, remap }; a Sync now on
  // its way (the list's key), one that didn't work ({ [key]: { error, at }
  // }), and one asked about first (most of a long list would go).
  const [linking, setLinking] = useState(null);
  const [syncing, setSyncing] = useState(null);
  const [failed, setFailed] = useState({});
  const [syncAsk, setSyncAsk] = useState(null);

  /** The file `a` read as the data being edited, its history fresh. */
  const load = (a, first) =>
    pageText(a).then((text) => {
      const d = readData(text, kind, a.name);
      put(d);
      hist.current = { done: [], undone: [], saved: d };
      base.current = a;
      mine.current.add(a.id);
      // Its first list (the entries a site has most of), else what it has.
      if (first)
        setColl(
          (d.collections.find((x) => x.list) || d.collections[0])?.key || null,
        );
      bump((n) => n + 1);
      return d;
    });
  useEffect(() => {
    let on = true;
    load(asset, true)
      .then(() => {
        if (!on) return;
        setStatus('ready');
      })
      .catch((e) => {
        if (!on) return;
        setError(e?.plain ? e.message : 'This data couldn’t be read.');
        setStatus('failed');
      });
    return () => {
      on = false;
    };
    // The file it opened on; a version saved here doesn't reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dirty = !!model && model !== hist.current.saved;
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  // A version saved elsewhere (a page's content typed in, an agent): taken
  // straight away, with what's changed here kept on top of it.
  useEffect(() => {
    if (
      !newest ||
      status !== 'ready' ||
      mine.current.has(newest.id) ||
      newest.id === base.current.id
    )
      return;
    if (!dirty) {
      load(newest).catch(() => {});
      return;
    }
    let on = true;
    pageText(newest)
      .then((text) => {
        if (!on || base.current.id === newest.id) return;
        const theirs = readData(text, kind, newest.name);
        const { data, conflicts } = mergeData(
          hist.current.saved,
          modelRef.current,
          theirs,
        );
        base.current = newest;
        mine.current.add(newest.id);
        // Undo goes back no further than this: before it is the old file.
        hist.current = { done: [], undone: [], saved: theirs };
        lastMerge.current = null;
        put(data);
        // Said when it's in view, or when something of yours won.
        if (activeRef.current || conflicts)
          toast(
            conflicts
              ? `${title || asset.name} was saved elsewhere too. Its changes are here with yours; ${conflicts === 1 ? 'one value you both changed keeps yours' : `${conflicts} values you both changed keep yours`}.`
              : `${title || asset.name} was saved elsewhere too. Its changes are here with yours.`,
            { quiet: !conflicts },
          );
      })
      .catch(() => {});
    return () => {
      on = false;
    };
    // A newer version, by its id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest?.id, status]);
  useEffect(() => {
    if (askSeq) requestClose();
    // Only a new request asks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askSeq]);

  /** A change, as one undo step; `merge` folds typing in one field into
      one step. */
  const lastMerge = useRef(null);
  const change = useCallback((fn, merge) => {
    const cur = modelRef.current;
    if (!cur) return;
    const next = fn(cur);
    if (next === cur) return;
    const h = hist.current;
    if (!(merge && lastMerge.current === merge && h.done.length))
      h.done.push(cur);
    h.undone = [];
    lastMerge.current = merge || null;
    put(next);
  }, []);
  const undo = () => {
    const h = hist.current;
    if (!h.done.length) return;
    lastMerge.current = null;
    h.undone.push(modelRef.current);
    put(h.done.pop());
  };
  const redo = () => {
    const h = hist.current;
    if (!h.undone.length) return;
    lastMerge.current = null;
    h.done.push(modelRef.current);
    put(h.undone.pop());
  };

  const c =
    model?.collections.find((x) => x.key === coll) ||
    model?.collections[0] ||
    null;
  const items = c?.items || [];
  const at = Math.min(row, Math.max(0, items.length - 1));
  const item = items[at];
  const setCollection = (key, fn, merge) =>
    change(
      (m) => ({
        ...m,
        collections: m.collections.map((x) => (x.key === key ? fn(x) : x)),
      }),
      merge,
    );
  const setField = (i, key, value, merge) =>
    setCollection(
      c.key,
      (x) => {
        const list = x.items.slice();
        const next = { ...list[i], [key]: value };
        // Its slug follows its name until it's typed by hand.
        if (key === nameFieldOf(x.fields)) {
          const slug = slugAfterRename(list, i, list[i]?.[key], value);
          if (slug != null) next.slug = slug;
        }
        list[i] = next;
        return { ...x, items: list };
      },
      merge && `${c.key}.${i}.${key}`,
    );
  /** Entry `i`'s own marks set ($status, $publishAt; null takes one
      away): whether and when it's published. */
  const setMarks = (i, marks) =>
    setCollection(c.key, (x) => {
      const list = x.items.slice();
      const next = { ...list[i] };
      for (const [k, v] of Object.entries(marks))
        v == null ? delete next[k] : (next[k] = v);
      list[i] = next;
      return { ...x, items: list };
    });
  // Drafts and entries published later are a JSON file's (its entries'
  // own marks).
  const marks = kind === 'json' && !!c?.list;
  const marked = marks && items.some((it) => entryStatus(it).status !== 'live');
  // Lists kept in step with a link (JSON data's), and how their syncs go.
  const where = dataApi?.where || null;
  const sources = useMemo(
    () => (model && kind === 'json' ? sourcesOf(model) : {}),
    [model, kind],
  );
  const synced = useDataLinks(
    where,
    pageKey,
    !!where && Object.keys(sources).length > 0,
  );
  /** A new entry after the last (or a copy of entry `from`, at `i`, after
      it). */
  const addEntry = (from, i0 = at) => {
    const fresh = Object.fromEntries(
      c.fields.map((f) => [
        f.key,
        from ? structuredClone(from[f.key]) : empty(f.type),
      ]),
    );
    const nameKey = nameFieldOf(c.fields);
    if (nameKey && !from) fresh[nameKey] = 'New entry';
    if (nameKey && from) fresh[nameKey] = `${from[nameKey] || 'Entry'} copy`;
    // Its slug made from its name, so it follows it (unique in the list).
    if ('slug' in fresh)
      fresh.slug = uniqueSlug(
        slugOf(
          nameKey
            ? fresh[nameKey]
            : from
              ? `${from.slug || entryName(c, from, 0)} copy`
              : 'New entry',
        ) || 'entry',
        new Set(items.map((it) => it.slug)),
      );
    const i = from ? i0 + 1 : items.length;
    setCollection(c.key, (x) => ({
      ...x,
      items: [...x.items.slice(0, i), fresh, ...x.items.slice(i)],
    }));
    setRow(i);
  };
  const removeEntry = (i) => {
    setCollection(c.key, (x) => ({
      ...x,
      items: x.items.filter((_, j) => j !== i),
    }));
    setRow(Math.max(0, i - 1));
  };
  /** Entry `i` moved to place `j` (a drag, a menu). */
  const moveEntryTo = (i, j) => {
    if (j < 0 || j >= items.length || i === j) return;
    setCollection(c.key, (x) => {
      const list = x.items.slice();
      const [it] = list.splice(i, 1);
      list.splice(j, 0, it);
      return { ...x, items: list };
    });
    setRow(j);
  };
  const moveEntry = (i, by) => moveEntryTo(i, i + by);
  // The collection's detail page, where each entry has a page of its own.
  const detailPage =
    (c && studio?.list?.find((p) => p.detail === c.key && p.asset)) || null;
  /** Entry `i`'s own page: the detail page, opened on it (this saved
      first, so it has what's typed here). */
  const openPage = async (i) => {
    if (!detailPage) return;
    if (dirty && !(await autosave.flush({ force: true }))) return;
    const key = entryKeys(items)[i];
    studio.open(detailPage.key);
    studio.pulse?.(detailPage.key, { entry: key });
  };
  // An entry's actions, from its menu or a right-click on its row.
  const entryMenu = (i) => [
    ...(detailPage
      ? [
          {
            label: 'Open its page',
            v: 'page',
            icon: 'arrow-r',
            sub: `${c.key}/${entryKeys(items)[i]}.html`,
          },
          { sep: true },
        ]
      : []),
    { label: 'Duplicate', v: 'dup', icon: 'dup' },
    { label: 'Move up', v: 'up', icon: 'arrow-u', disabled: i === 0 },
    {
      label: 'Move down',
      v: 'down',
      icon: 'arrow-d',
      disabled: i >= items.length - 1,
    },
    { label: 'Move to the top', v: 'top', icon: 'chev-u', disabled: i === 0 },
    {
      label: 'Move to the bottom',
      v: 'bottom',
      icon: 'chev-d',
      disabled: i >= items.length - 1,
    },
    { sep: true },
    { label: 'Delete entry', v: 'delete', icon: 'trash' },
  ];
  const entryAct = (i) => (v) =>
    v === 'page'
      ? openPage(i)
      : v === 'dup'
        ? addEntry(items[i], i)
        : v === 'up'
          ? moveEntry(i, -1)
          : v === 'down'
            ? moveEntry(i, 1)
            : v === 'top'
              ? moveEntryTo(i, 0)
              : v === 'bottom'
                ? moveEntryTo(i, items.length - 1)
                : v === 'delete'
                  ? removeEntry(i)
                  : null;
  // A row dragged by its handle: { from, to } (to: the gap it goes in).
  const [rowDrag, setRowDrag] = useState(null);
  const tbody = useRef(null);
  const grip = (i) => ({
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setRow(i);
      setRowDrag({ from: i, to: i, moved: false });
    },
    onPointerMove: (e) => {
      if (!rowDrag || !tbody.current) return;
      const rows = [...tbody.current.children];
      let to = rows.length;
      for (let k = 0; k < rows.length; k++) {
        const r = rows[k].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) {
          to = k;
          break;
        }
      }
      if (to !== rowDrag.to) setRowDrag({ ...rowDrag, to, moved: true });
    },
    onPointerUp: () => {
      const d = rowDrag;
      setRowDrag(null);
      if (d?.moved) moveEntryTo(d.from, d.to > d.from ? d.to - 1 : d.to);
    },
    onPointerCancel: () => setRowDrag(null),
  });
  // A reference names the collection it points at ("ref:authors"); a
  // new one is called after it.
  const addField = (v) => {
    const [type, to] = v.split(':');
    const target = to && model.collections.find((x) => x.key === to);
    const base = keyOf(
      type === 'reference' && target
        ? to.replace(/s$/, '')
        : target
          ? to
          : TYPE_LABEL[type] || 'field',
    );
    let k = base,
      n = 2;
    while (c.fields.some((f) => f.key === k)) k = `${base}_${n++}`;
    setCollection(c.key, (x) => ({
      ...x,
      fields: [
        ...x.fields,
        {
          key: k,
          name: target ? target.name : TYPE_LABEL[type],
          type,
          ...(isRef(type) ? { to } : {}),
          ...(type === 'option' ? { options: [] } : {}),
        },
      ],
      items: x.items.map((it) => ({ ...it, [k]: empty(type) })),
    }));
  };
  // The menu of types: a reference's type opens the collections it can
  // point at; the types only JSON keeps are off in other files.
  const typeItems = (cur, prefix = '') =>
    FIELD_TYPES.map((t) => {
      const off = JSON_ONLY.has(t) && kind !== 'json';
      const item = {
        label: TYPE_LABEL[t],
        v: prefix + t,
        icon: TYPE_ICON[t],
        on: cur?.type === t,
        disabled: off,
        sub: off ? 'In JSON data' : undefined,
      };
      if (!isRef(t) || off) return item;
      const lists = model.collections.filter((x) => x.list);
      return {
        ...item,
        v: undefined,
        items: lists.length
          ? [
              { h: t === 'reference' ? 'One entry of' : 'Entries of' },
              ...lists.map((x) => ({
                label: x.name,
                v: `${prefix}${t}:${x.key}`,
                icon: 'stack-v',
                on: cur?.type === t && cur?.to === x.key,
              })),
            ]
          : [{ label: 'Add another collection first', v: '', disabled: true }],
      };
    });
  /** The entries field `f` (a reference) can name: [{ key, name }]. */
  const targetOf = (f) => {
    const t = f?.to && model?.collections.find((x) => x.key === f.to && x.list);
    if (!t) return [];
    const keys = entryKeys(t.items);
    return t.items.map((it, i) => ({
      key: keys[i],
      name: entryName(t, it, i),
    }));
  };
  /** Option field `f`'s choices set to `options` (values no longer among
      them stay as they are, until changed). */
  const setChoices = (f, options) =>
    setCollection(c.key, (x) => ({
      ...x,
      fields: x.fields.map((y) =>
        y.key === f.key
          ? {
              ...y,
              options: [
                ...new Set(
                  options.map((o) => String(o).trim()).filter(Boolean),
                ),
              ],
            }
          : y,
      ),
    }));
  const renameField = (f, name) => {
    setNaming(null);
    const k = name && keyOf(name);
    if (!k || k === f.key) return;
    if (c.fields.some((x) => x.key === k))
      return toast(`${c.name} already has a field called ${k}.`, { bad: true });
    setCollection(c.key, (x) => ({
      ...x,
      fields: x.fields.map((y) =>
        y.key === f.key ? { ...y, key: k, name: k } : y,
      ),
      items: x.items.map((it) => {
        const { [f.key]: v, ...rest } = it;
        return { ...rest, [k]: v };
      }),
    }));
    toast(
      `Renamed to ${k}. Pages that show ${f.key} need it renamed there too.`,
      { quiet: true },
    );
  };
  // A field's new type, its values made that type (a list of tags from
  // "a, b", a number from "12"): an option's choices are the values it
  // had, a reference names the entries its values name (by slug or name).
  const retype = (f, v) => {
    const [type, to] = v.split(':');
    const target = to && model.collections.find((x) => x.key === to);
    const keys = target ? entryKeys(target.items) : [];
    const named = (s) => {
      const t = String(s ?? '').trim();
      if (!t || !target) return null;
      const i = placeOf(target.items, t);
      if (i >= 0) return keys[i];
      const j = target.items.findIndex(
        (it, n) => entryName(target, it, n).toLowerCase() === t.toLowerCase(),
      );
      return j >= 0 ? keys[j] : null;
    };
    const value = (old) => {
      const was = convert(old, type);
      if (type === 'reference') return named(was) || '';
      if (type === 'references') return was.map(named).filter(Boolean);
      return was;
    };
    setCollection(c.key, (x) => {
      const items = x.items.map((it) => ({ ...it, [f.key]: value(it[f.key]) }));
      const options =
        type === 'option'
          ? [
              ...new Set(
                items
                  .map((it) => String(it[f.key] ?? '').trim())
                  .filter(Boolean),
              ),
            ].slice(0, 60)
          : null;
      return {
        ...x,
        fields: x.fields.map((y) => {
          if (y.key !== f.key) return y;
          const { to: _t, options: _o, ...rest } = y;
          return {
            ...rest,
            type,
            ...(isRef(type) ? { to } : {}),
            ...(options ? { options } : {}),
          };
        }),
        items,
      };
    });
  };
  const removeField = (f) =>
    setCollection(c.key, (x) => ({
      ...x,
      fields: x.fields.filter((y) => y.key !== f.key),
      items: x.items.map((it) => {
        const { [f.key]: _, ...rest } = it;
        return rest;
      }),
    }));
  /** CSV file `file` read into the collection: what it would do is shown
      first (importing), then it's done as one undo step. */
  const readCsv = async (file) => {
    if (!file || !c) return;
    try {
      const text = await file.text();
      const added = csvImport(c, text, { collections: model.collections });
      setImporting({ name: file.name, text, key: c.key, added });
    } catch (e) {
      toast(e?.plain ? e.message : 'That file couldn’t be read as CSV.', {
        bad: true,
      });
    }
  };
  const takeCsv = (replace) => {
    const im = importing;
    setImporting(null);
    const x = im && model.collections.find((y) => y.key === im.key);
    if (!x) return;
    const got = replace
      ? csvImport(x, im.text, { replace: true, collections: model.collections })
      : csvImport(x, im.text, { collections: model.collections });
    setCollection(x.key, () => got.collection);
    setRow(0);
    setQ('');
    toast(
      replace
        ? `${x.name} has the ${got.rows === 1 ? 'row' : `${got.rows} rows`} from ${im.name} now.`
        : `Added ${got.added === 1 ? 'an entry' : `${got.added} entries`}${got.updated ? ` and updated ${got.updated}` : ''} from ${im.name}.`,
      { quiet: true },
    );
  };
  const addCollection = (name) => {
    setNaming(null);
    const k = name && keyOf(name);
    if (!k) return;
    if (model.collections.some((x) => x.key === k))
      return toast(`There’s a ${k} collection already.`, { bad: true });
    if (kind === 'csv')
      return toast(
        'A CSV file holds one collection. Make a JSON data file for more.',
        { bad: true },
      );
    change((m) => ({
      ...m,
      collections: [
        ...m.collections,
        {
          key: k,
          name,
          list: true,
          fields: [
            { key: 'slug', name: 'Slug', type: 'text' },
            { key: 'name', name: 'Name', type: 'text' },
          ],
          items: [],
        },
      ],
    }));
    setColl(k);
    setRow(0);
  };

  // Library images an entry shows, as links.
  const [links, setLinks] = useState(new Map());
  const ids = useMemo(() => {
    const out = new Set();
    for (const x of model?.collections || [])
      for (const f of x.fields)
        if (f.type === 'image')
          for (const it of x.items)
            ASSET_RE.test(String(it[f.key] || '')) &&
              out.add(ASSET_RE.exec(it[f.key])[1]);
    return [...out];
  }, [model]);
  useEffect(() => {
    if (!ids.length || !asset.workspace_id) return;
    let on = true;
    assetLinks(asset.workspace_id, ids).then((m) => on && setLinks(m));
    return () => {
      on = false;
    };
  }, [ids.join(), asset.workspace_id]);
  // A picture from the computer, into the library (as the canvas takes a
  // dropped file): its address, or null.
  const upload = dataApi?.upload
    ? async (file) => {
        const a = await dataApi.upload(file);
        return a?.id ? `facet:asset/${a.id}` : null;
      }
    : null;
  const imageUrl = (v) => {
    const s = String(v || '');
    // (An empty spot, or one a picture being made goes in.)
    if (/^facet:slot(#[a-z0-9]+)?$/.test(s)) return SLOT_FILL;
    const id = ASSET_RE.exec(s)?.[1];
    return id ? links.get(id) || null : /^https:\/\//.test(s) ? s : null;
  };

  /** Saves the data as a new version and brings its pages up to date (on
      its own as changes settle, or now with ⌘S). */
  async function save(opts) {
    const auto = opts?.auto === true;
    // As it is now (not as this render had it).
    const now = modelRef.current;
    if (!now || now === hist.current.saved) return true;
    // Another save on its way (a restore): not yet.
    if (savingRef.current) return null;
    savingRef.current = true;
    setSaving(true);
    try {
      let text = writeData(now);
      let saving = now;
      // What changed since the last save, as its version's note.
      const note = dataNote(hist.current.saved, now);
      let out = await onSave({
        asset: base.current,
        text,
        auto,
        note,
        guard: true,
      });
      if (!out) return false;
      // Saved elsewhere meanwhile (another tab's table, an agent's set_data):
      // that comes in first, its entries merged with these (where both changed
      // one value, this one's), and this goes on top of it, so neither drops
      // out.
      for (
        let tries = 0;
        (out.moved || out.behind) && typeof out.text === 'string';
        tries++
      ) {
        if (tries >= 4) return false;
        const newer = out.moved || out.behind;
        const theirs = readData(out.text, kind, newer.name || asset.name);
        const { data, conflicts } = mergeData(
          hist.current.saved,
          modelRef.current,
          theirs,
        );
        base.current = newer;
        mine.current.add(newer.id);
        hist.current = { done: [], undone: [], saved: theirs };
        lastMerge.current = null;
        put(data);
        toast(
          conflicts
            ? `${title || asset.name} was saved elsewhere too. Its changes are in with yours; ${conflicts === 1 ? 'one value you both changed keeps yours' : `${conflicts} values you both changed keep yours`}.`
            : `${title || asset.name} was saved elsewhere too. Its changes are in with yours.`,
          { quiet: !conflicts },
        );
        saving = data;
        text = writeData(data);
        out = await onSave({ asset: newer, text, auto, note, guard: true });
        if (!out) return false;
      }
      if (out.asset) {
        base.current = out.asset;
        mine.current.add(out.asset.id);
      }
      hist.current.saved = saving;
      bump((n) => n + 1);
      onSaved?.(out, text);
      // The pages it feeds show it now; the one shown (saved here on the way
      // out to it) takes it in place, keeping its selection and undo.
      if (dataApi?.updatePages && out.asset) {
        const shown = !active && studio?.current ? studio.current : null;
        const r = await dataApi.updatePages(
          out.asset,
          text,
          new Set([...(studio?.dirty || []), ...(shown ? [shown] : [])]),
        );
        studio?.refresh?.(r.keys);
        if (shown) {
          studio?.pulse?.(shown, {
            data: { id: out.asset.id, at: out.asset.created_at },
          });
          const name = studio.list?.find((p) => p.key === shown)?.name;
          r.skipped = r.skipped.filter((x) => x !== name);
        }
        if ((r.updated && !auto) || r.skipped.length)
          toast(
            `${r.updated ? `Updated ${r.updated === 1 ? '1 page' : `${r.updated} pages`}.` : ''}${r.skipped.length ? ` ${r.skipped.join(', ')} ${r.skipped.length === 1 ? 'has' : 'have'} unsaved changes: open ${r.skipped.length === 1 ? 'it' : 'them'} to bring the change in.` : ''}`.trim(),
            { quiet: !r.skipped.length },
          );
      }
      return true;
    } catch (e) {
      toast(e?.message || 'The data couldn’t be saved. Try again.', {
        bad: true,
      });
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  const savingRef = useRef(false);
  // It saves itself as changes settle, less often than a page, since each
  // save brings its pages up to date.
  const autosave = useAutosave({
    dirty: dirty && status === 'ready',
    change: model,
    save,
    active,
    gap: 45000,
  });
  /** Closing saves what isn't saved yet; it asks only when that fails. */
  // News from a pulse is for pages and apps; data reads its own newest
  // version as it comes (`newest`), so it only lets it go.
  useEffect(() => {
    if (pulse) takeNews();
    // On each pulse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulse]);
  const requestClose = async () => {
    if (dirty && !(await autosave.flush({ force: true })))
      return setAskClose(true);
    onClose();
  };

  /* ---------- lists kept in step with a link (DataLink.jsx) ---------- */
  /** List `key` synced with its link how often: 'hour', 'day' or null. */
  async function setEvery(key, every, { quiet = false } = {}) {
    try {
      const r = await dataSource(where, pageKey, 'schedule', {
        collection: key,
        every,
      });
      if (r.pending) {
        synced.waits();
        if (every)
          toast(
            'Syncing by itself turns on with Fil’s next update. Sync now works already.',
            { quiet: true },
          );
        return;
      }
      synced.put(key, r.sync);
      if (!quiet)
        toast(
          every
            ? `${model.collections.find((x) => x.key === key)?.name || key} syncs ${every === 'hour' ? 'every hour' : 'every day'} now.`
            : 'It syncs when you press Sync now.',
          { quiet: true },
        );
    } catch (e) {
      toast(e?.message || 'That couldn’t be changed. Try again.', {
        bad: true,
      });
    }
  }
  /** The link LinkDialog set for list `linking.key`: its rows brought in as
      one undo step (the link kept with them), saved, then how often it
      syncs by itself. */
  async function linkDone({ table, src, types, every }) {
    const key = linking?.key;
    const x = key && modelRef.current?.collections.find((y) => y.key === key);
    if (!x) return setLinking(null);
    let out;
    try {
      out = syncCollection(modelRef.current, key, table, src, { types });
    } catch (e) {
      return toast(e?.message || 'Those rows can’t be used.', { bad: true });
    }
    const was = sources[key] || null;
    const next = withSource(out.data, key, {
      ...src,
      map: { ...src.map, ...out.map },
      syncedAt: new Date().toISOString(),
    });
    change(() => next);
    setLinking(null);
    setRow(0);
    setQ('');
    setFailed((f) => ({ ...f, [key]: null }));
    // Saved now, so the server syncs what's here (as a version of its own:
    // this render doesn't know it's changed yet, so not through autosave
    // unless another save is on its way).
    let ok = await save();
    if (ok === null) ok = await autosave.flush({ force: true, manual: true });
    if (!ok) return;
    // (Said after the save's own word on its pages.)
    const said = syncSummary(out);
    toast(
      was
        ? `${x.name} takes its columns as you set them${said ? `: ${said}` : ''}.`
        : `${x.name} is kept in step with ${sourceName(src)}${said ? `: ${said}` : ''}.`,
      { quiet: true },
    );
    if ((synced.syncs[key]?.every || null) !== every)
      await setEvery(key, every, { quiet: true });
  }
  /** Sync now for list `key` (`sure`: even when most of it would go): saved
      first, then synced on the server, whose new version comes back as
      any other saved elsewhere does. */
  async function syncNow(key, sure = false) {
    if (!where || syncing) return;
    if (dirty && !(await autosave.flush({ force: true }))) return;
    const name =
      modelRef.current?.collections.find((y) => y.key === key)?.name || key;
    setSyncing(key);
    try {
      const r = await dataSource(where, pageKey, 'sync', {
        collection: key,
        ...(sure ? { sure: true } : {}),
      });
      if (r.ask) return setSyncAsk({ key, name, ...r.ask });
      if (r.pending) synced.waits();
      if (r.sync) synced.put(key, r.sync);
      setFailed((f) => ({ ...f, [key]: null }));
      const said = syncSummary({
        added: Array(r.added || 0),
        updated: Array(r.updated || 0),
        removed: Array(r.removed || 0),
        moved: r.moved,
      });
      toast(
        r.changed
          ? `Synced ${name}${said ? `: ${said}` : ''}.`
          : `${name} is in step with ${sourceName(sources[key])} already.`,
        { quiet: true },
      );
    } catch (e) {
      if (e?.body?.gone) return toast(e.message, { bad: true });
      setFailed((f) => ({
        ...f,
        [key]: {
          error: e?.message || 'The sync didn’t work.',
          at: new Date().toISOString(),
        },
      }));
    } finally {
      setSyncing(null);
    }
  }
  /** List `key` no longer kept in step: its entries stay as they are. */
  function unlink(key) {
    const name =
      modelRef.current?.collections.find((y) => y.key === key)?.name || key;
    change((m) => withSource(m, key, null));
    setFailed((f) => ({ ...f, [key]: null }));
    if (where)
      dataSource(where, pageKey, 'schedule', {
        collection: key,
        every: null,
        forget: true,
      }).catch(() => {});
    toast(
      `${name} isn’t kept in step any more. Its entries stay as they are.`,
      { quiet: true },
    );
  }

  /* ---------- version history ---------- */
  const histRef = useRef(history);
  histRef.current = history;
  const [histOpen, setHistOpen] = useState(false);
  const [histTick, setHistTick] = useState(0);
  const [viewing, setViewing] = useState(null);
  const loadHistory = useCallback(
    () => histRef.current?.load(base.current) ?? Promise.resolve([]),
    [],
  );
  // It's looked at only while the history is open, over the table.
  useEffect(() => {
    if (!histOpen) setViewing(null);
  }, [histOpen, coll]);
  async function viewVersion(v) {
    if (!v) return setViewing(null);
    try {
      const a = await histRef.current.assetOf(v.assetId);
      if (!a?.url) throw new Error('That version isn’t available any more.');
      setViewing({ row: v, asset: a });
    } catch (e) {
      toast(e?.message || 'That version couldn’t be opened.', { bad: true });
    }
  }
  /** The version looked at restored: saved as a new version (made from the
      current one), its pages shown it, one undo step. */
  async function restoreVersion() {
    const v = viewing;
    if (!v || v.row.assetId === base.current.id) return;
    // Its changes first, as a version of their own (after any save on its way).
    if (
      !(await autosave.flush({ force: true, manual: true })) ||
      savingRef.current
    )
      return;
    savingRef.current = true;
    setSaving(true);
    try {
      // Data of a site goes back with the whole site: its design system and
      // every page as they were then (it opens again on its restored version).
      const site = await restoreWithSite({
        studio,
        key: pageKey,
        row: v.row,
        title,
        toast,
        history: histRef.current,
        current: base.current,
      });
      if (site?.failed) return;
      if (site) {
        if (!site.keys.includes(pageKey)) setViewing(null);
        setHistTick((t) => t + 1);
        return;
      }
      const text = await pageText({ id: v.asset.id, url: v.asset.url });
      const d = readData(text, kind, v.asset.name);
      const out = await onSave({
        asset: base.current,
        restore: v.row.assetId,
        note: `Restored from ${versionWhen(v.row.at)}`,
      });
      if (!out?.asset) return;
      base.current = out.asset;
      mine.current.add(out.asset.id);
      hist.current.done.push(modelRef.current);
      hist.current.undone = [];
      hist.current.saved = d;
      put(d);
      setViewing(null);
      setHistTick((t) => t + 1);
      onSaved?.(out, text);
      if (dataApi?.updatePages) {
        const r = await dataApi.updatePages(
          out.asset,
          text,
          new Set(studio?.dirty || []),
        );
        studio?.refresh?.(r.keys);
        if (r.skipped.length)
          toast(
            `${r.skipped.join(', ')} ${r.skipped.length === 1 ? 'has' : 'have'} unsaved changes: open ${r.skipped.length === 1 ? 'it' : 'them'} to bring the restored data in.`,
          );
      }
    } catch (e) {
      toast(e?.message || 'That version couldn’t be restored. Try again.', {
        bad: true,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // Keys: save, undo and redo, moving between entries, Esc to close.
  useEffect(() => {
    if (!active || askClose || picker || importing || linking || syncAsk)
      return;
    const key = (e) => {
      const typing = e.target.closest?.(
        'input,textarea,select,[contenteditable]',
      );
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        // Now, as a version of its own.
        autosave.flush({ force: true, manual: true });
      } else if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (
        !typing &&
        (e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
        c?.list
      ) {
        e.preventDefault();
        setRow((r) =>
          Math.max(
            0,
            Math.min(items.length - 1, r + (e.key === 'ArrowDown' ? 1 : -1)),
          ),
        );
      } else if (
        e.key === 'Escape' &&
        !typing &&
        !document.querySelector('.menu.on')
      ) {
        e.preventDefault();
        // A version looked at closes; never the file (the ✕ does).
        if (viewing) setViewing(null);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  const shown =
    c?.list && q.trim()
      ? items
          .map((it, i) => [it, i])
          .filter(([it]) =>
            JSON.stringify(it).toLowerCase().includes(q.trim().toLowerCase()),
          )
      : items.map((it, i) => [it, i]);
  // A field's name is typed where it was asked for (`at`: the table's
  // header or the entry's form), never both: two fields would take each
  // other's focus, and the name with it.
  const fieldMenu = (e, f, at = 'form') =>
    openMenu(
      e.currentTarget,
      [
        { h: f.key },
        { label: 'Rename…', v: 'rename', icon: 'pencil' },
        ...(f.type === 'option'
          ? [{ label: 'Edit choices…', v: 'choices', icon: 'list' }]
          : []),
        { h: 'Type' },
        ...typeItems(f, 't:'),
        { sep: true },
        { label: 'Delete field', v: 'delete', icon: 'trash' },
      ],
      (v) =>
        v === 'rename'
          ? setNaming({ field: f.key, at })
          : v === 'choices'
            ? setNaming({ choices: f.key })
            : v === 'delete'
              ? removeField(f)
              : v?.startsWith('t:') && retype(f, v.slice(2)),
    );

  return (
    <div
      className="scrim on lv-editor dz dz-data"
      role="dialog"
      aria-modal="true"
      aria-label="Data"
      hidden={!active}
    >
      <div className="lv-ed-bar dz-bar">
        <FilMenu
          onClose={requestClose}
          site
          menus={() => [
            {
              label: 'File',
              items: [
                {
                  label: 'Save a version',
                  v: 'save',
                  kbd: '⌘S',
                  disabled: status !== 'ready',
                },
                ...(history
                  ? [
                      {
                        label: 'Version history',
                        v: 'history',
                        on: histOpen,
                        disabled: status !== 'ready',
                      },
                    ]
                  : []),
                ...(asset.url
                  ? [{ sep: true }, { label: 'Download the file', v: 'dl' }]
                  : []),
              ],
              run: (k) => {
                if (k === 'save') autosave.flush({ force: true, manual: true });
                if (k === 'history') {
                  setHistOpen((o) => !o);
                  setViewing(null);
                }
                if (k === 'dl') downloadClick(asset)({ preventDefault() {} });
              },
            },
            {
              label: 'Edit',
              items: [
                {
                  label: 'Undo',
                  v: 'undo',
                  kbd: '⌘Z',
                  disabled: !hist.current.done.length,
                },
                {
                  label: 'Redo',
                  v: 'redo',
                  kbd: '⇧⌘Z',
                  disabled: !hist.current.undone.length,
                },
              ],
              run: (k) => (k === 'undo' ? undo() : redo()),
            },
          ]}
        />
        {back && (
          <button
            type="button"
            className="icon-btn dz-back"
            aria-label={`Back to ${back.label}`}
            data-tip={`Back to ${back.label}`}
            onClick={back.open}
          >
            <Icon name="arrow-l" />
          </button>
        )}
        <EditorTitle
          name={title || asset.name}
          onRename={
            studio?.rename && studio.current
              ? (v) => studio.rename(studio.current, v)
              : null
          }
          sub={
            status === 'loading' ? (
              'Opening…'
            ) : (
              <>
                Site data · {kind.toUpperCase()}
                <SavesAsYouGo />
              </>
            )
          }
        />
        <button
          type="button"
          className="icon-btn"
          aria-label="Undo"
          data-tip="Undo"
          data-key="⌘Z"
          disabled={!hist.current.done.length}
          onClick={undo}
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Redo"
          data-tip="Redo"
          data-key="⇧⌘Z"
          disabled={!hist.current.undone.length}
          onClick={redo}
        >
          <Icon name="redo" />
        </button>
        <span className="sp" />
        {history && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Version history"
            aria-pressed={histOpen}
            data-tip="Version history"
            disabled={status !== 'ready'}
            onClick={() => {
              setHistOpen((o) => !o);
              setViewing(null);
            }}
          >
            <Icon name="history" />
          </button>
        )}
        {status === 'ready' && (
          <SaveState
            saving={saving}
            dirty={dirty}
            failed={autosave.failed}
            onRetry={() => autosave.flush({ force: true })}
          />
        )}
        {tabs}
        {asset.url && (
          <a
            className="btn btn-sm"
            href={downloadHref(asset)}
            onClick={downloadClick(asset)}
            target="_blank"
            rel="noreferrer"
            aria-label="Download"
            data-tip="Download the file"
          >
            <Icon name="download" />
            <span className="dz-dl-label">Download</span>
          </a>
        )}
      </div>
      <div
        className={
          'dz-body' +
          (status === 'ready' && (c?.list || histOpen) ? '' : ' dz-body-2')
        }
      >
        <aside className="dz-left" aria-label="Collections">
          {studio && (
            <DesignPages
              pages={studio.list}
              current={studio.current}
              dirty={studio.dirty}
              onOpen={studio.open}
              onRename={studio.rename}
              dead={studio.dead}
              actions={pageActions(studio)}
            />
          )}
          <div className="dz-left-in">
            <div className="dz-colls-h">
              <span>Collections</span>
              <button
                type="button"
                className="fz-ib"
                aria-label="Add a collection"
                data-tip="Add a collection"
                disabled={!model || kind === 'csv' || kind === 'md'}
                onClick={() => setNaming({ collection: true })}
              >
                <Icon name="plus" />
              </button>
            </div>
            <div className="dz-colls">
              {model?.collections.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  className={'ly dz-coll' + (x.key === c?.key ? ' on' : '')}
                  aria-current={x.key === c?.key ? 'true' : undefined}
                  onClick={() => {
                    setColl(x.key);
                    setRow(0);
                    setQ('');
                  }}
                >
                  <Icon
                    name={
                      !x.list
                        ? 'file'
                        : sources[x.key]
                          ? failed[x.key]
                            ? 'warn'
                            : 'link'
                          : 'stack-v'
                    }
                  />
                  <span className="t">{x.name}</span>
                  {x.list && <small>{x.items.length}</small>}
                </button>
              ))}
              {naming?.collection && (
                <NameInput
                  placeholder="Products, Team, Posts…"
                  onDone={addCollection}
                />
              )}
            </div>
          </div>
        </aside>
        <main className="dz-data-main" aria-label={c ? c.name : 'Data'}>
          {viewing && (
            <div className="dz-data-version">
              <DataPreview
                key={viewing.asset.id}
                asset={viewing.asset}
                pageText={pageText}
                interactive
              />
              <div className="dz-vbar" role="status">
                <Icon name="history" />
                <span>
                  <b>{describeVersion(viewing.row).title}</b>
                  <small>{versionWhen(viewing.row.at)}</small>
                </span>
                {viewing.row.assetId === base.current.id ? (
                  <small className="dz-vnow">This is the current version</small>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={saving}
                    onClick={restoreVersion}
                  >
                    {saving ? <span className="spin" /> : null}
                    Restore this version
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setViewing(null)}
                >
                  Done
                </button>
              </div>
            </div>
          )}
          {status === 'loading' && (
            <span className="spin dz-spin" aria-label="Opening the data" />
          )}
          {status === 'failed' && (
            <div className="dz-assets-empty">
              <Icon name="warn" />
              <b>This data couldn’t be read</b>
              <p>{error}</p>
            </div>
          )}
          {status === 'ready' && c && (
            <>
              <div className="dz-data-h">
                <div>
                  <b>{c.name}</b>
                  <small>
                    {c.list
                      ? `${items.length} ${items.length === 1 ? 'entry' : 'entries'} · ${c.fields.length} fields`
                      : 'One entry'}
                  </small>
                </div>
                {c.list && (
                  <input
                    className="fz-search dz-data-q"
                    placeholder="Search entries"
                    value={q}
                    aria-label="Search entries"
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                )}
                {c.list && (
                  <>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Import a CSV"
                      data-tip="Import CSV"
                      onClick={() => csvInput.current?.click()}
                    >
                      <Icon name="upload" />
                    </button>
                    <input
                      ref={csvInput}
                      type="file"
                      accept=".csv,text/csv"
                      hidden
                      onChange={(e) => {
                        readCsv(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </>
                )}
                {c.list && kind === 'json' && where && !sources[c.key] && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Keep in step with a sheet, CSV or JSON link"
                    data-tip="Link a sheet"
                    onClick={() => setLinking({ key: c.key })}
                  >
                    <Icon name="link" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={(e) =>
                    openMenu(
                      e.currentTarget,
                      typeItems(null),
                      (v) => v && addField(v),
                    )
                  }
                >
                  <Icon name="plus" />
                  Field
                </button>
                {c.list && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => addEntry(null)}
                  >
                    <Icon name="plus" />
                    New entry
                  </button>
                )}
              </div>
              {c.list && sources[c.key] && where && (
                <LinkStrip
                  c={c}
                  src={sources[c.key]}
                  sync={synced.syncs[c.key]}
                  failed={failed[c.key]}
                  pending={synced.pending}
                  syncing={syncing === c.key}
                  onSync={() => syncNow(c.key)}
                  onEvery={(v) => setEvery(c.key, v)}
                  onRemap={() => setLinking({ key: c.key, remap: true })}
                  onUnlink={() => unlink(c.key)}
                />
              )}
              {c.list ? (
                <div className="dz-table-w">
                  <table
                    className={'dz-table' + (rowDrag?.moved ? ' dragging' : '')}
                  >
                    <thead>
                      <tr>
                        <th className="dz-grip-h" aria-label="Order" />
                        {marked && (
                          <th>
                            <span className="dz-th dz-th-plain">Status</span>
                          </th>
                        )}
                        {c.fields.map((f) => (
                          <th key={f.key}>
                            {naming?.field === f.key && naming.at === 'head' ? (
                              <NameInput
                                value={f.key}
                                onDone={(n) => renameField(f, n)}
                              />
                            ) : (
                              <button
                                type="button"
                                className="dz-th"
                                onClick={(e) => fieldMenu(e, f, 'head')}
                                onDoubleClick={() =>
                                  setNaming({ field: f.key, at: 'head' })
                                }
                                data-tip={`${TYPE_LABEL[f.type] || f.type} · click to change, double-click to rename`}
                              >
                                <Icon name={TYPE_ICON[f.type] || 'type'} />
                                {f.key}
                              </button>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody ref={tbody}>
                      {shown.map(([it, i], k) => {
                        // Where a dragged row would go: a line above this one (or below the last).
                        const gap =
                          rowDrag?.moved &&
                          rowDrag.to !== rowDrag.from &&
                          rowDrag.to !== rowDrag.from + 1;
                        const cls = [
                          i === at && 'on',
                          rowDrag?.moved && rowDrag.from === i && 'lifted',
                          gap && rowDrag.to === k && 'drop-above',
                          gap &&
                            rowDrag.to === shown.length &&
                            k === shown.length - 1 &&
                            'drop-below',
                        ].filter(Boolean);
                        return (
                          <tr
                            key={i}
                            className={cls.join(' ') || undefined}
                            onClick={() => setRow(i)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setRow(i);
                              openMenu(
                                { x: e.clientX, y: e.clientY },
                                [{ h: entryName(c, it, i) }, ...entryMenu(i)],
                                entryAct(i),
                              );
                            }}
                            aria-selected={i === at}
                          >
                            <td className="dz-grip">
                              {q.trim() ? null : (
                                <span
                                  className="dz-grip-b"
                                  role="button"
                                  tabIndex={-1}
                                  aria-label={`Drag to reorder ${entryName(c, it, i)}`}
                                  data-tip="Drag to reorder"
                                  {...grip(i)}
                                >
                                  <Icon name="grip" />
                                </span>
                              )}
                            </td>
                            {marked && (
                              <td className="t-status">
                                <StatusChip it={it} />
                              </td>
                            )}
                            {c.fields.map((f) => (
                              <td key={f.key} className={'t-' + f.type}>
                                <Cell
                                  f={f}
                                  value={it[f.key]}
                                  imageUrl={imageUrl}
                                  targetOf={targetOf}
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {!items.length && (
                    <p className="dz-assets-note dz-data-none">
                      No entries yet. Add one with New entry.
                    </p>
                  )}
                  {!!items.length && !shown.length && (
                    <p className="dz-assets-note dz-data-none">
                      Nothing matches “{q.trim()}”.
                    </p>
                  )}
                </div>
              ) : (
                <div className="dz-entry-wide">
                  <EntryForm
                    c={c}
                    item={item || {}}
                    index={0}
                    setField={setField}
                    imageUrl={imageUrl}
                    onPick={(key) => setPicker({ i: 0, key })}
                    onUpload={
                      upload &&
                      ((key, file) =>
                        upload(file).then((v) => v && setField(0, key, v)))
                    }
                    fieldMenu={fieldMenu}
                    naming={naming}
                    onRename={renameField}
                    targetOf={targetOf}
                    setChoices={setChoices}
                    onChoicesDone={() => setNaming(null)}
                  />
                </div>
              )}
            </>
          )}
        </main>
        {status === 'ready' && histOpen && history && (
          <aside className="dz-right" aria-label="Version history">
            <DesignHistory
              load={loadHistory}
              more={(row) =>
                histRef.current?.more?.(row, base.current) ??
                Promise.resolve([])
              }
              refresh={histTick}
              current={base.current.id}
              viewing={viewing?.row.assetId}
              onView={viewVersion}
              nameOf={history.nameOf}
              onClose={() => {
                setHistOpen(false);
                setViewing(null);
              }}
              onName={
                histRef.current?.rename
                  ? (row, name) =>
                      histRef.current.rename(base.current, row.jobId, name)
                  : null
              }
            />
          </aside>
        )}
        {status === 'ready' && c?.list && !histOpen && (
          <aside className="dz-right dz-entry" aria-label="Entry">
            {item ? (
              <>
                <header className="fz-head">
                  <span className="fz-kind">
                    <Icon name="file" />
                  </span>
                  <div className="fz-who">
                    <b>{entryName(c, item, at)}</b>
                    <small>
                      {c.name} · {at + 1} of {items.length}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="fz-ib"
                    aria-label="Entry options"
                    onClick={(e) =>
                      openMenu(e.currentTarget, entryMenu(at), entryAct(at))
                    }
                  >
                    <Icon name="dots" />
                  </button>
                </header>
                {marks && (
                  <StatusRow it={item} onChange={(m) => setMarks(at, m)} />
                )}
                <EntryForm
                  key={c.key + ':' + at}
                  c={c}
                  item={item}
                  index={at}
                  setField={setField}
                  imageUrl={imageUrl}
                  onPick={(key) => setPicker({ i: at, key })}
                  onUpload={
                    upload &&
                    ((key, file) =>
                      upload(file).then((v) => v && setField(at, key, v)))
                  }
                  fieldMenu={fieldMenu}
                  naming={naming}
                  onRename={renameField}
                  targetOf={targetOf}
                  setChoices={setChoices}
                  onChoicesDone={() => setNaming(null)}
                />
              </>
            ) : (
              <div className="fz-empty">
                <Icon name="stack-v" />
                <b>No entry chosen</b>
                <p>Add an entry, or choose one in the table.</p>
              </div>
            )}
          </aside>
        )}
      </div>
      {importing && (
        <div
          className="scrim on dz-ask"
          role="dialog"
          aria-modal="true"
          aria-label="Import a CSV"
        >
          <div className="modal dz-ask-b dz-import">
            <b>
              Import{' '}
              {importing.added.rows === 1
                ? '1 row'
                : `${importing.added.rows} rows`}{' '}
              into {c?.name}
            </b>
            <p>
              From {importing.name}. Each row is an entry; each column fills the
              field with its name.
            </p>
            <ul className="dz-import-l">
              {importing.added.matched.length > 0 && (
                <li>
                  <Icon name="check" />
                  <span>
                    Fills <b>{importing.added.matched.join(', ')}</b>
                  </span>
                </li>
              )}
              {importing.added.fresh.length > 0 && (
                <li>
                  <Icon name="plus" />
                  <span>
                    Adds{' '}
                    {importing.added.fresh.length === 1 ? 'a field' : 'fields'}{' '}
                    <b>{importing.added.fresh.join(', ')}</b>
                  </span>
                </li>
              )}
              {importing.added.updated > 0 && (
                <li>
                  <Icon name="rotate-cw" />
                  <span>
                    {importing.added.updated === 1
                      ? '1 row has the slug of an entry here: it updates it'
                      : `${importing.added.updated} rows have the slugs of entries here: they update them`}
                  </span>
                </li>
              )}
              {importing.added.unnamed > 0 && (
                <li>
                  <Icon name="warn" />
                  <span>
                    {importing.added.unnamed === 1
                      ? '1 reference names no entry, so it keeps what the file says'
                      : `${importing.added.unnamed} references name no entry, so they keep what the file says`}
                  </span>
                </li>
              )}
            </ul>
            <div className="dz-ask-row">
              <button
                type="button"
                className="btn btn-sm btn-plain"
                onClick={() => setImporting(null)}
              >
                Cancel
              </button>
              {!!c?.items.length && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => takeCsv(true)}
                >
                  Replace all {c.items.length}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-primary"
                autoFocus
                onClick={() => takeCsv(false)}
              >
                {importing.added.updated
                  ? `Add ${importing.added.added}, update ${importing.added.updated}`
                  : `Add ${importing.added.added === 1 ? '1 entry' : `${importing.added.added} entries`}`}
              </button>
            </div>
          </div>
        </div>
      )}
      {linking && model?.collections.some((x) => x.key === linking.key) && (
        <LinkDialog
          c={model.collections.find((x) => x.key === linking.key)}
          model={model}
          src={linking.remap ? sources[linking.key] || null : null}
          every={synced.syncs[linking.key]?.every || null}
          where={where}
          node={pageKey}
          labels={TYPE_LABEL}
          pending={synced.pending}
          onDone={linkDone}
          onClose={() => setLinking(null)}
        />
      )}
      {syncAsk && (
        <div
          className="scrim on dz-ask"
          role="dialog"
          aria-modal="true"
          aria-label="Sync anyway?"
          onKeyDown={(e) => e.key === 'Escape' && setSyncAsk(null)}
        >
          <div className="modal dz-ask-b">
            <b>
              Take {syncAsk.removed} of {syncAsk.of} entries out of{' '}
              {syncAsk.name}?
            </b>
            <p>
              {sourceName(sources[syncAsk.key])} has lost most of its rows, so
              nothing was changed yet. Syncing takes out{' '}
              {syncAsk.names.join(', ')}
              {syncAsk.removed > syncAsk.names.length
                ? ` and ${syncAsk.removed - syncAsk.names.length} more`
                : ''}
              . Version history keeps them if it was a mistake.
            </p>
            <div className="dz-ask-row">
              <button
                type="button"
                className="btn btn-sm btn-plain"
                autoFocus
                onClick={() => setSyncAsk(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  const k = syncAsk.key;
                  setSyncAsk(null);
                  syncNow(k, true);
                }}
              >
                Sync anyway
              </button>
            </div>
          </div>
        </div>
      )}
      {picker && (
        <ImagePicker
          library={library}
          onUpload={dataApi?.upload}
          onPick={(v) => {
            setField(picker.i, picker.key, v);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {askClose && (
        <div
          className="scrim on dz-ask"
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved changes"
        >
          <div className="modal dz-ask-b">
            <b>Your changes to {title || asset.name} aren’t saved yet</b>
            <p>
              Saving them didn’t work just now. Try again, or close without
              them.
              {closeNote && ` ${closeNote}`}
            </p>
            <div className="dz-ask-row">
              <button
                type="button"
                className="btn btn-sm btn-plain"
                onClick={() => setAskClose(false)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  // Thrown away: nothing more saves as it closes.
                  autosave.drop();
                  setAskClose(false);
                  onClose();
                }}
              >
                Discard
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                autoFocus
                onClick={async () => {
                  if (await autosave.flush({ force: true })) {
                    setAskClose(false);
                    onClose();
                  }
                }}
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** A value in the table, as its type shows it (a reference as the name of
    the entry it names). */
function Cell({ f, value, imageUrl, targetOf }) {
  const type = f.type;
  if (isRef(type)) {
    const names = new Map(targetOf(f).map((x) => [x.key, x.name]));
    const list = (Array.isArray(value) ? value : value ? [value] : []).map(
      (k) => names.get(String(k)) || String(k),
    );
    if (!list.length) return <span className="dz-cell-dim">—</span>;
    return (
      <span className="dz-tags">
        {list.slice(0, 3).map((t, i) => (
          <i key={i}>{t}</i>
        ))}
        {list.length > 3 && (
          <span className="dz-cell-dim">+{list.length - 3}</span>
        )}
      </span>
    );
  }
  if (type === 'image') {
    const url = imageUrl(value);
    return url ? (
      <img className="dz-cell-img" src={url} alt="" loading="lazy" />
    ) : (
      <span className="dz-cell-dim">{value ? 'Image' : '—'}</span>
    );
  }
  if (type === 'boolean')
    return value ? (
      <Icon name="check" />
    ) : (
      <span className="dz-cell-dim">—</span>
    );
  if (type === 'tags')
    return (
      <span className="dz-tags">
        {(Array.isArray(value) ? value : []).slice(0, 3).map((t) => (
          <i key={t}>{t}</i>
        ))}
      </span>
    );
  if (value == null || value === '')
    return <span className="dz-cell-dim">—</span>;
  // Rich text reads as its words.
  const s =
    typeof value === 'object'
      ? JSON.stringify(value)
      : ['richtext', 'markdown'].includes(type)
        ? richPlain(value)
        : String(value);
  if (!s) return <span className="dz-cell-dim">—</span>;
  return (
    <span className="dz-cell">{s.length > 90 ? s.slice(0, 90) + '…' : s}</span>
  );
}

/** An entry's fields, each edited as its type. */
function EntryForm({
  c,
  item,
  index,
  setField,
  imageUrl,
  onPick,
  onUpload,
  fieldMenu,
  naming,
  onRename,
  targetOf,
  setChoices,
  onChoicesDone,
}) {
  const nameKey = nameFieldOf(c.fields);
  return (
    <div className="dz-form">
      {c.fields.map((f) => (
        <div key={f.key} className="dz-fld">
          {naming?.field === f.key && naming.at !== 'head' ? (
            <NameInput value={f.key} onDone={(n) => onRename(f, n)} />
          ) : (
            <button
              type="button"
              className="dz-fld-l"
              onClick={(e) => fieldMenu(e, f, 'form')}
              data-tip={`${TYPE_LABEL[f.type] || f.type} · click to rename or change its type`}
            >
              <Icon name={TYPE_ICON[f.type] || 'type'} />
              {f.key}
            </button>
          )}
          {naming?.choices === f.key && f.type === 'option' && (
            <ChoicesInput
              options={f.options || []}
              onDone={(list) => {
                if (list) setChoices(f, list);
                onChoicesDone();
              }}
            />
          )}
          <FieldInput
            f={f}
            value={item[f.key]}
            onChange={(v, merge) => setField(index, f.key, v, merge)}
            imageUrl={imageUrl}
            onPick={() => onPick(f.key)}
            onUpload={onUpload && ((file) => onUpload(f.key, file))}
            targets={isRef(f.type) ? targetOf(f) : null}
            onChoice={(v) => {
              setChoices(f, [...(f.options || []), v]);
              setField(index, f.key, v);
            }}
          />
          {/* A slug made from the name keeps following it. */}
          {f.key === 'slug' &&
            c.list &&
            nameKey &&
            followsName(item.slug, item[nameKey]) && (
              <small className="dz-fld-note">
                Follows the {nameKey} until you type one
              </small>
            )}
        </div>
      ))}
      {!c.fields.length && (
        <p className="dz-assets-note">No fields yet. Add one with Field.</p>
      )}
    </div>
  );
}

// Keys typed in a field stay there, but ⌘S still saves.
const keepKeys = (e) => {
  if (!((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's'))
    e.stopPropagation();
};
function FieldInput({
  f,
  value,
  onChange,
  imageUrl,
  onPick,
  onUpload,
  targets,
  onChoice,
}) {
  const stop = keepKeys;
  const [over, setOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  if (f.type === 'option')
    return (
      <OptionInput
        f={f}
        value={value}
        onChange={onChange}
        onChoice={onChoice}
      />
    );
  if (isRef(f.type))
    return (
      <RefInput
        f={f}
        value={value}
        targets={targets || []}
        onChange={onChange}
      />
    );
  if (f.type === 'boolean')
    return (
      <button
        type="button"
        role="switch"
        aria-checked={!!value}
        aria-label={f.key}
        className={'dz-switch' + (value ? ' on' : '')}
        onClick={() => onChange(!value)}
      >
        <i />
      </button>
    );
  if (f.type === 'number')
    return (
      <input
        className="dz-text"
        type="number"
        aria-label={f.key}
        value={value ?? ''}
        onKeyDown={stop}
        onChange={(e) =>
          onChange(e.target.value === '' ? null : Number(e.target.value), true)
        }
      />
    );
  if (f.type === 'date')
    return (
      <input
        className="dz-text"
        type="date"
        aria-label={f.key}
        value={String(value || '').slice(0, 10)}
        onKeyDown={stop}
        onChange={(e) => onChange(e.target.value, true)}
      />
    );
  if (f.type === 'image') {
    const url = imageUrl(value);
    // A picture dropped on it from the computer is uploaded and used.
    const drop = onUpload
      ? {
          onDragOver: (e) => {
            if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
            e.preventDefault();
            setOver(true);
          },
          onDragLeave: () => setOver(false),
          onDrop: async (e) => {
            e.preventDefault();
            setOver(false);
            const file = e.dataTransfer?.files?.[0];
            if (!file) return;
            setUploading(true);
            try {
              await onUpload(file);
            } finally {
              setUploading(false);
            }
          },
        }
      : {};
    return (
      <div className="dz-img-f">
        <button
          type="button"
          className={'dz-img-pv' + (over ? ' is-over' : '')}
          aria-label={`Choose ${f.key}`}
          data-tip={onUpload ? 'Choose a picture, or drop one here' : undefined}
          onClick={onPick}
          {...drop}
        >
          {uploading ? (
            <span className="spin" />
          ) : url ? (
            <img src={url} alt="" />
          ) : (
            <Icon name="image" />
          )}
        </button>
        <div className="dz-img-acts">
          <button type="button" className="btn btn-sm" onClick={onPick}>
            Replace…
          </button>
          {value ? (
            <button
              type="button"
              className="btn btn-sm btn-plain"
              onClick={() => onChange('')}
            >
              Remove
            </button>
          ) : null}
          <input
            className="dz-text dz-img-src"
            aria-label={`${f.key} address`}
            value={value ?? ''}
            onKeyDown={stop}
            onChange={(e) => onChange(e.target.value, true)}
            spellCheck={false}
          />
        </div>
      </div>
    );
  }
  if (f.type === 'tags')
    return (
      <input
        className="dz-text"
        aria-label={f.key}
        placeholder="Comma-separated"
        defaultValue={(Array.isArray(value) ? value : []).join(', ')}
        key={(Array.isArray(value) ? value : []).join(',')}
        onKeyDown={(e) => {
          stop(e);
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={(e) =>
          onChange(
            e.target.value
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
          )
        }
      />
    );
  if (f.type === 'json')
    return <JsonInput value={value} onChange={onChange} label={f.key} />;
  // Rich text typed as it reads, kept as the field keeps it.
  if (f.type === 'richtext' || f.type === 'markdown')
    return (
      <RichText
        value={value ?? ''}
        type={f.type}
        label={f.key}
        keys={stop}
        onChange={(v) => onChange(v, true)}
      />
    );
  const long = typeof value === 'string' && value.length > 80;
  return long ? (
    <textarea
      className="dz-text dz-area"
      aria-label={f.key}
      rows={f.type === 'text' ? 3 : 6}
      value={value ?? ''}
      onKeyDown={stop}
      onChange={(e) => onChange(e.target.value, true)}
    />
  ) : (
    <input
      className="dz-text"
      aria-label={f.key}
      value={value == null ? '' : String(value)}
      onKeyDown={stop}
      onChange={(e) => onChange(e.target.value, true)}
      spellCheck={f.type === 'text'}
    />
  );
}

/** Whether an entry is published: a draft, or waiting for its time. */
function StatusChip({ it }) {
  const s = entryStatus(it);
  if (s.status === 'live')
    return <span className="dz-cell-dim">Published</span>;
  return (
    <span className={'dz-status ' + s.status}>
      <Icon name={s.status === 'draft' ? 'pencil' : 'clock'} />
      {s.status === 'draft' ? 'Draft' : whenWords(s.at)}
    </span>
  );
}
const whenWords = (ms) =>
  new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
/** An entry's status, above its fields: Published, or Draft (left out of the
    pages as visitors see them). */
function StatusRow({ it, onChange }) {
  const { openMenu } = useUI();
  const s = entryStatus(it);
  const label = s.status === 'draft' ? 'Draft' : 'Published';
  const menu = (e) =>
    openMenu(
      e.currentTarget,
      [
        {
          label: 'Published',
          v: 'live',
          icon: 'globe',
          on: s.status !== 'draft',
          sub: 'On the site’s pages',
        },
        {
          label: 'Draft',
          v: 'draft',
          icon: 'pencil',
          on: s.status === 'draft',
          sub: 'Left out of the site’s pages',
        },
      ],
      (v) => {
        if (v === 'live') onChange({ [STATUS]: null, [PUBLISH_AT]: null });
        if (v === 'draft') onChange({ [STATUS]: 'draft', [PUBLISH_AT]: null });
      },
    );
  return (
    <div className="dz-statusrow">
      <span className="dz-fld-l">
        <Icon name={s.status === 'draft' ? 'pencil' : 'globe'} />
        Status
      </span>
      <button
        type="button"
        className={'dz-text dz-pick dz-status-pick ' + s.status}
        aria-label="Status"
        onClick={menu}
      >
        <span className="dz-pick-v">{label}</span>
        <Icon name="chev-d" />
      </button>
    </div>
  );
}

/** An option: one of its field's choices, picked from a menu, or a new one
    typed in place (it becomes a choice). */
function OptionInput({ f, value, onChange, onChoice }) {
  const { openMenu } = useUI();
  const [adding, setAdding] = useState(false);
  const v = String(value ?? '');
  const options = f.options || [];
  if (adding)
    return (
      <NameInput
        placeholder="A new choice"
        onDone={(n) => {
          setAdding(false);
          if (n) onChoice(n);
        }}
      />
    );
  return (
    <button
      type="button"
      className="dz-text dz-pick"
      aria-label={f.key}
      onClick={(e) =>
        openMenu(
          e.currentTarget,
          [
            ...options.map((o) => ({ label: o, v: 'o:' + o, on: o === v })),
            ...(v && !options.includes(v)
              ? [
                  {
                    label: v,
                    v: 'o:' + v,
                    on: true,
                    sub: 'Not one of the choices',
                  },
                ]
              : []),
            ...(options.length || v ? [{ sep: true }] : []),
            { label: 'New choice…', v: 'new', icon: 'plus' },
            ...(v ? [{ label: 'None', v: 'none', icon: 'x' }] : []),
          ],
          (k) =>
            k === 'new'
              ? setAdding(true)
              : k === 'none'
                ? onChange('')
                : k?.startsWith('o:') && onChange(k.slice(2)),
        )
      }
    >
      <span className={v ? 'dz-pick-v' : 'dz-pick-v dz-cell-dim'}>
        {v || 'Choose…'}
      </span>
      <Icon name="chev-d" />
    </button>
  );
}

/** A reference: the entry it names, picked from its collection's; a
    multi-reference, the entries it names in order, each taken off with
    its ✕. */
function RefInput({ f, value, targets, onChange }) {
  const { openMenu } = useUI();
  const names = new Map(targets.map((t) => [t.key, t.name]));
  const many = f.type === 'references';
  const list = (Array.isArray(value) ? value : value ? [value] : []).map(
    String,
  );
  const menu = (e) =>
    openMenu(
      e.currentTarget,
      targets.length
        ? [
            { h: many ? 'Add an entry' : 'Pick an entry' },
            ...targets
              .filter((t) => !many || !list.includes(t.key))
              .map((t) => ({
                label: t.name,
                v: 'k:' + t.key,
                on: !many && list[0] === t.key,
                sub: t.key,
              })),
            ...(!many && list.length
              ? [{ sep: true }, { label: 'None', v: 'none', icon: 'x' }]
              : []),
          ]
        : [
            {
              label: `${f.to || 'That collection'} has no entries yet`,
              v: '',
              disabled: true,
            },
          ],
      (k) => {
        if (k === 'none') return onChange('');
        if (!k?.startsWith('k:')) return;
        onChange(many ? [...list, k.slice(2)] : k.slice(2));
      },
    );
  if (!many)
    return (
      <button
        type="button"
        className="dz-text dz-pick"
        aria-label={f.key}
        onClick={menu}
      >
        <span className={list[0] ? 'dz-pick-v' : 'dz-pick-v dz-cell-dim'}>
          {list[0] ? names.get(list[0]) || list[0] : 'Choose…'}
        </span>
        <Icon name="chev-d" />
      </button>
    );
  return (
    <div className="dz-refs" aria-label={f.key}>
      {list.map((k, i) => (
        <span
          key={k + i}
          className={'dz-ref' + (names.has(k) ? '' : ' gone')}
          data-tip={k}
        >
          {names.get(k) || k}
          <button
            type="button"
            aria-label={`Take out ${names.get(k) || k}`}
            onClick={() => onChange(list.filter((_, j) => j !== i))}
          >
            <Icon name="x" />
          </button>
        </span>
      ))}
      <button
        type="button"
        className="btn btn-sm btn-plain dz-ref-add"
        onClick={menu}
      >
        <Icon name="plus" />
        Add
      </button>
    </div>
  );
}

/** An option field's choices, one a line: Enter (⌘Enter in the text) or
    leaving keeps them, Esc doesn't. */
function ChoicesInput({ options, onDone }) {
  const done = useRef(false);
  const finish = (v) => {
    if (done.current) return;
    done.current = true;
    onDone(
      v == null
        ? null
        : v
            .split('\n')
            .map((x) => x.trim())
            .filter(Boolean),
    );
  };
  return (
    <textarea
      className="dz-text dz-area dz-choices"
      autoFocus
      rows={Math.min(8, Math.max(3, options.length + 1))}
      defaultValue={options.join('\n')}
      placeholder={'One choice a line\nEssay\nRecipe'}
      aria-label="Choices"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
          finish(e.currentTarget.value);
        if (e.key === 'Escape') finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

function JsonInput({ value, onChange, label }) {
  const [text, setText] = useState(() =>
    JSON.stringify(value ?? null, null, 2),
  );
  const [bad, setBad] = useState(false);
  // Another entry's, or an undo: shown as it is now.
  const own = useRef(value);
  useEffect(() => {
    if (value === own.current) return;
    own.current = value;
    setText(JSON.stringify(value ?? null, null, 2));
    setBad(false);
  }, [value]);
  return (
    <textarea
      className={'dz-text dz-area mono' + (bad ? ' bad' : '')}
      aria-label={label}
      rows={5}
      value={text}
      spellCheck={false}
      onKeyDown={keepKeys}
      onChange={(e) => {
        setText(e.target.value);
        try {
          const v = JSON.parse(e.target.value);
          own.current = v;
          onChange(v, true);
          setBad(false);
        } catch {
          setBad(true);
        }
      }}
    />
  );
}

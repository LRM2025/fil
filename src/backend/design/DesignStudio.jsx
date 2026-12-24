import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isSvgAsset } from '../../../server/models.js';
import { useUI } from '../ui.jsx';
import { isDataAsset } from '../siteData.js';
import DesignEditor from './DesignEditor.jsx';
import { pageText } from '../media.jsx';
import { isReactText } from '../reactApp.js';
import { SYSTEM_MIME } from '../designSystem.js';
import { deadLinks } from '../siteFinish.js';
import { siteAddresses } from '../previewLinks.js';
import { createStageStore } from './stageStore.js';
import SiteStage from './SiteStage.jsx';
import { later, laterView, prefetchLater } from './later.js';

/** Opening a file: the editor's backdrop with a spinner, while its page is
    read or its editor's code loads. */
function Opening({ active }) {
  return (
    <div
      className="scrim on lv-editor dz"
      role="dialog"
      aria-modal="true"
      aria-label="Opening"
      hidden={!active}
    >
      <span className="spin dz-spin" aria-label="Opening" />
    </div>
  );
}

// A React app's editor and a CMS's load when one is first opened (later.js).
const reactEditor = later(() => import('./ReactEditor.jsx'));
const ReactEditor = laterView(reactEditor, undefined, Opening);
const DataEditor = laterView(
  later(() => import('./DataEditor.jsx')),
  undefined,
  Opening,
);

/** Fetches the Design tab's code that loads on first use, while the
    browser is idle (ImageEditor's preloadEditors). */
export const prefetchDesign = prefetchLater;

/* The Design tab across a canvas's pages and design systems: each file
   opened is a session (a DesignEditor) that keeps its changes and undo
   while another is shown, as Figma keeps a file's pages. Only the one
   shown has a live frame. Closing asks about every file with changes, one
   at a time.

   A site's pages share one stage (stageStore.js): its camera, so another
   page opens where the view is, and the layer of previews under it
   (SiteStage.jsx), which stays loaded from one page to the next. */

// Files kept open beside the one shown; past this the longest unused one
// without changes is let go.
const KEEP = 5;

export default function DesignStudio({
  first,
  // A main component to show on its own once the first file opens.
  firstFocus = null,
  // A React app's page to open the first file on (#/about).
  firstRoute = null,
  // The right panel to open the first file on ('agent': its box focused;
  // { id: 'agent', text }: with that typed in).
  firstPanel = null,
  design,
  active,
  tabsFor,
  ask: askSeq = 0,
  // Given the studio (its restoreSite, refresh…), for the View tab's
  // versions to restore through it, so its open files follow.
  bridge = null,
  onSaved,
  onDirty,
  onCurrent,
  onClose,
}) {
  const { toast } = useUI();
  const [stage] = useState(createStageStore);
  const pages = design.pages || null;
  const keyOf = useCallback((a) => pages?.keyOf(a) || a.id, [pages]);
  // Each session: its key (the canvas node, else the file), the file it
  // opened on, when it was last shown, and a counter that asks it to close.
  const [sessions, setSessions] = useState(() => [
    {
      key: keyOf(first),
      asset: first,
      used: Date.now(),
      ask: 0,
      ...(firstFocus ? { focus: { key: firstFocus, seq: Date.now() } } : {}),
      ...(firstRoute ? { route: firstRoute } : {}),
      ...(firstPanel
        ? {
            panel:
              typeof firstPanel === 'string'
                ? { id: firstPanel, seq: Date.now() }
                : { ...firstPanel, seq: Date.now() },
          }
        : {}),
    },
  ]);
  const [current, setCurrent] = useState(() => keyOf(first));
  // The file shown, as it is when something saved elsewhere lands.
  const currentRef = useRef(current);
  currentRef.current = current;
  // Each file's news from a pulse, by key, until it takes it.
  const mailbox = useRef(new Map());
  const takeNews = (key) => {
    const got = mailbox.current.get(key) || [];
    mailbox.current.delete(key);
    return got;
  };
  const [dirty, setDirty] = useState(() => new Set());
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // The newest saved version of each, which View shows.
  const latest = useRef(new Map());
  // Design systems' changes not yet saved, by node ({text, name, save}):
  // the pages and apps each feeds show them while they're open, until the
  // system is saved or its changes are let go (systemDraft.js).
  const [drafts, setDrafts] = useState(() => new Map());
  const draftOf = (key, name) => (d) =>
    setDrafts((m) => {
      if (
        d
          ? m.get(key)?.text === d.text && m.get(key)?.name === name
          : !m.has(key)
      )
        return m;
      const n = new Map(m);
      if (d) n.set(key, { ...d, name });
      else n.delete(key);
      return n;
    });

  // `key` when it's known (a page just made, its node not yet read back);
  // `extra` is what the session is opened for: a main component to select
  // (focus) and the page to go back to (back).
  // Find (⌘F, FindPanel.jsx): what's asked for, kept as pages change, the
  // result being looked at ({ key, path }), one to go to on another page,
  // and a Replace all on its way from page to page.
  const [find, setFind] = useState({
    open: false,
    query: '',
    to: '',
    matchCase: false,
    cur: null,
    jump: null,
    run: null,
    ask: 0,
  });
  const open = useCallback(
    (asset, known, extra = {}) => {
      const key = known || keyOf(asset);
      setSessions((list) => {
        const now = Date.now();
        if (list.some((s) => s.key === key))
          return list.map((s) =>
            s.key === key ? { ...s, used: now, ...extra } : s,
          );
        let next = [...list, { key, asset, used: now, ask: 0, ...extra }];
        // Let the longest unused clean file go.
        while (next.length > KEEP) {
          const spare = next
            .filter(
              (s) =>
                s.key !== key &&
                s.key !== current &&
                !dirtyRef.current.has(s.key),
            )
            .sort((a, b) => a.used - b.used)[0];
          if (!spare) break;
          next = next.filter((s) => s !== spare);
        }
        return next;
      });
      setCurrent(key);
      // (At once: a refresh right after must know which file is shown.)
      currentRef.current = key;
    },
    [keyOf, current],
  );
  // The full view's Design tab on another file opens it here.
  const firstKey = keyOf(first);
  useEffect(() => {
    if (firstKey !== current) open(first);
    // Only a new file from the full view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first.id]);

  const shown = sessions.find((s) => s.key === current) || sessions[0];
  useEffect(() => {
    if (shown) onCurrent?.(latest.current.get(shown.key) || shown.asset);
    // When the file shown changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown?.key]);
  useEffect(() => onDirty?.(dirty.size > 0), [dirty, onDirty]);

  // Closing: the file shown asks first when it has changes, then each
  // other one that does.
  const askClose = (key) => {
    setCurrent(key);
    setSessions((list) =>
      list.map((s) =>
        s.key === key ? { ...s, ask: s.ask + 1, used: Date.now() } : s,
      ),
    );
  };
  useEffect(() => {
    if (!askSeq) return;
    const d = dirtyRef.current;
    const key = d.has(current) ? current : [...d][0];
    if (key) askClose(key);
    // Only a new request asks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askSeq]);
  const closed = (key) => {
    // Its changes were saved or let go: the next file with changes asks.
    const others = [...dirtyRef.current].filter((k) => k !== key);
    if (!others.length) return onClose();
    setSessions((list) =>
      dirtyRef.current.has(key) ? list.filter((s) => s.key !== key) : list,
    );
    setDirty((d) => {
      const n = new Set(d);
      n.delete(key);
      return n;
    });
    askClose(others[0]);
  };

  // Which pages are React apps (read once, by file): they open in their
  // own editor, as data opens in the CMS.
  const [apps, setApps] = useState(() => new Map());
  useEffect(() => {
    for (const s of sessions) {
      const a = s.asset;
      if (
        !a?.url ||
        apps.has(a.id) ||
        isDataAsset(a) ||
        isSvgAsset(a) ||
        a.mime_type === SYSTEM_MIME ||
        a.kind !== 'code'
      )
        continue;
      pageText(a)
        .then((t) => {
          const app = isReactText(t);
          // (Its editor's code on its way as the page is read.)
          if (app) reactEditor.load().catch(() => {});
          setApps((m) => new Map(m).set(a.id, app));
        })
        .catch(() => setApps((m) => new Map(m).set(a.id, false)));
    }
  }, [sessions, apps]);
  // A page made with AI tells you when it's ready.
  const list = useMemo(() => pages?.list || [], [pages?.list]);
  // A session opened again fresh (`renewed`) shows the canvas's newest
  // version of its file; once the canvas has it (or a moment has passed),
  // that's the version it's on, so its own saves later don't open it again.
  // A page just made has no link until the canvas reads it: then it's the
  // canvas's copy (for View, Design and Download).
  const renewed = (x) => ({
    ...x,
    rev: (x.rev || 0) + 1,
    renew: true,
    renewFrom: list.find((p) => p.key === x.key)?.asset?.id || null,
    renewAt: Date.now(),
  });
  const [latchTick, setLatchTick] = useState(0);
  useEffect(() => {
    let wait = false;
    setSessions((ss) => {
      let changed = false;
      const next = ss.map((x) => {
        const p = list.find((q) => q.key === x.key);
        if (x.renew && p?.asset) {
          if (
            p.asset.id === x.renewFrom &&
            Date.now() - (x.renewAt || 0) < 2500
          ) {
            wait = true;
            return x;
          }
          changed = true;
          return { ...x, asset: p.asset, renew: false };
        }
        if (!x.asset.url && p?.asset?.url && p.asset.id === x.asset.id) {
          changed = true;
          return { ...x, asset: p.asset };
        }
        return x;
      });
      return changed ? next : ss;
    });
    if (!wait) return;
    const t = setTimeout(() => setLatchTick((n) => n + 1), 800);
    return () => clearTimeout(t);
  }, [list, latchTick]);
  const making = useRef(new Set());
  useEffect(() => {
    for (const p of list) {
      // A page being made (not one being edited, which has its file).
      if (p.running && !p.ready) making.current.add(p.key);
      // (Once it's in step with its site: that's the version it opens on.)
      else if (
        !p.settling &&
        making.current.delete(p.key) &&
        p.ready &&
        p.asset
      )
        toast(`${p.name} is ready`, {
          action: { label: 'Open', run: () => open(p.asset, p.key) },
        });
    }
  }, [list, toast, open]);

  // The open file's site, as its Pages list: its pages, design system and
  // data (a page on its own, itself; a file from elsewhere, everything).
  const here = list.find((p) => p.key === current);
  const siteList = here ? list.filter((p) => p.site === here.site) : list;

  /* ---------- Pages: settings, the home page, copies, deleting ----------
     What the Pages list and a page's Page settings do to the site go
     through the canvas (pages.setPath and the rest, WorkspaceCanvas.jsx),
     which rewrites the site's links in its files: every file open here
     saves first, so none puts old links back, and the canvas is read again
     once it has their new versions. */
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  // Each open editor's save-now (DesignEditor registers it).
  const flushers = useRef(new Map());
  const settle = () => new Promise((r) => setTimeout(r, 160));
  /** Every open file saved now; the canvas (fresh, after it has them) and
      the files still not saved (busy). */
  const savedFirst = async () => {
    const left = new Set();
    let any = false;
    for (const [key, flush] of flushers.current) {
      if (!dirtyRef.current.has(key)) continue;
      any = true;
      if (!(await flush().catch(() => false))) left.add(key);
    }
    if (any) await settle();
    return { canvas: pagesRef.current, unsaved: left };
  };
  /** Runs a site change `fn(canvas, unsaved)`; the files it changed open
      fresh. Toasts why it couldn't (`raise`: throws it, for the agent's
      thread to say). */
  const holdRef = useRef(0);
  const siteChange = async (fn, { raise = false } = {}) => {
    holdRef.current++;
    try {
      const { canvas, unsaved } = await savedFirst();
      const r = await fn(canvas, unsaved);
      if (r?.keys?.length) studio.refresh(r.keys);
      return r || null;
    } catch (e) {
      if (raise) throw e;
      toast(e?.message || 'That couldn’t be done. Try again.', { bad: true });
      return null;
    } finally {
      // (After the editors open again on the new versions.)
      setTimeout(() => holdRef.current--, 400);
    }
  };
  // A page's Page settings asked for (from its row's menu): the editor
  // showing it clears its selection and brings them into view.
  const [settingsAsk, setSettingsAsk] = useState(null);
  // Each page's links that lead nowhere, by key: read from its file as
  // saved, and from the open page as it is now (reportDead).
  const [deadSaved, setDeadSaved] = useState(() => new Map());
  const [deadLive, setDeadLive] = useState(() => new Map());
  const sitePages = siteList.filter(
    (p) => p.kind === 'page' && p.slug != null && p.asset?.url,
  );
  const deadSig = sitePages
    .map((p) => `${p.key}:${p.asset.id}:${p.slug}:${p.name}:${p.path || ''}`)
    .join('|');
  useEffect(() => {
    if (!sitePages.length) return;
    const slugs = siteAddresses(sitePages);
    let on = true;
    Promise.all(
      sitePages.map((p) =>
        pageText(p.asset)
          .then((t) => [p.key, deadLinks(t, slugs)])
          .catch(() => [p.key, []]),
      ),
    ).then((rows) => on && setDeadSaved(new Map(rows)));
    return () => {
      on = false;
    };
    // When a page, its version or an address changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadSig]);
  const dead = new Map([...deadSaved, ...deadLive]);

  const studio = pages && {
    list: siteList,
    // (Pages:) each page's links leading nowhere; a page's settings asked
    // for; an editor's save-now, by key.
    dead,
    reportDead: (key, links) =>
      setDeadLive((m) => {
        const was = m.get(key);
        if (
          was &&
          was.length === links.length &&
          was.every((x, i) => x.href === links[i].href)
        )
          return m;
        return new Map(m).set(key, links);
      }),
    settingsAsk,
    register: (key, flush) => {
      flushers.current.set(key, flush);
      return () =>
        flushers.current.get(key) === flush && flushers.current.delete(key);
    },
    showSettings: (key) => {
      const p = list.find((x) => x.key === key);
      if (key !== current && p?.asset) open(p.asset, p.key);
      setSettingsAsk({ key, seq: Date.now() });
    },
    // A page at another address; the site's links follow. (`raise`: why
    // it couldn't be is thrown, for the agent's thread, not toasted.)
    setPath: (key, path, { raise = false } = {}) =>
      siteChange(
        async (canvas, unsaved) => {
          const r = await canvas.setPath(key, path, { unsaved });
          if (r)
            toast(
              `${list.find((p) => p.key === key)?.name || 'The page'} is at /${r.to} now${r.updated ? `, and ${r.updated === 1 ? '1 page links' : `${r.updated} pages link`} to it there` : ''}.`,
              { quiet: true },
            );
          return r;
        },
        { raise },
      ),
    // A page as the home page (index.html).
    setHome: (key, { raise = false } = {}) =>
      siteChange(
        async (canvas, unsaved) => {
          const r = await canvas.setHome(key, { unsaved });
          const name = list.find((p) => p.key === key)?.name || 'The page';
          if (r?.from != null)
            toast(
              `${name} is the home page now${r.was ? `. ${r.was} is at /${r.wasAt}` : ''}, and links follow them.`,
              { quiet: true },
            );
          return r;
        },
        { raise },
      ),
    // A copy of a page as it's saved, opened here.
    duplicate: async (key) => {
      try {
        const { canvas } = await savedFirst();
        const made = await canvas.duplicate(key, {
          dirty: [...dirtyRef.current],
        });
        if (made?.refreshed?.length) studio.refresh(made.refreshed);
        // (The stage goes to its row, its name ready to type over.)
        if (made?.asset)
          open(made.asset, made.key, {
            show: {
              seq: Date.now(),
              stay: false,
              bp: null,
              at: null,
              name: true,
            },
          });
        return made;
      } catch (e) {
        toast(e?.message || 'The page couldn’t be copied.', { bad: true });
        return null;
      }
    },
    // How many links lead to a page (for deleting it).
    linksTo: (key) =>
      pages.linksTo(key).catch(() => ({ nav: 0, other: 0, pages: [] })),
    // A version of file `key` restored with its whole site: its design
    // system, data and every page as they were while it was current. Every
    // file open here saves first and opens again on its restored version
    // (this one with its history still shown). Resolves to { site: false }
    // for a file on its own (restored by its editor), null when it failed.
    // The site as it was while version `row` of file `key` was current, to
    // look at: { site, texts, types, names } (siteMomentOf).
    momentOf: pages.momentOf ? (key, row) => pages.momentOf(key, row) : null,
    restoreSite: pages.restoreSite
      ? async (key, row, notes = {}) => {
          const r = await siteChange((canvas, unsaved) =>
            canvas.restoreSite(key, row, { unsaved, ...notes }),
          );
          if (r?.site && r.keys.includes(key))
            setSessions((ss) =>
              ss.map((x) =>
                x.key === key
                  ? { ...x, panel: { id: 'history', seq: Date.now() } }
                  : x,
              ),
            );
          return r;
        }
      : null,
    // A page deleted: its node goes from the canvas (undo in the toast),
    // and `unlink`, the site's navigation stops linking to it. Its editor
    // closes; the home page shows if it was the one shown (`agent`: on its
    // Agent tab, the page deleted from there), and is `home` in what this
    // resolves to. `raise`: why it couldn't is thrown, not toasted.
    remove: (key, { unlink = true, raise = false, agent = false } = {}) =>
      siteChange(
        async (canvas, unsaved) => {
          // Its Undo (in the toast) brings its navigation link back the same
          // way: the files open here held, then opened again on it.
          const r = await canvas.remove(key, {
            unlink,
            unsaved,
            onUndo: (run) => siteChange(() => run()),
          });
          if (!r) return null;
          setDirty((d) => {
            if (!d.has(key)) return d;
            const n = new Set(d);
            n.delete(key);
            return n;
          });
          if (key === current) {
            const home =
              siteList.find(
                (p) => p.kind === 'page' && p.key !== key && p.home && p.asset,
              ) ||
              siteList.find(
                (p) => p.kind === 'page' && p.key !== key && p.asset,
              );
            // Nothing else to show: the Design tab closes.
            if (!home) {
              onClose();
              return null;
            }
            // (The stage goes to its frames, as a page opened from Pages does:
            // the view stayed where the deleted page's were.)
            open(home.asset, home.key, {
              show: { seq: Date.now(), stay: false, bp: null, at: null },
              ...(agent ? { panel: { id: 'agent', seq: Date.now() } } : {}),
            });
            setSessions((ss) =>
              ss.length > 1 ? ss.filter((s) => s.key !== key) : ss,
            );
            return {
              keys: (r.keys || []).filter((k) => k !== key),
              home: home.key,
            };
          }
          setSessions((ss) =>
            ss.length > 1 ? ss.filter((s) => s.key !== key) : ss,
          );
          return { keys: (r.keys || []).filter((k) => k !== key) };
        },
        { raise },
      ),
    current,
    dirty,
    // A file here renamed, by its key (its node on the canvas). A site
    // page's links follow in the site's files, which are read again here;
    // while one has changes of its own, the name waits for them to be saved.
    // (Pages: as the site's other changes, once every open file has saved,
    // its files opening again on their new versions.)
    rename: pages.rename
      ? (key, name) =>
          siteChange((canvas, unsaved) =>
            canvas.rename(key, name, { unsaved, onDone: () => {} }),
          )
      : null,
    // `o`: { stay: the view stays where it is (a frame of it clicked on the
    // stage), bp: the breakpoint to edit, at: the point clicked in it,
    // panel: a right panel to open it on ({ id: 'agent', text }: what to
    // ask typed in) }.
    open: (key, o = {}) => {
      const p = list.find((x) => x.key === key);
      if (p?.asset)
        open(p.asset, p.key, {
          show: {
            seq: Date.now(),
            stay: !!o.stay,
            bp: o.bp || null,
            at: o.at || null,
          },
          ...(o.panel ? { panel: { ...o.panel, seq: Date.now() } } : {}),
        });
    },
    // A change across the site (its breakpoint widths): its files changed,
    // every open file saved first and opened again on its new version.
    fixSite: pages.fixSite
      ? (changes) =>
          siteChange(
            (canvas, unsaved) =>
              canvas.fixSite(currentRef.current, changes, { unsaved }),
            { raise: true },
          )
      : null,
    // Opens a file here (a design system from Assets), to show a main
    // component (`focus`), with a way back to the page it came from.
    openFile: (asset, { focus } = {}) => {
      const from = list.find((p) => p.key === current);
      open(asset, null, {
        ...(focus ? { focus: { key: focus, seq: Date.now() } } : {}),
        ...(from ? { back: { key: from.key, label: from.name } } : {}),
      });
    },
    // A file the one shown uses saved in the background (its design system
    // or data, on the way out of their editors): the one shown takes the
    // change in place, keeping its selection and undo.
    // What it's told (`news`: { sys | data: the version saved, tokens:
    // variables a page handed to its open design system }) waits in its
    // mailbox until it takes it (`key`: another file open here).
    pulse: (key = currentRef.current, news = {}) => {
      mailbox.current.set(key, [...(mailbox.current.get(key) || []), news]);
      setSessions((ss) =>
        ss.map((x) =>
          x.key === key ? { ...x, pulse: (x.pulse || 0) + 1 } : x,
        ),
      );
    },
    // Files saved from elsewhere (a component added, pages updated): those
    // open without changes are let go, to open fresh next time; the one
    // shown opens again on its newest version (its system saved from it).
    refresh: (keys = []) =>
      setSessions((ss) => {
        const next = ss.flatMap((x) =>
          !keys.includes(x.key) || dirtyRef.current.has(x.key)
            ? [x]
            : x.key === currentRef.current
              ? [renewed(x)]
              : [],
        );
        // (The file shown always stays.)
        return next.length ? next : ss.slice(0, 1).map(renewed);
      }),
    // (Pages:) while the site's links change in its files, the files open
    // here don't take its design system's changes in place: they open
    // again fresh once it's done (refresh), so none saves over them.
    holding: () => holdRef.current > 0,
    // A website's page brought in, as a link pasted on the canvas brings
    // it (links.js fileFromLink): { url, title, html }.
    importLink: pages.importLink || null,
    // A new page, opened here (`stay`: not opened; a toast offers it).
    create: async ({ stay = false, ...req }) => {
      const made = await pages.create({
        ...req,
        on: current,
        dirty: [...dirtyRef.current],
        ...(stay ? { quietly: true } : {}),
      });
      if (stay && made?.asset) {
        toast(`Added ${made.name || 'a page'}`, {
          quiet: true,
          action: { label: 'Open', run: () => open(made.asset, made.key) },
        });
        if (made.refreshed?.length) studio.refresh(made.refreshed);
        return made;
      }
      // Pages the new one's link changed open fresh: the one shown again on
      // its newest version, the others when next opened.
      if (made?.refreshed?.length)
        setSessions((ss) =>
          ss.flatMap((x) =>
            !made.refreshed.includes(x.key) || dirtyRef.current.has(x.key)
              ? [x]
              : x.key === current
                ? [renewed(x)]
                : [],
          ),
        );
      // (The stage goes to its row, at the end of the site; a blank page or
      // a copy with its name ready to type over.)
      if (made?.asset)
        open(made.asset, made.key, {
          show: {
            seq: Date.now(),
            stay: false,
            bp: null,
            at: null,
            name: req.mode === 'blank' || req.mode === 'duplicate',
          },
        });
      return made;
    },
  };
  if (bridge) bridge.current = studio;
  const layer = (
    <SiteStage
      key="stage"
      store={stage}
      visible={active && !!shown}
      current={shown?.key}
      pages={studio ? studio.list : null}
      workspaceId={first?.workspace_id}
    />
  );
  return [
    layer,
    ...sessions.map((s) => {
      const on = s.key === shown.key;
      const page = list.find((p) => p.key === s.key);
      const more = [...dirty].filter((k) => k !== s.key).length;
      // A page just made is the canvas's copy once that's read (with its
      // link, for View and Download).
      const asset =
        (s.renew && page?.asset) ||
        (!s.asset.url && page?.asset?.id === s.asset.id ? page.asset : s.asset);
      // A session opened again fresh is a new editor.
      const ek = s.rev ? `${s.key}:${s.rev}` : s.key;
      const setDirty1 = (d) =>
        setDirty((prev) => {
          if (prev.has(s.key) === d) return prev;
          const n = new Set(prev);
          if (d) n.add(s.key);
          else n.delete(s.key);
          return n;
        });
      const closeNote = more
        ? `${more} more ${more === 1 ? 'file has' : 'files have'} changes too.`
        : '';
      // What it asks of the canvas is of the node it's open on: of two nodes
      // showing one file (one pasted from the other), its own.
      const onSave =
        design.onSave && ((o) => design.onSave({ ...o, page: s.key }));
      const history = design.history && {
        ...design.history,
        ...(design.history.newest
          ? {
              newest: (a) => design.history.newest(a, s.key),
              sideOf: (a, out) => design.history.sideOf(a, out, s.key),
            }
          : {}),
      };
      const system = design.system && {
        ...design.system,
        of: (a, hint) => design.system.of(a, hint, s.key),
        updatePages: (a, text, skip) =>
          design.system.updatePages(a, text, skip, s.key),
      };
      const data = design.data && {
        ...design.data,
        of: (a) => design.data.of(a, s.key),
        updatePages: (a, text, skip) =>
          design.data.updatePages(a, text, skip, s.key),
      };
      const site = design.site && {
        ...design.site,
        pagesOf: (a) => design.site.pagesOf(a, s.key),
        download: (a) => design.site.download(a, s.key),
      };
      const agent = design.agent && {
        ...design.agent,
        run: (o) => design.agent.run({ ...o, page: s.key }),
        pick: (a, job) => design.agent.pick(a, job, s.key),
        adopt: (from, to) => design.agent.adopt(from, to, s.key),
      };
      // Pictures made from it go beside it on the canvas, not beside the page
      // it was pasted from.
      const images = design.images && {
        ...design.images,
        run: (o) => design.images.run({ ...o, page: s.key }),
        keepOnCanvas: (a, f) => design.images.keepOnCanvas(a, f, s.key),
        editFor: (o) => design.images.editFor({ ...o, on: s.key }),
        ...(design.images.tools
          ? {
              tools: {
                ...design.images.tools,
                run: (o) => design.images.tools.run({ ...o, page: s.key }),
              },
            }
          : {}),
      };
      // Site data opens in its own editor, a CMS.
      if (isDataAsset(asset))
        return (
          <DataEditor
            key={ek}
            pageKey={s.key}
            asset={asset}
            pulse={s.pulse || 0}
            takeNews={() => takeNews(s.key)}
            newest={page?.asset || null}
            title={page?.name}
            library={design.library}
            data={data}
            history={history}
            site={site}
            studio={studio}
            onSave={onSave}
            onSaved={(out, text) => {
              if (out?.asset) latest.current.set(s.key, out.asset);
              if (on) onSaved?.(out, text);
            }}
            onDirty={setDirty1}
            ask={s.ask}
            back={
              s.back && list.some((p) => p.key === s.back.key && p.asset)
                ? {
                    label: s.back.label,
                    open: () => studio.open(s.back.key, { stay: true }),
                  }
                : null
            }
            closeNote={closeNote}
            active={active && on}
            tabs={tabsFor(asset)}
            onClose={() => closed(s.key)}
          />
        );
      // A React app: its modules, the app running, its agent.
      const plainPage =
        !s.asset.url ||
        isDataAsset(s.asset) ||
        isSvgAsset(s.asset) ||
        s.asset.mime_type === SYSTEM_MIME ||
        s.asset.kind !== 'code';
      if (!plainPage && !apps.has(s.asset.id))
        return on ? <Opening key={s.key} active={active} /> : null;
      if (!plainPage && apps.get(s.asset.id))
        return (
          <ReactEditor
            key={ek}
            pageKey={s.key}
            commands={on ? design.commands : null}
            asset={asset}
            library={design.library}
            canvasLibrary={design.canvas}
            branches={design.branches || null}
            startAt={s.route || null}
            openPanel={s.panel || null}
            pulse={s.pulse || 0}
            takeNews={() => takeNews(s.key)}
            title={page?.name}
            studio={studio}
            agent={agent}
            history={history}
            system={system}
            drafts={drafts}
            data={data}
            images={images}
            videos={design.videos}
            site={site}
            onSave={onSave}
            onSaved={(out, text) => {
              if (out?.asset) latest.current.set(s.key, out.asset);
              if (on) onSaved?.(out, text);
            }}
            onDirty={setDirty1}
            ask={s.ask}
            back={
              s.back && list.some((p) => p.key === s.back.key && p.asset)
                ? {
                    label: s.back.label,
                    open: () => studio.open(s.back.key, { stay: true }),
                  }
                : null
            }
            closeNote={closeNote}
            active={active && on}
            // View and Design, with its own Code beside them.
            tabs={(inner) => tabsFor(asset, undefined, inner)}
            onClose={() => closed(s.key)}
          />
        );
      return (
        <DesignEditor
          find={find}
          setFind={setFind}
          key={ek}
          pageKey={s.key}
          branches={design.branches || null}
          formFiles={!!design.formFiles}
          commands={on ? design.commands : null}
          asset={asset}
          kind={isSvgAsset(asset) ? 'svg' : 'html'}
          title={page?.name}
          library={design.library}
          canvasLibrary={design.canvas}
          pulse={s.pulse || 0}
          takeNews={() => takeNews(s.key)}
          siteStamp={design.stamp}
          history={history}
          agent={agent}
          open3d={design.open3d}
          scenes={design.scenes}
          system={system}
          // A system's changes as they're made; its pages' view of them.
          onDraft={draftOf(s.key, page?.name || '')}
          drafts={drafts}
          data={data}
          images={images}
          videos={design.videos}
          site={site}
          studio={studio}
          onSave={onSave}
          onSaved={(out, text) => {
            if (out?.asset) latest.current.set(s.key, out.asset);
            if (on) onSaved?.(out, text);
          }}
          onDirty={setDirty1}
          ask={s.ask}
          showMain={s.focus || null}
          openPanel={s.panel || null}
          back={
            s.back && list.some((p) => p.key === s.back.key && p.asset)
              ? {
                  label: s.back.label,
                  open: () => studio.open(s.back.key, { stay: true }),
                }
              : null
          }
          closeNote={closeNote}
          active={active && on}
          asleep={!on}
          tabs={tabsFor(asset)}
          onClose={() => closed(s.key)}
          stage={stage}
          show={s.show || null}
        />
      );
    }),
  ];
}

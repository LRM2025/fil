import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Icon, useUI } from '../ui.jsx';
import { guardLinks, usePreviewLinks, siteSlug } from '../previewLinks.js';
import { detailOf, detailPages, withEntry } from '../detailPages.js';
import { syncData } from './dataBind.js';
import { BREAKPOINTS, breakpointAt } from './cssValues.js';
import { useStage } from './stageStore.js';
import { withMotion } from '../motion.js';
import { withInteractions } from '../interactions.js';

/* Play: the page as a visitor sees it, as Framer's preview shows it. It
   fills the Design view, at the device picked (Desktop, Tablet, Phone: the
   device's width, centred, the page scrolling inside it), with its scripts
   running. A link to another page of the site opens that page here; Esc or
   Close goes back to the stage as it was. The page is the editor's as it
   is now (unsaved changes too), the site's other pages as their editors
   have them or as last saved. */

const ICON = {
  base: 'monitor',
  large: 'monitor',
  tablet: 'tablet',
  phone: 'smartphone',
  small: 'smartphone',
};
const PAD = 24;

// Runs in the page's frame: Esc goes back to designing, unless a field or
// an open overlay (interactions.js) has it.
function escape() {
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return;
      const t = e.target;
      if (
        t &&
        t.closest &&
        t.closest('input,textarea,select,[contenteditable]')
      )
        return;
      if (document.documentElement.hasAttribute('data-fil-overlay-open'))
        return;
      parent.postMessage({ filPlay: 'esc' }, '*');
    },
    true,
  );
}
const ESC = `<script data-fil-play>(${escape.toString()})();</script>`;

// Runs in the new tab Play opens: the site's pages, one at a time, in a
// sandboxed frame filling the window; a link to another page of the site
// shows it (with the tab's history), another site's opens in a new tab.
function tab(pages, start) {
  window.opener = null;
  const f = document.querySelector('iframe');
  const clean = (x) =>
    x
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  const slugOf = (href) => {
    const h = String(href || '').trim();
    if (!h || /^([a-z][\w+.-]*:|\/\/)/i.test(h)) return null;
    const parts = h
      .split(/[?#]/)[0]
      .replace(/\/+$/, '')
      .split('/')
      .filter((x) => x && x !== '.' && x !== '..');
    const last = (parts.pop() || '').replace(/\.html?$/i, '');
    // An entry's own page: collection/entry.
    if (parts.length) return clean(parts.pop()) + '/' + clean(last);
    const s = clean(last);
    return s === 'index' || s === 'home' ? '' : s;
  };
  let shown = start;
  // A part of the page shown (a link's #pricing): scrolled to, once it's there.
  const go = (hash, jump) =>
    hash &&
    f.contentWindow &&
    f.contentWindow.postMessage({ filPreview: 'go', hash, jump }, '*');
  const show = (i, push, hash) => {
    const p = pages[i];
    if (!p) return;
    shown = i;
    if (hash) f.addEventListener('load', () => go(hash, true), { once: true });
    f.srcdoc = p.html;
    document.title = p.name;
    if (push) history.pushState({ i }, '', '#' + (p.slug || ''));
  };
  addEventListener('message', (e) => {
    const d = e.data;
    if (
      e.source !== f.contentWindow ||
      !d ||
      d.filPreview !== 'link' ||
      typeof d.href !== 'string'
    )
      return;
    if (/^(https?:)?\/\//i.test(d.href) || /^(mailto|tel|sms):/i.test(d.href)) {
      window.open(
        /^\/\//.test(d.href) ? 'https:' + d.href : d.href,
        '_blank',
        'noopener,noreferrer',
      );
      return;
    }
    const s = slugOf(d.href);
    const i = pages.findIndex(
      (p) => p.slug === s || p.slug === (s || '').replace(/-page$/, ''),
    );
    // (index.html#pricing on the home page is a place on it.)
    const hash = (/#.+$/.exec(d.href) || [''])[0];
    if (i >= 0 && i === shown && hash) go(hash);
    else if (i >= 0) show(i, true, hash);
  });
  addEventListener('popstate', (e) => show(e.state ? e.state.i : start, false));
  show(start, false);
}
/** The new tab's page: `pages` ([{ name, slug, html }]) and the one shown. */
const tabHtml = (pages, start) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${String(pages[start]?.name || 'Preview').replace(/[<&]/g, '')}</title>` +
  '<style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;border:0;width:100%;height:100%}</style></head><body>' +
  '<iframe sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" title="Preview"></iframe>' +
  `<script>(${tab.toString()})(${JSON.stringify(pages).replace(/</g, '\\u003c')}, ${start});</script></body></html>`;
const withEsc = (html) => {
  const s = String(html || '');
  const at = /<head\b[^>]*>/i.exec(s);
  return at
    ? s.slice(0, at.index + at[0].length) +
        ESC +
        s.slice(at.index + at[0].length)
    : ESC + s;
};

export default function PlayView({
  onShare = null,
  store,
  pages,
  start,
  own: startHtml = null,
  bp: bp0 = 'base',
  resolve,
  data = null,
  workspaceId,
  onClose,
}) {
  const { toast, openMenu } = useUI();
  const [key, setKey] = useState(start);
  // On a collection's detail page, the entry it shows (a link to
  // products/<entry> opens it), else the one it shows on the stage.
  const [entry, setEntry] = useState(null);
  const [back, setBack] = useState([]);
  const [bp, setBpState] = useState(bp0);
  // A width dragged to, as Framer's preview resizes (null: the device's).
  const [cw, setCw] = useState(null);
  const [sharing, setSharing] = useState(false);
  const setBp = (id) => {
    setCw(null);
    setBpState(id);
  };
  const [html, setHtml] = useState(null);
  const [nonce, setNonce] = useState(0);
  const docs = useStage(store, (s) => s.docs);
  const page = pages.find((p) => p.key === key) || null;
  // (The page Play opened on as it was that moment; the others as their
  // editors have them, else as saved.)
  const own =
    key === start && startHtml != null ? startHtml : (docs?.get(key) ?? null);
  useEffect(() => {
    let on = true;
    (async () => {
      let text = own;
      if (text == null && page?.asset)
        text = await store.livify(
          await store.text(page.asset),
          workspaceId || page.asset.workspace_id,
        );
      if (text != null && entry && data && detailOf(text))
        text = syncData(withEntry(text, entry), data);
      if (on)
        setHtml(
          text == null
            ? null
            : guardLinks(withEsc(withInteractions(withMotion(text)))),
        );
    })().catch(() => on && setHtml(null));
    return () => {
      on = false;
    };
  }, [own, page?.asset, store, workspaceId, entry, data]);
  const frame = useRef(null);
  // The part of the page a link went to (index.html#pricing), scrolled to
  // once its page is there.
  const toPart = useRef(null);
  const scrollPart = (hash, jump = false) =>
    frame.current?.contentWindow?.postMessage(
      { filPreview: 'go', hash, jump },
      '*',
    );
  const go = useCallback(
    (href) => {
      const p = resolve(href);
      if (!p) return false;
      const hash = (/#.+$/.exec(href) || [''])[0];
      if (p.key !== key || (p.entry || null) !== entry) {
        toPart.current = hash || null;
        setBack((b) => [...b, { key, entry }]);
        setKey(p.key);
        setEntry(p.entry || null);
      } else if (hash) {
        scrollPart(hash);
      } else {
        // The page it's on: back to its top. (A sandboxed page's window
        // can't be reached from here: it loads again.)
        try {
          frame.current.contentWindow.scrollTo(0, 0);
        } catch {
          setNonce((n) => n + 1);
        }
      }
      return true;
    },
    [resolve, key, entry],
  );
  const missing = useCallback(
    (href) =>
      toast(`“${href}” isn’t a page of this site yet.`, { quiet: true }),
    [toast],
  );
  // The site in a tab of its own, as it is now: every page, its links
  // between them working. (Its own window, so the page runs sandboxed in it,
  // never with the studio's access.)
  async function openTab() {
    const w = window.open('', '_blank');
    if (!w)
      return toast(
        'The new tab was blocked. Allow pop-ups for Fil to open it.',
        { bad: true },
      );
    try {
      w.document.write(
        '<!doctype html><title>Opening…</title><body style="margin:0;background:#fff"></body>',
      );
      const list = pages.filter((p) => p.asset || p.key === start);
      const out = [];
      for (const [i, p] of list.entries()) {
        let text =
          p.key === start && startHtml != null
            ? startHtml
            : (docs?.get(p.key) ?? null);
        if (text == null && p.asset)
          text = await store.livify(
            await store.text(p.asset),
            workspaceId || p.asset.workspace_id,
          );
        // A collection's detail page: a page per entry, at collection/entry.
        if (text && data && detailOf(text)) {
          for (const e of detailPages(text, data, { relink: false }))
            out.push({
              name: `${p.name}: ${e.key}`,
              slug: e.path.replace(/\.html$/, ''),
              html: guardLinks(withInteractions(withMotion(e.html))),
              key: p.key,
            });
          continue;
        }
        // Its address as the site has it (previewLinks.js siteSlug).
        const slug = typeof p.slug === 'string' ? p.slug : siteSlug(list, p);
        out.push({
          name: p.name,
          slug,
          html: guardLinks(withInteractions(withMotion(text || ''))),
          key: p.key,
        });
      }
      const at = Math.max(
        0,
        out.findIndex(
          (p) => p.key === key && (!entry || p.slug.endsWith('/' + entry)),
        ),
      );
      w.document.open();
      w.document.write(tabHtml(out, at));
      w.document.close();
    } catch (e) {
      w.close();
      toast(e?.message || 'The preview couldn’t be opened.', { bad: true });
    }
  }
  usePreviewLinks(frame, { onPage: go, onMissing: missing });
  // Esc: from the studio, and from the page when it has the keys.
  useEffect(() => {
    const heard = (e) => {
      if (
        frame.current &&
        e.source === frame.current.contentWindow &&
        e.data?.filPlay === 'esc'
      )
        onClose();
    };
    addEventListener('message', heard);
    return () => removeEventListener('message', heard);
  }, [onClose]);
  // The room the device has.
  const body = useRef(null);
  const [room, setRoom] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const fit = () => setRoom([el.clientWidth, el.clientHeight]);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const dev = BREAKPOINTS.find((b) => b.id === bp) || BREAKPOINTS[0];
  const full = bp === 'base' && cw == null;
  const aw = Math.max(1, room[0] - (full ? 0 : PAD * 2)),
    ah = Math.max(1, room[1] - (full ? 0 : PAD * 2));
  const dw = cw ?? dev.w;
  // The breakpoint that applies at that width.
  const at = BREAKPOINTS.find((b) => b.id === breakpointAt(dw)) || dev;
  // Wider than the room: drawn smaller, as a whole. A tablet or phone is
  // as tall as its viewport when there's room (as on the stage), else the
  // room's height.
  const s = Math.min(1, aw / dw);
  const fh = Math.round(
    (full || cw != null ? ah : Math.min(ah, dev.h * s)) / s,
  );
  // Dragging an edge of the device sets its width, from the centre.
  const startDrag = (e, dir) => {
    e.preventDefault();
    const x0 = e.clientX,
      w0 = dw;
    const max = Math.max(320, Math.floor(aw));
    const move = (ev) =>
      setCw(
        Math.round(
          Math.min(max, Math.max(320, w0 + (ev.clientX - x0) * 2 * dir)),
        ),
      );
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      setResizing(false);
    };
    setResizing(true);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const [resizing, setResizing] = useState(false);
  const pageList = pages.filter((p) => p.asset);
  return (
    <div className="dz-play" role="dialog" aria-modal="true" aria-label="Play">
      <div className="dz-play-bar">
        <div className="dz-play-l">
          <button
            type="button"
            className="icon-btn"
            aria-label="Back"
            data-tip="Back"
            disabled={!back.length}
            onClick={() => {
              const prev = back.at(-1);
              setBack((b) => b.slice(0, -1));
              if (prev) {
                setKey(prev.key);
                setEntry(prev.entry || null);
              }
            }}
          >
            <Icon name="arrow-l" />
          </button>
          <button
            type="button"
            className="btn btn-sm btn-plain dz-play-page"
            aria-label="Page"
            disabled={pageList.length < 2}
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                pageList.map((p) => ({
                  label: p.name,
                  v: p.key,
                  icon: 'file',
                  on: p.key === key,
                })),
                (k) => {
                  if (k === key) return;
                  setBack((b) => [...b, { key, entry }]);
                  setKey(k);
                  setEntry(null);
                },
              )
            }
          >
            <Icon name="file" />
            <span>
              {page?.name || 'Page'}
              {entry && <span className="dz-play-entry"> · {entry}</span>}
            </span>
            {pageList.length > 1 && <Icon name="chev-d" />}
          </button>
        </div>
        <div className="dz-play-c">
          <div className="seg" role="group" aria-label="Device">
            {BREAKPOINTS.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={at.id === b.id}
                aria-label={b.label}
                data-tip={`${b.label} · ${b.w} px`}
                onClick={() => setBp(b.id)}
              >
                <Icon name={ICON[b.id]} />
              </button>
            ))}
          </div>
          <span className="dz-play-size">
            {at.label} · {dw}
            {s < 1 ? ` · ${Math.round(s * 100)}%` : ''}
          </span>
        </div>
        <div className="dz-play-r">
          <button
            type="button"
            className="icon-btn"
            aria-label="Restart"
            data-tip="Restart the page"
            onClick={() => setNonce((n) => n + 1)}
          >
            <Icon name="rotate-cw" />
          </button>
          {onShare && (
            <button
              type="button"
              className="btn btn-sm dz-play-share"
              disabled={sharing}
              onClick={async () => {
                setSharing(true);
                try {
                  await onShare();
                } finally {
                  setSharing(false);
                }
              }}
            >
              {sharing ? (
                <span className="spin" aria-hidden="true" />
              ) : (
                <Icon name="link" />
              )}
              {sharing ? 'Making a link…' : 'Share'}
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Open in a new tab"
            data-tip="Open the site in a new tab"
            onClick={openTab}
          >
            <Icon name="expand" />
          </button>
          <button
            type="button"
            className="btn btn-sm dz-play-close"
            aria-label="Close"
            data-tip="Back to Design"
            data-key="esc"
            onClick={onClose}
          >
            <Icon name="x" />
            Close
          </button>
        </div>
      </div>
      <div className={'dz-play-body' + (full ? ' is-full' : '')} ref={body}>
        {html == null ? (
          <span className="spin dz-spin" aria-label="Opening the page" />
        ) : (
          <div
            className={'dz-play-box' + (resizing ? ' is-resizing' : '')}
            style={{ width: Math.round(dw * s), height: Math.round(fh * s) }}
          >
            <div
              className={
                'dz-play-dev is-' + (full ? 'base' : cw != null ? 'custom' : bp)
              }
            >
              <iframe
                key={key + ':' + (entry || '') + ':' + nonce}
                ref={frame}
                title={`Play: ${page?.name || 'page'}`}
                sandbox="allow-scripts allow-forms"
                referrerPolicy="no-referrer"
                srcDoc={html}
                onLoad={() => {
                  if (!toPart.current || !html) return;
                  scrollPart(toPart.current, true);
                  toPart.current = null;
                }}
                style={{
                  width: dw,
                  height: fh,
                  transform: s < 1 ? `scale(${s})` : undefined,
                }}
              />
            </div>
            {!full &&
              [-1, 1].map((dir) => (
                <span
                  key={dir}
                  className={'dz-play-grip ' + (dir < 0 ? 'is-l' : 'is-r')}
                  data-tip="Drag to resize · double-click for the device’s width"
                  onPointerDown={(e) => startDrag(e, dir)}
                  onDoubleClick={() => setCw(null)}
                />
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

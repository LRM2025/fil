import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase as db } from './supabase.js';
import { usePageLinks } from './pageAssets.js';

/* A page previewed while its model writes it. The background run saves the
   text so far as a draft; the studio polls the new tail and morphs it into a
   sandboxed frame, so earlier elements stay put and only new ones arrive.
   Scripts wait for the finished page. Outlines flash as elements arrive and a
   scan line sweeps them, like the dot field it replaces. */

// Tiles render a desktop-width page scaled to fit.
export const PAGE_W = 1280;
const POLL = 700;

// How much of the text already read is read again, to notice a draft that
// changed before its end rather than grew.
const OVERLAP = 64;

/** The text a model has written so far for a page job, polled while mounted. */
export function useDraft(jobId) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!jobId || !db) return;
    // Counted in characters as Postgres counts them (code points: an emoji is
    // one), not in JavaScript's units.
    let on = true,
      have = '',
      count = 0,
      timer = 0;
    const tail = (t, n) =>
      n
        ? Array.from(t.slice(-2 * n))
            .slice(-n)
            .join('')
        : '';
    const tick = async () => {
      if (document.hidden) {
        timer = setTimeout(tick, POLL);
        return;
      }
      const back = Math.min(count, OVERLAP);
      const { data, error } = await db.rpc('job_draft', {
        job: jobId,
        after: count - back,
      });
      if (!on) return;
      const row = !error && data?.[0];
      let again = false;
      if (row) {
        const got = Array.from(row.html);
        // A restarted run, or a revision's page with another edit in it
        // (its end, how far it has got, changes too): read it again from
        // the start.
        if (got.slice(0, back).join('') !== tail(have, back)) {
          have = '';
          count = 0;
          again = true;
        } else if (got.length > back) {
          count += got.length - back;
          setText((have += got.slice(back).join('')));
        }
      }
      timer = setTimeout(tick, again ? 0 : POLL);
    };
    tick();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [jobId]);
  return text;
}

// An SVG illustration as it's drawn, centred in a page of its own.
const SVG_PAGE =
  '<!doctype html><html><head><style>html,body{margin:0;height:100%}body{display:grid;place-items:center;background:#fff}svg{max-width:92%;max-height:92%;width:auto;height:auto}</style></head><body>';

/** Whether a reply so far is an SVG illustration rather than a page. */
export const drawing = (text) =>
  !/<!doctype html|<html[\s>]/i.test(text) && /<svg[\s>]/i.test(text);

/** Whether a reply so far is a skill's Markdown (it opens with front
    matter) rather than a page. */
export const writingSkill = (text) =>
  /^\s*(?:```[\w-]*\s*\n)?---[ \t]*\r?\n/.test(text);
const escape = (t) =>
  t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** Whether a reply so far is site data (JSON) rather than a page. */
export const writingData = (text) => /^\s*(?:```json\s*\n)?\{/.test(text);

/** Whether a reply so far is words (an article or plain text): it opens
    with neither markup nor JSON, and no page has begun in it. */
export const writingWords = (text) =>
  /^\s*[^\s<{]/.test(text) &&
  !/^\s*```(?:html|svg|xml)/i.test(text) &&
  !/<!doctype html|<html[\s>]/i.test(text);
const textPage = (text, font) =>
  `<!doctype html><html><head><style>body{margin:0;padding:40px 48px;background:#fff;color:#1d1d1f;font:${font};white-space:pre-wrap;word-break:break-word}</style></head><body>` +
  escape(text) +
  '</body></html>';

/** The document part of a reply so far, without any text around it. An SVG
    illustration is shown in a page of its own, a skill or site data as its
    text, and an article or plain text as it reads. */
export function draftPage(text) {
  if (writingSkill(text) || writingData(text))
    return textPage(
      text,
      '15px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace',
    );
  if (writingWords(text))
    return textPage(text, '20px/1.65 -apple-system,system-ui,sans-serif');
  if (drawing(text)) {
    const end = text.toLowerCase().lastIndexOf('</svg>');
    return (
      SVG_PAGE +
      text.slice(text.search(/<svg[\s>]/i), end >= 0 ? end + 6 : undefined) +
      '</body></html>'
    );
  }
  const start = text.search(/<!doctype html|<html[\s>]/i);
  if (start < 0) return '';
  const end = text.toLowerCase().lastIndexOf('</html>');
  return text.slice(start, end > start ? end + 7 : undefined);
}

/** A generating page's live preview and its progress line. Shows `eta` until
    the model starts writing. Images it shows by address appear once signed. */
export function LivePage({ jobId, workspaceId, eta }) {
  const text = useDraft(jobId);
  const draft = useMemo(() => draftPage(text), [text]);
  const { html } = usePageLinks(draft, workspaceId);
  const box = useRef(null);
  const frame = useRef(null);
  const [scale, setScale] = useState(0);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    const fit = () => setScale(el.clientWidth / PAGE_W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The frame says once it has something visible to show.
  useEffect(() => {
    const heard = (e) => {
      if (e.source === frame.current?.contentWindow && e.data?.facetLive)
        setShown(!!e.data.facetLive.shown);
    };
    addEventListener('message', heard);
    return () => removeEventListener('message', heard);
  }, []);
  useEffect(() => {
    if (!ready || !html) return;
    const tint = getComputedStyle(box.current).getPropertyValue('--ok').trim();
    frame.current?.contentWindow?.postMessage({ facetDraft: html, tint }, '*');
  }, [ready, html]);
  const kb = (draft.length / 1024).toFixed(draft.length < 10240 ? 1 : 0);
  return (
    <>
      <div
        className={'lv-page lv-stream' + (shown ? ' on' : '')}
        ref={box}
        aria-hidden="true"
      >
        <iframe
          ref={frame}
          title="Live preview"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          tabIndex={-1}
          srcDoc={BOOT}
          onLoad={() => setReady(true)}
          style={{
            width: PAGE_W,
            height: PAGE_W * 0.625,
            transform: `scale(${scale})`,
          }}
        />
      </div>
      <span className="lv-eta">
        {!html
          ? eta
          : drawing(text)
            ? `Drawing · ${kb} KB`
            : writingWords(text) || writingSkill(text) || writingData(text)
              ? `Writing · ${kb} KB`
              : /<body[\s>]/i.test(html)
                ? `Building page · ${kb} KB`
                : `Writing styles · ${kb} KB`}
      </span>
    </>
  );
}

/* The frame's own document. It renders each draft it is sent by morphing the
   parsed page into its own head and body, without scripts, then outlines the
   layout in a closed shadow root the page's styles can't reach. */
const BOOT = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(() => {
  const parser = new DOMParser();
  const BOX = new Set(['IMG','VIDEO','CANVAS','INPUT','BUTTON','SELECT','TEXTAREA','IFRAME','svg']);
  const MAX = 360, FLASH = 80;
  let painted = false, pending = 0;

  // The overlay: outlines revealed by a sweeping scan line, and a flash on
  // each element as it arrives.
  const host = document.createElement('facet-scan');
  host.setAttribute('style', 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;display:block!important;--t:#3ecf8e');
  const shadow = host.attachShadow({ mode: 'closed' });
  try {
    CSS.registerProperty({ name: '--y', syntax: '<percentage>', inherits: true, initialValue: '-20%' });
  } catch {}
  shadow.innerHTML = \`<style>
    .wrap { position: fixed; inset: 0; overflow: hidden; animation: sweep 3.4s cubic-bezier(.45,.05,.55,.95) infinite; }
    @keyframes sweep { from { --y: -20%; } to { --y: 125%; } }
    .doc { position: absolute; left: 0; top: 0; width: 0; height: 0; }
    .scan { position: absolute; inset: 0;
      -webkit-mask-image: linear-gradient(to bottom, transparent calc(var(--y) - 30%), rgba(0,0,0,.9) calc(var(--y) - 1%), #000 var(--y), transparent calc(var(--y) + .6%));
      mask-image: linear-gradient(to bottom, transparent calc(var(--y) - 30%), rgba(0,0,0,.9) calc(var(--y) - 1%), #000 var(--y), transparent calc(var(--y) + .6%)); }
    i { position: absolute; display: block; box-sizing: border-box; border: 2px solid color-mix(in srgb, var(--t) 85%, transparent);
      box-shadow: 0 0 14px color-mix(in srgb, var(--t) 35%, transparent), inset 0 0 10px color-mix(in srgb, var(--t) 18%, transparent); }
    .fresh i { animation: flash 1.6s cubic-bezier(.2,.7,.2,1) both; }
    @keyframes flash {
      from { opacity: 1; background: color-mix(in srgb, var(--t) 14%, transparent); }
      to { opacity: 0; background: transparent; }
    }
    .trail { position: absolute; left: 0; right: 0; height: 26%; top: calc(var(--y) - 26%);
      background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--t) 9%, transparent)); }
    .line { position: absolute; left: 0; right: 0; height: 3px; top: calc(var(--y) - 3px);
      background: linear-gradient(90deg, transparent, var(--t) 18%, var(--t) 82%, transparent);
      box-shadow: 0 0 22px 5px color-mix(in srgb, var(--t) 45%, transparent); }
    @media (prefers-reduced-motion: reduce) {
      .wrap { animation: none; --y: 200%; }
      .fresh i { animation-duration: .01s; }
    }
  </style><div class="wrap"><div class="scan"><div class="doc"></div></div><div class="trail"></div><div class="line"></div></div><div class="wrap fresh" style="animation:none"><div class="doc"></div></div>\`;
  const [scanDoc, freshDoc] = shadow.querySelectorAll('.doc');
  // Beside the head and body, so the page's own markup never replaces it.
  const quiet = document.createElement('style');
  quiet.textContent = 'html{scrollbar-width:none}html::-webkit-scrollbar{display:none}';

  const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName;
  const skip = (n) => n.nodeType === 8 || (n.nodeType === 1 && (n.nodeName === 'SCRIPT' || n.nodeName === 'NOSCRIPT'));
  function attrs(to, from) {
    for (const a of [...to.attributes])
      if (!from.hasAttributeNS(a.namespaceURI, a.localName)) to.removeAttributeNS(a.namespaceURI, a.localName);
    for (const a of from.attributes)
      if (to.getAttributeNS(a.namespaceURI, a.localName) !== a.value) to.setAttributeNS(a.namespaceURI, a.name, a.value);
  }
  // The draft only grows, so children line up by position: earlier ones are
  // updated in place and new ones added.
  function morph(to, from, added) {
    attrs(to, from);
    const now = to.childNodes;
    let i = 0;
    for (const n of [...from.childNodes]) {
      if (skip(n)) continue;
      const o = now[i++];
      if (o && same(o, n)) {
        if (n.nodeType === 1) morph(o, n, added);
        else if (o.data !== n.data) o.data = n.data;
        continue;
      }
      const c = document.importNode(n, true);
      if (c.nodeType === 1) {
        c.querySelectorAll('script,noscript').forEach((s) => s.remove());
        added.push(c);
      }
      o ? to.replaceChild(c, o) : to.appendChild(c);
    }
    while (now.length > i) to.removeChild(now[now.length - 1]);
  }

  // Layout boxes worth outlining, in page coordinates.
  function boxes(root, all) {
    const out = [];
    const list = all ? root.querySelectorAll('*') : [root, ...root.querySelectorAll('*')];
    for (const el of list) {
      if (out.length >= (all ? MAX : FLASH)) break;
      if (el instanceof SVGElement && el.nodeName !== 'svg') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 14 || r.height < 10) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      if (cs.display === 'inline' && !BOX.has(el.nodeName)) continue;
      // Pinned elements don't scroll with the outlines.
      if (cs.position === 'fixed' || cs.position === 'sticky') continue;
      out.push([r.left + scrollX, r.top + scrollY, r.width, r.height, cs.borderRadius]);
    }
    return out;
  }
  function place(layer, list) {
    for (const [x, y, w, h, rad] of list) {
      const b = document.createElement('i');
      b.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;border-radius:' + rad;
      layer.appendChild(b);
    }
  }
  function outline() {
    pending = 0;
    if (!document.body) return;
    scanDoc.replaceChildren();
    place(scanDoc, boxes(document.body, true));
    follow();
  }
  function follow() {
    const t = 'translate(' + -scrollX + 'px,' + -scrollY + 'px)';
    scanDoc.style.transform = freshDoc.style.transform = t;
  }
  const later = () => pending || (pending = requestAnimationFrame(outline));
  addEventListener('scroll', follow, { passive: true });
  addEventListener('resize', later);
  document.fonts?.addEventListener?.('loadingdone', later);
  new ResizeObserver(later).observe(document.documentElement);

  function flash(added) {
    const list = [];
    for (const el of added) {
      if (!el.isConnected || list.length >= FLASH) continue;
      list.push(...boxes(el, false));
    }
    const layer = document.createElement('div');
    place(layer, list.slice(0, FLASH));
    freshDoc.appendChild(layer);
    setTimeout(() => layer.remove(), 1800);
  }
  // Keeps the newest element in view as the page grows past the frame.
  function reveal(added) {
    let bottom = 0;
    for (const el of added) {
      if (!el.isConnected || !document.body.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.height) bottom = Math.max(bottom, Math.min(r.bottom, r.top + innerHeight * 0.6) + scrollY);
    }
    if (bottom > scrollY + innerHeight - 24)
      scrollTo({ top: bottom - innerHeight * 0.72, behavior: 'smooth' });
  }

  function render(html, tint) {
    if (tint) host.style.setProperty('--t', tint);
    const next = parser.parseFromString(html, 'text/html');
    const added = [];
    morph(document.head, next.head, []);
    morph(document.body, next.body, added);
    attrs(document.documentElement, next.documentElement);
    if (!host.isConnected) document.documentElement.append(quiet, host);
    const shown = !!(document.body.innerText.trim() || document.body.querySelector('img,svg,video,canvas'));
    if (shown) {
      outline();
      // The first sight of the page flashes everything already there.
      flash(painted ? added : [...document.body.children]);
      reveal(added);
      painted = true;
    }
    parent.postMessage({ facetLive: { shown } }, '*');
  }
  addEventListener('message', (e) => {
    if (e.source !== parent || typeof e.data?.facetDraft !== 'string') return;
    try {
      render(e.data.facetDraft, e.data.tint);
    } catch (err) {
      console.warn('Live preview', err);
    }
  });
})();
<\/script></body></html>`;

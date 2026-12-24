/* Custom nodes: a small tool of the person's own, written by the agent as one
   HTML page (Code format `custom`, server/code.js CUSTOM_SYSTEM) and run live
   on its canvas tile (CustomNode.jsx). The page talks to the canvas through
   `window.fil`, which nodeDoc puts in before anything of its own:

   - fil.ready: a promise of fil, once the canvas has said what it holds.
   - fil.state: what the node keeps, as JSON (at most STATE_MAX characters),
     saved on its canvas item; fil.setState(next) changes it (next may be a
     function of the state).
   - fil.inputs: the nodes wired into it, each { id, name, kind, text, url,
     mime }: words whole, files by their links.
   - fil.output(value): what it gives the nodes it's wired into: words, or
     { text, data }.
   - fil.theme: { mode, vars }: the studio's light or dark colours, set on
     the page too, as --fil-* variables and <html data-mode>.
   - fil.resize(height): its tile's height; without, its <meta
     name="fil:node"> says (height=auto follows the page's own height).
   - fil.on('state' | 'inputs' | 'theme', fn): told when one changes.

   Escape that the page leaves alone goes to the studio, as it would
   anywhere else in it.

   The page has no way out: its content security policy (nodeCsp) lets in
   scripts and styles from three package hosts and Google Fonts, pictures and
   sounds from the studio's own files and data: URLs, and nothing it could send
   the canvas's content anywhere with (no fetch beyond those CDNs, no frames,
   and forms that send nowhere: a page handles their submit itself). Its frame
   is sandboxed without the studio's origin, as every page preview is.

   Plain functions on text, for the browser and the server alike. */

export const CUSTOM_MIME = 'text/vnd.fil.custom+html';
export const isCustomAsset = (a) =>
  a?.kind === 'code' && a.mime_type === CUSTOM_MIME;
// The meta a Custom node's page carries, which marks it as one.
const NODE_META = /<meta\b[^>]*\bname\s*=\s*["']fil:node["'][^>]*>/i;
/** Whether page `html` is a Custom node's. */
export const isCustomText = (html) => NODE_META.test(String(html ?? ''));
// What a node keeps and what it gives, at most, as JSON: a canvas item holds
// both, with the rest of the node.
export const STATE_MAX = 8000;
export const OUT_MAX = 4000;
// Its tile, in CSS pixels: how wide a new one is, and how tall without a
// height of its own.
export const NODE_W = 360;
export const NODE_H = 280;
export const H_MIN = 48;
export const H_MAX = 1600;
// What a wired node's words are cut to, for its page.
const INPUT_TEXT = 20000;

const clamp = (v, lo, hi) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null;
const decode = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
/** The value of attribute `name` in tag `tag`, or null. */
const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(
    tag,
  );
  return m ? decode(m[1] ?? m[2]) : null;
};
/** What a Custom node's page says of itself: its name (its <title>), its
    tile's width and height (<meta name="fil:node" content="width=360,
    height=280">, height "auto" to follow the page), and what goes in and
    comes out (<meta name="fil:inputs" content="text, image">, fil:output),
    for people and agents to wire it by. */
export function readContract(html) {
  const s = String(html ?? '');
  const meta = (name) => {
    const m = new RegExp(
      `<meta\\b[^>]*\\bname\\s*=\\s*["']fil:${name}["'][^>]*>`,
      'i',
    ).exec(s);
    return m ? attr(m[0], 'content') || '' : null;
  };
  const node = meta('node') || '';
  const num = (k) => {
    const m = new RegExp(`\\b${k}\\s*=\\s*(\\d+)`, 'i').exec(node);
    return m ? Number(m[1]) : NaN;
  };
  const list = (v) =>
    (v || '')
      .split(',')
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 8);
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i
    .exec(s)?.[1]
    ?.replace(/\s+/g, ' ')
    .trim();
  return {
    name: title ? decode(title).slice(0, 80) : null,
    width: clamp(num('width'), 200, 1200),
    height: /\bheight\s*=\s*auto\b/i.test(node)
      ? 'auto'
      : clamp(num('height'), H_MIN, H_MAX),
    inputs: list(meta('inputs')),
    output: list(meta('output')),
  };
}
/** What a Custom node's file is called: its page's title. */
export const customName = (html) => readContract(html).name || 'Custom node';
/** Page `html` marked as a Custom node's: its fil:node meta, at the
    default size when it has none. */
export function withNodeMeta(html) {
  const s = String(html ?? '');
  if (isCustomText(s)) return s;
  const meta = `<meta name="fil:node" content="width=${NODE_W}, height=${NODE_H}">`;
  const head = /<head\b[^>]*>/i.exec(s);
  return head
    ? s.slice(0, head.index + head[0].length) +
        meta +
        s.slice(head.index + head[0].length)
    : meta + s;
}

/** `v` as it can be kept: plain JSON (words, numbers, true and false,
    lists and objects), or undefined when it isn't JSON or is longer than
    `max` characters written out. */
export function keepable(v, max) {
  let text;
  try {
    text = JSON.stringify(v === undefined ? null : v);
  } catch {
    return undefined;
  }
  if (text === undefined || text.length > max) return undefined;
  return JSON.parse(text);
}
/** What a node gives (fil.output): { text, data }, from words or such an
    object; undefined when it's too long to keep. */
export function keptOutput(v) {
  if (v == null) return null;
  const out =
    typeof v === 'string'
      ? { text: v }
      : typeof v === 'object' && !Array.isArray(v)
        ? {
            ...(typeof v.text === 'string' ? { text: v.text } : {}),
            ...(v.data !== undefined ? { data: v.data } : {}),
          }
        : { data: v };
  return keepable(out, OUT_MAX);
}
/** A node's output as words, for the nodes it feeds: its text, else its
    data written out. */
export const outputText = (out) =>
  typeof out?.text === 'string'
    ? out.text
    : out?.data !== undefined
      ? JSON.stringify(out.data)
      : '';

/** One node wired into a Custom node, as its page reads it: { id, name,
    kind, text } for words (a prompt, a document, a Custom node's output,
    with its `data`), with `url` and `mime` for a file. */
export function inputOf({ id, name, kind, text, data, url, mime }) {
  return {
    id,
    name: name || '',
    kind,
    ...(typeof text === 'string' ? { text: text.slice(0, INPUT_TEXT) } : {}),
    ...(data !== undefined ? { data } : {}),
    ...(url ? { url, mime: mime || '' } : {}),
  };
}

// Where a page's libraries come from (as Fil's other pages load theirs).
const CDNS = [
  'https://cdn.jsdelivr.net',
  'https://unpkg.com',
  'https://cdnjs.cloudflare.com',
];
/** A Custom node page's content security policy: `hosts` are the
    addresses its files come from (the studio's own links, and Storage they
    lead to). */
export function nodeCsp(hosts = []) {
  const files = [
    'data:',
    'blob:',
    ...hosts.filter((h) => /^https?:\/\/[\w.:-]+$/.test(h)),
  ].join(' ');
  const cdns = CDNS.join(' ');
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' blob: ${cdns}`,
    `style-src 'unsafe-inline' https://fonts.googleapis.com ${cdns}`,
    `font-src data: https://fonts.gstatic.com ${cdns}`,
    `img-src ${files}`,
    `media-src ${files}`,
    `connect-src data: blob: ${cdns}`,
    'worker-src blob:',
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

// Runs in the page's frame before its own scripts: `key` names this frame's
// messages. Written for any browser the page runs in, without modules.
function bridge(key) {
  var heard = { state: [], inputs: [], theme: [] };
  var done;
  var fixed = null;
  var auto = false;
  var last = 0;
  var send = function (type, value) {
    parent.postMessage({ filNode: key, type: type, value: value }, '*');
  };
  var tell = function (type) {
    heard[type].slice().forEach(function (fn) {
      try {
        fn(fil[type], fil);
      } catch (e) {
        report(e);
      }
    });
  };
  var report = function (e) {
    send('error', String((e && e.message) || e).slice(0, 300));
  };
  var paint = function (theme) {
    var root = document.documentElement;
    if (!theme || !root) return;
    root.setAttribute('data-mode', theme.mode);
    root.style.colorScheme = theme.mode;
    for (var k in theme.vars)
      root.style.setProperty('--fil-' + k, theme.vars[k]);
  };
  var size = function () {
    var b = document.body;
    if (!fixed && !(auto && b)) return;
    var h = fixed;
    if (!h) {
      var cs = getComputedStyle(b);
      h = Math.ceil(
        b.getBoundingClientRect().height +
          parseFloat(cs.marginTop) +
          parseFloat(cs.marginBottom),
      );
    }
    if (h && h !== last) {
      last = h;
      send('size', h);
    }
  };
  var fil = {
    state: null,
    inputs: [],
    theme: null,
    editable: false,
    node: null,
    ready: new Promise(function (r) {
      done = r;
    }),
    setState: function (next) {
      var v = typeof next === 'function' ? next(fil.state) : next;
      try {
        v = JSON.parse(JSON.stringify(v === undefined ? null : v));
      } catch (e) {
        throw new Error(
          'fil.setState keeps JSON: words, numbers, lists and objects.',
        );
      }
      fil.state = v;
      send('state', v);
      tell('state');
      return v;
    },
    output: function (value) {
      send('output', value === undefined ? null : value);
    },
    resize: function (h) {
      fixed = h == null ? null : Math.round(Number(h)) || null;
      size();
    },
    on: function (type, fn) {
      if (!heard[type] || typeof fn !== 'function') return function () {};
      heard[type].push(fn);
      return function () {
        heard[type] = heard[type].filter(function (f) {
          return f !== fn;
        });
      };
    },
  };
  window.fil = fil;
  addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parent || !m || m.filNode !== key) return;
    if (m.type === 'init') {
      fil.state = m.state === undefined ? null : m.state;
      fil.inputs = m.inputs || [];
      fil.theme = m.theme || null;
      fil.editable = !!m.editable;
      fil.node = m.node || null;
      auto = !!m.auto;
      paint(fil.theme);
      size();
      done(fil);
      return;
    }
    if (!heard[m.type]) return;
    fil[m.type] = m.value;
    if (m.type === 'theme') paint(m.value);
    tell(m.type);
  });
  addEventListener('error', function (e) {
    report(e.error || e.message);
  });
  addEventListener('unhandledrejection', function (e) {
    report(e.reason);
  });
  // Escape the page doesn't use is the studio's (closing the full view,
  // leaving the node), as it is everywhere else.
  addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !e.defaultPrevented) send('escape');
  });
  addEventListener('DOMContentLoaded', function () {
    if (typeof ResizeObserver === 'function')
      new ResizeObserver(size).observe(document.body);
    size();
  });
  send('hello');
}
const BRIDGE = `(${bridge.toString()})`;

/** Page `html` as its frame runs it: its content security policy and the
    bridge (`key` names its messages) first, before anything of its own,
    after a doctype that keeps it out of quirks mode. */
export function nodeDoc(html, { key = '', hosts = [] } = {}) {
  const s = String(html ?? '');
  const first =
    `<meta http-equiv="Content-Security-Policy" content="${nodeCsp(hosts)}">` +
    `<script data-fil-node>${BRIDGE}(${JSON.stringify(String(key)).replace(/</g, '\\u003c')});</script>`;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(s);
  return doctype
    ? s.slice(0, doctype[0].length) + first + s.slice(doctype[0].length)
    : '<!doctype html>' + first + s;
}

// The studio's colours a page is given (studio.css), as --fil-<name>.
export const THEME_VARS = [
  'bg',
  'surface',
  'surface-2',
  'line',
  'line-2',
  'fg',
  'fg-2',
  'fg-3',
  'accent',
  'accent-ink',
  'ok',
  'warn',
  'bad',
];

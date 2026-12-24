import { designOps } from './ops.js';
import { parseSheet, buildSheet, designClass } from './cssValues.js';
import {
  openDoc,
  run,
  serialize,
  nameOf,
  headExtras,
  setHeadExtras,
} from './designDoc.js';

/* A newer version of the file open in the Design tab, saved elsewhere (another
   tab, the agent, the MCP, a design system's update), brought into the copy
   here as ordinary changes (ops.js): nothing reloads, the selection and undo
   stay, and edits not saved yet stay on top of it. Saving goes on from that
   newer version, so no work drops out of the file.

   Three copies are compared: the version this copy last matched (`base`), this
   copy, and the new version (`next`). What the new version changed from base
   comes across, a property, an attribute, a run of words or a layer's place at
   a time, unless this copy changed the same thing: the change made here is the
   later one, so it stays. A layer someone deleted goes, with what was changed
   in it here (reported in `lost`).

   Ids (data-fil-id) only mean something inside one copy, so the new version's
   elements are first lined up with base's and take their ids (rekey). */

const O = designOps();
const ID = O.ID;
const SHEET = 'style[data-fil-design]';
const SCENE = /^(script)$/i;
const isScene = (el) =>
  SCENE.test(el.localName) &&
  (el.hasAttribute('data-fil-scene') ||
    el.hasAttribute('data-fil-scene-apply'));
const isSheet = (el) =>
  el.localName === 'style' && el.hasAttribute('data-fil-design');
// Attributes that are lists of words: merged word by word.
const WORDS = new Set(['class', 'data-fil-o']);
// Where every space counts.
const RAW = /^(pre|textarea|script|style)$/i;
const isSpace = (n) => n?.nodeType === 3 && /^\s*$/.test(n.data);

function hash(s) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}

/* ---------- reading an element ---------- */

const tidy = (s) => s.replace(/\s+/g, ' ').trim();
const wordsOf = (v) =>
  String(v || '')
    .split(/\s+/)
    .filter(Boolean);
const styleOf = (el) => {
  const out = new Map();
  const st = el.style;
  if (st && typeof st.getPropertyValue === 'function' && st.length != null)
    for (let i = 0; i < st.length; i++) {
      const p = st[i];
      out.set(
        p,
        st.getPropertyValue(p) +
          (st.getPropertyPriority?.(p) === 'important' ? ' !important' : ''),
      );
    }
  return out;
};
const styleKey = (el) => {
  const m = styleOf(el);
  return m.size
    ? [...m]
        .map(([k, v]) => k + ':' + v)
        .sort()
        .join(';')
    : tidy(el.getAttribute('style') || '');
};
/** The words and notes directly in `el`, around its children. */
function ownText(el) {
  let s = '';
  const raw = RAW.test(el.localName);
  for (const n of el.childNodes) {
    if (n.nodeType === 1) s += '\u0001';
    else if (n.nodeType === 3) s += raw ? n.data : n.data.replace(/\s+/g, ' ');
    else if (n.nodeType === 8) s += '\u0002' + n.data;
  }
  if (raw) return s;
  // (How many children it has isn't its words.)
  s = s
    .replace(/ ?\u0001 ?/g, '\u0001')
    .replace(/\u0001+/g, '\u0001')
    .trim();
  return /[^\u0001]/.test(s) ? s : '';
}
/** What `el` looks like with everything in it, whatever its id, as a short
    string, kept in `memo`. */
function looks(el, memo) {
  let got = memo.get(el);
  if (got) return got;
  const attrs = [];
  for (const a of el.attributes) {
    if (a.name === ID) continue;
    attrs.push(
      a.name +
        '=' +
        (a.name === 'style'
          ? styleKey(el)
          : WORDS.has(a.name)
            ? wordsOf(a.value).sort().join(' ')
            : a.value),
    );
  }
  let inner = '';
  const raw = RAW.test(el.localName);
  for (const n of el.childNodes) {
    if (n.nodeType === 1) {
      if (!isScene(n) && !isSheet(n)) inner += '<' + looks(n, memo) + '>';
    } else if (n.nodeType === 3) {
      const t = raw ? n.data : tidy(n.data);
      if (t) inner += t;
    } else if (n.nodeType === 8) inner += '<!--' + n.data;
  }
  got = hash(el.localName + '\n' + attrs.sort().join('\n') + '\n' + inner);
  memo.set(el, got);
  return got;
}
const layersIn = (el) =>
  [...el.children].filter((c) => !isScene(c) && !isSheet(c));
const index = (doc) => {
  const out = new Map();
  for (const el of [
    doc.documentElement,
    ...doc.querySelectorAll('[' + ID + ']'),
  ]) {
    const id = el.getAttribute(ID);
    if (id && !out.has(id)) out.set(id, el);
  }
  return out;
};

/* ---------- lining up two copies ---------- */

// The longest run of pairs that agree, in order. Long lists go through in one
// pass, which finds fewer but never takes long.
function inOrder(A, B, same) {
  if (A.length * B.length > 90000) {
    const out = [];
    let j = 0;
    for (let i = 0; i < A.length; i++)
      for (let k = j; k < B.length; k++)
        if (same(A[i], B[k])) {
          out.push([i, k]);
          j = k + 1;
          break;
        }
    return out;
  }
  const w = B.length + 1;
  const t = new Uint16Array((A.length + 1) * w);
  for (let i = A.length - 1; i >= 0; i--)
    for (let j = B.length - 1; j >= 0; j--)
      t[i * w + j] = same(A[i], B[j])
        ? t[(i + 1) * w + j + 1] + 1
        : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out = [];
  for (let i = 0, j = 0; i < A.length && j < B.length; ) {
    if (same(A[i], B[j]) && t[i * w + j] === t[(i + 1) * w + j + 1] + 1)
      out.push([i++, j++]);
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
    else j++;
  }
  return out;
}
// What says two elements are the same one, changed: its id, the studio's own
// names for it, else its tag and classes (not a Tablet or Phone class, which
// come and go).
const keyOf = (el) => {
  const id = el.getAttribute('id');
  if (id) return el.localName + '#' + id;
  const named = [
    'data-fil-part',
    'data-fil-main',
    'data-fil-component',
    'data-fil-css',
    'data-fil-tokens',
    'name',
    'property',
    'rel',
  ]
    .map((n) => (el.hasAttribute(n) ? n + '=' + el.getAttribute(n) : ''))
    .join('');
  const cls = wordsOf(el.getAttribute('class'))
    .filter((c) => !c.startsWith('fd-'))
    .sort()
    .join('.');
  return el.localName + '.' + cls + '.' + named;
};
const wordSet = (el) =>
  new Set(
    tidy(el.textContent || '')
      .toLowerCase()
      .split(' ')
      .filter(Boolean)
      .slice(0, 80),
  );
function alike(a, b) {
  if (a.localName !== b.localName) return false;
  const wa = wordSet(a),
    wb = wordSet(b);
  if (wa.size && wb.size) {
    let both = 0;
    for (const w of wa) if (wb.has(w)) both++;
    if (both / Math.max(wa.size, wb.size) >= 0.4) return true;
  } else if (!wa.size && !wb.size && a.children.length === b.children.length)
    return true;
  const ca = wordsOf(a.getAttribute('class')).filter(
      (c) => !c.startsWith('fd-'),
    ),
    cb = new Set(
      wordsOf(b.getAttribute('class')).filter((c) => !c.startsWith('fd-')),
    );
  return (
    ca.length > 0 &&
    ca.filter((c) => cb.has(c)).length / Math.max(ca.length, cb.size) >= 0.5
  );
}

/** Gives the elements of document `to` the ids of the ones they are in
    document `from`, and `fresh()` ones to those it has anew (those with no id,
    as a head's scripts, stay so). Returns nothing: `to` is changed. */
export function rekey(from, to, fresh) {
  const memoA = new WeakMap(),
    memoB = new WeakMap();
  const of = new Map();
  const taken = new Set();
  const look = (a) => looks(a, memoA);
  const lookB = (b) => looks(b, memoB);
  const same = (a, b) => {
    if (taken.has(a)) return;
    of.set(b, a);
    taken.add(a);
    const A = layersIn(a),
      B = layersIn(b);
    for (let i = 0; i < A.length && i < B.length; i++) same(A[i], B[i]);
  };
  const pair = (a, b) => {
    if (taken.has(a)) return;
    of.set(b, a);
    taken.add(a);
    alignKids(a, b);
  };
  const take = (a, b) => (look(a) === lookB(b) ? same(a, b) : pair(a, b));
  // What's left between two lined-up neighbours: by name, then by likeness,
  // and when one of each is left, those.
  function gap(A, B) {
    if (!A.length || !B.length) return;
    let ai = 0,
      bi = 0;
    for (const [i, j] of inOrder(A, B, (a, b) => keyOf(a) === keyOf(b))) {
      rest(A.slice(ai, i), B.slice(bi, j));
      take(A[i], B[j]);
      ai = i + 1;
      bi = j + 1;
    }
    rest(A.slice(ai), B.slice(bi));
  }
  function rest(A, B) {
    if (!A.length || !B.length) return;
    if (A.length === 1 && B.length === 1) {
      if (A[0].localName === B[0].localName) pair(A[0], B[0]);
      return;
    }
    let j = 0;
    for (const a of A)
      for (let k = j; k < B.length; k++)
        if (alike(a, B[k])) {
          pair(a, B[k]);
          j = k + 1;
          break;
        }
  }
  function alignKids(a, b) {
    const A = layersIn(a),
      B = layersIn(b);
    let i = 0;
    while (i < A.length && i < B.length && look(A[i]) === lookB(B[i])) {
      same(A[i], B[i]);
      i++;
    }
    let ea = A.length,
      eb = B.length;
    while (ea > i && eb > i && look(A[ea - 1]) === lookB(B[eb - 1])) {
      ea--;
      eb--;
      same(A[ea], B[eb]);
    }
    const midA = A.slice(i, ea),
      midB = B.slice(i, eb);
    let ai = 0,
      bi = 0;
    for (const [x, y] of inOrder(midA, midB, (p, q) => look(p) === lookB(q))) {
      gap(midA.slice(ai, x), midB.slice(bi, y));
      same(midA[x], midB[y]);
      ai = x + 1;
      bi = y + 1;
    }
    gap(midA.slice(ai), midB.slice(bi));
  }
  pair(from.documentElement, to.documentElement);
  // Layers that went somewhere else (grouped into a new frame, say): the same
  // look, or the same id attribute, anywhere among what's left.
  const left = new Map();
  const leftNamed = new Map();
  const worth = (el) =>
    !isSheet(el) &&
    !isScene(el) &&
    (el.hasAttribute('id') ||
      el.children.length > 0 ||
      tidy(el.textContent || '').length > 0 ||
      el.hasAttribute('src') ||
      el.hasAttribute('href'));
  for (const a of from.querySelectorAll('*')) {
    if (taken.has(a) || !worth(a)) continue;
    const k = look(a);
    if (!left.has(k)) left.set(k, []);
    left.get(k).push(a);
    if (a.hasAttribute('id'))
      leftNamed.set(a.localName + '#' + a.getAttribute('id'), a);
  }
  for (const b of to.querySelectorAll('*')) {
    if (of.has(b) || !worth(b)) continue;
    const list = (left.get(lookB(b)) || []).filter((a) => !taken.has(a));
    if (list.length) same(list[0], b);
    else if (b.hasAttribute('id')) {
      const a = leftNamed.get(b.localName + '#' + b.getAttribute('id'));
      if (a && !taken.has(a)) pair(a, b);
    }
  }
  for (const el of [to.documentElement, ...to.querySelectorAll('*')]) {
    const a = of.get(el);
    const id = a?.getAttribute(ID);
    if (id) el.setAttribute(ID, id);
    else if (a && !el.hasAttribute(ID)) continue;
    else if (el.hasAttribute(ID)) el.setAttribute(ID, fresh());
  }
}

/* ---------- the design sheet and variables ---------- */

/** The Tablet and Phone rules of `base`, `mine` and `next` together, a
    property at a time, mine first. `renamed` maps a class of next's to the one
    the same layer has here. */
function mergedSheet(base, mine, next, renamed) {
  const b = parseSheet(base),
    m = parseSheet(mine),
    n = parseSheet(next);
  for (const part of Object.keys(n)) {
    for (const [cls, rule] of Object.entries(n[part])) {
      const to = renamed.get(cls) || cls;
      const was = b[part]?.[cls] || {};
      const here = (m[part][to] ||= {});
      const had = b[part]?.[to] || {};
      for (const [p, v] of Object.entries(rule))
        if (v !== was[p] && (here[p] === undefined || here[p] === had[p]))
          here[p] = v;
      for (const p of Object.keys(was))
        if (!(p in rule) && here[p] === was[p]) delete here[p];
    }
    for (const [cls, rule] of Object.entries(b[part])) {
      if (n[part][cls]) continue;
      const here = m[part][cls];
      if (here)
        for (const p of Object.keys(rule))
          if (here[p] === rule[p]) delete here[p];
    }
  }
  return buildSheet(m);
}
const VAR = /^([ \t]*)(--[\w-]+)[ \t]*:[ \t]*([^;]*);.*$/gm;
const varsOf = (s) => {
  const out = new Map();
  for (const m of String(s).matchAll(VAR)) out.set(m[2], m[0]);
  return out;
};
/** Variables' text changed both here and there: `mine` with the ones only
    `next` changed from `base`. Null when it isn't a list of variables. */
function mergedVars(base, mine, next) {
  const b = varsOf(base),
    m = varsOf(mine),
    n = varsOf(next);
  if (!b.size || !m.size || !n.size) return null;
  let out = mine;
  for (const [name, line] of n) {
    if (line === b.get(name)) continue;
    if (m.get(name) === b.get(name)) {
      if (m.has(name)) out = out.replace(m.get(name), line);
      else out = out.replace(/\}\s*$/, (end) => line + '\n' + end);
    }
  }
  for (const [name, line] of b)
    if (!n.has(name) && m.get(name) === line)
      out = out.replace(line + '\n', '');
  return out;
}

/* ---------- three copies ---------- */

/** The changes that bring `next` (an opened document) into `d` (the one open
    here), given `base`, { owner, doc, scene }: what the file was when `owner`
    last matched it. `next`'s ids become ones `d` understands, so afterwards
    `next` can stand as the new base. Returns { ops, head, scene, refresh,
    lost, gone, theirs, clean, exact }: `ops` to run; `head`, the page's head scripts
    and such as markup, when they change; `scene`, its 3D changes as a whole,
    when they do; `refresh`, when a frame must load the page again to show them
    (scripts); `lost`, the names of layers changes made here went with;
    `theirs`, how many of next's changes gave way to changes made here; `clean`,
    nothing here differed from base; `exact`, the changes make `d` the same as
    `next`. Changes nothing but `next`. */
export function mergeIn(d, base, next) {
  const M = d.doc;
  let B = base.doc;
  // This copy has been replaced since (an unsaved whole document): its ids
  // aren't base's.
  if (base.owner !== d) {
    B = B.cloneNode(true);
    rekey(M, B, d.next);
  }
  const N = next.doc;
  rekey(B, N, d.next);
  const memoB = new WeakMap(),
    memoM = new WeakMap(),
    memoN = new WeakMap();
  const bx = index(B),
    mx = index(M),
    nx = index(N);
  const css = (doc) => doc.querySelector(SHEET)?.textContent || '';
  const clean =
    looks(M.documentElement, memoM) === looks(B.documentElement, memoB) &&
    css(M) === css(B);
  // The copy the changes are tried on, in order, so each sees the ones before.
  const W = M.cloneNode(true);
  const wx = index(W);
  const here = (id) => {
    let e = wx.get(id);
    if (!e || !e.isConnected) {
      e = O.byId(W, id);
      if (e) wx.set(id, e);
      else wx.delete(id);
    }
    return e || null;
  };
  const ops = [];
  let refresh = false;
  let theirs = 0;
  const lost = [];
  // (Their ids here, for putting them back: DesignEditor's Bring it back.)
  const gone = [];
  const emit = (op) => {
    if (O.apply(W, op)) ops.push(op);
  };
  const script = (s) => /<script[\s>]/i.test(s);
  const parentId = (el) => el?.parentElement?.getAttribute(ID) || null;

  /* Places: from the top, right to left in each parent, so what a layer goes
     before is already where it belongs. */
  const stableIn = (ids, order) => {
    // The longest run of `ids` in `order`'s order: those that stayed.
    const at = new Map(order.map((x, i) => [x, i]));
    const seq = ids.filter((x) => at.has(x));
    const tails = [],
      prev = new Map();
    for (const x of seq) {
      let lo = 0,
        hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (at.get(tails[mid]) < at.get(x)) lo = mid + 1;
        else hi = mid;
      }
      if (lo) prev.set(x, tails[lo - 1]);
      tails[lo] = x;
    }
    const out = new Set();
    for (let x = tails.at(-1); x; x = prev.get(x)) out.add(x);
    return out;
  };
  const shell = (el) => {
    const copy = el.cloneNode(true);
    for (const e of [...copy.querySelectorAll('[' + ID + ']')])
      if (bx.has(e.getAttribute(ID))) e.remove();
    return copy.outerHTML;
  };
  function place(np) {
    const id = np.getAttribute(ID);
    const wp = id && here(id);
    if (!wp) return;
    const bp = bx.get(id);
    if (bp && looks(bp, memoB) === looks(np, memoN)) return;
    const nk = layersIn(np).filter((c) => c.getAttribute(ID));
    const order = bp ? layersIn(bp).map((c) => c.getAttribute(ID)) : [];
    const stable = stableIn(
      nk.map((c) => c.getAttribute(ID)),
      order,
    );
    let before = null;
    for (let i = nk.length - 1; i >= 0; i--) {
      const c = nk[i],
        cid = c.getAttribute(ID);
      const wc = here(cid);
      if (!bx.has(cid)) {
        if (!wc) {
          const h = shell(c);
          if (script(h)) refresh = true;
          const ws = isSpace(c.previousSibling) ? c.previousSibling.data : '';
          emit({ t: 'insert', parent: id, before, h, ws });
        }
        before = cid;
      } else if (stable.has(cid)) {
        if (wc?.parentNode === wp) before = cid;
      } else if (wc) {
        // They moved it here; moved here too, it stays where it went.
        if (parentId(mx.get(cid)) === parentId(bx.get(cid)))
          emit({ t: 'move', id: cid, parent: id, before });
        else theirs++;
        if (here(cid)?.parentNode === wp) before = cid;
      }
    }
    for (const c of nk) place(c);
  }
  place(N.documentElement);

  /* What they took out goes, once what stays has moved out of it. */
  for (const [id, b] of bx) {
    if (nx.has(id) || isSheet(b) || isScene(b)) continue;
    const m = mx.get(id);
    if (
      m &&
      parentId(b) &&
      nx.has(parentId(b)) &&
      looks(m, memoM) !== looks(b, memoB)
    ) {
      lost.push(nameOf(m) || m.localName);
      gone.push(id);
    }
    if (here(id)) emit({ t: 'remove', id, ws: true });
  }

  /* Attributes, styles and words. */
  const fdRenamed = new Map();
  function mergeAttrs(id, b, m, n) {
    const names = new Set();
    for (const a of b.attributes) names.add(a.name);
    for (const a of n.attributes) names.add(a.name);
    for (const name of names) {
      if (name === ID || name === 'style') continue;
      const vb = b.getAttribute(name),
        vn = n.getAttribute(name),
        vm = m.getAttribute(name);
      if (vb === vn) continue;
      if (WORDS.has(name)) {
        const wb = wordsOf(vb),
          wn = wordsOf(vn);
        let out = wordsOf(vm);
        const fb = name === 'class' && designClass(vb || ''),
          fm = name === 'class' && designClass(vm || ''),
          fn = name === 'class' && designClass(vn || '');
        // Each gave the layer a Tablet or Phone class of their own: one
        // class, with both their rules.
        const both = fn && fm && fn !== fm && fm !== fb && fn !== fb;
        if (both) fdRenamed.set(fn, fm);
        for (const w of wb)
          if (!wn.includes(w)) out = out.filter((x) => x !== w);
        for (const w of wn)
          if (!wb.includes(w) && !out.includes(w) && !(both && w === fn))
            out.push(w);
        const v = out.join(' ');
        if (v !== (vm || '') && (v || vm != null))
          emit({ t: 'attr', id, n: name, v: v || null });
      } else if (vm === vb) emit({ t: 'attr', id, n: name, v: vn });
      else if (vm !== vn) theirs++;
    }
    if (
      b.getAttribute('style') !== n.getAttribute('style') &&
      styleKey(b) !== styleKey(n)
    ) {
      const sb = styleOf(b),
        sn = styleOf(n),
        sm = styleOf(m);
      if (!sb.size && !sn.size) {
        if (m.getAttribute('style') === b.getAttribute('style'))
          emit({ t: 'attr', id, n: 'style', v: n.getAttribute('style') });
        else theirs++;
      } else
        for (const p of new Set([...sb.keys(), ...sn.keys()])) {
          const vb = sb.get(p) ?? null,
            vn = sn.get(p) ?? null;
          if (vb === vn) continue;
          const vm = sm.get(p) ?? null;
          if (vm === vn) continue;
          if (vm !== vb) {
            theirs++;
            continue;
          }
          const imp = !!vn && vn.endsWith(' !important');
          emit({
            t: 'style',
            id,
            p,
            v: vn ? vn.replace(/ !important$/, '') : '',
            imp,
          });
        }
    }
  }
  function mergeWords(id, b, m, n) {
    const tb = ownText(b),
      tn = ownText(n);
    if (tb === tn) return;
    const tm = ownText(m);
    if (tm === tn) return;
    if (script(n.outerHTML)) refresh = true;
    if (tm !== tb) {
      // Changed here too. Variables can go one by one.
      const v =
        n.localName === 'style' &&
        mergedVars(b.textContent, m.textContent, n.textContent);
      if (v && v !== m.textContent) emit({ t: 'html', id, h: v });
      else if (!v) theirs++;
      return;
    }
    // What's in it, as they have it: only if nothing in it was changed here
    // and nothing in theirs is still somewhere else here.
    const inner = [...b.children].some((c) => {
      const mc = mx.get(c.getAttribute(ID));
      return !mc || looks(mc, memoM) !== looks(c, memoB);
    });
    const w = here(id);
    const away = [...n.querySelectorAll('[' + ID + ']')].some((e) => {
      const at = here(e.getAttribute(ID));
      return at && !w.contains(at);
    });
    const mine = [...m.children].some((c) => !bx.has(c.getAttribute(ID)));
    if (inner || away || mine) {
      theirs++;
      return;
    }
    emit({ t: 'html', id, h: n.innerHTML });
  }
  function merge(n) {
    const id = n.getAttribute(ID);
    const b = id && bx.get(id);
    if (b && looks(b, memoB) === looks(n, memoN)) return;
    const m = id && mx.get(id);
    if (b && !m) {
      // Taken out here: that stands.
      theirs++;
      return;
    }
    if (b && m && here(id)) {
      mergeAttrs(id, b, m, n);
      mergeWords(id, b, m, n);
    }
    for (const c of layersIn(n)) merge(c);
  }
  merge(N.documentElement);

  /* The Tablet and Phone rules. */
  const sb = css(B),
    sm = css(M),
    sn = css(N);
  if (sn !== sb && sm !== sn) {
    const out = sm === sb ? sn : mergedSheet(sb, sm, sn, fdRenamed);
    if (out !== sm) emit({ t: 'sheet', css: out });
  }

  /* What the studio can't name in a head (its scripts, say). */
  const hb = headExtras(B),
    hm = headExtras(M),
    hn = headExtras(N);
  let head = null;
  if (hb.join('\n') !== hn.join('\n') && hm.join('\n') !== hn.join('\n')) {
    if (hm.join('\n') === hb.join('\n')) {
      head = hn;
      refresh = true;
      setHeadExtras(W, hn);
    } else theirs++;
  }

  /* Its 3D changes, kept as a whole beside the file. */
  let scene = null;
  const was = base.scene || {},
    now = next.scene || {},
    mineScene = d.scene || {};
  if (JSON.stringify(was) !== JSON.stringify(now)) {
    const out = structuredClone(mineScene);
    for (const path of new Set([...Object.keys(was), ...Object.keys(now)])) {
      const a = was[path] || {},
        z = now[path] || {},
        h = out[path] || {};
      const merged = { ...h };
      for (const p of new Set([...Object.keys(a), ...Object.keys(z)])) {
        if (
          JSON.stringify(a[p]) === JSON.stringify(z[p]) ||
          JSON.stringify(h[p]) !== JSON.stringify(a[p])
        )
          continue;
        if (p in z) merged[p] = z[p];
        else delete merged[p];
      }
      if (Object.keys(merged).length) out[path] = merged;
      else delete out[path];
    }
    if (JSON.stringify(out) !== JSON.stringify(mineScene)) {
      scene = out;
      refresh = true;
    }
  }

  const memoW = new WeakMap(),
    memoN2 = new WeakMap();
  const exact =
    clean &&
    looks(W.documentElement, memoW) === looks(N.documentElement, memoN2) &&
    css(W) === css(N);
  return { ops, head, scene, refresh, lost, gone, theirs, clean, exact };
}

/** Makes merge `m` (mergeIn's) on `d`. Returns what ran, for the frame. */
export function applyMerge(d, m) {
  const { done } = run(d, m.ops);
  if (m.head) setHeadExtras(d.doc, m.head);
  if (m.scene) d.scene = m.scene;
  if (m.head || m.scene) d.version++;
  return done;
}

/** Merge `m` as ops alone, for the live edits' log. */
export const opsOfMerge = (m) => [
  ...m.ops,
  ...(m.head ? [{ t: 'head', list: m.head }] : []),
  ...(m.scene ? [{ t: 'scene', scene: m.scene }] : []),
];

/** A short string for how file `d` looks, whatever its ids: two copies holding
    the same file have the same one. */
export function fileLook(d) {
  return (
    looks(d.doc.documentElement, new WeakMap()) +
    ':' +
    (d.doc.querySelector(SHEET)?.textContent || '').length
  );
}

/** What `base` is for a copy that matches file `d` now: taken before it can
    change again. */
export const baseOf = (d) => ({
  owner: d,
  doc: d.doc.cloneNode(true),
  scene: structuredClone(d.scene || {}),
});

/** Three whole files of `kind` merged, for a version made away from any open
    copy (the agent's edit, with what was saved while it worked): `ours`, with
    what `theirs` changed from `baseText`. { text, lost, theirs }. */
export function mergedText(kind, baseText, ours, theirs) {
  const b = openDoc(baseText, kind),
    d = openDoc(ours, kind),
    n = openDoc(theirs, kind);
  const m = mergeIn(d, { owner: null, doc: b.doc, scene: b.scene }, n);
  applyMerge(d, m);
  return { text: serialize(d), lost: m.lost, theirs: m.theirs };
}

/* Libraries, as Figma's: another site's design system, in the same
   workspace, whose components and variables this site's system can take.
   What's taken becomes this system's own, so the site keeps working, and
   downloads as it is, whatever happens to the library:
   - a main brought in is a main of this system, its cell marked with where
     it came from, data-fil-from="<library node>:<its key there>:<its hash
     there then>:<its hash here then>"; its key here is another when this
     system has one of that name already (its classes and the instances it
     holds follow), and the components it holds instances of come with it
   - variables taken from a library are kept, as each was taken, in a
     <meta name="fil-library" data-from="<library node>" content="--name=
     <value> …"> (data-all once it took them all), so a change there is
     known, and one made here too
   A library that has changed since offers an update (libraryChanges): its
   mains taken again, its variables as it has them now, a variable changed
   here kept unless it's asked for. Which libraries a site uses is on its
   system's node (WorkspaceCanvas.jsx), not here.
   Plain functions on text, for the browser and the server alike. */
import {
  componentKey,
  componentsOf,
  fontFaces,
  fontLinks,
  tokensOf,
  withComponent,
  withGuide,
} from '../designSystem.js';
import { bakedMainsOf, mainHash, mainsOf } from './components.js';

/** What a library is called: its site's name, its system's without "system". */
export const libraryName = (name) => {
  const n = String(name || '').trim();
  return (
    n.replace(/\s*(design\s+)?system$/i, '').trim() || n || 'Design system'
  );
};

/** Where a main came from ({node, key, hash, local}), read from its
    data-fil-from, or null. */
export function readFrom(v) {
  const [node, key, hash, local = ''] = String(v || '').split(':');
  return node && /^[\w-]+$/.test(key || '') && /^[0-9a-z]+$/.test(hash || '')
    ? { node, key, hash, local: /^[0-9a-z]+$/.test(local) ? local : '' }
    : null;
}
/** data-fil-from for `f`. */
export const fromValue = (f) =>
  [f.node, f.key, f.hash, f.local].filter((x, i) => i < 3 || x).join(':');

/** The mains of system `text` brought in from a library, by their key here:
    { key, name, node (the library's), from (its key there), hash (its hash
    there when it was taken), local (its hash here then) }. */
export function linkedMains(text) {
  const out = new Map();
  for (const c of componentsOf(text)) {
    const f = readFrom(c.from);
    if (f)
      out.set(c.key, {
        key: c.key,
        name: c.name,
        node: f.node,
        from: f.key,
        hash: f.hash,
        local: f.local,
      });
  }
  return out;
}
/** The key here of library `node`'s main `key`, when it was brought in. */
const linkFor = (text, node, key) =>
  [...linkedMains(text).values()].find((l) => l.node === node && l.from === key)
    ?.key || null;
/** The libraries system `text` has taken anything from, by node. */
export function librariesTaken(text) {
  return [
    ...new Set([
      ...[...linkedMains(text).values()].map((l) => l.node),
      ...tokenLinks(text).keys(),
    ]),
  ];
}

/* ---------- variables ---------- */

const META = /<meta\s+name=["']fil-library["'][^>]*>\n?/gi;
const attr = (tag, n) => new RegExp(`\\s${n}="([^"]*)"`).exec(tag)?.[1];
const escapeAttr = (v) =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
/** A variable as it compares: its value, and its dark one. */
export const tokenSig = (t) =>
  String(t?.value ?? '') + (t?.dark ? '\u0001' + t.dark : '');

/** The variables system `text` took from each library, by its node: { all
    (it took them all, so new ones there are offered too), base (name → the
    value it had when it was taken, tokenSig) }. */
export function tokenLinks(text) {
  const out = new Map();
  for (const m of String(text || '').matchAll(META)) {
    const node = attr(m[0], 'data-from');
    if (!node) continue;
    const base = new Map();
    for (const pair of String(attr(m[0], 'content') || '').split(/\s+/)) {
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      if (!/^--[\w-]{1,100}$/.test(name)) continue;
      try {
        base.set(name, decodeURIComponent(pair.slice(i + 1)));
      } catch {
        /* a value that doesn't read is left out */
      }
    }
    out.set(node, { all: /\sdata-all(?=[\s=>/])/.test(m[0]), base });
  }
  return out;
}
/** System `text` with `link` ({all, base}) as what it took from library
    `node` (none: what it took is forgotten). */
export function withTokenLinks(text, node, link) {
  const s = String(text || '').replace(META, (tag) =>
    attr(tag, 'data-from') === node ? '' : tag,
  );
  if (!link || (!link.base.size && !link.all)) return s;
  const content = [...link.base]
    .map(([n, v]) => `${n}=${encodeURIComponent(v)}`)
    .join(' ');
  const meta = `<meta name="fil-library" data-from="${escapeAttr(node)}"${link.all ? ' data-all' : ''} content="${content}">\n`;
  const at = /<meta\s+name=["']fil-system["'][^>]*>\n?/i.exec(s);
  if (at)
    return (
      s.slice(0, at.index + at[0].length) +
      (at[0].endsWith('\n') ? '' : '\n') +
      meta +
      s.slice(at.index + at[0].length)
    );
  return /<\/head>/i.test(s)
    ? s.replace(/<\/head>/i, () => meta + '</head>')
    : meta + s;
}

/** `tokens` with `next` in them: each replacing the one of its name whole
    (its dark value too), the new ones after. */
function putTokens(tokens, next) {
  const by = new Map(tokens.map((t) => [t.name, t]));
  for (const t of next) by.set(t.name, { ...t });
  return [...by.values()];
}
/** System `text` with library text `lib`'s fonts it doesn't load yet: its
    Google Fonts and the workspace fonts it carries. */
function withFonts(text, lib) {
  let s = String(text || '');
  const have = new Set(fontLinks(s));
  const faces = new Set(fontFaces(s).map((f) => f.name));
  const add = [
    ...fontLinks(lib)
      .filter((f) => !have.has(f))
      .map((f) => `<link rel="stylesheet" href="${escapeAttr(f)}">`),
    ...fontFaces(lib)
      .filter((f) => !faces.has(f.name))
      .map(
        (f) => `<style data-fil-font="${escapeAttr(f.name)}">${f.css}</style>`,
      ),
  ];
  if (!add.length) return s;
  const at = /<style\b[^>]*\bdata-fil-tokens\b/i.exec(s);
  if (at)
    return s.slice(0, at.index) + add.join('\n') + '\n' + s.slice(at.index);
  return /<\/head>/i.test(s)
    ? s.replace(/<\/head>/i, () => add.join('\n') + '\n</head>')
    : s;
}
/** System `text` with `tokens` its variables, its style guide written
    again from them. */
const withTokensNow = (text, tokens) => withGuide(text, tokens);

/** System `text` with library `lib` ({node, text})'s variables in it (its
    colours, type, spacing and the rest) and the fonts they need: the
    library's replace those of the same name here, and are kept as they
    were taken, so a change there later is offered as an update. The same
    text when the library has none. */
export function withLibraryTokens(text, lib) {
  const theirs = tokensOf(lib.text);
  if (!theirs.length) return String(text || '');
  let s = withFonts(
    withTokensNow(text, putTokens(tokensOf(text), theirs)),
    lib.text,
  );
  const base = new Map(tokenLinks(s).get(lib.node)?.base || []);
  for (const t of theirs) base.set(t.name, tokenSig(t));
  return withTokenLinks(s, lib.node, { all: true, base });
}

/** The variables `s` (CSS or markup) uses. */
const varsIn = (s) =>
  new Set(
    [...String(s || '').matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]),
  );
/** Library variables `tokens` that `texts` use, with those their values
    use, and so on. */
export function usedTokens(texts, tokens) {
  const by = new Map(tokens.map((t) => [t.name, t]));
  const want = new Set();
  const todo = texts.flatMap((t) => [...varsIn(t)]);
  while (todo.length) {
    const n = todo.pop();
    if (want.has(n) || !by.has(n)) continue;
    want.add(n);
    const t = by.get(n);
    todo.push(...varsIn(`${t.value} ${t.dark || ''}`));
  }
  return tokens.filter((t) => want.has(t.name));
}
// A font named in CSS outright, not by a variable.
const namesFont = (css) =>
  /font-family\s*:\s*(?!\s*var\()[^;}]*['"\w]/i.test(String(css || ''));

/* ---------- mains ---------- */

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The keys of the components main `m` holds instances of. */
function nestedKeys(m) {
  const all = [m.markup, ...(m.variants || []).map((v) => v.markup)].join('\n');
  const out = new Set();
  for (const x of all.matchAll(/\sdata-fil-component=["']([\w-]+)["']/g))
    if (x[1] !== m.key) out.add(x[1]);
  return [...out];
}
/** `s` (a main's markup or CSS) with its components' keys as `map` (key
    there → key here) has them: their classes (fc-key, fc-key__part) and
    their instances' marks, all at once. */
export function rekey(s, map) {
  const keys = [...map.keys()]
    .filter((k) => map.get(k) !== k)
    .sort((a, b) => b.length - a.length);
  if (!keys.length) return String(s || '');
  const alt = keys.map(escRe).join('|');
  return String(s || '')
    .replace(
      new RegExp(`(?<![\\w-])fc-(${alt})(?=__|[^\\w-]|$)`, 'g'),
      (_, k) => `fc-${map.get(k)}`,
    )
    .replace(
      new RegExp(`(\\sdata-fil-component=)(["'])(${alt})\\2`, 'g'),
      (_, a, q, k) => `${a}${q}${map.get(k)}${q}`,
    );
}
/** Markup `s` with the instances in it of the components in `hashes` (key
    → hash of its main here) marked as copied from them as they are. */
function rehash(s, hashes) {
  if (!hashes.size) return s;
  return String(s || '').replace(
    /<([a-z][\w-]*)\b([^>]*)>/gi,
    (tag, name, attrs) => {
      const k = /\sdata-fil-component=["']([\w-]+)["']/.exec(attrs)?.[1];
      if (!k || !hashes.has(k)) return tag;
      if (/\sdata-fil-ch=/.test(attrs))
        return tag.replace(
          /(\sdata-fil-ch=)(["'])[^"']*\2/,
          `$1"${hashes.get(k)}"`,
        );
      return `<${name} data-fil-ch="${hashes.get(k)}"${attrs}>`;
    },
  );
}

/** System `text` with library `lib` ({node, text})'s main `key` in it, a
    main of its own marked with where it came from, with the components it
    holds instances of (those not brought in yet), and the library's
    variables they use that this system hasn't got (taken as tokens are).
    A main brought in from it already is used as it is; `as` takes it again
    as this system's main of that key (an update). Returns { text, key (its
    key here), added (each main written), tokens (the variables added) },
    or null when the library hasn't got it. */
export function withLibraryMain(text, lib, key, { as = null } = {}) {
  const baked = new Map(bakedMainsOf(lib.text).map((m) => [m.key, m]));
  const full = new Map(mainsOf(lib.text).map((m) => [m.key, m]));
  if (!baked.has(key)) return null;
  const added = [];
  const copy = (s, k, here, stack) => {
    const m = baked.get(k);
    if (!here) {
      const had = linkFor(s, lib.node, k);
      if (had) return { s, key: had };
    }
    // What it holds instances of: brought in first, so their keys here are
    // known (or as they were brought in before).
    const map = new Map();
    for (const dk of nestedKeys(m)) {
      if (stack.has(dk) || !baked.has(dk)) continue;
      const had = linkFor(s, lib.node, dk);
      if (had) {
        map.set(dk, had);
        continue;
      }
      const r = copy(s, dk, null, new Set([...stack, dk]));
      s = r.s;
      map.set(dk, r.key);
    }
    const taken = componentsOf(s)
      .map((c) => c.key)
      .filter((x) => x !== here);
    const k2 =
      here || (taken.includes(k) ? componentKey(m.name || k, taken) : k);
    map.set(k, k2);
    const now = new Map(mainsOf(s).map((x) => [x.key, x]));
    const hashes = new Map(
      [...map]
        .filter(([a, b]) => a !== k && now.has(b))
        .map(([, b]) => [b, mainHash(now.get(b))]),
    );
    const c = {
      key: k2,
      name: m.name,
      markup: rehash(rekey(m.markup, map), hashes),
      css: rekey(m.css, map),
      ...(m.variants?.length
        ? {
            variants: m.variants.map((v) => ({
              ...v,
              markup: rehash(rekey(v.markup, map), hashes),
            })),
          }
        : {}),
    };
    const link = { node: lib.node, key: k, hash: mainHash(full.get(k)) };
    s = withComponent(s, { ...c, from: fromValue(link) });
    // Its hash here as it was taken, so a change made to it here is known.
    const local = mainHash(mainsOf(s).find((x) => x.key === k2));
    s = withComponent(s, { ...c, from: fromValue({ ...link, local }) });
    added.push(k2);
    return { s, key: k2 };
  };
  const r = copy(String(text || ''), key, as, new Set([key]));
  let s = r.s;
  // The library's variables they use that aren't here, and its fonts when
  // they need them.
  const mine = new Set(tokensOf(s).map((t) => t.name));
  const mains = added
    .map((k) => componentsOf(s).find((c) => c.key === k))
    .filter(Boolean);
  const texts = mains.flatMap((m) => [
    m.css,
    m.markup,
    ...(m.variants || []).map((v) => v.markup),
  ]);
  const missing = usedTokens(texts, tokensOf(lib.text)).filter(
    (t) => !mine.has(t.name),
  );
  if (missing.length) {
    s = withTokensNow(s, putTokens(tokensOf(s), missing));
    const had = tokenLinks(s).get(lib.node);
    const base = new Map(had?.base || []);
    for (const t of missing) base.set(t.name, tokenSig(t));
    s = withTokenLinks(s, lib.node, { all: !!had?.all, base });
  }
  if (
    missing.some((t) => t.type === 'fontFamily') ||
    mains.some((m) => namesFont(m.css))
  )
    s = withFonts(s, lib.text);
  return { text: s, key: r.key, added, tokens: missing.map((t) => t.name) };
}

/** System `text` with main `key` no longer linked to its library: its own
    from now on, as it is. */
export function withoutLink(text, key) {
  const s = String(text || '');
  const open = new RegExp(
    `<div\\b[^>]*\\bdata-fil-main=["']${escRe(key)}["'][^>]*>`,
    'i',
  ).exec(s);
  if (!open) return s;
  const tag = open[0].replace(/\s+data-fil-from=(?:"[^"]*"|'[^']*')/i, '');
  return s.slice(0, open.index) + tag + s.slice(open.index + open[0].length);
}

/* ---------- updates ---------- */

/** What library `lib` ({node, text}; text null when it's gone) has changed
    since system `text` took from it:
    - mains: [{ key (here), name, from, gone (the library hasn't got it),
      changed (it's changed there), edited (it's been changed here) }], each
      main brought in from it
    - tokens: { changed (library tokens changed there and not here), mine
      ([{ token, here }] changed in both, differently), added (new there,
      once it took them all), sync (changed there as here already is) }
    - count: how many changes an update would bring */
export function libraryChanges(text, lib) {
  const full =
    lib?.text != null
      ? new Map(mainsOf(lib.text).map((m) => [m.key, m]))
      : null;
  const here = new Map(mainsOf(text).map((m) => [m.key, m]));
  const mains = [...linkedMains(text).values()]
    .filter((l) => l.node === lib?.node)
    .map((l) => {
      const there = full?.get(l.from);
      const now = here.get(l.key);
      return {
        key: l.key,
        name: l.name,
        from: l.from,
        gone: !!full && !there,
        changed: !!there && mainHash(there) !== l.hash,
        edited: !!now && !!l.local && mainHash(now) !== l.local,
      };
    });
  const tokens = { changed: [], mine: [], added: [], sync: [] };
  const link = tokenLinks(text).get(lib?.node);
  if (link && lib?.text != null) {
    const mine = new Map(tokensOf(text).map((t) => [t.name, t]));
    for (const t of tokensOf(lib.text)) {
      const base = link.base.get(t.name);
      const h = mine.get(t.name);
      if (base == null) {
        if (link.all && !h) tokens.added.push(t);
        continue;
      }
      // (One deleted here stays deleted.)
      if (tokenSig(t) === base || !h) continue;
      if (tokenSig(h) === tokenSig(t)) tokens.sync.push(t);
      else if (tokenSig(h) === base) tokens.changed.push(t);
      else tokens.mine.push({ token: t, here: h });
    }
  }
  const count =
    mains.filter((m) => m.changed).length +
    tokens.changed.length +
    tokens.mine.length +
    tokens.added.length;
  return { mains, tokens, count };
}

/** System `text` brought up to library `lib` ({node, text}): the mains it
    took from it that have changed there (or those in `keys`, by their key
    here) taken again, and the variables it took as they are there now, but
    a variable changed here too, which is kept unless `replaceMine`. Each is
    then known as taken now. Returns { text, mains (keys here updated),
    tokens (names changed), kept (names kept as they are here) }. */
export function withLibraryUpdate(
  text,
  lib,
  { keys = null, tokens = true, replaceMine = false } = {},
) {
  const ch = libraryChanges(text, lib);
  let s = String(text || '');
  const mains = [];
  for (const m of ch.mains) {
    if (keys ? !keys.includes(m.key) : !m.changed) continue;
    if (m.gone) continue;
    const r = withLibraryMain(s, lib, m.from, { as: m.key });
    if (!r) continue;
    s = r.text;
    mains.push(m.key);
  }
  const changed = [],
    kept = [];
  if (tokens) {
    const link = tokenLinks(s).get(lib.node);
    if (link) {
      const take = [
        ...ch.tokens.changed,
        ...ch.tokens.added,
        ...ch.tokens.sync,
        ...(replaceMine ? ch.tokens.mine.map((x) => x.token) : []),
      ];
      if (!replaceMine) kept.push(...ch.tokens.mine.map((x) => x.token.name));
      changed.push(
        ...take.filter((t) => !ch.tokens.sync.includes(t)).map((t) => t.name),
      );
      if (take.length) s = withTokensNow(s, putTokens(tokensOf(s), take));
      // Each known as it is there now, those kept here too: what's offered
      // next is what changes there after this.
      const base = new Map(link.base);
      for (const t of [...take, ...ch.tokens.mine.map((x) => x.token)])
        base.set(t.name, tokenSig(t));
      s = withTokenLinks(s, lib.node, { all: link.all, base });
      if (take.some((t) => t.type === 'fontFamily')) s = withFonts(s, lib.text);
    }
  }
  return { text: s, mains, tokens: changed, kept };
}

/* Libraries in a React app (libraries.js is a site's): another site's
   design system, in the same workspace, whose components and variables the
   app takes as its own, so it keeps working and downloads as it is, whatever
   happens to the library.
   - a main brought in is a component of the app, src/components/<Name>.jsx
     with its CSS beside it (<Name>.css), the main's markup as JSX with what
     it holds of other mains written in, and their CSS; its first line says
     where it came from, "// … (fil-library <node>:<key there>:<its hash
     there then>:<its hash here then>)", libraries.js's data-fil-from
   - the library's variables it uses that the app hasn't got come in its
     CSS, as fallbacks the app's own tokens win over, and the fonts it needs
     as imports there, so it looks as it does in the library
   - its colours and type, taken all at once, go where the app's tokens are:
     its design system when it has one (the caller's), else its own tokens
     block, with libraries.js (withLibraryTokens, withLibraryUpdate)
   A library that has changed since offers an update (reactLibraryChanges):
   its components written again from it, the variables as libraries.js
   takes them. Plain functions on text; htmlToJsx needs a document. */
import {
  componentHash,
  componentKey,
  fontFaces,
  fontLinks,
  tokensOf,
} from '../designSystem.js';
import { bakedMainsOf, mainHash, mainsOf } from './components.js';
import { htmlToJsx } from './htmlToJsx.js';
import {
  fromValue,
  libraryChanges,
  readFrom,
  rekey,
  tokenLinks,
  usedTokens,
} from './libraries.js';
import { modulesOf, withModule } from '../reactApp.js';

const LINK = /^\/\/[^\n]*\(fil-library ([^)\s]+)\)[^\n]*\n?/;

/** A main's name as a component's: Product card → ProductCard. */
export function reactName(name) {
  const words = String(name || '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const n = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  return !n ? 'Component' : /^\d/.test(n) ? `C${n}` : n;
}

/** Module code `code` without its library line, and the link it names
    ({ node, key, hash, local }), or null. */
export function readLink(code) {
  const m = LINK.exec(String(code || ''));
  return m
    ? { ...readFrom(m[1]), body: String(code).slice(m[0].length) }
    : { body: String(code || '') };
}
// What a component looks like here, to tell when it's been changed: its
// code without its line, and its CSS.
const sig = (body, css) => componentHash(body, css || '');

/** The components of app `text` brought in from a library, by their
    module's path: { path, css (its stylesheet's path), name, node (the
    library's), from (its key there), hash (its hash there when it was
    taken), local (how it looked here then), edited (changed here since) }. */
export function reactLinks(text) {
  const mods = modulesOf(text);
  const out = new Map();
  for (const m of mods) {
    if (m.style || !/^src\/components\/[\w-]+\.jsx$/.test(m.path)) continue;
    const l = readLink(m.code);
    if (!l.node) continue;
    const css = m.path.replace(/\.jsx$/, '.css');
    const sheet = mods.find((x) => x.path === css)?.code ?? '';
    const name = m.path
      .split('/')
      .pop()
      .replace(/\.jsx$/, '');
    out.set(m.path, {
      path: m.path,
      css,
      name,
      node: l.node,
      from: l.key,
      hash: l.hash,
      local: l.local,
      edited: !!l.local && sig(l.body, sheet) !== l.local,
    });
  }
  return out;
}
/** The libraries app `text` has taken components from, and those whose
    variables `tokens` (the text that holds its tokens: its system's, or
    the app's own) took, by node. */
export function reactLibrariesTaken(text, tokens = text) {
  return [
    ...new Set([
      ...[...reactLinks(text).values()].map((l) => l.node),
      ...tokenLinks(tokens).keys(),
    ]),
  ];
}

/* ---------- a main as a component ---------- */

/** The keys of the mains `m` holds instances of. */
const nestedKeys = (m) => [
  ...new Set(
    [
      ...String(m.markup || '').matchAll(
        /\sdata-fil-component=["']([\w-]+)["']/g,
      ),
    ]
      .map((x) => x[1])
      .filter((k) => k !== m.key),
  ),
];
// The studio's marks, which mean nothing in an app (an icon's stays: Design
// swaps it in an app too).
const unmarked = (html) =>
  String(html || '').replace(
    /\sdata-fil-(?!icon\b)[\w-]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?/g,
    '',
  );
/** The classes app `text` uses of the studio's components (fc-key), but in
    the files `except`, by key. */
function keysUsed(text, except = []) {
  const out = new Set();
  for (const m of modulesOf(text)) {
    if (except.includes(m.path)) continue;
    for (const x of m.code.matchAll(
      /(?<![\w-])fc-([a-z0-9]+(?:-[a-z0-9]+)*)(?=__|[^\w-]|$)/g,
    ))
      out.add(x[1]);
  }
  return out;
}

/** Library `lib` ({ node, text, name })'s main `key` as app `text`'s
    component: its module's path (`as`, or a new one named for it), the
    module's code and its CSS. The mains it holds come written in, their
    CSS with its own; keys this app already uses for others are renamed. A
    null when the library hasn't got it. */
export function libraryComponent(
  text,
  lib,
  key,
  { as = null, doc = null } = {},
) {
  const baked = new Map(bakedMainsOf(lib.text).map((m) => [m.key, m]));
  const full = new Map(mainsOf(lib.text).map((m) => [m.key, m]));
  const m = baked.get(key);
  if (!m) return null;
  // What it holds, all the way down.
  const keys = [key];
  for (let i = 0; i < keys.length; i++)
    for (const k of nestedKeys(baked.get(keys[i]) || {}))
      if (baked.has(k) && !keys.includes(k)) keys.push(k);
  const mods = modulesOf(text);
  const name = as
    ? as
        .split('/')
        .pop()
        .replace(/\.jsx$/, '')
    : freeName(mods, reactName(m.name || key));
  const path = as || `src/components/${name}.jsx`;
  const css = path.replace(/\.jsx$/, '.css');
  // Its classes, by keys this app hasn't used for another.
  const used = keysUsed(text, [path, css]);
  const map = new Map();
  for (const k of keys) {
    const taken = [...used, ...map.values()];
    map.set(k, taken.includes(k) ? componentKey(k, taken) : k);
  }
  const markup = unmarked(rekey(m.markup, map));
  const sheets = keys
    .map((k) => rekey(baked.get(k)?.css || '', map).trim())
    .filter(Boolean);
  // The library's variables it uses that the app hasn't got, under the
  // app's own (:where weighs nothing), and the fonts it names.
  const mine = new Set(tokensOf(text).map((t) => t.name));
  const need = usedTokens([markup, ...sheets], tokensOf(lib.text)).filter(
    (t) => !mine.has(t.name),
  );
  const fonts =
    need.some((t) => t.type === 'fontFamily') ||
    sheets.some((c) => /font-family\s*:\s*(?!\s*var\()[^;}]*['"\w]/i.test(c));
  const from = lib.name
    ? `from ${lib.name}’s design system`
    : 'from a design system';
  const cssText = [
    ...(fonts
      ? fontLinks(lib.text).map((f) => `@import url(${JSON.stringify(f)});`)
      : []),
    `/* ${m.name || name}, ${from}. */`,
    ...(need.length
      ? [
          `:where(:root) {\n${need.map((t) => `  ${t.name}: ${t.value};`).join('\n')}\n}`,
        ]
      : []),
    ...(fonts ? fontFaces(lib.text).map((f) => f.css.trim()) : []),
    ...sheets,
  ].join('\n\n');
  const jsx = htmlToJsx(
    markup,
    doc ||
      globalThis.document ||
      new DOMParser().parseFromString(
        '<!doctype html><html><body></body></html>',
        'text/html',
      ),
  )
    .split('\n')
    .map((l) => '    ' + l)
    .join('\n');
  const body = `import './${name}.css';\n\nexport default function ${name}() {\n  return (\n${jsx}\n  );\n}`;
  const link = {
    node: lib.node,
    key,
    hash: mainHash(full.get(key) || m),
    local: sig(body, cssText),
  };
  const code = `// ${m.name || name}, ${from} in Fil (fil-library ${fromValue(link)})\n${body}`;
  return { path, css, name, code, cssText, keys: [...map.values()] };
}
/** A component name free among `mods`: Name, Name2, … */
function freeName(mods, base) {
  const has = (n) =>
    mods.some(
      (x) =>
        x.path
          .split('/')
          .pop()
          .replace(/\.\w+$/, '') === n,
    );
  let n = base;
  for (let i = 2; has(n); i++) n = `${base}${i}`;
  return n;
}

/** App `text` with library `lib`'s main `key` as one of its components:
    { text, path, name, added (whether it's new) }. One brought in from it
    before is used as it is, unless `as` (its path) takes it again (an
    update). Null when the library hasn't got it. */
export function withReactLibraryComponent(
  text,
  lib,
  key,
  { as = null, doc } = {},
) {
  if (!as) {
    const had = [...reactLinks(text).values()].find(
      (l) => l.node === lib.node && l.from === key,
    );
    if (had)
      return {
        text: String(text),
        path: had.path,
        name: had.name,
        added: false,
      };
  }
  const c = libraryComponent(text, lib, key, { as, doc });
  if (!c) return null;
  return {
    text: withModule(withModule(text, c.css, c.cssText), c.path, c.code),
    path: c.path,
    name: c.name,
    added: true,
  };
}

/** App `text`'s component `path` no longer linked to its library: the
    app's own from now on, as it is. */
export function withoutReactLink(text, path) {
  const m = modulesOf(text).find((x) => x.path === path);
  if (!m) return String(text || '');
  const l = readLink(m.code);
  return l.node ? withModule(text, path, l.body) : String(text);
}

/* ---------- updates ---------- */

/** What library `lib` ({ node, text }; text null when it's gone) has
    changed since app `text` took from it: its components ({ key (the
    module's path), path, name, from, gone, changed (there), edited (here)
    }) and its variables as libraries.js tells them, in `tokens` (the text
    that holds the app's tokens: its system's, or the app's own). */
export function reactLibraryChanges(text, lib, tokens = text) {
  const full =
    lib?.text != null
      ? new Map(mainsOf(lib.text).map((m) => [m.key, m]))
      : null;
  const mains = [...reactLinks(text).values()]
    .filter((l) => l.node === lib?.node)
    .map((l) => {
      const there = full?.get(l.from);
      return {
        key: l.path,
        path: l.path,
        name: l.name,
        from: l.from,
        gone: !!full && !there,
        changed: !!there && mainHash(there) !== l.hash,
        edited: l.edited,
      };
    });
  const t = libraryChanges(tokens, lib).tokens;
  const count =
    mains.filter((m) => m.changed).length +
    t.changed.length +
    t.mine.length +
    t.added.length;
  return { mains, tokens: t, count };
}

/** App `text` with the components it took from library `lib` written
    again from it: those that changed there, or those in `paths`. Returns {
    text, mains (the paths written) }. */
export function withReactLibraryUpdate(text, lib, { paths = null, doc } = {}) {
  let s = String(text || '');
  const mains = [];
  for (const m of reactLibraryChanges(s, lib).mains) {
    if ((paths ? !paths.includes(m.path) : !m.changed) || m.gone) continue;
    const r = withReactLibraryComponent(s, lib, m.from, { as: m.path, doc });
    if (!r) continue;
    s = r.text;
    mains.push(m.path);
  }
  return { text: s, mains };
}

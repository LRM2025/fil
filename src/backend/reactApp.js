/* A React app as the studio keeps it: one HTML file, so versions, previews,
   the agent and the MCP treat it as they treat a page. Its modules are <script
   type="text/fil-module" data-fil-module="src/App.jsx"> blocks (and <style
   data-fil-module="src/x.css">), its content the data block a site's page has
   (<script type="application/json" data-fil-data>, which `import data from
   './data.json'` reads) and its colours and type the tokens block. The studio
   writes in a runtime that compiles the modules in the page with Babel and runs
   them on React from a CDN; a download is the same modules as a Vite project.
   An app made from a project folder (folderImport.js) also lists the npm
   packages it imports, by version (<script type="application/json"
   data-fil-packages>): the runtime loads them, and React, from esm.sh. No DOM
   needed here, so the server uses it too. */

import { parse } from '@babel/parser';

export const REACT_LIBS = [
  'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js',
  'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js',
  'https://cdn.jsdelivr.net/npm/@babel/standalone@7.26.4/babel.min.js',
];

// The modules' loader, as text so it's the same wherever it's written in
// (a function's source would differ between the server and a minified
// build). It compiles each module when it's first imported, resolves
// imports between them, gives data.json from the data block, and shows an
// error over the page (and tells the studio) when something fails.
/* Where import `s` of three, at `at` (spot's 'three@0.172.0'), is on
   jsDelivr, as three's own docs load it: its module, and its addons beside
   it importing it by name; or '' for esm.sh (an alias, a part not mapped).
   esm.sh builds three slowly, or not at all, for some lists of externals.
   The runtime's import map uses it; source, so the runtime reads the same
   wherever it's written (its tests run it). */
export const THREE_CDN = `function (at, s) {
      if (!/^three(@[\\w.^~<>=*|-]+)?$/.test(at)) return '';
      var base = 'https://cdn.jsdelivr.net/npm/' + at + '/';
      if (s === 'three') return base + 'build/three.module.js';
      if (s === 'three/webgpu' || s === 'three/tsl') return base + 'build/three.' + s.slice(6) + '.js';
      var m = /^three\\/(?:addons|examples\\/jsm)\\/(.*)$/.exec(s);
      return m ? base + 'examples/jsm/' + m[1] : '';
    }`;

const RUNTIME = `(function () {
  var root = document.getElementById('root');
  if (!root) { root = document.createElement('div'); root.id = 'root'; document.body.insertBefore(root, document.body.firstChild); }
  var AT = /(src\\/[\\w.\\/-]+\\.(?:jsx|tsx|js|ts)):(\\d+)(?::(\\d+))?/;
  function fail(err, path) {
    var msg = (err && err.message) || String(err);
    // Where it happened, from the stack: each module runs as its own file,
    // its lines as written.
    if (!path && err && err.stack) {
      var at = AT.exec(String(err.stack));
      if (at) { path = at[1]; if (!/\\(\\d+:\\d+\\)/.test(msg)) msg += ' (' + at[2] + ':' + (at[3] || 0) + ')'; }
    }
    // Babel names the file itself: once is enough.
    if (path) msg = path + ': ' + msg.replace(/^\\/?[\\w.\\/-]+:\\s*/, function (m) { return m.indexOf(path) >= 0 ? '' : m; });
    // Reading data the app hasn't got.
    if (usedData && !dataEl && /undefined|null/.test(msg)) msg += '\\n\\nThe app has no data yet: link a data node to it, or give it a data block.';
    try { parent.postMessage({ filReact: 'error', message: msg, path: path || null }, '*'); } catch (e) {}
    var box = document.getElementById('fil-react-error');
    if (!box) { box = document.createElement('pre'); box.id = 'fil-react-error'; document.body.appendChild(box); }
    box.setAttribute('style', 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;margin:0;padding:12px 14px;max-height:45vh;overflow:auto;background:#22161a;color:#ffc2c2;font:12px/1.5 ui-monospace,Menlo,monospace;border-radius:10px;white-space:pre-wrap;box-shadow:0 8px 30px rgba(0,0,0,.35)');
    box.textContent = msg;
  }
  addEventListener('error', function (e) { fail(e.error || e.message); });
  addEventListener('unhandledrejection', function (e) { fail(e.reason); });
  // A sandboxed frame has no storage or cookies, and asking throws: the app
  // gets storage that lasts while it's shown, and no cookies.
  ['localStorage', 'sessionStorage'].forEach(function (k) {
    try { return void window[k].length; } catch (e) {}
    var m = {};
    var store = {
      getItem: function (x) { return Object.prototype.hasOwnProperty.call(m, x) ? m[x] : null; },
      setItem: function (x, v) { m[x] = String(v); },
      removeItem: function (x) { delete m[x]; },
      clear: function () { m = {}; },
      key: function (i) { return Object.keys(m)[i] || null; },
    };
    Object.defineProperty(store, 'length', { get: function () { return Object.keys(m).length; } });
    try { Object.defineProperty(window, k, { configurable: true, value: store }); } catch (e) {}
  });
  try { void document.cookie; } catch (e) {
    try { Object.defineProperty(document, 'cookie', { configurable: true, get: function () { return ''; }, set: function () {} }); } catch (e2) {}
  }
  // The npm packages an app made from a project folder imports, by version
  // (its data-fil-packages block): they load from esm.sh, React with them.
  var pkgEl = document.querySelector('script[data-fil-packages]');
  var pkgs = null;
  if (pkgEl) {
    try { pkgs = JSON.parse(pkgEl.textContent || '{}') || {}; } catch (e) { return fail(new Error('The app’s packages list isn’t valid JSON.')); }
  }
  if (!window.Babel || (!pkgs && (!window.React || !window.ReactDOM))) return fail(new Error('React couldn’t load. Check the connection, then reload.'));
  var mods = {};
  [].forEach.call(document.querySelectorAll('[data-fil-module]'), function (el) {
    // As the studio shows it: without the line its tag ends, and with the
    // closing tags a module can't hold written out.
    // (One backslash fewer: withModule adds one to any it had, so code
    // that writes <\\/script or <\\!-- itself comes back as it was.)
    var code = el.textContent.replace(/^\\r?\\n/, '').replace(/<(\\\\*)\\\\(\\/(?:script|style)|!--)/gi, '<$1$2');
    mods[el.getAttribute('data-fil-module')] = { code: code, style: el.tagName === 'STYLE', el: el };
  });
  // The app's routes (#/about) set the hash: a frame made from text would
  // follow the link to its parent's address instead.
  addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    var href = a && a.getAttribute('href');
    if (!href || !/^#[\\/!]/.test(href)) return;
    e.preventDefault();
    location.hash = href;
  });
  // The studio keeps the page shown when it shows the app again.
  addEventListener('hashchange', function () {
    try { parent.postMessage({ filReact: 'route', hash: location.hash }, '*'); } catch (e) {}
  });
  var dataEl = document.querySelector('script[data-fil-data]');
  var usedData = false;
  var libs = {};
  var failed = {};
  var cache = {};
  // Where the app's own files are, when it has them (a <base> to the
  // folder it came from): the pictures and fonts it imports, import.meta.
  var hosted = document.querySelector('base[href]') ? document.baseURI : '';
  var env = { MODE: 'production', DEV: false, PROD: true, SSR: false, BASE_URL: hosted || '/' };
  var ASSET = /\\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|mp4|webm|mov|mp3|wav|ogg|m4a|woff2?|ttf|otf|eot|glb|gltf|hdr|exr|ktx2|bin|wasm|txt|csv|pdf)$/i;
  var raws = {};
  // A CSS module's class names as they're written: its rules are the page's.
  var cssNames = typeof Proxy === 'function' ? new Proxy({}, { get: function (t, k) { return typeof k === 'string' && k !== '__esModule' && k !== 'then' ? k : undefined; } }) : {};
  var bare = function (spec) { return !/^(\\.|\\/|[@~]\\/|[a-z][\\w+.-]*:)/i.test(spec); };
  var pkgName = function (spec) { var p = spec.split('/'); return spec.charAt(0) === '@' ? p.slice(0, 2).join('/') : p[0]; };
  function umd() {
    function mk(type, props, key) { return React.createElement(type, key === undefined ? props : Object.assign({}, props, { key: key })); }
    var jsx = { jsx: mk, jsxs: mk, jsxDEV: mk, Fragment: React.Fragment };
    libs = { react: React, 'react-dom': ReactDOM, 'react-dom/client': ReactDOM, 'react/jsx-runtime': jsx, 'react/jsx-dev-runtime': jsx };
  }
  // A path as Vite finds it: the file, else with the extensions it tries.
  function resolve(from, spec) {
    // The aliases Vite projects give src/.
    if (/^[@~]\\//.test(spec)) spec = '/src/' + spec.slice(2);
    var parts = spec.charAt(0) === '/' ? [] : from.split('/').slice(0, -1);
    spec.replace(/^\\//, '').split('/').forEach(function (p) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); });
    var path = parts.join('/');
    var tries = [path, path + '.jsx', path + '.js', path + '.tsx', path + '.ts', path + '/index.jsx', path + '/index.js', path + '/index.tsx', path + '/index.ts'];
    for (var i = 0; i < tries.length; i++) if (mods[tries[i]]) return tries[i];
    return path;
  }
  function missing(path, from) {
    var e = new Error((from ? 'imports ' : '') + path + ', which isn’t in the app.');
    e.filPath = from || null;
    return e;
  }
  var fileUrl = function (path) { return hosted ? new URL(path, hosted).href : path; };
  function load(path, from) {
    if (cache[path]) return cache[path].exports;
    var q = path.indexOf('?'),
      query = q >= 0 ? path.slice(q + 1) : '';
    if (q >= 0) path = path.slice(0, q);
    var m = mods[path];
    // The data block, at the place a download puts it.
    if (!m && path === 'src/data.json') {
      usedData = true;
      try { return JSON.parse((dataEl && dataEl.textContent) || '{}'); } catch (e) { throw new Error('The app’s data isn’t valid JSON.'); }
    }
    // A file it imports as text, or by its address (a picture, a font).
    // One of the app's own modules, as text.
    if (query === 'raw' && m) return { __esModule: true, default: m.code };
    if (query === 'raw' && !m) {
      if (path in raws) return { __esModule: true, default: raws[path] };
      if (!(path in failed)) throw missing(path, from);
      var r = new Error('imports ' + path + '?raw, which couldn’t load from the app’s files (' + failed[path] + ').');
      r.filPath = from || null;
      throw r;
    }
    if (!m && (query === 'url' || ASSET.test(path))) return { __esModule: true, default: fileUrl(path) };
    if (!m) throw missing(path, from);
    if (m.style) return /\\.module\\.css$/.test(path) ? cssNames : {};
    if (/\\.json$/.test(path)) return JSON.parse(m.code);
    var mod = { exports: {} };
    cache[path] = mod;
    var out;
    try {
      // JSX only in .jsx and .tsx, as Vite reads them.
      // What a bundler would write in: import.meta, imports made later
      // (a lazy page) from the app's own modules, and process.env's values
      // (none of the app's own: the page has no secrets).
      var src = m.code.replace(/\\bimport\\.meta\\b/g, '__filMeta').replace(/(^|[^\\w$.])import(\\s*\\(\\s*['"\`])/g, '$1__filImport$2').replace(/\\bprocess\\.env\\.(\\w+)/g, function (all, k) {
        return k === 'NODE_ENV' ? '"production"' : k === 'PUBLIC_URL' ? JSON.stringify(hosted.replace(/\\/$/, '')) : 'undefined';
      });
      out = Babel.transform(src, {
        filename: path,
        sourceType: 'module',
        retainLines: true,
        presets: (/\\.(jsx|tsx)$/.test(path) ? [['react', { runtime: 'automatic' }]] : []).concat(/\\.tsx?$/.test(path) ? [['typescript', { isTSX: /x$/.test(path), allExtensions: true }]] : []),
        // The studio's own (numbering elements in its Design tab), then these.
        plugins: (window.__filPlugins || []).concat(['transform-modules-commonjs']),
      }).code;
    } catch (e) {
      delete cache[path];
      e.filPath = path;
      throw e;
    }
    // Run as its own file, its first line on line 1.
    var fn = (0, eval)('(function (require, module, exports, __filMeta, __filImport) {' + out + '\\n})\\n//# sourceURL=' + path);
    var req = function (spec) {
      if (libs[spec]) return libs[spec];
      if (bare(spec)) {
        if (pkgs && /\\.css$/.test(spec)) return {};
        var e = new Error('imports ' + spec + (!pkgs ? ': only react and react-dom can be imported here. Write it in the app instead.' : failed[spec] ? ', which couldn’t load: ' + failed[spec] : pkgName(spec) in pkgs ? ', which didn’t load.' : ', which isn’t one of the app’s packages.'));
        e.filPath = path;
        throw e;
      }
      return load(resolve(path, spec), path);
    };
    var later = function (spec) {
      return Promise.resolve().then(function () {
        var x = req(spec);
        return x && x.__esModule ? x : { __esModule: true, default: x };
      });
    };
    fn(req, mod, mod.exports, { env: env, url: fileUrl(path), hot: undefined, glob: function () { throw new Error('import.meta.glob isn’t supported here: import each file.'); } }, later);
    return mod.exports;
  }
  // Tailwind, when the app's CSS uses it, compiled in the page as Vite's
  // plugin would.
  function tailwind() {
    var css = [];
    Object.keys(mods).forEach(function (p) {
      var m = mods[p];
      if (!m.style || !/@import\\s+(url\\()?["']tailwindcss["']|@tailwind\\s+(base|components|utilities)\\b/.test(m.code)) return;
      var text = m.code.replace(/@tailwind\\s+(base|components|utilities|variants|screens)\\s*;?/g, '');
      css.push(/@import\\s+(url\\()?["']tailwindcss["']/.test(text) ? text : '@import "tailwindcss";\\n' + text);
      // Read by neither the browser nor Tailwind: its copy is compiled.
      m.el.type = 'text/fil-tailwind';
    });
    if (!css.length) return;
    var st = document.createElement('style');
    st.type = 'text/tailwindcss';
    st.textContent = css.join('\\n');
    document.head.appendChild(st);
    var sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.3/dist/index.global.js';
    document.head.appendChild(sc);
  }
  // The packages its modules import, from esm.sh: one copy of each (React
  // too) through an import map, every package's imports of the others
  // resolved there.
  function packages() {
    var specs = { react: 1, 'react-dom': 1, 'react-dom/client': 1, 'react/jsx-runtime': 1 },
      names = { react: 1, 'react-dom': 1 },
      sheets = [],
      raw = [];
    Object.keys(mods).forEach(function (path) {
      if (mods[path].style) return;
      var code = mods[path].code.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '').replace(/^\\s*\\/\\/.*$/gm, '');
      var re = /(?:\\bfrom|\\bimport|\\brequire)\\s*\\(?\\s*(['"])([^'"\\n]+)\\1/g,
        x;
      while ((x = re.exec(code))) {
        var s = x[2];
        if (!bare(s)) {
          // A file it reads as text, from its hosted files (not one of
          // its modules, which it has).
          if (/\\?raw$/.test(s) && hosted) {
            var rp = resolve(path, s.replace(/\\?raw$/, ''));
            if (!mods[rp]) raw.push(rp);
          }
        } else if (pkgName(s) in pkgs) {
          if (/\\.css$/.test(s)) sheets.push(s);
          else specs[s] = 1;
          names[pkgName(s)] = 1;
        }
      }
    });
    var ext = Object.keys(names).sort();
    var flat = ext.filter(function (n) { return n.charAt(0) !== '@'; }).join(',');
    // The package a name is, at its version: an alias ("npm:three@0.128.0")
    // is the package it names.
    var spot = function (n) {
      var v = pkgs[n] || (n === 'react' || n === 'react-dom' ? pkgs.react || '^18.3.1' : '');
      var ok = function (x) { return x && /^[\\w.^~<>=*|-]+$/.test(x) ? '@' + x : ''; };
      var alias = /^npm:(@?[^@\\s]+)(?:@(.*))?$/.exec(v || '');
      return alias ? alias[1] + ok(alias[2]) : n + ok(v);
    };
    var at = function (s) { var n = pkgName(s); return 'https://esm.sh/' + spot(n) + s.slice(n.length); };
    // three as its own docs load it (THREE_CDN).
    var threeCdn = ${THREE_CDN};
    var three = function (s) { return pkgName(s) === 'three' ? threeCdn(spot('three'), s) : ''; };
    var url = function (s) { return three(s) || at(s) + '?external=' + ext.join(','); };
    var map = { imports: {} };
    ext.forEach(function (n) {
      map.imports[n] = url(n);
      map.imports[n + '/'] = 'https://esm.sh/' + spot(n) + (flat ? '&external=' + flat : '') + '/';
    });
    if (names.three && three('three/addons/')) map.imports['three/addons/'] = map.imports['three/examples/jsm/'] = three('three/addons/');
    Object.keys(specs).forEach(function (s) { map.imports[s] = url(s); });
    var im = document.createElement('script');
    im.type = 'importmap';
    im.textContent = JSON.stringify(map);
    document.head.appendChild(im);
    sheets.forEach(function (s) {
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = at(s);
      document.head.appendChild(l);
    });
    var cjs = function (ns) {
      var o = { __esModule: true };
      for (var k in ns) o[k] = ns[k];
      if (!('default' in o)) o.default = ns;
      return o;
    };
    return Promise.all(
      Object.keys(specs)
        .map(function (s) {
          return import(s).then(
            function (ns) { libs[s] = cjs(ns); },
            function (e) { failed[s] = (e && e.message) || String(e); },
          );
        })
        .concat(
          raw.map(function (p) {
            // What didn't load says why where it's imported.
            return fetch(fileUrl(p)).then(
              function (r) { return r.ok ? r.text().then(function (t) { raws[p] = t; }) : (failed[p] = r.status); },
              function (e) { failed[p] = (e && e.message) || 'no connection'; },
            );
          }),
        ),
    ).then(function () {
      if (!libs.react || !libs['react-dom/client']) throw new Error('React couldn’t load from esm.sh' + (failed.react || failed['react-dom/client'] ? ': ' + (failed.react || failed['react-dom/client']) : '.') + ' Check the connection, then reload.');
      window.React = libs.react.default || libs.react;
      window.ReactDOM = Object.assign({}, libs['react-dom'] && libs['react-dom'].default, libs['react-dom/client'].default || libs['react-dom/client']);
      libs['react/jsx-dev-runtime'] = libs['react/jsx-dev-runtime'] || libs['react/jsx-runtime'];
    });
  }
  function start() {
    try {
      // Its entry, as Vite's index.html names it: src/main, or a src/index
      // that mounts the app itself.
      var main = ['src/main.jsx', 'src/main.tsx', 'src/main.js', 'src/main.ts', 'src/index.jsx', 'src/index.tsx', 'src/index.js', 'src/index.ts'].filter(function (p) {
        return mods[p] && (/^src\\/main\\./.test(p) || /\\b(createRoot|hydrateRoot|render)\\s*\\(/.test(mods[p].code));
      })[0];
      if (main) load(main);
      else {
        var entry = ['src/App.jsx', 'src/App.tsx', 'src/App.js'].filter(function (p) { return mods[p]; })[0];
        if (!entry) throw new Error('The app has no src/App.jsx.');
        var App = load(entry);
        App = App.default || App.App || App;
        ReactDOM.createRoot(root).render(React.createElement(App));
      }
      try { parent.postMessage({ filReact: 'ok' }, '*'); } catch (e) {}
    } catch (e) {
      fail(e, e.filPath);
    }
  }
  tailwind();
  if (!pkgs) {
    umd();
    start();
  } else
    packages().then(start, function (e) {
      fail(e);
    });
})();`;

const MODULE_RE =
  /<(script|style)\b([^>]*?\bdata-fil-module\s*=\s*"([^"]+)"[^>]*)>([\s\S]*?)<\/\1\s*>/gi;
const RUNTIME_RE =
  /[ \t]*<script\b[^>]*\bdata-fil-(runtime|lib)\b[^>]*>[\s\S]*?<\/script\s*>\n?/gi;
const DATA_RE = /<script\b[^>]*\bdata-fil-data\b[^>]*>([\s\S]*?)<\/script\s*>/i;
const PACKAGES_RE =
  /<script\b[^>]*\bdata-fil-packages\b[^>]*>([\s\S]*?)<\/script\s*>/i;

/** Whether `text` is a React app (it has modules). */
export const isReactText = (text) =>
  /<script\b[^>]*\bdata-fil-module\s*=/i.test(String(text || ''));

/** The app's modules, in the file's order: [{ path, code, style }]. */
export function modulesOf(text) {
  const out = [];
  for (const m of String(text || '').matchAll(MODULE_RE))
    out.push({
      path: m[3],
      code: trimCode(m[4]),
      style: m[1].toLowerCase() === 'style',
    });
  return out;
}
// A module's code as written: without the line its tag ends and the one
// its closing tag starts (withModule writes them), and with the closing
// tags it couldn't hold written out again.
const trimCode = (s) =>
  s
    .replace(/^\r?\n/, '')
    .replace(/\r?\n$/, '')
    .replace(/<(\\*)\\(\/(?:script|style)|!--)/gi, '<$1$2');
/** A module's path as one: src/…, a known kind of file, nothing odd. */
export function modulePath(p) {
  const s = String(p || '')
    .trim()
    .replace(/^\.?\//, '');
  if (
    !/^[\w.-]+(\/[\w.-]+)*\.(jsx|js|tsx|ts|css|json)$/.test(s) ||
    /(^|\/)\.\.?(\/|$)/.test(s)
  )
    return null;
  return s.startsWith('src/') ? s : `src/${s}`;
}
// Code inside a <script> can't hold its closing tag.
// What a module's tag can't hold as it is: a closing tag, and in a script
// "<!--", after which a "<script" in the code would keep the page's next
// </script> from ending it (the runtime's among them). Each gets a
// backslash after its <, and one that has some gets one more, so reading
// them back (trimCode, the runtime) takes one off.
const safeCode = (code, style = false) =>
  String(code).replace(
    style ? /<(\\*)(\/style)/gi : /<(\\*)(\/(?:script|style)|!--)/gi,
    '<$1\\$2',
  );

/** `text` with module `path`'s code set to `code` (added before the
    runtime when it's new); null code takes it out. */
export function withModule(text, path, code) {
  const s = String(text || '');
  let found = false;
  const out = s.replace(MODULE_RE, (all, tag, attrs, p, body) => {
    if (p !== path) return all;
    found = true;
    if (code == null) return '';
    return `<${tag}${attrs}>\n${safeCode(code, tag.toLowerCase() === 'style')}\n</${tag}>`;
  });
  if (found || code == null)
    return code == null ? out.replace(/\n{3,}/g, '\n\n') : out;
  const style = /\.css$/.test(path);
  const block = style
    ? `<style data-fil-module="${path}">\n${safeCode(code, true)}\n</style>`
    : `<script type="text/fil-module" data-fil-module="${path}">\n${safeCode(code)}\n</script>`;
  // Styles in the head; code before the runtime, or at the end of the body.
  if (style) return out.replace(/<\/head\s*>/i, (m) => `${block}\n${m}`);
  const at = out.search(/<script\b[^>]*\bdata-fil-(runtime|lib)\b/i);
  if (at >= 0) return out.slice(0, at) + block + '\n' + out.slice(at);
  return /<\/body\s*>/i.test(out)
    ? out.replace(/<\/body\s*>/i, (m) => `${block}\n${m}`)
    : out + '\n' + block;
}

// The packages the studio gives every app, at these versions (the app agent
// draws its icons with Iconify, server/code.js REACT_SYSTEM): an app that
// imports one has it listed, even when whoever wrote the import didn't.
export const GIVEN_PACKAGES = { '@iconify/react': '^6.0.2' };
const importsOf = (code, name) =>
  new RegExp(
    `(?:\\bfrom|\\bimport)\\s*\\(?\\s*['"]${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?:/[^'"]*)?['"]`,
  ).test(code);
/** `text` with the given packages its modules import listed in its
    data-fil-packages block (written after its tokens when it has none). An
    unreadable block is left alone. */
export function withGivenPackages(text) {
  const s = String(text || '');
  const mods = modulesOf(s).filter((m) => !m.style);
  const used = Object.keys(GIVEN_PACKAGES).filter((n) =>
    mods.some((m) => importsOf(m.code, n)),
  );
  return used.length
    ? withPackages(
        s,
        Object.fromEntries(used.map((n) => [n, GIVEN_PACKAGES[n]])),
      )
    : s;
}
/** `text` with packages `add` ({ name: range }) listed in its
    data-fil-packages block beside those it lists (a package it has keeps
    its own range), the block written after its tokens when it has none.
    An unreadable block is left alone. */
export function withPackages(text, add) {
  const s = String(text || '');
  const has = PACKAGES_RE.test(s);
  const listed = packagesOf(s);
  if (has && !listed) return s;
  const missing = Object.keys(add).filter((n) => !listed || !(n in listed));
  if (!missing.length) return s;
  const block = `<script type="application/json" data-fil-packages>${JSON.stringify({ ...(listed || {}), ...Object.fromEntries(missing.map((n) => [n, add[n]])) })}</script>`;
  if (has) return s.replace(PACKAGES_RE, () => block);
  const tokens =
    /<style\b[^>]*\bdata-fil-tokens\b[^>]*>[\s\S]*?<\/style\s*>/i.exec(s);
  if (tokens)
    return (
      s.slice(0, tokens.index + tokens[0].length) +
      '\n' +
      block +
      s.slice(tokens.index + tokens[0].length)
    );
  return /<\/head\s*>/i.test(s)
    ? s.replace(/<\/head\s*>/i, (m) => `${block}\n${m}`)
    : block + '\n' + s;
}

/** `text` with the studio's runtime at the end of its body, in place of
    any it had (a model writes <script data-fil-runtime></script>), and the
    given packages its modules import listed (withGivenPackages). */
export function withRuntime(text) {
  const s = withGivenPackages(String(text || '').replace(RUNTIME_RE, ''));
  // An app with npm packages gets React from esm.sh with them (the
  // runtime loads both), so only Babel here.
  const libs = PACKAGES_RE.test(s)
    ? REACT_LIBS.filter((src) => /babel/.test(src))
    : REACT_LIBS;
  // crossorigin, so an error inside React says what it is.
  const tags =
    libs
      .map((src) => `<script data-fil-lib crossorigin src="${src}"></script>`)
      .join('\n') + `\n<script data-fil-runtime>\n${RUNTIME}\n</script>\n`;
  return /<\/body\s*>/i.test(s)
    ? s.replace(/<\/body\s*>(?![\s\S]*<\/body)/i, (m) => tags + m)
    : s + '\n' + tags;
}
/** `text` with its runtime as a model writes it, an empty
    <script data-fil-runtime>: what a model is shown of the app. */
export function bareApp(text) {
  const s = String(text || '').replace(RUNTIME_RE, '');
  return /<\/body\s*>/i.test(s)
    ? s.replace(
        /<\/body\s*>(?![\s\S]*<\/body)/i,
        (m) => `<script data-fil-runtime></script>\n${m}`,
      )
    : s + '\n<script data-fil-runtime></script>\n';
}

/** The npm packages the app may import, by version ({ name: range }, its
    data-fil-packages block), or null: an app without them has only React. */
export function packagesOf(text) {
  const m = PACKAGES_RE.exec(String(text || ''));
  if (!m) return null;
  try {
    const out = JSON.parse(m[1]);
    return out && typeof out === 'object' && !Array.isArray(out) ? out : null;
  } catch {
    return null;
  }
}

/** The app's data (its data block, read), or null. */
export function dataOf(text) {
  const m = DATA_RE.exec(String(text || ''));
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}
// JSON as a <script> holds it: a "<" can't end the block early.
const dataJson = (plain) =>
  JSON.stringify(plain ?? {}, null, 2).replace(/</g, '\\u003c');
/** `text` with `plain` (the data, as pages read it) as its data block: the
    same text when it already is. */
export function withReactData(text, data) {
  const s = String(text || '');
  // (What the studio reads references by isn't the app's data.)
  const { $refs, ...plain } = data ?? {};
  const json = dataJson(plain);
  const m = DATA_RE.exec(s);
  if (m) {
    try {
      if (JSON.stringify(JSON.parse(m[1])) === JSON.stringify(plain ?? {}))
        return s;
    } catch {
      /* written again below */
    }
    return (
      s.slice(0, m.index) +
      `<script type="application/json" data-fil-data>\n${json}\n</script>` +
      s.slice(m.index + m[0].length)
    );
  }
  const block = `<script type="application/json" data-fil-data>\n${json}\n</script>\n`;
  return /<\/head\s*>/i.test(s)
    ? s.replace(/<\/head\s*>/i, (x) => block + x)
    : block + s;
}

/** What the app has, for a card or an agent: its components (modules
    under components/), its other modules and whether it has data. */
export function appFacts(text) {
  const mods = modulesOf(text);
  const name = (p) =>
    p
      .split('/')
      .pop()
      .replace(/\.\w+$/, '');
  return {
    modules: mods.map((m) => m.path),
    components: mods
      .filter((m) => !m.style && /(^|\/)components\//.test(m.path))
      .map((m) => name(m.path)),
    pages: mods
      .filter((m) => !m.style && /(^|\/)(pages|routes|views)\//.test(m.path))
      .map((m) => name(m.path)),
    data: !!dataOf(text),
  };
}

/* ---------- pages ---------- */
// An app's pages are listed once, in src/App.jsx (REACT_SYSTEM):
//   export const pages = [{ path: '/', label: 'Home', Page: Home }, …];
// its navigation made from that list and each shown at its hash (#/about).
const APP_RE = /^src\/App\.(jsx|tsx|js|ts)$/;

/** Module `path`'s code read as a program (@babel/parser, the parser the
    preview's Babel uses), or null while it doesn't parse. */
function program(code, path = 'src/App.jsx') {
  try {
    return parse(code, {
      sourceType: 'module',
      plugins: ['jsx', ...(/\.tsx?$/.test(path) ? ['typescript'] : [])],
    }).program;
  } catch {
    return null;
  }
}
/** The pages list App's `code` declares at its top level: where its
    brackets are and each entry (an object literal) with where it is; null
    without one, or with a list written any other way (it isn't one the
    studio can keep). */
function pagesList(code, path) {
  const prog = program(code, path);
  if (!prog) return null;
  for (const st of prog.body) {
    const decl = st.type === 'ExportNamedDeclaration' ? st.declaration : st;
    if (decl?.type !== 'VariableDeclaration') continue;
    const d = decl.declarations.find(
      (x) => x.id?.type === 'Identifier' && x.id.name === 'pages',
    );
    if (!d) continue;
    const arr = d.init;
    if (
      arr?.type !== 'ArrayExpression' ||
      arr.elements.some((e) => e?.type !== 'ObjectExpression')
    )
      return null;
    return {
      open: arr.start,
      close: arr.end - 1,
      entries: arr.elements.map((e) => ({
        start: e.start,
        end: e.end,
        text: code.slice(e.start, e.end),
      })),
    };
  }
  return null;
}
/** Where App's imports end in `code`: past its last top-level import
    statement (0 when it has none, or it doesn't parse). */
export function importsEnd(code, path) {
  const prog = program(code, path);
  let end = 0;
  for (const st of prog?.body || [])
    if (st.type === 'ImportDeclaration') end = st.end;
  return end;
}
/** `code` (module `path`'s) with import `line` after its other imports. */
export function withImport(code, line, path) {
  const end = importsEnd(code, path);
  return end
    ? code.slice(0, end) + '\n' + line + code.slice(end)
    : line + '\n' + code;
}
/** How module `from` names module `to` in an import: ./components/X.jsx. */
export function importPath(from, to) {
  const a = from.split('/').slice(0, -1);
  const b = to.split('/');
  while (a.length && b.length > 1 && a[0] === b[0]) {
    a.shift();
    b.shift();
  }
  return (a.length ? '../'.repeat(a.length) : './') + b.join('/');
}
/** The module `spec` names, imported from module `from`, among `mods`: as
    Vite finds it, the file or with the extensions it tries. */
function resolveIn(from, spec, mods) {
  if (!/^\.{1,2}\//.test(spec)) return null;
  const parts = from.split('/').slice(0, -1);
  for (const p of spec.split('/'))
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  const path = parts.join('/');
  return (
    [
      path,
      `${path}.jsx`,
      `${path}.tsx`,
      `${path}.js`,
      `${path}.ts`,
      `${path}/index.jsx`,
      `${path}/index.js`,
    ].find((p) => mods.some((m) => m.path === p)) || null
  );
}
// A key's string value in an entry: path: '/about'.
const keyString = (text, key) =>
  new RegExp(
    `(?:\\b|["'])${key}["']?\\s*:\\s*(['"\`])((?:\\\\.|(?!\\1)[^\\\\\\n])*)\\1`,
  ).exec(text)?.[2] ?? null;
// The key an entry names its page's component by, and the component.
const PAGE_KEY =
  /\b(Page|page|Component|component|element)["']?\s*:\s*(<\s*)?([A-Za-z_$][\w$]*)/;

/** The app's pages as src/App.jsx lists them, in order: [{ path, label,
    component, module, title, description, image }] (module: the file it's
    in, when App imports it; title, description and image: what an entry
    gives for search engines and link previews); null when App has no such
    list. */
export function appPages(text) {
  const mods = modulesOf(text);
  const app = mods.find((m) => !m.style && APP_RE.test(m.path));
  const list = app && pagesList(app.code, app.path);
  if (!list) return null;
  const imports = new Map();
  for (const m of app.code.matchAll(
    /^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]/gm,
  ))
    imports.set(m[1], m[2]);
  const out = list.entries
    .map((e) => {
      const component = PAGE_KEY.exec(e.text)?.[3] || null;
      const spec = component && imports.get(component);
      return {
        path: keyString(e.text, 'path'),
        label:
          keyString(e.text, 'label') ??
          keyString(e.text, 'name') ??
          keyString(e.text, 'title'),
        component,
        module: spec ? resolveIn(app.path, spec, mods) : null,
        ...Object.fromEntries(
          ['title', 'description', 'image']
            .map((k) => [k, keyString(e.text, k)])
            .filter(([, v]) => v != null),
        ),
      };
    })
    .filter((p) => p.path != null);
  // Entries whose paths can't be read: not a list the studio can keep.
  return out.length === list.entries.length ? out : null;
}
/** Whether App's `code` declares `name` (an import, function, class or
    variable), so a page can't take it. */
const declares = (code, name) =>
  new RegExp(
    `(^|[\\s,{(;])(import\\s+|function\\s+|class\\s+|const\\s+|let\\s+|var\\s+)?${name}\\b\\s*(,|=|\\(|\\{|from\\b|extends\\b)`,
    'm',
  ).test(code) ||
  new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(code);
/** A component name for a new page called `name` that App and the app's
    files leave free: Name, else NamePage; null when both are taken. */
export function pageComponent(text, name) {
  const mods = modulesOf(text);
  const app = mods.find((m) => !m.style && APP_RE.test(m.path));
  if (!app || !/^[A-Z][\w$]*$/.test(name)) return null;
  for (const c of [name, `${name}Page`])
    if (
      !['App', 'React'].includes(c) &&
      !declares(app.code, c) &&
      !mods.some((m) => m.path === `src/pages/${c}.jsx`)
    )
      return c;
  return null;
}
/** A page's path as a hash route names it: "#/about/" and "about" are
    "/about", "#/" and "" are "/". */
export const routePath = (s) =>
  '/' +
  String(s || '')
    .replace(/^#?!?\/*/, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');

/** `text` with a new page: its module `src/pages/<component>.jsx` (`code`,
    plus `css` as its stylesheet beside it), imported in src/App.jsx and
    added to its pages list at `path` as `label`, written as the list's
    other entries are. Null when App has no pages list or the path is
    taken. */
export function withAppPage(text, { component, label, path, code, css }) {
  const mods = modulesOf(text);
  const app = mods.find((m) => !m.style && APP_RE.test(m.path));
  const list = app && pagesList(app.code, app.path);
  const pages = list && appPages(text);
  if (!pages || pageComponent(text, component) !== component) return null;
  if (pages.some((p) => routePath(p.path) === routePath(path))) return null;
  const file = `src/pages/${component}.jsx`;
  let s = app.code;
  // The entry, in the others' quotes and with the key they name pages by.
  const first = list.entries[0]?.text || '';
  const q = /\bpath["']?\s*:\s*(["'])/.exec(first)?.[1] || "'";
  const quote = (v) =>
    q === '"'
      ? JSON.stringify(String(v))
      : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
  const key = PAGE_KEY.exec(first);
  const value = key?.[2] ? `<${component} />` : component;
  const entry = `{ path: ${quote(path)}, label: ${quote(label)}, ${key?.[1] || 'Page'}: ${value} }`;
  const last = list.entries.at(-1);
  if (last) {
    const comma = /^\s*,/.exec(s.slice(last.end, list.close));
    const many = /\n/.test(s.slice(list.open, list.close));
    const indent = many ? /([ \t]*)$/.exec(s.slice(0, last.start))[1] : '';
    // After the last entry's comma (one added if it has none), and on a
    // line of its own after any comment that line ends with.
    if (!comma) s = s.slice(0, last.end) + ',' + s.slice(last.end);
    let at = last.end + (comma ? comma[0].length : 1);
    if (many)
      at +=
        /^[ \t]*(\/\/[^\n]*|\/\*[^\n]*?\*\/)?[ \t]*(?=\n)/.exec(
          s.slice(at),
        )?.[0].length || 0;
    s =
      s.slice(0, at) +
      (many ? '\n' + indent : ' ') +
      entry +
      (comma ? ',' : '') +
      s.slice(at);
  } else s = s.slice(0, list.open + 1) + entry + s.slice(list.open + 1);
  // Its import, after the others.
  s = withImport(s, `import ${component} from './pages/${component}.jsx';`);
  let out = withModule(text, app.path, s);
  if (css != null) out = withModule(out, `src/pages/${component}.css`, css);
  return withModule(out, file, code);
}

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** The app as a Vite project ({ path: text }): index.html with its head,
    src/main.jsx (its own, or one that mounts App), every module as its
    file, the tokens and the page's other CSS as stylesheets, the data as
    src/data.json, package.json, vite.config.js and a README. */
export function viteProject(text, { name = 'app' } = {}) {
  const s = String(text || '');
  const slug =
    String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'app';
  const files = {};
  const mods = modulesOf(s);
  for (const m of mods) files[m.path] = m.code + '\n';
  // The page's own CSS: its tokens, then any other style it has.
  const head = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(s)?.[1] || '';
  const tokens = /<style\b[^>]*\bdata-fil-tokens\b[^>]*>([\s\S]*?)<\/style\s*>/i
    .exec(head)?.[1]
    ?.trim();
  if (tokens) files['src/tokens.css'] = tokens + '\n';
  const other = [...head.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi)]
    .filter(
      ([, attrs]) =>
        !/data-fil-(tokens|module|components|design)\b/.test(attrs),
    )
    .map(([, , css]) => css.trim())
    .filter(Boolean);
  if (other.length) files['src/index.css'] = other.join('\n\n') + '\n';
  const data = dataOf(s);
  // Its data where modules import it, even when it has none yet.
  const usesData = mods.some((m) => !m.style && /data\.json['"]/.test(m.code));
  if (data || usesData)
    files['src/data.json'] = JSON.stringify(data ?? {}, null, 2) + '\n';
  // Stylesheets no module imports are the entry's.
  const imported = (p) =>
    mods.some(
      (m) =>
        !m.style &&
        new RegExp(
          `import\\s+['"][^'"]*${p.split('/').pop().replace(/[.]/g, '\\.')}['"]`,
        ).test(m.code),
    );
  const sheets = [
    tokens && 'src/tokens.css',
    other.length && 'src/index.css',
    ...mods.filter((m) => m.style && !imported(m.path)).map((m) => m.path),
  ].filter(Boolean);
  const rel = (p) => './' + p.replace(/^src\//, '');
  const main = mods.find((m) => /^src\/main\.(jsx|tsx|js)$/.test(m.path));
  const app = mods.find((m) => /^src\/App\.(jsx|tsx|js)$/.test(m.path));
  const cssImports = sheets.map((p) => `import '${rel(p)}';`).join('\n');
  if (main)
    files[main.path] = (cssImports ? cssImports + '\n' : '') + main.code + '\n';
  else
    files['src/main.jsx'] = `import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
${cssImports ? cssImports + '\n' : ''}import App from '${rel(app?.path || 'src/App.jsx').replace(/\.(jsx|tsx|js)$/, '')}';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;
  // index.html: the page's head, without the studio's blocks.
  const keep = [...head.matchAll(/<(meta|link)\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((t) => !/fil-system|fil-library|data-fil/i.test(t));
  const title =
    /<title>([\s\S]*?)<\/title>/i.exec(head)?.[1]?.trim() || esc(name);
  const lang = /<html\b[^>]*\blang="([^"]+)"/i.exec(s)?.[1] || 'en';
  files['index.html'] = `<!doctype html>
<html lang="${lang}">
  <head>
${keep.map((t) => '    ' + t).join('\n')}
    <title>${title}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/${main?.path || 'src/main.jsx'}"></script>
  </body>
</html>
`;
  files['package.json'] =
    JSON.stringify(
      {
        name: slug,
        private: true,
        version: '0.1.0',
        type: 'module',
        scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
        // Its packages, React's version among them, as its folder had them.
        dependencies: {
          react: '^18.3.1',
          'react-dom': '^18.3.1',
          ...(packagesOf(s) || {}),
        },
        devDependencies: {
          '@vitejs/plugin-react': '^6.1.1',
          vite: '^8.3.2',
          ...(mods.some((m) => /\.tsx?$/.test(m.path))
            ? { typescript: '^5.6.3' }
            : {}),
        },
      },
      null,
      2,
    ) + '\n';
  files['vite.config.js'] = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
});
`;
  files['README.md'] = `# ${
    String(name)
      .replace(/[\r\n#]+/g, ' ')
      .trim() || 'App'
  }

Made in Fil as a React app.

\`\`\`
npm install
npm run dev
\`\`\`

- \`src/App.jsx\` is the app, \`src/components/\` its components.
${data ? '- `src/data.json` is its content: change it there, and the app shows it.\n' : ''}${tokens ? '- `src/tokens.css` holds its design tokens (colours, type, spacing).\n' : ''}- \`npm run build\` writes the site to \`dist/\`.
`;
  return files;
}

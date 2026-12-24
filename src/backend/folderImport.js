import { withModule, withRuntime, modulePath } from './reactApp.js';

/* A folder dropped on the canvas, read for what it is. A React project (a
   package.json with React and its code in src/) becomes a React app as the
   studio keeps one (reactApp.js): its modules, the npm packages they import
   listed by version so they load from esm.sh, and its public/ and src/
   files hosted, which the page finds through a <base>. Any other folder
   with an index.html is a website that runs as it is: its files hosted at
   their paths and the page its index.html with a <base> to them. Only what
   the site uses is hosted (usedFiles): the folders its pages, styles and
   scripts name, never its screenshots, sources, notes or tools. Hosted files
   sit in the site-files bucket under a folder only the page names
   (folderHost.js uploads them). Pure: the studio reads the files. */

export const MB = 1024 * 1024;
// What a folder may hold: files read from it, files and bytes a site of it
// hosts, bytes in one file (the bucket's own limit; planFolder's `fileMax` can
// be smaller), and the page the studio keeps (DESIGN_MAX).
export const FOLDER_MAX = {
  read: 20000,
  files: 1500,
  bytes: 500 * MB,
  file: 50 * MB,
  page: 2 * MB,
};

// Never uploaded: what a project installs or builds for itself, version
// control, editors' and systems' files, and anything hidden (a .env).
const SKIP_DIRS = new Set([
  'node_modules',
  'bower_components',
  'jspm_packages',
  '__pycache__',
  '__MACOSX',
  'coverage',
  'venv',
  'site-packages',
  'Pods',
  'DerivedData',
  'playwright-report',
  'test-results',
  '__snapshots__',
  '__screenshots__',
  'storybook-static',
]);
const SKIP_FILES =
  /^(Thumbs\.db|desktop\.ini|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$|\.(pem|key|p12|pfx|crt|keystore)$/i;
// An app's, a library's or an Xcode project's bundle, which is a folder.
const BUNDLE =
  /\.(app|framework|xcodeproj|xcworkspace|xcassets|bundle|dSYM|photoslibrary)$/i;
/** Whether the file at `path` (in the folder) is left out. */
export const skipped = (path) =>
  String(path)
    .split('/')
    .some(
      (part, i, all) =>
        part.startsWith('.') ||
        (i < all.length - 1
          ? SKIP_DIRS.has(part) || BUNDLE.test(part)
          : SKIP_FILES.test(part)),
    );

// A storage object's name can only hold these.
const KEY_OK = /^[\w/!.*'() &$@=;:+,-]+$/;

const TYPES = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  cjs: 'text/javascript',
  json: 'application/json',
  map: 'application/json',
  webmanifest: 'application/manifest+json',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  eot: 'application/vnd.ms-fontobject',
  wasm: 'application/wasm',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  pdf: 'application/pdf',
  glsl: 'text/plain',
  vert: 'text/plain',
  frag: 'text/plain',
  hdr: 'application/octet-stream',
  exr: 'application/octet-stream',
  ktx2: 'image/ktx2',
};
/** The content type a file is served with, by its extension. */
export const typeOf = (path) =>
  TYPES[/\.([\w]+)$/.exec(String(path).toLowerCase())?.[1]] ||
  'application/octet-stream';

const CODE = /\.(jsx|tsx|js|ts|css|json)$/;
// Source files a running app never imports: types, tests, stories.
const NOT_APP =
  /(\.d\.ts|\.(test|spec|stories)\.\w+)$|(^|\/)(__tests__|__mocks__)\//;
const NEEDS_BUILD = [
  'vue',
  'svelte',
  'astro',
  '@angular/core',
  'solid-js',
  'preact',
  'qwik',
  '@builder.io/qwik',
  'nuxt',
  '@sveltejs/kit',
  'gatsby',
  '@remix-run/react',
  '@react-router/dev',
  '@tanstack/react-start',
  'vike',
  'waku',
  'expo',
  'react-native',
];
const FRAMEWORK = {
  vue: 'Vue',
  svelte: 'Svelte',
  astro: 'Astro',
  '@angular/core': 'Angular',
  'solid-js': 'Solid',
  preact: 'Preact',
  qwik: 'Qwik',
  '@builder.io/qwik': 'Qwik',
  nuxt: 'Nuxt',
  '@sveltejs/kit': 'SvelteKit',
  gatsby: 'Gatsby',
  '@remix-run/react': 'Remix',
  '@react-router/dev': 'React Router framework',
  '@tanstack/react-start': 'TanStack Start',
  vike: 'Vike',
  waku: 'Waku',
  expo: 'Expo',
  'react-native': 'React Native',
  next: 'Next.js',
};
// Built sites, where a project keeps one.
const BUILT = [
  'dist',
  'build',
  'out',
  'public',
  'docs',
  'site',
  '_site',
  'www',
];

const depsOf = (pkg) => ({
  ...(pkg?.peerDependencies || {}),
  ...(pkg?.devDependencies || {}),
  ...(pkg?.dependencies || {}),
});

/** What `files` ([{ path, size }], paths inside the folder `name`) make,
    hosting no file over `fileMax` bytes: { kind: 'react' | 'site', root, ... }
    with what to upload and what it leaves out (`upload.unused`), the site at
    the folder's top or the one in it; { kind: 'unsupported' | 'many', why } for
    a project that needs building first or a folder of several; or { kind:
    'files', files, left } for a folder that holds no site (the files the canvas
    takes are added as files are). `read(path)` resolves to a file's text. */
export async function planFolder(
  name,
  files,
  read,
  { fileMax = FOLDER_MAX.file, partial = false } = {},
) {
  const list = files.filter((f) => !skipped(f.path));
  // A folder holding one folder (as a zip unpacks): that one.
  let base = '';
  for (;;) {
    const tops = new Set(
      list.map((f) => f.path.slice(base.length).split('/')[0]),
    );
    const only = [...tops][0];
    if (
      tops.size !== 1 ||
      !list.every((f) => f.path.startsWith(base + only + '/'))
    )
      break;
    base += only + '/';
  }
  const text = async (p) => {
    try {
      return await read(p);
    } catch {
      return null;
    }
  };
  const many = (homes) => {
    const names = homes.map((d) => d.slice(base.length, -1));
    return {
      kind: 'many',
      root: base,
      why: `${name} holds ${names.length} websites and apps (${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}). Drop the one you want.`,
    };
  };
  // Too many files to read them all (`partial`, its top folders read
  // first): which site to drop instead, when it can tell.
  if (partial) {
    const has = new Set(list.map((f) => f.path));
    // A project at its top is one site (its build, when it has one).
    const top = has.has(base + 'index.html') || has.has(base + 'package.json');
    const built = top && BUILT.find((d) => has.has(`${base}${d}/index.html`));
    const homes = top ? [] : await sitesIn(list, base, text);
    if (homes.length > 1) return many(homes);
    const pick = built
      ? `${built}, its build,`
      : homes.length
        ? `${homes[0].slice(base.length, -1)}, the site in it,`
        : null;
    return {
      kind: 'unsupported',
      why: `${name} has over ${FOLDER_MAX.read.toLocaleString('en-US')} files. Drop ${pick ? `${pick} instead` : 'the folder that holds the site itself'}.`,
    };
  }
  let plan = await planAt(name, list, base, text, fileMax);
  // No site at its top (a whole project or work folder): the one in it,
  // or a word on which; with none, the files the canvas takes from it.
  if (plan.kind === 'files') {
    const homes = await sitesIn(list, base, text);
    if (homes.length > 1) return many(homes);
    if (homes.length) plan = await planAt(name, list, homes[0], text, fileMax);
    if (plan.kind === 'files') return canvasFiles(list, base);
  }
  // What stays on the computer: all it doesn't host or run, from the
  // folder dropped.
  if (plan.upload) {
    const kept = [
      ...plan.upload.files.map((f) => f.from),
      ...plan.upload.skipped,
      ...(plan.modules || []),
      plan.html,
    ].filter(Boolean);
    plan.upload.unused = unusedOf(
      list
        .filter((f) => f.path.startsWith(base))
        .map((f) => ({ path: f.path.slice(base.length), size: f.size })),
      new Set(kept.map((p) => p.slice(base.length))),
    );
  }
  return plan;
}

/** Which of a React app's `modules` (paths, `root` its project's) its
    entry imports, on and on: the one its `html` loads, else the one the
    runtime starts (reactApp.js). Read as the runtime finds an import: a
    path, "/src/…", "@/…" or "~/…", with the extensions Vite tries; a
    stylesheet's @import too. null (keep them all) when it can't know: an
    import built as it runs, or import.meta.glob. */
export async function importedFrom(modules, root, html, read) {
  const mods = new Set(modules);
  const rel = (p) => p.slice(root.length);
  const named =
    /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']\/?(src\/[^"'?#]+)["']/i.exec(
      String(html || ''),
    )?.[1];
  const code = new Map();
  const codeOf = async (m) => {
    if (!code.has(m)) code.set(m, String((await read(m)) ?? ''));
    return code.get(m);
  };
  let entry = named && mods.has(root + named) ? root + named : null;
  if (!entry)
    for (const p of [
      'src/main.jsx',
      'src/main.tsx',
      'src/main.js',
      'src/main.ts',
      'src/index.jsx',
      'src/index.tsx',
      'src/index.js',
      'src/index.ts',
    ])
      if (
        mods.has(root + p) &&
        (/^src\/main\./.test(p) ||
          /\b(createRoot|hydrateRoot|render)\s*\(/.test(await codeOf(root + p)))
      ) {
        entry = root + p;
        break;
      }
  entry ||= ['src/App.jsx', 'src/App.tsx', 'src/App.js']
    .map((p) => root + p)
    .find((p) => mods.has(p));
  if (!entry) return null;
  const find = (from, spec) => {
    spec = spec.replace(/[?#].*$/, '');
    if (/^[@~]\//.test(spec)) spec = '/src/' + spec.slice(2);
    if (!/^\.{0,2}\//.test(spec)) return null;
    const parts = spec.startsWith('/') ? [] : rel(from).split('/').slice(0, -1);
    for (const p of spec.replace(/^\//, '').split('/'))
      if (p === '..') parts.pop();
      else if (p && p !== '.') parts.push(p);
    const path = root + parts.join('/');
    return (
      [
        path,
        ...[
          '.jsx',
          '.js',
          '.tsx',
          '.ts',
          '/index.jsx',
          '/index.js',
          '/index.tsx',
          '/index.ts',
        ].map((e) => path + e),
      ].find((p) => mods.has(p)) || null
    );
  };
  const seen = new Set();
  const queue = [entry];
  while (queue.length) {
    const m = queue.pop();
    if (seen.has(m)) continue;
    seen.add(m);
    const src = (await codeOf(m))
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    // An import it builds as it runs: any module could be it.
    if (
      /\bimport\.meta\.glob\b|\bimport\s*\(\s*(?!['"][^'"`$]*['"]\s*\))[^\s)]|\brequire\s*\(\s*[^'"\s)]/.test(
        src,
      )
    )
      return null;
    const specs = /\.css$/.test(m)
      ? [...src.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/g)].map(
          (x) => x[1],
        )
      : [
          ...src.matchAll(
            /(?:\bfrom|\bimport|\brequire)\s*\(?\s*(['"])([^'"\n]+)\1/g,
          ),
        ].map((x) => x[2]);
    for (const spec of specs) {
      const to = find(m, spec);
      if (to && !seen.has(to)) queue.push(to);
    }
  }
  return seen;
}

/** The folders in `base` that hold a site or an app (an index.html, or a
    package.json with a framework), the shallowest. */
async function sitesIn(list, base, text) {
  const homes = new Set();
  for (const f of list) {
    const m =
      f.path.startsWith(base) &&
      /^(.+\/)(index\.html|package\.json)$/.exec(f.path.slice(base.length));
    if (!m) continue;
    if (m[2] === 'package.json') {
      let pkg = null;
      try {
        pkg = JSON.parse((await text(f.path)) || 'null');
      } catch {}
      const deps = depsOf(pkg);
      if (
        !(
          deps.react ||
          deps['react-dom'] ||
          deps.vite ||
          NEEDS_BUILD.concat('next').some((d) => d in deps)
        )
      )
        continue;
    }
    homes.add(base + m[1]);
  }
  const depth = (d) => d.split('/').length;
  const top = Math.min(...[...homes].map(depth));
  return [...homes].filter((d) => depth(d) === top).sort();
}

// What the canvas takes from a folder that holds no site: pictures, video,
// sound, models, Lottie and Rive animations (.lottie, .riv), PDFs, pages and
// notes; never code, sources, archives or a project's boilerplate.
const CANVAS =
  /\.(png|jpe?g|gif|webp|avif|svg|bmp|mp4|webm|mov|m4v|wav|mp3|m4a|ogg|oga|flac|aac|glb|lottie|riv|pdf|html?|md|markdown|txt|csv|tsv|rtf)$/i;
const BOILERPLATE =
  /^(readme|licen[cs]e|changelog|contributing|code_of_conduct|security|authors|notice|credits|third_party_licenses)(\.\w+)?$/i;
/** A folder of files (no site): { kind: 'files', root, files: [paths],
    left } with left what stays behind (unusedOf). */
function canvasFiles(list, base) {
  const inside = list.filter((f) => f.path.startsWith(base));
  const files = inside
    .filter((f) => CANVAS.test(f.path) && !BOILERPLATE.test(baseOf(f.path)))
    .map((f) => f.path);
  return {
    kind: 'files',
    root: base,
    files,
    left: unusedOf(
      inside.map((f) => ({ path: f.path.slice(base.length), size: f.size })),
      new Set(files.map((p) => p.slice(base.length))),
    ),
  };
}

/** What `list` makes at `root` (planFolder's kinds). */
async function planAt(name, list, root, text, fileMax) {
  const has = new Set(list.map((f) => f.path));
  let pkg = null;
  if (has.has(root + 'package.json'))
    try {
      pkg = JSON.parse((await text(root + 'package.json')) || 'null');
    } catch {
      pkg = null;
    }
  const deps = depsOf(pkg);
  const builtSite = () => {
    const sub = BUILT.find((d) => has.has(`${root}${d}/index.html`));
    return sub ? site(list, `${root}${sub}/`, text, fileMax) : null;
  };
  const framework = NEEDS_BUILD.concat('next').find((d) => d in deps);
  if (pkg && (deps.react || deps['react-dom']) && !framework) {
    const html = has.has(root + 'index.html')
      ? root + 'index.html'
      : has.has(root + 'public/index.html')
        ? root + 'public/index.html'
        : null;
    const all = list.filter(
      (f) =>
        f.path.startsWith(root + 'src/') &&
        CODE.test(f.path) &&
        !NOT_APP.test(f.path),
    );
    const app = all.some((f) =>
      /^src\/(main|index|App)\.(jsx|tsx|js|ts)$/.test(
        f.path.slice(root.length),
      ),
    );
    // Only the code its entry imports, as the app finds it.
    const reached = app
      ? await importedFrom(
          all.map((f) => f.path),
          root,
          html ? await text(html) : '',
          text,
        )
      : null;
    const modules = reached ? all.filter((f) => reached.has(f.path)) : all;
    if (app)
      return {
        kind: 'react',
        root,
        pkg,
        html,
        modules: modules.map((f) => f.path),
        // public/ at the hosted folder's root, as Vite serves it; src/'s
        // other files at their paths, for the modules that import them;
        // the ones its page and modules use.
        upload: await hostUsed(
          list.filter(
            (f) =>
              (f.path.startsWith(root + 'public/') && f.path !== html) ||
              (f.path.startsWith(root + 'src/') && !CODE.test(f.path)),
          ),
          (p) =>
            p.startsWith(root + 'public/')
              ? p.slice(root.length + 7)
              : p.slice(root.length),
          [
            ...(html ? [{ path: html, at: 'index.html' }] : []),
            ...modules.map((f) => ({
              path: f.path,
              at: f.path.slice(root.length),
            })),
          ],
          text,
          fileMax,
        ),
      };
  }
  // A project whose index.html loads its source (a Vite or other project
  // that builds first): its built site, else a word on why not.
  const source = async (p) =>
    /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']\/?src\//i.test(
      (await text(p)) || '',
    );
  if (
    has.has(root + 'index.html') &&
    !(pkg && (await source(root + 'index.html')))
  )
    return site(list, root, text, fileMax);
  const built = await builtSite();
  if (built) return built;
  if (pkg && (framework || deps.react || deps.vite))
    return {
      kind: 'unsupported',
      why: framework
        ? `${name} is a ${FRAMEWORK[framework]} project. Only React projects run on the canvas as they are: build it, then drop its build folder (dist).`
        : `${name} needs building before it runs: build it, then drop its build folder (dist).`,
    };
  return { kind: 'files', root };
}

/** The files of `list` to upload, at the hosted path `to(path)` gives
    each, none over `max` bytes: { files: [{ from, path, size }], skipped:
    [paths], bytes }. */
function hostable(list, to, max = FOLDER_MAX.file) {
  const files = [],
    left = [];
  let bytes = 0;
  for (const f of list) {
    const path = to(f.path);
    if (!path || !KEY_OK.test(path) || f.size > Math.min(max, FOLDER_MAX.file))
      left.push(f.path);
    else {
      files.push({ from: f.path, path, size: f.size });
      bytes += f.size;
    }
  }
  return { files, skipped: left, bytes };
}

/** A website at `root`: its index.html is the page, the other files of
    it that the site uses hosted at their paths. */
async function site(list, root, read, max) {
  const inside = list.filter((f) => f.path.startsWith(root));
  return {
    kind: 'site',
    root,
    html: root + 'index.html',
    upload: await hostUsed(
      inside,
      (p) => p.slice(root.length),
      [{ path: root + 'index.html', at: 'index.html' }],
      read,
      max,
    ),
  };
}

/** hostable's files of `list` that the site uses (usedFiles), read from
    `start` ([{ path, at }]: its page and modules, `at` their hosted
    path), `over` when it uses more files than a site can host, and the
    hostable files it doesn't use: `left`, and `rest` of them pages load. */
async function hostUsed(list, to, start, read, max) {
  const at = new Map(list.map((f) => [to(f.path), f]));
  const from = new Map([
    ...start.map((s) => [s.at, s.path]),
    ...[...at].map(([p, f]) => [p, f.path]),
  ]);
  const { used, over, tools } = await usedFiles(
    [...at].map(([path, f]) => ({ path, size: f.size })),
    start.map((s) => s.at),
    (p) => read(from.get(p)),
    { most: FOLDER_MAX.files },
  );
  const out = hostable(
    list.filter((f) => used.has(to(f.path))),
    to,
    max,
  );
  out.over = over;
  // What it left out that could still go up (within the largest file kept): any
  // of it when the site asks for it, and its page files (no notes, sources,
  // tools or settings) when the person adds the rest.
  out.left = hostable(
    list.filter((f) => !used.has(to(f.path))),
    to,
    max,
  ).files;
  out.rest = out.left.filter(
    (f) =>
      WEB.test(f.path) &&
      !SETTINGS.test(baseOf(f.path)) &&
      !LEFTOVER.test(baseOf(f.path)) &&
      !tools.has(f.path),
  );
  return out;
}

/* ---------- what a site uses ---------- */

// What a page loads (pages, styles, scripts, data, pictures, fonts, sound,
// video, 3D, shaders): hosted from any folder the site uses. Any other
// file (a note, a source, a script for Python) only when it's named.
const WEB =
  /\.(html?|css|m?js|jsx|json|geojson|gltf|glb|bin|drc|ktx2?|basis|hdr|exr|fbx|obj|mtl|stl|ply|usdz|vrm|svg|png|jpe?g|gif|webp|avif|apng|jxl|ico|cur|bmp|woff2?|ttf|otf|eot|mp4|webm|mov|m4v|ogv|mp3|wav|ogg|oga|m4a|aac|flac|opus|vtt|wasm|glsl|vert|frag|wgsl|riv|lottie|splinecode|webmanifest|atlas|skel)$/i;
// What an agent or a person leaves beside a site, kept only when a page
// names it: tests, and screenshots, copies and backups by their names.
const LEFTOVER =
  /\.(test|spec|stories)\.[cm]?[jt]sx?$|^(screen ?shot|screenshot|screen recording)\b|[ ._-](copy|old|backup|bak|orig|tmp)( \d+)?\.\w+$/i;
// A project's settings, which are JSON a page never reads.
const SETTINGS =
  /^(package|tsconfig([.-][\w-]+)?|jsconfig|composer|bower|deno|vercel|firebase|netlify|components|renovate|lerna|nx|turbo|angular|project|biome|eslint\.config|\.?prettierrc|app\.config)\.jsonc?$/i;
// Read for what they name.
const TEXT =
  /\.(html?|css|m?js|cjs|jsx|json|geojson|gltf|svg|mtl|atlas|webmanifest|txt|md|csv|tsv|xml)$/i;
// A script for Node (a build or a capture), which no page runs.
const TOOL =
  /\brequire\(\s*["'](?:node:)?(?:fs|path|child_process|os)["']\s*\)|\b(?:from|import)\s*["'](?:node:[\w/]+|fs|fs\/promises|path|child_process|playwright|puppeteer|@playwright\/test)["']|^#!.*\bnode\b|\bprocess\.argv\b/m;
// A run of characters an address is made of (other names are looked for
// whole); one that may be an address (with a slash or a dot in it, or a
// string's whole); the quotes around one; pictures inlined as text.
const RUN = /^[\w\-.~%@!]+$/;
const ADDRESS =
  /(?<![\w\-.~%@!/])(?:[\w\-~%@!]*[/.][\w\-.~%@!/]*|(?<=["'`])[\w\-~%@!]+(?=["'`]))/g;
const QUOTE = /["'`]/;
const INLINED =
  /data:[\w/+.-]+(?:;[\w=-]+)*;base64,[A-Za-z0-9+/=]+|[#@]\s*sourceMappingURL=\S+/g;
// A page's, a stylesheet's or a script's comments, which load nothing
// ("// shots are in notes/"): one that starts a line or follows a space.
const COMMENT = /<!--[\s\S]*?-->|(^|[\s;{}(,])(?:\/\*[\s\S]*?\*\/|\/\/[^\n]*)/g;
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const baseOf = (p) => p.slice(p.lastIndexOf('/') + 1);
/** `p` with its "." and ".." walked; null when it climbs out. */
function walkPath(p) {
  if (!/(^|\/)\.{1,2}(\/|$)|\/\/|^\/|\/$/.test(p)) return p;
  const out = [];
  for (const part of p.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join('/');
}
/** The first index of `sorted` not before `key`. */
function lowerBound(sorted, key) {
  let lo = 0,
    hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Which of a site's `files` ([{ path, size }], paths in its hosted
    folder) it uses, read from its `start` pages and modules (paths) on,
    each text `read(path)` gives searched for the addresses it names:
    { used: Set of paths, over, tools }, over when it uses more than
    `most` (and it stopped looking), tools its scripts for Node. A file it names is used; so are the
    files a page loads in a folder it names ("card/" as code builds an
    address in it, "card/" and every folder in it; "models" or a folder
    named in an address it builds, under a folder it uses), and the file
    such an address ends in, under one; at its root, only what's named.
    Never its scripts for Node, a project's settings, or tests,
    screenshots, copies and backups it doesn't name. */
export async function usedFiles(files, start, read, { most = Infinity } = {}) {
  const paths = new Set(files.map((f) => f.path));
  const sorted = [...paths].sort();
  const dirs = new Set();
  for (const p of paths)
    for (let d = parentOf(p); d; d = parentOf(d)) dirs.add(d);
  // Names that aren't one run of address characters, looked for whole.
  const odd = [...paths].filter((p) => !RUN.test(baseOf(p)));
  const named = new Set(),
    folders = new Set(),
    trees = new Set(),
    pieces = new Set(),
    ends = new Set(),
    tools = new Set(),
    seen = new Set(),
    done = new Map();
  const scan = (at, text) => {
    const dir = parentOf(at);
    const here = done.get(dir) || done.set(dir, new Set()).get(dir),
      top = done.get('') || done.set('', new Set()).get('');
    let s = String(text).replace(INLINED, '');
    if (/\.(html?|css|[mc]?jsx?)$/i.test(at)) s = s.replace(COMMENT, '$1');
    // A word (a name in code, or prose) is no address unless it's a
    // string; each address is looked at once from a folder.
    for (const m of s.matchAll(ADDRESS)) {
      let tok = m[0];
      if (tok.length > 400 || tok.startsWith('//')) continue;
      const quoted =
        QUOTE.test(s[m.index - 1] || '') &&
        QUOTE.test(s[m.index + tok.length] || '');
      const key = quoted ? '"' + tok : tok,
        was = tok.startsWith('/') ? top : here;
      if (was.has(key)) continue;
      was.add(key);
      if (!/[a-z\d]/i.test(tok)) continue;
      if (tok.includes('%'))
        try {
          tok = decodeURIComponent(tok);
        } catch {}
      const slash = tok.endsWith('/');
      let found = false;
      for (const r of tok.startsWith('/')
        ? [walkPath(tok)]
        : [...new Set([walkPath(dir + '/' + tok), walkPath(tok)])]) {
        if (!r) continue;
        if (paths.has(r)) (named.add(r), (found = true));
        else if (dirs.has(r))
          ((slash ? trees : folders).add(r), (found = true));
        else if (!slash && baseOf(r).length >= 2) {
          // The start of names an address is built from ("img/frame_").
          for (
            let i = lowerBound(sorted, r);
            i < sorted.length && sorted[i].startsWith(r);
            i++
          )
            if (!sorted[i].slice(r.length).includes('/'))
              (named.add(sorted[i]), (found = true));
        }
      }
      // Part of an address built from others: the folders it names, and
      // the file it ends in ("/map.json" in `${level}/map.json`).
      if (!found && (quoted || /[/.]/.test(tok))) {
        for (const part of tok.split('/'))
          if (part && part !== '.' && part !== '..') pieces.add(part);
        if (!slash && tok.includes('/')) ends.add(baseOf(tok));
      }
    }
    for (const p of odd) if (s.includes(baseOf(p))) named.add(p);
  };
  // Folders the site uses: its root, the ones named, each one in a named
  // tree, and one named in part under a folder it uses or names a file in.
  const usedDir = new Map([['', true]]);
  let namedIn = new Set();
  const isUsed = (d) => {
    if (usedDir.has(d)) return usedDir.get(d);
    let yes = folders.has(d);
    for (let t = d; !yes && t; t = parentOf(t)) yes = trees.has(t);
    if (!yes && pieces.has(baseOf(d)))
      yes = namedIn.has(parentOf(d)) || isUsed(parentOf(d));
    usedDir.set(d, yes);
    return yes;
  };
  // A file an address built in a folder it uses ends in.
  const ended = (p) => {
    if (!ends.has(baseOf(p))) return false;
    for (let d = parentOf(parentOf(p)); d; d = parentOf(d))
      if (isUsed(d)) return true;
    return false;
  };
  // A page file in a folder it uses (not its root, where variants and
  // leftovers pile up: a file there is used when it's named).
  const keeps = (p) =>
    !tools.has(p) &&
    (named.has(p) ||
      (WEB.test(p) &&
        !SETTINGS.test(baseOf(p)) &&
        !LEFTOVER.test(baseOf(p)) &&
        ((parentOf(p) && isUsed(parentOf(p))) || ended(p))));
  // Its own pages, which its others link back to.
  for (const p of start) if (paths.has(p)) named.add(p);
  let queue = [...start];
  while (queue.length) {
    for (const p of queue) {
      seen.add(p);
      let text = null;
      try {
        text = await read(p);
      } catch {}
      if (text == null) continue;
      // A tool's script, unless a page loads it.
      if (
        /\.[mc]?js$/i.test(p) &&
        !start.includes(p) &&
        TOOL.test(text) &&
        !named.has(p)
      ) {
        tools.add(p);
        continue;
      }
      scan(p, text);
    }
    usedDir.clear();
    usedDir.set('', true);
    namedIn = new Set([...named].map(parentOf));
    const used = [...paths].filter(keeps);
    if (used.length > most) return { used: new Set(used), over: true, tools };
    queue = used.filter((p) => !seen.has(p) && TEXT.test(p));
  }
  // The scripts it left out that are tools, so "the rest" never adds them.
  const sizes = new Map(files.map((f) => [f.path, f.size]));
  for (const p of paths)
    if (
      !seen.has(p) &&
      /\.[mc]?js$/i.test(p) &&
      !keeps(p) &&
      (sizes.get(p) || 0) < 2 * 1024 * 1024
    )
      try {
        if (TOOL.test((await read(p)) || '')) tools.add(p);
      } catch {}
  return { used: new Set([...paths].filter(keeps)), over: false, tools };
}

/** What a site leaves out of `files` ([{ path, size }]) when it uses
    `used` (paths): { count, bytes, names }, names the folders left out whole
    ("notes/") and the other files, biggest first. */
export function unusedOf(files, used) {
  const live = new Set(['']);
  for (const p of used)
    for (let d = parentOf(p); d && !live.has(d); d = parentOf(d)) live.add(d);
  const groups = new Map();
  let bytes = 0;
  for (const f of files) {
    if (used.has(f.path)) continue;
    bytes += f.size || 0;
    // The topmost folder it's in that's left out whole, else itself.
    const parts = f.path.split('/');
    let name = f.path;
    for (let i = 1; i < parts.length; i++) {
      const d = parts.slice(0, i).join('/');
      if (!live.has(d)) {
        name = d + '/';
        break;
      }
    }
    groups.set(name, (groups.get(name) || 0) + (f.size || 0));
  }
  const count = files.filter((f) => !used.has(f.path)).length;
  return {
    count,
    bytes,
    names: [...groups].sort((a, b) => b[1] - a[1]).map(([n]) => n),
  };
}

/* ---------- paths ---------- */

/** The names at the top of a hosted folder: { dirs, files }. */
export function topNames(paths) {
  const dirs = new Set(),
    files = new Set();
  for (const p of paths) {
    const [first, ...rest] = String(p).split('/');
    if (!first) continue;
    (rest.length ? dirs : files).add(first);
  }
  return { dirs: [...dirs], files: [...files] };
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** An alternation of the hosted folder's top names: a folder with a slash
    after it, a file whole. */
function namesAlt({ dirs = [], files = [] } = {}) {
  const names = [
    ...dirs.map((d) => escRe(d) + '/'),
    ...files.map((f) => escRe(f) + '(?=[\'"`)?#\\s,])'),
  ];
  return names.length ? `(?:${names.join('|')})` : null;
}
// "/name…" after a quote, a url( or a srcset's comma: an address on the
// site's own root, as a server would serve it.
const rootRef = (alt) =>
  new RegExp(`((?:["'\`]|url\\(\\s*["']?|,\\s+))/(?=${alt})`, 'g');
// Just before an address: an import's.
const IMPORTED = /\b(?:from|import)\s*\(?\s*["'`]$/;
const imported = (s, at, pre) =>
  IMPORTED.test(s.slice(Math.max(0, at - 16), at + pre.length));

/** `text` with its addresses on the site's root ("/images/a.png") made
    relative to the page ("images/a.png"), so they're found through its
    <base> wherever the files are hosted. In a module's `code`, imports
    stay as they are (the runtime finds those itself). */
export function pageRelative(text, names, { code = false } = {}) {
  const alt = namesAlt(names);
  if (!alt) return String(text);
  return String(text).replace(rootRef(alt), (m, pre, at, s) =>
    code && imported(s, at, pre) ? m : pre,
  );
}
/** A hosted file at `path` with those addresses relative to it where the
    browser reads them from there (a stylesheet's url()s, a script's
    imports, a page's links) and to the page where it reads them from the
    page (a script's other addresses). */
export function fileRelative(path, text, names) {
  const alt = namesAlt(names);
  if (!alt) return String(text);
  const up = '../'.repeat(String(path).split('/').length - 1) || './';
  if (/\.(css|html?)$/i.test(path))
    return String(text).replace(rootRef(alt), `$1${up}`);
  if (!/\.m?js$/i.test(path)) return String(text);
  return String(text).replace(
    rootRef(alt),
    (m, pre, at, s) => pre + (imported(s, at, pre) ? up : ''),
  );
}

// Runs first in a page with hosted files. The page's frame has no origin
// of its own, so every file it loads is another site's: a picture loaded
// without CORS would taint the canvas a script draws it on (no pixels to
// read, no WebGL texture). Pictures and videos from the hosted folder, which
// allows any site, load with CORS unless the page says otherwise. A hosted file
// it can't load is said to the studio (fil-missing).
function hostedShim() {
  var base = document.baseURI;
  var hosted = function (v) {
    try {
      var u = new URL(v, document.baseURI).href;
      return u.indexOf(base) === 0 ? u : null;
    } catch (e) {
      return null;
    }
  };
  // A hosted file the page asked for and didn't get (a file left out when
  // its folder was dropped, which the studio can still add): said to the
  // studio, which reloads the page once it's added.
  var told = {};
  var missing = function (v) {
    var u = v && hosted(v);
    if (!u || told[(u = u.split(/[?#]/)[0])]) return;
    told[u] = 1;
    try {
      parent.postMessage({ type: 'fil-missing', url: u }, '*');
    } catch (e) {}
  };
  window.addEventListener('message', function (e) {
    if (
      e.source === parent &&
      e.data &&
      e.data.type === 'fil-reload' &&
      e.data.base === base
    )
      location.reload();
  });
  window.addEventListener(
    'error',
    function (e) {
      var t = e.target;
      if (t && t !== window && t.getAttribute)
        missing(t.currentSrc || t.src || t.href);
    },
    true,
  );
  var get = window.fetch;
  if (get)
    window.fetch = function (input) {
      var u = typeof input === 'string' ? input : input && input.url;
      return get.apply(this, arguments).then(function (r) {
        if (r.status === 404) missing(u);
        return r;
      });
    };
  var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) {
    this.addEventListener('load', function () {
      if (this.status === 404) missing(u);
    });
    return open.apply(this, arguments);
  };
  var watch = function (el, v) {
    if (!hosted(v)) return;
    // Pictures and videos from the hosted folder load with CORS unless
    // the page says otherwise; one that fails is said.
    if (el.getAttribute('crossorigin') == null) el.crossOrigin = 'anonymous';
    if (!el.__filWatched) {
      el.__filWatched = 1;
      el.addEventListener('error', function () {
        missing(el.currentSrc || el.src);
      });
    }
  };
  [window.HTMLImageElement, window.HTMLMediaElement].forEach(function (C) {
    var d = C && Object.getOwnPropertyDescriptor(C.prototype, 'src');
    if (!d || !d.set) return;
    Object.defineProperty(C.prototype, 'src', {
      configurable: true,
      enumerable: d.enumerable,
      get: d.get,
      set: function (v) {
        watch(this, v);
        d.set.call(this, v);
      },
    });
  });
  var set = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (k, v) {
    if (
      String(k).toLowerCase() === 'src' &&
      (this instanceof HTMLImageElement || this instanceof HTMLMediaElement)
    )
      watch(this, v);
    return set.call(this, k, v);
  };
  // Nor has it storage or cookies, and asking throws: storage that lasts
  // while the page is shown, and no cookies.
  ['localStorage', 'sessionStorage'].forEach(function (k) {
    try {
      return void window[k].length;
    } catch (e) {}
    var m = {};
    var store = {
      getItem: function (x) {
        return Object.prototype.hasOwnProperty.call(m, x) ? m[x] : null;
      },
      setItem: function (x, v) {
        m[x] = String(v);
      },
      removeItem: function (x) {
        delete m[x];
      },
      clear: function () {
        m = {};
      },
      key: function (i) {
        return Object.keys(m)[i] || null;
      },
    };
    Object.defineProperty(store, 'length', {
      get: function () {
        return Object.keys(m).length;
      },
    });
    try {
      Object.defineProperty(window, k, { configurable: true, value: store });
    } catch (e) {}
  });
  try {
    void document.cookie;
  } catch (e) {
    try {
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function () {
          return '';
        },
        set: function () {},
      });
    } catch (e2) {}
  }
}
/** What a page with hosted files at `base` starts its head with: the
    <base> its relative addresses are read from, and hostedShim. */
export const hostedHead = (base) =>
  `<base href="${String(base).replace(/"/g, '&quot;')}">\n<script data-fil-hosted>(${hostedShim.toString()})();</script>`;

/** `html` with a <base> to `base` first in its head (in place of a
    relative one it has), so its relative addresses reach its files. */
export function withBase(html, base) {
  const tag = hostedHead(base);
  let s = String(html).replace(
    /<base\b[^>]*\bhref\s*=\s*["'](?!https?:)[^"']*["'][^>]*>\s*/i,
    '',
  );
  if (/<base\b[^>]*\bhref\s*=/i.test(s)) return s;
  const head = /<head\b[^>]*>/i.exec(s);
  if (head)
    return (
      s.slice(0, head.index + head[0].length) +
      '\n' +
      tag +
      s.slice(head.index + head[0].length)
    );
  const doc = /<html\b[^>]*>/i.exec(s);
  if (doc)
    return (
      s.slice(0, doc.index + doc[0].length) +
      '\n<head>\n' +
      tag +
      '\n</head>' +
      s.slice(doc.index + doc[0].length)
    );
  return `<!doctype html>\n<html>\n<head>\n${tag}\n</head>\n<body>\n${s}\n</body>\n</html>\n`;
}

/** A website's page: its index.html with a <base> to its hosted files
    (none when nothing was hosted) and its root addresses relative. */
export function sitePage(html, { base, names }) {
  let s = String(html);
  if (!/^\s*(<!--[\s\S]*?-->\s*)*(<!doctype html|<html[\s>])/i.test(s))
    s = `<!doctype html>\n${/<html[\s>]/i.test(s) ? s : `<html>\n<head></head>\n<body>\n${s}\n</body>\n</html>\n`}`;
  if (names) s = pageRelative(s, names);
  return base ? withBase(s, base) : s;
}

/* ---------- React ---------- */

// What a browser has that npm doesn't: Node's own modules.
const NODE = new Set([
  'fs',
  'path',
  'os',
  'url',
  'crypto',
  'http',
  'https',
  'stream',
  'util',
  'events',
  'buffer',
  'child_process',
  'zlib',
  'net',
  'tls',
  'module',
  'process',
  'assert',
  'worker_threads',
  'readline',
  'vm',
]);
const pkgName = (spec) => {
  const p = spec.split('/');
  return spec.startsWith('@') ? p.slice(0, 2).join('/') : p[0];
};
/** The npm packages `code` imports (bare specifiers, by package). */
export function importedPackages(code) {
  const out = new Set();
  const src = String(code)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  for (const m of src.matchAll(
    /(?:\bfrom|\bimport|\brequire)\s*\(?\s*(['"])([^'"\n]+)\1/g,
  )) {
    const s = m[2];
    if (/^(\.|\/|[@~]\/|[a-z][\w+.-]*:)/i.test(s)) continue;
    const name = pkgName(s);
    if (
      !NODE.has(name) &&
      !name.startsWith('@types/') &&
      /^(@[\w.-]+\/)?[\w.-]+$/.test(name)
    )
      out.add(name);
  }
  return out;
}
/** A version range as esm.sh reads it: "^1.2.3", "~1.2", "1.2.3", a tag or
    an alias ("npm:three@0.128.0"); "" (the latest) for one it can't
    (">=18 <20", a git or file link). */
export function cleanRange(v) {
  const s = String(v ?? '').trim();
  // An alias: the package it names, at its version.
  const alias = /^npm:(@?[\w.-]+(?:\/[\w.-]+)?)(?:@(.+))?$/.exec(s);
  if (alias)
    return `npm:${alias[1]}${alias[2] && cleanRange(alias[2]) ? '@' + cleanRange(alias[2]) : ''}`;
  if (/^[\^~]?\d+(\.[\dx*]+){0,2}(-[\w.]+)?$/.test(s))
    return s.replace(/\.[x*]/g, '');
  if (/^[a-z][\w-]*$/i.test(s) && s !== 'latest' && s !== 'x') return s;
  const first = /^([\^~]?\d+(?:\.\d+){0,2})(?:\s|$|\s*\|\|)/.exec(s);
  return first ? first[1] : '';
}

const TAILWIND =
  /@import\s+(url\()?["']tailwindcss["']|@tailwind\s+(base|components|utilities)\b/;
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// A tag of the folder's index.html head the app keeps: what it shows and
// loads (meta, links, title, styles, outside scripts), not its entry.
const HEAD_TAG =
  /<(title)\b[^>]*>[\s\S]*?<\/title\s*>|<(style)\b[^>]*>[\s\S]*?<\/style\s*>|<(script)\b[^>]*>[\s\S]*?<\/script\s*>|<(meta|link)\b[^>]*>/gi;

/** The Fil React app made from a project: { text, warnings }. `modules`
    are [{ path, code }] with paths from the project's root (src/App.jsx),
    `html` its index.html (or null), `pkg` its package.json, `base` where
    its files are hosted (or null) and `names` the hosted folder's top
    names (topNames). */
export function reactApp({ name, pkg, html, modules, base, names }) {
  const warnings = [];
  // Create React App's public/index.html names its folder so.
  const page = String(html || '').replace(/%PUBLIC_URL%\/?/g, '');
  // Its entry as index.html loads it, when that's in src/.
  const entry =
    /<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']\/?(src\/[^"'?#]+)["']/i.exec(
      page,
    )?.[1] || null;
  const mods = [];
  for (const m of modules) {
    let path = m.path;
    if (modulePath(path) !== path) {
      warnings.push(`${path} (its name has characters a module can't)`);
      continue;
    }
    // An entry by another name is the app's main, as the runtime finds it.
    if (
      path === entry &&
      /^src\/[\w.-]+\.(jsx|tsx|js|ts)$/.test(path) &&
      !/^src\/(main|index)\./.test(path) &&
      !modules.some((x) => /^src\/main\.(jsx|tsx|js|ts)$/.test(x.path))
    )
      path = `src/main.${path.split('.').pop()}`;
    mods.push({
      path,
      code: names
        ? pageRelative(m.code, names, { code: !/\.css$/.test(path) })
        : String(m.code),
    });
  }
  // Its packages: the ones its modules import, at its package.json's
  // versions, React's always.
  const deps = {
    ...(pkg?.peerDependencies || {}),
    ...(pkg?.devDependencies || {}),
    ...(pkg?.dependencies || {}),
  };
  const used = new Set(['react', 'react-dom']);
  for (const m of mods)
    if (!/\.(css|json)$/.test(m.path))
      for (const p of importedPackages(m.code)) used.add(p);
  const packages = {};
  for (const p of [...used].sort())
    packages[p] =
      cleanRange(deps[p] ?? (p === 'react-dom' ? deps.react : '')) ||
      (p === 'react' || p === 'react-dom' ? '^18.3.1' : '');
  // The head it keeps, and its body without its entry.
  const head = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(page)?.[1] || '';
  const kept = [];
  let title = null;
  for (const m of head.matchAll(HEAD_TAG)) {
    const tag = m[0];
    if (m[1]) {
      title = tag;
      continue;
    }
    if (m[4] && /\b(charset|name=["']viewport["'])/i.test(tag)) continue;
    if (
      m[3] &&
      (/\btype=["']module["']/i.test(tag) ||
        /\bsrc=["']\/?src\//i.test(tag) ||
        /\/@vite\/|\/@react-refresh/.test(tag))
    )
      continue;
    kept.push(names ? pageRelative(tag, names) : tag);
  }
  let body = (/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(page)?.[1] || '')
    .replace(
      /<script\b[^>]*\btype=["']module["'][^>]*>[\s\S]*?<\/script\s*>\s*/gi,
      '',
    )
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>\s*/gi, '')
    .trim();
  if (!/\bid=["'](root|app)["']/.test(body))
    body = `<div id="root"></div>${body ? '\n' + body : ''}`;
  if (names) body = pageRelative(body, names);
  const lang = /<html\b[^>]*\blang=["']([\w-]+)["']/i.exec(page)?.[1] || 'en';
  let text = `<!doctype html>
<html lang="${lang}">
<head>
${base ? hostedHead(base) + '\n' : ''}<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${title || `<title>${esc(pkg?.name || name)}</title>`}
${kept.length ? kept.join('\n') + '\n' : ''}<script type="application/json" data-fil-packages>
${JSON.stringify(packages, null, 2).replace(/</g, '\\u003c')}
</script>
</head>
<body>
${body}
<script data-fil-runtime></script>
</body>
</html>
`;
  // Stylesheets first (in the head), then the code, the entry last.
  const order = (m) =>
    /\.css$/.test(m.path)
      ? 0
      : /^src\/(main|index)\./.test(m.path)
        ? 3
        : /^src\/App\./.test(m.path)
          ? 2
          : 1;
  for (const m of [...mods].sort(
    (a, b) => order(a) - order(b) || a.path.localeCompare(b.path),
  )) {
    text = withModule(text, m.path, m.code);
    // A stylesheet that uses Tailwind, which the runtime compiles: the
    // browser leaves it be (its @import "tailwindcss" isn't a file here).
    if (/\.css$/.test(m.path) && TAILWIND.test(m.code))
      text = text.replace(
        `<style data-fil-module="${m.path}">`,
        `<style type="text/tailwindcss" data-fil-module="${m.path}">`,
      );
  }
  return { text: withRuntime(text), warnings, packages };
}

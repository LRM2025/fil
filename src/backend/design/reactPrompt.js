import { PROMPT_MAX } from './pagePrompt.js';

/* A React app as a prompt that builds it in another tool (Claude Code,
   Cursor, Lovable, v0), as Copy prompt gives a page (pagePrompt.js): what
   the app is (its pages and their addresses, its components, its look and
   its content), how to run it, then every file of its Vite project in full
   (reactApp.js viteProject), its library pictures by links that work for a
   day. Written from the app itself, with no model, so it's instant, free
   and exactly the app. Pure. */

const ADDRESS =
  /facet:asset\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/g;
// The files in the order someone reads a project: how it runs, its app,
// its pages and components, its content, its styles.
const rank = (p) =>
  p === 'package.json'
    ? 0
    : p === 'index.html'
      ? 1
      : p === 'vite.config.js'
        ? 2
        : /^src\/main\./.test(p)
          ? 3
          : /^src\/App\./.test(p)
            ? 4
            : /^src\/pages\//.test(p)
              ? 5
              : /^src\/components\//.test(p)
                ? 6
                : p === 'src/data.json'
                  ? 7
                  : /\.css$/.test(p)
                    ? 8
                    : p === 'README.md'
                      ? 10
                      : 9;
const LANG = {
  js: 'js',
  jsx: 'jsx',
  ts: 'ts',
  tsx: 'tsx',
  css: 'css',
  json: 'json',
  html: 'html',
  md: 'md',
};
const list = (xs) =>
  xs.length > 1
    ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`
    : xs[0] || '';
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const stem = (p) =>
  String(p)
    .split('/')
    .pop()
    .replace(/\.\w+$/, '');

/** The prompt for React app `name`: `files` its Vite project (path →
    text), `pages` its pages ([{ path, label, module }], appPages), `tokens`
    its design system's ([{ name, value, type }]), `data` its content (the
    data block, plain), `links` its library pictures' lasting links (id →
    url; `until` when they stop working). At most `max` characters: files
    that don't fit are named at the end. { text, pictures, files, left }. */
export function reactPrompt({
  name = 'App',
  files = {},
  pages = [],
  tokens = [],
  data = null,
  links = new Map(),
  until = null,
  max = PROMPT_MAX,
}) {
  const title =
    String(name)
      .replace(/[\r\n"]+/g, ' ')
      .trim() || 'App';
  // Library pictures by their links, else said to be added.
  const seen = new Set();
  const swap = (t) =>
    String(t).replace(ADDRESS, (m, id) => {
      seen.add(id);
      return links.get(id) || `/images/picture-${id.slice(0, 8)}.png`;
    });
  const paths = Object.keys(files).sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b),
  );
  const body = Object.fromEntries(paths.map((p) => [p, swap(files[p])]));
  const linked = [...seen].filter((id) => links.has(id));
  const missing = seen.size - linked.length;

  const comps = paths
    .filter((p) => /^src\/components\/.+\.(jsx|tsx|js|ts)$/.test(p))
    .map(stem);
  const colours = tokens.filter((t) => t.type === 'color').slice(0, 12);
  // (A font that's another variable is that one's.)
  const fonts = [
    ...new Set(
      tokens
        .filter((t) => t.type === 'fontFamily' && !/^\s*var\(/.test(t.value))
        .map((t) => String(t.value).split(',')[0].replace(/['"]/g, '').trim()),
    ),
  ]
    .filter(Boolean)
    .slice(0, 4);
  const content =
    data && typeof data === 'object' && !Array.isArray(data)
      ? Object.entries(data).slice(0, 10)
      : [];
  const day = until
    ? new Date(until).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
    : null;

  const out = [
    `# Build "${title}", a React app made in Fil`,
    '',
    `Build this React app exactly as it is in Fil: a Vite project with React. Every file of the project is below, in full. Create each one at its path as given, then run it. Keep the code as it is unless you're asked to change something.`,
    '',
    '## What it is',
    '',
    ...(pages.length
      ? [
          `- ${plural(pages.length, 'page')}: ${list(pages.map((p) => `${p.label || stem(p.module || p.path)} (\`${p.path}\`${p.module ? `, \`${p.module}\`` : ''})`))}. \`src/App.jsx\` lists them and shows the one at the address.`,
        ]
      : ['- One page: `src/App.jsx`.']),
    ...(comps.length
      ? [`- Its components, in \`src/components/\`: ${list(comps)}.`]
      : []),
    ...(colours.length || fonts.length
      ? [
          `- Its look, in \`src/tokens.css\` (CSS variables the styles use):${colours.length ? ` ${list(colours.map((t) => `\`${t.name}\` ${t.value}`))}` : ''}${colours.length && fonts.length ? ';' : ''}${fonts.length ? ` ${fonts.length === 1 ? 'the font' : 'fonts'} ${list(fonts)}` : ''}.`,
        ]
      : []),
    ...(content.length
      ? [
          `- Its content, in \`src/data.json\`, which its pages read: ${list(content.map(([k, v]) => (Array.isArray(v) ? `${k} (${plural(v.length, 'item')})` : `${k}`)))}. Change the words there and the app shows them.`,
        ]
      : []),
    ...(seen.size
      ? [
          `- ${plural(seen.size, 'picture')} from Fil's library${linked.length ? `, by links that work${day ? ` until ${day}` : ' for a day'}: download each into \`public/images/\` and point to it there (\`/images/…\`)` : ''}.${missing ? ` ${plural(missing, 'picture')} couldn't be linked: put a picture at ${missing === 1 ? 'its' : 'each'} \`/images/picture-….png\` path in \`public/\`.` : ''}`,
        ]
      : []),
    '',
    '## How to run it',
    '',
    '1. Create every file below at its path, exactly as given.',
    '2. `npm install`, then `npm run dev`, and open the address it prints.',
    '3. `npm run build` writes the site to `dist/`.',
    '',
    '## The files',
    '',
  ];
  let size = out.join('\n').length;
  const left = [];
  for (const p of paths) {
    const block = [
      `### ${p}`,
      '',
      '```' + (LANG[p.split('.').pop()] || ''),
      body[p].replace(/\s+$/, ''),
      '```',
      '',
    ].join('\n');
    // (The rest named, once one doesn't fit.)
    if (left.length || size + block.length + 200 > max) {
      left.push(p);
      continue;
    }
    out.push(block);
    size += block.length + 1;
  }
  if (left.length)
    out.push(
      `${plural(left.length, 'file')} didn't fit in this prompt: ${list(left.map((p) => `\`${p}\``))}. Download the app from Fil as a Vite project for every file.`,
      '',
    );
  return {
    text:
      out
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim() + '\n',
    pictures: seen.size,
    files: paths.length - left.length,
    left,
  };
}

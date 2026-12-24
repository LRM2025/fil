/* A React app that stops with an error when it runs (reactApp.js's runtime
   posts it to the editor): what the editor shows of it, and the request
   that asks the agent to fix it, with the module it stops in and the lines
   around the one it names, so the agent looks there first. Pure. */

/** The line an error names ("src/App.jsx: … (12:4)"), or null. */
export const lineOf = (msg) =>
  Number(/\((\d+):\d+\)/.exec(msg || '')?.[1]) || null;

/** An error's first line, for a bar: without the module it names, which
    the bar says on its own. */
export function errorLine(msg, path = null) {
  const first = String(msg || '')
    .split('\n')[0]
    .trim();
  return (
    (path && first.startsWith(path + ':')
      ? first.slice(path.length + 1).trim()
      : first) || 'The app stopped with an error.'
  );
}

const EXCERPT = 12;
const MOST = 2400;

/** Lines `line` ± EXCERPT of `code`, numbered, the one named marked. */
export function excerpt(code, line) {
  const all = String(code || '').split('\n');
  if (!line || line > all.length)
    return all
      .slice(0, 60)
      .map((l, i) => `${String(i + 1).padStart(4)} | ${l}`)
      .join('\n');
  const from = Math.max(1, line - EXCERPT),
    to = Math.min(all.length, line + EXCERPT);
  const out = [];
  for (let n = from; n <= to; n++)
    out.push(
      `${n === line ? '>' : ' '}${String(n).padStart(3)} | ${all[n - 1]}`,
    );
  return out.join('\n');
}

/** The request for the agent to fix `error` ({ error, path }: what the
    runtime said and the module it names, if it named one), `code` that
    module's code. `after`: the agent's own change just made it stop.
    Returns { text, layer } (layer: the agent's focus, or null). */
export function fixRequest(
  { error, path = null },
  { code = '', after = false } = {},
) {
  const words = String(error || 'The app stopped with an error.')
    .trim()
    .slice(0, 900);
  const line = lineOf(words);
  const text = `${after ? 'That change stopped the app with an error when it runs' : 'The app stops with an error when it runs'}:\n\n${words}\n\nFix what causes it, changing only what’s needed so the app runs again, and keep everything else as it is.`;
  if (!path) return { text, layer: null };
  const file = path.split('/').pop();
  return {
    text,
    layer: {
      name: line ? `${file}:${line}` : file,
      path,
      text: `Where the app stops: ${path}${line ? `, line ${line}` : ''}.\n${excerpt(code, line)}`.slice(
        0,
        MOST,
      ),
    },
  };
}

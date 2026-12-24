import { htmlToJsx } from './htmlToJsx.js';

/* Copy as code in the Design tab: a selected layer as HTML, as a React
   component or as its CSS, for a developer to take away. What it needs goes
   with it: the variables it uses and its Tablet and Phone rules. Pure, on
   text and elements. */

const EDITOR_ATTR = /\s(?:data-fil-[\w-]+|data-name)(?:="[^"]*")?/g;

/** A layer's markup with what only the editor reads taken out. */
export const cleanMarkup = (html) =>
  String(html || '')
    .replace(EDITOR_ATTR, '')
    .trim();

/** The custom properties `text` uses, and those they use, from `tokens`
    ([{ name, value }]). */
export function usedTokens(text, tokens) {
  const by = new Map((tokens || []).map((t) => [t.name, t]));
  const seen = new Map();
  const walk = (s) => {
    for (const m of String(s).matchAll(/var\(\s*(--[\w-]+)/g)) {
      const t = by.get(m[1]);
      if (t && !seen.has(t.name)) {
        seen.set(t.name, t);
        walk(t.value);
      }
    }
  };
  walk(text);
  return [...seen.values()];
}

/** The `:root` block for `tokens`, or ''. */
export const rootBlock = (tokens) =>
  tokens?.length
    ? `:root {\n${tokens.map((t) => `  ${t.name}: ${t.value};`).join('\n')}\n}`
    : '';

/** The design classes `html` carries (fd-…). */
export const designClasses = (html) => [
  ...new Set([...String(html).matchAll(/\bfd-[a-z0-9]+\b/g)].map((m) => m[0])),
];

/** `sheet`'s rules (cssValues.js parseSheet) for `classes` at each size, as
    media queries, from `parts` ([{ id, media, px }]). */
export function sizeRules(sheet, classes, parts) {
  const out = [];
  for (const p of parts || []) {
    const rules = classes
      .map((c) => [c, sheet?.[p.id]?.[c]])
      .filter(([, r]) => r && Object.keys(r).length)
      .map(
        ([c, r]) =>
          `  .${c} {\n${Object.entries(r)
            .map(([k, v]) => `    ${k}: ${v};`)
            .join('\n')}\n  }`,
      );
    if (rules.length)
      out.push(`@media (${p.media}: ${p.px}px) {\n${rules.join('\n')}\n}`);
  }
  return out.join('\n');
}

/** The layer as HTML: a <style> with what it needs, then its markup. */
export function asHtml(html, { sheet, tokens, parts, rules = '' } = {}) {
  const clean = cleanMarkup(html);
  const css = [
    rootBlock(usedTokens(clean + rules, tokens)),
    rules || sizeRules(sheet, designClasses(clean), parts),
  ]
    .filter(Boolean)
    .join('\n');
  return css ? `<style>\n${css}\n</style>\n${clean}` : clean;
}

const componentName = (name) => {
  const s = String(name || '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return /^[A-Z]/.test(s) ? s : `Layer${s}`;
};

/** The layer as a React component; `toJsx` as htmlToJsx. */
export function asReact(
  html,
  name,
  { sheet, tokens, parts, rules = '', toJsx = htmlToJsx } = {},
) {
  const clean = cleanMarkup(html);
  const css = [
    rootBlock(usedTokens(clean + rules, tokens)),
    rules || sizeRules(sheet, designClasses(clean), parts),
  ]
    .filter(Boolean)
    .join('\n');
  const jsx = toJsx(clean);
  const body = String(jsx)
    .split('\n')
    .map((l) => `      ${l}`)
    .join('\n');
  const styles = css
    ? `      <style>{\`${css.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\`}</style>\n`
    : '';
  return `export default function ${componentName(name)}() {\n  return (\n    <>\n${styles}${body}\n    </>\n  );\n}\n`;
}

/** A layer's own CSS: what's on it, and its rules at each size. */
export function asCss(
  el,
  { sheet, tokens, parts, selector = '.layer', rules: own2 = '' } = {},
) {
  const own = String(el?.getAttribute?.('style') || '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => `  ${d};`)
    .join('\n');
  const cls = designClasses(el?.getAttribute?.('class') || '');
  const rules = sizeRules(sheet, cls, parts).replaceAll(
    cls[0] ? `.${cls[0]}` : '\0',
    selector,
  );
  const block = own ? `${selector} {\n${own}\n}` : '';
  const root = rootBlock(usedTokens(`${own}\n${rules}\n${own2}`, tokens));
  return [root, own2, block, own2 ? '' : rules].filter(Boolean).join('\n');
}

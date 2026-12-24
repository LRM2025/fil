import { byId, nameOf } from './designDoc.js';

/* What a save changed, in a few words, for its version in the history:
   "Text “Lumen Coffee Co.” · Lumen Coffee: font size · Added Heading".
   `d` is the document as it's saved; `steps` the editor's history steps
   since the last save ({ ops } or { swap }), oldest first. Best effort:
   null when there's nothing to say. */

// The properties people know by name, as the inspector calls them.
const PROP = {
  'font-size': 'font size',
  'font-weight': 'weight',
  'font-family': 'font',
  'line-height': 'line height',
  'letter-spacing': 'letter spacing',
  'text-align': 'alignment',
  color: 'colour',
  background: 'fill',
  'background-color': 'fill',
  'background-image': 'fill',
  'border-radius': 'radius',
  padding: 'padding',
  margin: 'margin',
  gap: 'gap',
  width: 'width',
  height: 'height',
  'box-shadow': 'shadow',
  opacity: 'opacity',
  display: 'layout',
  'flex-direction': 'direction',
  'grid-template-columns': 'columns',
};
const prop = (p) =>
  PROP[p] ||
  (/^padding/.test(p)
    ? 'padding'
    : /^margin/.test(p)
      ? 'margin'
      : /^border/.test(p)
        ? 'border'
        : /^(min|max)-/.test(p)
          ? 'size'
          : p.replace(/-/g, ' '));
const quote = (s) => {
  const t = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  return t ? `“${t.length > 28 ? t.slice(0, 27) + '…' : t}”` : '';
};
const TAG = {
  h1: 'a heading',
  h2: 'a heading',
  h3: 'a heading',
  p: 'text',
  img: 'an image',
  a: 'a link',
  button: 'a button',
  section: 'a section',
  div: 'a frame',
  ul: 'a list',
  nav: 'the navigation',
  footer: 'the footer',
  header: 'the header',
};
const nameIn = (h) => {
  const m = /data-name="([^"]+)"/.exec(String(h || ''));
  return m ? m[1] : null;
};

/** What a head element or a stylesheet is, in words, or null for a layer
    on the page. */
function headPart(el) {
  if (!el?.localName) return null;
  const tag = el.localName.toLowerCase();
  if (tag === 'style') {
    if (el.hasAttribute('data-fil-tokens')) return 'Design system values';
    if (
      el.hasAttribute('data-fil-components') ||
      /\/\*fil:/.test(el.textContent || '')
    )
      return 'Component styles';
    if (el.hasAttribute('data-fil-design')) return 'Tablet and phone styles';
    return 'Styles';
  }
  if (tag === 'title') return `Title ${quote(el.textContent)}`;
  if (tag === 'meta') return 'Page settings';
  if (tag === 'link') return 'Fonts';
  if (tag === 'script') return 'A script';
  if (tag === 'head' || tag === 'html') return 'Page settings';
  return null;
}
const styleIn = (h) => {
  const t = /^\s*<([a-z0-9]+)/i.exec(String(h || ''))?.[1]?.toLowerCase();
  if (t === 'style')
    return /data-fil-tokens/.test(h)
      ? 'Design system values'
      : /\/\*fil:/.test(h)
        ? 'Component styles'
        : 'Styles';
  if (t === 'link') return 'Fonts';
  if (t === 'meta' || t === 'title') return 'Page settings';
  return null;
};

export function saveNote(d, steps) {
  if (!d?.doc || !steps?.length) return null;
  const said = [];
  const seen = new Set();
  const say = (key, text) => {
    if (!text || seen.has(key)) return;
    seen.add(key);
    said.push(text);
  };
  const styled = new Map();
  for (const step of steps) {
    if (step.swap) {
      // (One named for what it was, a library's update, says so.)
      if (step.swap.note) say('swap:' + step.swap.note, step.swap.note);
      else say('swap', 'The whole page');
      continue;
    }
    for (const op of step.ops || []) {
      const el = op.id ? byId(d, op.id) : null;
      // A design system's style guide (its colours, type and tokens) is
      // written again from its tokens: those are what changed, said once.
      if (
        el?.closest?.('[data-fil-gen]') ||
        /^\s*<section\b[^>]*\bdata-fil-gen=/i.test(op.h || '')
      )
        continue;
      const name = el ? nameOf(el) : null;
      // The head and its stylesheets, in words (never their code).
      const part = headPart(el);
      if (part) {
        if (op.t !== 'style') say('head:' + part, part);
        continue;
      }
      if (op.t === 'html' && el)
        say('text:' + op.id, `Text ${quote(el.textContent)}`);
      else if (op.t === 'style' && el) {
        const list = styled.get(name) || new Set();
        list.add(prop(op.p));
        styled.set(name, list);
      } else if (op.t === 'attr' && el) {
        if (op.n === 'href') say('link:' + op.id, `${name}: link`);
        else if (op.n === 'src' || op.n === 'srcset')
          say('pic:' + op.id, `${name}: picture`);
        else if (op.n === 'data-name')
          say('name:' + op.id, `Renamed ${quote(op.v)}`);
        else if (op.n === 'hidden')
          say('hide:' + op.id, `${op.v == null ? 'Showed' : 'Hid'} ${name}`);
        else if (
          /^data-fil-(appear|scroll|hover|press|loop|words|shader)$/.test(op.n)
        )
          say('motion:' + op.id, `${name}: motion`);
      } else if (op.t === 'insert') {
        const head = styleIn(op.h);
        if (head) {
          say('head:' + head, head);
          continue;
        }
        const got = /data-fil-id="([^"]+)"/.exec(op.h || '')?.[1];
        const added = got && byId(d, got);
        say(
          'add:' + (got || said.length),
          `Added ${added ? nameOf(added) : nameIn(op.h) || 'a layer'}`,
        );
      } else if (op.t === 'remove') {
        // Its name, from the step that would put it back.
        const back = (step.undo || []).find(
          (u) =>
            u.t === 'insert' &&
            String(u.h || '').includes(`data-fil-id="${op.id}"`),
        );
        say(
          'rm:' + op.id,
          `Deleted ${(back && (nameIn(back.h) || TAG[/^\s*<([a-z0-9]+)/i.exec(back.h)?.[1]?.toLowerCase()])) || 'a layer'}`,
        );
      } else if (op.t === 'move' && el) say('mv:' + op.id, `Moved ${name}`);
      else if (op.t === 'replace') {
        // (A component brought up to its main is the usual one.)
        const head = styleIn(op.h);
        const got = /data-fil-id="([^"]+)"/.exec(op.h || '')?.[1];
        const now = got && byId(d, got);
        say(
          'rep:' + op.id,
          head ||
            (now?.hasAttribute('data-fil-component')
              ? `Updated ${nameOf(now)}`
              : 'Replaced a layer'),
        );
      } else if (op.t === 'sheet') say('sheet', 'Tablet and phone styles');
    }
  }
  for (const [name, props] of styled)
    say(
      'style:' + name,
      `${name}: ${[...props].slice(0, 2).join(', ')}${props.size > 2 ? '…' : ''}`,
    );
  if (!said.length) return null;
  const out =
    said.slice(0, 3).join(' · ') +
    (said.length > 3 ? ` · ${said.length - 3} more` : '');
  return out.length > 160 ? out.slice(0, 159) + '…' : out;
}

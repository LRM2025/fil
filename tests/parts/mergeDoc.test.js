import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

globalThis.DOMParser ||= class {
  parseFromString(text) {
    return parseHTML(text).document;
  }
};
const { openDoc, run, serialize, byId } =
  await import('../../src/backend/design/designDoc.js');
const { mergeIn, applyMerge, baseOf, mergedText } =
  await import('../../src/backend/design/mergeDoc.js');

const PAGE = `<!doctype html>
<html><head><title>Kinfolk</title><style data-fil-tokens>
:root {
  --bg: #fff;
  --ink: #111;
}
</style></head><body>
<nav class="top"><a href="/">Home</a> <a href="/teas">Teas</a></nav>
<main>
  <section class="hero"><h1>Slow mornings</h1><p>Loose leaf tea.</p><a class="btn" href="#">Shop</a></section>
  <section class="range"><h2>Three blends</h2><ul><li>Chamomile</li><li>Jasmine</li><li>Earl Grey</li></ul></section>
</main>
<footer><p>Portland</p></footer>
</body></html>
`;
const by = (d, sel) => d.doc.querySelector(sel);
const idOf = (d, sel) => by(d, sel).getAttribute('data-fil-id');
const open = (text = PAGE) => {
  const d = openDoc(text, 'html');
  return { d, base: baseOf(d) };
};
const theirs = (fn, text = PAGE) => {
  const o = openDoc(text, 'html');
  fn(o.doc);
  return openDoc(serialize(o), 'html');
};
const merged = (c, n) => {
  const m = mergeIn(c.d, c.base, n);
  applyMerge(c.d, m);
  return m;
};
const text = (d, sel) => by(d, sel)?.textContent ?? null;

test('someone else’s words come in with no edits here, exactly', () => {
  const c = open();
  const keep = idOf(c.d, 'h2');
  const m = merged(
    c,
    theirs((doc) => (doc.querySelector('h1').textContent = 'Kit’s headline')),
  );
  assert.equal(text(c.d, 'h1'), 'Kit’s headline');
  assert.equal(idOf(c.d, 'h2'), keep);
  assert.equal(m.clean, true);
  assert.equal(m.exact, true);
  assert.equal(m.ops.length, 1);
  assert.equal(m.ops[0].t, 'html');
});

test('both changed different layers: both stay, nothing reported', () => {
  const c = open();
  run(c.d, [{ t: 'html', id: idOf(c.d, 'h2'), h: 'Ava’s title' }]);
  const m = merged(
    c,
    theirs((doc) => (doc.querySelector('h1').textContent = 'Kit’s headline')),
  );
  assert.equal(text(c.d, 'h1'), 'Kit’s headline');
  assert.equal(text(c.d, 'h2'), 'Ava’s title');
  assert.equal(m.clean, false);
  assert.equal(m.lost.length, 0);
  assert.equal(m.theirs, 0);
  const saved = serialize(c.d);
  assert.ok(
    saved.includes('Kit’s headline') &&
      saved.includes('Ava’s title') &&
      !saved.includes('data-fil-id'),
  );
});

test('the same words changed in both: the change here stays, and it’s counted', () => {
  const c = open();
  run(c.d, [{ t: 'html', id: idOf(c.d, 'h1'), h: 'Ava’s' }]);
  const m = merged(
    c,
    theirs((doc) => (doc.querySelector('h1').textContent = 'Kit’s')),
  );
  assert.equal(text(c.d, 'h1'), 'Ava’s');
  assert.equal(m.theirs, 1);
});

test('one layer, different attributes: both', () => {
  const c = open();
  run(c.d, [{ t: 'attr', id: idOf(c.d, 'a.btn'), n: 'title', v: 'Ava' }]);
  merged(
    c,
    theirs((doc) => doc.querySelector('a.btn').setAttribute('href', '/shop')),
  );
  assert.equal(by(c.d, 'a.btn').getAttribute('title'), 'Ava');
  assert.equal(by(c.d, 'a.btn').getAttribute('href'), '/shop');
});

test('classes merge word by word', () => {
  const c = open();
  run(c.d, [
    { t: 'attr', id: idOf(c.d, 'section.hero'), n: 'class', v: 'hero wide' },
  ]);
  merged(
    c,
    theirs((doc) =>
      doc.querySelector('section.hero').setAttribute('class', 'hero dark'),
    ),
  );
  assert.deepEqual(
    by(c.d, 'section.hero').getAttribute('class').split(' ').sort(),
    ['dark', 'hero', 'wide'],
  );
});

test('a new layer of theirs goes where they put it, with an id of this copy', () => {
  const c = open();
  const used = new Set(
    [...c.d.doc.querySelectorAll('[data-fil-id]')].map((e) =>
      e.getAttribute('data-fil-id'),
    ),
  );
  merged(
    c,
    theirs((doc) => {
      const li = doc.createElement('li');
      li.textContent = 'Rooibos';
      doc.querySelectorAll('li')[1].after(li);
    }),
  );
  const items = [...c.d.doc.querySelectorAll('li')].map((e) => e.textContent);
  assert.deepEqual(items, ['Chamomile', 'Jasmine', 'Rooibos', 'Earl Grey']);
  const id = c.d.doc.querySelectorAll('li')[2].getAttribute('data-fil-id');
  assert.ok(id && !used.has(id), 'a fresh id');
});

test('both add a layer: both are there, each once', () => {
  const c = open();
  run(c.d, [
    {
      t: 'insert',
      parent: idOf(c.d, 'ul'),
      before: null,
      h: `<li data-fil-id="${c.d.next()}">Ava’s</li>`,
    },
  ]);
  merged(
    c,
    theirs((doc) => {
      const li = doc.createElement('li');
      li.textContent = 'Kit’s';
      doc.querySelector('ul').prepend(li);
    }),
  );
  const items = [...c.d.doc.querySelectorAll('li')].map((e) => e.textContent);
  assert.deepEqual(items, [
    'Kit’s',
    'Chamomile',
    'Jasmine',
    'Earl Grey',
    'Ava’s',
  ]);
});

test('a layer they deleted goes; what was changed in it here is reported', () => {
  const c = open();
  run(c.d, [{ t: 'html', id: idOf(c.d, 'footer p'), h: 'Seattle' }]);
  const m = merged(
    c,
    theirs((doc) => doc.querySelector('footer').remove()),
  );
  assert.ok(!by(c.d, 'footer'));
  assert.equal(m.lost.length, 1);
});

test('a layer they deleted, with changes here, can be put back with them (Bring it back)', () => {
  const c = open();
  const footer = idOf(c.d, 'footer');
  run(c.d, [{ t: 'html', id: idOf(c.d, 'footer p'), h: 'Seattle' }]);
  const m = mergeIn(
    c.d,
    c.base,
    theirs((doc) => doc.querySelector('footer').remove()),
  );
  assert.deepEqual(m.gone, [footer]);
  const el = byId(c.d, footer);
  const back = [
    {
      t: 'insert',
      parent: el.parentElement.getAttribute('data-fil-id'),
      before: null,
      h: el.outerHTML,
      ws: '',
    },
  ];
  applyMerge(c.d, m);
  assert.ok(!by(c.d, 'footer'));
  run(c.d, back);
  assert.equal(
    text(c.d, 'footer p'),
    'Seattle',
    'back, with the change made here',
  );
  const d2 = open();
  assert.deepEqual(
    mergeIn(
      d2.d,
      d2.base,
      theirs((doc) => doc.querySelector('footer').remove()),
    ).gone,
    [],
  );
});

test('a layer deleted here stays deleted when they changed it', () => {
  const c = open();
  run(c.d, [{ t: 'remove', id: idOf(c.d, 'h2') }]);
  const m = merged(
    c,
    theirs((doc) => (doc.querySelector('h2').textContent = 'New title')),
  );
  assert.ok(!by(c.d, 'h2'));
  assert.equal(m.theirs, 1);
});

test('a layer they moved keeps its id and what was changed in it here', () => {
  const c = open();
  const id = idOf(c.d, 'h2');
  run(c.d, [{ t: 'attr', id, n: 'title', v: 'Ava' }]);
  merged(
    c,
    theirs((doc) =>
      doc.querySelector('footer').append(doc.querySelector('h2')),
    ),
  );
  const h2 = by(c.d, 'h2');
  assert.equal(h2.getAttribute('data-fil-id'), id);
  assert.equal(h2.getAttribute('title'), 'Ava');
  assert.equal(h2.parentElement.localName, 'footer');
  assert.equal(c.d.doc.querySelectorAll('h2').length, 1);
});

test('layers they grouped into a new frame keep their ids', () => {
  const c = open();
  const id = idOf(c.d, 'section.hero p');
  merged(
    c,
    theirs((doc) => {
      const box = doc.createElement('div');
      box.setAttribute('class', 'group');
      const hero = doc.querySelector('section.hero');
      box.append(hero.querySelector('h1'), hero.querySelector('p'));
      hero.prepend(box);
    }),
  );
  const p = by(c.d, 'div.group p');
  assert.ok(p, 'moved in');
  assert.equal(p.getAttribute('data-fil-id'), id);
  assert.equal(c.d.doc.querySelectorAll('section.hero p').length, 1);
});

test('reordered by them: the order comes across', () => {
  const c = open();
  const m = merged(
    c,
    theirs((doc) => {
      const ul = doc.querySelector('ul');
      ul.prepend(ul.lastElementChild);
    }),
  );
  assert.deepEqual(
    [...c.d.doc.querySelectorAll('li')].map((e) => e.textContent),
    ['Earl Grey', 'Chamomile', 'Jasmine'],
  );
  assert.equal(m.exact, true);
});

test('words around a child change without losing the child’s id', () => {
  const page = PAGE.replace(
    '<p>Loose leaf tea.</p>',
    '<p>Loose <b>leaf</b> tea.</p>',
  );
  const c = open(page);
  const id = idOf(c.d, 'p b');
  merged(
    c,
    theirs(
      (doc) => (doc.querySelector('p b').nextSibling.data = ' teas, always.'),
      page,
    ),
  );
  assert.equal(by(c.d, 'p b').getAttribute('data-fil-id'), id);
  assert.ok(by(c.d, 'section.hero p').textContent.includes('always'));
});

test('variables changed on both sides merge one by one', () => {
  const c = open();
  const tid = idOf(c.d, 'style[data-fil-tokens]');
  const css = by(c.d, 'style[data-fil-tokens]').textContent;
  run(c.d, [
    { t: 'html', id: tid, h: css.replace('--bg: #fff', '--bg: #eee') },
  ]);
  merged(
    c,
    theirs((doc) => {
      const s = doc.querySelector('style[data-fil-tokens]');
      s.textContent = s.textContent.replace('--ink: #111', '--ink: #222');
    }),
  );
  const out = by(c.d, 'style[data-fil-tokens]').textContent;
  assert.ok(out.includes('--bg: #eee') && out.includes('--ink: #222'));
});

test('Tablet and Phone rules from both come together on one class', () => {
  const sheet = (cls, prop, v) =>
    `\n@media (max-width: 809px) {\n  .${cls} { ${prop}: ${v} !important; }\n}\n`;
  const c = open();
  const id = idOf(c.d, 'h1');
  run(c.d, [
    { t: 'attr', id, n: 'class', v: 'fd-mine' },
    { t: 'sheet', css: sheet('fd-mine', 'opacity', '0.5') },
  ]);
  merged(
    c,
    theirs((doc) => {
      doc.querySelector('h1').setAttribute('class', 'fd-them');
      const st = doc.createElement('style');
      st.setAttribute('data-fil-design', '');
      st.textContent = sheet('fd-them', 'color', 'red');
      doc.head.append(st);
    }),
  );
  assert.equal(by(c.d, 'h1').getAttribute('class'), 'fd-mine');
  const css = by(c.d, 'style[data-fil-design]').textContent;
  assert.ok(css.includes('.fd-mine') && !css.includes('.fd-them'), css);
  assert.ok(css.includes('opacity: 0.5') && css.includes('color: red'), css);
});

test('a head script of theirs asks for the frame to load again', () => {
  const c = open();
  const m = merged(
    c,
    theirs((doc) => {
      const s = doc.createElement('script');
      s.textContent = 'window.x = 1';
      doc.head.append(s);
    }),
  );
  assert.equal(m.refresh, true);
  assert.ok(serialize(c.d).includes('window.x = 1'));
});

test('a merged copy merges again from where it got to', () => {
  const c = open();
  const n1 = theirs((doc) => (doc.querySelector('h1').textContent = 'One'));
  const t1 = serialize(n1);
  merged(c, n1);
  c.base = { owner: c.d, doc: n1.doc, scene: n1.scene };
  run(c.d, [{ t: 'html', id: idOf(c.d, 'h2'), h: 'Ava’s' }]);
  const m = merged(
    c,
    theirs((doc) => (doc.querySelector('p').textContent = 'Two'), t1),
  );
  assert.equal(text(c.d, 'h1'), 'One');
  assert.equal(text(c.d, 'h2'), 'Ava’s');
  assert.equal(text(c.d, 'section.hero p'), 'Two');
  assert.equal(m.theirs, 0);
});

test('a copy replaced since (its ids aren’t base’s) still merges', () => {
  const c = open();
  const swapped = openDoc(PAGE.replace('Three blends', 'Ava’s title'), 'html');
  const m = mergeIn(
    swapped,
    c.base,
    theirs((doc) => (doc.querySelector('h1').textContent = 'Kit’s')),
  );
  applyMerge(swapped, m);
  assert.equal(by(swapped, 'h1').textContent, 'Kit’s');
  assert.equal(by(swapped, 'h2').textContent, 'Ava’s title');
});

test('the agent’s edit and a save made while it worked, as whole files', () => {
  const change = (fn) => {
    const o = openDoc(PAGE, 'html');
    fn(o.doc);
    return serialize(o);
  };
  const ours = change(
    (doc) => (doc.querySelector('h2').textContent = 'The agent’s title'),
  );
  const kit = change(
    (doc) => (doc.querySelector('h1').textContent = 'Kit’s headline'),
  );
  const out = mergedText('html', PAGE, ours, kit);
  assert.ok(
    out.text.includes('The agent’s title') &&
      out.text.includes('Kit’s headline'),
  );
  assert.ok(!out.text.includes('data-fil-id'));
});

test('byId still finds a layer merged in by its new id', () => {
  const c = open();
  merged(
    c,
    theirs((doc) => {
      const p = doc.createElement('p');
      p.textContent = 'New';
      doc.querySelector('footer').append(p);
    }),
  );
  const el = [...c.d.doc.querySelectorAll('footer p')].at(-1);
  assert.ok(byId(c.d, el.getAttribute('data-fil-id')) === el);
});

const app = (mods, extra = '') =>
  `<!doctype html><html><head><title>App</title>${extra}</head><body><div id="root"></div>${Object.entries(
    mods,
  )
    .map(
      ([p, c]) =>
        `<script type="text/fil-module" data-fil-module="${p}">\n${c}\n</script>`,
    )
    .join('\n')}</body></html>`;
test('a React app merges by module', async () => {
  const { mergedApp } = await import('../../src/backend/design/mergeApp.js');
  const { modulesOf } = await import('../../src/backend/reactApp.js');
  const code = (t) =>
    Object.fromEntries(modulesOf(t).map((m) => [m.path, m.code]));
  const base = app({
    'src/App.jsx': 'a',
    'src/Hero.jsx': 'b',
    'src/Nav.jsx': 'c',
  });
  const mine = app({
    'src/App.jsx': 'a',
    'src/Hero.jsx': 'mine',
    'src/Nav.jsx': 'c',
  });
  const next = app({
    'src/App.jsx': 'theirs',
    'src/Hero.jsx': 'b',
    'src/Nav.jsx': 'c',
    'src/New.jsx': 'n',
  });
  const out = mergedApp(base, mine, next);
  assert.deepEqual(code(out.text), {
    'src/App.jsx': 'theirs',
    'src/Hero.jsx': 'mine',
    'src/Nav.jsx': 'c',
    'src/New.jsx': 'n',
  });
  assert.deepEqual(out.clash, []);
  assert.equal(mergedApp(base, base, next).text, next);
  assert.equal(mergedApp(base, mine, base).text, mine);
  const both = mergedApp(
    base,
    mine,
    app({ 'src/App.jsx': 'a', 'src/Hero.jsx': 'theirs', 'src/Nav.jsx': 'c' }),
  );
  assert.equal(code(both.text)['src/Hero.jsx'], 'mine');
  assert.deepEqual(both.clash, ['src/Hero.jsx']);
  const hero = [
    'export default function Hero() {',
    '  return (',
    '    <section>',
    '      <h1 style={{ opacity: 1 }}>Hi</h1>',
    '      <p>Text</p>',
    '    </section>',
    '  );',
    '}',
  ].join('\n');
  const lines = mergedApp(
    app({ 'src/Hero.jsx': hero }),
    app({ 'src/Hero.jsx': hero.replace('opacity: 1', 'opacity: 0.6') }),
    app({ 'src/Hero.jsx': hero.replace('<p>Text</p>', '<p>New text</p>') }),
  );
  assert.ok(
    code(lines.text)['src/Hero.jsx'].includes('opacity: 0.6') &&
      code(lines.text)['src/Hero.jsx'].includes('New text'),
  );
  assert.deepEqual(lines.clash, []);
  const gone = mergedApp(
    base,
    mine,
    app({ 'src/App.jsx': 'a', 'src/Hero.jsx': 'b' }),
  );
  assert.ok(!('src/Nav.jsx' in code(gone.text)));
  const outHere = mergedApp(
    base,
    app({ 'src/App.jsx': 'a', 'src/Hero.jsx': 'b' }),
    next,
  );
  assert.ok(!('src/Nav.jsx' in code(outHere.text)));
  const shell = mergedApp(
    base,
    mine,
    app(
      { 'src/App.jsx': 'a', 'src/Hero.jsx': 'b', 'src/Nav.jsx': 'c' },
      '<meta name="x" content="1">',
    ),
  );
  assert.ok(
    shell.text.includes('name="x"') &&
      code(shell.text)['src/Hero.jsx'] === 'mine',
  );
});

test('lines merge where each side changed different ones', async () => {
  const { mergeLines } = await import('../../src/backend/design/mergeApp.js');
  const base = 'a\nb\nc\nd\ne';
  assert.equal(
    mergeLines(base, 'a\nB\nc\nd\ne', 'a\nb\nc\nD\ne'),
    'a\nB\nc\nD\ne',
  );
  assert.equal(
    mergeLines(base, 'x\na\nb\nc\nd\ne', 'a\nb\nc\nd\ne\ny'),
    'x\na\nb\nc\nd\ne\ny',
  );
  assert.equal(mergeLines(base, 'a\nb\nc\nd\ne', 'a\nc\nd\ne'), 'a\nc\nd\ne');
  assert.equal(mergeLines(base, 'a\nB\nc\nd\ne', 'a\nX\nc\nd\ne'), null);
  assert.equal(
    mergeLines(base, 'a\nB\nc\nd\ne', 'a\nB\nc\nd\ne'),
    'a\nB\nc\nd\ne',
  );
});

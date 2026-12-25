import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DOMParser } from 'linkedom';
import { cleanTyped, openDoc } from '../src/backend/design/designDoc.js';
import { shapesOnly } from '../src/backend/design/shapesOnly.js';
import { servePages, workerPolicy } from '../server/local/app.js';

/* A page, a drawing or a 3D model's code is a model's work or an import's:
   it never runs with what Fil's own window can do. */

const draws = (from, to) => assert.equal(shapesOnly(from, 'i-'), to, from);

test('a page’s icon is drawn in Fil’s window as shapes alone', () => {
  globalThis.DOMParser = DOMParser;
  const cases = {
    '<image href="x:" onerror="go()"/><path d="M4 4L20 20" onclick="go()" stroke="red"/>':
      '<path d="M4 4L20 20" stroke="red"></path>',
    '<foreignObject><img src="x:" onerror="go()"/></foreignObject><circle cx="5" cy="5" r="3" fill="url(https://evil.example/x)"/>':
      '<circle cx="5" cy="5" r="3"></circle>',
    '<script>go()</script><animate onbegin="go()"/><set attributeName="href" to="x"/><use href="https://evil.example/a.svg#b"/><style>*{}</style><a href="javascript:go()"><path d="M0 0"/></a>':
      '',
    '<rect width="4" style="background:url(x);fill:url(//evil.example/x)" fill="URL(#a) url(x)" stroke="expression(1)&quot; onload=&quot;go()"/>':
      '<rect width="4"></rect>',
    '<path d="M0 0" mask="none&#10;, url(//evil.example/x)"/>':
      '<path d="M0 0"></path>',
    '<text x="1">&lt;img src=x: onerror=go()&gt;</text>':
      '<text x="1">&lt;img src=x: onerror=go()&gt;</text>',
  };
  for (const [from, to] of Object.entries(cases)) draws(from, to);
});

test('an icon’s own look comes through', () => {
  globalThis.DOMParser = DOMParser;
  // Gradients, by names of its own.
  draws(
    '<defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient></defs><path fill="url(#g)" d="M0 0h9z"/>',
    '<defs><linearGradient id="i-g"><stop offset="0" stop-color="#f00"></stop></linearGradient></defs><path fill="url(#i-g)" d="M0 0h9z"></path>',
  );
  // Colours written as styles, which win over its attributes.
  draws(
    '<path style="fill: #d6336c; stroke:none; position:fixed" fill="red" d="M0 0"/>',
    '<path fill="#d6336c" d="M0 0" stroke="none"></path>',
  );
  // A part of it drawn again, never one that draws others in turn.
  draws(
    '<symbol id="s" viewBox="0 0 9 9"><path d="M0 0"/></symbol><use xlink:href="#s" width="9"/>',
    '<symbol id="i-s" viewBox="0 0 9 9"><path d="M0 0"></path></symbol><use width="9" href="#i-s"></use>',
  );
  draws(
    '<g id="a"><path d="M0 0"/></g><g id="b"><use href="#a"/></g><use href="#b"/><use href="#none"/>',
    '<g id="i-a"><path d="M0 0"></path></g><g id="i-b"><use href="#i-a"></use></g>',
  );
});

test('text typed on a page is put together outside Fil’s window', () => {
  globalThis.DOMParser = DOMParser;
  // Fil's own document only gives the two empty templates, which are inert in
  // a browser: made in it, a video that fails to load would run its onerror.
  const inert = new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  );
  const made = [];
  const was = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      made.push(tag);
      if (tag !== 'template') return inert.createElement(tag);
      const content = inert.createElement('div');
      return {
        content,
        get innerHTML() {
          return content.innerHTML;
        },
        set innerHTML(h) {
          content.innerHTML = h;
        },
      };
    },
    importNode(n, deep) {
      made.push(n.localName);
      return inert.importNode(n, deep);
    },
  };
  try {
    const cases = [
      [
        '<video src="x:" onerror="go()"></video>',
        (h) => h.replace(/(<video.*)/, '<b>$1</b>'),
        /^Hi $/,
      ],
      [
        '<svg viewBox="0 0 9 9"><path d="M0 0"/></svg>',
        (h) => h,
        /^Hi <svg[^>]*><path[^>]*><\/svg>$/,
      ],
      [
        '<span class="k">there</span>',
        (h) => h.replace('there', 'the<i>re</i>'),
        /^Hi <span[^>]*class="k"[^>]*>the<i>re<\/i><\/span>$/,
      ],
    ];
    for (const [inner, typed, kept] of cases) {
      const d = openDoc(
        `<!doctype html><html><head></head><body><h1>Hi ${inner}</h1></body></html>`,
        'html',
      );
      const h = d.doc.querySelector('h1');
      assert.match(
        cleanTyped(d, h.getAttribute('data-fil-id'), typed(h.innerHTML)),
        kept,
      );
    }
    assert.deepEqual(
      made.filter((t) => t !== 'template'),
      [],
    );
  } finally {
    globalThis.document = was;
  }
});

test('the worker that runs a model’s 3D code is served with no way out', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fil-pages-'));
  await mkdir(join(dir, 'assets'));
  for (const f of [
    'index.html',
    'assets/procWorker-a1_B2.js',
    'assets/index-a1.js',
  ])
    await writeFile(join(dir, f), '');
  const pages = servePages(dir);
  const server = createServer(pages).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const policy = async (path) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    return res.headers.get('content-security-policy');
  };
  try {
    assert.equal(
      await policy('/assets/procWorker-a1_B2.js'),
      "default-src 'none'; script-src 'unsafe-eval'; worker-src 'none'",
    );
    assert.equal(await policy('/assets/index-a1.js'), null);
    assert.equal(await policy('/'), null);
    // The one of npm run dev has its imports beside it.
    assert.match(
      workerPolicy(
        '/src/backend/model3d/procWorker.js?worker_file&type=module',
      )['content-security-policy'],
      /^default-src 'none'; script-src 'unsafe-eval' 'self';/,
    );
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

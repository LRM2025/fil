import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DOMParser } from 'linkedom';
import { shapesOnly } from '../src/backend/design/shapesOnly.js';
import { servePages } from '../server/local/app.js';

/* A page, a drawing or a 3D model's code is a model's work or an import's:
   it never runs with what Fil's own window can do. */

test('a page’s icon is drawn in Fil’s window as shapes alone', () => {
  globalThis.DOMParser = DOMParser;
  const cases = {
    '<image href="x:" onerror="go()"/><path d="M4 4L20 20" onclick="go()" stroke="red"/>':
      /^<path d="M4 4L20 20" stroke="red"><\/path>$/,
    '<foreignObject><img src="x:" onerror="go()"/></foreignObject><circle cx="5" cy="5" r="3" fill="url(https://evil.example/x)"/>':
      /^<circle cx="5" cy="5" r="3"><\/circle>$/,
    '<script>go()</script><animate onbegin="go()"/><use href="https://evil.example/a.svg#b"/><style>*{}</style>':
      /^$/,
    '<rect width="4" style="background:url(x)" fill="URL(#a) url(x)" stroke="expression(1)&quot; onload=&quot;go()"/>':
      /^<rect width="4"><\/rect>$/,
    '<defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient></defs><path fill="url(#g)" d="M0 0h9z"/>':
      /^<defs><linearGradient id="i-g"><stop offset="0" stop-color="#f00"><\/stop><\/linearGradient><\/defs><path fill="url\(#i-g\)" d="M0 0h9z"><\/path>$/,
  };
  for (const [from, to] of Object.entries(cases))
    assert.match(shapesOnly(from, 'i-'), to);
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
      "default-src 'none'; script-src 'self' 'unsafe-eval'; worker-src 'none'",
    );
    assert.equal(await policy('/assets/index-a1.js'), null);
    assert.equal(await policy('/'), null);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

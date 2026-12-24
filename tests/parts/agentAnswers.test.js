import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../../server/siteDom.js';
import { resolveAgentMedia } from '../../server/agentMedia.js';
import {
  pageOutline,
  appOutline,
  asksQuestion,
} from '../../src/backend/design/agentOutline.js';

withDom();

test('an answer makes nothing and edits nothing, whatever else the plan says', () => {
  const out = resolveAgentMedia(
    {
      reply: '  I changed the theme to dark.\n\n\n- The hero says Orbit  ',
      edit: true,
      media: [
        {
          kind: 'image',
          target: null,
          prompt: 'A browser',
          alt: '',
          name: 'Hero',
          shape: '16:9',
          size: 'large',
          transparent: false,
        },
      ],
    },
    [],
  );
  assert.deepEqual(out, {
    reply: 'I changed the theme to dark.\n\n- The hero says Orbit',
    edit: false,
    media: [],
    look: [],
  });
  assert.deepEqual(
    resolveAgentMedia({ reply: '', edit: false, media: [] }, []),
    { edit: true, media: [], look: [] },
  );
  assert.deepEqual(resolveAgentMedia({ edit: false, media: [] }, []), {
    edit: true,
    media: [],
    look: [],
  });
});

test('a page’s outline reads as it does from the top: sections, headings, words, pictures, links', () => {
  const doc = new DOMParser().parseFromString(
    `<!doctype html><html><head><title>Orbit</title><meta name="description" content="The AI browser"><style>.x{}</style></head><body>
<header data-name="Nav"><a href="index.html">Orbit</a><button>Get Orbit</button></header>
<section id="hero"><h1>The browser that thinks with you</h1><p>Tabs that   tidy themselves.</p><img src="facet:asset/x" alt="A browser window"></section>
<section><div><span>300M+</span> <span>queries a day</span></div><pre>import orbit\norbit.open()</pre><script>evil()</script><p hidden>Secret</p></section>
<a href="post.html" class="card"><h3>Introducing Orbit</h3><p>Oct 14</p></a>
</body></html>`,
    'text/html',
  );
  const out = pageOutline(doc);
  assert.deepEqual(out.split('\n'), [
    'Title: Orbit',
    'Description: The AI browser',
    '[header · Nav]',
    'Link: Orbit → index.html',
    'Button: Get Orbit',
    '[section · hero]',
    'H1: The browser that thinks with you',
    'Tabs that tidy themselves.',
    'Picture: A browser window',
    '[section]',
    '300M+ queries a day',
    'Code: import orbit orbit.open()',
    'H3: Introducing Orbit',
    'Oct 14',
  ]);
  assert.ok(pageOutline(doc, 60).length <= 60);
});

test('an app’s outline: its modules, the words its code shows and its data', () => {
  const app = `<!doctype html><html><head><title>PULSEWAY</title><script type="application/json" data-fil-data>{"site":{"name":"PULSEWAY"}}</script></head><body>
<script type="text/fil-module" data-fil-module="src/App.jsx">export default function App() { return <main><h1>Train smarter</h1><p>{data.site.name}</p></main>; }</script>
<style data-fil-module="src/index.css">h1{}</style></body></html>`;
  const out = appOutline(app);
  assert.match(out, /Title: PULSEWAY/);
  assert.match(out, /Modules: src\/App\.jsx, src\/index\.css/);
  assert.match(out, /Words in its code:\nTrain smarter/);
  assert.match(out, /Its data:\n\{"site":\{"name":"PULSEWAY"\}\}/);
});

test('when the agent can’t read a message, a question still reads as one and a request doesn’t', () => {
  assert.equal(asksQuestion('What did you change?'), true);
  assert.equal(asksQuestion('  why is the hero empty ?  '), true);
  assert.equal(asksQuestion('Can you make the hero bigger?'), false);
  assert.equal(asksQuestion('What if it were dark?'), false);
  assert.equal(asksQuestion('Make it dark'), false);
});

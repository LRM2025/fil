import test from 'node:test';
import assert from 'node:assert/strict';
import { withDom } from '../server/siteDom.js';
import {
  cleanHtml,
  boundHtml,
  renderData,
} from '../src/backend/design/dataBind.js';

// What the server writes reads back in a browser as what was checked
// (server/siteDom.js): words from a site's data or a synced sheet never end
// the element they're in.

withDom();
const parse = (html) => new DOMParser().parseFromString(html, 'text/html');
const page = (body, head = '<title>Hello</title>') =>
  `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

// A browser's own reading of character references in an attribute, for the
// few these use (named ones need no ; at the end of a value).
const inBrowser = (v) =>
  v
    .replace(/&#x([0-9a-f]+);?/gi, (m, h) =>
      String.fromCodePoint(parseInt(h, 16)),
    )
    .replace(/&#(\d+);?/g, (m, d) => String.fromCodePoint(+d))
    .replace(
      /&(colon|Tab|NewLine|lpar|amp|quot|lt|gt);/g,
      (m, n) =>
        ({
          colon: ':',
          Tab: '\t',
          NewLine: '\n',
          lpar: '(',
          amp: '&',
          quot: '"',
          lt: '<',
          gt: '>',
        })[n],
    );

test('a title says words with markup in them, and nothing in it runs', () => {
  const bad = '</title><script>alert(1)</script>';
  const d = parse(page('<p>Hi</p>'));
  d.querySelector('title').textContent = bad;
  const out = d.documentElement.outerHTML;
  assert.ok(!/<script/i.test(out), out);
  assert.equal(
    parse('<!doctype html>' + out).querySelector('title').textContent,
    bad,
  );
  // One already coded stays so, read and written again.
  const coded = page(
    '',
    '<title>A &lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt; &amp;lt; B</title>',
  );
  const again = parse(coded).documentElement.outerHTML;
  assert.ok(!/<script/i.test(again), again);
  assert.equal(
    parse('<!doctype html>' + again).documentElement.outerHTML,
    again,
  );
  // Ordinary words are written as they were.
  assert.match(
    parse(page('', '<title>Salt & Stone</title>')).documentElement.outerHTML,
    /<title>Salt & Stone<\/title>/,
  );
});

test('an entry’s name in a page’s title stays words', () => {
  const bad = '</title><script>alert(1)</script>';
  const text = page(
    '<h1 data-fil-bind="site.name">x</h1><textarea data-fil-bind="site.name"></textarea>',
    '<title data-fil-bind="site.name">x</title>',
  );
  const d = parse(text);
  renderData(d.documentElement, { site: { name: bad } });
  const out = d.documentElement.outerHTML.replace(/"[^"]*"/g, '""');
  assert.ok(!/<script/i.test(out), out);
  assert.match(d.querySelector('title').textContent, /alert\(1\)/);
});

test('a link checked on the server reads back as the link that was checked', () => {
  for (const v of [
    'javascript&colon;alert(1)',
    'java&#115;cript:alert(1)',
    'java&#x73;cript:alert(1)',
    'java&Tab;script:alert(1)',
    'java&NewLine;script&colon;alert(1)',
  ]) {
    const d = parse(page('<a data-fil-bind-href="site.link">Go</a>'));
    renderData(d.documentElement, { site: { link: v } });
    const href = /\shref="([^"]*)"/.exec(d.documentElement.outerHTML)[1];
    assert.equal(inBrowser(href), v, href);
    const rich = /href="([^"]*)"/.exec(
      cleanHtml(`<a href="${v.replace(/&/g, '&amp;')}">Go</a>`),
    )[1];
    assert.ok(
      !/^\s*javascript:/i.test(inBrowser(rich).replace(/[\0-\x20]/g, '')),
      rich,
    );
    assert.equal(
      /href="([^"]*)"/
        .exec(cleanHtml(`<a href="${v}">Go</a>`))[1]
        .startsWith('java'),
      false,
    );
  }
  // An ordinary address keeps its & as written.
  const q = page('<a href="/a?b=1&copy=2&lt=3">x</a>');
  assert.match(
    parse(q).documentElement.outerHTML,
    /href="\/a\?b=1&copy=2&lt=3"/,
  );
});

test('rich text keeps no comment, CDATA or markup one parser takes as text', () => {
  const bad = [
    '<p>a</p><!-- --!><img src=x onerror=alert(1)> -->',
    '"<![CDATA[<noscript><form>--></template><!-- --><iframe>',
    '<!--><img src=x onerror=alert(1)>-->',
    '<xmp><img src=x onerror=alert(1)></xmp>',
    '<title></title><img src=x onerror=alert(1)></title>',
    '<noembed><p title="</noembed><img src=x onerror=alert(1)>"></noembed>',
    '<plaintext><img src=x onerror=alert(1)>',
    '<p title="--!><img src=x onerror=alert(1)>">a</p>',
  ];
  for (const h of bad)
    for (const out of [cleanHtml(h), boundHtml(h)]) {
      assert.ok(!/<!|<\?/.test(out), out);
      // Every tag left is one it allows, with no handler.
      for (const [tag] of out.matchAll(/<[^>"]*(?:"[^"]*"[^>"]*)*>/g))
        assert.ok(
          /^<\/?(p|a|img|b|i|br|em|strong|ul|ol|li|h[1-6]|blockquote|code|pre|span|div)\b/.test(
            tag,
          ) && !/\son\w+\s*=/i.test(tag.replace(/"[^"]*"/g, '""')),
          `${h} → ${out}`,
        );
    }
  assert.equal(
    cleanHtml('<p class="a">Tea &amp; <b>cake</b><br>now&nbsp;“3 &lt; 4”</p>'),
    '<p class="a">Tea &amp; <b>cake</b><br>now&nbsp;“3 &lt; 4”</p>',
  );
});

test('a comment, a style and a script that hold their own ending keep it inside', () => {
  const d = parse(
    page(
      '<p>Hi</p>',
      '<style>a{}</style><script type="application/json" data-x>{}</script>',
    ),
  );
  d.body.appendChild(
    d.createComment(' --!><img src=x onerror=alert(1)> --><b>'),
  );
  d.body.appendChild(d.createComment('><img src=x>'));
  d.querySelector('style').textContent =
    'a{content:"</style><img src=x onerror=alert(1)>"}';
  d.querySelector('script').textContent =
    '{"a":"</script><img src=x onerror=alert(1)>"}';
  const out = d.documentElement.outerHTML;
  assert.equal((out.match(/<\/style/gi) || []).length, 1);
  assert.equal((out.match(/<\/script/gi) || []).length, 1);
  assert.equal(
    JSON.parse(/data-x[^>]*>([\s\S]*?)<\/script>/.exec(out)[1]).a,
    '</script><img src=x onerror=alert(1)>',
  );
  assert.equal((out.match(/--!?>/g) || []).length, 2, out);
  assert.ok(!/<!--(-?)>/.test(out));
});

test('an SVG file is written as XML, as it was', () => {
  const d = new DOMParser().parseFromString(
    '<svg xmlns="http://www.w3.org/2000/svg"><a href="/?a=1&amp;b=2"/></svg>',
    'image/svg+xml',
  );
  assert.match(d.toString(), /\?a=1&amp;b=2/);
});

/* A page as layers, for Figma and Framer (figmaCopy and Copy for Framer in
   DesignEditor): each box, text, picture and drawing the page shows, in order
   from the back, with its box on the page (CSS pixels from the page's top left)
   and the styles the browser drew it with, as it computed them. Read where the
   page runs (the Design tab's frame, bridge.js 'layers'; a React app's,
   reactFrame.js), so a page styled by classes, variables or a framework reads
   the same as one with its styles written in. A box that lays its children out
   in a row or a column, exactly as Figma's auto layout would, says so
   (`stack`).

   Runs in the page's frame: nothing here may use anything outside it.
   `style`, `rect` and `textRects` stand in for the browser's in tests. */
export function pageLayers(doc, o = {}) {
  const win = doc.defaultView || {};
  const style = o.style || ((e) => win.getComputedStyle(e));
  const rect = o.rect || ((e) => e.getBoundingClientRect());
  // The boxes a node's words are drawn in, a line or part of one each.
  const textRects =
    o.textRects ||
    ((n) => {
      try {
        const r = doc.createRange();
        r.selectNodeContents(n);
        return [...r.getClientRects()].filter(
          (x) => x.width > 0 && x.height > 0,
        );
      } catch {
        return [];
      }
    });
  // Layers read at most.
  const MOST = o.most || 4000;
  const sx = win.scrollX || 0,
    sy = win.scrollY || 0;
  let count = 0,
    partial = false;

  const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  const r2 = (n) => Math.round(n * 100) / 100;
  const one = (s) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const camel = (k) =>
    k
      .replace(/^-webkit-/, 'webkit-')
      .replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const val = (s, k) =>
    String(
      (s.getPropertyValue ? s.getPropertyValue(k) : s[camel(k)]) ?? '',
    ).trim();
  const boxOf = (r) => ({
    x: r2(r.left + sx),
    y: r2(r.top + sy),
    w: r2(r.width),
    h: r2(r.height),
  });

  // What a layer's styles are read for: its words, and its box.
  const TEXT = [
    'color',
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'line-height',
    'letter-spacing',
    'text-align',
    'text-transform',
    'text-decoration-line',
    'white-space',
    '-webkit-text-fill-color',
  ];
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  const BOX = [
    'background-color',
    'background-image',
    'background-size',
    'background-position',
    'background-repeat',
    ...SIDES.flatMap((d) => [
      `border-${d}-width`,
      `border-${d}-style`,
      `border-${d}-color`,
    ]),
    ...CORNERS.map((c) => `border-${c}-radius`),
    ...SIDES.map((d) => `padding-${d}`),
    'box-shadow',
    'opacity',
    'overflow',
    'mix-blend-mode',
    'filter',
    'backdrop-filter',
    'z-index',
    'align-items',
  ];
  const DULL =
    /^(none|normal|auto|rgba\(0, 0, 0, 0\)|transparent|0px|visible|static|start|repeat|0% 0%|1|stretch)$/;
  // Colours as rgb() or rgba(), which Figma and Framer read (the browser
  // keeps oklch(), color() and the like as they're written).
  let ctx = null;
  const rgbOf = (c) => {
    if (o.colour) return o.colour(c);
    try {
      if (!ctx) {
        const cv = doc.createElement('canvas');
        cv.width = cv.height = 1;
        ctx = cv.getContext('2d', { willReadFrequently: true });
      }
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return d[3] === 255
        ? `rgb(${d[0]}, ${d[1]}, ${d[2]})`
        : `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${Math.round((d[3] / 255) * 1000) / 1000})`;
    } catch {
      return c;
    }
  };
  const FUNC = /\b(?:oklch|oklab|lab|lch|hwb|hsla?|color)\([^()]*\)/g;
  const read = (s, keys, all) => {
    const out = {};
    for (const k of keys) {
      const v = val(s, k).replace(FUNC, rgbOf);
      if (v && (all || !DULL.test(v))) out[k] = v;
    }
    return out;
  };

  const SKIP =
    /^(script|style|template|noscript|head|meta|link|title|base|br|wbr|source|track|param)$/;
  const INLINE =
    /^(a|abbr|b|bdi|bdo|cite|code|data|dfn|em|i|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|font|del|ins|label)$/;
  const hidden = (e, s) =>
    val(s, 'display') === 'none' ||
    /^(hidden|collapse)$/.test(val(s, 'visibility')) ||
    (val(s, 'opacity') !== '' && num(val(s, 'opacity')) === 0) ||
    (e.hasAttribute && e.hasAttribute('hidden'));
  // A box that draws something of its own: a fill, a picture, a border, a
  // shadow, or corners that cut what's in it.
  const drawn = (s) =>
    !/^(rgba\(0, 0, 0, 0\)|transparent|)$/.test(val(s, 'background-color')) ||
    (val(s, 'background-image') && val(s, 'background-image') !== 'none') ||
    SIDES.some(
      (d) =>
        num(val(s, `border-${d}-width`)) > 0 &&
        !/^(none|hidden)$/.test(val(s, `border-${d}-style`)),
    ) ||
    (val(s, 'box-shadow') && val(s, 'box-shadow') !== 'none') ||
    (/^(hidden|clip)$/.test(val(s, 'overflow')) &&
      CORNERS.some((c) => num(val(s, `border-${c}-radius`)) > 0)) ||
    (val(s, 'backdrop-filter') && val(s, 'backdrop-filter') !== 'none');
  const placed = (s) => /^(absolute|fixed)$/.test(val(s, 'position'));

  /* ---------- names, as a designer would give them ---------- */
  const WORD = {
    header: 'Header',
    nav: 'Navigation',
    footer: 'Footer',
    main: 'Main',
    section: 'Section',
    article: 'Article',
    aside: 'Aside',
    form: 'Form',
    ul: 'List',
    ol: 'List',
    li: 'Item',
    button: 'Button',
    a: 'Link',
    figure: 'Figure',
    input: 'Field',
    textarea: 'Field',
    select: 'Menu',
    table: 'Table',
    video: 'Video',
    iframe: 'Embed',
    canvas: 'Canvas',
    hr: 'Divider',
  };
  const human = (s) => {
    const t = String(s)
      .replace(/[-_]+/g, ' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .trim()
      .toLowerCase();
    return t ? t[0].toUpperCase() + t.slice(1) : '';
  };
  const nameOf = (e, words) => {
    const label =
      e.getAttribute('aria-label') ||
      e.getAttribute('data-name') ||
      e.getAttribute('title');
    if (label) return cut(one(label), 40);
    if (words) return cut(one(words), 40);
    if (e.id && /^[a-z][\w-]{1,40}$/i.test(e.id)) return human(e.id);
    // A class that names something (hero-card), not a utility (p-4,
    // md:flex) or a hash (css-1x2y3z).
    const cls = String(e.getAttribute('class') || '')
      .split(/\s+/)
      .find(
        (c) =>
          /^[a-z][a-z]+(?:[-_][a-z]+)*$/i.test(c) &&
          c.length > 3 &&
          !/^(flex|grid|block|inline|hidden|relative|absolute|container|wrapper|row|col|items|justify)/.test(
            c,
          ),
      );
    if (cls) return human(cls);
    if (/^h[1-6]$/.test(e.localName)) return 'Heading';
    return WORD[e.localName] || 'Frame';
  };

  /* ---------- words ---------- */
  // The words an element shows, as written (text-transform is a style),
  // its line breaks kept, with the parts styled apart from it as runs.
  const RUN = [
    'color',
    'font-family',
    'font-size',
    'font-weight',
    'font-style',
    'text-decoration-line',
    'letter-spacing',
  ];
  // Words a stylesheet puts before or after an element (content: "$"),
  // when they're in its line.
  const pseudoOf = (el, which) => {
    try {
      const ps = o.pseudo
        ? o.pseudo(el, which)
        : win.getComputedStyle(el, which);
      const c = ps ? val(ps, 'content') : '';
      if (
        !c ||
        c === 'none' ||
        c === 'normal' ||
        /^(absolute|fixed)$/.test(val(ps, 'position')) ||
        val(ps, 'display') === 'none'
      )
        return null;
      const parts = c.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g);
      if (!parts) return null;
      const t = parts
        .map((p) =>
          p
            .slice(1, -1)
            .replace(/\\([0-9a-f]{1,6})\s?/gi, (m, h) =>
              String.fromCodePoint(parseInt(h, 16)),
            )
            .replace(/\\(.)/g, '$1'),
        )
        .join('');
      return t.trim() ? { t, s: ps } : null;
    } catch {
      return null;
    }
  };
  const wordsOf = (e, base) => {
    const pre = /^pre/.test(val(base, 'white-space'));
    const runs = [];
    const add = (t, s, href) => {
      if (!t) return;
      const diff = {};
      if (s)
        for (const k of RUN) {
          const v = val(s, k);
          if (v && v !== val(base, k)) diff[k] = v;
        }
      const last = runs[runs.length - 1];
      const key = JSON.stringify(diff) + (href || '');
      if (last && last.key === key) last.t += t;
      else runs.push({ t, s: diff, href: href || null, key });
    };
    let extra = false;
    const walk = (n, s, href) => {
      const before = pseudoOf(n, '::before');
      if (before) {
        extra = true;
        add(before.t, before.s, href);
      }
      for (const c of n.childNodes) {
        if (c.nodeType === 3)
          add(
            pre ? c.textContent : c.textContent.replace(/\s+/g, ' '),
            s,
            href,
          );
        else if (c.nodeType === 1) {
          if (c.localName === 'br') add('\n', s, href);
          else if (!SKIP.test(c.localName)) {
            const cs = style(c);
            if (!hidden(c, cs))
              walk(
                c,
                cs,
                c.localName === 'a' ? c.href || c.getAttribute('href') : href,
              );
          }
        }
      }
      const after = pseudoOf(n, '::after');
      if (after) {
        extra = true;
        add(after.t, after.s, href);
      }
    };
    walk(
      e,
      null,
      e.localName === 'a' ? e.href || e.getAttribute('href') : null,
    );
    // Spaces at the ends and doubled where runs meet, as the browser drops them.
    if (!pre) {
      let prev = '\n';
      for (const r of runs) {
        r.t = r.t.replace(/ +/g, ' ');
        if (/[ \n]$/.test(prev) && r.t.startsWith(' ')) r.t = r.t.slice(1);
        prev = r.t || prev;
      }
      if (runs.length)
        runs[runs.length - 1].t = runs[runs.length - 1].t.replace(/ +$/, '');
      for (const r of runs)
        r.t = r.t.replace(/ \n/g, '\n').replace(/\n /g, '\n');
    }
    const kept = runs.filter((r) => r.t);
    return {
      extra,
      t: kept.map((r) => r.t).join(''),
      runs:
        kept.length > 1 ||
        (kept[0] && (Object.keys(kept[0].s).length || kept[0].href))
          ? kept.map(({ t, s, href }) => (href ? { t, s, href } : { t, s }))
          : null,
    };
  };
  // Whether an element is one text: words, and only inline parts that are
  // words too (no box of their own, no picture).
  const isText = (e) => {
    let words = false;
    for (const c of e.childNodes) {
      if (c.nodeType === 3) {
        if (c.textContent.trim()) words = true;
        continue;
      }
      if (c.nodeType !== 1 || SKIP.test(c.localName)) continue;
      if (!INLINE.test(c.localName)) return false;
      const cs = style(c);
      if (hidden(c, cs)) continue;
      if (!/^inline$/.test(val(cs, 'display')) || drawn(cs) || placed(cs))
        return false;
      if (!isText(c) && c.children.length) return false;
      if (c.textContent.trim()) words = true;
    }
    return words;
  };
  // Lines drawn, and the box the words take.
  const linesOf = (e) => {
    const rs = textRects(e);
    if (!rs.length) return { lines: 0, box: null };
    const tops = [];
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity;
    for (const x of rs) {
      if (!tops.some((y) => Math.abs(y - x.top) < Math.max(2, x.height / 2)))
        tops.push(x.top);
      l = Math.min(l, x.left);
      t = Math.min(t, x.top);
      r = Math.max(r, x.right ?? x.left + x.width);
      b = Math.max(b, x.bottom ?? x.top + x.height);
    }
    return {
      lines: tops.length,
      box: { left: l, top: t, width: r - l, height: b - t },
    };
  };

  /* ---------- layers ---------- */
  const textLayer = (e, s, r) => {
    const { t, runs, extra } = wordsOf(e, s);
    if (!t.trim()) return null;
    const { lines, box } = linesOf(e);
    const pad = SIDES.map((d) => num(val(s, `padding-${d}`)));
    const inner = r.width - pad[1] - pad[3];
    const n = {
      k: 'text',
      tag: e.localName,
      name: nameOf(e, t),
      ...boxOf(r),
      s: read(s, [...TEXT, ...BOX], true),
      t,
      pad,
    };
    if (runs) n.runs = runs;
    // Where its words are in it (centred in a button, say); not known with
    // a stylesheet's words in it, which a range doesn't measure.
    if (box && !extra) n.tb = boxOf(box);
    if (lines <= 1) n.one = true;
    // One line narrower than its box: it sizes to its words (Framer's
    // "auto" width), unless the box has a fill or a border of its own.
    if (lines <= 1 && box && box.width < inner - 3 && !drawn(s)) n.auto = true;
    return n;
  };
  const looseText = (node, parentStyle) => {
    const t = (
      /^pre/.test(val(parentStyle, 'white-space'))
        ? node.textContent
        : node.textContent.replace(/\s+/g, ' ')
    ).trim();
    if (!t) return null;
    const { lines, box } = linesOf(node);
    if (!box) return null;
    const n = {
      k: 'text',
      tag: '#text',
      name: cut(t, 40),
      ...boxOf(box),
      tb: boxOf(box),
      s: read(parentStyle, TEXT, true),
      t,
      pad: [0, 0, 0, 0],
    };
    if (lines <= 1) n.one = n.auto = true;
    return n;
  };
  const urlOf = (bg) => {
    const m = /url\(\s*(['"]?)(.*?)\1\s*\)/.exec(bg || '');
    return m ? m[2] : null;
  };
  const svgOf = (e, s, r) => {
    const c = e.cloneNode(true);
    const colour = val(s, 'color') || '#000';
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    c.setAttribute('width', String(r2(r.width)));
    c.setAttribute('height', String(r2(r.height)));
    // Fill and stroke as drawn (classes and currentColor don't travel).
    if (!c.getAttribute('fill') && val(s, 'fill'))
      c.setAttribute('fill', val(s, 'fill'));
    if (
      !c.getAttribute('stroke') &&
      val(s, 'stroke') &&
      val(s, 'stroke') !== 'none'
    )
      c.setAttribute('stroke', val(s, 'stroke'));
    const markup = c.outerHTML.replace(/currentColor/gi, colour);
    return {
      markup,
      inner: c.innerHTML.replace(/currentColor/gi, colour),
      viewBox: e.getAttribute('viewBox') || '',
      fill: c.getAttribute('fill') || '',
    };
  };

  // An instance of a component says which, so Figma can make it one too.
  const instanceOf = (e) =>
    e.getAttribute?.('data-fil-component')
      ? { comp: e.getAttribute('data-fil-component') }
      : {};
  function layer(e) {
    if (count >= MOST) {
      partial = true;
      return [];
    }
    const tag = e.localName;
    // (Not the studio's own outlines.)
    if (!tag || SKIP.test(tag) || e.hasAttribute('data-fil-layer')) return [];
    const s = style(e);
    if (hidden(e, s)) return [];
    // Its children as its parent's.
    if (val(s, 'display') === 'contents')
      return [...e.childNodes].flatMap((c) =>
        c.nodeType === 1 ? layer(c) : [],
      );
    const r = rect(e);
    // Moved out above the page or off its left (a skip link).
    if (r.bottom + sy <= 0 || r.right + sx <= 0) return [];
    count++;
    const abs = placed(s);
    const base = { tag, ...boxOf(r), ...(abs ? { abs: true } : {}) };
    if (tag === 'img' || tag === 'picture') {
      const img = tag === 'img' ? e : e.querySelector('img');
      if (!img || r.width < 1 || r.height < 1) return [];
      const is = img === e ? s : style(img);
      const src = img.currentSrc || img.src || img.getAttribute('src') || '';
      if (!src) return [];
      return [
        {
          k: 'image',
          ...base,
          name:
            nameOf(img, img.getAttribute('alt')) === 'Frame'
              ? 'Picture'
              : nameOf(img, img.getAttribute('alt')),
          s: read(is, BOX),
          src,
          alt: img.getAttribute('alt') || '',
          fit: val(is, 'object-fit') || 'fill',
          pos: val(is, 'object-position') || '50% 50%',
        },
      ];
    }
    if (tag === 'svg') {
      if (r.width < 1 || r.height < 1) return [];
      const g = svgOf(e, s, r);
      return [
        {
          k: 'svg',
          ...base,
          name: e.getAttribute('aria-label') || 'Drawing',
          s: read(s, BOX),
          svg: g.markup,
          inner: g.inner,
          viewBox: g.viewBox,
          fill: g.fill,
        },
      ];
    }
    if (tag === 'video' && e.getAttribute('poster'))
      return [
        {
          k: 'image',
          ...base,
          name: 'Video',
          s: read(s, BOX),
          src: e.poster || e.getAttribute('poster'),
          alt: '',
          fit: val(s, 'object-fit') || 'contain',
          pos: '50% 50%',
        },
      ];
    if (tag === 'canvas') {
      let src = '';
      try {
        src = e.toDataURL('image/png');
      } catch {
        src = '';
      }
      if (src && src.length > 100)
        return [
          {
            k: 'image',
            ...base,
            name: 'Canvas',
            s: read(s, BOX),
            src,
            alt: '',
            fit: 'fill',
            pos: '50% 50%',
          },
        ];
    }
    // A field: its box, and what it says (its words, else its hint).
    if (/^(input|textarea|select)$/.test(tag)) {
      const type = String(e.getAttribute('type') || '').toLowerCase();
      if (/^(hidden|checkbox|radio|range|color|file)$/.test(type))
        return [
          {
            k: 'frame',
            ...base,
            name: human(type) || 'Field',
            s: read(s, BOX),
            kids: [],
          },
        ];
      const hint = tag !== 'select' && !e.value;
      const words =
        tag === 'select'
          ? e.selectedOptions?.[0]?.textContent || ''
          : e.value || e.getAttribute('placeholder') || '';
      const n = {
        k: 'text',
        ...base,
        name: nameOf(e, words) || 'Field',
        s: read(s, [...TEXT, ...BOX], true),
        t: one(words) || ' ',
        pad: SIDES.map((d) => num(val(s, `padding-${d}`))),
        one: tag !== 'textarea',
        field: true,
      };
      // Its hint in the hint's colour.
      if (hint && !o.style) {
        try {
          const c = win.getComputedStyle(e, '::placeholder').color;
          if (c) n.s.color = c.replace(FUNC, rgbOf);
        } catch {
          // (As its words, then.)
        }
      }
      return [n];
    }
    if (isText(e) && !/^(video|iframe|canvas|hr|table)$/.test(tag)) {
      const n = textLayer(e, s, r);
      if (!n) return [];
      Object.assign(n, base.abs ? { abs: true } : {}, instanceOf(e));
      return [n];
    }
    // A box: its fill and frame, then what's in it.
    const kids = [];
    for (const c of e.childNodes) {
      if (c.nodeType === 1) kids.push(...layer(c));
      else if (c.nodeType === 3 && c.textContent.trim()) {
        const t = looseText(c, s);
        if (t) kids.push(t);
      }
    }
    const look = drawn(s);
    if (!look && !kids.length && !/^(iframe|video|hr|canvas)$/.test(tag)) {
      // An empty box draws nothing.
      count--;
      return [];
    }
    // A box that only holds one thing, in its very place, is that thing.
    if (!look && kids.length === 1 && val(s, 'opacity') === '1' && !abs) {
      const k = kids[0];
      if (
        Math.abs(k.x - base.x) <= 1 &&
        Math.abs(k.y - base.y) <= 1 &&
        Math.abs(k.w - base.w) <= 1 &&
        Math.abs(k.h - base.h) <= 1
      ) {
        count--;
        if (!k.comp) Object.assign(k, instanceOf(e));
        return kids;
      }
    }
    const n = {
      k: 'frame',
      ...base,
      name: nameOf(e),
      s: read(s, BOX),
      kids,
      ...instanceOf(e),
    };
    const bg = urlOf(val(s, 'background-image'));
    if (bg) n.bg = bg;
    const st = stackOf(n, s);
    if (st) n.stack = st;
    return [n];
  }

  /* ---------- rows and columns, as auto layout would place them ---------- */
  function stackOf(n, s) {
    const kids = n.kids;
    if (!kids.length || kids.some((k) => k.abs)) return null;
    const disp = val(s, 'display');
    const flex = /flex$/.test(disp);
    if (!flex && !/^(block|flow-root|list-item)$/.test(disp)) return null;
    const dir = flex ? val(s, 'flex-direction') || 'row' : 'column';
    if (/reverse/.test(dir)) return null;
    const row = /^row/.test(dir);
    const bw = SIDES.map((d) =>
      /^(none|hidden)$/.test(val(s, `border-${d}-style`))
        ? 0
        : num(val(s, `border-${d}-width`)),
    );
    const pd = SIDES.map((d, i) => num(val(s, `padding-${d}`)) + bw[i]);
    const inner = {
      x: n.x + pd[3],
      y: n.y + pd[0],
      w: n.w - pd[1] - pd[3],
      h: n.h - pd[0] - pd[2],
    };
    const [A, L, C, CL] = row ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'];
    const gaps = kids.slice(1).map((k, i) => k[A] - (kids[i][A] + kids[i][L]));
    if (gaps.some((g) => g < -1)) return null;
    const lead = kids[0][A] - inner[A];
    const last = kids[kids.length - 1];
    const trail = inner[A] + inner[L] - (last[A] + last[L]);
    const near = (a, b, d = 1.5) => Math.abs(a - b) <= d;
    let main = null,
      gap = 0;
    const jc = flex ? val(s, 'justify-content') : 'normal';
    if (
      kids.length > 1 &&
      /space-between/.test(jc) &&
      near(lead, 0) &&
      near(trail, 0)
    )
      main = 'SPACE_BETWEEN';
    else {
      if (gaps.length && gaps.some((g) => !near(g, gaps[0]))) return null;
      gap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
      if (near(lead, 0)) main = 'MIN';
      else if (near(lead, trail)) main = 'CENTER';
      else if (near(trail, 0)) main = 'MAX';
      else return null;
    }
    const at = kids.map((k) => ({
      start: k[C] - inner[C],
      end: inner[C] + inner[CL] - (k[C] + k[CL]),
    }));
    let cross;
    if (at.every((x) => near(x.start, 0))) cross = 'MIN';
    else if (at.every((x) => near(x.start, x.end))) cross = 'CENTER';
    else if (at.every((x) => near(x.end, 0))) cross = 'MAX';
    else return null;
    return {
      dir: row ? 'row' : 'column',
      gap: r2(Math.max(0, gap)),
      pad: pd.map(r2),
      main,
      cross,
      stretch: at.map((x) => near(x.start, 0) && near(x.end, 0)),
    };
  }

  /* ---------- the page ---------- */
  const body = doc.body;
  const html = doc.documentElement;
  const bs = style(body),
    hs = style(html);
  const width = Math.max(
    num(o.width) || 0,
    html.scrollWidth || 0,
    rect(body).width || 0,
  );
  const height = Math.max(
    html.scrollHeight || 0,
    body.scrollHeight || 0,
    rect(body).height || 0,
  );
  const kids = [];
  for (const c of body.childNodes) {
    if (c.nodeType === 1) kids.push(...layer(c));
    else if (c.nodeType === 3 && c.textContent.trim()) {
      const t = looseText(c, bs);
      if (t) kids.push(t);
    }
  }
  // The page's colour: the body's, else the page's, else white.
  const fill =
    [val(bs, 'background-color'), val(hs, 'background-color')].find(
      (c) => c && !/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(c),
    ) || 'rgb(255, 255, 255)';
  const bgImage =
    [val(bs, 'background-image'), val(hs, 'background-image')].find(
      (b) => b && b !== 'none',
    ) || '';
  const root = {
    k: 'frame',
    tag: 'body',
    name: one(o.title || doc.title) || 'Page',
    x: 0,
    y: 0,
    w: r2(width),
    h: r2(height),
    s: {
      ...read(bs, BOX),
      'background-color': fill,
      ...(bgImage ? { 'background-image': bgImage } : {}),
      overflow: 'hidden',
    },
    kids,
  };
  if (urlOf(bgImage)) root.bg = urlOf(bgImage);
  // Text styles `o.textStyles` names (--text-<name>-…), as the browser works
  // them out at this width, a clamp() included.
  const textStyles = (o.textStyles || []).map((name) => {
    const p = doc.createElement('span');
    p.setAttribute('data-fil-layer', '');
    p.textContent = 'x';
    p.style.cssText = `position: absolute; visibility: hidden; font-family: var(--text-${name}-family); font-size: var(--text-${name}-size); font-weight: var(--text-${name}-weight); line-height: var(--text-${name}-line-height); letter-spacing: var(--text-${name}-letter-spacing);`;
    body.appendChild(p);
    const c = style(p);
    const s = Object.fromEntries(
      [
        'font-family',
        'font-size',
        'font-weight',
        'font-style',
        'line-height',
        'letter-spacing',
      ].map((k) => [k, val(c, k)]),
    );
    p.remove();
    return { name, s };
  });
  return {
    v: 1,
    title: root.name,
    width: root.w,
    height: root.h,
    url: o.url || '',
    root,
    layers: count,
    partial,
    ...(textStyles.length ? { textStyles } : {}),
  };
}

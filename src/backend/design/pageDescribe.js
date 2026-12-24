/* What a page shows, read where it runs (the Design tab's frame, bridge.js
   'describe'), for a prompt that builds it again in another tool
   (pagePrompt.js): its sections from top to bottom, and in each, its words
   (headings, text, links, buttons, fields) and pictures in order, what sits
   side by side (columns, a row of cards), and the boxes they sit in; its
   colours, fonts, text styles, corners and shadows as the browser draws
   them, with how much each is used; and its motion attributes. Everything
   is measured, not guessed from the code: a page styled by classes,
   variables or a framework reads the same as one with its styles written
   in.

   Runs in the page's frame: nothing here may use anything outside it.
   `style` and `rect` stand in for the browser's in tests. */
export function describePage(doc, o = {}) {
  const win = doc.defaultView || {};
  const style = o.style || ((e) => win.getComputedStyle(e));
  const rect = o.rect || ((e) => e.getBoundingClientRect());
  // Elements read at most, and entries kept for a container's parts.
  const MOST = o.most || 6000;
  const PARTS = 24;
  const sx = win.scrollX || 0,
    sy = win.scrollY || 0;
  let seen = 0;

  const one = (s) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  const round = (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
  const bump = (m, k, w = 1) => k && m.set(k, (m.get(k) || 0) + w);
  const ranked = (m, most) =>
    [...m]
      .sort((a, b) => b[1] - a[1])
      .slice(0, most)
      .map(([v, n]) => ({ v, n: round(n) }));

  /* ---------- colours, as #RRGGBB (or rgba() when see-through) ---------- */
  const known = new Map();
  let ctx;
  const rgba = (c) => {
    c = String(c || '').trim();
    if (!c || c === 'transparent' || c === 'none') return null;
    if (known.has(c)) return known.get(c);
    let out = null;
    const m =
      /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(
        c,
      );
    if (m)
      out = [+m[1], +m[2], +m[3], m[4] == null ? 1 : m[5] ? m[4] / 100 : +m[4]];
    else if (o.colour) out = o.colour(c);
    else
      // oklch(), color(), color-mix(): as the browser draws them.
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
        out = [d[0], d[1], d[2], d[3] / 255];
      } catch {
        out = null;
      }
    known.set(c, out);
    return out;
  };
  const colourOf = (c) => {
    const v = rgba(c);
    if (!v || v[3] < 0.03) return null;
    const [r, g, b] = v.map((n) => Math.round(n));
    if (v[3] < 0.97) return `rgba(${r}, ${g}, ${b}, ${round(v[3], 2)})`;
    return (
      '#' +
      [r, g, b]
        .map((n) => n.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    );
  };

  /* ---------- tallies ---------- */
  const colours = new Map(); // colour → { bg: area, text: characters, line: count }
  const tally = (c, kind, w) => {
    if (!c) return;
    let x = colours.get(c);
    if (!x) colours.set(c, (x = { c, bg: 0, text: 0, line: 0 }));
    x[kind] += w;
  };
  const radii = new Map(),
    shadows = new Map(),
    widths = new Map(),
    pads = new Map(),
    blurs = new Map();
  // Text styles by what they are: { family, size, weight, lh, ls, color,
  // upper, italic, n (characters), roles {role: characters} }.
  const types = new Map();
  const fam = (f) =>
    one(String(f || '').split(',')[0]).replace(/^['"]|['"]$/g, '');
  const typeOf = (s, role, chars) => {
    const size = round(num(s.fontSize), 1);
    const t = {
      family: fam(s.fontFamily),
      size,
      weight: Math.round(num(s.fontWeight)) || 400,
      lh:
        s.lineHeight === 'normal' || !size
          ? null
          : round(num(s.lineHeight) / size, 2),
      ls:
        s.letterSpacing === 'normal' || !size
          ? 0
          : round(num(s.letterSpacing) / size, 3),
      color: colourOf(s.color),
      upper: s.textTransform === 'uppercase',
      italic: s.fontStyle === 'italic',
    };
    const k = [
      t.family,
      t.size,
      t.weight,
      t.lh,
      t.ls,
      t.color,
      t.upper ? 'U' : '',
      t.italic ? 'I' : '',
    ].join('|');
    let x = types.get(k);
    if (!x) types.set(k, (x = { ...t, k, n: 0, roles: {} }));
    x.n += chars;
    x.roles[role] = (x.roles[role] || 0) + chars;
    tally(t.color, 'text', chars);
    return k;
  };

  /* ---------- reading elements ---------- */
  const SKIP = /^(script|style|template|noscript|head|meta|link|title|base)$/;
  const INLINE =
    /^(abbr|b|bdi|bdo|cite|code|data|dfn|em|i|kbd|mark|q|s|samp|small|span|strong|sub|sup|time|u|var|font|del|ins|label|br|wbr)$/;
  const MEDIA =
    /^(img|picture|video|svg|canvas|iframe|input|textarea|select|hr)$/;
  // (Not what's moved out above the page or off its left, like a link to
  // skip to the content until it's tabbed to.)
  const shown = (e, s, r) =>
    !(
      s.display === 'none' ||
      s.visibility === 'hidden' ||
      s.visibility === 'collapse' ||
      (r.width < 1 && r.height < 1) ||
      r.bottom + sy <= 0 ||
      r.right + sx <= 0 ||
      e.hasAttribute('hidden') ||
      e.getAttribute('aria-hidden') === 'true'
    );
  const kidsOf = (e) =>
    [...e.children].filter((k) => {
      if (SKIP.test(k.localName)) return false;
      return shown(k, style(k), rect(k));
    });
  const inlineDisplay = (s) =>
    /^inline($|-block$)/.test(s.display) || s.display === 'contents';
  // The words an element shows, as they're written (not as text-transform
  // draws them), without what's hidden.
  // A line break reads as " / " (`br`), but in a heading, where it's only
  // where the line turns.
  const words = (e, br = ' / ') => {
    let s = '';
    for (const n of e.childNodes) {
      if (n.nodeType === 3) s += n.data;
      else if (n.nodeType === 1) {
        const t = n.localName;
        if (t === 'br') s += br;
        if (SKIP.test(t) || t === 'svg' || t === 'br') continue;
        const st = style(n);
        if (st.display === 'none' || st.visibility === 'hidden') continue;
        const gap = inlineDisplay(st) ? '' : ' ';
        s += gap + words(n, br) + gap;
      }
    }
    return s;
  };
  // (Words drawn twice for a hover that rolls them, once.)
  const textOf = (e, br) => {
    const t = one(words(e, br)).replace(/^\/ | \/$/g, '');
    const half = t.slice(0, (t.length - 1) / 2);
    return cut(
      t.length > 3 && t.length % 2 && t === `${half} ${half}` ? half : t,
      600,
    );
  };
  const ownText = (e) =>
    [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
  const nameOf = (e) => {
    const n = one(
      e.getAttribute('aria-label') ||
        e.getAttribute('data-name') ||
        e.getAttribute('data-framer-name') ||
        '',
    );
    if (n) return cut(n, 60);
    const id = e.id || '';
    // An id that reads as words, not a builder's hash.
    return /^[a-z][a-z-_ ]{2,30}$/i.test(id) && !/\d/.test(id)
      ? id.replace(/[-_]+/g, ' ')
      : '';
  };
  const hrefOf = (e) => {
    const h = (e.getAttribute('href') || '').trim();
    return h && !/^javascript:/i.test(h) ? cut(h, 200) : '';
  };
  const motionOf = (e) => {
    let m = null;
    for (const k of ['appear', 'scroll', 'hover', 'press', 'loop']) {
      const v = e.getAttribute('data-fil-' + k);
      if (v != null) (m = m || {})[k] = cut(v, 120);
    }
    return m;
  };
  const urlIn = (bg) => {
    const m = /url\(\s*(['"]?)([^'")]+)\1\s*\)/.exec(bg || '');
    return m ? m[2] : '';
  };
  const radiusOf = (s) => {
    const r = [
      s.borderTopLeftRadius,
      s.borderTopRightRadius,
      s.borderBottomRightRadius,
      s.borderBottomLeftRadius,
    ].map((v) => round(num(v)));
    if (!r.some(Boolean)) return '';
    return r.every((v) => v === r[0])
      ? `${r[0]}px`
      : r.map((v) => `${v}px`).join(' ');
  };
  // How a box looks: its fill (a colour, a gradient or a picture), border,
  // corners, shadow and a frosted backdrop. Null when it shows nothing of
  // its own over `under` (the colour behind it).
  const lookOf = (e, s, r, under) => {
    const look = {};
    const fill = colourOf(s.backgroundColor);
    if (fill && fill !== under) look.fill = fill;
    const img =
      s.backgroundImage && s.backgroundImage !== 'none'
        ? s.backgroundImage
        : '';
    if (/gradient\(/.test(img))
      look.gradient = cut(img.replace(/\s+/g, ' '), 220);
    const pic = urlIn(img);
    if (pic && !/^data:/.test(pic)) look.picture = pic;
    // Its border, or the lines along some of its sides.
    const sides = ['Top', 'Right', 'Bottom', 'Left']
      .map((side) => ({
        side: side.toLowerCase(),
        w:
          s[`border${side}Style`] === 'none'
            ? 0
            : round(num(s[`border${side}Width`]), 1),
        c: colourOf(s[`border${side}Color`]),
      }))
      .filter((b) => b.w > 0 && b.c);
    if (
      sides.length === 4 &&
      sides.every((b) => b.w === sides[0].w && b.c === sides[0].c)
    )
      look.border = `${sides[0].w}px ${sides[0].c}`;
    else if (sides.length)
      look.lines = sides
        .map((b) => `${b.w}px ${b.c} along the ${b.side}`)
        .join(', ');
    for (const b of sides) tally(b.c, 'line', 1);
    const radius = radiusOf(s);
    if (
      radius &&
      (look.fill ||
        look.gradient ||
        look.picture ||
        look.border ||
        look.lines ||
        s.overflow !== 'visible')
    )
      look.radius = radius;
    if (s.boxShadow && s.boxShadow !== 'none')
      look.shadow = cut(s.boxShadow, 140);
    const bd = s.backdropFilter || s.webkitBackdropFilter;
    if (bd && bd !== 'none') look.backdrop = cut(bd, 60);
    if (look.radius) bump(radii, look.radius);
    if (look.shadow) bump(shadows, look.shadow);
    if (look.backdrop) bump(blurs, look.backdrop);
    if (look.fill) tally(look.fill, 'bg', r.width * r.height);
    return Object.keys(look).length ? look : null;
  };
  const sizeOf = (r) => ({ w: Math.round(r.width), h: Math.round(r.height) });
  // A link or a control drawn as a button: a fill or a border, and padding.
  const buttonish = (e, s) =>
    e.localName === 'button' ||
    e.getAttribute('role') === 'button' ||
    (e.localName === 'a' &&
      (colourOf(s.backgroundColor) ||
        (num(s.borderTopWidth) > 0 &&
          s.borderTopStyle !== 'none' &&
          num(s.borderBottomWidth) > 0)) &&
      num(s.paddingLeft) >= 6);

  /** The entries element `e` adds, over a box coloured `under`. */
  function node(e, under, depth) {
    if (++seen > MOST || depth > 40) return [];
    const tag = e.localName;
    const s = style(e),
      r = rect(e);
    if (!shown(e, s, r)) return [];
    const m = motionOf(e);
    const put = (x) => [m ? { ...x, m } : x];
    if (tag === 'img') {
      const src = e.currentSrc || e.getAttribute('src') || '';
      return put({
        k: 'img',
        src: /^data:/.test(src) ? '' : src,
        alt: cut(one(e.getAttribute('alt')), 160),
        ...sizeOf(r),
        fit: s.objectFit && s.objectFit !== 'fill' ? s.objectFit : '',
        radius: radiusOf(s),
      });
    }
    if (tag === 'picture') {
      const img = e.querySelector('img');
      return img ? node(img, under, depth + 1) : [];
    }
    if (tag === 'video') {
      const src =
        e.currentSrc ||
        e.getAttribute('src') ||
        e.querySelector('source')?.getAttribute('src') ||
        '';
      return put({
        k: 'video',
        src: /^(data|blob):/.test(src) ? '' : src,
        poster: e.getAttribute('poster') || '',
        ...sizeOf(r),
        loop: e.loop,
        auto: e.autoplay,
        radius: radiusOf(s),
      });
    }
    if (tag === 'svg') {
      const label = one(
        e.getAttribute('aria-label') ||
          e.querySelector('title')?.textContent ||
          '',
      );
      return put({
        k: 'svg',
        label: cut(label, 80),
        ...sizeOf(r),
        color: colourOf(s.color),
      });
    }
    if (tag === 'canvas') return put({ k: 'canvas', ...sizeOf(r) });
    if (tag === 'iframe')
      return put({
        k: 'embed',
        src: cut(e.getAttribute('src') || '', 200),
        ...sizeOf(r),
      });
    if (tag === 'hr')
      return put({ k: 'line', color: colourOf(s.borderTopColor) });
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      const type = tag === 'input' ? e.getAttribute('type') || 'text' : tag;
      if (type === 'hidden') return [];
      const id = e.id;
      const lab =
        (id && doc.querySelector(`label[for="${id.replace(/"/g, '\\"')}"]`)) ||
        e.closest('label');
      return put({
        k: 'field',
        type,
        label: cut(
          one(e.getAttribute('aria-label') || (lab ? words(lab) : '')),
          80,
        ),
        ph: cut(one(e.getAttribute('placeholder')), 80),
        value:
          type === 'submit' || type === 'button' ? cut(one(e.value), 60) : '',
        options:
          tag === 'select'
            ? [...e.options]
                .slice(0, 12)
                .map((x) => cut(one(x.textContent), 40))
            : undefined,
        look: lookOf(e, s, r, under),
      });
    }
    if (buttonish(e, s)) {
      const t =
        textOf(e, ' ') ||
        one(e.getAttribute('aria-label') || e.getAttribute('title') || '');
      return put({
        k: 'btn',
        t: cut(t, 80),
        href: tag === 'a' ? hrefOf(e) : '',
        y: t ? typeOf(s, 'button', t.length) : null,
        look: lookOf(e, s, r, under),
        pad: `${round(num(s.paddingTop))}px ${round(num(s.paddingLeft))}px`,
        icon: !!e.querySelector('svg, img'),
      });
    }
    if (/^h[1-6]$/.test(tag)) {
      const t = textOf(e, ' ');
      return t
        ? put({ k: 'h', l: +tag[1], t, y: typeOf(s, tag, t.length) })
        : [];
    }
    const kids = kidsOf(e);
    // A list of plain items.
    if (
      (tag === 'ul' || tag === 'ol') &&
      kids.length &&
      kids.every(
        (k) =>
          k.localName === 'li' &&
          !k.querySelector(
            'img,video,svg,h1,h2,h3,h4,h5,h6,ul,ol,p,div,button',
          ),
      )
    ) {
      const items = kids
        .slice(0, 40)
        .map((k) => cut(one(words(k)), 200))
        .filter(Boolean);
      const y = items.length
        ? typeOf(style(kids[0]), 'text', items.join('').length)
        : null;
      return items.length
        ? put({
            k: 'list',
            ordered: tag === 'ol',
            items,
            more: Math.max(0, kids.length - 40),
            y,
          })
        : [];
    }
    // Words: text of its own, or only inline words (not links standing
    // alone, which are entries of their own), with nothing set apart as a
    // block of its own in them.
    const blockKid = (k) => MEDIA.test(k.localName) || !inlineDisplay(style(k));
    const own = ownText(e);
    const blocks = kids.filter(blockKid);
    const plain =
      !blocks.length &&
      (own ||
        (kids.length > 0 &&
          kids.every(
            (k) =>
              INLINE.test(k.localName) &&
              !buttonish(k, style(k)) &&
              !k.querySelector('img,video,svg,canvas,button,input'),
          )));
    if (plain) {
      const t = textOf(e);
      if (!t) return [];
      if (tag === 'a')
        return put({
          k: 'a',
          t: cut(t, 120),
          href: hrefOf(e),
          y: typeOf(s, 'link', t.length),
        });
      const links = [...e.querySelectorAll('a[href]')]
        .slice(0, 6)
        .map((a) => ({ t: cut(one(words(a)), 60), href: hrefOf(a) }));
      return put({
        k: 't',
        t,
        y: typeOf(s, 'text', t.length),
        ...(links.length ? { links } : {}),
      });
    }
    // A box: its own look, then what's in it.
    const look = lookOf(e, s, r, under);
    const behind = look?.fill || under;
    if (!kids.length) {
      // A shape: a filled box, a picture drawn as its background.
      if (look?.picture)
        return put({
          k: 'img',
          src: look.picture,
          alt: nameOf(e),
          ...sizeOf(r),
          fit:
            s.backgroundSize === 'cover'
              ? 'cover'
              : s.backgroundSize === 'contain'
                ? 'contain'
                : '',
          radius: look.radius || '',
          bg: true,
        });
      if (look && r.width >= 4 && r.height >= 4)
        return put({ k: 'shape', ...sizeOf(r), look });
      return [];
    }
    const items = own
      ? mixed(e, s, behind, depth)
      : arrange(e, s, kids, behind, depth);
    if (!items.length) return [];
    const name = nameOf(e);
    // Wrapped when it shows as a box, or moves as one.
    if (look || m || (tag === 'form' && items.length > 1) || tag === 'a')
      return [
        {
          k: 'box',
          tag: tag === 'form' || tag === 'a' ? tag : undefined,
          href: tag === 'a' ? hrefOf(e) : undefined,
          name: name || undefined,
          ...sizeOf(r),
          look,
          items,
          ...(m ? { m } : {}),
        },
      ];
    return items;
  }

  /** Element `e`'s words and the blocks between them, in order: a title in
      a <b> set apart above its words, lines of a footer column. */
  function mixed(e, s, under, depth) {
    const out = [];
    let run = '';
    const flush = () => {
      const t = cut(one(run).replace(/^\/ | \/$/g, ''), 600);
      if (t) out.push({ k: 't', t, y: typeOf(s, 'text', t.length) });
      run = '';
    };
    for (const n of e.childNodes) {
      if (n.nodeType === 3) run += n.data;
      else if (n.nodeType === 1 && !SKIP.test(n.localName)) {
        if (n.localName === 'br') {
          run += ' / ';
          continue;
        }
        const st = style(n);
        if (st.display === 'none') continue;
        if (MEDIA.test(n.localName) || !inlineDisplay(st) || buttonish(n, st)) {
          flush();
          out.push(...node(n, under, depth + 1));
        } else run += words(n);
      }
    }
    flush();
    return out;
  }

  // The structure of what an entry list shows, to tell repeats (cards).
  const shape = (items) =>
    items
      .map(
        (x) =>
          x.k +
          (x.k === 'h' ? x.l : '') +
          (x.items
            ? '(' + shape(x.items) + ')'
            : x.parts
              ? '[' + x.parts.length + ']'
              : ''),
      )
      .join(',');

  /** `kids` of `e` as entries: in columns when any of them sit side by
      side (a picture beside its words, a row of cards), else one after
      another. A column is what lines up from top to bottom, wrapped or not
      (a heading and its words placed straight in a grid). */
  function arrange(e, s, kids, under, depth) {
    const out = (k) => node(k, under, depth + 1);
    if (/^inline/.test(s.display) || kids.length < 2) return kids.flatMap(out);
    // The parts that show something (not the 1px rules between them).
    const kept = kids
      .slice(0, PARTS)
      .map((k) => ({ p: out(k), b: rect(k) }))
      .filter((x) => x.p.length);
    if (kept.length < 2) return kept.flatMap((x) => x.p);
    const across = (a, b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) >
      Math.min(a.width, b.width) * 0.5;
    const down = (a, b) =>
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >
      Math.min(a.height, b.height) * 0.5;
    const group = (list, near) => {
      const groups = [];
      for (const x of list) {
        const g = groups.find((w) => w.some((y) => near(y.b, x.b)));
        if (g) g.push(x);
        else groups.push([x]);
      }
      return groups;
    };
    const cols = group(kept, across).sort(
      (a, b) =>
        Math.min(...a.map((x) => x.b.left)) -
        Math.min(...b.map((x) => x.b.left)),
    );
    // Side by side: two parts of different columns at the same height.
    const beside =
      cols.length > 1 &&
      kept.some((x, i) =>
        kept.some((y, j) => j > i && down(x.b, y.b) && !across(x.b, y.b)),
      );
    if (!beside) return kept.flatMap((x) => x.p);
    const rows = group(kept, down);
    const same = kept.every((x) => shape(x.p) === shape(kept[0].p));
    const edges = cols.map((c) => [
      Math.min(...c.map((x) => x.b.left)),
      Math.max(...c.map((x) => x.b.right)),
    ]);
    const gaps = edges
      .slice(1)
      .map(([l], i) => l - edges[i][1])
      .filter((g) => g >= 0);
    const gap = Math.max(
      0,
      Math.round(num(s.columnGap) || (gaps.length ? Math.min(...gaps) : 0)),
    );
    return [
      {
        k: 'cols',
        cols: cols.length,
        rows: same ? rows.length : 1,
        gap,
        w: Math.round(rect(e).width),
        widths: edges.map(([l, r]) => Math.round(r - l)),
        same,
        // Alike (cards): each one; else each column, top to bottom.
        parts: same
          ? kept.map((x) => x.p)
          : cols.map((c) =>
              [...c].sort((a, b) => a.b.top - b.b.top).flatMap((x) => x.p),
            ),
        // (Past the first PARTS, only counted.)
        more: Math.max(0, kids.length - PARTS),
        wrap: s.flexWrap === 'wrap' || undefined,
        grid:
          s.display === 'grid'
            ? cut(s.gridTemplateColumns || '', 80) || undefined
            : undefined,
        spread: /^space-/.test(s.justifyContent) || undefined,
      },
    ];
  }

  /* ---------- the page ---------- */
  const root = doc.documentElement;
  const body = doc.body;
  if (!body) return null;
  const bs = style(body),
    hs = style(root);
  const pageBg =
    colourOf(bs.backgroundColor) || colourOf(hs.backgroundColor) || '#FFFFFF';
  const pageW = root.clientWidth || rect(body).width;
  // Its sections: the children of the first element holding more than one
  // (past wrappers like #root), and those of a <main> among them.
  let top = body;
  for (let i = 0; i < 6; i++) {
    const k = kidsOf(top);
    if (
      k.length === 1 &&
      !/^(header|nav|footer|section|main)$/.test(k[0].localName) &&
      !MEDIA.test(k[0].localName)
    )
      top = k[0];
    else break;
  }
  const blocks = kidsOf(top).flatMap((b) =>
    b.localName === 'main' && kidsOf(b).length > 1 ? kidsOf(b) : [b],
  );
  const sections = [];
  for (const b of blocks) {
    if (seen > MOST) break;
    const s = style(b),
      r = rect(b);
    const look = lookOf(b, s, r, pageBg);
    const pad = Math.round(num(s.paddingTop));
    if (pad) bump(pads, pad);
    const kids = kidsOf(b);
    seen++;
    // (A section that's only a filled box says so by its look.)
    const items = kids.length
      ? arrange(b, s, kids, look?.fill || pageBg, 1)
      : node(b, pageBg, 1).filter((x) => x.k !== 'shape');
    const heading = (function first(list) {
      for (const x of list) {
        if (x.k === 'h') return x.t;
        const inner = x.items || x.parts?.flat();
        const got = inner && first(inner);
        if (got) return got;
      }
      return '';
    })(items);
    if (!items.length && !look) continue;
    sections.push({
      tag: b.localName,
      name: nameOf(b) || undefined,
      heading: heading ? cut(heading, 80) : undefined,
      y: Math.round(r.top + sy),
      h: Math.round(r.height),
      w: Math.round(r.width),
      look,
      stuck:
        s.position === 'sticky' || s.position === 'fixed'
          ? s.position
          : undefined,
      m: motionOf(b) || undefined,
      items,
    });
  }
  // How wide its content runs: the most used width of centred boxes with a
  // max-width, narrower than the page.
  let looked = 0;
  for (const e of body.querySelectorAll('*')) {
    if (++looked > MOST) break;
    const s = style(e);
    if (s.maxWidth === 'none' || s.display === 'none') continue;
    const r = rect(e);
    if (r.width < 480 || r.width > pageW - 24) continue;
    if (Math.abs(r.left + sx - (pageW - r.right - sx)) <= 4)
      bump(widths, Math.round(r.width));
  }
  // Its variables that are colours or fonts, so a colour can go by its
  // name (o.vars: bridge.js vars()).
  const vars = [];
  for (const v of o.vars || []) {
    const value = String(v.value || '').trim();
    if (!value || value.length > 200) continue;
    if (/^-?[\d.]+(px|rem|em|%|vh|vw|s|ms)?$/.test(value)) {
      if (/radius|space|gap|pad|size|width|max/i.test(v.name))
        vars.push({ name: v.name, v: value });
      continue;
    }
    const c = /^(#|rgb|hsl|hwb|lab|lch|oklab|oklch|color)/i.test(value)
      ? colourOf(value)
      : null;
    if (c) vars.push({ name: v.name, c });
    else if (
      /font|family|serif|sans|mono/i.test(v.name + value) &&
      !/\(/.test(value)
    )
      vars.push({ name: v.name, font: fam(value) });
  }
  // Where its fonts come from.
  const google = new Set();
  for (const l of doc.querySelectorAll(
    'link[href*="fonts.googleapis.com"], style',
  )) {
    const text =
      l.localName === 'link' ? l.getAttribute('href') : l.textContent;
    for (const m of String(text || '').matchAll(
      /fonts\.googleapis\.com\/css2?\?([^"')\s]+)/g,
    ))
      for (const f of m[1].matchAll(/family=([^&]+)/g))
        for (const name of decodeURIComponent(f[1].replace(/\+/g, ' ')).split(
          '|',
        ))
          google.add(name.split(':')[0].trim());
  }
  const faces = new Set();
  for (const sh of doc.styleSheets || []) {
    let rules;
    try {
      rules = sh.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules || [])
      if (rule.type === 5)
        faces.add(fam(rule.style.getPropertyValue('font-family')));
  }
  // What its own scripts say they do: their comments, and the libraries
  // they load.
  const notes = [];
  const libs = new Set();
  for (const sc of doc.querySelectorAll('script')) {
    // (Not the studio's own, data-fil-…: this bridge, the fit, motion.)
    if ([...sc.attributes].some((a) => a.name.startsWith('data-fil'))) continue;
    const src = sc.getAttribute('src') || '';
    const lib =
      /(three|gsap|scrolltrigger|lenis|swiper|lottie|matter|anime|framer-motion|motion|p5|pixi|ogl|chart|d3)[\w.-]*?(?:\.min)?\.(?:m?js)/i.exec(
        src.split('?')[0].split('/').pop() || '',
      );
    if (lib) libs.add(lib[1].toLowerCase());
    for (const m of (sc.textContent || '').matchAll(
      /(?:^|\n)\s*(?:\/\/|\/\*+|\*)\s*([A-Z][^\n*]{12,160})/g,
    )) {
      const line = one(m[1]).replace(/\*\/$/, '').trim();
      if (!notes.includes(line) && notes.length < 12) notes.push(line);
    }
    for (const m of (sc.textContent || '').matchAll(
      /from\s+['"](?:https?:[^'"]*\/)?(three|gsap|lenis|@?motion|swiper|ogl|pixi\.js|p5)\b/g,
    ))
      libs.add(m[1].replace('@', ''));
  }
  const desc =
    doc.querySelector('meta[name="description"]')?.getAttribute('content') ||
    '';
  return {
    title: cut(one(doc.title), 160),
    about: cut(one(desc), 300),
    lang: root.getAttribute('lang') || '',
    width: Math.round(pageW),
    height: Math.round(root.scrollHeight || rect(body).height),
    bg: pageBg,
    text: colourOf(bs.color),
    colours: [...colours.values()]
      .map((x) => ({ ...x, bg: Math.round(x.bg) }))
      .sort(
        (a, b) =>
          b.bg +
          b.text * 400 +
          b.line * 2000 -
          (a.bg + a.text * 400 + a.line * 2000),
      )
      .slice(0, 16),
    types: [...types.values()].sort((a, b) => b.n - a.n).slice(0, 60),
    radii: ranked(radii, 6),
    shadows: ranked(shadows, 4),
    blurs: ranked(blurs, 2),
    widths: ranked(widths, 3),
    pads: ranked(pads, 3),
    vars,
    google: [...google],
    faces: [...faces].filter(Boolean),
    sections,
    notes,
    libs: [...libs],
    read: seen,
    full: seen > MOST,
  };
}

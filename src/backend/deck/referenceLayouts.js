/* Six authored slide systems. Only the design language is borrowed: all
   pictures come from Fil, every word and shape remains an editable element.
   Helpers are passed in to keep this module independent of deck parsing. */
export function referenceEls(id, t, c, { el, plainText }) {
  if (id === 'blank') return [];
  const out = [],
    k = t.motif;
  const add = (e) => (out.push(e), e);
  const finish = () => {
    // A single automatic build group keeps the cadence under two seconds.
    // Furniture stays still; meaning arrives in the order it is read.
    const headlineFx = {
      dusk: 'rise',
      gilded: 'mask',
      toybox: 'mask',
      sketch: 'wipe',
      vellum: 'rise',
      blackout: 'fade',
    }[k];
    const seen = {};
    for (const e of out) {
      if (e.role === 'motif' || (e.type === 'text' && !e.text)) continue;
      const n = seen[e.role] || 0;
      seen[e.role] = n + 1;
      const headline = ['title', 'quote', 'number'].includes(e.role);
      const item = [
        'card',
        'index',
        'heading',
        'body',
        'value',
        'photo',
      ].includes(e.role);
      const at = headline
        ? 0.12 + n * 0.12
        : e.role === 'label'
          ? 0
          : item
            ? 0.32 + n * 0.12
            : 0.24;
      e.build = {
        fx: headline
          ? headlineFx
          : e.type === 'image'
            ? k === 'sketch'
              ? 'wipe'
              : 'fade'
            : e.type === 'chart' || e.type === 'table'
              ? 'wipe'
              : k === 'toybox' && e.role === 'card'
                ? 'pop'
                : 'fade',
        start: 'with',
        delay: at,
        dur: headline ? 0.8 : e.type === 'image' ? 0.9 : 0.65,
        ...(headline && String(e.text).includes('\n') ? { by: 'line' } : {}),
      };
    }
    return out;
  };
  const shape = (x, y, w, h, fill = 'line', extra = {}, role = 'motif') =>
    add(el('shape', role, x, y, w, h, { shape: 'rect', fill, ...extra }));
  const rule = (x, y, w, color = 'line') => shape(x, y, w, 2, color);
  const icon = (name, x, y, size, color = 'ink') =>
    shape(x, y, size, size, color, { shape: `solar-${name}` });
  const tx = (role, text, x, y, w, h, size = 32, extra = {}) => {
    const s = {
      font: 'text',
      fit: true,
      size,
      weight: 400,
      color: 'ink',
      lh: 1.25,
      ...extra,
    };
    // Reserve the whole box, including edited copy, and shrink before words
    // can touch the next region. The renderer repeats the conservative fit after edits.
    const char =
      s.font === 'display' && ['gilded', 'toybox'].includes(k) ? 0.48 : 0.55;
    const lines = (n) =>
      String(text || '')
        .split('\n')
        .reduce(
          (v, l) =>
            v +
            Math.max(
              1,
              Math.ceil(
                plainText(l).length / Math.max(1, Math.floor(w / (n * char))),
              ),
            ),
          0,
        );
    while (s.size > 18 && lines(s.size) * s.size * s.lh > h - 6) s.size -= 2;
    return add(
      el('text', role, x, y, w, h, { text: String(text || ''), style: s }),
    );
  };
  const title = (
    text,
    x,
    y,
    w,
    h,
    size = t.title.size,
    extra = {},
    role = 'title',
  ) =>
    tx(role, text, x, y, w, h, size, {
      font: 'display',
      ...t.title,
      size,
      ...extra,
    });
  const mono = (role, text, x, y, w = 800, extra = {}) =>
    tx(role, text, x, y, w, 40, 21, {
      font: 'mono',
      color: 'muted',
      upper: true,
      ls: 0.1,
      ...extra,
    });
  const pic = (x, y, w, h, src = c.image, extra = {}, role = 'picture') =>
    add(
      el('image', role, x, y, w, h, {
        src: src || '',
        fit: 'cover',
        radius: t.radius,
        ...(k === 'blackout' ? { grayscale: true } : {}),
        ...extra,
      }),
    );
  const button = (text, x, y, w = 360, role = 'caption') => {
    shape(x, y, w, 76, k === 'gilded' ? 'ink' : 'accent', {
      radius: k === 'toybox' ? 0 : 40,
    });
    tx(
      role,
      String(text).replace(/\s*[→↗]\s*$/, ''),
      x + 24,
      y + 22,
      w - 92,
      40,
      22,
      {
        color: k === 'gilded' ? 'bg' : 'accentInk',
        font: 'mono',
        weight: 500,
      },
    );
    icon(
      'arrow-right',
      x + w - 54,
      y + 24,
      28,
      k === 'gilded' ? 'bg' : 'accentInk',
    );
  };
  const head = () => {
    if (c.label)
      mono(
        'label',
        c.label,
        96,
        k === 'dusk' ? 50 : k === 'blackout' ? 46 : 82,
        1440,
        {
          color: k === 'toybox' ? 'c1' : 'muted',
        },
      );
    title(
      c.title,
      96,
      160,
      k === 'blackout' ? 1200 : 1728,
      170,
      t.heading.size,
    );
  };
  const glass = (x, y, w, h) =>
    shape(x, y, w, h, 'card', { radius: 30, stroke: 'line', sw: 2 }, 'card');
  const measure = (y) => {
    rule(64, y, 1792, 'accent');
    for (const x of [64, 960, 1854]) shape(x, y - 10, 2, 22, 'accent');
  };
  const toys = (x, y, s = 1) => {
    // A freestanding arch, half disc, cone and balls, all native shapes.
    shape(x, y + 260 * s, 620 * s, 54 * s, 'c3', { radius: 28 });
    shape(x + 50 * s, y + 20 * s, 220 * s, 270 * s, 'c1', { shape: 'arch' });
    shape(x + 300 * s, y + 70 * s, 180 * s, 220 * s, 'accent', {
      shape: 'half',
      rot: 90,
    });
    shape(x + 455 * s, y + 165 * s, 150 * s, 130 * s, 'c2', {
      shape: 'triangle',
    });
    shape(x + 90 * s, y - 60 * s, 100 * s, 100 * s, 'c3', { shape: 'ellipse' });
    shape(x + 530 * s, y + 30 * s, 60 * s, 60 * s, 'c1', { shape: 'ellipse' });
  };
  const rays = () => {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      shape(
        1490 + Math.cos(a) * 240,
        510 + Math.sin(a) * 240,
        210,
        2,
        'accent',
        { rot: (a * 180) / Math.PI, opacity: 0.35 },
      );
    }
  };
  // Each design's persistent furniture; decoration never carries content.
  if (k === 'dusk') {
    glass(40, 28, 1840, 76);
    mono('motif', 'FORM  /  LIGHT  /  LIFE', 1160, 48, 620, {
      align: 'right',
      size: 17,
    });
  } else if (k === 'gilded') {
    shape(80, 960, 64, 64, null, { shape: 'ellipse', stroke: 'line', sw: 2 });
    icon('arrow-right-up', 98, 978, 28, 'accent');
    rule(170, 992, 1660);
  } else if (k === 'toybox') {
    for (let x = 88; x < 1920; x += 288) shape(x, 0, 1, 1080, 'line');
    for (let i = 0; i < 3; i++)
      shape(96 + i * 36, 44, 22, 22, 'ink', {
        shape: i === 1 ? 'rect' : 'ellipse',
      });
  } else if (k === 'sketch') {
    shape(20, 20, 1880, 1040, null, { stroke: 'line', sw: 2 });
    measure(988);
    mono('motif', 'FIELD NOTES', 96, 1010, 800, {
      color: 'accent',
      size: 16,
    });
    icon('arrow-right-up', 238, 1010, 22, 'accent');
    mono('motif', '005', 1700, 1010, 120, {
      align: 'right',
      color: 'accent',
      size: 16,
    });
  } else if (k === 'vellum') {
    for (let x = 0; x < 1920; x += 80)
      shape(x, 0, 1, 1080, 'line', { opacity: 0.5 });
    for (let y = 0; y < 1080; y += 80)
      shape(0, y, 1920, 1, 'line', { opacity: 0.5 });
    mono('motif', 'COLLECTED / CONSIDERED', 96, 1004, 1000, { size: 16 });
  } else if (k === 'blackout') {
    rule(80, 104, 1760);
    shape(1790, 58, 12, 12, '#ff493d', { shape: 'ellipse' });
    mono('motif', 'REC', 1680, 46, 84, { align: 'right', size: 16 });
    mono('motif', 'DESIGN / ENGINEERING / SOUND', 96, 1010, 1500, { size: 16 });
  }

  if (['cover', 'title', 'section', 'closing'].includes(id)) {
    const cover = id === 'cover',
      closing = id === 'closing';
    if (k === 'dusk') {
      if (cover) pic(990, 190, 830, 650);
      else {
        shape(1400, 420, 360, 360, null, {
          shape: 'ellipse',
          stroke: 'line',
          sw: 2,
        });
        shape(1440, 460, 280, 280, null, {
          shape: 'ellipse',
          stroke: 'line',
          sw: 1,
        });
      }
      if (c.label) mono('label', c.label, 88, 50, 1000, { color: 'ink' });
      title(c.title, 96, 268, cover ? 830 : 1260, 390, 116);
      tx('subtitle', c.subtitle, 96, 700, 760, 138, 30, {
        color: 'muted',
        lh: 1.45,
      });
      if (c.caption) button(c.caption, 96, 888, 470);
      if (id === 'section')
        title(
          c.number || '01',
          1420,
          600,
          330,
          280,
          210,
          { color: 'accent' },
          'number',
        );
    } else if (k === 'gilded') {
      if (c.label) mono('label', c.label, 80, 58, 1300, { color: 'ink' });
      if (cover) pic(850, 236, 960, 520, c.image, { radius: 260 });
      shape(740, 268, 26, 180, 'accent', { rot: 18 });
      if (cover && String(c.title).includes('\n')) {
        const lines = String(c.title).split('\n');
        const h = Math.min(190, 560 / lines.length);
        lines.forEach((line, i) =>
          title(
            line,
            i % 2 ? 160 : 80,
            180 + i * h,
            i % 2 ? 640 : 720,
            h,
            162,
            { upper: true },
          ),
        );
      } else
        title(c.title, 80, 212, cover ? 760 : 1500, cover ? 500 : 390, 162, {
          upper: true,
        });
      tx(
        'subtitle',
        c.subtitle,
        cover ? 1050 : 80,
        cover ? 780 : 650,
        cover ? 720 : 1100,
        132,
        30,
        { color: 'muted' },
      );
      if (c.caption) {
        const y = cover ? 796 : 830;
        button(c.caption, 80, y, 430);
        shape(526, y, 76, 76, 'accent', { shape: 'ellipse' });
        icon('arrow-right-up', 546, y + 20, 36, 'bg');
      }
      if (id === 'section')
        title(
          c.number || '01',
          1430,
          620,
          360,
          300,
          240,
          { color: 'accent' },
          'number',
        );
    } else if (k === 'toybox') {
      if (c.label) mono('label', c.label, 96, 126, 1600, { color: 'c1' });
      title(c.title, 96, 210, cover ? 770 : 1320, 550, 156, { upper: true });
      if (cover) {
        pic(990, 210, 800, 500, c.image, { radius: 0 });
        toys(1250, 805, 0.7);
      } else toys(1280, 640, 0.7);
      tx('subtitle', c.subtitle, 96, 778, 920, 105, 30);
      if (c.caption) button(c.caption, 96, 912, 470);
      if (id === 'section')
        title(
          c.number || '01',
          1380,
          240,
          420,
          300,
          250,
          { color: 'accent' },
          'number',
        );
    } else if (k === 'sketch') {
      if (c.label) mono('label', c.label, 96, 60, 1500, { color: 'accent' });
      if (cover)
        pic(510, 140, 960, 480, c.image, { radius: 0, fit: 'contain' });
      else {
        measure(344);
        if (closing) icon('arrow-right-up', 1410, 450, 280, 'line');
        else
          title(
            id === 'section' ? c.number || '01' : '01',
            1380,
            420,
            400,
            360,
            280,
            { color: 'line' },
            id === 'section' ? 'number' : 'motif',
          );
      }
      title(c.title, 96, cover ? 666 : 450, 1100, cover ? 260 : 340, 100, {
        upper: true,
        weight: 300,
      });
      tx('subtitle', c.subtitle, 1320, 730, 480, 150, 26, { color: 'muted' });
      if (c.caption) button(c.caption, 1320, 890, 480);
    } else if (k === 'vellum') {
      if (c.label) mono('label', c.label, 96, 68, 1400);
      if (cover) {
        shape(1000, 160, 820, 700, 'card', { stroke: 'ink', sw: 1 });
        pic(1032, 192, 756, 600, c.image, { radius: 0 });
        mono('motif', 'PLATE 01 / AT DUSK', 1048, 808, 700, { size: 16 });
      } else {
        rays();
        shape(1450, 435, 240, 240, 'accent', { shape: 'ellipse' });
      }
      title(c.title, 96, 260, cover ? 820 : 1120, 430, 132);
      tx('subtitle', c.subtitle, 96, 718, 780, 140, 30, {
        color: 'muted',
        lh: 1.45,
      });
      if (c.caption) button(c.caption, 96, 898, 480);
      if (id === 'section')
        title(
          c.number || '01',
          1440,
          455,
          270,
          220,
          160,
          { color: 'accentInk', align: 'center' },
          'number',
        );
    } else {
      if (c.label) mono('label', c.label, 96, 46, 1500);
      if (cover) pic(160, 154, 960, 540, c.image, { radius: 0 });
      tx('subtitle', c.subtitle, 1260, 190, 560, 260, 40, {
        align: 'right',
        weight: 300,
        ls: -0.035,
      });
      title(c.title, 80, cover ? 748 : 470, 1660, cover ? 226 : 420, 176, {
        weight: 300,
        lh: 0.98,
      });
      if (c.caption) button(c.caption, 1400, cover ? 540 : 916, 400);
      if (id === 'section')
        title(
          c.number || '01',
          96,
          190,
          600,
          260,
          220,
          { color: 'muted' },
          'number',
        );
    }
    return finish();
  }

  if (id === 'split' || id === 'image') {
    const image = id === 'image';
    if (k === 'dusk') {
      pic(96, 212, 960, 620);
      glass(1130, 250, 690, 630);
      if (c.label) mono('label', c.label, 1180, 300, 600);
      title(c.title, 1180, 380, 590, 260, 76);
      tx('body', c.body, 1180, 690, 590, 140, 28, { color: 'muted' });
    } else if (k === 'gilded') {
      if (c.label) mono('label', c.label, 96, 70, 1300);
      title(c.title, 96, 194, 710, 390, 112, { upper: true });
      pic(860, 224, 960, 600, c.image, { radius: 300 });
      tx('body', c.body, 96, 660, 640, 210, 30, { color: 'muted' });
      shape(780, 250, 18, 160, 'accent', { rot: 18 });
    } else if (k === 'toybox') {
      shape(900, 112, 1020, 850, 'c1');
      pic(960, 180, 860, 600, c.image, { radius: 0 });
      if (c.label) mono('label', c.label, 96, 160, 750, { color: 'c1' });
      title(c.title, 96, 254, 710, 420, 116, { upper: true });
      tx('body', c.body, 96, 740, 700, 200, 30);
    } else if (k === 'sketch') {
      pic(96, 210, 960, 620, c.image, { radius: 0, fit: 'contain' });
      rule(1120, 170, 680, 'accent');
      if (c.label) mono('label', c.label, 1150, 214, 650, { color: 'accent' });
      title(c.title, 1150, 310, 650, 340, 80, { upper: true });
      tx('body', c.body, 1150, 720, 650, 180, 30);
    } else if (k === 'vellum') {
      shape(120, 140, 940, 770, 'card', { stroke: 'ink', sw: 1 });
      pic(152, 172, 876, 640, c.image, { radius: 0 });
      mono('motif', 'PLATE 02 / STUDY', 160, 838, 800, { size: 18 });
      if (c.label) mono('label', c.label, 1160, 236, 650);
      title(c.title, 1160, 320, 640, 330, 104);
      tx('body', c.body, 1160, 720, 640, 200, 28, { color: 'muted' });
    } else {
      pic(96, 170, 960, 620, c.image, { radius: 0 });
      if (c.label) mono('label', c.label, 1180, 180, 620, { align: 'right' });
      tx('body', c.body, 1180, 280, 620, 340, 36, {
        align: 'right',
        weight: 300,
      });
      title(c.title, 96, 808, 1700, 120, 88);
    }
    if (c.caption) mono('caption', c.caption, 96, 940, 1700, { size: 18 });
    // An image's optional body is still recoverable as normal slide content.
    if (image)
      out
        .filter((e) => e.role === 'body' && !e.text)
        .forEach((e) => out.splice(out.indexOf(e), 1));
    return finish();
  }

  if (id === 'quote' || id === 'statement') {
    const quote = id === 'quote',
      text = quote ? c.quote : c.title;
    if (k === 'dusk') glass(140, 200, 1640, 650);
    if (k === 'gilded') shape(104, 240, 36, 420, 'accent', { rot: 14 });
    if (k === 'toybox') {
      shape(60, 140, 1800, 790, 'c1');
      shape(1630, 800, 100, 100, 'accent', { shape: 'ellipse' });
    }
    if (k === 'sketch') {
      measure(234);
      mono('motif', 'OBSERVATION / 01', 96, 166, 1500, { color: 'accent' });
    }
    if (k === 'vellum') {
      shape(40, 120, 1840, 840, 'c3');
      rays();
    }
    const x = k === 'gilded' ? 260 : k === 'dusk' ? 220 : 128;
    const w = k === 'vellum' ? 1250 : 1560;
    const col = k === 'vellum' ? '#fff3df' : k === 'toybox' ? '#13223d' : 'ink';
    if (!quote && c.label)
      mono('label', c.label, x, 260, w, {
        color:
          k === 'vellum' ? '#f2c9a7' : k === 'toybox' ? '#263852' : 'muted',
      });
    title(
      quote ? `“${String(text || '').replace(/^[“"]|[”"]$/g, '')}”` : text,
      x,
      350,
      w,
      360,
      k === 'blackout' ? 92 : k === 'gilded' || k === 'toybox' ? 114 : 100,
      {
        color: col,
        upper: k === 'gilded' || k === 'toybox',
        italic: k === 'vellum',
        align: k === 'blackout' ? 'right' : 'left',
      },
      quote ? 'quote' : 'title',
    );
    if (quote && c.by)
      mono('label', `— ${c.by}`, x, 780, w, {
        color:
          k === 'vellum' ? '#f2c9a7' : k === 'toybox' ? '#263852' : 'muted',
      });
    return finish();
  }

  if (id === 'cards' || id === 'metrics') {
    head();
    const metrics = id === 'metrics',
      items = (c.items || []).slice(0, 4),
      n = Math.max(1, items.length);
    const gap = k === 'blackout' ? 72 : 28,
      cw = (1728 - gap * (n - 1)) / n;
    if (!metrics && (k === 'dusk' || k === 'vellum')) {
      // Material schedules and editorial contents use rows, rather than
      // empty boxes awaiting decorative pictures.
      items.forEach((it, i) => {
        const y = 380 + i * 148;
        if (k === 'dusk') glass(96, y, 1728, 128);
        else rule(96, y + 128, 1728, 'ink');
        mono('index', String(i + 1).padStart(2, '0'), 132, y + 42, 100, {
          color: 'accent',
          size: 22,
        });
        title(it.title, 278, y + 30, 500, 82, 48, {}, 'heading');
        tx('body', it.text, 920, y + 32, 830, 80, 28, { color: 'muted' });
      });
      return finish();
    }
    items.forEach((it, i) => {
      const x = 96 + i * (cw + gap),
        y = k === 'toybox' ? 400 + (i % 2) * 45 : 410;
      let ink = 'ink',
        muted = 'muted';
      if (k === 'dusk') glass(x, y, cw, 490);
      if (k === 'gilded') {
        shape(
          x,
          y,
          cw,
          500,
          i === 0 ? 'ink' : 'card',
          { radius: 28, stroke: 'line', sw: 1 },
          'card',
        );
        if (!i) {
          ink = 'bg';
          muted = 'bg';
        }
      }
      if (k === 'toybox') {
        shape(x, y, cw, 490, ['c1', 'accent', 'c3', 'c2'][i], {}, 'card');
        ink = '#13223d';
        muted = '#263852';
      }
      if (k === 'sketch') {
        shape(x, y, cw, 490, 'card', {}, 'card');
        rule(x, y, cw, 'accent');
      }
      if (k === 'vellum')
        shape(x, y, cw, 490, 'card', { stroke: 'line', sw: 2 }, 'card');
      const plainBlackout = k === 'blackout' && !metrics && !it.image;
      if (k === 'blackout') rule(x, y + (plainBlackout ? 180 : 280), cw);
      const pad = k === 'blackout' ? 0 : 32;
      if (plainBlackout)
        title(
          String(i + 1).padStart(2, '0'),
          x,
          y + 14,
          cw,
          136,
          96,
          { color: 'muted' },
          'index',
        );
      else
        mono('index', String(i + 1).padStart(2, '0'), x + pad, y + 26, 100, {
          color: muted,
          size: 18,
        });
      if (metrics)
        title(
          it.value,
          x + pad,
          y + 90,
          cw - pad * 2,
          190,
          k === 'gilded' ? 158 : k === 'toybox' ? 144 : 126,
          { color: ink, ls: k === 'gilded' || k === 'toybox' ? 0 : -0.045 },
          'value',
        );
      else if (it.image)
        pic(
          x + pad,
          y + 86,
          cw - 2 * pad,
          160,
          it.image,
          { radius: Math.min(t.radius, 14) },
          'photo',
        );
      else if (k === 'toybox')
        shape(x + pad, y + 100, 100, 100, 'bg', {
          shape: ['ellipse', 'arch', 'triangle', 'half'][i],
          opacity: 0.8,
        });
      else if (k === 'sketch')
        shape(x + pad, y + 96, 80, 80, null, {
          shape: 'ellipse',
          stroke: 'accent',
          sw: 1,
        });
      const plainGilded = k === 'gilded' && !metrics && !it.image;
      if (plainGilded) icon('arrow-right-up', x + cw - 64, y + 28, 26, ink);
      tx(
        'heading',
        it.title,
        x + pad,
        y + (plainGilded ? 110 : plainBlackout ? 210 : 292),
        cw - 2 * pad,
        plainGilded ? 150 : plainBlackout ? 100 : 70,
        plainGilded
          ? 60
          : plainBlackout
            ? 60
            : k === 'gilded' || k === 'toybox'
              ? 44
              : 36,
        {
          font: 'display',
          color: ink,
          weight: t.title.weight,
          upper: k === 'gilded' || k === 'toybox',
        },
      );
      tx(
        'body',
        it.text,
        x + pad,
        y + (plainGilded ? 306 : plainBlackout ? 350 : 382),
        cw - 2 * pad,
        plainGilded ? 150 : 92,
        26,
        {
          color: muted,
          lh: 1.35,
        },
      );
    });
    return finish();
  }

  if (id === 'table' || id === 'chart') {
    head();
    const inset = k === 'dusk' || k === 'gilded' || k === 'vellum';
    if (inset)
      shape(
        72,
        365,
        1776,
        580,
        'card',
        { radius: t.radius, stroke: 'line', sw: 1 },
        'card',
      );
    if (k === 'sketch' || k === 'blackout')
      rule(96, 364, 1728, k === 'sketch' ? 'accent' : 'ink');
    if (k === 'toybox') shape(96, 362, 1728, 8, 'accent');
    const font = k === 'sketch' || k === 'blackout' ? 'mono' : 'text';
    if (id === 'table') {
      const cols = Math.min(8, Math.max(2, c.columns?.length || 3));
      const cells = [
        Array.from({ length: cols }, (_, j) => String(c.columns?.[j] || '')),
        ...(c.rows || [])
          .slice(0, 15)
          .map((r) =>
            Array.from({ length: cols }, (_, j) => String(r[j] ?? '')),
          ),
      ];
      add(
        el('table', 'table', 112, 404, 1696, Math.min(520, cells.length * 92), {
          cells,
          head: true,
          first: true,
          stripe: k === 'toybox',
          lines: 'line',
          ...(c.tableLook || {}),
          style: { font, size: cells.length > 8 ? 20 : 28 },
        }),
      );
    } else {
      const ch = c.chart || {};
      add(
        el('chart', 'chart', 128, 408, 1664, 520, {
          kind: ch.type ?? ch.kind,
          labels: ch.labels,
          series: ch.series,
          prefix: ch.prefix,
          suffix: ch.suffix,
          legend: ch.legend,
          values: ch.values,
          grid: ch.grid,
          style: { font, size: 26 },
        }),
      );
    }
    return finish();
  }
  // Remaining layouts retain the standard semantic roles, with each system's
  // furniture and type. Never return decorations alone for a shared layout.
  return null;
}

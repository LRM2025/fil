import {
  createElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon } from './ui.jsx';
import { linkFonts } from './fontLoader.js';
import {
  STEP_NAMES,
  TASTE_STEPS,
  artVars,
  draftWords,
  offersFor,
  optionOf,
  picksBefore,
  surprise,
  tasteIds,
} from './taste.js';
import { FRAME, NEUTRAL, tasteDoc } from './tasteDoc.js';
import './tastePicker.css';

/* Fil's taste picker: before a site's first run,
   one design decision at a time (type, colour, layout, motion), as a
   configurator: the choice in focus drawn big and live with the picks so
   far, the others as small visual swatches beside it (type as "Aa" in its
   face, a palette as its colours, a layout as its shape, motion moving). Sonnet
   drafts the site first (`draft`: server/tasteDraft.js, three parts as they
   come): the hero's words and what follows it, its own ranking of each step
   with a reason, palettes made for the brand and the hero's art, so every
   choice is the person's own site, not a template. Without the draft (it
   failed, or is late) the choices use the brief's words and Fil's ranking. Skip
   leaves a decision to the run; Surprise me picks the rest. Nothing is
   generated until Generate, which hands the picks to the node's run
   (WorkspaceCanvas). */

const NEXT = (s) => TASTE_STEPS[TASTE_STEPS.indexOf(s) + 1] || 'done';
// Which part of the draft a step waits for, and for how long at most.
const NEEDS = {
  type: 'words',
  colour: 'looks',
  layout: 'looks',
  motion: 'looks',
};
const WAIT_MS = { words: 9000, looks: 8000 };
// How often a motion choice plays again while it's shown.

/** A page drawn at the frame's size, scaled to its box. `replay` draws it
    again (its motion plays from the start). A new drawing loads under the
    one shown and takes its place once its fonts are in (the page says so,
    tasteDoc.js), so a choice never goes blank; the first fades in. */
let layerKey = 0;
const READY_MS = 2500;
function Frame({ html, title, replay = 0, bg }) {
  const box = useRef(null);
  const frames = useRef(new Map());
  const [w, setW] = useState(0);
  const [layers, setLayers] = useState([]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setW(el.clientWidth);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A new drawing on top of what's shown, which stays until it's ready.
  useEffect(() => {
    const k = ++layerKey;
    setLayers((ls) => [
      ...ls.filter((l) => l.ready).slice(-1),
      { k, html, ready: false },
    ]);
    const t = setTimeout(() => ready(k), READY_MS);
    return () => clearTimeout(t);
    // (A replay draws the same page again.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, replay]);
  // Ready, it fades in over the one shown, which goes once it's in.
  const ready = (k) => {
    setLayers((ls) =>
      ls.some((l) => l.k === k && !l.ready)
        ? ls.map((l) => (l.k === k ? { ...l, ready: true } : l))
        : ls,
    );
    setTimeout(
      () =>
        setLayers((ls) =>
          ls.some((l) => l.k === k) ? ls.filter((l) => l.k >= k) : ls,
        ),
      260,
    );
  };
  useEffect(() => {
    const said = (e) => {
      if (e.data !== 'taste-ready') return;
      for (const [k, f] of frames.current)
        if (f?.contentWindow === e.source) ready(k);
    };
    addEventListener('message', said);
    return () => removeEventListener('message', said);
  }, []);
  const s = w / FRAME.w;
  return (
    <div
      ref={box}
      className="tp-frame"
      style={bg ? { background: bg } : undefined}
    >
      {s > 0 &&
        layers.map((l) => (
          <iframe
            key={l.k}
            ref={(f) =>
              f ? frames.current.set(l.k, f) : frames.current.delete(l.k)
            }
            title={title}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            tabIndex={-1}
            srcDoc={l.html}
            className={l.ready ? 'on' : ''}
            style={{
              width: FRAME.w,
              height: FRAME.h,
              transform: `scale(${s})`,
            }}
          />
        ))}
    </div>
  );
}

/* ---------- the swatches ---------- */

/** A layout as its shape, in the site's colours: text as lines, pictures
    as blocks. [kind, x, y, w, h] on a 96 × 40 page, the swatch's own shape. */
const SHAPES = {
  split: [
    ['P', 55, 0, 41, 40],
    ['t', 7, 11, 36],
    ['t', 7, 16, 26],
    ['l', 7, 22, 30],
    ['b', 7, 27, 12, 3.5],
    ['r', 7, 33, 40],
  ],
  offset: [
    ['p', 7, 3, 33, 33],
    ['t', 49, 10, 40],
    ['t', 49, 15, 30],
    ['l', 49, 21, 34],
    ['b', 49, 25, 11, 3],
    ['r', 49, 31, 40],
    ['r', 49, 34.5, 40],
  ],
  centred: [
    ['t', 26, 5, 44],
    ['l', 31, 11, 34],
    ['b', 42, 15, 12, 3.5],
    ['p', 7, 23, 82, 14],
  ],
  masthead: [
    ['t', 7, 4, 82, 8],
    ['r', 7, 15, 82],
    ['l', 7, 19, 22],
    ['l', 7, 22.5, 18],
    ['b', 7, 27, 11, 3.5],
    ['p', 35, 19, 26, 17],
    ['l', 67, 19, 22],
    ['l', 67, 23.5, 22],
    ['l', 67, 28, 22],
  ],
  bento: [
    ['t', 7, 12, 24],
    ['l', 7, 18, 20],
    ['b', 7, 23, 11, 3.5],
    ['p', 38, 4, 16, 32],
    ['c', 57, 4, 15, 15],
    ['a', 75, 4, 15, 15],
    ['c', 57, 21, 15, 15],
    ['p', 75, 21, 15, 15],
  ],
  'full-bleed': [
    ['f', 0, 0, 96, 40],
    ['T', 7, 24, 42],
    ['T', 7, 29.5, 28],
    ['L', 7, 34, 20],
  ],
  index: [
    ['t', 7, 5, 40],
    ['l', 58, 7, 30],
    ['r', 7, 14, 82],
    ['l', 7, 18, 60],
    ['r', 7, 22, 82],
    ['l', 7, 26, 50],
    ['r', 7, 30, 82],
    ['l', 7, 34, 66],
  ],
  poster: [
    ['t', 7, 5, 82, 11],
    ['t', 7, 18, 56, 11],
    ['r', 7, 33, 82],
    ['b', 72, 34.5, 17, 3.5],
  ],
};
/** The drafted art (an SVG, its colours var(--art-*)) as a viewBox and its
    insides, its ids made `prefix`'s own (one swatch's gradients aren't
    another's), on its own background. */
function artParts(art, prefix) {
  const m =
    art && /^<svg[^>]*\sviewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>\s*$/.exec(art);
  if (!m) return null;
  const inner = m[2]
    .replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`);
  return {
    viewBox: m[1],
    prefix,
    inner:
      '<rect x="-9999" y="-9999" width="99999" height="99999" fill="var(--art-bg)"/>' +
      inner,
  };
}
/** The hero in small, as the page draws it: the headline in the type
    picked, the button, the drafted art in its pictures, in layout `layout`
    and palette `c` (else the site's so far, from the picker), moving as
    motion `motion` does: from a still pose that shows its kind, playing
    while it's pointed at, selected or on Ready (tastePicker.css). */
function MiniHero({
  layout = 'split',
  c = null,
  type = null,
  headline: line = '',
  brand = '',
  art = null,
  photo = null,
  motion = null,
}) {
  // (A long headline would be cut off this small: the brand's name instead.)
  const headline = line.length > 34 && brand ? brand : line;
  const dark = c ? luma(c.bg) < 0.35 : false;
  // A palette's swatch gives its picture's place to its colours: the
  // accent as a field with "Aa" on it in the colour on the accent, the
  // text and quieter text beside it (the photograph is the big page's).
  const pic = (k = 0, pos = 'xMidYMid') =>
    c ? (
      <span key={'p' + k} className="mh-pic mh-pal">
        <i>Aa</i>
        <i />
        <i />
      </span>
    ) : (
      <span
        key={'p' + k}
        className={'mh-pic g' + k + (photo?.pending ? ' is-wait' : '')}
      >
        {photo?.pending ? null : photo ? (
          <img src={photo.url} alt="" draggable="false" />
        ) : (
          art && (
            <svg
              viewBox={art.viewBox}
              preserveAspectRatio={`${pos} slice`}
              dangerouslySetInnerHTML={{
                __html: k
                  ? art.inner.replaceAll(art.prefix, `${art.prefix}${k}-`)
                  : art.inner,
              }}
            />
          )
        )}
      </span>
    );
  let n = 0;
  const head = (
    <b className="mh-h">
      {motion === 'words'
        ? String(headline)
            .split(/\s+/)
            .filter(Boolean)
            .map((w) => (
              <span key={n} className="mh-w" style={{ '--k': n++ }}>
                {w}{' '}
              </span>
            ))
        : headline}
    </b>
  );
  const btn = <i className="mh-btn" />;
  const lines = (k) =>
    Array.from({ length: k }, (_, j) => <i key={j} className="mh-line" />);
  // (Its parts as children, not a list.)
  const tx = (...kids) =>
    createElement('span', { key: 't', className: 'mh-tx' }, ...kids);
  const body = {
    offset: [
      pic(0),
      tx(
        head,
        btn,
        <span key="r" className="mh-rows">
          {lines(2)}
        </span>,
      ),
    ],
    centred: [
      tx(head, btn),
      <span key="r" className="mh-row">
        {pic(0)}
      </span>,
    ],
    'full-bleed': [
      pic(0),
      <span key="s" className="mh-shade" />,
      tx(head, btn),
    ],
    masthead: [
      tx(head),
      <span key="c" className="mh-cols">
        <span className="mh-rows">
          {lines(2)}
          {btn}
        </span>
        {pic(0)}
        <span className="mh-rows">{lines(3)}</span>
      </span>,
    ],
    bento: [
      tx(head, btn),
      <span key="g" className="mh-grid">
        {pic(0)}
        <i className="mh-card" />
        <i className="mh-card on" />
        <i className="mh-card" />
      </span>,
    ],
    index: [
      tx(head),
      <span key="r" className="mh-rows">
        {lines(4)}
      </span>,
    ],
    poster: [
      tx(head),
      <span key="f" className="mh-foot">
        <i className="mh-rule" />
        {btn}
      </span>,
    ],
  }[layout] || [
    tx(
      head,
      btn,
      <span key="r" className="mh-rows">
        {lines(1)}
      </span>,
    ),
    // (Split's picture with the accent's field under it, as its page.)
    c ? (
      pic(0)
    ) : (
      <span key="s" className="mh-side">
        {pic(0)}
        <i className="mh-aside" />
      </span>
    ),
  ];
  return (
    <span
      className={
        'tp-mh L-' +
        layout +
        (motion ? ' mo is-' + motion : '') +
        (c ? ' is-pal' : '') +
        (dark ? ' is-dark' : '')
      }
      style={{
        ...(c ? swatchColours(c) : {}),
        fontFamily: type ? `'${type.head}', serif` : undefined,
        fontWeight: type?.weight,
        letterSpacing: type?.track,
        textTransform: type?.upper ? 'uppercase' : undefined,
      }}
      aria-hidden="true"
    >
      {body}
      {motion && motion !== 'still' && (
        <span className="mh-glyph" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
    </span>
  );
}
/** A colour's lightness, 0 to 1. */
const luma = (hex) => {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(String(hex).slice(i, i + 2), 16) / 255,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** A picked layout, tiny and in outline, for the step bar. */
function MiniLayout({ id }) {
  return (
    <svg
      className="tp-mini-lay"
      viewBox="0 0 96 40"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <rect x="1.5" y="1.5" width="93" height="37" rx="5" className="m-frame" />
      {(SHAPES[id] || SHAPES.split)
        .filter(([k]) => 'pPftT'.includes(k))
        .map(([k, x, y, w, h], i) => (
          <rect
            key={i}
            x={x}
            y={y}
            width={w}
            height={'pPf'.includes(k) ? h : 6}
            rx="2"
            className={'pPf'.includes(k) ? 'm-pic' : 'm-ink'}
          />
        ))}
    </svg>
  );
}
/** The size a brand's name is set at in a type swatch, by its length. */
const nameSize = (n) => (n <= 9 ? 30 : n <= 14 ? 25 : n <= 20 ? 20 : 17);
/** A choice as its swatch: type as the brand's name in its face, a
    palette as a small page in its colours, a layout as its shape and
    motion moving, all in the site's colours so far. */
function Swatch({
  step,
  o,
  brand = 'Aa',
  line = '',
  para = '',
  note = [],
  layout,
  art: drawn = null,
  photo = null,
  type = null,
}) {
  // (A prefix no drawing's own text has.)
  const prefix = 'tpart' + useId().replace(/[^\w-]/g, '') + '_';
  const art = useMemo(() => artParts(drawn, prefix), [drawn, prefix]);
  if (step === 'type')
    return (
      <span className="tp-sw-type">
        <b
          style={{
            fontFamily: `'${o.head}', serif`,
            fontWeight: o.weight,
            letterSpacing: o.track,
            textTransform: o.upper ? 'uppercase' : 'none',
            fontSize:
              nameSize(brand.length) *
              (o.head === 'Anton' ? 1.12 : o.head === 'Unbounded' ? 0.8 : 1),
          }}
        >
          {brand}
        </b>
        {/* (The pairing: a line of the site's own words in the body face.) */}
        {para && (
          <small
            className="tp-sw-body"
            style={{ fontFamily: `'${o.body}', sans-serif` }}
          >
            {para}
          </small>
        )}
        <span
          className="tp-sw-ctas"
          style={{ fontFamily: `'${o.body}', sans-serif` }}
        >
          <i style={{ borderRadius: o.radius >= 999 ? 999 : o.radius }}>
            {note[0]}
          </i>
        </span>
      </span>
    );
  if (step === 'colour')
    return <MiniHero c={o.colours} type={type} headline={line} brand={brand} />;
  if (step === 'layout')
    return (
      <MiniHero
        layout={o.id}
        type={type}
        headline={line}
        brand={brand}
        art={art}
        photo={photo}
      />
    );
  return (
    <MiniHero
      layout={layout || 'split'}
      type={type}
      headline={line}
      brand={brand}
      art={art}
      photo={photo}
      motion={o.id}
    />
  );
}
/** The site's colours so far, for the swatches. */
const swatchColours = (pal) =>
  pal
    ? {
        '--sw-bg': pal.bg,
        '--sw-surface': pal.surface,
        '--sw-ink': pal.text,
        '--sw-muted': pal.muted,
        '--sw-acc': pal.accent,
        '--sw-border': pal.border,
        '--sw-on': pal.onAccent,
        ...artVars(pal),
      }
    : {};

const STEP_ICON = {
  colour: 'palette',
  layout: 'panel-l',
  motion: 'play-o',
  done: 'check',
};
/** A pick, tiny, in the step it was made at. */
function Mini({ step, o }) {
  if (step === 'type')
    return (
      <span
        className="tp-mini-type"
        style={{ fontFamily: `'${o.head}', serif` }}
      >
        Aa
      </span>
    );
  if (step === 'colour')
    return (
      <span
        className="tp-mini-pal"
        style={{
          background: `linear-gradient(135deg, ${o.colours.bg} 50%, ${o.colours.accent} 50%)`,
        }}
      />
    );
  if (step === 'layout') return <MiniLayout id={o.id} />;
  return <Icon name="play-o" className="i tp-mini-mo" />;
}

/** While the draft is written: the page in outline on neutral paper in
    a neutral face, the brand's name on it, shimmering (nothing guessed
    that the draft then swaps); the picker's waiting cards wear the same. */
const PAPER = {
  bg: NEUTRAL.bg,
  text: NEUTRAL.text,
  accent: '#d6d2ca',
  border: NEUTRAL.border,
  side: '#efede8',
};
const PLAIN_FACE = {
  fontFamily: "'Geist', sans-serif",
  fontWeight: 560,
  letterSpacing: '-0.04em',
};
function Drafting({ brand }) {
  useEffect(() => {
    linkFonts(['Geist']);
  }, []);
  return (
    <div
      className="tp-drafting"
      aria-busy="true"
      style={{
        background: PAPER.bg,
        color: PAPER.text,
        '--d-acc': PAPER.accent,
        '--d-line': PAPER.border,
        '--d-side': PAPER.side,
      }}
    >
      <span className="tp-d-col" aria-hidden="true">
        <span className="tp-d-nav">
          <b style={PLAIN_FACE}>{brand}</b>
          <i />
          <i />
          <i />
        </span>
        <span className="tp-d-hero">
          <span
            className="tp-try"
            style={{ ...PLAIN_FACE, fontSize: nameSize(brand.length) * 2.6 }}
          >
            {brand}
          </span>
          <span className="tp-d-sub">
            <i />
            <i />
          </span>
          <i className="tp-d-btn" />
        </span>
        <span className="tp-d-rows">
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="tp-d-side" aria-hidden="true">
        <i className="tp-d-aside" />
      </span>
    </div>
  );
}

export default function TastePicker({
  prompt,
  name,
  price = '',
  initial = null,
  draft: drafting = null,
  onDone,
  onClose,
}) {
  // The draft's parts as they come: { words, looks, art } and which failed.
  const [draft, setDraft] = useState({ failed: {} });
  useEffect(() => {
    if (!drafting) return;
    let on = true;
    for (const part of ['words', 'looks', 'art', 'picture'].filter(
      (p) => p in drafting,
    ))
      Promise.resolve(drafting[part])
        .then(
          (v) =>
            on &&
            setDraft((d) => ({
              ...d,
              [part]: v || null,
              failed: v ? d.failed : { ...d.failed, [part]: true },
            })),
        )
        .catch(
          () =>
            on &&
            setDraft((d) => ({ ...d, failed: { ...d.failed, [part]: true } })),
        );
    return () => {
      on = false;
    };
  }, [drafting]);
  const plan = useMemo(
    () =>
      draft.words || draft.looks
        ? {
            lean: [],
            type: [],
            palettes: [],
            layouts: [],
            motions: [],
            ...(draft.words || {}),
            ...(draft.looks || {}),
          }
        : null,
    [draft.words, draft.looks],
  );
  const [edits, setEdits] = useState(null);
  // A photograph not drawn in 45 s gives way to the drawn art.
  const [lateMade, setLateMade] = useState(false);
  useEffect(() => {
    if (!drafting || !('picture' in drafting)) return;
    const t = setTimeout(() => setLateMade(true), 45000);
    return () => clearTimeout(t);
  }, [drafting]);
  const words = useMemo(() => {
    const w = draftWords(prompt, draft.words);
    const own =
      name && !/^(code|website|site|page|untitled)\b/i.test(name) ? name : null;
    return {
      ...w,
      brand: w.brand || own || 'Your site',
      ...(edits || {}),
      art: draft.art?.art || null,
      // The hero's photograph, once it's drawn (shown in place of the art);
      // a placeholder while it is, the art if it fails or takes too long.
      picture: draft.picture?.picture?.url
        ? draft.picture.picture
        : drafting &&
            'picture' in drafting &&
            !draft.failed.picture &&
            !lateMade
          ? { pending: true }
          : null,
      palette: draft.looks?.palettes?.[0]?.colours || null,
    };
  }, [
    prompt,
    name,
    draft.words,
    draft.art,
    draft.looks,
    draft.picture,
    draft.failed.picture,
    drafting,
    lateMade,
    edits,
  ]);
  const [picks, setPicks] = useState(() => ({ ...(initial || {}) }));
  const [step, setStep] = useState(() =>
    initial && Object.keys(initial).some((k) => k !== 'words')
      ? 'done'
      : 'type',
  );
  const [page, setPage] = useState(0);
  const [tick, setTick] = useState(0);
  const [editing, setEditing] = useState(false);
  // The choice drawn big: clicked or pointed at.
  const [focus, setFocus] = useState(null);
  const [hover, setHover] = useState(null);
  // How long a step has waited for its part of the draft.
  const [waited, setWaited] = useState({});
  const need = NEEDS[step];
  const ready =
    step === 'done' ||
    !drafting ||
    !!draft[need] ||
    !!draft.failed[need] ||
    !!waited[need];
  useEffect(() => {
    if (ready || !need) return;
    const t = setTimeout(
      () => setWaited((w) => ({ ...w, [need]: true })),
      WAIT_MS[need],
    );
    return () => clearTimeout(t);
  }, [ready, need]);
  // A step's choices stay as they were first shown (the draft coming in
  // later doesn't reorder them under the pointer), until the picks before
  // it change or Show others asks for more.
  const shown = useRef(new Map());
  const offers = useMemo(() => {
    if (step === 'done' || !ready) return null;
    const key = `${step}|${page}|${JSON.stringify(picksBefore(picks, step))}`;
    if (!shown.current.has(key))
      shown.current.set(
        key,
        offersFor(step, picks, prompt, { page, draft: plan }),
      );
    const o = shown.current.get(key);
    // (Each with its newest reason, once the draft has one.)
    const all = plan
      ? offersFor(step, picks, prompt, { draft: plan, page: 0, count: 99 }).list
      : [];
    return {
      ...o,
      list: o.list.map((x) => ({
        ...x,
        why: x.why || all.find((y) => y.id === x.id)?.why,
      })),
    };
  }, [step, page, picks, prompt, plan, ready]);
  // Type swatches are set in their own faces.
  useEffect(() => {
    if (step === 'type' && offers)
      linkFonts(offers.list.flatMap((o) => [o.head, o.body]));
  }, [step, offers]);
  // The choice selected (clicked, or picked before, else the first): what
  // Next takes. The one pointed at is shown big without being selected.
  const selected =
    offers?.list.find((o) => o.id === focus) ||
    offers?.list.find((o) => o.id === picks[step]) ||
    offers?.list[0] ||
    null;
  const focused = offers?.list.find((o) => o.id === hover) || selected;
  const seen = useRef(new Set());
  useEffect(() => {
    if (focused) seen.current.add(focused.id);
  }, [focused]);
  const go = (s) => {
    setStep(s);
    setPage(0);
    setFocus(null);
    setHover(null);
    seen.current = new Set();
  };
  const choose = (o) => {
    if (!o || !offers) return;
    setPicks((p) => ({ ...p, [step]: o.id }));
    go(NEXT(step));
  };
  const skip = () => {
    setPicks(({ [step]: _, ...rest }) => rest);
    go(NEXT(step));
  };
  const surpriseMe = () => {
    const p = { ...picks };
    for (const s of TASTE_STEPS.slice(TASTE_STEPS.indexOf(step)))
      if (s === step || !p[s]) p[s] = surprise(s, p, prompt, Math.random, plan);
    setPicks(p);
    go('done');
  };
  const more = () => {
    setPage((n) => n + 1);
    setFocus(null);
    setHover(null);
  };
  // What the node keeps: the picks (a drafted palette as its colours) and
  // the hero's words when they were drafted or written here.
  const kept = () =>
    tasteIds(
      {
        ...picks,
        ...(draft.words || edits
          ? {
              words: {
                headline: words.headline,
                ...(words.paragraph ? { subhead: words.paragraph } : {}),
              },
            }
          : {}),
        ...(words.picture?.id ? { picture: words.picture.id } : {}),
      },
      plan,
    ) || {};
  const done = () => onDone(kept());
  const close = onClose;
  // Its keys first: Escape closes, the arrows move between choices, Enter
  // takes the one in focus (or generates from Ready), 1 to 4 take one. A
  // click selects a choice (the stage shows it), Next takes it, and a
  // double-click does both.
  const keys = useRef(null);
  keys.current = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      return editing ? setEditing(false) : close();
    }
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')
    )
      return;
    if (offers && /^[1-9]$/.test(e.key) && offers.list[+e.key - 1]) {
      e.preventDefault();
      choose(offers.list[+e.key - 1]);
    } else if (offers && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
      e.preventDefault();
      const at = offers.list.indexOf(selected);
      const by = /Up|Left/.test(e.key) ? -1 : 1;
      setHover(null);
      setFocus(
        offers.list[(at + by + offers.list.length) % offers.list.length].id,
      );
    } else if (
      e.key === 'Enter' &&
      (e.target?.tagName !== 'BUTTON' || e.target.classList.contains('tp-opt'))
    ) {
      e.preventDefault();
      if (step === 'done') done();
      else if (selected) choose(selected);
    }
  };
  const box = useRef(null);
  useEffect(() => {
    const k = (e) => keys.current(e);
    window.addEventListener('keydown', k, true);
    const prev = document.activeElement;
    box.current?.focus();
    return () => {
      window.removeEventListener('keydown', k, true);
      prev?.focus?.();
    };
  }, []);
  // Motion plays once as a choice comes into focus (and on Play).
  useEffect(() => {
    if (step === 'motion') setTick((n) => n + 1);
  }, [step, focused?.id]);
  // The rail matches the page's height and top (the page fits the stage at
  // 16:10).
  const stage = useRef(null);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => {
      const h = Math.round(Math.min(el.clientHeight, el.clientWidth / 1.6));
      box.current?.style.setProperty('--frame-h', `${h}px`);
      box.current?.style.setProperty('--frame-w', `${Math.round(h * 1.6)}px`);
      box.current?.style.setProperty(
        '--frame-top',
        `${Math.round((el.clientHeight - h) / 2)}px`,
      );
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const resolved = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(picks).map(([k, v]) => [k, optionOf(k, v, plan) || v]),
      ),
    [picks, plan],
  );
  // (Motion's swatches are set in the type picked.)
  const head = resolved.type?.head;
  useEffect(() => {
    if (head) linkFonts([head]);
  }, [head]);
  const bgOf = (p) =>
    optionOf('colour', p.colour, plan)?.colours.bg ||
    (!p.colour && words.palette?.bg) ||
    undefined;
  const brand = words.brand === 'Your site' ? 'your site' : words.brand;
  const note2 = [words.cta, words.cta2].filter(Boolean);
  const status = !drafting
    ? null
    : draft.words
      ? 'drafted'
      : draft.failed.words || waited.words
        ? null
        : 'drafting';
  // What's being made, said on the preview: the words, the palettes, then
  // the photograph (while the type and colour pages show its stand-in).
  const note = !ready
    ? step === 'type'
      ? 'Writing the words…'
      : 'Mixing palettes…'
    : words.picture?.pending && (step === 'type' || step === 'colour')
      ? 'Making the photo…'
      : null;
  return (
    <div
      className="scrim on tp-scrim"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        ref={box}
        className="tp"
        role="dialog"
        aria-modal="true"
        aria-label={`Pick the look for ${brand}`}
        tabIndex={-1}
        style={swatchColours(
          optionOf('colour', picks.colour, plan)?.colours ||
            words.palette ||
            NEUTRAL,
        )}
      >
        <header className="tp-top">
          <span
            className={'tp-who' + (status ? ' is-' + status : '')}
            title={status === 'drafted' ? 'Drafted from your brief' : undefined}
          >
            <span className="tp-spark" aria-hidden="true">
              <Icon name="sparkle" />
            </span>
            {words.brand}
          </span>
          <nav className="tp-steps" aria-label="Decisions">
            {[...TASTE_STEPS, 'done'].map((s) => {
              const o = s !== 'done' && picks[s] && optionOf(s, picks[s], plan);
              return (
                <button
                  key={s}
                  type="button"
                  className={
                    'tp-step' + (step === s ? ' on' : '') + (o ? ' has' : '')
                  }
                  aria-current={step === s ? 'step' : undefined}
                  disabled={!ready && step !== s}
                  onClick={() => go(s)}
                >
                  <span className="tp-mini" aria-hidden="true">
                    {o ? (
                      <Mini step={s} o={o} />
                    ) : s === 'type' ? (
                      <span className="tp-mini-type">Aa</span>
                    ) : (
                      <Icon name={STEP_ICON[s]} className="i tp-step-i" />
                    )}
                  </span>
                  {s === 'done' ? 'Ready' : STEP_NAMES[s]}
                </button>
              );
            })}
          </nav>
          <span className="tp-top-acts">
            <button
              type="button"
              className={'icon-btn' + (editing ? ' on' : '')}
              aria-label="Words"
              data-tip="Words"
              aria-expanded={editing}
              disabled={!ready}
              onClick={() => setEditing((v) => !v)}
            >
              <Icon name="pencil" />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close"
              data-tip="Close"
              onClick={close}
            >
              <Icon name="x" />
            </button>
          </span>
          {editing && (
            <div className="tp-words" role="group" aria-label="Words">
              <input
                className="input"
                aria-label="Headline"
                value={words.headline}
                maxLength={80}
                onChange={(e) =>
                  setEdits((w) => ({ ...w, headline: e.target.value }))
                }
              />
              <input
                className="input"
                aria-label="Paragraph"
                value={words.paragraph}
                maxLength={200}
                onChange={(e) =>
                  setEdits((w) => ({ ...w, paragraph: e.target.value }))
                }
              />
            </div>
          )}
        </header>
        <div className="tp-body">
          <section ref={stage} className="tp-stage" aria-live="polite">
            {step === 'done' ? (
              <div className="tp-layer on">
                <Frame
                  html={tasteDoc(words, resolved, 'done')}
                  title="Your picks together"
                  replay={tick}
                  bg={bgOf(picks)}
                />
              </div>
            ) : !offers ? (
              <Drafting brand={words.brand} />
            ) : (
              offers.list.map((o) => (
                <div
                  key={step + o.id}
                  className={'tp-layer' + (o === focused ? ' on' : '')}
                  aria-hidden={o !== focused}
                >
                  <Frame
                    html={tasteDoc(words, resolved, step, o)}
                    title={o.name}
                    replay={step === 'motion' && o === focused ? tick : 0}
                    bg={bgOf({ ...picks, [step]: o.id })}
                  />
                </div>
              ))
            )}
            {note && (
              <p key={note} className="tp-wait">
                <span className="tp-spark" aria-hidden="true">
                  <Icon name="sparkle" />
                </span>
                <span className="tp-wait-t">
                  {note}
                  <span className="tp-bar" aria-hidden="true" />
                </span>
              </p>
            )}
          </section>
          <aside
            className="tp-rail"
            aria-label={step === 'done' ? 'Your picks' : STEP_NAMES[step]}
          >
            {step === 'done'
              ? TASTE_STEPS.map((s) => {
                  const o = picks[s] && optionOf(s, picks[s], plan);
                  return (
                    <button
                      key={s}
                      type="button"
                      className="tp-opt is-pick"
                      aria-label={`${STEP_NAMES[s]}: ${o ? o.name : 'Fil decides'}`}
                      onClick={() => go(s)}
                    >
                      <span className="tp-sw">
                        {o ? (
                          <Swatch
                            step={s}
                            o={o}
                            brand={words.brand}
                            line={words.headline}
                            para={words.paragraph}
                            note={note2}
                            layout={picks.layout}
                            art={words.art}
                            photo={words.picture}
                            type={resolved.type}
                          />
                        ) : (
                          <Icon name="sparkle" className="i tp-sw-none" />
                        )}
                        <Icon name="pencil" className="i tp-sw-edit" />
                      </span>
                      <span className="tp-opt-n">
                        <small>{STEP_NAMES[s]}</small>
                        {o ? o.name : 'Fil decides'}
                      </span>
                    </button>
                  );
                }).concat(
                  <span
                    key="room"
                    className="tp-more is-skel"
                    aria-hidden="true"
                  />,
                )
              : offers
                ? offers.list.map((o) => (
                    <button
                      key={step + o.id}
                      type="button"
                      className={
                        'tp-opt' +
                        (o === selected ? ' sel' : '') +
                        (o === focused ? ' on' : '')
                      }
                      aria-pressed={o === selected}
                      onPointerEnter={() => setHover(o.id)}
                      onPointerLeave={() =>
                        setHover((h) => (h === o.id ? null : h))
                      }
                      onFocus={() => setFocus(o.id)}
                      onClick={() => {
                        setFocus(o.id);
                        setHover(null);
                      }}
                      onDoubleClick={() => choose(o)}
                    >
                      <span className="tp-sw">
                        <Swatch
                          step={step}
                          o={o}
                          brand={words.brand}
                          line={words.headline}
                          para={words.paragraph}
                          note={note2}
                          layout={picks.layout}
                          art={words.art}
                          photo={words.picture}
                          type={resolved.type}
                        />
                      </span>
                      {o === selected && (
                        <span className="tp-check" aria-hidden="true">
                          <Icon name="check" />
                        </span>
                      )}
                      <span className="tp-opt-n">{o.name}</span>
                    </button>
                  ))
                : [0, 1, 2, 3, 'more'].map((i) =>
                    i === 'more' ? (
                      <span
                        key={i}
                        className="tp-more is-skel"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        key={i}
                        className="tp-opt is-skel"
                        style={{ '--sk-bg': PAPER.bg, '--sk-ink': PAPER.text }}
                      >
                        <span className="tp-sw">
                          {step === 'type' && (
                            <span className="tp-sk-type">
                              <b style={PLAIN_FACE}>{words.brand}</b>
                              <i />
                            </span>
                          )}
                        </span>
                        <span className="tp-opt-n" />
                      </span>
                    ),
                  )}
            {offers?.sets > 1 && (
              <button type="button" className="tp-more" onClick={more}>
                <Icon name="plus" />
                More
              </button>
            )}
          </aside>
        </div>
        <footer className="tp-foot">
          {step === 'done' ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => go('motion')}
              >
                <Icon name="arrow-l" />
                Back
              </button>
              <span className="tp-sp" />
              {price && <span className="tp-cost">{price}</span>}
              <button type="button" className="btn btn-primary" onClick={done}>
                <Icon name="wand" />
                Generate
              </button>
            </>
          ) : (
            <>
              {step !== TASTE_STEPS[0] && (
                <button
                  type="button"
                  className="btn tp-back"
                  onClick={() => go(TASTE_STEPS[TASTE_STEPS.indexOf(step) - 1])}
                >
                  <Icon name="arrow-l" />
                  Back
                </button>
              )}
              {ready ? (
                <button type="button" className="btn tp-skip" onClick={skip}>
                  Skip step
                </button>
              ) : (
                <button type="button" className="btn tp-skip" onClick={close}>
                  Cancel
                </button>
              )}
              <span className="tp-sp" />
              {step === 'motion' && offers && focused?.id !== 'still' && (
                <button
                  type="button"
                  className="btn tp-play"
                  onClick={() => setTick((n) => n + 1)}
                >
                  <Icon name="play" />
                  Play
                </button>
              )}
              {ready && (
                <>
                  <button type="button" className="btn" onClick={surpriseMe}>
                    <Icon name="sparkle" />
                    Surprise me
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!selected}
                    onClick={() => choose(selected)}
                  >
                    Next
                    <Icon name="arrow-r" />
                  </button>
                </>
              )}
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

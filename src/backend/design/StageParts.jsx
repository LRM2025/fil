import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Icon } from '../ui.jsx';
import { pageText } from '../media.jsx';
import { SystemCard } from '../siteParts.jsx';
import { DataPreview } from '../dataView.jsx';
import { dataSummary } from '../siteData.js';
import { systemLook, tokensToCss } from '../designSystem.js';
import { Section, Field, Seg, Check } from './designFields.jsx';
import { BREAKPOINTS } from './cssValues.js';
import {
  DATA_W,
  PART_GAP,
  PART_SCALE,
  FRAME_MIN,
  FRAME_MAX,
} from './stageLayout.js';

/* A site page's connected parts on the Design tab's stage, outside its
   frame as Figma shows frames beside one another: its design system as
   the canvas node's card, its data as a table (a cell typed into on a
   double-click), and each main component in a frame of its own. They pan
   and zoom with the page. A click selects one, a double-click opens it.
   Also the inspector for one of them, and for the frame itself. */

/** How a card reads its file: as the editor has it already (a version
    just saved, whose link the canvas hasn't signed yet), else fetched. */
const reader = (p) => (a) =>
  p.text != null && a.id === p.file.id ? Promise.resolve(p.text) : pageText(a);

const escAttr = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');

/** A main component as a page of its own: the system's tokens, fonts and
    its CSS, on the page's background. `fit`: as wide as it is, else as wide
    as its frame (an instance's width on the page). No scripts run in it. */
export function componentDoc(m, tokens, fonts = [], fit = false) {
  const role = systemLook(tokens).role;
  const v = (n, fallback) => (n ? `var(${n}, ${fallback})` : fallback);
  return `<!doctype html><html><head><meta charset="utf-8">${fonts.map((f) => `<link rel="stylesheet" href="${escAttr(f)}">`).join('')}
<style>${tokensToCss(tokens, { comments: false })}</style>
<style>${m.css}</style>
<style>html,body{margin:0}body{background:${v(role.bg, '#ffffff')};color:${v(role.text, '#16171a')};font-family:var(--font-body,system-ui,sans-serif)}[data-fil-box]{display:flow-root;${fit ? 'width:fit-content;' : ''}max-width:100%}</style>
</head><body><div data-fil-box>${m.markup}</div></body></html>`;
}

/** The parts (placed by stageLayout.js layoutParts) over the stage, with
    their labels and the one selected or hovered outlined. `pan()` says a
    press is the stage's (space, the hand, the middle button). */
export default function StageParts({
  v,
  parts,
  tokens,
  fonts,
  sel,
  hover,
  onHover,
  onSelect,
  onOpen,
  onMenu,
  onSize,
  dataEdit,
  pan,
}) {
  const sizeRef = useRef(onSize);
  sizeRef.current = onSize;
  const report = (key, size) => sizeRef.current(key, size);
  const press = (p) => (e) => {
    if (e.button === 1 || pan()) return;
    e.stopPropagation();
    if (e.button === 0) onSelect(p.key);
  };
  const events = (p) => ({
    onPointerDown: press(p),
    onDoubleClick: (e) => {
      e.stopPropagation();
      onOpen(p);
    },
    onContextMenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      onSelect(p.key);
      onMenu(p, { x: e.clientX, y: e.clientY });
    },
    onPointerEnter: () => onHover(p.key),
    onPointerLeave: () => onHover(null),
  });
  const S = (p) => ({
    left: v.x + p.x * v.z,
    top: v.y + p.y * v.z,
    width: p.w * v.z,
    height: p.h * v.z,
  });
  // Names only while there's room for them between the parts.
  const named = PART_GAP * v.z >= 30;
  const lit = parts.find((p) => p.key === sel) || null;
  const hot =
    hover && hover !== sel ? parts.find((p) => p.key === hover) : null;
  return (
    <>
      <div
        className="dz-parts"
        style={{ left: v.x, top: v.y, transform: `scale(${v.z})`, '--z': v.z }}
      >
        {parts.map((p) => (
          <div
            key={p.key}
            className={'dz-part is-' + p.kind}
            style={{ left: p.x, top: p.y, width: p.w, height: p.h }}
            {...events(p)}
          >
            {p.kind === 'system' && (
              <div
                className="dz-part-card"
                style={{
                  width: p.w / PART_SCALE,
                  height: p.h / PART_SCALE,
                  transform: `scale(${PART_SCALE})`,
                }}
              >
                <SystemCard asset={p.file} pageText={reader(p)} />
              </div>
            )}
            {p.kind === 'data' && (
              <DataPart p={p} edit={dataEdit(p.src)} report={report} />
            )}
            {p.kind === 'comp' && (
              <CompPart p={p} tokens={tokens} fonts={fonts} report={report} />
            )}
          </div>
        ))}
      </div>
      {named &&
        parts.map((p) => (
          <div
            key={p.key}
            className={
              'dz-frame-label dz-part-label is-' +
              p.kind +
              (p.key === sel ? ' on' : '')
            }
            // (As wide as the part and the gap after it, so a narrow one's
            // name still reads.)
            style={{
              left: v.x + p.x * v.z,
              top: v.y + p.y * v.z - 22,
              maxWidth: Math.max(24, (p.w + PART_GAP) * v.z - 12),
            }}
            {...events(p)}
          >
            <Icon
              name={
                p.kind === 'system'
                  ? 'component'
                  : p.kind === 'data'
                    ? 'database'
                    : 'diamond'
              }
            />
            <span>{p.name}</span>
          </div>
        ))}
      {hot && (
        <span
          className={'dz-part-sel is-hover is-' + hot.kind}
          style={S(hot)}
        />
      )}
      {lit && <span className={'dz-part-sel is-' + lit.kind} style={S(lit)} />}
    </>
  );
}

/** The data as the canvas node shows it, as tall as its table. */
function DataPart({ p, edit, report }) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      // (Its height before it's scaled; nothing while it loads.)
      const h = el.offsetHeight;
      if (h > 40)
        report(p.key, [DATA_W * PART_SCALE, Math.ceil(h) * PART_SCALE]);
    });
    ro.observe(el);
    return () => ro.disconnect();
    // One observer per part.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.key]);
  return (
    <div
      ref={box}
      className="dz-part-card is-data"
      style={{ width: DATA_W, transform: `scale(${PART_SCALE})` }}
    >
      <DataPreview
        asset={p.file}
        pageText={reader(p)}
        edit={edit}
        prefer={p.prefer}
      />
    </div>
  );
}

/** A main component in its own frame, at its size on the page (its
    instance's width, when the page has one), measured once it's drawn. */
function CompPart({ p, tokens, fonts, report }) {
  const html = useMemo(
    () => componentDoc(p.main, tokens, fonts, p.fit),
    [p.main, tokens, fonts, p.fit],
  );
  const frame = useRef(null);
  const measure = () => {
    const box = frame.current?.contentDocument?.querySelector('[data-fil-box]');
    const r = box?.getBoundingClientRect();
    if (r?.width && r.height)
      report(p.key, [Math.ceil(r.width), Math.ceil(r.height)]);
  };
  // Laid out at another width: measured again.
  useEffect(() => {
    const t = setTimeout(measure, 60);
    return () => clearTimeout(t);
    // (measure reads the frame.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.layoutW]);
  return (
    <iframe
      ref={frame}
      className="dz-part-frame"
      title={p.name}
      srcDoc={html}
      // Drawn, never run: no scripts, so the studio can measure it.
      sandbox="allow-same-origin"
      loading="lazy"
      tabIndex={-1}
      aria-hidden="true"
      style={{ width: p.layoutW, height: Math.max(p.h, 1) }}
      onLoad={() => {
        measure();
        frame.current?.contentDocument?.fonts?.ready.then(measure);
        // Pictures that load late.
        setTimeout(measure, 800);
      }}
    />
  );
}

/* ---------- the inspector ---------- */

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** A part selected on the stage: what it is, and what to do with it. */
export function PartInspector({
  part,
  tokens = [],
  mains = [],
  uses = 0,
  onOpen,
  onInsert,
}) {
  const head = (icon, title, sub, tone) => (
    <header className="fz-head">
      <span className={'fz-kind' + (tone ? ' ' + tone : '')}>
        <Icon name={icon} />
      </span>
      <div className="fz-who">
        <b>{title}</b>
        <small>{sub}</small>
      </div>
    </header>
  );
  if (part.kind === 'system') {
    const look = systemLook(tokens);
    const facts = [
      look.colours.length && plural(look.colours.length, 'colour'),
      look.fonts.length && plural(look.fonts.length, 'font'),
      mains.length && plural(mains.length, 'component'),
    ].filter(Boolean);
    return (
      <>
        {head('component', part.name, 'Design system')}
        <Section title="Design system">
          <p className="fz-varnote">
            {facts.length ? facts.join(' · ') + '. ' : ''}This page’s colours,
            type and components come from it: change them there and every page
            of the site follows.
          </p>
          <button
            type="button"
            className="btn btn-sm fz-comp-wide"
            onClick={onOpen}
          >
            Open {part.name}
            <Icon name="arrow-r" />
          </button>
        </Section>
        <p className="fz-pagehint">Double-click it on the stage to open it.</p>
      </>
    );
  }
  if (part.kind === 'data') {
    return (
      <>
        {head('database', part.name, 'Data · ' + dataSummary(part.src.data))}
        <Section title="Data">
          <p className="fz-varnote">
            What this page shows comes from it. Double-click a cell on the stage
            to change it: the page shows it at once, and the site’s other pages
            follow.
          </p>
          <button
            type="button"
            className="btn btn-sm fz-comp-wide"
            onClick={onOpen}
          >
            Open {part.name}
            <Icon name="arrow-r" />
          </button>
        </Section>
      </>
    );
  }
  return (
    <>
      {head(
        'diamond',
        part.name,
        uses
          ? `Main component · ${plural(uses, 'instance')} on this page`
          : 'Main component · not on this page yet',
        'is-comp',
      )}
      <Section title="Main component">
        <p className="fz-varnote">
          It lives in the design system. Edit it there and every instance of it
          follows.
        </p>
        <div className="fz-comp-acts is-two">
          <button type="button" className="btn btn-sm" onClick={onOpen}>
            <Icon name="pencil" />
            Edit
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onInsert}
            data-tip="An instance of it, after the layer selected last"
          >
            <Icon name="plus" />
            Insert
          </button>
        </div>
      </Section>
    </>
  );
}

/** The frame selected: its size (W and H), and the breakpoint it shows.
    On a site's stage its height is the page's (`fit`, Fit content) until
    it's set by hand; `onFit(on)` switches. */
export function FrameInspector({
  w,
  h,
  bp,
  custom,
  onSize,
  onPreset,
  fit,
  onFit,
}) {
  const b = BREAKPOINTS.find((x) => x.id === bp);
  const site = fit !== undefined;
  return (
    <>
      <header className="fz-head">
        <span className="fz-kind">
          <Icon name="frame" />
        </span>
        <div className="fz-who">
          <b>{b?.label || 'Frame'}</b>
          <small>Frame · the page at {w} px wide</small>
        </div>
      </header>
      <Section title="Frame">
        <Seg
          col="all"
          label="Breakpoint"
          value={custom ? null : bp}
          ph={bp}
          options={BREAKPOINTS.map((x) => ({
            v: x.id,
            icon: x.icon,
            tip: `${x.label} · ${x.w} × ${x.h}`,
          }))}
          onChange={(id) => id && onPreset(id)}
        />
        <Field
          prefix="W"
          tip="Width"
          col="a"
          value={`${w}px`}
          min={FRAME_MIN[0]}
          max={FRAME_MAX[0]}
          onChange={(v) => v !== '' && onSize({ w: parseFloat(v) })}
        />
        <Field
          prefix="H"
          tip={fit ? 'Height · fits the page (type one to set it)' : 'Height'}
          col="b"
          value={`${h}px`}
          min={FRAME_MIN[1]}
          max={FRAME_MAX[1]}
          onChange={(v) => v !== '' && onSize({ h: parseFloat(v) })}
        />
        {site && (
          <Check
            on={fit}
            label="Fit content"
            tip="As tall as the page is at this width"
            onChange={onFit}
          />
        )}
        <p className="fz-varnote">
          {bp === 'base'
            ? 'At this width you edit the page itself (Desktop).'
            : `At this width your changes apply up to ${b.max} px wide (${b.label}).`}
          {site &&
            (fit
              ? ' Its height follows the page; 100vh is its viewport’s height, ' +
                (b?.h || 900) +
                ' px.'
              : ' Its height is set: the page scrolls inside it.')}
        </p>
      </Section>
      <p className="fz-pagehint">
        {site
          ? 'Drag its right or bottom edge to resize it · ⇧ keeps its shape'
          : 'Drag its edges or corners to resize it · ⇧ keeps its shape · ⌥ from the centre'}
      </p>
    </>
  );
}

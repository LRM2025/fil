import { Icon } from '../ui.jsx';
import * as D from '../decks.js';
import { BarFrame } from '../design/BarFrame.jsx';
import { Field, Section, Seg, Select } from '../design/designFields.jsx';
import { FontPopover } from '../design/FontPicker.jsx';
import { fontStack, sceneFont } from '../../data/sceneFonts.js';
import {
  Swatches,
  TEXT_SW,
  FILL_SW,
  LINE_SW,
  ROLE_NAME,
  weights,
  same,
  n,
  TextFormat,
  ShapeFormat,
  TableFormat,
  ChartFormat,
  LinkFormat,
  Arrange,
  BrowserFormat,
  FRAME_MENU,
  withFrame,
} from './Inspector.jsx';

/* What's picked on a slide, its options by it on the stage: Design's
   floating bar (design/BarFrame.jsx) with the slides inspector's fields
   used most (a text's font, weight, size, colour and alignment; a
   shape's fill and corners; a picture's Replace, fit and corners; a
   browser's frame) and the inspector's sections whole in popovers from it
   (Text, Shape, Table, Chart, Browser, Link, Arrange). Each change is the
   inspector's: one undo step. `openLink` opens Link (⌘K), then `onOpened`. */

// Sizes offered by the size field's menu, for 1920 × 1080 slides.
const SIZES = [16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 96, 120, 144, 180, 240];
const LABELS = {
  text: 'Text',
  color: 'Text colour',
  fill: 'Fill',
  shape: 'Shape',
  table: 'Table',
  chart: 'Chart',
  browser: 'Browser',
  link: 'Link',
  arrange: 'Arrange',
};

export default function DeckFloatBar({
  deck,
  els,
  patch,
  choosePicture,
  generate,
  order,
  align,
  remove,
  duplicate,
  cell,
  editCell,
  retake,
  openLink = false,
  onOpened,
  ...frame
}) {
  const p = D.paletteOf(deck);
  const kind = same(els, (e) => e.type);
  const one = els.length === 1 ? els[0] : null;
  const fam = (f) => (D.FONT_ROLES.includes(f) ? deck.fonts[f] : f);
  const st = (f) => same(els, (e) => D.textStyle(e.style)[f]);
  const setStyle = (o, note, group) =>
    patch((e) => ({ ...e, style: { ...e.style, ...o } }), note, group);
  // A swatch in the bar, the colour as the slide shows it, opening `k`.
  const swatch = (k, value, tip, { pop, toggle }) => (
    <button
      type="button"
      className={'dz-fb-swatch' + (pop?.k === k ? ' on' : '')}
      aria-label={tip}
      data-tip={tip}
      onClick={toggle(k)}
    >
      <span
        className="fz-swatch"
        style={{
          '--p':
            value === undefined
              ? 'var(--surface-3)'
              : value
                ? D.colorOf(value, p) || value
                : 'transparent',
        }}
      />
    </button>
  );
  const corners = (
    <span className="dz-fb-num">
      <Field
        icon="corner"
        tip="Corner radius"
        unit=""
        numeric
        min={0}
        max={1000}
        value={String(same(els, (e) => e.radius || 0) ?? '')}
        mixed={same(els, (e) => e.radius || 0) === undefined}
        onChange={(v, o) =>
          patch(
            { radius: Math.max(0, n(v)) || undefined },
            'Rounded the corners',
            o?.merge && 'radius',
          )
        }
      />
    </span>
  );

  const tools = (bar) => {
    const { pop, toggle, close, btn, sep } = bar;
    const roomy = frame.stage[0] >= 640;
    let own = null;
    if (kind === 'text') {
      const font = st('font');
      const size = st('size');
      const shown =
        font === undefined
          ? 'Mixed'
          : D.FONT_ROLES.includes(font)
            ? `${ROLE_NAME[font]} · ${fam(font)}`
            : font;
      const face = font ? sceneFont(fam(font)) : null;
      const theirs = new Set(Object.values(deck.fonts));
      own = (
        <>
          {roomy && (
            <span className="dz-fb-font">
              <button
                type="button"
                className="fz-field fz-select fz-font set"
                aria-label="Font"
                data-tip="Font"
                onClick={toggle('font')}
              >
                <span
                  className="fz-sel"
                  style={{
                    fontFamily: face
                      ? fontStack(face)
                      : font
                        ? fam(font)
                        : undefined,
                  }}
                >
                  {shown}
                </span>
                <Icon name="chev-d" className="i fz-sel-i" />
              </button>
            </span>
          )}
          {roomy && (
            <span className="dz-fb-weight">
              <Select
                tip="Weight"
                value={st('weight')}
                options={weights(st('weight'))}
                display={st('weight') === undefined ? 'Mixed' : undefined}
                onChange={(v) => setStyle({ weight: v }, 'Changed the weight')}
              />
            </span>
          )}
          <span className="dz-fb-num dz-fb-size">
            <Field
              icon="type"
              tip="Font size"
              unit=""
              numeric
              min={6}
              max={600}
              value={size === undefined ? '' : String(size)}
              mixed={size === undefined}
              onChange={(v, o) =>
                setStyle(
                  { size: Math.max(6, Math.min(600, Math.round(n(v, 40)))) },
                  'Changed the size',
                  o?.merge && 'size',
                )
              }
              menu={SIZES.map((s) => ({
                label: String(s),
                v: s,
                on: size === s,
              }))}
              onMenu={(v) => setStyle({ size: v }, 'Changed the size')}
            />
          </span>
          {swatch('color', st('color'), 'Text colour', bar)}
          {roomy && (
            <span className="dz-fb-align">
              <Seg
                label="Text align"
                value={st('align')}
                options={[
                  { v: 'left', icon: 'txt-l', tip: 'Align left' },
                  { v: 'center', icon: 'txt-c', tip: 'Align centre' },
                  { v: 'right', icon: 'txt-r', tip: 'Align right' },
                ]}
                onChange={(v) => setStyle({ align: v }, 'Aligned text')}
              />
            </span>
          )}
          {sep}
          {btn('text', 'sliders', 'Text: styles, spacing, lists and emphasis')}
          {pop?.k === 'font' && (
            <FontPopover
              anchor={pop.at}
              current={font}
              roles={D.FONT_ROLES.map((r) => ({
                v: r,
                label: `${ROLE_NAME[r]} · ${deck.fonts[r]}`,
                font: deck.fonts[r],
              }))}
              fonts={D.fontsOf(deck)
                .map((f) => f.name)
                .filter((x) => !theirs.has(x))}
              ownTitle="In this deck"
              onClose={close}
              onPick={(v) => setStyle({ font: v }, 'Changed the font')}
            />
          )}
        </>
      );
    } else if (kind === 'image') {
      own = (
        <>
          {one && (
            <button
              type="button"
              className="btn btn-sm btn-plain dz-fb-btn"
              data-tip="Another picture, from your library or computer"
              onClick={(e) => choosePicture(e.currentTarget, one.id)}
            >
              <Icon name="image" />
              {one.src ? 'Replace' : 'Choose'}
            </button>
          )}
          {one && generate && (
            <button
              type="button"
              className="btn btn-sm btn-plain dz-fb-btn"
              onClick={(e) => generate(e.currentTarget, one.id)}
            >
              <Icon name="wand" />
              Generate
            </button>
          )}
          {one && sep}
          <span className="dz-fb-fit">
            <Seg
              label="Fit"
              value={same(els, (e) => e.fit || 'cover')}
              options={[
                { v: 'cover', label: 'Fill', tip: 'Fill: crop to cover' },
                { v: 'contain', label: 'Fit', tip: 'Fit: show it whole' },
              ]}
              onChange={(v) => patch({ fit: v }, 'Changed the fit')}
            />
          </span>
          {corners}
        </>
      );
    } else if (kind === 'shape') {
      const shape = same(els, (e) => e.shape);
      const lineish = ['line', 'arrow', 'rules', 'ticks'].includes(shape);
      own = (
        <>
          {lineish
            ? swatch(
                'fill',
                same(els, (e) => e.stroke),
                'Colour',
                bar,
              )
            : swatch('fill', same(els, (e) => e.fill) ?? null, 'Fill', bar)}
          {shape === 'rect' && corners}
          {sep}
          {btn('shape', 'palette', 'Shape: kind, fill, border and width')}
        </>
      );
    } else if (kind === 'video' || kind === 'page' || kind === 'model') {
      own = (
        <>
          {one && generate && (
            <button
              type="button"
              className="btn btn-sm btn-plain dz-fb-btn"
              onClick={(e) => generate(e.currentTarget, one.id)}
            >
              <Icon name="wand" />
              Generate
            </button>
          )}
          {one && generate && sep}
          {kind === 'video' && (
            <span className="dz-fb-fit">
              <Seg
                label="Fit"
                value={same(els, (e) => e.fit || 'cover')}
                options={[
                  { v: 'cover', label: 'Fill', tip: 'Fill: crop to cover' },
                  { v: 'contain', label: 'Fit', tip: 'Fit: show it whole' },
                ]}
                onChange={(v) => patch({ fit: v }, 'Changed the fit')}
              />
            </span>
          )}
          {corners}
        </>
      );
    } else if (kind === 'browser') {
      const fr = same(els, (e) => e.frame);
      own = (
        <>
          {roomy && (
            <span className="dz-fb-weight">
              <Select
                tip="Frame"
                value={fr}
                options={FRAME_MENU}
                display={fr === undefined ? 'Mixed' : undefined}
                onChange={(v) =>
                  patch((e) => withFrame(e, v), 'Changed the frame')
                }
              />
            </span>
          )}
          {sep}
          {btn(
            'browser',
            'globe',
            'Browser: address, frame, colour, zoom and shadow',
          )}
        </>
      );
    } else if (kind === 'table')
      own = btn('table', 'table', 'Table: rows, columns, header and lines');
    else if (kind === 'chart')
      own = btn('chart', 'chart', 'Chart: kind, numbers and legend');
    return (
      <>
        {own}
        {own && sep}
        {kind !== 'browser' && btn('link', 'link', 'Link')}
        {btn(
          'arrange',
          'stack-v',
          'Arrange: align, place, size, turn, opacity and order',
        )}
      </>
    );
  };
  const sections = (k) => {
    if (k === 'text') return <TextFormat deck={deck} els={els} patch={patch} />;
    if (k === 'color')
      return (
        <Section title="Text colour">
          <Swatches
            deck={deck}
            list={TEXT_SW}
            value={st('color')}
            label="Colour"
            onChange={(c) => setStyle({ color: c || 'ink' }, 'Coloured text')}
          />
        </Section>
      );
    if (k === 'fill') {
      const lineish = ['line', 'arrow', 'rules', 'ticks'].includes(
        same(els, (e) => e.shape),
      );
      return lineish ? (
        <Section title="Colour">
          <Swatches
            deck={deck}
            list={LINE_SW}
            value={same(els, (e) => e.stroke) ?? null}
            label="Colour"
            onChange={(c) =>
              patch(
                (e) => ({ ...e, stroke: c, sw: c ? e.sw || 3 : undefined }),
                'Coloured the line',
              )
            }
          />
        </Section>
      ) : (
        <Section title="Fill">
          <Swatches
            deck={deck}
            none
            list={FILL_SW}
            value={same(els, (e) => e.fill) ?? null}
            label="Fill"
            onChange={(c) => patch({ fill: c }, 'Filled a shape')}
          />
        </Section>
      );
    }
    if (k === 'shape')
      return <ShapeFormat deck={deck} els={els} patch={patch} />;
    if (k === 'table')
      return (
        <TableFormat
          deck={deck}
          els={els}
          patch={patch}
          cell={cell}
          editCell={editCell}
        />
      );
    if (k === 'chart') return <ChartFormat els={els} patch={patch} />;
    if (k === 'link') return <LinkFormat els={els} patch={patch} focus />;
    if (k === 'browser')
      return (
        <BrowserFormat deck={deck} els={els} patch={patch} retake={retake} />
      );
    return (
      <Arrange
        els={els}
        patch={patch}
        order={order}
        align={align}
        remove={remove}
        duplicate={duplicate}
      />
    );
  };
  return (
    <BarFrame
      {...frame}
      tools={tools}
      sections={sections}
      labels={LABELS}
      open={openLink ? (kind === 'browser' ? 'browser' : 'link') : null}
      onOpened={onOpened}
    />
  );
}

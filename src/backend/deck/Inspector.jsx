import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import * as D from '../decks.js';
import {
  Section,
  Label,
  Field,
  Seg,
  Select,
  Check,
  IconBtn,
  TextField,
} from '../design/designFields.jsx';
import { FontField } from '../design/FontPicker.jsx';
import { SlideView } from './SlideView.jsx';
import { fontStack, sceneFont } from '../../data/sceneFonts.js';

/* The slides editor's inspector (DeckEditor.jsx), on the Design tab's
   fields: Format (what's picked on the slide: text, shapes, pictures,
   tables, charts, their link and where they stand; with nothing picked, the slide and
   the deck: its layout and background, then the theme, its colours and
   its fonts) and Animate (how the slide arrives, how each thing builds
   in, and their order). The Agent tab is DeckAgent.jsx. */

export const n = (v, d = 0) => {
  const x = parseFloat(v);
  return Number.isFinite(x) ? x : d;
};
export const same = (list, f) => {
  const vals = list.map(f);
  return vals.every((v) => v === vals[0]) ? vals[0] : undefined;
};
const TOKEN_NAMES = {
  ink: 'Ink',
  muted: 'Muted',
  accent: 'Accent',
  accentInk: 'On accent',
  bg: 'Background',
  card: 'Card',
  line: 'Line',
  c1: 'Mark 1',
  c2: 'Mark 2',
  c3: 'Mark 3',
};
// The theme's colours each kind of thing is offered, eight at most.
export const TEXT_SW = [
  'ink',
  'muted',
  'accent',
  'c1',
  'c2',
  'c3',
  'bg',
  'accentInk',
];
export const LINE_SW = ['line', 'ink', 'muted', 'accent', 'c1', 'c2', 'c3'];
export const FILL_SW = ['accent', 'ink', 'card', 'bg', 'c1', 'c2', 'c3'];
const PLATE_SW = ['accent', 'ink', 'card', 'bg', 'c1', 'c2', 'c3'];
const WEIGHT_NAMES = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
};
/** The weights to pick from, with the one set when it's in between. */
export const weights = (cur) => {
  const list = Object.entries(WEIGHT_NAMES).map(([w, label]) => ({
    v: +w,
    label,
  }));
  if (cur != null && !WEIGHT_NAMES[cur]) {
    const near = Object.keys(WEIGHT_NAMES).reduce((a, b) =>
      Math.abs(b - cur) < Math.abs(a - cur) ? b : a,
    );
    list.push({ v: cur, label: `${WEIGHT_NAMES[near]} · ${cur}` });
    list.sort((a, b) => a.v - b.v);
  }
  return list;
};

/** The theme's colours, a custom one, and none when `none`. */
export function Swatches({
  value,
  onChange,
  deck,
  none = false,
  label,
  list = FILL_SW,
}) {
  const p = D.paletteOf(deck);
  const custom = value && !D.TOKENS.includes(value);
  const hex =
    custom && /^#[0-9a-f]{6}$/i.test(value)
      ? value
      : D.colorOf(value || 'accent', p) || '#888888';
  return (
    <div
      className="dk-sw"
      role="group"
      aria-label={label}
      style={{ gridColumn: '1 / -1' }}
    >
      {none && (
        <button
          type="button"
          className={'dk-swb none' + (!value ? ' on' : '')}
          aria-label="None"
          data-tip="None"
          onClick={() => onChange(null)}
        >
          <Icon name="slash" />
        </button>
      )}
      {list.map((t) => (
        <button
          key={t}
          type="button"
          className={'dk-swb' + (value === t ? ' on' : '')}
          aria-label={TOKEN_NAMES[t]}
          data-tip={TOKEN_NAMES[t]}
          style={{ '--c': p[t] }}
          onClick={() => onChange(t)}
        />
      ))}
      <label
        className={'dk-swb pick' + (custom ? ' on' : '')}
        data-tip="Another colour"
        style={{
          '--c': custom
            ? value
            : 'conic-gradient(#f55,#fd5,#5f8,#5cf,#a6f,#f55)',
        }}
      >
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#888888'}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Another colour"
        />
      </label>
    </div>
  );
}

/* ---------- Format ---------- */

function SlideFormat({ deck, slide, set, choosePicture, editable, children }) {
  const sid = slide.id;
  const edit = (fn, note, group) =>
    set((d) => D.editSlide(d, sid, fn), note, group);
  const bg = slide.bg || null;
  const mode = bg?.image ? 'picture' : bg?.color ? 'color' : 'theme';
  return (
    <>
      <Section title="Layout">
        <Select
          col="all"
          value={slide.layout}
          options={D.LAYOUTS.map((l) => ({
            v: l.id,
            label: l.name,
            sub: l.about,
          }))}
          onChange={(v) =>
            edit(() => D.relaySlide(deck, slide, v), 'Changed the layout')
          }
          tip="Layout"
          icon="frame"
        />
        <button
          type="button"
          className="dk-btn"
          style={{ gridColumn: '1 / -1' }}
          disabled={!editable || slide.layout === 'blank'}
          onClick={() =>
            edit(
              () => D.relaySlide(deck, slide, slide.layout),
              'Reset the layout',
            )
          }
        >
          <Icon name="undo" />
          Reset to the layout
        </button>
      </Section>
      <Section title="Background">
        <Seg
          col="all"
          value={mode}
          label="Background"
          options={[
            { v: 'theme', label: 'Theme' },
            { v: 'color', label: 'Colour' },
            { v: 'picture', label: 'Picture' },
          ]}
          onChange={(v) => {
            if (v === 'theme')
              edit(
                (s) => ({ ...s, bg: undefined }),
                'Background from the theme',
              );
            else if (v === 'color')
              edit(
                (s) => ({ ...s, bg: { color: s.bg?.color || 'card' } }),
                'Coloured the background',
              );
            else choosePicture(document.activeElement, 'bg');
          }}
        />
        {mode === 'color' && (
          <Swatches
            deck={deck}
            value={bg.color}
            label="Background colour"
            onChange={(c) =>
              edit(
                (s) => ({ ...s, bg: { ...s.bg, color: c || 'bg' } }),
                'Coloured the background',
              )
            }
          />
        )}
        {mode === 'picture' && (
          <>
            <button
              type="button"
              className="dk-btn"
              style={{ gridColumn: '1 / -1' }}
              onClick={(e) => choosePicture(e.currentTarget, 'bg')}
            >
              <Icon name="image" />
              Replace picture…
            </button>
            <Field
              col="ab"
              icon="sun-moon"
              tip="Darken the picture"
              unit="%"
              value={String(Math.round((bg.dim || 0) * 100))}
              min={0}
              max={90}
              numeric
              suffix="%"
              onChange={(v, o) =>
                edit(
                  (s) => ({
                    ...s,
                    bg: {
                      ...s.bg,
                      dim: Math.min(0.9, Math.max(0, n(v) / 100)) || undefined,
                    },
                  }),
                  'Darkened the background',
                  o?.merge && 'dim',
                )
              }
            />
          </>
        )}
        <Check
          col="all"
          on={slide.deco !== false}
          label={`The theme’s ${{ dots: 'dot grid', grid: 'grid', rules: 'ruled lines', horizon: 'horizon', spot: 'spotlight', shapes: 'shapes', mesh: 'soft light', frame: 'rules', blocks: 'blocks of colour', glow: 'glow' }[D.themeOf(deck).deco] || 'decoration'}`}
          onChange={(on) =>
            edit(
              (s) => ({ ...s, deco: on ? undefined : false }),
              on ? 'Showed the decoration' : 'Hid the decoration',
            )
          }
        />
      </Section>
      {children}
      <Section title="Presenting">
        <Check
          col="all"
          on={!!slide.skip}
          label="Skip this slide"
          onChange={(on) =>
            edit(
              (s) => ({ ...s, skip: on || undefined }),
              on ? 'Skipped a slide' : 'Showed a slide',
            )
          }
        />
      </Section>
      <Section title="Deck">
        <TextField
          col="all"
          icon="slides"
          tip="Name"
          value={deck.title}
          onChange={(v) =>
            v.trim() &&
            set(
              (d) => ({ ...d, title: v.trim().slice(0, 120) }),
              'Renamed the deck',
            )
          }
        />
        <Check
          col="all"
          on={!!deck.numbers}
          label="Slide numbers"
          onChange={(on) =>
            set(
              (d) => ({ ...d, numbers: on || undefined }),
              on ? 'Numbered the slides' : 'Took away slide numbers',
            )
          }
        />
        <Label tone="soft">
          Numbers show in the corner of every slide but the title and cover, and
          skip the slides skipped.
        </Label>
      </Section>
    </>
  );
}

// What the theme's font roles are called.
export const ROLE_NAME = { display: 'Headlines', text: 'Text', mono: 'Labels' };

export function TextFormat({ deck, els, patch, editing, textCmd }) {
  const t = D.themeOf(deck);
  const st = (f) => same(els, (e) => D.textStyle(e.style)[f]);
  const setStyle = (o, note = 'Styled text', group) =>
    patch((e) => ({ ...e, style: { ...e.style, ...o } }), note, group);
  const font = st('font');
  const fam = (f) => (D.FONT_ROLES.includes(f) ? deck.fonts[f] : f);
  const roles = D.FONT_ROLES.map((r) => ({
    v: r,
    label: `${ROLE_NAME[r]} · ${deck.fonts[r]}`,
    font: deck.fonts[r],
  }));
  const theirs = new Set(Object.values(deck.fonts));
  const size = st('size');
  return (
    <>
      <Section title="Text">
        <Select
          col="all"
          value={null}
          display="Apply a text style…"
          dim
          icon="type"
          tip="Text style"
          options={D.TEXT_STYLES.map((x) => ({
            v: x.id,
            label: x.name,
            sub: x.about,
          }))}
          onChange={(v) =>
            setStyle(D.textStyleFor(t, v), 'Applied a text style')
          }
        />
        <FontField
          value={font}
          display={
            font === undefined
              ? 'Mixed'
              : D.FONT_ROLES.includes(font)
                ? `${ROLE_NAME[font]} · ${fam(font)}`
                : font
          }
          font={font ? fam(font) : undefined}
          roles={roles}
          fonts={D.fontsOf(deck)
            .map((f) => f.name)
            .filter((n) => !theirs.has(n))}
          ownTitle="In this deck"
          onChange={(v) => setStyle({ font: v }, 'Changed the font')}
        />
        <Select
          col="a"
          value={st('weight')}
          options={weights(st('weight'))}
          display={st('weight') === undefined ? 'Mixed' : undefined}
          onChange={(v) => setStyle({ weight: v }, 'Changed the weight')}
          tip="Weight"
        />
        <Field
          col="b"
          icon="type"
          tip="Size"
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
        />
        <Swatches
          deck={deck}
          list={TEXT_SW}
          value={st('color')}
          label="Colour"
          onChange={(c) => setStyle({ color: c || 'ink' }, 'Coloured text')}
        />
        <Seg
          col="ab"
          label="Alignment"
          value={st('align')}
          options={[
            { v: 'left', icon: 'txt-l', tip: 'Left' },
            { v: 'center', icon: 'txt-c', tip: 'Centre' },
            { v: 'right', icon: 'txt-r', tip: 'Right' },
            { v: 'justify', icon: 'txt-j', tip: 'Justify' },
          ]}
          onChange={(v) => setStyle({ align: v }, 'Aligned text')}
        />
        <IconBtn
          col="c"
          icon="italic"
          tip="Italic"
          on={!!st('italic')}
          onClick={() =>
            setStyle({ italic: !st('italic') }, 'Changed the style')
          }
        />
        <Seg
          col="a"
          label="Vertical"
          value={st('valign')}
          options={[
            { v: 'top', icon: 'al-t', tip: 'Top' },
            { v: 'middle', icon: 'al-m', tip: 'Middle' },
            { v: 'bottom', icon: 'al-b', tip: 'Bottom' },
          ]}
          onChange={(v) => setStyle({ valign: v }, 'Aligned text')}
        />
        <Seg
          col="b"
          label="List"
          value={st('list') || 'none'}
          options={[
            { v: 'none', icon: 'pilcrow', tip: 'No list' },
            { v: 'bullet', icon: 'list', tip: 'Bullets' },
            { v: 'number', icon: 'list-ol', tip: 'Numbers' },
          ]}
          onChange={(v) =>
            setStyle({ list: v === 'none' ? null : v }, 'Changed the list')
          }
        />
        <IconBtn
          col="c"
          icon="heading"
          tip="Capitals"
          on={!!st('upper')}
          onClick={() => setStyle({ upper: !st('upper') }, 'Changed the case')}
        />
        <Field
          col="a"
          icon="line-height"
          tip="Line height"
          unit=""
          step={0.05}
          numeric
          min={0.6}
          max={3}
          value={st('lh') === undefined ? '' : String(st('lh'))}
          mixed={st('lh') === undefined}
          onChange={(v, o) =>
            setStyle(
              { lh: Math.round(n(v, 1.25) * 100) / 100 },
              'Changed line height',
              o?.merge && 'lh',
            )
          }
        />
        <Field
          col="b"
          icon="letter-sp"
          tip="Letter spacing (%)"
          unit=""
          numeric
          min={-20}
          max={100}
          value={
            st('ls') === undefined
              ? ''
              : String(Math.round(st('ls') * 1000) / 10)
          }
          suffix="%"
          mixed={st('ls') === undefined}
          onChange={(v, o) =>
            setStyle(
              { ls: Math.round(n(v) * 10) / 1000 },
              'Changed letter spacing',
              o?.merge && 'ls',
            )
          }
        />
        {editing && textCmd.current && (
          <>
            <Label>Selected words</Label>
            <div className="dk-row3" style={{ gridColumn: '1 / -1' }}>
              <button
                type="button"
                className="dk-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => textCmd.current?.bold()}
              >
                <Icon name="bold" />
                Bold
              </button>
              <button
                type="button"
                className="dk-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => textCmd.current?.italic()}
              >
                <Icon name="italic" />
                Italic
              </button>
              <button
                type="button"
                className="dk-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => textCmd.current?.accent()}
              >
                <Icon name="highlighter" />
                Accent
              </button>
            </div>
          </>
        )}
      </Section>
      <Section title="Emphasis">
        <Label>Plate behind the words</Label>
        <Swatches
          deck={deck}
          none
          list={PLATE_SW}
          value={st('plate') ?? null}
          label="Plate"
          onChange={(c) =>
            setStyle(
              { plate: c },
              c ? 'Set the words on a plate' : 'Took away the plate',
            )
          }
        />
        <Label>Dot before the first line</Label>
        <Swatches
          deck={deck}
          none
          list={PLATE_SW}
          value={st('dot') ?? null}
          label="Dot"
          onChange={(c) =>
            setStyle({ dot: c }, c ? 'Added a dot' : 'Took away the dot')
          }
        />
      </Section>
    </>
  );
}

const SHAPE_NAMES = {
  rect: 'Rectangle',
  ellipse: 'Circle',
  triangle: 'Triangle',
  half: 'Half circle',
  line: 'Line',
  arrow: 'Arrow',
  dots: 'Dots',
  rules: 'Ruled lines',
  ticks: 'Ruler',
};
export function ShapeFormat({ deck, els, patch }) {
  const kind = same(els, (e) => e.shape);
  const lineish = ['line', 'arrow', 'rules', 'ticks'].includes(kind);
  return (
    <Section title="Shape">
      <Select
        col="all"
        value={kind}
        options={D.SHAPES.map((s) => ({ v: s, label: SHAPE_NAMES[s] }))}
        display={kind === undefined ? 'Mixed' : undefined}
        onChange={(v) =>
          patch(
            (e) => ({
              ...e,
              shape: v,
              ...(v === 'dots' && !e.cols ? { rows: 1, cols: 16 } : {}),
              ...(v === 'rules' && !e.rows ? { rows: 4 } : {}),
              ...(v === 'ticks' && !e.cols ? { cols: 80 } : {}),
            }),
            'Changed the shape',
          )
        }
        tip="Shape"
        icon="shapes"
      />
      {!lineish && (
        <>
          <Label>Fill</Label>
          <Swatches
            deck={deck}
            none
            value={same(els, (e) => e.fill) ?? null}
            label="Fill"
            onChange={(c) => patch({ fill: c }, 'Filled a shape')}
          />
        </>
      )}
      <Label>{lineish ? 'Colour' : 'Border'}</Label>
      <Swatches
        deck={deck}
        none={!lineish}
        value={same(els, (e) => e.stroke) ?? null}
        label="Border"
        onChange={(c) =>
          patch(
            (e) => ({ ...e, stroke: c, sw: c ? e.sw || 3 : undefined }),
            'Coloured the border',
          )
        }
      />
      {(lineish || same(els, (e) => e.stroke)) && (
        <Field
          col="ab"
          icon="stroke-w"
          tip="Width"
          unit=""
          numeric
          min={0.5}
          max={80}
          value={String(same(els, (e) => e.sw) ?? '')}
          onChange={(v, o) =>
            patch(
              { sw: Math.max(0.5, n(v, 3)) },
              'Changed the width',
              o?.merge && 'sw',
            )
          }
        />
      )}
      {kind === 'rect' && (
        <Field
          col="ab"
          icon="corners"
          tip="Corner radius"
          unit=""
          numeric
          min={0}
          max={1000}
          value={String(same(els, (e) => e.radius || 0) ?? '')}
          onChange={(v, o) =>
            patch(
              { radius: Math.max(0, n(v)) || undefined },
              'Rounded the corners',
              o?.merge && 'radius',
            )
          }
        />
      )}
      {(kind === 'dots' || kind === 'rules') && (
        <Field
          col="a"
          prefix="R"
          tip="Rows"
          unit=""
          numeric
          min={1}
          max={60}
          value={String(same(els, (e) => e.rows) ?? '')}
          onChange={(v, o) =>
            patch(
              { rows: Math.max(1, Math.round(n(v, 1))) },
              'Changed the rows',
              o?.merge && 'rows',
            )
          }
        />
      )}
      {kind === 'dots' && (
        <Field
          col="b"
          prefix="C"
          tip="Columns"
          unit=""
          numeric
          min={1}
          max={120}
          value={String(same(els, (e) => e.cols) ?? '')}
          onChange={(v, o) =>
            patch(
              { cols: Math.max(1, Math.round(n(v, 1))) },
              'Changed the columns',
              o?.merge && 'cols',
            )
          }
        />
      )}
      {kind === 'ticks' && (
        <Field
          col="a"
          prefix="N"
          tip="Ticks"
          unit=""
          numeric
          min={2}
          max={400}
          value={String(same(els, (e) => e.cols) ?? '')}
          onChange={(v, o) =>
            patch(
              { cols: Math.max(2, Math.min(400, Math.round(n(v, 80)))) },
              'Changed the ticks',
              o?.merge && 'cols',
            )
          }
        />
      )}
    </Section>
  );
}

export function ImageFormat({ els, patch, choosePicture, generate }) {
  const one = els.length === 1 ? els[0] : null;
  return (
    <Section title="Picture">
      {one && (
        <button
          type="button"
          className="dk-btn"
          style={{ gridColumn: generate ? '1' : '1 / -1' }}
          onClick={(e) => choosePicture(e.currentTarget, one.id)}
        >
          <Icon name="image" />
          {one.src ? 'Replace…' : 'Choose…'}
        </button>
      )}
      {one && generate && (
        <button
          type="button"
          className="dk-btn"
          style={{ gridColumn: '2 / 4' }}
          onClick={(e) => generate(e.currentTarget, one.id)}
        >
          <Icon name="wand" />
          Generate…
        </button>
      )}
      <Seg
        col="all"
        label="Fit"
        value={same(els, (e) => e.fit || 'cover')}
        options={[
          { v: 'cover', label: 'Fill' },
          { v: 'contain', label: 'Fit' },
        ]}
        onChange={(v) => patch({ fit: v }, 'Changed the fit')}
      />
      <Field
        col="ab"
        icon="corners"
        tip="Corner radius"
        unit=""
        numeric
        min={0}
        max={1000}
        value={String(same(els, (e) => e.radius || 0) ?? '')}
        onChange={(v, o) =>
          patch(
            { radius: Math.max(0, n(v)) || undefined },
            'Rounded the corners',
            o?.merge && 'radius',
          )
        }
      />
    </Section>
  );
}

const MEDIA_TITLE = { video: 'Video', page: 'Page', model: '3D model' };
/** How video `e` plays when it's presented, when that isn't by itself and
    over and over (decks.js buildSteps). */
export function playsHow(e) {
  const waits = e.autoplay === false;
  const once = e.loop === false;
  if (waits && e.build?.fx)
    return once
      ? 'It starts as it builds in, plays once and stays on its last frame.'
      : 'It starts as it builds in.';
  if (waits)
    return once
      ? 'It waits on its first frame, starts on the slide’s first click, then stays on its last frame.'
      : 'It waits on its first frame and starts on the slide’s first click.';
  return once ? 'It plays once and stays on its last frame.' : null;
}
/** A video, a page or a 3D model: another made in its place (Generate),
    a video's fit, its corners, and whether a video plays by itself and
    loops. */
export function MediaFormat({ els, patch, generate }) {
  const one = els.length === 1 ? els[0] : null;
  const type = same(els, (e) => e.type);
  return (
    <Section title={MEDIA_TITLE[type] || 'Media'}>
      {one && generate && (
        <button
          type="button"
          className="dk-btn"
          style={{ gridColumn: '1 / -1' }}
          onClick={(e) => generate(e.currentTarget, one.id)}
        >
          <Icon name="wand" />
          Generate…
        </button>
      )}
      {type === 'video' && (
        <Seg
          col="all"
          label="Fit"
          value={same(els, (e) => e.fit || 'cover')}
          options={[
            { v: 'cover', label: 'Fill' },
            { v: 'contain', label: 'Fit' },
          ]}
          onChange={(v) => patch({ fit: v }, 'Changed the fit')}
        />
      )}
      <Field
        col="ab"
        icon="corners"
        tip="Corner radius"
        unit=""
        numeric
        min={0}
        max={1000}
        value={String(same(els, (e) => e.radius || 0) ?? '')}
        onChange={(v, o) =>
          patch(
            { radius: Math.max(0, n(v)) || undefined },
            'Rounded the corners',
            o?.merge && 'radius',
          )
        }
      />
      {type === 'video' && (
        <>
          <Check
            col="a"
            on={same(els, (e) => e.autoplay !== false) !== false}
            label="Autoplay"
            onChange={(on) =>
              patch(
                (e) =>
                  on
                    ? (({ autoplay: _a, ...rest }) => rest)(e)
                    : { ...e, autoplay: false },
                on ? 'Turned autoplay on' : 'Turned autoplay off',
              )
            }
          />
          <Check
            col="b"
            on={same(els, (e) => e.loop !== false) !== false}
            label="Loop"
            onChange={(on) =>
              patch(
                (e) =>
                  on
                    ? (({ loop: _l, ...rest }) => rest)(e)
                    : { ...e, loop: false },
                on ? 'Turned loop on' : 'Turned loop off',
              )
            }
          />
          {one && playsHow(one) && <Label tone="soft">{playsHow(one)}</Label>}
        </>
      )}
      {type === 'model' && (
        <Label tone="soft">
          It turns by itself; drag it to look around when you present.
        </Label>
      )}
      {type === 'page' && (
        <Label tone="soft">
          It plays as it is; click into it when you present.
        </Label>
      )}
    </Section>
  );
}

// A browser's frames (decks.js FRAMES), as the tools' menu and Format name them.
export const FRAME_MENU = [
  { v: 'browser', label: 'Browser window', icon: 'app-window' },
  { v: 'phone', label: 'Phone', icon: 'smartphone' },
  { v: 'tablet', label: 'Tablet', icon: 'tablet' },
  { v: 'laptop', label: 'Laptop', icon: 'laptop' },
  { v: 'desktop', label: 'Desktop', icon: 'monitor' },
  { v: 'none', label: 'No frame', icon: 'square' },
];
/** Browser `e` showing address `v` (as typed): its picture and what its
    site allows were of the old one, so they go. */
export const withUrl = (e, v) => {
  const { src: _src, framed: _framed, ...rest } = e;
  return { ...rest, url: D.readBrowserUrl(v) };
};
/** Browser `e` in frame `v`, in that frame's shape and with its corners. */
export const withFrame = (e, v) => {
  const { radius: _radius, ...rest } = e;
  return { ...rest, frame: v, ...D.frameBox(e, v) };
};
/** A browser: the page it shows (a web address), its frame, light, dark or
    a colour of its own, its corners, shadow and the page's zoom; a new
    picture of the page for exports (`retake`). */
export function BrowserFormat({ deck, els, patch, retake }) {
  const one = els.length === 1 ? els[0] : null;
  const frame = same(els, (e) => e.frame);
  const { toast } = useUI();
  const radius = same(els, (e) => Math.round(D.browserGeom(e).radius));
  const zoom = same(els, (e) => Math.round((e.zoom || 1) * 100));
  return (
    <Section title="Browser">
      {one && (
        <TextField
          col="all"
          icon="globe"
          tip="Web address"
          ph={
            /^facet:/.test(one.url || '')
              ? 'A page made in Fil'
              : 'Type a web address'
          }
          value={/^facet:/.test(one.url || '') ? '' : one.url || ''}
          onChange={(v) => {
            if (v.trim() && !D.readLink(v))
              return toast(
                'That isn’t a web address. Try one like example.com or https://example.com.',
                { bad: true },
              );
            patch(
              (e) => withUrl(e, v),
              v.trim() ? 'Changed the address' : 'Took the address off',
            );
          }}
        />
      )}
      <Select
        col="all"
        value={frame}
        options={FRAME_MENU}
        display={frame === undefined ? 'Mixed' : undefined}
        onChange={(v) => patch((e) => withFrame(e, v), 'Changed the frame')}
        tip="Frame"
        icon={FRAME_MENU.find((f) => f.v === frame)?.icon || 'app-window'}
      />
      {frame !== 'none' && (
        <>
          <Seg
            col="all"
            label="Frame"
            value={same(els, (e) => (e.fill ? 'own' : e.mode || 'light'))}
            options={[
              { v: 'light', label: 'Light' },
              { v: 'dark', label: 'Dark' },
            ]}
            onChange={(v) =>
              patch((e) => {
                const { fill: _fill, mode: _mode, ...rest } = e;
                return v === 'dark' ? { ...rest, mode: 'dark' } : rest;
              }, 'Changed the frame’s colour')
            }
          />
          <Label>Colour</Label>
          <Swatches
            deck={deck}
            none
            value={same(els, (e) => e.fill) ?? null}
            label="Frame colour"
            onChange={(c) =>
              patch(
                (e) =>
                  c ? { ...e, fill: c } : (({ fill: _f, ...rest }) => rest)(e),
                'Coloured the frame',
              )
            }
          />
        </>
      )}
      <Field
        col="a"
        icon="corners"
        tip="Corner radius"
        unit=""
        numeric
        min={0}
        max={1000}
        value={String(radius ?? '')}
        mixed={radius === undefined}
        onChange={(v, o) =>
          patch(
            { radius: Math.max(0, n(v)) },
            'Rounded the corners',
            o?.merge && 'radius',
          )
        }
      />
      <Field
        col="b"
        icon="zoom-in"
        tip="Page zoom"
        unit="%"
        numeric
        min={25}
        max={400}
        value={String(zoom ?? '')}
        mixed={zoom === undefined}
        onChange={(v, o) =>
          patch(
            (e) =>
              Math.abs(n(v, 100) - 100) < 1
                ? (({ zoom: _z, ...rest }) => rest)(e)
                : { ...e, zoom: Math.max(0.25, Math.min(4, n(v, 100) / 100)) },
            'Zoomed the page',
            o?.merge && 'zoom',
          )
        }
      />
      <Check
        on={same(els, (e) => e.shadow !== false) !== false}
        label="Shadow"
        onChange={(on) =>
          patch(
            (e) =>
              on
                ? (({ shadow: _s, ...rest }) => rest)(e)
                : { ...e, shadow: false },
            on ? 'Added a shadow' : 'Took the shadow off',
          )
        }
      />
      {one?.framed === false && (
        <Label tone="soft">
          This site doesn’t let other sites show it, so its picture shows.
        </Label>
      )}
      {one?.url && (
        <Label tone="soft">
          Click into it, scroll and type when you present.
        </Label>
      )}
      {one && retake && /^https?:/i.test(one.url || '') && (
        <button
          type="button"
          className="dk-btn"
          style={{ gridColumn: '1 / -1' }}
          onClick={() => retake(one)}
        >
          <Icon name="refresh" />
          Take a new picture
        </button>
      )}
    </Section>
  );
}

/** A table: its rows and columns (more or fewer, or one added beside the
    cell typed in last, `cell`), its header row and column, bands, the
    column it argues for, and its words and lines. */
export function TableFormat({ deck, els, patch, cell, editCell }) {
  const one = els.length === 1 ? els[0] : null;
  const rows = same(els, (e) => e.cells.length);
  const cols = same(els, (e) => e.cells[0].length);
  const at =
    one && cell
      ? [
          Math.min(cell.r, one.cells.length - 1),
          Math.min(cell.c, one.cells[0].length - 1),
        ]
      : null;
  const st = (f, d) => same(els, (e) => e.style?.[f] ?? d);
  const setStyle = (o, note, group) =>
    patch((e) => ({ ...e, style: { ...e.style, ...o } }), note, group);
  // So many rows or columns: added at the end, or the last ones taken away.
  const count = (kind, want) =>
    patch(
      (e) => {
        let x = e;
        const now = () => (kind === 'row' ? x.cells.length : x.cells[0].length);
        const goal = Math.max(
          1,
          Math.min(kind === 'row' ? D.MAX_ROWS : D.MAX_COLS, Math.round(want)),
        );
        while (now() < goal) x = D.tableEdit(x, kind + '+', now());
        while (now() > goal) x = D.tableEdit(x, kind + '-', now() - 1);
        return x;
      },
      kind === 'row' ? 'Changed the rows' : 'Changed the columns',
    );
  // A row or column beside the cell, typed into next.
  const add = (op, i, next, note) => {
    patch((e) => D.tableEdit(e, op, i), note);
    editCell?.(one, next);
  };
  return (
    <Section title="Table">
      <Field
        col="a"
        prefix="R"
        tip="Rows"
        unit=""
        numeric
        min={1}
        max={D.MAX_ROWS}
        value={rows === undefined ? '' : String(rows)}
        mixed={rows === undefined}
        onChange={(v) => count('row', n(v, 1))}
      />
      <Field
        col="b"
        prefix="C"
        tip="Columns"
        unit=""
        numeric
        min={1}
        max={D.MAX_COLS}
        value={cols === undefined ? '' : String(cols)}
        mixed={cols === undefined}
        onChange={(v) => count('col', n(v, 1))}
      />
      {at && (
        <>
          <Label>Row {at[0] + 1}</Label>
          <div className="dk-row3" style={{ gridColumn: '1 / -1' }}>
            <button
              type="button"
              className="dk-btn"
              disabled={one.cells.length >= D.MAX_ROWS}
              onClick={() => add('row+', at[0], [at[0], at[1]], 'Added a row')}
            >
              Above
            </button>
            <button
              type="button"
              className="dk-btn"
              disabled={one.cells.length >= D.MAX_ROWS}
              onClick={() =>
                add('row+', at[0] + 1, [at[0] + 1, at[1]], 'Added a row')
              }
            >
              Below
            </button>
            <button
              type="button"
              className="dk-btn"
              disabled={one.cells.length <= 1}
              onClick={() =>
                patch((e) => D.tableEdit(e, 'row-', at[0]), 'Took away a row')
              }
            >
              Delete
            </button>
          </div>
          <Label>Column {at[1] + 1}</Label>
          <div className="dk-row3" style={{ gridColumn: '1 / -1' }}>
            <button
              type="button"
              className="dk-btn"
              disabled={one.cells[0].length >= D.MAX_COLS}
              onClick={() =>
                add('col+', at[1], [at[0], at[1]], 'Added a column')
              }
            >
              Left
            </button>
            <button
              type="button"
              className="dk-btn"
              disabled={one.cells[0].length >= D.MAX_COLS}
              onClick={() =>
                add('col+', at[1] + 1, [at[0], at[1] + 1], 'Added a column')
              }
            >
              Right
            </button>
            <button
              type="button"
              className="dk-btn"
              disabled={one.cells[0].length <= 1}
              onClick={() =>
                patch(
                  (e) => D.tableEdit(e, 'col-', at[1]),
                  'Took away a column',
                )
              }
            >
              Delete
            </button>
          </div>
        </>
      )}
      <Check
        col="all"
        on={same(els, (e) => e.head !== false)}
        label="Header row"
        onChange={(on) =>
          patch(
            { head: on },
            on ? 'Gave the table a header row' : 'Took away the header row',
          )
        }
      />
      <Check
        col="all"
        on={same(els, (e) => e.first !== false)}
        label="Header column"
        onChange={(on) =>
          patch(
            { first: on },
            on
              ? 'Gave the table a header column'
              : 'Took away the header column',
          )
        }
      />
      <Check
        col="all"
        on={same(els, (e) => !!e.stripe)}
        label="Banded rows"
        onChange={(on) =>
          patch(
            { stripe: on || undefined },
            on ? 'Banded the rows' : 'Took away the bands',
          )
        }
      />
      {cols !== undefined && (
        <Select
          col="all"
          tip="Highlighted column"
          icon="table"
          value={same(els, (e) => e.mark ?? -1)}
          options={[
            { v: -1, label: 'No column highlighted' },
            ...Array.from({ length: cols }, (_, j) => ({
              v: j,
              label: `Highlight column ${j + 1}`,
            })),
          ]}
          onChange={(v) =>
            patch(
              (e) => ({ ...e, mark: v < 0 ? undefined : v }),
              'Highlighted a column',
            )
          }
        />
      )}
      <Label>Text</Label>
      <Field
        col="a"
        icon="type"
        tip="Size"
        unit=""
        numeric
        min={10}
        max={120}
        value={st('size', 30) === undefined ? '' : String(st('size', 30))}
        mixed={st('size', 30) === undefined}
        onChange={(v, o) =>
          setStyle(
            { size: Math.max(10, Math.min(120, Math.round(n(v, 30)))) },
            'Changed the size',
            o?.merge && 'tsize',
          )
        }
      />
      <Seg
        col="b"
        label="Alignment"
        value={st('align', 'center')}
        options={[
          { v: 'left', icon: 'txt-l', tip: 'Left' },
          { v: 'center', icon: 'txt-c', tip: 'Centre' },
          { v: 'right', icon: 'txt-r', tip: 'Right' },
        ]}
        onChange={(v) => setStyle({ align: v }, 'Aligned the table')}
      />
      <Swatches
        deck={deck}
        list={TEXT_SW}
        value={st('color', 'ink')}
        label="Colour"
        onChange={(c) => setStyle({ color: c || 'ink' }, 'Coloured the table')}
      />
      <Label>Lines</Label>
      <Swatches
        deck={deck}
        none
        list={LINE_SW}
        value={same(els, (e) => e.lines) ?? null}
        label="Lines"
        onChange={(c) => patch({ lines: c }, 'Coloured the lines')}
      />
    </Section>
  );
}

/** A number typed into a chart's data: kept as typed while it's being
    typed ("1." on the way to "1.5"), the chart following. */
function NumIn({ value, onChange, label }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      inputMode="decimal"
      value={draft ?? String(value)}
      aria-label={label}
      onFocus={(e) => {
        setDraft(String(value));
        e.target.select();
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(e.target.value);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

/** A chart's numbers as a small sheet: a row for each label, a column for
    each series (a donut: one), rows and series added and taken away. */
function DataGrid({ el, patch }) {
  const donut = el.kind === 'donut';
  const series = donut ? el.series.slice(0, 1) : el.series;
  const edit = (fn, note = 'Changed the numbers', group = 'chartdata') =>
    patch(fn, note, group);
  const at = (list, i, v) => list.map((x, j) => (j === i ? v : x));
  return (
    <div
      className="dk-dg"
      style={{ gridColumn: '1 / -1', '--n': series.length }}
    >
      <div className="dk-dg-row head">
        <span />
        {series.map((x, s) => (
          <span key={s} className="dk-dg-h">
            <input
              value={x.name}
              placeholder={donut ? 'Value' : `Series ${s + 1}`}
              aria-label={`Name of series ${s + 1}`}
              onChange={(e) =>
                edit((c) => ({
                  ...c,
                  series: at(c.series, s, {
                    ...c.series[s],
                    name: e.target.value.slice(0, 60),
                  }),
                }))
              }
            />
          </span>
        ))}
        <span />
      </div>
      {el.labels.map((l, i) => (
        <div key={i} className="dk-dg-row">
          <input
            className="lab"
            value={l}
            aria-label={`Label ${i + 1}`}
            onChange={(e) =>
              edit((c) => ({
                ...c,
                labels: at(c.labels, i, e.target.value.slice(0, 60)),
              }))
            }
          />
          {series.map((x, s) => (
            <NumIn
              key={s}
              value={x.values[i]}
              label={`${l || 'Row ' + (i + 1)}, ${x.name || 'series ' + (s + 1)}`}
              onChange={(v) =>
                edit((c) => ({
                  ...c,
                  series: at(c.series, s, {
                    ...c.series[s],
                    values: at(c.series[s].values, i, D.chartValue(v)),
                  }),
                }))
              }
            />
          ))}
          <button
            type="button"
            className="dk-dg-x"
            aria-label="Delete row"
            data-tip="Delete row"
            disabled={el.labels.length <= 1}
            onClick={() =>
              edit(
                (c) => ({
                  ...c,
                  labels: c.labels.filter((_, j) => j !== i),
                  series: c.series.map((x) => ({
                    ...x,
                    values: x.values.filter((_, j) => j !== i),
                  })),
                }),
                'Took away a row',
                null,
              )
            }
          >
            <Icon name="x" />
          </button>
        </div>
      ))}
      <div className="dk-dg-acts">
        <button
          type="button"
          className="dk-btn"
          disabled={el.labels.length >= D.MAX_POINTS}
          onClick={() =>
            edit(
              (c) => ({
                ...c,
                labels: [...c.labels, `Item ${c.labels.length + 1}`],
                series: c.series.map((x) => ({
                  ...x,
                  values: [...x.values, 0],
                })),
              }),
              'Added a row',
              null,
            )
          }
        >
          <Icon name="plus" />
          Row
        </button>
        {!donut && (
          <>
            <button
              type="button"
              className="dk-btn"
              disabled={el.series.length >= D.MAX_SERIES}
              onClick={() =>
                edit(
                  (c) => ({
                    ...c,
                    series: [
                      ...c.series,
                      {
                        name: `Series ${c.series.length + 1}`,
                        values: c.labels.map(() => 0),
                      },
                    ],
                    legend: true,
                  }),
                  'Added a series',
                  null,
                )
              }
            >
              <Icon name="plus" />
              Series
            </button>
            <button
              type="button"
              className="dk-btn"
              disabled={el.series.length <= 1}
              onClick={() =>
                edit(
                  (c) => ({
                    ...c,
                    series: c.series.slice(0, -1),
                    legend: c.series.length - 1 > 1 && c.legend,
                  }),
                  'Took away a series',
                  null,
                )
              }
            >
              <Icon name="minus" />
              Series
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** A chart: its kind, its numbers, what it shows beside them, the words
    around its numbers ($, %), and its text size. */
export function ChartFormat({ els, patch }) {
  const one = els.length === 1 ? els[0] : null;
  const kind = same(els, (e) => e.kind);
  const flag = (f) => same(els, (e) => !!e[f]);
  return (
    <Section title="Chart">
      <Seg
        col="all"
        label="Kind"
        value={kind}
        options={[
          { v: 'bar', label: 'Bar' },
          { v: 'line', label: 'Line' },
          { v: 'donut', label: 'Donut' },
        ]}
        onChange={(v) =>
          patch(
            (e) => ({
              ...e,
              kind: v,
              ...(v === 'donut' ? { legend: true } : { grid: e.grid ?? true }),
            }),
            'Changed the chart',
          )
        }
      />
      {one && <DataGrid el={one} patch={patch} />}
      <Check
        col="all"
        on={flag('legend')}
        label="Legend"
        onChange={(on) =>
          patch({ legend: on }, on ? 'Showed the legend' : 'Hid the legend')
        }
      />
      <Check
        col="all"
        on={flag('values')}
        label="Numbers on the chart"
        onChange={(on) =>
          patch({ values: on }, on ? 'Showed the numbers' : 'Hid the numbers')
        }
      />
      {kind !== 'donut' && (
        <Check
          col="all"
          on={flag('grid')}
          label="Grid lines"
          onChange={(on) =>
            patch(
              { grid: on },
              on ? 'Showed the grid lines' : 'Hid the grid lines',
            )
          }
        />
      )}
      <TextField
        col="a"
        tip="Before each number"
        ph="Before, as $"
        value={same(els, (e) => e.prefix || '') ?? ''}
        onChange={(v) =>
          patch(
            { prefix: v.slice(0, 8) || undefined },
            'Changed the numbers’ words',
          )
        }
      />
      <TextField
        col="b"
        tip="After each number"
        ph="After, as %"
        value={same(els, (e) => e.suffix || '') ?? ''}
        onChange={(v) =>
          patch(
            { suffix: v.slice(0, 12) || undefined },
            'Changed the numbers’ words',
          )
        }
      />
      <Field
        col="a"
        icon="type"
        tip="Text size"
        unit=""
        numeric
        min={10}
        max={120}
        value={
          same(els, (e) => e.style?.size ?? 28) === undefined
            ? ''
            : String(same(els, (e) => e.style?.size ?? 28))
        }
        onChange={(v, o) =>
          patch(
            (e) => ({
              ...e,
              style: {
                ...e.style,
                size: Math.max(10, Math.min(120, Math.round(n(v, 28)))),
              },
            }),
            'Changed the size',
            o?.merge && 'csize',
          )
        }
      />
    </Section>
  );
}

export function Arrange({ els, patch, order, align, remove, duplicate }) {
  const one = els.length === 1 ? els[0] : null;
  const num = (f) => same(els, (e) => Math.round(e[f] || 0));
  const field = (f, prefix, col, note) => (
    <Field
      col={col}
      prefix={prefix}
      tip={note}
      unit=""
      numeric
      value={num(f) === undefined ? '' : String(num(f))}
      mixed={num(f) === undefined}
      onChange={(v, o) =>
        patch({ [f]: Math.round(n(v)) }, 'Moved', o?.merge && f)
      }
    />
  );
  return (
    <Section title="Arrange">
      <div className="dk-row6" style={{ gridColumn: '1 / -1' }}>
        {[
          ['left', 'al-l', 'Align left'],
          ['center', 'al-c', 'Align centres'],
          ['right', 'al-r', 'Align right'],
          ['top', 'al-t', 'Align tops'],
          ['middle', 'al-m', 'Align middles'],
          ['bottom', 'al-b', 'Align bottoms'],
        ].map(([v, i, tip]) => (
          <IconBtn
            key={v}
            icon={i}
            tip={
              els.length > 1
                ? tip
                : tip
                    .replace(/s$/, '')
                    .replace('Align', 'Align to the slide:')
                    .replace('centre', 'centre')
            }
            onClick={() => align(v)}
          />
        ))}
      </div>
      {field('x', 'X', 'a', 'X')}
      {field('y', 'Y', 'b', 'Y')}
      {one && (
        <>
          <Field
            col="a"
            prefix="W"
            tip="Width"
            unit=""
            numeric
            min={1}
            value={String(Math.round(one.w))}
            onChange={(v, o) =>
              patch(
                { w: Math.max(1, Math.round(n(v, one.w))) },
                'Resized',
                o?.merge && 'w',
              )
            }
          />
          <Field
            col="b"
            prefix="H"
            tip="Height"
            unit=""
            numeric
            min={1}
            value={String(Math.round(one.h))}
            onChange={(v, o) =>
              patch(
                { h: Math.max(1, Math.round(n(v, one.h))) },
                'Resized',
                o?.merge && 'h',
              )
            }
          />
          <Field
            col="a"
            icon="rotate-cw"
            tip="Rotation"
            unit=""
            numeric
            suffix="°"
            value={String(Math.round(one.rot || 0))}
            onChange={(v, o) =>
              patch(
                { rot: Math.round(n(v)) % 360 || undefined },
                'Turned',
                o?.merge && 'rot',
              )
            }
          />
        </>
      )}
      <Field
        col={one ? 'b' : 'a'}
        icon="droplet"
        tip="Opacity"
        unit=""
        numeric
        min={0}
        max={100}
        suffix="%"
        value={String(
          Math.round((same(els, (e) => e.opacity ?? 1) ?? 1) * 100),
        )}
        onChange={(v, o) =>
          patch(
            {
              opacity:
                Math.max(0, Math.min(100, n(v, 100))) / 100 < 1
                  ? Math.max(0, Math.min(100, n(v, 100))) / 100
                  : undefined,
            },
            'Changed the opacity',
            o?.merge && 'opacity',
          )
        }
      />
      <div className="dk-row6" style={{ gridColumn: '1 / -1' }}>
        <IconBtn
          icon="front"
          tip="Bring to front"
          onClick={() => order('front')}
        />
        <IconBtn
          icon="chev-u"
          tip="Bring forward"
          onClick={() => order('forward')}
        />
        <IconBtn
          icon="chev-d"
          tip="Send backward"
          onClick={() => order('backward')}
        />
        <IconBtn icon="back" tip="Send to back" onClick={() => order('back')} />
        <IconBtn icon="dup" tip="Duplicate" onClick={duplicate} />
        <IconBtn icon="trash" tip="Delete" onClick={remove} />
      </div>
    </Section>
  );
}

/** What's picked without its link. */
const unlinked = (e) => {
  const { link: _link, ...rest } = e;
  return rest;
};
/** The link field: typed, then set on Return or leaving it (Esc keeps
    what it was); `focus` puts the caret in it (⌘K), then `onFocused`. */
function LinkField({ value, mixed, onSet, focus, onFocused }) {
  const [text, setText] = useState(null);
  const draft = useRef(null);
  const ref = useRef(null);
  const write = (v) => {
    draft.current = v;
    setText(v);
  };
  useEffect(() => {
    if (!focus) return;
    ref.current?.focus();
    ref.current?.select();
    onFocused?.();
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const t = draft.current;
    write(null);
    if (t != null && t.trim() !== (value || '')) onSet(t.trim());
  };
  return (
    <label
      className={'fz-field text' + (value ? ' set' : '')}
      style={{ gridColumn: '1 / -1' }}
    >
      <span className="fz-pre" aria-hidden="true">
        <Icon name="link" />
      </span>
      <input
        ref={ref}
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        aria-label="Link"
        placeholder={mixed ? 'Mixed' : 'https://'}
        value={text ?? value ?? ''}
        onChange={(e) => write(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            write(null);
            e.currentTarget.blur();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}
/** What's picked opens a web page when it's clicked as the deck is
    presented (decks.js `link`): its address, or none. */
export function LinkFormat({ els, patch, focus = false, onFocused }) {
  const { toast } = useUI();
  const value = same(els, (e) => e.link || '');
  const any = els.some((e) => e.link);
  const set = (t) => {
    if (!t) return patch(unlinked, 'Removed the link');
    const link = D.readLink(t);
    if (!link)
      return toast('A link is a web address, such as https://example.com.', {
        quiet: true,
      });
    patch({ link }, 'Linked');
  };
  return (
    <Section
      title="Link"
      actions={
        any ? (
          <IconBtn
            icon="x"
            tip="Remove link"
            onClick={() => patch(unlinked, 'Removed the link')}
          />
        ) : null
      }
    >
      <LinkField
        value={value}
        mixed={value === undefined}
        onSet={set}
        focus={focus}
        onFocused={onFocused}
      />
      <Label tone="soft">
        Opens over the slides when it’s clicked as you present.
      </Label>
    </Section>
  );
}

/* ---------- Animate ---------- */

const START_NAMES = {
  click: 'On click',
  after: 'After the one before',
  with: 'With the one before',
};
const elName = (e) => {
  if (e.type === 'text') {
    const t = D.plainText(e.text).trim().split('\n')[0];
    return t ? (t.length > 28 ? t.slice(0, 27) + '…' : t) : 'Text';
  }
  if (e.type === 'image') return 'Picture';
  if (e.type === 'video') return 'Video';
  if (e.type === 'page') return 'Page';
  if (e.type === 'model') return '3D model';
  if (e.type === 'browser') return 'Browser';
  if (e.type === 'table') return 'Table';
  if (e.type === 'chart')
    return (
      { bar: 'Bar chart', line: 'Line chart', donut: 'Donut chart' }[e.kind] ||
      'Chart'
    );
  return SHAPE_NAMES[e.shape] || 'Shape';
};
function Animate({
  slide,
  index,
  selected,
  change,
  patch,
  select,
  preview,
  editable,
}) {
  const tr = slide.transition || { fx: 'none' };
  const def = D.TRANSITIONS.find((x) => x.id === tr.fx) || D.TRANSITIONS[0];
  const setTr = (o, note = 'Changed the transition', group) =>
    change(
      (s) => ({
        ...s,
        transition: {
          ...s.transition,
          ...o,
          ...(o.fx && D.TRANSITIONS.find((x) => x.id === o.fx)?.dirs
            ? { dir: s.transition?.dir || 'left' }
            : {}),
        },
      }),
      note,
      group,
    );
  const builds = slide.els
    .map((e, i) => ({ e, i }))
    .filter((x) => x.e.build)
    .sort(
      (a, b) =>
        (a.e.build.order ?? a.i) - (b.e.build.order ?? b.i) || a.i - b.i,
    );
  const b = (f) => same(selected, (e) => e.build?.[f]);
  const fx = same(selected, (e) => e.build?.fx || 'none');
  const allText = selected.length && selected.every((e) => e.type === 'text');
  const setBuild = (o, note = 'Changed a build', group) =>
    patch(
      (e) => {
        if (o.fx === 'none') return { ...e, build: undefined };
        const base = e.build || {
          fx: 'rise',
          dur: 0.6,
          start: builds.length ? 'after' : undefined,
        };
        const next = { ...base, ...o };
        if (next.start === 'click') delete next.start;
        if (next.by === 'all') delete next.by;
        return { ...e, build: next };
      },
      note,
      group,
    );
  const move = (id, by) => {
    const list = builds.map((x) => x.e.id);
    const i = list.indexOf(id),
      j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    change(
      (s) => ({
        ...s,
        els: s.els.map((e) =>
          e.build
            ? { ...e, build: { ...e.build, order: list.indexOf(e.id) } }
            : e,
        ),
      }),
      'Changed the build order',
    );
  };
  return (
    <>
      <Section
        title={`Transition into slide ${index + 1}`}
        actions={
          <IconBtn icon="play" tip="Preview" onClick={() => preview(index)} />
        }
      >
        <div
          className="dk-trs"
          style={{ gridColumn: '1 / -1' }}
          role="listbox"
          aria-label="Transition"
        >
          {D.TRANSITIONS.map((x) => (
            <button
              key={x.id}
              type="button"
              role="option"
              aria-selected={tr.fx === x.id}
              className={'dk-tr' + (tr.fx === x.id ? ' on' : '')}
              data-tip={x.about}
              disabled={!editable}
              onClick={() => setTr({ fx: x.id })}
            >
              <TrIcon fx={x.id} />
              <span>{x.name}</span>
            </button>
          ))}
        </div>
        {def.dirs && (
          <Seg
            col="all"
            label="Direction"
            value={tr.dir || 'left'}
            options={[
              { v: 'left', icon: 'arrow-l', tip: 'Leftwards' },
              { v: 'right', icon: 'arrow-r', tip: 'Rightwards' },
              { v: 'up', icon: 'arrow-u', tip: 'Upwards' },
              { v: 'down', icon: 'arrow-d', tip: 'Downwards' },
            ]}
            onChange={(v) => setTr({ dir: v })}
          />
        )}
        {tr.fx !== 'none' && (
          <Field
            col="a"
            icon="clock"
            tip="Duration (seconds)"
            unit=""
            numeric
            step={0.1}
            min={0.1}
            max={10}
            suffix="s"
            value={String(tr.dur ?? 0.8)}
            onChange={(v, o) =>
              setTr(
                { dur: Math.max(0.1, Math.min(10, n(v, 0.8))) },
                'Changed the transition',
                o?.merge && 'trdur',
              )
            }
          />
        )}
        {tr.fx === 'magic' && (
          <Label tone="soft">
            Things on both slides move into place: duplicate a slide (⌘D) and
            move, resize or recolour them on the copy.
          </Label>
        )}
      </Section>
      <Section
        title="Build in"
        actions={
          selected.some((e) => e.build) ? (
            <IconBtn
              icon="play"
              tip="Preview the slide"
              onClick={() => preview(index)}
            />
          ) : null
        }
      >
        {!selected.length ? (
          <Label tone="soft">
            Pick something on the slide to choose how it comes in.
          </Label>
        ) : (
          <>
            <Select
              col="all"
              value={fx}
              display={fx === undefined ? 'Mixed' : undefined}
              options={[
                { v: 'none', label: 'None', sub: 'There from the start' },
                ...D.BUILDS.map((x) => ({
                  v: x.id,
                  label: x.name,
                  sub: x.about,
                })),
              ]}
              onChange={(v) =>
                setBuild(
                  { fx: v },
                  v === 'none' ? 'Took away a build' : 'Changed a build',
                )
              }
              tip="Effect"
              icon="play-o"
            />
            {fx && fx !== 'none' && (
              <>
                {allText && (
                  <Seg
                    col="all"
                    label="Build by"
                    value={b('by') || 'all'}
                    options={[
                      { v: 'all', label: 'All at once' },
                      { v: 'line', label: 'By line' },
                      { v: 'word', label: 'By word' },
                    ]}
                    onChange={(v) => setBuild({ by: v })}
                  />
                )}
                <Select
                  col="all"
                  value={b('start') || 'click'}
                  options={Object.entries(START_NAMES).map(([v, label]) => ({
                    v,
                    label,
                  }))}
                  onChange={(v) => setBuild({ start: v })}
                  tip="Starts"
                  icon="pointer"
                />
                <Field
                  col="a"
                  icon="clock"
                  tip="Duration (seconds)"
                  unit=""
                  numeric
                  step={0.1}
                  min={0.1}
                  max={10}
                  suffix="s"
                  value={b('dur') === undefined ? '' : String(b('dur'))}
                  mixed={b('dur') === undefined}
                  onChange={(v, o) =>
                    setBuild(
                      { dur: Math.max(0.1, Math.min(10, n(v, 0.6))) },
                      'Changed a build',
                      o?.merge && 'bdur',
                    )
                  }
                />
                <Field
                  col="b"
                  prefix="+"
                  tip="Delay (seconds)"
                  unit=""
                  numeric
                  step={0.1}
                  min={0}
                  max={20}
                  suffix="s"
                  value={String(b('delay') ?? 0)}
                  onChange={(v, o) =>
                    setBuild(
                      { delay: Math.max(0, n(v)) || undefined },
                      'Changed a build',
                      o?.merge && 'bdelay',
                    )
                  }
                />
              </>
            )}
          </>
        )}
      </Section>
      <Section title="Build order">
        {!builds.length ? (
          <Label tone="soft">
            Nothing on this slide builds in: it shows whole as it arrives.
          </Label>
        ) : (
          <ol className="dk-order" style={{ gridColumn: '1 / -1' }}>
            {builds.map(({ e }, i) => (
              <li
                key={e.id}
                className={selected.some((x) => x.id === e.id) ? 'on' : ''}
              >
                <button
                  type="button"
                  className="dk-order-name"
                  onClick={() => select([e.id])}
                >
                  <span className="dk-order-n">{i + 1}</span>
                  <span className="dk-order-t">{elName(e)}</span>
                  <small>
                    {D.BUILDS.find((x) => x.id === e.build.fx)?.name} ·{' '}
                    {i === 0 && (e.build.start || 'click') !== 'click'
                      ? 'by itself'
                      : START_NAMES[e.build.start || 'click']
                          .replace(' the one before', '')
                          .toLowerCase()}
                  </small>
                </button>
                {editable && (
                  <>
                    <button
                      type="button"
                      className="dk-mini"
                      aria-label="Earlier"
                      data-tip="Earlier"
                      disabled={i === 0}
                      onClick={() => move(e.id, -1)}
                    >
                      <Icon name="chev-u" />
                    </button>
                    <button
                      type="button"
                      className="dk-mini"
                      aria-label="Later"
                      data-tip="Later"
                      disabled={i === builds.length - 1}
                      onClick={() => move(e.id, 1)}
                    >
                      <Icon name="chev-d" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ol>
        )}
        {builds.length > 0 && editable && (
          <button
            type="button"
            className="dk-btn"
            style={{ gridColumn: '1 / -1' }}
            onClick={() =>
              change(
                (s) => ({
                  ...s,
                  els: s.els.map((e) => ({ ...e, build: undefined })),
                }),
                'Took away the builds',
              )
            }
          >
            <Icon name="x" />
            Take away every build
          </button>
        )}
      </Section>
    </>
  );
}

/** A transition's little picture: two frames as it moves them. */
function TrIcon({ fx }) {
  return (
    <svg className={'dk-tri fx-' + fx} viewBox="0 0 28 18" aria-hidden="true">
      <rect className="a" x="1" y="1" width="26" height="16" rx="2.5" />
      <rect className="b" x="1" y="1" width="26" height="16" rx="2.5" />
    </svg>
  );
}

/* ---------- Theme ---------- */

/* A theme, shown as the slide being edited would look in it (laid out
   again, as choosing it would), so themes compare on your own words. */
const ThemeCard = memo(function ThemeCard({
  theme,
  deck,
  slide,
  pic,
  on,
  onPick,
}) {
  const d = useMemo(() => {
    const x = { ...deck, ...D.themeLook(theme.id) };
    // The theme's own colours and fonts, unless it's the one in use.
    const look = on ? deck : x;
    const s =
      slide && slide.els.length
        ? D.relaySlide(
            look,
            slide,
            slide.layout,
            new Set(slide.els.map((e) => e.id)),
          )
        : D.makeSlide(
            look,
            'title',
            { label: theme.name, title: theme.name, subtitle: theme.short },
            new Set(),
          );
    return { ...look, slides: [s] };
  }, [theme.id, slide, on, on && deck]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <button
      type="button"
      className={'dk-theme' + (on ? ' on' : '')}
      aria-pressed={on}
      onClick={onPick}
    >
      <SlideView deck={d} slide={d.slides[0]} width={116} pic={pic} still />
      <span>{theme.name}</span>
    </button>
  );
});

function ThemePanel({ deck, slide, pic, set, editable }) {
  const t = D.themeOf(deck);
  const setDeck = (o, note) => set((d) => ({ ...d, ...o }), note);
  return (
    <>
      <Section title="Theme">
        <div className="dk-themes" style={{ gridColumn: '1 / -1' }}>
          {D.THEMES.map((x) => (
            <ThemeCard
              key={x.id}
              theme={x}
              deck={deck}
              slide={slide}
              pic={pic}
              on={x.id === t.id}
              onPick={() =>
                editable &&
                x.id !== t.id &&
                set(
                  (d) => D.applyTheme(d, x.id),
                  `Changed the theme to ${x.name}`,
                )
              }
            />
          ))}
        </div>
        <Label tone="soft">
          Each shows this slide in that theme. A theme lays every slide out
          again in its design, with its transitions and builds; Undo takes it
          back.
        </Label>
      </Section>
      <Section title="Colours">
        <Seg
          col="all"
          label="Light or dark"
          value={deck.mode}
          options={[
            { v: 'dark', label: 'Dark' },
            { v: 'light', label: 'Light' },
          ]}
          onChange={(v) =>
            setDeck(
              { mode: v },
              v === 'dark' ? 'Made the slides dark' : 'Made the slides light',
            )
          }
        />
        <div className="dk-looks" style={{ gridColumn: '1 / -1' }}>
          {D.LOOKS.map((l) => {
            const p = l[deck.mode] || l.dark;
            return (
              <button
                key={l.id}
                type="button"
                className={'dk-look' + (deck.look === l.id ? ' on' : '')}
                aria-pressed={deck.look === l.id}
                data-tip={l.about}
                onClick={() =>
                  setDeck({ look: l.id }, `Changed the colours to ${l.name}`)
                }
              >
                <span className="dk-look-sw" style={{ background: p.bg }}>
                  <i style={{ background: p.ink }} />
                  <i style={{ background: p.accent }} />
                  <i style={{ background: p.c1 }} />
                </span>
                <span>{l.name}</span>
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Fonts">
        <div className="dk-pairs" style={{ gridColumn: '1 / -1' }}>
          {D.PAIRS.map((p) => {
            const on = D.FONT_ROLES.every((r) => deck.fonts[r] === p.fonts[r]);
            const f = sceneFont(p.fonts.display);
            return (
              <button
                key={p.id}
                type="button"
                className={'dk-pair' + (on ? ' on' : '')}
                aria-pressed={on}
                data-tip={p.about}
                onClick={() =>
                  setDeck(
                    { fonts: { ...p.fonts } },
                    `Changed the fonts to ${p.name}`,
                  )
                }
              >
                <b style={{ fontFamily: f ? fontStack(f) : undefined }}>Aa</b>
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
        {[
          ['display', 'Headlines'],
          ['text', 'Text'],
          ['mono', 'Labels'],
        ].map(([r, label]) => (
          <FontField
            key={r}
            value={deck.fonts[r]}
            icon={<span className="dk-fr">{label}</span>}
            onChange={(v) =>
              setDeck(
                { fonts: { ...deck.fonts, [r]: v } },
                `Set ${label.toLowerCase()} in ${v}`,
              )
            }
            tip={`${label} font`}
          />
        ))}
      </Section>
    </>
  );
}

/* ---------- the inspector ---------- */

export function Inspector({
  tab,
  deck,
  slide,
  index,
  selected,
  editable,
  editing,
  textCmd,
  set,
  change,
  patchEls,
  order,
  align,
  remove,
  duplicate,
  choosePicture,
  generate,
  select,
  preview,
  pic,
  cell,
  editCell,
  retake,
  linkFocus = false,
  onLinkFocused,
}) {
  const ids = selected.map((e) => e.id);
  const patch = (fn, note, group) => patchEls(ids, fn, note, group);
  // The picker for a slide's own background puts the picture behind it.
  const pickBg = (anchor, into) =>
    choosePicture(anchor, into === 'bg' ? '#bg' : into);
  const body =
    tab === 'animate' ? (
      <Animate
        deck={deck}
        slide={slide}
        index={index}
        selected={selected}
        set={set}
        change={change}
        patch={patch}
        select={select}
        preview={preview}
        editable={editable}
      />
    ) : !selected.length ? (
      // The slide, then the deck's theme, colours and fonts.
      <SlideFormat
        deck={deck}
        slide={slide}
        set={set}
        choosePicture={pickBg}
        editable={editable}
      >
        <ThemePanel
          deck={deck}
          slide={slide}
          pic={pic}
          set={set}
          editable={editable}
        />
      </SlideFormat>
    ) : (
      <>
        {selected.every((e) => e.type === 'text') && (
          <TextFormat
            deck={deck}
            els={selected}
            patch={patch}
            editing={editing}
            textCmd={textCmd}
          />
        )}
        {selected.every((e) => e.type === 'shape') && (
          <ShapeFormat deck={deck} els={selected} patch={patch} />
        )}
        {selected.every((e) => e.type === 'image') && (
          <ImageFormat
            els={selected}
            patch={patch}
            choosePicture={choosePicture}
            generate={generate}
          />
        )}
        {selected.every((e) => ['video', 'page', 'model'].includes(e.type)) && (
          <MediaFormat els={selected} patch={patch} generate={generate} />
        )}
        {selected.every((e) => e.type === 'browser') && (
          <BrowserFormat
            deck={deck}
            els={selected}
            patch={patch}
            retake={retake}
          />
        )}
        {selected.every((e) => e.type === 'table') && (
          <TableFormat
            deck={deck}
            els={selected}
            patch={patch}
            cell={cell}
            editCell={editCell}
          />
        )}
        {selected.every((e) => e.type === 'chart') && (
          <ChartFormat els={selected} patch={patch} />
        )}
        {/* A browser's site is its link. */}
        {!selected.some((e) => e.type === 'browser') && (
          <LinkFormat
            els={selected}
            patch={patch}
            focus={linkFocus}
            onFocused={onLinkFocused}
          />
        )}
        <Arrange
          els={selected}
          patch={patch}
          order={order}
          align={align}
          remove={remove}
          duplicate={duplicate}
        />
      </>
    );
  return <div className={'dk-insp-in' + (editable ? '' : ' ro')}>{body}</div>;
}

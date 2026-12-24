import { Icon } from '../ui.jsx';
import {
  PaintPopover,
  Seg,
  Select,
  paintCss,
  wholeVar,
} from './designFields.jsx';
import { BarFrame } from './BarFrame.jsx';
import {
  FontPopover,
  SIZES,
  fontStack,
  familyOf,
  px,
} from './DesignInspector.jsx';
import {
  rxFields,
  WEIGHTS,
  LayoutSection,
  SpacingSection,
  TextSection,
  FillSection,
  BorderSection,
  EffectsSection,
} from './ReactInspector.jsx';

/* A React app's element's options by it on the stage, in the page
   editor's floating bar (BarFrame.jsx): the inspector's fields
   used most (a text's font, weight, size, colour and alignment; a box's
   fill, corners and gap; a picture's Replace, fit and corners), ReactInspector's
   sections in popovers from it (Text, Layout, Style), and a line that asks
   the agent about the element. Each change is the inspector's
   (ReactEditor's designStyle): written into the app's code, one undo step. */

// Elements that hold words, as the bar reads them (their text options
// first), though what they say may be in children of their own.
const TEXTY =
  /^(h[1-6]|p|span|a|li|label|strong|em|b|i|small|blockquote|figcaption|button|cite|q|code|dt|dd|th|td|legend|summary)$/;
const LABELS = { text: 'Text', layout: 'Layout', style: 'Style' };
// The font a font-family stack asks for first (the rest are fallbacks).
const firstFont = (stack) =>
  /^\s*var\(/.test(stack || '') ? '' : familyOf(stack);

export default function ReactFloatBar({ info, vars, onStyle, ...props }) {
  const rx = rxFields({ info, vars, onStyle });
  const { set, now, field, varsFor, flex } = rx;
  const texty = !info.svg && (!!info.text?.trim() || TEXTY.test(info.tag));
  const image = /^(img|video|picture)$/.test(info.tag);
  // A text's alignment, font and weight as the stage has room for them
  // (beside the code, it's often narrow); all are in its Text popover.
  const room = props.stage[0];
  // The app's fonts: those it loads, its design system's and the one
  // this element shows.
  const fonts = [
    ...(info.fonts || []),
    ...(vars || [])
      .filter((v) => v.type === 'fontFamily')
      .map((v) => firstFont(v.value)),
    firstFont(now('font-family')),
  ].filter(Boolean);
  const radius = field('border-radius', {
    icon: 'corner',
    tip: 'Corner radius',
    min: 0,
    value: set('border-top-left-radius') && now('border-top-left-radius'),
    ph: now('border-top-left-radius'),
  });
  // A colour's swatch, as it shows in the app (its first background layer
  // when it has one), opening its picker (`k`).
  const swatch = (k, prop, tip, { pop, toggle }) => {
    const img = prop === 'background-color' ? now('background-image') : '';
    return (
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
              img && img !== 'none'
                ? img.split(/,(?![^(]*\))/)[0]
                : paintCss({ type: 'solid', color: now(prop) }),
          }}
        />
      </button>
    );
  };
  const picker = (prop, title, { pop, close }) => (
    <PaintPopover
      anchor={pop.at}
      paint={{ type: 'solid', color: set(prop) || now(prop) }}
      kinds={['solid']}
      vars={varsFor(prop)}
      title={title}
      onChange={(p, o) => onStyle(prop, p?.color || null, o)}
      onClose={close}
    />
  );

  const tools = (bar) => {
    const { pop, toggle, close, btn, sep } = bar;
    let own;
    if (texty) {
      const famVar = wholeVar(set('font-family'));
      const fam = familyOf(now('font-family'));
      const align = now('text-align');
      own = (
        <>
          {room >= 576 && (
            <span className="dz-fb-font">
              <button
                type="button"
                className={
                  'fz-field fz-select fz-font' +
                  (set('font-family') ? ' set' : '')
                }
                aria-label="Font"
                data-tip={famVar ? `Font, from ${famVar}` : 'Font'}
                onClick={toggle('font')}
              >
                {famVar && <Icon name="variable" className="i fz-sel-v" />}
                <span
                  className="fz-sel"
                  style={{ fontFamily: now('font-family') }}
                >
                  {fam || '—'}
                </span>
                <Icon name="chev-d" className="i fz-sel-i" />
              </button>
            </span>
          )}
          {room >= 690 && (
            <span className="dz-fb-weight">
              <Select
                tip="Weight"
                options={WEIGHTS}
                value={set('font-weight')}
                ph={now('font-weight')}
                onChange={(v) => onStyle('font-weight', v)}
              />
            </span>
          )}
          <span className="dz-fb-num">
            {field('font-size', {
              prefix: null,
              icon: 'type',
              tip: 'Font size',
              min: 1,
              menu: SIZES.map((s) => ({
                label: String(s),
                v: s + 'px',
                on: px(now('font-size')) === s,
              })),
              onMenu: (v) => onStyle('font-size', v),
            })}
          </span>
          {swatch('color', 'color', 'Text colour', bar)}
          {room >= 440 && (
            <span className="dz-fb-align">
              <Seg
                label="Text align"
                value={set('text-align')}
                ph={{ start: 'left', end: 'right' }[align] || align}
                options={[
                  { v: 'left', icon: 'txt-l', tip: 'Align left' },
                  { v: 'center', icon: 'txt-c', tip: 'Align centre' },
                  { v: 'right', icon: 'txt-r', tip: 'Align right' },
                ]}
                onChange={(v) => onStyle('text-align', v)}
              />
            </span>
          )}
          {sep}
          {btn('text', 'sliders', 'Text: font, size, spacing, case and colour')}
          {pop?.k === 'font' && (
            // The app's own fonts and the system's: a Google font would
            // need loading in its code.
            <FontPopover
              anchor={pop.at}
              current={fam}
              fonts={fonts}
              web={false}
              ownTitle="In this app"
              onClose={close}
              onPick={(n) => onStyle('font-family', fontStack(n))}
            />
          )}
          {pop?.k === 'color' && picker('color', 'Text colour', bar)}
        </>
      );
    } else if (image) {
      own = (
        <>
          {/* Another picture, from the library or the computer. */}
          {props.onReplace && (
            <button
              type="button"
              className="btn btn-sm btn-plain dz-fb-btn"
              onClick={props.onReplace}
            >
              <Icon name="image" />
              Replace
            </button>
          )}
          <span className="dz-fb-fit">
            <Seg
              label="Fit"
              value={set('object-fit')}
              ph={now('object-fit') || 'fill'}
              options={[
                { v: 'cover', label: 'Fill', tip: 'Fill: crop to cover' },
                { v: 'contain', label: 'Fit', tip: 'Fit: show it whole' },
              ]}
              onChange={(v) => onStyle('object-fit', v)}
            />
          </span>
          <span className="dz-fb-num">{radius}</span>
        </>
      );
    } else {
      const gap = /^column/.test(now('flex-direction'))
        ? 'row-gap'
        : 'column-gap';
      own = (
        <>
          {swatch('fill', 'background-color', 'Fill', bar)}
          <span className="dz-fb-num">{radius}</span>
          {flex &&
            !/space-(between|around|evenly)/.test(now('justify-content')) && (
              <span className="dz-fb-num">
                {field('gap', {
                  icon: gap === 'row-gap' ? 'gap-v' : 'gap-h',
                  tip: 'Gap between items',
                  min: 0,
                  value: set(gap) && now(gap),
                  ph: now(gap),
                })}
              </span>
            )}
          {pop?.k === 'fill' && picker('background-color', 'Fill', bar)}
        </>
      );
    }
    return (
      <>
        {own}
        {!texty && sep}
        {btn(
          'layout',
          'stack-v',
          flex
            ? 'Layout: direction, size, gap and alignment'
            : 'Layout: size, padding and margin',
        )}
        {btn(
          'style',
          'palette',
          'Style: fill, corners, border, opacity and shadow',
        )}
      </>
    );
  };
  // ReactInspector's sections, in the popovers from it.
  const sections = (k) =>
    k === 'text' ? (
      <TextSection rx={rx} />
    ) : k === 'layout' ? (
      <>
        <LayoutSection rx={rx} />
        <SpacingSection rx={rx} />
      </>
    ) : (
      <>
        <FillSection rx={rx} />
        <BorderSection rx={rx} />
        <EffectsSection rx={rx} />
      </>
    );
  return (
    <BarFrame {...props} tools={tools} sections={sections} labels={LABELS} />
  );
}

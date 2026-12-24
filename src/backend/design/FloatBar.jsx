import { Icon, useUI } from '../ui.jsx';
import { wordsMenu } from './quickWords.js';
import { gradientTextStyles, plainTextStyles } from './typeDetails.js';
import { fmtGradient, fmtNum } from './cssValues.js';
import {
  Field,
  PaintPopover,
  Popover,
  Seg,
  Select,
  paintCss,
} from './designFields.jsx';
import { BarFrame } from './BarFrame.jsx';
import {
  MIXED,
  useFields,
  TextFill,
  TextSection,
  LayoutSection,
  AppearanceSection,
  BackgroundSection,
  StrokeSection,
  EffectsSection,
  FontPopover,
  RegenPopover,
  WEIGHTS,
  SIZES,
  fontShown,
  textStyleOf,
  pickFont,
  px,
  PictureWindow,
  pictureFile,
  picturesCrop,
  textGradient,
  firstTextGradient,
  svgShapes,
  svgFields,
  attrOf,
} from './DesignInspector.jsx';
import { pictureAlt } from './regen.js';

/* The selection's options by it on the stage, as in Figma Make: the
   inspector's fields used most, in a bar over the layer (a text's font,
   weight, size, colour and alignment; a frame's fill, corners and gap; a
   picture's Replace, Regenerate and fit), the inspector's sections whole
   in popovers from it (Text, Layout, Style), and a line that asks the
   agent about the layer. It edits through the inspector's own api: each
   change is the inspector's, one undo step at the breakpoint shown. */

export default function FloatBar(props) {
  // An SVG's shapes (a file's, or an icon's in a page) have their own.
  return svgShapes(props.infos) ? (
    <SvgBar {...props} />
  ) : (
    <LayerBar {...props} />
  );
}

function LayerBar(props) {
  const { openMenu } = useUI();
  const { stage, infos, computed, api, vars, fonts } = props;
  const fields = useFields(props);
  const { ex, cv, bv, val, mixed, tone, paintOf, ov, f, texty, many } = fields;
  const info = infos[0];
  const image = infos.every((i) => i.tag === 'img');
  // On a narrow stage a text's font, weight and alignment are in its Text
  // popover only.
  const roomy = stage[0] >= 640;
  // And a picture's Replace, Regenerate and Edit are their icons alone.
  const worded = stage[0] >= 720;
  const flex = /flex|grid/.test(val('display'));
  const sec = { ...props, info, ex, cv, bv, val, f, mx: mixed, many, ov, tone };
  const radius = (() => {
    const rp = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].map(
      (c) => `border-${c}-radius`,
    );
    const vs = rp.map(ex);
    const same = !vs.some((v) => v === MIXED) && vs.every((v) => v === vs[0]);
    return (
      <Field
        icon="corner"
        tip="Corner radius"
        min={0}
        tone={tone}
        value={same ? vs[0] : ''}
        mixed={!same || rp.some((p) => mixed(p))}
        stepEach={(by, o) => api.stepEach(rp, by, { ...o, min: 0 })}
        ph={cv('border-top-left-radius')}
        onChange={(v, o) =>
          api.styles(Object.fromEntries(rp.map((p) => [p, v])), {
            ...o,
            merge: o?.merge && 'radius',
          })
        }
        onReset={() => api.styles(Object.fromEntries(rp.map((p) => [p, ''])))}
        vars={vars}
        varKind="radius"
        bound={bv('border-top-left-radius')}
        {...ov([...rp, 'border-radius'])}
      />
    );
  })();

  // The options, by what's selected, then its sections' buttons.
  const tools = ({ pop, toggle, close, btn, sep }) => {
    let own;
    if (texty) {
      const { famV, fam, famVar } = fontShown({ ex, cv, bv, mx: mixed }, vars);
      const fsize = ex('font-size');
      const color = paintOf('color');
      // Words filled with a gradient (typeDetails.js).
      const gradient = textGradient(ex);
      const align = mixed('text-align') ? null : ex('text-align') || null;
      const shownAlign = mixed('text-align')
        ? null
        : { start: 'left', end: 'right' }[cv('text-align')] || cv('text-align');
      own = (
        <>
          {roomy && (
            <span className="dz-fb-font">
              <button
                type="button"
                className={
                  'fz-field fz-select fz-font' + (famV ? ' ' + tone : '')
                }
                aria-label="Font"
                data-tip={famVar ? `Font, from ${famVar}` : 'Font'}
                onClick={toggle('font')}
              >
                {famVar && <Icon name="variable" className="i fz-sel-v" />}
                <span className="fz-sel" style={{ fontFamily: fam }}>
                  {mixed('font-family') ? 'Mixed' : fam || '—'}
                </span>
                <Icon name="chev-d" className="i fz-sel-i" />
              </button>
            </span>
          )}
          {roomy && (
            <span className="dz-fb-weight">
              <Select
                tip="Weight"
                options={WEIGHTS}
                value={mixed('font-weight') ? null : ex('font-weight') || null}
                ph={cv('font-weight')}
                display={mixed('font-weight') ? 'Mixed' : undefined}
                onChange={(v) => api.style('font-weight', v)}
              />
            </span>
          )}
          <span className="dz-fb-num dz-fb-size">
            <Field
              prefix={null}
              icon="type"
              tip="Font size"
              tone={tone}
              value={fsize === MIXED ? '' : fsize}
              mixed={mixed('font-size')}
              stepEach={(by, o) =>
                api.stepEach(['font-size'], by, { ...o, min: 1 })
              }
              ph={cv('font-size')}
              onChange={(v, o) =>
                api.style('font-size', v, {
                  ...o,
                  merge: o?.merge && 'font-size',
                })
              }
              onReset={() => api.style('font-size', '')}
              vars={vars}
              varKind="size"
              // (A text style's size reads as its number, as in the
              // inspector, where the style is named.)
              bound={
                textStyleOf({ bv, mx: mixed }, vars) ? null : bv('font-size')
              }
              {...ov(['font-size', 'font'])}
              menu={SIZES.map((s) => ({
                label: String(s),
                v: s + 'px',
                on: px(val('font-size')) === s,
              }))}
              onMenu={(v) => api.style('font-size', v)}
            />
          </span>
          <button
            type="button"
            className={'dz-fb-swatch' + (pop?.k === 'color' ? ' on' : '')}
            aria-label="Text colour"
            data-tip="Text colour"
            onClick={toggle('color')}
          >
            <span
              className="fz-swatch"
              style={{
                '--p': gradient
                  ? paintCss(gradient, vars)
                  : mixed('color')
                    ? 'var(--surface-3)'
                    : paintCss({ type: 'solid', color }, vars),
              }}
            />
          </button>
          {roomy && (
            <span className="dz-fb-align">
              <Seg
                label="Text align"
                value={align}
                ph={shownAlign}
                options={[
                  { v: 'left', icon: 'txt-l', tip: 'Align left' },
                  { v: 'center', icon: 'txt-c', tip: 'Align centre' },
                  { v: 'right', icon: 'txt-r', tip: 'Align right' },
                ]}
                onChange={(v) => api.style('text-align', v)}
              />
            </span>
          )}
          {sep}
          {btn('text', 'sliders', 'Text: styles, spacing, case and colour')}
          {pop?.k === 'font' && (
            <FontPopover
              anchor={pop.at}
              current={fam}
              fonts={fonts}
              onClose={close}
              onPick={(n, src) => pickFont(api, n, src)}
            />
          )}
          {pop?.k === 'color' && (
            <PaintPopover
              anchor={pop.at}
              paint={gradient || { type: 'solid', color }}
              kinds={['solid', 'linear', 'radial']}
              vars={vars}
              title="Text colour"
              onVar={api.page?.setVar}
              onChange={(p, o) =>
                p && p.type !== 'solid'
                  ? api.styles(
                      gradientTextStyles(
                        fmtGradient(gradient ? p : firstTextGradient(p, vars)),
                      ),
                      { ...o, merge: o?.merge && 'text-fill' },
                    )
                  : gradient
                    ? api.styles(plainTextStyles(p?.color || ''), {
                        ...o,
                        merge: o?.merge && 'text-fill',
                      })
                    : api.style('color', p?.color || '', {
                        ...o,
                        merge: o?.merge && 'color',
                      })
              }
              onClose={close}
            />
          )}
          {!many && api.rewrite && api.canRewrite?.(info) && (
            <button
              type="button"
              className="btn btn-sm btn-plain dz-fb-btn is-icon"
              disabled={api.wording}
              aria-label="Rewrite"
              data-tip="Rewrite"
              onClick={(e) =>
                openMenu(e.currentTarget, wordsMenu(), (way) =>
                  api.rewrite(way),
                )
              }
            >
              {api.wording ? <span className="spin" /> : <Icon name="wand" />}
            </button>
          )}
        </>
      );
    } else if (image) {
      const making = !many && api.regenerating?.(info.id);
      const fit = mixed('object-fit') ? null : ex('object-fit') || null;
      own = (
        <>
          {!many && (
            <button
              type="button"
              className={
                'btn btn-sm btn-plain dz-fb-btn' + (worded ? '' : ' is-icon')
              }
              aria-label="Replace"
              data-tip={
                worded
                  ? 'Another picture, from your library or computer'
                  : 'Replace'
              }
              onClick={() =>
                api.pickImage((s, a) =>
                  api.attrs({ src: s, srcset: null, ...pictureAlt(a) }),
                )
              }
            >
              <Icon name="image" />
              {worded && 'Replace'}
            </button>
          )}
          {!many && api.regenerate && (
            <button
              type="button"
              className={
                'btn btn-sm btn-plain dz-fb-btn' +
                (worded ? '' : ' is-icon') +
                (pop?.k === 'regen' ? ' on' : '')
              }
              disabled={!!making}
              aria-label="Regenerate"
              data-tip={
                making
                  ? `${making.model} is making a new one`
                  : worded
                    ? 'Make a new picture with AI, from what it shows'
                    : 'Regenerate'
              }
              onClick={toggle('regen')}
            >
              {making ? <span className="spin" /> : <Icon name="wand" />}
              {worded && (making ? 'Making…' : 'Regenerate')}
            </button>
          )}
          {!many && !making && api.editPicture && pictureFile(info) && (
            <button
              type="button"
              className={
                'btn btn-sm btn-plain dz-fb-btn' + (worded ? '' : ' is-icon')
              }
              aria-label="Edit"
              aria-haspopup="menu"
              data-tip={worded ? undefined : 'Edit'}
              onClick={(e) => api.editPicture(e.currentTarget)}
            >
              <Icon name="brush" />
              {worded && 'Edit'}
            </button>
          )}
          {!many && sep}
          <span className="dz-fb-fit">
            <Seg
              label="Fit"
              value={fit}
              ph={cv('object-fit') || 'fill'}
              options={[
                { v: 'cover', label: 'Fill', tip: 'Fill: crop to cover' },
                { v: 'contain', label: 'Fit', tip: 'Fit: show it whole' },
              ]}
              onChange={(v) => api.style('object-fit', v)}
            />
          </span>
          {!many && picturesCrop(computed) && (
            <button
              type="button"
              className={
                'btn btn-sm btn-plain dz-fb-btn is-icon' +
                (pop?.k === 'place' ? ' on' : '')
              }
              aria-label="Focal point"
              data-tip="Focal point"
              onClick={toggle('place')}
            >
              <Icon name="focal-point" />
            </button>
          )}
          <span className="dz-fb-num">{radius}</span>
          {pop?.k === 'regen' && (
            <RegenPopover
              anchor={pop.at}
              info={info}
              computed={computed}
              api={api}
              onClose={close}
            />
          )}
          {pop?.k === 'place' && (
            <Popover
              anchor={pop.at}
              title="Focal point"
              onClose={close}
              width={280}
            >
              <PictureWindow
                src={
                  /^(https?:|blob:|data:image\/)/.test(computed?.src || '')
                    ? computed.src
                    : ''
                }
                computed={computed}
                onChange={(v, o) =>
                  api.style('object-position', v, {
                    ...o,
                    merge: o?.merge && 'object-position',
                  })
                }
              />
            </Popover>
          )}
        </>
      );
    } else {
      const img = val('background-image');
      const fill =
        img && img !== 'none'
          ? img.split(/,(?![^(]*\))/)[0]
          : paintCss(
              { type: 'solid', color: paintOf('background-color') },
              vars,
            );
      const dir = /^column/.test(val('flex-direction')) ? 'column' : 'row';
      const gap = ex(dir === 'column' ? 'row-gap' : 'column-gap');
      own = (
        <>
          <button
            type="button"
            className={'dz-fb-swatch' + (pop?.k === 'fill' ? ' on' : '')}
            aria-label="Fill"
            data-tip="Fill"
            onClick={toggle('fill')}
          >
            <span
              className="fz-swatch"
              style={{
                '--p':
                  mixed('background-color') || mixed('background-image')
                    ? 'var(--surface-3)'
                    : fill,
              }}
            />
          </button>
          <span className="dz-fb-num">{radius}</span>
          {flex &&
            !/space-(between|around|evenly)/.test(val('justify-content')) && (
              <span className="dz-fb-num">
                <Field
                  icon={dir === 'column' ? 'gap-v' : 'gap-h'}
                  tip="Gap between items"
                  tone={tone}
                  value={gap === MIXED ? '' : gap}
                  mixed={gap === MIXED}
                  ph={cv(dir === 'column' ? 'row-gap' : 'column-gap')}
                  onChange={(v, o) =>
                    api.styles(
                      { 'row-gap': v, 'column-gap': v },
                      { ...o, merge: o?.merge && 'gap' },
                    )
                  }
                  onReset={() =>
                    api.styles({ 'row-gap': '', 'column-gap': '' })
                  }
                  vars={vars}
                  varKind="space"
                  bound={bv(dir === 'column' ? 'row-gap' : 'column-gap')}
                  {...ov(['row-gap', 'column-gap', 'gap'])}
                />
              </span>
            )}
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
            ? 'Auto layout: size, gap, padding and alignment'
            : 'Layout: size, padding and auto layout',
        )}
        {btn(
          'style',
          'palette',
          'Style: opacity, corners, fill, stroke and effects',
        )}
      </>
    );
  };
  // The inspector's sections, in the popovers from it.
  const sections = (k) =>
    k === 'text' ? (
      <>
        <TextSection {...sec} />
        <TextFill {...fields} api={api} vars={vars} />
      </>
    ) : k === 'layout' ? (
      <LayoutSection {...sec} />
    ) : k === 'fill' ? (
      <BackgroundSection {...sec} title="Fill" />
    ) : (
      <>
        <AppearanceSection {...sec} />
        <BackgroundSection {...sec} title={texty ? 'Background' : 'Fill'} />
        <StrokeSection {...sec} />
        <EffectsSection {...sec} texty={texty} />
      </>
    );
  return (
    <BarFrame {...props} tools={tools} sections={sections} labels={LABELS} />
  );
}

const LABELS = { text: 'Text', layout: 'Layout', style: 'Style', fill: 'Fill' };

/* An SVG shape's options, as the SVG inspector has them (DesignInspector.jsx
   svgFields): its fill and stroke, the stroke's weight, its opacity and a
   rectangle's corners. The rest is in the inspector (the ⋯ menu shows it). */
function SvgBar(props) {
  const { infos, api, vars } = props;
  const { paint, cv, setPaint, fillP, strokeP } = svgFields(props);
  const many = infos.length > 1;
  const rect = !many && infos[0].tag.toLowerCase() === 'rect';
  const opacity = paint('opacity');
  const width = paint('stroke-width');
  // A paint's swatch: none crossed out, a stroke as a ring of its paint.
  const swatch = (p, mixed, ring) => (
    <span
      className={
        'fz-swatch' +
        (ring ? ' dz-fb-ring' : '') +
        (!p && !mixed ? ' dz-fb-none' : '')
      }
      style={{
        '--p': mixed
          ? 'var(--surface-3)'
          : p && p.type !== 'custom'
            ? paintCss(p, vars)
            : p?.css || 'transparent',
      }}
    />
  );
  const tools = ({ pop, toggle, close, sep }) => (
    <>
      <button
        type="button"
        className={'dz-fb-swatch' + (pop?.k === 'fill' ? ' on' : '')}
        aria-label="Fill"
        data-tip="Fill"
        onClick={toggle('fill')}
      >
        {swatch(fillP, paint('fill') === MIXED, false)}
      </button>
      <button
        type="button"
        className={'dz-fb-swatch' + (pop?.k === 'stroke' ? ' on' : '')}
        aria-label="Stroke"
        data-tip="Stroke"
        onClick={toggle('stroke')}
      >
        {swatch(strokeP, paint('stroke') === MIXED, true)}
      </button>
      {strokeP && (
        <span className="dz-fb-num">
          <Field
            icon="stroke-w"
            tip="Stroke weight"
            unit=""
            min={0}
            value={width === MIXED ? '' : width}
            mixed={width === MIXED}
            ph={String(parseFloat(cv('stroke-width')) || 1)}
            onChange={(v, o) =>
              api.paint('stroke-width', v, { ...o, merge: o?.merge && 'sw' })
            }
          />
        </span>
      )}
      {sep}
      <span className="dz-fb-num dz-fb-pct">
        <Field
          icon="droplet"
          tip="Opacity"
          numeric
          unit=""
          suffix="%"
          min={0}
          max={100}
          value={
            opacity && opacity !== MIXED
              ? fmtNum(parseFloat(opacity) * 100)
              : ''
          }
          mixed={opacity === MIXED}
          ph={fmtNum(parseFloat(cv('opacity') || '1') * 100)}
          onChange={(v, o) =>
            api.paint(
              'opacity',
              v === '' ? '' : fmtNum(parseFloat(v) / 100, 3),
              { ...o, merge: o?.merge && 'op' },
            )
          }
        />
      </span>
      {rect && (
        <span className="dz-fb-num">
          <Field
            icon="corner"
            tip="Corner radius"
            unit=""
            min={0}
            value={attrOf(infos[0], 'rx') || ''}
            ph="0"
            onChange={(v, o) => api.attrs({ rx: v || null, ry: v || null }, o)}
          />
        </span>
      )}
      {(pop?.k === 'fill' || pop?.k === 'stroke') && (
        <PaintPopover
          anchor={pop.at}
          paint={
            (pop.k === 'fill' ? fillP : strokeP)?.type === 'custom'
              ? null
              : (pop.k === 'fill' ? fillP : strokeP) || {
                  type: 'solid',
                  color: pop.k === 'fill' ? '#D9D9D9' : '#000000',
                }
          }
          kinds={['solid', 'linear', 'radial']}
          vars={vars}
          title={pop.k === 'fill' ? 'Fill' : 'Stroke'}
          onVar={api.page?.setVar}
          onChange={(p, o) =>
            setPaint(pop.k)(p, { ...o, merge: o?.merge && pop.k })
          }
          onClose={close}
        />
      )}
    </>
  );
  return (
    <BarFrame {...props} tools={tools} sections={() => null} labels={{}} />
  );
}

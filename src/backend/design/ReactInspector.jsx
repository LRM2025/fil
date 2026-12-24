import { Icon } from '../ui.jsx';
import {
  Section,
  Field,
  TextField,
  Seg,
  Select,
  ColorRow,
  Label,
} from './designFields.jsx';
import { parseSides, fmtSides } from './cssValues.js';
import {
  useFields,
  TextFill,
  AccessSection,
  PositionSection,
  LayoutSection as PageLayout,
  AppearanceSection,
  TextSection as PageText,
  BackgroundSection,
  StrokeSection,
  EffectsSection as PageEffects,
  ContentSection,
  ShaderSection,
  MotionSection,
  LibraryRow,
} from './DesignInspector.jsx';

/* The Design tab's inspector for a React app: the element selected in the
   running app (reactFrame.js describes it), its content and its styles,
   in the page editor's own sections (DesignInspector.jsx: Position, Auto
   layout, Appearance, Text, Fill, Stroke, Effects, Motion, and an image's,
   a link's, a video's or a field's), given the element as the page editor
   reads a layer (pageProps). Each change is written into the app's code
   where a person would write it (ReactEditor's designStyles): the rule
   that styles the element, its own class's rule, or its inline style; at
   Tablet or Phone, a rule for that width. A value the code sets reads in
   full; one the browser works out reads grey. The smaller sections below
   are the floating bar's popovers (ReactFloatBar.jsx). */

const SIDES = {
  padding: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
  margin: ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'],
};
// The longhands a shorthand the inspector writes takes the place of.
export const LONGHANDS = {
  ...SIDES,
  'border-radius': [
    'border-top-left-radius',
    'border-top-right-radius',
    'border-bottom-right-radius',
    'border-bottom-left-radius',
  ],
  'border-width': [
    'border-top-width',
    'border-right-width',
    'border-bottom-width',
    'border-left-width',
  ],
  'border-style': [
    'border-top-style',
    'border-right-style',
    'border-bottom-style',
    'border-left-style',
  ],
  'border-color': [
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
  ],
  gap: ['row-gap', 'column-gap'],
};
export const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900].map(
  (w) => ({
    v: String(w),
    label: `${w} · ${{ 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' }[w]}`,
  }),
);
const short = (s) => String(s || '').replace(/^src\//, '');

// Elements that hold words, as the page editor reads a text layer.
const TEXTY =
  /^(h[1-6]|p|span|a|li|label|strong|em|b|i|small|blockquote|figcaption|button|cite|q|code|dt|dd|th|td|legend|summary)$/;
/** The element as the page editor's sections read a layer: its values as
    the code sets them (`inline`, what ex reads), as they are (computed),
    the variables they're set from, where it is and how its parent lays it
    out, and its attributes as written (`attrs`, jsxSource's attrsOf). */
export function pageProps(info, attrs = []) {
  const st = info.styles || {};
  const inline = {},
    bound = {};
  // (A shorthand's variable is the value it gives: border: 1px solid
  // var(--line) gives its colours var(--line).)
  for (const [p, f] of Object.entries(info.from || {}))
    if (f) inline[p] = f.bind ? `var(${f.bind})` : f.value || st[p] || '';
  for (const [p, v] of Object.entries(inline)) {
    const m = /^var\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)$/.exec(v);
    if (m) bound[p] = m[1];
  }
  return {
    infos: [
      {
        id: `${info.src}#${info.idx || 0}`,
        tag: info.tag,
        svg: info.svg,
        text: info.text != null || TEXTY.test(info.tag),
        root: !info.parents?.length,
        inline,
        dclass: null,
        attrs,
      },
    ],
    computed: {
      values: st,
      bound,
      rect: info.rect,
      prect: info.prect,
      origin: info.origin,
      parent: info.parent,
      natural: info.natural,
      src: info.shown,
      text: info.text,
      behind: info.behind,
    },
    doc: { sheet: {}, kind: 'html' },
    bp: 'base',
  };
}
// Where a rule for a width applies, in words.
const atWidth = (ctx) =>
  /max-width:\s*809px/.test(ctx)
    ? 'on phones'
    : /max-width:\s*1199px/.test(ctx)
      ? 'at Tablet and below'
      : `at ${ctx.replace(/^@media\s*/i, '')} only`;

export default function ReactInspector({
  info,
  comp = null,
  target,
  own,
  data,
  vars = [],
  fonts = [],
  attrs = [],
  api,
  library,
  onStyle,
  onText,
  onDataText,
  onSelect,
  onCode,
  onData,
}) {
  if (!info)
    return (
      <div className="fz-empty">
        <Icon name="pointer" />
        <b>Nothing selected</b>
        <p>
          Click anything in the app to change it. Changes are written into its
          code.
        </p>
        <p className="fz-keys">
          <kbd>Click</kbd> select <kbd>Double-click</kbd> type <kbd>Esc</kbd>{' '}
          parent <kbd>?</kbd> all keys
        </p>
      </div>
    );
  const rx = rxFields({ info, vars, onStyle });
  const cls = info.cls ? '.' + info.cls.split(/\s+/)[0] : '';
  return (
    <>
      <header className="fz-head">
        <span className="fz-kind">
          <Icon
            name={
              info.svg
                ? 'pen-tool'
                : /^(img|picture|video)$/.test(info.tag)
                  ? 'image'
                  : /^(h\d|p|span|a|li|strong|em|b|label)$/.test(info.tag)
                    ? 'type'
                    : 'frame'
            }
          />
        </span>
        <div className="fz-who">
          <b className="lv-ellipsis">
            {info.tag}
            {cls}
          </b>
          <small>
            {info.count > 1 ? `${info.count} like it on this page · ` : ''}
            {info.w} × {info.h}
          </small>
        </div>
        <button
          type="button"
          className="fz-ib"
          aria-label="Show in code"
          data-tip="Show where it’s written"
          onClick={onCode}
        >
          <Icon name="code" />
        </button>
      </header>
      {info.parents?.length > 0 && (
        <nav className="dz-rx-crumbs" aria-label="Its parents">
          {[...info.parents]
            .slice(0, 4)
            .reverse()
            .map((p) => (
              <button
                key={p.src}
                type="button"
                onClick={() => onSelect(p.src)}
                data-tip={`Select ${p.tag}${p.cls ? '.' + p.cls : ''}`}
              >
                {p.tag}
                {p.cls && <small>.{p.cls}</small>}
              </button>
            ))}
          <span aria-current="true">{info.tag}</span>
        </nav>
      )}
      {comp && <ComponentSection c={comp} />}
      {target && (
        <p className="dz-rx-target">
          <Icon name={target.inline ? 'code' : 'palette'} />
          <span>
            {target.inline ? (
              <>
                Styles go in its <code>style</code>, in {short(target.module)}
              </>
            ) : (
              <>
                Styles go to <code>{target.selector}</code> in{' '}
                {short(target.module)}
                {target.context?.length
                  ? `, ${atWidth(target.context.join(' '))}`
                  : ''}
                {target.count > 1 ? `, on ${target.count} elements` : ''}
              </>
            )}
          </span>
        </p>
      )}
      {(own != null || info.text != null) && (
        <Section title="Content">
          {own != null ? (
            <TextField
              area
              rows={2}
              tip="Its text"
              value={own}
              onChange={(t) => onText(t)}
              col="all"
            />
          ) : data?.length === 1 && onDataText ? (
            // From one place in the data: changed there, wherever it shows.
            <>
              <TextField
                area
                rows={2}
                tip="Its text"
                value={info.text || ''}
                onChange={(t) => onDataText(data[0], t)}
                col="all"
              />
              <p className="fz-note" style={{ gridColumn: '1 / -1' }}>
                From the data: <code>{data[0]}</code>. A change here changes it
                there, and everywhere it shows.
              </p>
              {onData && (
                <button
                  type="button"
                  className="btn btn-sm fz-wide"
                  onClick={onData}
                >
                  <Icon name="database" />
                  Edit in data
                </button>
              )}
            </>
          ) : (
            <>
              <Label tone="soft">
                {data?.length ? (
                  <>
                    From the data: <code>{data[0]}</code>
                  </>
                ) : (
                  'Worked out by its code, so it’s changed there.'
                )}
              </Label>
              {data?.length > 0 && onData && (
                <button
                  type="button"
                  className="btn btn-sm fz-wide"
                  onClick={onData}
                >
                  <Icon name="database" />
                  Edit in data
                </button>
              )}
            </>
          )}
        </Section>
      )}
      {info.svg || !api ? (
        <>
          <LayoutSection rx={rx} />
          <SpacingSection rx={rx} />
          {!info.svg && <TextSection rx={rx} />}
          <FillSection rx={rx} />
          <BorderSection rx={rx} />
          <EffectsSection rx={rx} />
        </>
      ) : (
        <PageSections
          info={info}
          attrs={attrs}
          api={api}
          vars={vars}
          fonts={fonts}
          library={library}
        />
      )}
    </>
  );
}

/** The component selected (or the one the selection is inside), as the
    page editor shows an instance: its name, where it's defined, and, for
    the component itself, the text it holds and the props it's given where
    it's used, each a field written into that JSX (`c`, ReactEditor's
    compPanel). A prop worked out by code reads as its code. */
function ComponentSection({ c }) {
  return (
    <Section title="Component">
      <div className="fz-comp is-inst" style={{ gridColumn: '1 / -1' }}>
        <Icon name="component" />
        <span>
          <b>{c.name}</b>
          <small>
            {!c.root
              ? c.count > 1
                ? `Inside it: a change here changes all ${c.count}`
                : 'Inside it'
              : c.where
                ? `Its props in ${short(c.where)}`
                : 'Instance'}
          </small>
        </span>
        {!c.root ? (
          <button
            type="button"
            className="btn btn-sm btn-plain"
            onClick={c.onSelect}
          >
            Select
          </button>
        ) : (
          c.onMain && (
            <button
              type="button"
              className="fz-ib"
              aria-label="Show where it’s defined"
              data-tip="Show where it’s defined"
              onClick={c.onMain}
            >
              <Icon name="arrow-r" />
            </button>
          )
        )}
      </div>
      {c.library && <LibraryRow lib={c.library} here="app" />}
      {c.root && (c.text != null || c.props.length > 0) && (
        <div className="fz-props" style={{ gridColumn: '1 / -1' }}>
          {c.text != null && (
            <div className="fz-prow">
              <span className="fz-prow-l">Text</span>
              <TextField
                col={null}
                value={c.text}
                tip="Its text"
                onChange={(v) => c.onText(v)}
              />
            </div>
          )}
          {c.props.map((p) => (
            <PropRow key={p.name} p={p} c={c} />
          ))}
        </div>
      )}
      {c.root && c.props.some((p) => p.kind === 'data') && (
        <p className="fz-note" style={{ gridColumn: '1 / -1' }}>
          Fields from the data change there, wherever they show.
          {c.onData && (
            <>
              {' '}
              <button type="button" className="fz-link" onClick={c.onData}>
                Edit in data
              </button>
            </>
          )}
        </p>
      )}
      {c.root && c.props.some((p) => p.kind === 'code') && (
        <p className="fz-note" style={{ gridColumn: '1 / -1' }}>
          Those marked code are worked out by its code, so they’re changed
          there.
        </p>
      )}
      {c.root && (c.list || c.spread) && (
        <p className="fz-note" style={{ gridColumn: '1 / -1' }}>
          {c.list
            ? 'It’s repeated for each item of a list, so what’s set here is set on every one'
            : 'Some of its props come from its code'}
          {c.list && c.spread
            ? ', over what its code gives it.'
            : c.spread
              ? ' ({…}); what’s set here wins.'
              : '.'}
        </p>
      )}
      {c.root && !c.written && (
        <p className="fz-note" style={{ gridColumn: '1 / -1' }}>
          Fil can’t tell where this one is used in the code, so its props are
          changed there.
        </p>
      )}
      {c.root && c.written && c.text == null && !c.props.length && (
        <p className="fz-note" style={{ gridColumn: '1 / -1' }}>
          It takes no props.
        </p>
      )}
    </Section>
  );
}
/** One of an instance's props: a field for its text or number, a switch for
    yes or no, a line each for a list, a field each for an object's fields
    (written in the JSX, or in the data when it comes from there), or its
    code when that works it out. One given here that it has a default for
    can go back to it. */
function PropRow({ p, c }) {
  if (p.kind === 'object' || p.kind === 'data')
    return (
      <>
        <div className="fz-prow">
          <span className="fz-prow-l" title={p.name}>
            {p.name}
          </span>
          <span className="fz-prow-code">
            {p.kind === 'data' ? (
              <>
                <Icon name="database" />
                <span>{p.at}</span>
              </>
            ) : (
              <span>{`{ ${p.fields.length} ${p.fields.length === 1 ? 'field' : 'fields'} }`}</span>
            )}
          </span>
        </div>
        {p.fields.map((f) => (
          <div key={f.key} className="fz-prow fz-prow-sub">
            <span className="fz-prow-l" title={`${p.name}.${f.key}`}>
              {f.key}
            </span>
            {f.kind === 'code' ? (
              <span
                className="fz-prow-code"
                aria-label={`${f.key}: worked out by its code, ${f.code}`}
              >
                <Icon name="code" />
                <span>{f.code}</span>
              </span>
            ) : f.kind === 'yes' ? (
              <button
                type="button"
                role="switch"
                aria-checked={!!f.value}
                aria-label={f.key}
                className={'dz-switch' + (f.value ? ' on' : '')}
                onClick={() => c.onField(p, f.key, !f.value)}
              >
                <i />
              </button>
            ) : (
              <TextField
                col={null}
                value={String(f.value ?? '')}
                tip={f.key}
                onChange={(v) =>
                  c.onField(
                    p,
                    f.key,
                    f.kind === 'number' &&
                      v.trim() !== '' &&
                      Number.isFinite(Number(v))
                      ? Number(v)
                      : v,
                  )
                }
              />
            )}
          </div>
        ))}
      </>
    );
  if (p.kind === 'list')
    return (
      <div className="fz-prow fz-prow-list">
        <span className="fz-prow-l" title={p.name}>
          {p.name}
        </span>
        <TextField
          area
          rows={Math.min(5, Math.max(2, p.value.length))}
          col={null}
          value={p.value.join('\n')}
          tip={p.name}
          // A line each; a list of numbers stays one.
          onChange={(v) => {
            const lines = v
              .split('\n')
              .map((x) => x.trim())
              .filter(Boolean);
            c.onProp(
              p.name,
              p.value.every((x) => typeof x === 'number') &&
                lines.every((x) => Number.isFinite(Number(x)))
                ? lines.map(Number)
                : lines,
            );
          }}
        />
      </div>
    );
  // Grey, what it is when it isn't set here: as the app has it, else its
  // default.
  const def =
    p.now != null && typeof p.now !== 'object'
      ? String(p.now)
      : p.def
        ? p.def.kind === 'code'
          ? p.def.code
          : String(p.def.value)
        : '';
  const reset =
    p.given && p.def ? (
      <button
        type="button"
        className="fz-ov is-inline"
        aria-label={`${p.name}: set here. Back to its default`}
        data-tip="Use default"
        onClick={() => c.onProp(p.name, null)}
      />
    ) : null;
  // What's typed: a number stays one; nothing is its default again.
  const typed = (v) =>
    v === ''
      ? p.def
        ? null
        : ''
      : p.kind === 'number' && v.trim() !== '' && Number.isFinite(Number(v))
        ? Number(v)
        : v;
  return (
    <div className={'fz-prow' + (p.given ? ' is-over' : '')}>
      <span className="fz-prow-l" title={p.name}>
        {reset}
        {p.name}
      </span>
      {p.kind === 'code' ? (
        // What it is as the app runs, else what's written.
        <span
          className="fz-prow-code"
          aria-label={`${p.name}: worked out by its code, ${p.code}`}
        >
          <Icon name="code" />
          <span>
            {p.now != null && typeof p.now !== 'object'
              ? String(p.now)
              : p.code}
          </span>
        </span>
      ) : p.kind === 'yes' ? (
        <button
          type="button"
          role="switch"
          aria-checked={!!p.value}
          aria-label={p.name}
          className={'dz-switch' + (p.value ? ' on' : '')}
          onClick={() => c.onProp(p.name, !p.value)}
        >
          <i />
        </button>
      ) : (
        <TextField
          col={null}
          value={p.given ? String(p.value) : ''}
          ph={def}
          tip={p.name}
          onChange={(v) => c.onProp(p.name, typed(v))}
        />
      )}
    </div>
  );
}

/** The page editor's sections, on the element. */
function PageSections({ info, attrs, api, vars, fonts, library }) {
  const props = { ...pageProps(info, attrs), api, vars, fonts, library };
  const fields = useFields(props);
  const { ex, cv, bv, val, mixed, tone, ov, f, texty } = fields;
  const layer = props.infos[0];
  return (
    <>
      {!layer.root && (
        <PositionSection
          {...props}
          info={layer}
          ex={ex}
          cv={cv}
          val={val}
          f={f}
          many={false}
        />
      )}
      <PageLayout
        {...props}
        info={layer}
        ex={ex}
        cv={cv}
        bv={bv}
        val={val}
        f={f}
        mx={mixed}
        many={false}
        ov={ov}
      />
      <AppearanceSection
        {...props}
        info={layer}
        ex={ex}
        cv={cv}
        bv={bv}
        val={val}
        f={f}
        mx={mixed}
        ov={ov}
      />
      {texty && (
        <PageText
          {...props}
          info={layer}
          ex={ex}
          cv={cv}
          bv={bv}
          val={val}
          f={f}
          mx={mixed}
          ov={ov}
        />
      )}
      {texty && (
        <TextFill {...fields} api={api} vars={vars} computed={props.computed} />
      )}
      {!(texty && ex('background-clip') === 'text') && (
        <BackgroundSection
          {...props}
          title={texty ? 'Background' : 'Fill'}
          ex={ex}
          cv={cv}
          bv={bv}
          mx={mixed}
          tone={tone}
          ov={ov}
        />
      )}
      <StrokeSection
        {...props}
        ex={ex}
        cv={cv}
        bv={bv}
        val={val}
        f={f}
        tone={tone}
      />
      {api.shader &&
        !texty &&
        !/^(img|video|svg|iframe|canvas|input|textarea|select|hr|br)$/.test(
          layer.tag || '',
        ) && <ShaderSection infos={props.infos} api={api} vars={props.vars} />}
      <PageEffects {...props} ex={ex} cv={cv} texty={texty} tone={tone} />
      {/* Its motion: attributes in its JSX, played in View and in the
          downloaded app (motion.js). */}
      {!layer.root && (
        <MotionSection infos={props.infos} api={api} bp="base" words />
      )}
      {!layer.root && <AccessSection key={layer.id} info={layer} api={api} />}
      <ContentSection
        info={layer}
        computed={props.computed}
        api={api}
        library={library}
      />
    </>
  );
}

/** An element's fields, as the inspector and the floating bar read and
    write them: what the code sets for property `p` (`set`: its rule's
    value, or the inline one, else null), what it is (`now`), a field, a
    padding or margin, a colour, and the variables a colour can be. */
export function rxFields({ info, vars = [], onStyle }) {
  const st = info.styles || {};
  const from = info.from || {};
  const set = (p) => (from[p] ? from[p].value || st[p] : null);
  const now = (p) => st[p] || '';
  const field = (p, props = {}) => (
    <Field
      value={set(p)}
      ph={now(p)}
      onChange={(v, o) => onStyle(p, v, o)}
      onReset={() => onStyle(p, null)}
      {...props}
    />
  );
  const sides = (k) => {
    const list = SIDES[k];
    const own = list.some((p) => from[p]);
    const v = fmtSides(list.map((p) => now(p) || '0px'));
    return (
      <TextField
        icon={k === 'padding' ? 'pad-h' : 'mar-h'}
        tip={
          k === 'padding'
            ? 'Padding: top right bottom left'
            : 'Margin: top right bottom left'
        }
        mono
        value={own ? v : ''}
        ph={v}
        onChange={(t) =>
          onStyle(k, parseSides(t) ? fmtSides(parseSides(t)) : t.trim() || null)
        }
      />
    );
  };
  // A variable the app defines itself (not in its design system) shows
  // the colour it gives here.
  const varsFor = (p) => {
    const name = /var\(\s*(--[\w-]+)/.exec(set(p) || '')?.[1];
    return name && now(p) && !vars.some((x) => x.name === name)
      ? [...vars, { name, value: now(p), type: 'color' }]
      : vars;
  };
  // A colour, read from `p` and written as `as` (a shorthand): what the
  // code sets, else what it is now.
  const colour = (p, tip, as = p) => {
    const v = set(p) || '';
    return (
      <ColorRow
        value={v}
        now={now(p)}
        vars={varsFor(p)}
        tip={tip}
        onChange={(c, o) => onStyle(as, c || null, o)}
        onRemove={v ? () => onStyle(as, null) : undefined}
      />
    );
  };
  return {
    info,
    set,
    now,
    field,
    sides,
    colour,
    varsFor,
    onStyle,
    flex: /flex|grid/.test(now('display')),
  };
}

export function LayoutSection({ rx }) {
  const { set, now, field, flex, onStyle } = rx;
  return (
    <Section title="Layout">
      <Select
        tip="Display"
        icon="frame"
        value={set('display')}
        ph={now('display')}
        options={[
          'block',
          'flex',
          'grid',
          'inline',
          'inline-block',
          'inline-flex',
          'none',
        ].map((v) => ({
          v,
          label: v === 'none' ? 'Hidden' : v[0].toUpperCase() + v.slice(1),
        }))}
        onChange={(v) => onStyle('display', v)}
      />
      {flex && (
        <Seg
          label="Direction"
          value={set('flex-direction')}
          ph={now('flex-direction')}
          options={[
            { v: 'row', icon: 'arrow-r', tip: 'In a row' },
            { v: 'column', icon: 'arrow-d', tip: 'In a column' },
          ]}
          onChange={(v) => onStyle('flex-direction', v)}
        />
      )}
      {field('width', { prefix: 'W', tip: 'Width', col: 'a' })}
      {field('height', { prefix: 'H', tip: 'Height', col: 'b' })}
      {field('max-width', { prefix: 'Max', tip: 'Most width', col: 'a' })}
      {flex &&
        field('gap', {
          icon: 'gap-h',
          tip: 'Gap between its children',
          col: 'b',
          value: set('row-gap') && now('row-gap'),
          ph: now('row-gap'),
        })}
      {flex && (
        <Select
          tip="Align"
          col="a"
          value={set('align-items')}
          ph={now('align-items')}
          options={[
            'stretch',
            'flex-start',
            'center',
            'flex-end',
            'baseline',
          ].map((v) => ({
            v,
            label: v.replace('flex-', '').replace(/^./, (c) => c.toUpperCase()),
          }))}
          onChange={(v) => onStyle('align-items', v)}
        />
      )}
      {flex && (
        <Select
          tip="Justify"
          col="b"
          value={set('justify-content')}
          ph={now('justify-content')}
          options={[
            'flex-start',
            'center',
            'flex-end',
            'space-between',
            'space-around',
          ].map((v) => ({
            v,
            label: v
              .replace('flex-', '')
              .replace(/-/g, ' ')
              .replace(/^./, (c) => c.toUpperCase()),
          }))}
          onChange={(v) => onStyle('justify-content', v)}
        />
      )}
    </Section>
  );
}

export function SpacingSection({ rx }) {
  return (
    <Section title="Spacing">
      {rx.sides('padding')}
      {rx.sides('margin')}
    </Section>
  );
}

export function TextSection({ rx }) {
  const { set, now, field, colour, onStyle } = rx;
  return (
    <Section title="Text">
      <TextField
        icon="type"
        tip="Font"
        mono
        value={set('font-family') || ''}
        ph={now('font-family')}
        onChange={(v) => onStyle('font-family', v.trim() || null)}
        col="all"
      />
      <Select
        tip="Weight"
        col="a"
        value={set('font-weight')}
        ph={now('font-weight')}
        options={WEIGHTS}
        onChange={(v) => onStyle('font-weight', v)}
      />
      {field('font-size', { prefix: 'Size', tip: 'Font size', col: 'b' })}
      {field('line-height', {
        icon: 'line-height',
        tip: 'Line height',
        unit: '',
        col: 'a',
      })}
      {field('letter-spacing', {
        icon: 'letter-sp',
        tip: 'Letter spacing',
        step: 0.1,
        col: 'b',
      })}
      <Seg
        label="Align"
        value={set('text-align')}
        ph={now('text-align')}
        options={[
          { v: 'left', icon: 'txt-l', tip: 'Left' },
          { v: 'center', icon: 'txt-c', tip: 'Centre' },
          { v: 'right', icon: 'txt-r', tip: 'Right' },
        ]}
        onChange={(v) => onStyle('text-align', v)}
      />
      <Select
        tip="Case"
        value={set('text-transform')}
        ph={now('text-transform')}
        options={[
          { v: 'none', label: 'As written' },
          { v: 'uppercase', label: 'UPPERCASE' },
          { v: 'lowercase', label: 'lowercase' },
          { v: 'capitalize', label: 'Title Case' },
        ]}
        onChange={(v) => onStyle('text-transform', v)}
      />
      {colour('color', 'Text colour')}
    </Section>
  );
}

export function FillSection({ rx }) {
  return (
    <Section title="Fill">{rx.colour('background-color', 'Fill')}</Section>
  );
}

export function BorderSection({ rx }) {
  const { set, now, field, colour, onStyle } = rx;
  return (
    <Section title="Border">
      {field('border-radius', {
        icon: 'corner',
        tip: 'Corner radius',
        col: 'a',
        value: set('border-top-left-radius') && now('border-top-left-radius'),
        ph: now('border-top-left-radius'),
      })}
      {field('border-width', {
        icon: 'stroke-w',
        tip: 'Border width',
        col: 'b',
        value: set('border-top-width') && now('border-top-width'),
        ph: now('border-top-width'),
      })}
      <Select
        tip="Border style"
        col="a"
        value={set('border-top-style')}
        ph={now('border-top-style')}
        options={['none', 'solid', 'dashed', 'dotted'].map((v) => ({
          v,
          label: v[0].toUpperCase() + v.slice(1),
        }))}
        onChange={(v) => onStyle('border-style', v)}
      />
      {colour('border-top-color', 'Border colour', 'border-color')}
    </Section>
  );
}

export function EffectsSection({ rx }) {
  const { set, now, field, onStyle } = rx;
  return (
    <Section title="Effects">
      {field('opacity', {
        icon: 'eye',
        tip: 'Opacity',
        unit: '',
        step: 0.05,
        min: 0,
        max: 1,
        col: 'a',
      })}
      <TextField
        icon="shadow"
        tip="Shadow"
        mono
        value={set('box-shadow') || ''}
        ph={now('box-shadow') === 'none' ? 'No shadow' : now('box-shadow')}
        onChange={(v) => onStyle('box-shadow', v.trim() || null)}
        col="all"
      />
    </Section>
  );
}

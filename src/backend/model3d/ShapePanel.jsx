import { useEffect, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { FontField } from '../design/FontPicker.jsx';
import { Num, Section, Seg, Slide, Toggle } from './controls.jsx';
import { SHAPE_KINDS, SVG_MOST } from './shapeKinds.js';
import { fontLoaded, loadFont, paramsOf } from './shapes.js';

/* The picked shape's settings (Part › Shape): its sizes typed, how round,
   how many sides, its sweep and the rest as sliders that show the change
   as they move; a word's text, font, weight and alignment; a drawing
   replaced by another SVG. Each change is one step to undo. */

// A size's short label beside its field.
const SHORT = {
  Width: 'W',
  Height: 'H',
  Depth: 'D',
  Diameter: '⌀',
  Size: 'W',
  Letters: 'Aa',
};
const WEIGHTS = {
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
const ALIGN = { left: 'Left', center: 'Middle', right: 'Right' };

/** Reads an SVG file the person picked; resolves to its markup. */
export function readSvgFile(file) {
  if (!file) return Promise.reject(new Error('No file.'));
  if (file.size > SVG_MOST)
    return Promise.reject(new Error('That SVG is too large (200 KB at most).'));
  return file.text();
}

export function ShapeSection({ one, locked, run, preview, settle }) {
  const { toast } = useUI();
  const kind = one.userData.shape;
  const spec = SHAPE_KINDS[kind];
  const p = paramsOf(one);
  const id = one.userData.fid;
  const label = `Change ${spec.label.toLowerCase()}`;
  const [font, setFont] = useState(
    kind !== 'text' || fontLoaded(p.font, p.weight) ? 'ready' : 'loading',
  );
  const [words, setWords] = useState(kind === 'text' ? p.text : '');
  const [paste, setPaste] = useState(null);
  const file = useRef(null);
  // A word's font, loaded before it can change (its letters are made from it).
  useEffect(() => {
    if (kind !== 'text' || fontLoaded(p.font, p.weight)) return;
    let live = true;
    setFont('loading');
    loadFont(p.font, p.weight)
      .then(() => live && setFont('ready'))
      .catch(() => live && setFont('failed'));
    return () => {
      live = false;
    };
  }, [kind, p.font, p.weight]);
  const set = (params) => run([{ t: 'shapeSet', id, params }], label);
  const live = (params) => preview({ t: 'shapeSet', id, params }, label);
  const off = locked || (kind === 'text' && font !== 'ready');
  const lens = Object.entries(spec.params).filter(([, s]) => s.type === 'len');
  // Flat letters have no edge to round.
  const flat = kind === 'text' && p.depth <= 0;
  const sliders = Object.entries(spec.params).filter(
    ([k, s]) =>
      ['ratio', 'int', 'deg'].includes(s.type) &&
      !(kind === 'text' && s.type === 'int') &&
      !(flat && k === 'round'),
  );
  /** A font or weight picked: loaded, then set (at the weight it has). */
  const pickFont = async (name, weight) => {
    try {
      setFont('loading');
      const got = await loadFont(name, weight);
      setFont('ready');
      set({ font: name, weight: got });
      if (got !== weight)
        toast(
          `${name} has no ${WEIGHTS[weight]?.toLowerCase() || weight}; ${WEIGHTS[got]?.toLowerCase() || got} instead`,
          { quiet: true },
        );
    } catch (e) {
      setFont(fontLoaded(p.font, p.weight) ? 'ready' : 'failed');
      toast(e?.message || 'That font couldn’t be loaded.', { bad: true });
    }
  };
  const replaceSvg = (svg) => {
    if (!svg?.trim()) return;
    run([{ t: 'shapeSet', id, params: { svg } }], 'Replace drawing');
  };
  return (
    <Section
      title="Shape"
      actions={<small className="m3-sec-note">{spec.label}</small>}
    >
      {kind === 'text' && (
        <>
          <textarea
            className="m3-words m3-text3d"
            rows={2}
            value={words}
            maxLength={400}
            disabled={off}
            aria-label="Text"
            onChange={(e) => {
              setWords(e.target.value);
              live({ text: e.target.value || ' ' });
            }}
            onBlur={settle}
          />
          <div className="m3-pick m3-fontrow">
            <span>Font</span>
            <FontField
              value={p.font}
              web
              system={false}
              local={false}
              onChange={(v) => pickFont(v, p.weight)}
            />
          </div>
          <label className="m3-pick">
            <span>Weight</span>
            <select
              className="input"
              value={p.weight}
              disabled={off}
              onChange={(e) => pickFont(p.font, Number(e.target.value))}
            >
              {Object.entries(WEIGHTS).map(([w, l]) => (
                <option key={w} value={w}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <Seg
            label="Align"
            value={p.align}
            options={ALIGN}
            disabled={off}
            onPick={(v) => set({ align: v })}
          />
          <Toggle
            label="Flat"
            on={flat}
            disabled={off}
            onFlip={(v) =>
              run(
                [
                  {
                    t: 'shapeSet',
                    id,
                    params: {
                      depth: v ? 0 : Math.round(p.size * 0.25 * 10000) / 10000,
                    },
                  },
                ],
                v ? 'Flat letters' : 'Solid letters',
              )
            }
          />
          {font === 'loading' && (
            <p className="m3-note">
              <span className="spin" /> Loading {p.font}…
            </p>
          )}
          {font === 'failed' && (
            <p className="m3-note">
              {p.font} couldn’t be loaded, so these words can’t change. Pick
              another font.
            </p>
          )}
        </>
      )}
      {kind === 'svg' && (
        <div className="m3-acts">
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked}
            onClick={() => file.current?.click()}
          >
            <Icon name="upload" />
            Replace drawing…
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked}
            aria-expanded={paste != null}
            onClick={() => setPaste((x) => (x == null ? '' : null))}
          >
            <Icon name="code" />
            Paste SVG
          </button>
          <input
            ref={file}
            type="file"
            accept=".svg,image/svg+xml"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              readSvgFile(f)
                .then(replaceSvg)
                .catch((err) => toast(err.message, { bad: true }));
            }}
          />
        </div>
      )}
      {kind === 'svg' && paste != null && (
        <>
          <textarea
            className="m3-words"
            rows={4}
            placeholder="<svg …>…</svg>"
            value={paste}
            maxLength={SVG_MOST}
            onChange={(e) => setPaste(e.target.value)}
          />
          <div className="m3-acts">
            <button
              type="button"
              className="btn btn-sm"
              disabled={locked || !paste.trim()}
              onClick={() => {
                replaceSvg(paste);
                setPaste(null);
              }}
            >
              Use this SVG
            </button>
          </div>
        </>
      )}
      {lens.length > 0 && (
        <div className="m3-vec">
          <span>Size</span>
          {lens.map(([k, s]) => (
            <Num
              key={k}
              label={SHORT[s.label] || s.label[0]}
              value={p[k]}
              step={stepFor(p[k])}
              disabled={off}
              onCommit={(n) => set({ [k]: n })}
            />
          ))}
        </div>
      )}
      {sliders.map(([k, s]) => (
        <Slide
          key={k}
          label={s.label}
          value={p[k]}
          min={s.min}
          max={s.max}
          step={s.step}
          unit={s.type === 'deg' ? '°' : ''}
          disabled={off}
          onPreview={(v) => live({ [k]: v })}
          onCommit={settle}
        />
      ))}
    </Section>
  );
}

/** A size field's arrow step: a tenth of its order of magnitude. */
function stepFor(v) {
  const m = Math.abs(v) || 1;
  return Math.pow(10, Math.floor(Math.log10(m)) - 1);
}

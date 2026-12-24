import { useEffect, useState } from 'react';
import { Icon } from '../ui.jsx';
import { ColorWell, Num, Pick, Section, Slide, Toggle } from './controls.jsx';
import { isSeed, normalValue, randomSeed, valuesOf } from './sourceSettings.js';

/* Scene › Source, for a model opened from a Three.js scene (fil.source):
   the settings its page declares (sourceSettings.js), set here and grown
   again with Regrow (regrow.js: what was changed by hand on its parts
   stays); the dice is another seed, grown at once. Part › Code is the same
   for a part made by code (userData.build: the agent's do "build", Add ›
   Make with code), with its code to read, change and run. */

/** Settings as they're set before a regrow: `draft` and its setter, with
    what's saved to go back to. */
function useDraft(settings, values) {
  const saved = valuesOf(settings, values);
  const [draft, setDraft] = useState(saved);
  const savedKey = JSON.stringify(saved);
  // (A regrow, or an undo of one, brings its own values.)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(saved), [savedKey]);
  const set = (k, v) =>
    setDraft((d) => ({ ...d, [k]: normalValue(settings[k], v) }));
  const changed = Object.keys(settings).some((k) => draft[k] !== saved[k]);
  return { saved, draft, setDraft, set, changed };
}

/** Each setting's control; the seed's with a dice that regrows at once. */
function SettingRows({ settings, draft, set, setDraft, off, onRegrow }) {
  const keys = Object.keys(settings);
  const seedKey = keys.find((k) => isSeed(k, settings[k]));
  return keys.map((k) => {
    const s = settings[k];
    if (s.kind === 'boolean')
      return (
        <Toggle
          key={k}
          label={s.label}
          on={draft[k]}
          onFlip={(v) => set(k, v)}
          disabled={off}
        />
      );
    if (s.kind === 'color')
      return (
        <ColorWell
          key={k}
          label={s.label}
          value={draft[k]}
          onPreview={(v) => set(k, v)}
          onCommit={() => {}}
          disabled={off}
        />
      );
    if (s.kind === 'choice')
      return (
        <Pick
          key={k}
          label={s.label}
          value={draft[k]}
          options={Object.fromEntries(s.options.map((o) => [o, o]))}
          onPick={(v) => set(k, v)}
          disabled={off}
        />
      );
    if (k === seedKey)
      return (
        <div key={k} className="m3-seed">
          <span>{s.label}</span>
          <Num
            label=""
            value={draft[k]}
            step={1}
            onCommit={(v) => set(k, v)}
            disabled={off}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label="New seed"
            data-tip="New seed"
            disabled={off}
            onClick={() => {
              const next = { ...draft, [k]: randomSeed(s, draft[k]) };
              setDraft(next);
              onRegrow(next);
            }}
          >
            <Icon name="dice" />
          </button>
        </div>
      );
    return (
      <Slide
        key={k}
        label={s.label}
        value={draft[k]}
        min={s.min}
        max={s.max}
        step={s.step}
        onPreview={(v) => set(k, v)}
        onCommit={() => {}}
        disabled={off}
      />
    );
  });
}

export default function SourceSection({ source, busy, disabled, onRegrow }) {
  const settings = source.settings || {};
  const keys = Object.keys(settings);
  const d = useDraft(settings, source.values);
  const off = disabled || busy;
  return (
    <Section id="m3-source" title="Source" summary={source.name}>
      <p className="m3-note">
        Grown by the Three.js scene “{source.name || 'its page'}”.{' '}
        {keys.length
          ? 'Set its settings and regrow it: what you changed on its parts stays.'
          : 'Its page declares no settings: Regrow runs it again, and what you changed on its parts stays.'}
      </p>
      <SettingRows settings={settings} {...d} off={off} onRegrow={onRegrow} />
      <div className="m3-source-acts">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={off}
          onClick={() => onRegrow(d.draft)}
        >
          {busy ? <span className="spin" /> : <Icon name="rotate-cw" />}
          {busy ? 'Regrowing…' : 'Regrow'}
        </button>
        {d.changed && !busy && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => d.setDraft(d.saved)}
          >
            Reset
          </button>
        )}
      </div>
    </Section>
  );
}

/** Part › Code: `part` (made by code; `piece` when a piece of it is picked)
    built again with its settings, or from its code changed:
    `onRegrow(values, code)`. */
export function BuildSection({
  part,
  piece = false,
  busy,
  disabled,
  onRegrow,
}) {
  const build = part.userData.build;
  const settings = build.settings || {};
  const keys = Object.keys(settings);
  const d = useDraft(settings, build.values);
  const [code, setCode] = useState(null);
  const off = disabled || busy;
  const edited = code !== null && !!code.trim() && code !== build.code;
  // (Built again, the code shown is what it was built from.)
  useEffect(() => setCode((c) => (c === null ? c : build.code)), [build.code]);
  return (
    <Section
      id="m3-build"
      title="Code"
      summary={
        keys.length
          ? `${keys.length} setting${keys.length === 1 ? '' : 's'}`
          : 'Made by code'
      }
    >
      <p className="m3-note">
        {piece
          ? `Part of “${part.name || 'what code made'}”, made by code`
          : 'Made by code'}
        {build.ask ? ` from “${build.ask}”` : ''}.{' '}
        {keys.length
          ? 'Set its settings and regrow it in place: what you changed on its pieces stays.'
          : 'It declares no settings: change its code and run it, and what you changed on its pieces stays.'}
      </p>
      <SettingRows
        settings={settings}
        {...d}
        off={off}
        onRegrow={(v) => onRegrow(v)}
      />
      {code !== null && (
        <textarea
          className="m3-words m3-code"
          aria-label="Its code"
          rows={10}
          spellCheck={false}
          value={code}
          maxLength={20000}
          disabled={off}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && edited) {
              e.preventDefault();
              onRegrow(d.draft, code);
            }
          }}
        />
      )}
      <div className="m3-source-acts">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={off || (!keys.length && !edited)}
          onClick={() => onRegrow(d.draft, edited ? code : undefined)}
        >
          {busy ? (
            <span className="spin" />
          ) : (
            <Icon name={edited ? 'play' : 'rotate-cw'} />
          )}
          {busy ? 'Building…' : edited ? 'Run' : 'Regrow'}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          aria-pressed={code !== null}
          disabled={busy}
          onClick={() => setCode((c) => (c === null ? build.code : null))}
        >
          <Icon name="code" />
          {code === null ? 'Show code' : 'Hide code'}
        </button>
        {(d.changed || edited) && !busy && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              d.setDraft(d.saved);
              if (code !== null) setCode(build.code);
            }}
          >
            Reset
          </button>
        )}
      </div>
    </Section>
  );
}

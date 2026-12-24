import { money } from '../../data/money.js';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon, useUI } from '../ui.jsx';
import {
  Section,
  Field,
  Select,
  Seg,
  IconBtn,
  Check,
  ColorRow,
  Label,
} from '../design/designFields.jsx';
import { FontField } from '../design/FontPicker.jsx';
import * as E from './edit.js';
import * as C from './captions.js';
import { LookGrid } from './CaptionLooks.jsx';
import {
  ServicePick,
  useCapQuote,
  usePickedService,
} from './CaptionServices.jsx';
import { parseColor, toHex } from '../design/cssValues.js';
import { follow } from './follow.js';
import { audibleOf, mixInfo, spokenOf } from './mix.js';

/* Captions in the video editor (captions.js): the bar's Captions button
   and its panel (made with the price on the button, shown or not, a look
   to start from, SRT and WebVTT), the inspector with captions picked
   (their look, the one picked and every one), and their row on the
   timeline. The editor (VideoEditor.jsx) gives `ops`: capQuote(only),
   capStart(only, quote), capSet(fn), capTrack(fn), download(kind). */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const r2 = (n) => Math.round(n * 100) / 100;
const WEIGHTS = [
  [300, 'Light'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semibold'],
  [700, 'Bold'],
  [800, 'Extra bold'],
  [900, 'Black'],
];
// The box's colour and opacity as one colour (#rrggbbaa), and back.
const withAlpha = (hex, a) =>
  /^#[0-9a-f]{6}$/i.test(hex || '')
    ? hex +
      (a >= 1
        ? ''
        : Math.round(clamp(a, 0, 1) * 255)
            .toString(16)
            .padStart(2, '0'))
    : hex;
function boxPaint(v) {
  const c = parseColor(v || '');
  if (!c) return { bg: '#000000' };
  return {
    bg: '#' + toHex(c).toLowerCase(),
    bgOp: Math.round((c.a ?? 1) * 100) / 100,
  };
}
// A moment into caption `c`, once it's fully in.
const inside = (c) => c.at + Math.min(0.3, (c.end - c.at) / 2);
/** "6:22", "42 s". */
const span = (s) =>
  Math.round(s) < 60
    ? `${Math.round(s)} s`
    : ((t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`)(
        Math.round(s),
      );
/** The caption picked (`cap:<id>`), from the editor's selection. */
export const cueOfSel = (sel) =>
  sel.length === 1 && sel[0].startsWith('cap:') ? sel[0].slice(4) : null;
export const capSelected = (sel) =>
  sel.length === 1 && (sel[0] === 'cap' || sel[0].startsWith('cap:'));
/** How many files captions are made from (mix.js spokenOf, `info` what's
    known of them) have no words yet. */
export function missingSounds(edit, info) {
  const track = C.trackFor(edit);
  return spokenOf(edit, info).filter((s) => !track?.words[s.asset]).length;
}

/** `value` as it is now, for what's drawn once and kept open (a panel):
    { get, sub } for useSyncExternalStore. */
export function useLive(value) {
  const [box] = useState(() => {
    const subs = new Set();
    return {
      value,
      subs,
      get: () => box.value,
      sub: (f) => (subs.add(f), () => subs.delete(f)),
    };
  });
  useEffect(() => {
    if (box.value === value) return;
    box.value = value;
    box.subs.forEach((f) => f());
  }, [value]);
  return box;
}

/** The bar's Captions button: its panel, or how far making them has got. */
export function CaptionsButton({ edit, run, ops, can, store }) {
  const { openPanel } = useUI();
  // The panel reads the edit as it is now (it's drawn when it opens).
  const live = useLive(edit);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [run]);
  const cap = C.capOf(edit);
  if (run)
    return (
      <span className="ve-exporting ve-cap-run" role="status">
        <span className="ve-exp-bar" />
        <span className="spin" />
        <span className="ve-exp-text">
          Making captions · {span(Math.max(0, (now - run.at) / 1000))}
        </span>
      </span>
    );
  const sounds = C.soundsOf(edit).length;
  return (
    <button
      type="button"
      className={
        'btn btn-sm btn-plain ve-cap-btn' + (cap?.file && cap.on ? ' on' : '')
      }
      data-tip={
        cap?.file
          ? cap.on
            ? 'Captions are on'
            : 'Captions are off'
          : sounds
            ? 'Captions from what’s said'
            : 'Add a voiceover or a sound to caption'
      }
      onClick={(e) =>
        openPanel(
          e.currentTarget,
          (close) => (
            <CaptionsPop
              live={live}
              ops={ops}
              can={can}
              store={store}
              close={close}
            />
          ),
          { label: 'Captions', className: 've-export-panel' },
        )
      }
    >
      <Icon name="captions" />
      <span className="ve-btn-label">Captions</span>
    </button>
  );
}

/** The Captions panel: made with their price on the button (that's the
    confirmation), or, once made, shown or not, their look, made again,
    and as files. */
function CaptionsPop({ live, ops, can, store, close }) {
  // As it is now: "Show on the video" ticks as it's clicked.
  const edit = useSyncExternalStore(live.sub, live.get);
  const cap = C.capOf(edit);
  const has = !!cap?.file;
  // Voices only: music and effects aren't captioned (mix.js spokenOf).
  const info = mixInfo(store, edit);
  const sounds = spokenOf(edit, info);
  const missing = has ? missingSounds(edit, info) : sounds.length;
  const [service, pick] = usePickedService();
  const key = sounds.map((s) => s.asset).join();
  // Each priced again before the price runs out (useCapQuote).
  const all = useCapQuote(ops, 'all', {
    on: can && sounds.length > 0,
    service,
    fallback: pick,
    key,
  });
  const fresh = useCapQuote(ops, 'new', {
    on: can && has && missing > 0,
    service,
    fallback: pick,
    key: key + '|' + missing,
  });
  const quotes = {
    all: all.quote,
    new: has && missing > 0 ? fresh.quote : null,
  };
  const why = all.why || (has && missing > 0 ? fresh.why : null);
  // What's heard without a script: transcribed by the service picked.
  const [heard, setHeard] = useState(0);
  useEffect(
    () => void (all.quote && setHeard(all.quote.sounds - all.quote.scripts)),
    [all.quote],
  );
  const go = (only) => {
    const q = quotes[only];
    if (!q) return;
    close();
    ops.capStart(only, q, service);
  };
  const picker = can && heard > 0 && (
    <ServicePick
      value={service}
      onChange={pick}
      on={quotes.all?.services}
      scripts={quotes.all?.scripts}
    />
  );
  const priced = (only, label, primary) => {
    const q = quotes[only];
    return (
      <button
        type="button"
        className={'btn' + (primary ? ' btn-primary' : '')}
        disabled={!q}
        onClick={() => go(only)}
      >
        <Icon name="captions" />
        {q ? `${label} · ${money(q.credits)}` : `${label} · pricing…`}
      </button>
    );
  };
  const q = quotes.all;
  const cues = has ? C.cuesNow(edit) : [];
  return (
    <div className="ve-export-b ve-cap-b">
      <b className="ve-export-h">Captions</b>
      {!sounds.length && !has ? (
        <p className="ve-export-note">
          {audibleOf(edit, info).length
            ? 'What’s heard in this video is music or sound effects, and only voices are captioned. If someone speaks in one, pick it and set What it is to Voice in the inspector.'
            : 'Nothing in this video is heard yet. Add a voiceover, a sound or a video with sound, and its words become captions here.'}
        </p>
      ) : !has ? (
        <>
          <p className="ve-export-note ve-cap-lead">
            Made from what’s said in its sounds and videos, timed to each word.
            A voiceover made in Fil is matched to its own script.
          </p>
          <dl className="ve-export-kv">
            <dt>Sounds</dt>
            <dd>
              {sounds.length}
              {q ? ` · ${span(q.seconds)}` : ''}
            </dd>
            {q?.scripts > 0 && (
              <>
                <dt>With a script</dt>
                <dd>
                  {q.scripts} of {q.sounds}
                </dd>
              </>
            )}
          </dl>
          {picker}
          {can ? (
            priced('all', 'Make captions', true)
          ) : (
            <p className="ve-export-note">
              {why || 'Captions need generation on for this account.'}
            </p>
          )}
          {why && can && <p className="ve-export-note ve-cap-why">{why}</p>}
        </>
      ) : (
        <>
          <Check
            col="all"
            on={!!cap.on}
            label="Show on the video"
            onChange={(v) => ops.capSet((c) => ({ ...c, on: v }))}
          />
          <LookGrid
            cap={cap}
            w={110}
            onPick={(key) =>
              ops.capSet((c) => ({ ...C.withPreset(c, key), on: true }))
            }
          />
          <dl className="ve-export-kv">
            <dt>Captions</dt>
            <dd>{cues.length || '…'}</dd>
            <dt>Sounds</dt>
            <dd>
              {sounds.length}
              {missing ? ` · ${missing} without` : ''}
            </dd>
          </dl>
          <button
            type="button"
            className="btn"
            onClick={() => {
              close();
              ops.select(['cap']);
            }}
          >
            <Icon name="type" />
            Edit captions
          </button>
          {picker}
          {can &&
            missing > 0 &&
            priced(
              'new',
              missing === 1
                ? 'Caption the new sound'
                : `Caption ${missing} new sounds`,
              true,
            )}
          {can && priced('all', 'Make them again')}
          <div className="ve-cap-files">
            <button
              type="button"
              className="btn btn-sm"
              disabled={!cues.length}
              onClick={() => ops.download('srt')}
            >
              <Icon name="download" />
              SRT
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!cues.length}
              onClick={() => ops.download('vtt')}
            >
              <Icon name="download" />
              WebVTT
            </button>
          </div>
          {why && can && <p className="ve-export-note ve-cap-why">{why}</p>}
        </>
      )}
      {can && (sounds.length > 0 || has) && (
        <p className="ve-export-note">
          Priced by the length of sound, about a cent for every few minutes.
        </p>
      )}
    </div>
  );
}

/** The inspector with captions picked: the caption picked (its words,
    times, split, merged, nudged), their look, every caption, the files. */
export function CaptionInspector({
  edit,
  sel,
  cues,
  ops,
  clock,
  can,
  textRef,
}) {
  const t = useSyncExternalStore(clock.sub, clock.get);
  const cap = C.capOf(edit);
  const S = C.styleOf(cap);
  const id = cueOfSel(sel);
  const cue = id ? cues.find((c) => c.id === id) : null;
  const set = (patch, o) => ops.capSet((c) => C.withStyle(c, patch), o);
  const list = useRef(null);
  // The caption playing, in view in the list.
  const playing = C.cueAt(cues, t);
  useEffect(() => {
    const box = list.current;
    const el = box?.querySelector(
      `[data-cue="${CSS.escape((cue || playing)?.id || '')}"]`,
    );
    if (!el) return;
    // The list alone scrolls, never the inspector.
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 4;
  }, [cue?.id, playing?.id]);
  if (!cap) return null;
  const label = C.CAP_PRESETS[cap.preset]?.label || 'Clean';
  return (
    <div className="ve-cap-insp">
      <header className="fz-head ve-ihead">
        <span className="fz-kind" style={{ color: 'var(--fg-2)' }}>
          <Icon name="captions" />
        </span>
        <span className="fz-who">
          <b className="lv-ellipsis">{cue ? C.cueText(cue) : 'Captions'}</b>
          <small>
            {cue
              ? `Caption · ${span(cue.end - cue.at)}`
              : `${cues.length} captions · ${label}${cap.style ? ', changed' : ''}`}
          </small>
        </span>
        <span className="fz-acts">
          {cue && can && (
            <IconBtn
              icon="trash"
              tip="Delete this caption"
              onClick={() => ops.capTrack((tr) => C.removeCue(tr, cue))}
            />
          )}
          <IconBtn
            icon={cap.on ? 'eye' : 'eye-off'}
            tip={cap.on ? 'Hide captions' : 'Show captions'}
            onClick={() => ops.capSet((c) => ({ ...c, on: !c.on }))}
          />
        </span>
      </header>

      {cue && (
        <CueSection
          key={cue.id}
          edit={edit}
          cue={cue}
          t={t}
          ops={ops}
          can={can}
          textRef={textRef}
        />
      )}

      <Section
        title="Style"
        actions={
          cap.style && (
            <button
              type="button"
              className="fz-link"
              data-tip={`Back to ${label} as it was`}
              onClick={() =>
                ops.capSet((c) => C.withPreset(c, c.preset || 'clean'))
              }
            >
              Reset
            </button>
          )
        }
      >
        <div className="ve-looks-in" style={{ gridColumn: '1 / -1' }}>
          <LookGrid
            cap={cap}
            w={118}
            onPick={(key) => ops.capSet((c) => C.withPreset(c, key))}
          />
        </div>
      </Section>

      <Section title="Text">
        <FontField col="ab" value={S.font} onChange={(v) => set({ font: v })} />
        <Select
          col="a"
          tip="Weight"
          value={S.weight}
          options={WEIGHTS.map(([v, l]) => ({ v, label: l }))}
          onChange={(v) => set({ weight: v })}
        />
        <Field
          icon="type"
          tip="Size, in frame pixels"
          unit=""
          col="b"
          min={16}
          max={200}
          value={String(Math.round(S.size))}
          onChange={(s, o) =>
            num(s) != null &&
            set(
              { size: clamp(num(s), 16, 200) },
              { merge: o?.merge && 'cap-size' },
            )
          }
        />
        <Seg
          col="ab"
          label="Case"
          value={S.upper ? 'up' : 'as'}
          options={[
            { v: 'as', label: 'Aa', tip: 'As said' },
            { v: 'up', label: 'AA', tip: 'Capitals' },
          ]}
          onChange={(v) => set({ upper: v === 'up' })}
        />
      </Section>

      <Section title="Fill">
        <ColorRow
          value={S.color}
          tip="Text colour"
          onChange={(v) =>
            set({ color: v || '#ffffff' }, { merge: 'cap-color' })
          }
        />
      </Section>

      <Section
        title="Word being said"
        actions={
          <IconBtn
            icon={S.hi ? 'minus' : 'plus'}
            tip={S.hi ? 'Don’t highlight it' : 'Highlight the word being said'}
            onClick={() =>
              set(S.hi ? { hi: null, hiBox: false } : { hi: '#ffd60a' })
            }
          />
        }
      >
        {S.hi ? (
          <>
            <ColorRow
              value={S.hi}
              tip="Its colour"
              onChange={(v) => set({ hi: v || '#ffd60a' }, { merge: 'cap-hi' })}
            />
            <Seg
              col="ab"
              label="How it’s lit"
              value={S.hiBox ? 'box' : 'text'}
              options={[
                { v: 'text', label: 'Colour', tip: 'The word in this colour' },
                {
                  v: 'box',
                  label: 'Box',
                  tip: 'A box of this colour behind it',
                },
              ]}
              onChange={(v) => set({ hiBox: v === 'box' })}
            />
          </>
        ) : (
          <Label tone="ve-hint">
            Light up each word as it’s said, karaoke style.
          </Label>
        )}
      </Section>

      <Section
        title="Background"
        actions={
          <IconBtn
            icon={S.box !== 'none' ? 'minus' : 'plus'}
            tip={S.box !== 'none' ? 'No background' : 'Add a background'}
            onClick={() => set({ box: S.box !== 'none' ? 'none' : 'line' })}
          />
        }
      >
        {S.box !== 'none' && (
          <>
            <Seg
              col="ab"
              label="Behind the words"
              value={S.box}
              options={[
                {
                  v: 'line',
                  label: 'Each line',
                  tip: 'A box behind each line',
                },
                {
                  v: 'block',
                  label: 'Whole caption',
                  tip: 'One box behind the caption',
                },
              ]}
              onChange={(v) => set({ box: v })}
            />
            <ColorRow
              value={withAlpha(S.bg, S.bgOp)}
              tip="Box colour"
              onChange={(v) => set(boxPaint(v), { merge: 'cap-bg' })}
            />
          </>
        )}
      </Section>

      <Section
        title="Stroke"
        actions={
          <IconBtn
            icon={S.outline > 0 ? 'minus' : 'plus'}
            tip={S.outline > 0 ? 'No outline' : 'Add an outline'}
            onClick={() => set({ outline: S.outline > 0 ? 0 : 6 })}
          />
        }
      >
        {S.outline > 0 && (
          <>
            <ColorRow
              value={S.outColor}
              tip="Outline colour"
              onChange={(v) =>
                set({ outColor: v || '#000000' }, { merge: 'cap-outc' })
              }
            />
            <Field
              icon="stroke-w"
              tip="Outline width, in frame pixels"
              unit=""
              col="ab"
              min={1}
              max={24}
              value={String(S.outline)}
              onChange={(s, o) =>
                num(s) != null &&
                set(
                  { outline: clamp(num(s), 0, 24) },
                  { merge: o?.merge && 'cap-out' },
                )
              }
            />
          </>
        )}
      </Section>

      <PositionSection
        edit={edit}
        cap={cap}
        S={S}
        cue={cue}
        t={t}
        ops={ops}
        set={set}
        can={can}
      />

      <Section title="Animation">
        <Select
          col="ab"
          icon="play"
          tip="How each caption comes in"
          value={S.anim}
          options={C.CAP_ANIMS.map(([v, l]) => ({
            v,
            label: v === 'none' ? 'No animation' : l,
          }))}
          onChange={(v) => set({ anim: v })}
        />
      </Section>

      <Section title="Layout">
        <Field
          icon="wrap-flow"
          tip="Characters a line"
          unit=""
          suffix="ch"
          col="a"
          min={8}
          max={80}
          value={String(S.chars)}
          onChange={(s, o) =>
            num(s) != null &&
            set(
              { chars: clamp(Math.round(num(s)), 8, 80) },
              { merge: o?.merge && 'cap-chars' },
            )
          }
        />
        <Field
          icon="type"
          tip="Words a line (0: as many as fit)"
          unit=""
          suffix="w"
          col="b"
          min={0}
          max={20}
          value={String(S.words)}
          onChange={(s, o) =>
            num(s) != null &&
            set(
              { words: clamp(Math.round(num(s)), 0, 20) },
              { merge: o?.merge && 'cap-words' },
            )
          }
        />
        <Seg
          col="ab"
          label="Lines a caption"
          value={S.lines}
          options={[1, 2, 3].map((v) => ({
            v,
            label: v === 1 ? '1 line' : `${v} lines`,
            tip: v === 1 ? 'One line at a time' : `Up to ${v} lines`,
          }))}
          onChange={(v) => set({ lines: v })}
        />
      </Section>

      <Section title={`All captions · ${cues.length}`}>
        <div
          className="ve-cap-list"
          ref={list}
          role="listbox"
          aria-label="Captions"
        >
          {cues.map((c) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={c.id === id}
              data-cue={c.id}
              className={
                've-cap-item' +
                (c.id === id ? ' on' : '') +
                (c === playing ? ' now' : '')
              }
              onClick={() => {
                ops.select(['cap:' + c.id]);
                ops.seek(inside(c));
              }}
            >
              <time>{E.timecode(c.at, edit.fps)}</time>
              <span>{C.cueText(c)}</span>
            </button>
          ))}
          {!cues.length && (
            <Label tone="ve-hint">
              {C.trackFor(edit)
                ? 'No captions show: their sounds are muted or out of the video.'
                : 'Loading the captions…'}
            </Label>
          )}
        </div>
      </Section>

      <Section title="Files">
        <div className="ve-cap-files" style={{ gridColumn: '1 / -1' }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!cues.length}
            onClick={() => ops.download('srt')}
          >
            <Icon name="download" />
            SRT
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!cues.length}
            onClick={() => ops.download('vtt')}
          >
            <Icon name="download" />
            WebVTT
          </button>
        </div>
        <Label tone="ve-hint">
          For YouTube’s subtitles, beside the MP4. They follow the edit as it is
          now.
        </Label>
      </Section>
    </div>
  );
}

const SPOTS = [
  { v: 't', icon: 'al-t', tip: 'Top' },
  { v: 'c', icon: 'al-m', tip: 'Middle' },
  { v: 'b', icon: 'al-b', tip: 'Bottom' },
];
// Where captions sit: where their look puts them, and stretches of time
// with a place of their own (captions.js placeAt), the one playing lit.
// + adds one over the caption picked, else from the playhead (or the end
// of the stretch there) for 2 s, starting where they are then.
function PositionSection({ edit, cap, S, cue, t, ops, set, can }) {
  const places = cap.places || [];
  const now = C.placeAt(cap, t);
  const len = E.lengthOf(edit);
  const room = () => {
    if (cue && !C.placeAt(cap, (cue.at + cue.end) / 2))
      return [cue.at, cue.end];
    const a = now ? now.end : t;
    const next = places.find((p) => p.at > a + 1e-3);
    return [a, Math.min(a + 2, next ? next.at : Infinity, len)];
  };
  const [a, b] = room();
  const add = () => ops.capSet((c) => C.withPlace(c, a, b, C.styleAt(c, a)));
  const place = (i, patch, o) => ops.capSet((c) => C.setPlace(c, i, patch), o);
  return (
    <Section
      title="Position"
      actions={
        can && (
          <IconBtn
            icon="plus"
            tip="Add a stretch"
            disabled={!(b - a >= 0.05)}
            onClick={add}
          />
        )
      }
    >
      {places.length > 0 && <Label tone="ve-hint">Everywhere else</Label>}
      <Seg
        col="a"
        label="Where on the frame"
        value={S.pos}
        options={SPOTS}
        onChange={(v) => set({ pos: v, y: 0 })}
      />
      <Field
        prefix="Y"
        tip="Down from there, in frame pixels (or drag the caption on the frame)"
        unit=""
        col="b"
        value={String(Math.round(S.y))}
        onChange={(s, o) =>
          num(s) != null &&
          set(
            { y: clamp(Math.round(num(s)), -1000, 1000) },
            { merge: o?.merge && 'cap-y' },
          )
        }
      />
      {places.map((p, i) => (
        <div
          key={i}
          className={'ve-place' + (p === now ? ' now' : '')}
          data-place={i}
        >
          <div className="ve-place-h">
            <button
              type="button"
              className="ve-place-t"
              onClick={() => ops.seek(p.at + Math.min(0.3, (p.end - p.at) / 2))}
            >
              {E.timecode(p.at, edit.fps)} – {E.timecode(p.end, edit.fps)}
            </button>
            {can && (
              <IconBtn
                icon="trash"
                tip="Delete stretch"
                onClick={() =>
                  ops.capSet((c) =>
                    C.withPlaces(
                      c,
                      (c.places || []).filter((_, k) => k !== i),
                    ),
                  )
                }
              />
            )}
          </div>
          <Seg
            col="a"
            label="Where on the frame then"
            value={p.pos}
            options={SPOTS}
            onChange={(v) => place(i, { pos: v, y: 0 })}
          />
          <Field
            prefix="Y"
            tip="Down from there, in frame pixels (or drag the caption on the frame)"
            unit=""
            col="b"
            value={String(p.y)}
            onChange={(s, o) =>
              num(s) != null &&
              place(
                i,
                { y: clamp(Math.round(num(s)), -1000, 1000) },
                { merge: o?.merge && 'cap-py' + i },
              )
            }
          />
          <Field
            prefix="From"
            tip="Its start"
            unit=""
            suffix="s"
            step={0.05}
            min={0}
            col="a"
            value={String(r2(p.at))}
            onChange={(s) =>
              num(s) != null && place(i, { at: clamp(num(s), 0, p.end - 0.05) })
            }
          />
          <Field
            prefix="To"
            tip="Its end"
            unit=""
            suffix="s"
            step={0.05}
            min={0}
            col="b"
            value={String(r2(p.end))}
            onChange={(s) =>
              num(s) != null && place(i, { end: Math.max(p.at + 0.05, num(s)) })
            }
          />
        </div>
      ))}
      {!places.length && (
        <Label tone="ve-hint">
          For a while somewhere else, under a face that fills the frame say: add
          a stretch with +.
        </Label>
      )}
    </Section>
  );
}

// The caption picked: its words (kept on Enter or leaving the field), its
// times, nudged, split at the playhead, merged with the next.
function CueSection({ edit, cue, t, ops, can, textRef }) {
  const track = C.trackFor(edit);
  const raw =
    track?.words[cue.asset]
      ?.slice(cue.i, cue.j)
      .map((w) => w[0])
      .join(' ') || C.cueText(cue);
  const [text, setText] = useState(raw);
  useEffect(() => setText(raw), [raw]);
  const clip = E.clipOf(edit, cue.clip);
  const keep = () => {
    if (text.replace(/\s+/g, ' ').trim() !== raw)
      ops.capTrack((tr) => C.setCueText(tr, cue, text));
  };
  // The word at the playhead, to split before.
  const k = cue.words.findLastIndex((w) => t >= w.t0 - 0.02);
  const next = C.cuesNow(edit).find(
    (c) => c.asset === cue.asset && c.i === cue.j && c.clip === cue.clip,
  );
  return (
    <Section title="Caption">
      <textarea
        ref={textRef}
        className="fz-area ve-words"
        rows={2}
        value={text}
        disabled={!can}
        aria-label="What it says"
        style={{ gridColumn: '1 / 3' }}
        onChange={(e) => setText(e.target.value.slice(0, 400))}
        onBlur={keep}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setText(raw);
            requestAnimationFrame(() => e.target.blur());
          }
        }}
      />
      <Field
        prefix="Start"
        tip="When it shows"
        unit=""
        suffix="s"
        step={0.05}
        min={0}
        col="a"
        disabled={!can}
        value={String(r2(cue.at))}
        onChange={(s) =>
          num(s) != null &&
          ops.capTrack((tr) =>
            C.retimeCue(tr, cue, clip, { at: Math.max(0, num(s)) }),
          )
        }
      />
      <Field
        prefix="End"
        tip="When it goes"
        unit=""
        suffix="s"
        step={0.05}
        min={0}
        col="b"
        disabled={!can}
        value={String(r2(cue.end))}
        onChange={(s) =>
          num(s) != null &&
          ops.capTrack((tr) =>
            C.retimeCue(tr, cue, clip, { end: Math.max(cue.at + 0.1, num(s)) }),
          )
        }
      />
      <button
        type="button"
        className="btn btn-sm ve-cap-act"
        style={{ gridColumn: 1 }}
        disabled={!can}
        data-tip="A tenth of a second earlier"
        onClick={() =>
          ops.capTrack((tr) => C.nudgeCue(tr, cue, clip, -0.1), {
            merge: 'nudge-' + cue.id,
          })
        }
      >
        <Icon name="chev-l" />
        Earlier
      </button>
      <button
        type="button"
        className="btn btn-sm ve-cap-act"
        style={{ gridColumn: 2 }}
        disabled={!can}
        data-tip="A tenth of a second later"
        onClick={() =>
          ops.capTrack((tr) => C.nudgeCue(tr, cue, clip, 0.1), {
            merge: 'nudge-' + cue.id,
          })
        }
      >
        Later
        <Icon name="chev-r" />
      </button>
      <button
        type="button"
        className="btn btn-sm ve-cap-act"
        style={{ gridColumn: 1 }}
        disabled={!can || !(k > 0)}
        data-tip={
          k > 0
            ? 'The words from the playhead on start the next caption'
            : 'Move the playhead to a word in this caption'
        }
        onClick={() => ops.capTrack((tr) => C.splitCue(tr, cue, k))}
      >
        <Icon name="scissors" />
        Split here
      </button>
      <button
        type="button"
        className="btn btn-sm ve-cap-act"
        style={{ gridColumn: 2 }}
        disabled={!can || !next}
        data-tip="One caption with the next"
        onClick={() => ops.capTrack((tr) => C.mergeCue(tr, cue))}
      >
        <Icon name="layers" />
        Merge with next
      </button>
    </Section>
  );
}

/** The captions' row on the timeline: each caption as a bar, picked with a
    click (the playhead goes to it) and dragged to nudge it. */
export function CaptionsRow({
  edit,
  cues,
  sel,
  ops,
  pps,
  x,
  width,
  head,
  visible,
  can,
}) {
  const cap = C.capOf(edit);
  const id = cueOfSel(sel);
  const [drag, setDrag] = useState(null); // { id, dx }
  const down = (e, c) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    let moved = false;
    ops.select(['cap:' + c.id]);
    const move = (ev) => {
      if (!can) return;
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      setDrag({ id: c.id, dx: ev.clientX - x0 });
    };
    const up = (ev) => {
      setDrag(null);
      if (moved) {
        const by = Math.round(((ev.clientX - x0) / pps) * 100) / 100;
        const clip = E.clipOf(edit, c.clip);
        if (by) ops.capTrack((tr) => C.nudgeCue(tr, c, clip, by));
      } else ops.seek(inside(c));
    };
    follow(el, move, up);
  };
  return (
    <div
      className={'ve-row k-cap' + (cap?.on ? '' : ' is-off')}
      style={{ height: CAP_ROW_H }}
    >
      <div className="ve-head">
        <span className="ve-head-ic">
          <Icon name="captions" />
        </span>
        <button
          type="button"
          className="ve-head-name ve-cap-name"
          onClick={() => ops.select(['cap'])}
        >
          {head}
        </button>
        <span className="ve-head-acts">
          <button
            type="button"
            className={'ve-hb' + (cap?.on ? '' : ' set')}
            aria-label={cap?.on ? 'Hide captions' : 'Show captions'}
            data-tip={cap?.on ? 'Hide' : 'Show'}
            onClick={() => ops.capSet((c) => ({ ...c, on: !c.on }))}
          >
            <Icon name={cap?.on ? 'eye' : 'eye-off'} />
          </button>
        </span>
      </div>
      <div className="ve-lane" style={{ width }}>
        {(cap?.places || [])
          .filter((p) => p.end >= visible.from && p.at <= visible.to)
          .map((p, i) => (
            <i
              key={'p' + i}
              className="ve-cap-place"
              style={{
                left: x(p.at),
                width: Math.max(2, (p.end - p.at) * pps - 1),
              }}
            />
          ))}
        {cues
          .filter((c) => c.end >= visible.from && c.at <= visible.to)
          .map((c) => (
            <div
              key={c.id}
              data-cue={c.id}
              className={'ve-clip k-cap' + (c.id === id ? ' on' : '')}
              style={{
                left: x(c.at) + (drag?.id === c.id ? drag.dx : 0),
                width: Math.max(3, (c.end - c.at) * pps - 1),
              }}
              onPointerDown={(e) => down(e, c)}
            >
              <span className="ve-clip-name">{C.cueText(c)}</span>
            </div>
          ))}
      </div>
    </div>
  );
}
export const CAP_ROW_H = 30;

/** Captions `cues` as a file to download: `kind` 'srt' or 'vtt'. */
export function downloadCaptions(cues, kind, name) {
  const text = kind === 'vtt' ? C.toVTT(cues) : C.toSRT(cues);
  const base =
    (name || 'Video edit')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim()
      .slice(0, 80) || 'Video edit';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([text], {
      type: kind === 'vtt' ? 'text/vtt' : 'application/x-subrip',
    }),
  );
  a.download = `${base}.${kind}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return a.download;
}

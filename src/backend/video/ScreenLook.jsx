import { useRef, useState, useSyncExternalStore } from 'react';
import { Icon, useUI } from '../ui.jsx';
import {
  Section,
  Check,
  Label,
  Seg,
  ColorRow,
} from '../design/designFields.jsx';
import * as E from './edit.js';
import { fileAt, timeAt } from './speedMap.js';
import { cursorNow } from './cursorTrack.js';
import { CLICK_VOL } from './clickSounds.js';
import { cropOf } from './frame.js';
import {
  BACKGROUNDS,
  CURSOR_MAX,
  SCREEN_LOOK,
  SHADOW,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_SPEEDS,
  autoZooms,
  backgroundCss,
  croppedCursor,
  cursorAt,
  isBackground,
  zoomsOf,
} from './screenFx.js';
import { changeZooms, readChanges } from './screenChanges.js';
import {
  COLOUR_NAMES,
  CURSOR_COLOURS,
  CURSOR_STYLES,
  colourOf,
  cursorSvg,
  styleOf,
  takesColour,
} from './cursors.js';
import { addZoom, packZooms, useZoomPick, zoomPick } from './ZoomStrip.jsx';

/* A screen recording's settings in the inspector (VideoInspector.jsx), as
   Screen Studio has them (screenFx.js): its zooms (each picked here or on
   the timeline: where and how far in, dragged on a picture of the take,
   following the cursor or held on a point; how fast they go in and out;
   added at the playhead, or made again from its clicks, or from where its
   picture changes when Fil has no clicks for it, screenChanges.js), its
   cursor (when Fil has it: its style, as the Mac's or a popular other, and
   colour, how big, how smooth, leaning as it moves, hidden while still,
   rings and a soft click sound where it clicks: clickSounds.js) and its
   look (background, inset, corners, shadow, motion blur). A screen take
   always has these; any other video or picture has them once it's drawn
   as a screen recording (`scr`). */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const r2 = (n) => Math.round(n * 100) / 100;
const HEX = /^#[0-9a-f]{6}$/i;

// A slider with its value beside it (as the inspector's own).
function Slide({
  label,
  value,
  min,
  max,
  step = 1,
  show = (v) => String(Math.round(v)),
  tip,
  onChange,
}) {
  return (
    <div className="lv-lx-slide lv-lx-wide ve-slide" data-tip={tip}>
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--v': `${((value - min) / (max - min)) * 100}%` }}
        onChange={(e) => onChange(+e.target.value, { merge: 'scr-' + label })}
      />
      <span className="ve-scr-val">{show(value)}</span>
    </div>
  );
}

// A soft click heard at each click it recorded (clickSounds.js), and how
// loud: off until it's turned on.
function ClickSounds({ c, set }) {
  const on = c.cks > 0;
  return (
    <>
      <Check
        label="Click sounds"
        on={on}
        onChange={(v) => set({ cks: v ? CLICK_VOL : undefined })}
      />
      {on && (
        <Slide
          label="Volume"
          value={Math.round(c.cks * 100)}
          min={5}
          max={100}
          show={(v) => `${v}%`}
          onChange={(v, o) => set({ cks: v / 100 }, o)}
        />
      )}
    </>
  );
}

/** `strip`: where its zooms are drawn, for its hint (ScreenTake.jsx has a
    strip of its own). `store` (media.js): its file, read for where its
    picture changes and pictures of it. `plain`: it can be drawn as any
    video again (a video or picture made a screen recording). */
export default function ScreenLook({
  c,
  ops,
  clock,
  strip = 'the clip’s foot on the timeline',
  store = null,
  plain = false,
}) {
  const t = useSyncExternalStore(clock.sub, clock.get);
  const pick = useZoomPick();
  const whole = c.kind === 'video' ? cursorNow(c.asset) : null;
  const k = cropOf(c);
  const data = whole && k ? croppedCursor(whole, k) : whole;
  const zooms = zoomsOf(c);
  // (At its speed as it goes: speedMap.js.)
  const into = (tl) => fileAt(c, tl - c.at);
  const onTimeline = (s) => c.at + timeAt(c, s);
  const sel = pick?.clip === c.id && zooms[pick.i] ? pick.i : null;
  const set = (patch, o) => ops.patch(c.id, patch, o);
  const setZoom = (i, z, o) =>
    set(
      { zooms: packZooms(zooms.map((q, n) => (n === i ? { ...q, ...z } : q))) },
      o,
    );
  const look = isBackground(c.bgc);
  const [made, setMade] = useState(null);
  // Reading its picture for where it changes: how far (0–1), or null.
  const [reading, setReading] = useState(null);
  const { toast } = useUI();
  const clicks = !!data?.clicks?.length;
  const addHere = () => {
    const got = addZoom(c, into(t));
    if (!got)
      return toast(
        'There’s no room for another zoom in this take: shorten or delete one first.',
        { quiet: true },
      );
    set({ zooms: packZooms(got.list) });
    zoomPick.set({ clip: c.id, i: got.i });
  };
  // Zooms where its picture changes (screenChanges.js), in place of these.
  const fromChanges = async () => {
    if (reading != null || !store) return;
    setReading(0);
    try {
      const rec = await readChanges(store, c.asset, {
        onProgress: (p) => setReading(p),
      });
      const list = changeZooms(rec, {
        len: c.len || rec.len,
        crop: k,
        zsp: c.zsp,
      });
      set({ zooms: list.length ? list : undefined });
      zoomPick.set(null);
      setMade(list.length);
    } catch (e) {
      toast(e?.message || 'This video couldn’t be read for its changes.', {
        quiet: true,
      });
    } finally {
      setReading(null);
    }
  };
  const held = (z) => z.x != null || !data;
  return (
    <>
      <Section
        title="Zoom"
        actions={
          <button
            type="button"
            className="icon-btn"
            aria-label="Add a zoom at the playhead"
            data-tip="Add a zoom"
            disabled={!(t >= c.at && t < E.endOf(c))}
            onClick={addHere}
          >
            <Icon name="plus" />
          </button>
        }
      >
        {zooms.length ? (
          <div
            className="ve-scr-zooms"
            style={{ gridColumn: '1 / -1' }}
            role="listbox"
            aria-label="Zooms"
          >
            {zooms.map((z, i) => (
              <button
                key={i}
                type="button"
                role="option"
                aria-selected={sel === i}
                className={'ve-scr-zoom' + (sel === i ? ' on' : '')}
                onClick={() => {
                  zoomPick.set({ clip: c.id, i });
                  ops.seek?.(onTimeline(z.at + Math.min(z.dur / 2, 0.8)));
                }}
              >
                <Icon name="zoom-in" />
                <span>
                  {E.timecode(onTimeline(z.at), 30).replace(/\.\d+$/, '')}
                </span>
                <b>{r2(z.s)}×</b>
                <small>{held(z) ? 'Held' : 'Follows'}</small>
              </button>
            ))}
          </div>
        ) : (
          <Label tone="ve-hint">
            {clicks
              ? 'No zooms. Add one at the playhead, or make them from where you clicked.'
              : c.kind === 'video' && store
                ? 'No zooms. Add one at the playhead, or make them from where the picture changes.'
                : `No zooms. Add one at the playhead, or double-click ${strip}.`}
          </Label>
        )}
        {sel != null && (
          <>
            <ZoomArea
              c={c}
              z={zooms[sel]}
              data={data}
              crop={k}
              store={store}
              onChange={(z, o) => setZoom(sel, z, o)}
            />
            <Slide
              label="Zoom"
              value={zooms[sel].s}
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step={0.05}
              show={(v) => `${r2(v)}×`}
              onChange={(v, o) =>
                setZoom(sel, { s: clamp(v, ZOOM_MIN, ZOOM_MAX) }, o)
              }
            />
            {data && (
              <Check
                label="Follow the cursor"
                tip="The view moves with the cursor as it nears the edge"
                on={zooms[sel].x == null}
                onChange={(on) => {
                  const z = zooms[sel];
                  // Held where the cursor was in the middle of it.
                  const p = cursorAt(data, z.at + z.dur / 2, c.cs ?? 0.5);
                  setZoom(
                    sel,
                    on
                      ? { x: null, y: null }
                      : { x: r2(p?.x ?? 0.5), y: r2(p?.y ?? 0.5) },
                  );
                }}
              />
            )}
            <button
              type="button"
              className="btn btn-sm ve-scr-del"
              style={{ gridColumn: '1 / -1' }}
              onClick={() => {
                set({ zooms: packZooms(zooms.filter((_, n) => n !== sel)) });
                zoomPick.set(null);
              }}
            >
              <Icon name="trash" />
              Delete zoom
            </button>
          </>
        )}
        {zooms.length > 0 && (
          <div className="ve-scr-row" style={{ gridColumn: '1 / -1' }}>
            <span>Speed</span>
            <Seg
              col="all"
              label="Zoom speed"
              value={c.zsp || 'calm'}
              options={ZOOM_SPEEDS.map(([v, label]) => ({ v, label }))}
              onChange={(v) => set({ zsp: v === 'calm' ? undefined : v })}
            />
          </div>
        )}
        {clicks ? (
          <button
            type="button"
            className="btn btn-sm ve-scr-auto"
            style={{ gridColumn: '1 / -1' }}
            onClick={() => {
              const list = autoZooms(data, { len: c.len, zsp: c.zsp });
              set({ zooms: list.length ? list : undefined });
              zoomPick.set(null);
              setMade(list.length);
            }}
          >
            <Icon name="wand" />
            {made === 0 ? 'No clicks to zoom on' : 'Zoom where I clicked'}
          </button>
        ) : (
          c.kind === 'video' &&
          store && (
            <button
              type="button"
              className="btn btn-sm ve-scr-auto"
              style={{ gridColumn: '1 / -1' }}
              disabled={reading != null}
              onClick={fromChanges}
            >
              <Icon name="wand" />
              {reading != null
                ? `Reading the video · ${Math.round(reading * 100)}%`
                : made === 0
                  ? 'Nothing changes enough to zoom on'
                  : 'Zoom where it changes'}
            </button>
          )
        )}
      </Section>

      {c.kind === 'video' && (
        <Section title="Cursor">
          {data?.hidden ? (
            <>
              <CursorStyles c={c} set={set} />
              <Slide
                label="Size"
                value={c.cz ?? SCREEN_LOOK.cz}
                min={0.6}
                max={CURSOR_MAX}
                step={0.05}
                show={(v) => `${r2(v)}×`}
                onChange={(v, o) => set({ cz: r2(v) }, o)}
              />
              <Slide
                label="Smooth"
                value={Math.round((c.cs ?? 0.5) * 100)}
                min={0}
                max={100}
                show={(v) => `${v}%`}
                tip="Calms a shaky hand"
                onChange={(v, o) => set({ cs: v / 100 }, o)}
              />
              <Check
                label="Tilt as it moves"
                on={!!c.ct}
                onChange={(on) => set({ ct: on || undefined })}
              />
              <Check
                label="Hide it while it’s still"
                on={!!c.ch}
                onChange={(on) => set({ ch: on || undefined })}
              />
              <Check
                label="Rings where it clicks"
                on={c.clk !== false}
                onChange={(on) => set({ clk: on ? undefined : false })}
              />
              {clicks && <ClickSounds c={c} set={set} />}
            </>
          ) : (
            <>
              <Label tone="ve-hint">
                {data
                  ? 'The cursor is in this recording itself (another tab’s), so zooms follow it, but Fil can’t make it bigger or smoother. Record This tab for that.'
                  : c.rec === 'screen'
                    ? 'Fil follows the cursor of a Fil tab it records. This recording didn’t have one, so zooms hold on a point.'
                    : 'The cursor is in this video itself, so Fil can’t make it bigger or smoother, and zooms hold on a point. Record in Fil to have Fil draw it.'}
              </Label>
              {data && (
                <Check
                  label="Rings where it clicks"
                  on={c.clk !== false}
                  onChange={(on) => set({ clk: on ? undefined : false })}
                />
              )}
              {clicks && <ClickSounds c={c} set={set} />}
            </>
          )}
        </Section>
      )}

      <Section title="Look">
        <div
          className="ve-scr-bgs"
          style={{ gridColumn: '1 / -1' }}
          role="radiogroup"
          aria-label="Background"
        >
          {BACKGROUNDS.map(([id, label]) => {
            const on = (isBackground(c.bgc) ? c.bgc : 'none') === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={label}
                data-tip={label}
                className={
                  've-scr-bg' +
                  (on ? ' on' : '') +
                  (id === 'none' ? ' none' : '') +
                  (id === 'blur' ? ' blur' : '')
                }
                style={
                  backgroundCss(id)
                    ? { background: backgroundCss(id) }
                    : undefined
                }
                onClick={() =>
                  set(
                    id === 'none'
                      ? { bgc: undefined }
                      : {
                          bgc: id,
                          ...(look
                            ? {}
                            : {
                                pad: c.pad ?? SCREEN_LOOK.pad,
                                rad: c.rad ?? SCREEN_LOOK.rad,
                              }),
                        },
                  )
                }
              >
                {id === 'blur' && <Icon name="bg-blur" />}
              </button>
            );
          })}
        </div>
        <ColorRow
          value={HEX.test(c.bgc || '') ? c.bgc : ''}
          tip="Your own colour"
          onChange={(v, o) =>
            HEX.test(v || '') &&
            set(
              {
                bgc: v.toLowerCase(),
                ...(look
                  ? {}
                  : {
                      pad: c.pad ?? SCREEN_LOOK.pad,
                      rad: c.rad ?? SCREEN_LOOK.rad,
                    }),
              },
              { merge: 'scr-bgc', ...o },
            )
          }
          onRemove={
            HEX.test(c.bgc || '')
              ? () => set({ bgc: SCREEN_LOOK.bgc })
              : undefined
          }
        />
        {look && (
          <Slide
            label="Inset"
            value={Math.round((c.pad ?? SCREEN_LOOK.pad) * 100)}
            min={0}
            max={20}
            show={(v) => `${v}%`}
            onChange={(v, o) => set({ pad: v / 100 }, o)}
          />
        )}
        <Slide
          label="Corners"
          value={c.rad ?? 0}
          min={0}
          max={48}
          onChange={(v, o) => set({ rad: v || undefined }, o)}
        />
        {look && (
          <Slide
            label="Shadow"
            value={c.shadow === false ? 0 : Math.round((c.sh ?? SHADOW) * 100)}
            min={0}
            max={100}
            show={(v) => `${v}%`}
            onChange={(v, o) =>
              set(
                v
                  ? {
                      shadow: undefined,
                      sh: v / 100 === SHADOW ? undefined : v / 100,
                    }
                  : { shadow: false, sh: undefined },
                o,
              )
            }
          />
        )}
        {c.kind === 'video' && (
          <Slide
            label="Motion blur"
            value={Math.round((c.mb ?? 0) * 100)}
            min={0}
            max={100}
            show={(v) => `${v}%`}
            tip="On fast zooms and moves"
            onChange={(v, o) => set({ mb: v / 100 || undefined }, o)}
          />
        )}
        {plain && (
          <button
            type="button"
            className="btn btn-sm ve-scr-del"
            style={{ gridColumn: '1 / -1' }}
            onClick={() => ops.screenLook?.(c.id, false)}
          >
            <Icon name="x" />
            Draw it plain
          </button>
        )}
      </Section>
    </>
  );
}

/** Where zoom `z` looks and how far in, on a picture of the take: its view
    a box, dragged to move it (holding it there), its corner dragged to go
    further in or out; a click elsewhere moves it there. A zoom following
    the cursor shows where it is in the zoom's middle, dashed. */
function ZoomArea({ c, z, data, crop, store, onChange }) {
  const ref = useRef(null);
  const dims =
    c.kind === 'image'
      ? store?.imageNow?.(c.asset)
      : store?.metaNow?.(c.asset, 'video');
  const ar = dims?.w > 0 && dims?.h > 0 ? dims.w / dims.h : c.ar || 16 / 10;
  const k = crop || [0, 0, 1, 1];
  const aspect = (ar * (k[2] - k[0])) / (k[3] - k[1]);
  const follows = z.x == null && !!data;
  const p =
    z.x != null
      ? { x: z.x, y: z.y }
      : data
        ? cursorAt(data, z.at + z.dur / 2, c.cs ?? 0.5) || { x: 0.5, y: 0.5 }
        : { x: 0.5, y: 0.5 };
  const h = 0.5 / z.s;
  const cx = clamp(p.x, h, 1 - h),
    cy = clamp(p.y, h, 1 - h);
  const pic = pictureOf(store, c, z.at + z.dur / 2);
  // Dragged by its corner (how far in), or moved from `from` (its middle,
  // or where it was clicked).
  const drag = (e, corner, from = { x: cx, y: cy }) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const merge = 'zarea-' + Date.now();
    const at = (ev) => ({
      x: clamp((ev.clientX - r.left) / r.width, 0, 1),
      y: clamp((ev.clientY - r.top) / r.height, 0, 1),
    });
    const start = at(e);
    if (!corner && (from.x !== cx || from.y !== cy))
      onChange({ x: r2(from.x), y: r2(from.y) }, { merge });
    const move = (ev) => {
      const q = at(ev);
      if (corner) {
        // From its middle to the corner: half what's in view.
        const s = clamp(
          0.5 /
            Math.max(Math.abs(q.x - cx), Math.abs(q.y - cy), 0.5 / ZOOM_MAX),
          ZOOM_MIN,
          ZOOM_MAX,
        );
        onChange(
          { s: r2(s), ...(follows ? {} : { x: r2(cx), y: r2(cy) }) },
          { merge },
        );
      } else
        onChange(
          {
            x: r2(clamp(from.x + q.x - start.x, 0, 1)),
            y: r2(clamp(from.y + q.y - start.y, 0, 1)),
          },
          { merge },
        );
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  return (
    <div
      ref={ref}
      className="ve-zarea"
      style={{
        gridColumn: '1 / -1',
        aspectRatio: String(aspect),
        backgroundImage: pic ? `url("${pic}")` : undefined,
        backgroundSize: crop
          ? `${100 / (k[2] - k[0])}% ${100 / (k[3] - k[1])}%`
          : '100% 100%',
        backgroundPosition: crop
          ? `${(k[0] / Math.max(1e-6, 1 - (k[2] - k[0]))) * 100}% ${(k[1] / Math.max(1e-6, 1 - (k[3] - k[1]))) * 100}%`
          : undefined,
      }}
      onPointerDown={(e) => {
        // Moved to where it's clicked, then dragged on from there.
        const r = ref.current.getBoundingClientRect();
        drag(e, false, {
          x: clamp((e.clientX - r.left) / r.width, 0, 1),
          y: clamp((e.clientY - r.top) / r.height, 0, 1),
        });
      }}
      role="group"
      aria-label="Where it zooms"
    >
      <i
        className={'ve-zarea-box' + (follows ? ' follows' : '')}
        style={{
          left: `${(cx - h) * 100}%`,
          top: `${(cy - h) * 100}%`,
          width: `${2 * h * 100}%`,
          height: `${2 * h * 100}%`,
        }}
        onPointerDown={(e) => drag(e, false)}
      >
        <b className="ve-zarea-k" onPointerDown={(e) => drag(e, true)} />
      </i>
      {follows && <small className="ve-zarea-tag">Follows the cursor</small>}
    </div>
  );
}

// A picture of take `c` about `s` seconds in (its filmstrip's nearest, or
// its poster), or a picture's own.
function pictureOf(store, c, s) {
  if (!store) return null;
  if (c.kind === 'image')
    return store.hrefNow?.(c.asset) || store.posterUrl?.(c.asset) || null;
  const film = store.thumbsNow?.(c.asset);
  const near = film?.list?.length
    ? film.list[clamp(Math.round(s / film.step), 0, film.list.length - 1)] ||
      film.list.find(Boolean)
    : null;
  return near?.url || store.posterUrl?.(c.asset) || null;
}

/** The cursor's styles, each a tile showing it, and its colour for those
    drawn in one. */
function CursorStyles({ c, set }) {
  const style = styleOf(c.cst);
  const colour = colourOf(c.cc);
  return (
    <>
      <div
        className="ve-cur-styles"
        style={{ gridColumn: '1 / -1' }}
        role="radiogroup"
        aria-label="Cursor style"
      >
        {CURSOR_STYLES.map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={style === id}
            className={'ve-cur-style' + (style === id ? ' on' : '')}
            data-tip={name}
            onClick={() => set({ cst: id === 'mac' ? undefined : id })}
          >
            <span
              className="ve-cur-pic"
              dangerouslySetInnerHTML={{
                __html: cursorSvg('arrow', 36, id, colour, true),
              }}
            />
            <small>{name}</small>
          </button>
        ))}
      </div>
      {takesColour(style) && (
        <div
          className="ve-cur-colours"
          style={{ gridColumn: '1 / -1' }}
          role="radiogroup"
          aria-label="Cursor colour"
        >
          {CURSOR_COLOURS.map((h, i) => (
            <button
              key={h}
              type="button"
              role="radio"
              aria-checked={colour === h}
              aria-label={COLOUR_NAMES[i]}
              data-tip={COLOUR_NAMES[i]}
              className={'ve-cur-colour' + (colour === h ? ' on' : '')}
              style={{ background: h }}
              onClick={() =>
                set({ cc: h === CURSOR_COLOURS[0] ? undefined : h })
              }
            />
          ))}
        </div>
      )}
    </>
  );
}

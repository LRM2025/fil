import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './ui.jsx';
import { captureEnds, captureTitle, regionCrop } from './agentCapture.js';
import {
  canCapture,
  frameOf,
  pickedStream,
  recordStream,
  stillFile,
} from './agentCaptureRun.js';
import './capture.css';

/* A reply's capture of the screen (agentCapture.js): what it records or
   takes a picture of, and Start, the person's yes each time. Then, as it
   goes: the browser's picker, the area to keep for a region, dragged over
   a picture of the screen (RegionPick), the recording's time with Stop,
   and where it landed. A recording that goes with the reply's browser task
   starts that task too, and stops once it's done. Shown in the canvas's
   chat (ChatPanel.jsx: onto the canvas) and the video editor's Agent tab
   (video/AgentTab.jsx: into the video at the playhead): `keep(got)` puts
   what it took there, `done` ({ label, show }) says where the reply's last
   one is, and `where` how the card says it. */

const clock = (s) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const LIVE = ['finding', 'count', 'rec', 'saving'];

export default function CaptureCard({
  m,
  editable,
  keep: put,
  done = null,
  where = 'canvas',
}) {
  const cap = m.plan.capture;
  const [phase, setPhase] = useState('idle');
  const [note, setNote] = useState('');
  const [secs, setSecs] = useState(0);
  const [region, setRegion] = useState(null);
  const stopRef = useRef(null);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const shot = cap.kind === 'screenshot';
  const set = (p) => !gone.current && setPhase(p);

  const askRegion = (still) =>
    new Promise((done) => setRegion({ still, done }));
  const keep = (got) => put({ ...got, name: cap.name || null, message: m.id });

  // Recording: until it's stopped (here, or by the browser's Stop sharing)
  // or its length's up.
  const record = async (run, crop) => {
    set('rec');
    const t0 = performance.now();
    const tick = setInterval(
      () => !gone.current && setSecs((performance.now() - t0) / 1000),
      250,
    );
    await Promise.race([
      run.ended,
      new Promise((r) => (stopRef.current = r)),
      ...(cap.seconds
        ? [new Promise((r) => setTimeout(r, cap.seconds * 1000))]
        : []),
    ]);
    clearInterval(tick);
    stopRef.current = null;
    set('saving');
    const take = await run.finish();
    await keep({ kind: 'record', take, crop });
    set('idle');
  };

  const go = async () => {
    setNote('');
    set('finding');
    let stream = null;
    try {
      let still = null,
        crop = null;
      stream = await pickedStream(cap);
      if (shot || cap.target === 'region') still = await frameOf(stream);
      if (cap.target === 'region') {
        crop = await askRegion(still);
        if (!crop) {
          stream.getTracks().forEach((t) => t.stop());
          return set('idle');
        }
      }
      if (shot) {
        stream.getTracks().forEach((t) => t.stop());
        set('saving');
        await keep({
          kind: 'screenshot',
          file: await stillFile(still, cap.name || 'Screenshot', crop),
        });
        return set('idle');
      }
      set('count');
      const run = recordStream(stream);
      stream = null;
      await record(run, crop);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      if (gone.current) return;
      set('idle');
      // Cancelled in the browser's picker: nothing to say.
      if (e?.name !== 'NotAllowedError' && e?.name !== 'AbortError')
        setNote(e?.message || 'The screen couldn’t be captured.');
    }
  };

  const now =
    phase === 'finding'
      ? cap.target === 'region'
        ? 'Getting the screen'
        : 'Finding what to capture'
      : phase === 'count'
        ? 'Starting in a moment'
        : phase === 'rec'
          ? `Recording ${clock(secs)}`
          : phase === 'saving'
            ? 'Putting it on the canvas'
            : null;
  return (
    <div
      className="lv-wfr lv-browse lv-capture"
      data-live={LIVE.includes(phase) || undefined}
    >
      <div className="lv-browse-task">
        <Icon
          name={shot ? (cap.target === 'region' ? 'crop' : 'image') : 'monitor'}
        />
        <span>
          <b>{captureTitle(cap)}</b>
          {captureEnds(cap) && !done && <small>{captureEnds(cap)}</small>}
        </span>
      </div>
      {now ? (
        <div className="lv-wfr-end">
          <p className="lv-wfr-now" aria-live="polite">
            <span className="lv-wfr-shimmer">{now}</span>
          </p>
          {phase === 'rec' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => stopRef.current?.()}
            >
              <Icon name="square" />
              Stop
            </button>
          )}
        </div>
      ) : done ? (
        <div className="lv-wfr-end">
          <span className="lv-capture-done">{done.label}</span>
          <span className="lv-capture-acts">
            {done.show && (
              <button type="button" className="btn btn-sm" onClick={done.show}>
                Show
              </button>
            )}
            {editable && canCapture() && (
              <button type="button" className="btn btn-sm" onClick={go}>
                {shot ? 'Take another' : 'Record again'}
              </button>
            )}
          </span>
        </div>
      ) : editable && canCapture() ? (
        <div className="lv-wfr-end">
          <span className={note ? 'lv-capture-bad' : undefined}>
            {note ||
              (where === 'video'
                ? 'Free · goes in at the playhead'
                : 'Free · stays on this canvas')}
          </span>
          <button type="button" className="btn btn-sm btn-primary" onClick={go}>
            {shot ? 'Take screenshot' : 'Start'}
          </button>
        </div>
      ) : (
        <p className="lv-browse-note">
          {editable
            ? `Open this ${where === 'video' ? 'video' : 'canvas'} in Chrome, Edge or Safari to capture the screen.`
            : `Proposed: ${captureTitle(cap).toLowerCase()}.`}
        </p>
      )}
      {region &&
        createPortal(
          <RegionPick
            still={region.still}
            onDone={(crop) => {
              setRegion(null);
              region.done(crop);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

/** The area of a screen to keep, dragged over a picture of it: resolves
    with frame.js crop shares, or null for Cancel (Esc). */
function RegionPick({ still, onDone }) {
  const img = useRef(null);
  const [box, setBox] = useState(null);
  const drag = useRef(null);
  const url = useState(() => still.canvas.toDataURL('image/jpeg', 0.9))[0];
  const crop = box ? regionCrop(box, still.w, still.h) : null;
  // Pointer → picture pixels.
  const at = (e) => {
    const r = img.current.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(still.w, ((e.clientX - r.left) / r.width) * still.w),
      ),
      y: Math.max(
        0,
        Math.min(still.h, ((e.clientY - r.top) / r.height) * still.h),
      ),
    };
  };
  useEffect(() => {
    const keys = (e) => {
      if (e.key === 'Escape') onDone(null);
      else if (e.key === 'Enter' && crop) onDone(crop);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [crop, onDone]);
  // The box as shares of the picture, for drawing over it.
  const pct = (v, of) => `${(v / of) * 100}%`;
  const shown = box && {
    left: pct(Math.min(box.x, box.x + box.w), still.w),
    top: pct(Math.min(box.y, box.y + box.h), still.h),
    width: pct(Math.abs(box.w), still.w),
    height: pct(Math.abs(box.h), still.h),
  };
  return (
    <div
      className="lv-region"
      role="dialog"
      aria-label="Pick the area to capture"
    >
      <div className="lv-region-stage">
        <div
          className="lv-region-pic"
          // As large as fits above the bar, its own shape.
          style={{
            aspectRatio: `${still.w} / ${still.h}`,
            width: `min(calc(100vw - 48px), calc((100vh - 96px) * ${still.w / still.h}))`,
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = at(e);
            drag.current = p;
            setBox({ x: p.x, y: p.y, w: 0, h: 0 });
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const p = at(e);
            setBox({
              x: drag.current.x,
              y: drag.current.y,
              w: p.x - drag.current.x,
              h: p.y - drag.current.y,
            });
          }}
          onPointerUp={() => (drag.current = null)}
        >
          <img ref={img} src={url} alt="" draggable={false} />
          {shown && (
            <div className="lv-region-box" style={shown}>
              <span>
                {Math.round(Math.abs(box.w))} × {Math.round(Math.abs(box.h))}
              </span>
            </div>
          )}
        </div>
      </div>
      <div className="lv-region-bar">
        <span>
          {crop ? 'Drag again to change it.' : 'Drag over the area to keep.'}
        </span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onDone(null)}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!crop}
          onClick={() => onDone(crop)}
        >
          Use this area
        </button>
      </div>
    </div>
  );
}

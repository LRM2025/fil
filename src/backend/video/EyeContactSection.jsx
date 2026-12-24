import { money } from '../../data/money.js';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from '../ui.jsx';
import { Section, Label } from '../design/designFields.jsx';
import { want, release } from './fileCache.js';
import { EYE_MODEL, eyeName } from './eyeCloud.js';
// With the panel, not on demand: a part loaded on demand is gone from a
// tab open since before Fil's newest build ("Failed to fetch dynamically
// imported module").
import { realEyes } from './realEyes.js';
import { isStaleBuild } from '../newBuild.js';
import './videoLook.css';

/* A video's eye contact in its Edit tab (VideoLook.jsx), by NVIDIA Maxine
   (server/eyeContact.js): NVIDIA redraws the eyes looking into the lens
   wherever they look within 20° of it, blinks and looks further away left
   as they were. Its price is on the button that starts it; it runs in the
   cloud for about as long as the video and keeps going if this is closed.
   NVIDIA's irises come back flatter than an eye, so this browser then puts
   the take's own back where NVIDIA aims them (realEyes.js), and that video,
   kept as the run's, goes beside this one and opens; one closed before is put
   back when it's next opened here. `eyes` is the canvas's: run(op, payload)
   (quote, start, status, real, source), done(assetId, from) (placed beside
   `from`, given back to show), asset(id) (a library file, with its link) and
   fileMax. A video eye contact made says so, and in the video editor can be
   made again from its take (Make again, at its price): the new video takes its
   place in the clip. */

const clock = (s) => {
  const r = Math.max(0, Math.round(s || 0));
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
};
// About how long NVIDIA takes: a little over the video, after starting up.
const estimate = (seconds) => 20 + seconds * 1.2;

/* Runs on their way, by take (its library file's id), kept here rather
   than in the panel: a run goes on to its end (NVIDIA's video, the take's
   own eyes put back, kept and shown: in the video editor, put in its clip)
   when another clip is picked while it goes, and a panel for its take,
   opened again, shows how it's going. Each: { job, at, making ({ k }, 0–1:
   the eyes going back in), err, show (the newest panel's onShow), fail
   (told why, once, when one started from the recorder fails) }. */
const runs = new Map();
const heard = new Set();
function setRun(id, patch) {
  if (patch) runs.set(id, { ...runs.get(id), ...patch });
  else runs.delete(id);
  heard.forEach((f) => f());
}
const hear = (f) => (heard.add(f), () => heard.delete(f));
// A run's place in `runs`: its take's id, or, made again, the eye contact
// video it takes the place of (`asset.key`: that's the clip's file, so its
// panel shows how the new one is going).
const keyOf = (asset) => asset.key || asset.id;
function failed(id, err) {
  runs.get(id)?.fail?.(err);
  setRun(id, { job: null, making: null, err, fail: null });
}
// The take's own eyes go back in one take at a time: each needs both its
// videos and two face landmarkers in this tab, and a whole edit's cameras
// (CamerasSection.jsx) would otherwise finish together.
let turns = Promise.resolve();
function inTurn(work) {
  const turn = turns.then(work, work);
  turns = turn.catch(() => {});
  return turn;
}
/** Resolves once take `id` has no run on its way (made, or failed). */
export const eyesOver = (id) =>
  new Promise((ok) => {
    const look = () => {
      const r = runs.get(id);
      if (r?.job || r?.making) return;
      heard.delete(look);
      ok();
    };
    heard.add(look);
    look();
  });

/** Run `job` on take `asset`, looked at every few seconds until it's done:
    NVIDIA's video, once made, has the take's own eyes put back. */
async function follow(asset, eyes, job) {
  for (;;) {
    await new Promise((ok) => setTimeout(ok, 4000));
    if (runs.get(keyOf(asset))?.job !== job) return;
    let s;
    try {
      s = await eyes.run('status', { job });
    } catch {
      // Tried again on the next look.
      continue;
    }
    if (s.status === 'completed' && s.asset)
      return s.real
        ? show(asset, eyes, s.asset)
        : putBack(asset, eyes, job, s.asset);
    if (s.status === 'failed')
      return failed(
        keyOf(asset),
        `${s.error || 'Eye contact couldn’t be made.'}`,
      );
  }
}

/** Library video `id` (made from take `asset`) kept beside it and shown. */
async function show(asset, eyes, id) {
  try {
    const a = await eyes.done(id, asset);
    const r = runs.get(keyOf(asset));
    setRun(keyOf(asset), null);
    if (a) r?.show?.(a);
  } catch (e) {
    failed(
      keyOf(asset),
      e?.message ||
        'The eye contact video couldn’t be opened. It’s in your library.',
    );
  }
}

/** Run `job`'s video (NVIDIA's, library file `id`) with take `asset`'s own
    eyes put back, kept as the run's, then shown. When they can't be, why
    shows, NVIDIA's stays in the library, and they're tried again when it's
    next opened. */
async function putBack(asset, eyes, job, id) {
  let pct = 0;
  const making = (k) => {
    if (Math.round(k * 100) === pct) return;
    pct = Math.round(k * 100);
    setRun(keyOf(asset), { making: { k } });
  };
  setRun(keyOf(asset), { job, making: { k: 0, wait: true }, err: '' });
  const work = async () => {
    setRun(keyOf(asset), { making: { k: 0 } });
    const [nvidia, own] = await Promise.all([
      eyes.asset(id),
      asset.url ? asset : eyes.asset(asset.id),
    ]);
    if (!nvidia?.url || !own?.url)
      throw new Error('The videos couldn’t be read.');
    const f = want(own.id, () => own.url, { now: true });
    let file;
    try {
      const [take, made] = await Promise.all([
        f.promise.then(() => f.blob),
        fetch(nvidia.url).then((r) => {
          if (!r.ok) throw new Error('NVIDIA’s video couldn’t be read.');
          return r.blob();
        }),
      ]);
      file = await realEyes(take, made, {
        name: eyeName(asset.name),
        most: eyes.fileMax,
        progress: (k) => making(k * 0.85),
      });
    } finally {
      release(f);
    }
    return (
      (
        await eyes.run('real', {
          job,
          file,
          onProgress: (k) => making(0.85 + k * 0.15),
        })
      ).asset || id
    );
  };
  let shown;
  try {
    shown = await inTurn(work);
  } catch (e) {
    const why = isStaleBuild(e)
      ? 'Fil has a new version: reload this page, then press Open eye contact video.'
      : String(e?.message || '').trim();
    return failed(
      keyOf(asset),
      `Your own eyes couldn’t go back in.${why ? ` ${why}${/[.!?)]$/.test(why) ? '' : '.'}` : ''} NVIDIA’s video is in your library as it made it.`,
    );
  }
  await show(asset, eyes, shown);
}

/** Eye contact on take `asset` started without its panel (ticked in the
    video editor's recorder: RecordAgain.jsx TakeAdds), within `promised` cents,
    the price Use take showed; followed here, so the take's Eye contact section
    shows how it's going or why it couldn't start, and `onShow(a)` gets the
    video made, `onFail(why)` why it wasn't. Whether it started; throws when it
    couldn't. */
export async function fixEyes(
  asset,
  eyes,
  { promised = null, onShow, onFail } = {},
) {
  if (runs.get(asset.id)?.job) return true;
  setRun(asset.id, null);
  try {
    const q = await eyes.run('quote', { fileId: asset.id });
    if (q.done) {
      setRun(asset.id, {
        job: q.done.job,
        at: Date.now(),
        show: onShow,
        fail: onFail,
      });
      q.done.real
        ? show(asset, eyes, q.done.asset)
        : putBack(asset, eyes, q.done.job, q.done.asset);
      return true;
    }
    if (promised != null && q.credits > promised)
      throw new Error(
        `Eye contact would cost ${money(q.credits)} for this take: start it from its inspector.`,
      );
    const out = await eyes.run('start', { fileId: asset.id, quote: q.token });
    setRun(asset.id, {
      job: out.job,
      at: Date.now(),
      making: null,
      err: '',
      show: onShow,
      fail: onFail,
    });
    follow(asset, eyes, out.job);
    return true;
  } catch (e) {
    failed(asset.id, e?.message || 'Eye contact couldn’t start.');
    throw e;
  }
}

/** Eye contact made again for video `made` (eye contact's own, in a clip)
    from the take it was made of (`from`: { id, name }), at the price
    `quote` gave: a new run on the take, followed under `made`'s id, so
    its clip's Eye contact section shows how it's going and `onShow(a)`
    gets the new video, to take `made`'s place in the clip. Throws when it
    can't start. */
async function againEyes(made, from, eyes, { quote, onShow } = {}) {
  if (runs.get(made.id)?.job) return true;
  setRun(made.id, null);
  const out = await eyes.run('start', {
    fileId: from.id,
    again: made.id,
    quote,
  });
  setRun(made.id, {
    job: out.job,
    at: Date.now(),
    making: null,
    err: '',
    show: onShow,
  });
  follow({ ...from, key: made.id }, eyes, out.job);
  return true;
}

export default function EyeContactSection({ asset, eyes, onShow, onOff }) {
  // The price (`done`: made before, free).
  const [quote, setQuote] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);
  // This take's run, if one's on its way, or how the last one failed.
  const r = useSyncExternalStore(hear, () => runs.get(asset.id) || null);
  const run = r?.job ? r : null;
  const making = r?.making || null;
  // Made by eye contact: its eyes are on the lens already.
  const applied = asset.model === EYE_MODEL;
  // Made again: the take it was made from and the price of a new run on
  // it, whose video takes this one's place in the clip.
  const [redo, setRedo] = useState(null);
  useEffect(() => {
    if (!applied || !onOff || run) return;
    let on = true;
    setRedo(null);
    (async () => {
      const { from } = await eyes.run('source', { fileId: asset.id });
      if (!from) return;
      const q = await eyes.run('quote', { fileId: from.id, again: asset.id });
      if (on && !q.done) setRedo({ from, quote: { ...q, at: Date.now() } });
    })().catch(() => {});
    return () => {
      on = false;
    };
  }, [asset.id, applied, run?.job]);
  async function again() {
    if (busy || run || !redo) return;
    setErr('');
    setBusy(true);
    try {
      let q = redo.quote;
      if (Date.now() - q.at > 4 * 60_000) {
        const fresh = {
          ...(await eyes.run('quote', {
            fileId: redo.from.id,
            again: asset.id,
          })),
          at: Date.now(),
        };
        setRedo({ from: redo.from, quote: fresh });
        if (fresh.credits !== q.credits) return;
        q = fresh;
      }
      await againEyes(asset, redo.from, eyes, { quote: q.token, onShow });
    } catch (e) {
      setErr(e?.message || 'Eye contact couldn’t start.');
    } finally {
      setBusy(false);
    }
  }
  // Shown, when the run's done, by the newest panel for its take.
  useEffect(() => {
    const x = runs.get(asset.id);
    if (x) x.show = onShow;
  });
  const ask = () =>
    eyes
      .run('quote', { fileId: asset.id })
      .then((q) => ({ ...q, at: Date.now() }));
  // Asked again once a run here is over (made before now, or failed).
  useEffect(() => {
    if (run || applied) return;
    let on = true;
    setQuote(null);
    setErr('');
    ask().then(
      (q) => on && setQuote(q),
      (e) =>
        on &&
        setErr(e?.message || 'Eye contact isn’t available for this video.'),
    );
    return () => {
      on = false;
    };
  }, [asset.id, run?.job, applied]);
  // NVIDIA's time ticking.
  useEffect(() => {
    if (!run || making) return;
    const second = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(second);
  }, [run?.job, !!making]);
  async function start() {
    if (busy || run || !quote) return;
    setErr('');
    setRun(asset.id, null);
    setBusy(true);
    try {
      if (quote.done) {
        setRun(asset.id, { job: quote.done.job, at: Date.now(), show: onShow });
        return void (quote.done.real
          ? await show(asset, eyes, quote.done.asset)
          : await putBack(asset, eyes, quote.done.job, quote.done.asset));
      }
      let q = quote;
      // A price asked for over 4 minutes ago (it holds for 5) is asked
      // again; changed, it shows for another click.
      if (Date.now() - q.at > 4 * 60_000) {
        const fresh = await ask();
        setQuote(fresh);
        if (fresh.done || fresh.credits !== q.credits) return;
        q = fresh;
      }
      const out = await eyes.run('start', { fileId: asset.id, quote: q.token });
      setRun(asset.id, {
        job: out.job,
        at: Date.now(),
        making: null,
        err: '',
        show: onShow,
      });
      follow(asset, eyes, out.job);
    } catch (e) {
      setErr(e?.message || 'Eye contact couldn’t start.');
    } finally {
      setBusy(false);
    }
  }
  const took = run ? (Date.now() - run.at) / 1000 : 0;
  const about = estimate((quote || redo?.quote)?.seconds || 0);
  const pct = making
    ? Math.round(making.k * 100)
    : Math.round(Math.min(95, (took / about) * 100));
  return (
    <Section title="Eye contact">
      <Label tone="fx-hint lv-vl-note">
        {making?.wait
          ? 'Your own eyes go back in after the takes before this one. Keep this open: it’s made in this browser.'
          : making
            ? `Putting your own eyes back in · ${pct}%. Keep this open: it’s made in this browser.`
            : run
              ? `NVIDIA is redrawing your eyes · ${clock(took)} of about ${clock(about)}. Then your own go back in where it aims them.`
              : r?.err ||
                err ||
                (applied
                  ? 'Eye contact is on: this is your take with its eyes turned to the lens.'
                  : quote?.done
                    ? quote.done.real
                      ? 'Made before: it’s in your library, ready to open.'
                      : 'NVIDIA’s is ready: your own eyes go back in as it opens.'
                    : 'NVIDIA turns your eyes to the lens wherever you look within 20° of it, keeping your own irises and their reflections. Blinks and looks further away stay as they were.')}
      </Label>
      {applied && !run && !making ? (
        onOff ? (
          <div className="lv-vl-eyes-row">
            <button type="button" className="btn btn-sm" onClick={onOff}>
              Use my own eyes
            </button>
            {redo && (
              <button
                type="button"
                className="btn btn-sm lv-vl-eyes"
                disabled={busy}
                onClick={again}
              >
                {busy ? <span className="spin" /> : <Icon name="scan-eye" />}
                Make again
                <span className="lv-vl-cost">{money(redo.quote.credits)}</span>
              </button>
            )}
          </div>
        ) : null
      ) : run || making ? (
        <div
          className="lv-vl-bar"
          role="progressbar"
          aria-label={
            making ? 'Putting your own eyes back in' : 'Redrawing your eyes'
          }
          aria-valuenow={pct}
        >
          <i style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-sm btn-primary lv-vl-eyes"
          disabled={!quote || busy}
          onClick={start}
        >
          {busy ? <span className="spin" /> : <Icon name="scan-eye" />}
          {quote?.done ? 'Open eye contact video' : 'Fix eye contact'}
          {quote && (
            <span className="lv-vl-cost">
              {quote.done ? 'free' : <>{money(quote.credits)}</>}
            </span>
          )}
        </button>
      )}
    </Section>
  );
}

/** The takes eye contact is being made of (their files' ids, as one
    string), and `hearEyes(fn)`, told when that may have changed: the
    timeline marks their clips as working (clipMarks.js). */
export const eyesMaking = () =>
  [...runs]
    .filter(([, r]) => r.job || r.making)
    .map(([id]) => id)
    .join(' ');
export const hearEyes = hear;

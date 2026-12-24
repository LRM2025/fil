import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon } from '../ui.jsx';
import { Select } from '../design/designFields.jsx';
import * as E from './edit.js';
import { closeDoes, recScrim, takeFit, takeName } from './record.js';
import { PartsBar, TakeAdds, UseTake } from './RecordAgain.jsx';
import { keptUnder, takeCredits } from './rerecord.js';
import TakeTrim, { useTakeFit } from './TakeTrim.jsx';
import RecSetup, { Tick } from './RecSetup.jsx';
import { CheckWords, KeepPart, useTakeWords } from './TakeWords.jsx';
import { marksLine, reachIn, takeMarks } from './takeWords.js';
import { hearTake, keptOf } from './takeTrim.js';
import {
  COUNT,
  LEAD_IN,
  NO_MIC,
  Said,
  TakeControls,
  access,
  clock,
  devices,
  load,
  micChoices,
  save,
  togglePlay,
  trouble,
} from './RecordKit.jsx';
import { soundFile, soundType } from './recNode.js';
import { CleanAfter, CleanVoice } from './CleanUp.jsx';
import { mediabunny } from './media.js';
import Prompter, {
  PrompterToggle,
  TimedScript,
  usePrompterPrefs,
} from './Prompter.jsx';
import { usePrompterApi } from './prompterHost.js';
import { scriptOf } from './prompter.js';
import { pauseStop } from './quiet.js';
import './record.css';
import './recNode.css';

/* A voice recording into a node on the canvas (recNode.js): the microphone
   to use (the one picked last, kept with the video editor's recorders'),
   its level, the sound drawn as it comes in, a countdown, then the take
   played back, drawn whole, to use or record again. Used, it goes into the
   library (`onTake`) and the node becomes its sound. */

// The sound's bitrate: clear speech, about 1 MB a minute.
const SOUND_BITS = 128_000;
// Bars drawn a second while it records (the newest on the right).
const BARS_PER_S = 20;

// A take's length read back (a recorder's WebM says none), and its file put
// in good order: remuxed so its length is known and it seeks.
async function keepSound(blob, name) {
  const { name: file, type } = soundFile(blob.type, name);
  try {
    const mb = await mediabunny();
    const webm = type === 'audio/webm';
    const input = new mb.Input({
      source: new mb.BlobSource(blob),
      formats: mb.ALL_FORMATS,
    });
    const output = new mb.Output({
      format: webm
        ? new mb.WebMOutputFormat()
        : type === 'audio/ogg'
          ? new mb.OggOutputFormat()
          : new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: new mb.BufferTarget(),
    });
    const conv = await mb.Conversion.init({ input, output });
    if (!conv.isValid) throw new Error('It can’t be remuxed.');
    await conv.execute();
    return new File([output.target.buffer], file, { type });
  } catch {
    return new File([blob], file, { type });
  }
}

// Peaks of sound `buf` (an AudioBuffer) in `n` steps, 0–1.
function peaksOf(buf, n) {
  const ch = buf.getChannelData(0);
  const step = Math.max(1, Math.floor(ch.length / n));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let p = 0;
    for (let j = i * step, end = Math.min(ch.length, j + step); j < end; j += 4)
      p = Math.max(p, Math.abs(ch[j]));
    out[i] = p;
  }
  return out;
}
// Level 0–1 from peak `p` (as the meter reads it, -54 dB to 0).
const levelOfPeak = (p) =>
  Math.max(0, Math.min(1, (20 * Math.log10(Math.max(p, 1e-4)) + 54) / 54));

// Bars `bars` (0–1) drawn on canvas `cv`, the ones before `played` (a share)
// brighter: the newest as many as fit (`whole`: all of them, as many as fit
// in their place).
function drawBars(cv, bars, played = 1, whole = false) {
  const W = Math.round(cv.clientWidth * devicePixelRatio),
    H = Math.round(cv.clientHeight * devicePixelRatio);
  if (!W || !H) return;
  if (cv.width !== W || cv.height !== H) {
    cv.width = W;
    cv.height = H;
  }
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const style = getComputedStyle(cv);
  const on = style.getPropertyValue('--on').trim() || '#fff';
  const off = style.getPropertyValue('--off').trim() || 'rgba(255,255,255,.35)';
  const gap = 3 * devicePixelRatio,
    bw = 3 * devicePixelRatio;
  const n = Math.floor((W + gap) / (bw + gap));
  let list = bars.length > n ? bars.slice(bars.length - n) : bars;
  if (whole && bars.length > n) {
    // Each bar the loudest of its share.
    list = Array.from({ length: n }, (_, i) => {
      let p = 0;
      for (
        let j = Math.floor((i * bars.length) / n),
          end = Math.floor(((i + 1) * bars.length) / n);
        j < end;
        j++
      )
        p = Math.max(p, bars[j]);
      return p;
    });
  }
  // A short take fills from the left; a long one scrolls.
  const x0 = 0;
  for (let i = 0; i < list.length; i++) {
    const h = Math.max(2 * devicePixelRatio, list[i] * H * 0.9);
    ctx.fillStyle = (i + 0.5) / list.length <= played ? on : off;
    const x = x0 + i * (bw + gap);
    ctx.beginPath();
    ctx.roundRect(x, (H - h) / 2, bw, h, bw / 2);
    ctx.fill();
  }
}

/** `name`: the node's; `onTake(file, { progress, len, clean })` keeps it,
    resolving once it's in (throwing when it can't be), `clean` what to
    clean up once it's in (CleanUp.jsx) where `canClean`; `voice`: the
    node's clean voice ({ on, opts, set(auto) }, recNode.js `rec.auto`);
    `max`: the largest file kept; `onClose`. `inEdit`: the video editor's;
    `clip`, its voice clip, recorded again when it has an `rr` (rerecord.js):
    its take fitted to its part on review, as a camera's is (TakeTrim.jsx),
    `mix` what's known of what plays under it, and counted in by what plays
    before it (`countIn`, Recorder.jsx's). */
export default function MicRecorder({
  name,
  onTake,
  onClose,
  max,
  canClean,
  voice,
  inEdit = false,
  match = null,
  parts = null,
  clip = null,
  mix = null,
  countIn = null,
}) {
  const redo = !!clip?.rr;
  const span = redo && clip.rr.b > clip.rr.a ? clip.rr.b - clip.rr.a : 0;
  const sp = clip ? E.speedOf(clip) : 1;
  const spanIn = span * sp;
  const cleanOn = !!(canClean && voice?.on);
  const [kept] = useState(load);
  const [phase, setPhase] = useState(() =>
    !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder
      ? 'unsupported'
      : 'start',
  );
  const [why, setWhy] = useState('');
  const [mics, setMics] = useState([]);
  const [mic, setMic] = useState(
    kept.mic && kept.mic !== NO_MIC ? kept.mic : '',
  );
  const [count, setCount] = useState(kept.micCount !== false);
  // Recorded again: counted in by the original's sound when that's ticked
  // (Recorder.jsx; off to start with).
  const [leadIn, setLeadIn] = useState(kept.countIn === true);
  const canLead = redo && !!countIn && clip.rr.a > 0.05;
  const leading = canLead && leadIn && count;
  const lead = useRef(null);
  // Recorded again: stopped at the first pause past its part, as a camera's take is.
  const [onTime, setOnTime] = useState(kept.onTime !== false);
  const target = redo && onTime && span ? span : null;
  // As a camera's (Recorder.jsx), kept with its: the quiet before the first
  // word left out on review; Use take going on to the next part (or
  // staying for another take); and Check words, each take's words heard
  // as it records, for review to mark its fillers and what's said again
  // and to keep a part of it to the end of a sentence.
  const [trimQuiet, setTrimQuiet] = useState(kept.trimQuiet !== false);
  const [nextPart, setNextPart] = useState(kept.nextPart !== false);
  const [checkWords, setCheckWords] = useState(kept.words !== false);
  // More than one part (a long stretch, or one said a sentence at a time).
  const multi = (parts?.list.length || 0) > 1;
  const [left, setLeft] = useState(0);
  const [take, setTake] = useState(null);
  const [pct, setPct] = useState(null);
  const [full, setFull] = useState(false);
  // A take recorded again, on review: its sound heard here, its fit to its
  // part, and kept whole.
  const { hearing, fit, setFit, fitFrom, slide, wholeIn, spanNow, wholeTick } =
    useTakeFit({
      take,
      on: redo,
      spanIn,
      w0: (clip?.rr?.w0 || 0) * sp,
      fromStart: !trimQuiet,
      took: take?.len || 0,
      matching: !!match?.on,
    });
  const stream = useRef(null);
  // The teleprompter, read from as the voice records.
  const [prompt, setPrompt] = usePrompterPrefs();
  // (The same from one draw to the next: Prompter is memo.)
  const promptClose = useCallback(() => setPrompt({ on: false }), [setPrompt]);
  const level = useRef(null);
  const meter = useRef(null);
  // The bar under a take, moved as it records (begin's tick).
  const prog = useRef(null);
  const wave = useRef(null);
  const bars = useRef([]);
  // What it hears before it records.
  const hear = useRef([]);
  const rec = useRef(null);
  const timers = useRef([]);
  const gone = useRef(false);
  const takeA = useRef(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const reviewing = phase === 'review' || phase === 'saving';
  // Its words checked as it records (TakeWords.jsx), against its script.
  const timed = useContext(TimedScript);
  const prompterApi = usePrompterApi();
  const canCheck = redo && !!prompterApi;
  const micTrack = stream.current?.getAudioTracks()[0] || null;
  const said = useTakeWords({
    on: canCheck && checkWords && !!micTrack,
    api: prompterApi,
    track: micTrack,
    phase,
  });
  const script = useMemo(() => {
    if (!timed?.text) return null;
    const sc = scriptOf(timed.text);
    return {
      n: sc.words.map((w) => w.n),
      t: sc.words.map((w) => sc.lines[w.line].parts[w.part].t),
      times: timed.orig || timed.times || [],
    };
  }, [timed]);
  // On review: its fillers, what's said again and its long pauses marked.
  const marks = useMemo(
    () =>
      reviewing && redo && hearing
        ? takeMarks({
            words: said.words,
            levels: hearing.levels,
            said: hearing.said,
            script: script?.n || [],
          })
        : [],
    [reviewing, redo, hearing, said.words, script],
  );
  // Keep this part: what's kept of it (to the end of a sentence, its words
  // checked) and where the rest of its part starts, recorded next; none
  // when it all fits or little's left (Recorder.jsx's).
  const keepPlan = useMemo(() => {
    if (!reviewing || !redo || !fit || !hearing?.said || match?.on) return null;
    const L = hearing.len || take?.len || 0;
    const k = keptOf(fit, L, spanNow, hearing.said);
    if (k.to <= hearing.said[0] + 0.5) return null;
    const r =
      said.words?.length && script?.n.length
        ? reachIn(said.words, script.n, k.to, { texts: script.t })
        : null;
    if (r && r.last >= script.n.length - 1) return null;
    const to = r ? Math.min(k.to, r.end + 0.35) : k.to;
    const end = clip.rr.a + (to - fit.off) / sp;
    const first =
      r && script.times[r.last + 1] != null
        ? clip.rr.a + script.times[r.last + 1]
        : null;
    const left = clip.rr.b - Math.max(first ?? end, end);
    return left >= 1.5
      ? {
          to,
          end: Math.round(end * 1000) / 1000,
          first: first == null ? null : Math.round(first * 1000) / 1000,
          left,
        }
      : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reviewing,
    redo,
    fit,
    hearing,
    said.words,
    script,
    spanNow,
    take,
    match?.on,
  ]);
  useEffect(
    () =>
      save({
        ...load(),
        ...(mic ? { mic } : {}),
        micCount: count,
        ...(redo ? { onTime, trimQuiet, nextPart } : {}),
        ...(canCheck ? { words: checkWords } : {}),
        ...(canLead ? { countIn: leadIn } : {}),
      }),
    [mic, count, onTime, trimQuiet, nextPart, checkWords, leadIn],
  );

  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const quiet = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    lead.current?.stop();
    lead.current = null;
  };
  const stopStream = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    level.current?.ctx.close().catch(() => {});
    level.current = null;
  };
  const list = async () => {
    const d = await devices();
    if (!gone.current) setMics(d.mics);
  };

  // The microphone opened, its level read as it goes.
  const open = async (id = mic) => {
    stopStream();
    setPhase('opening');
    setWhy('');
    const want = (dev) => ({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(dev ? { deviceId: { exact: dev } } : {}),
      },
    });
    let s;
    try {
      s = await navigator.mediaDevices.getUserMedia(want(id));
    } catch (err) {
      // One picked before that's gone: the usual one.
      if (
        id &&
        (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')
      ) {
        try {
          s = await navigator.mediaDevices.getUserMedia(want(''));
          setMic('');
        } catch (again) {
          err = again;
        }
      }
      if (!s) {
        if (gone.current) return;
        setWhy(err?.message || '');
        setPhase(trouble(err));
        return;
      }
    }
    if (gone.current) return void s.getTracks().forEach((t) => t.stop());
    stream.current = s;
    try {
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(s).connect(an);
      level.current = { ctx, an, buf: new Float32Array(an.fftSize) };
    } catch {
      level.current = null;
    }
    // Unplugged while it's open: recording, the take so far is kept.
    s.getAudioTracks()[0]?.addEventListener('ended', () => {
      if (gone.current || stream.current !== s) return;
      if (rec.current?.state === 'recording') return void rec.current.stop();
      if (phaseRef.current === 'review' || phaseRef.current === 'saving')
        return;
      quiet();
      setPhase('lost');
    });
    setPhase('ready');
    list();
  };

  // Opened: straight to the microphone when it's allowed already, else
  // what the browser is about to ask.
  useEffect(() => {
    gone.current = false;
    list();
    if (phaseRef.current !== 'unsupported')
      (async () => {
        const st = await access('microphone');
        if (gone.current) return;
        if (st === 'granted') open();
        else setPhase(st === 'denied' ? 'denied' : 'ask');
      })();
    navigator.mediaDevices?.addEventListener?.('devicechange', list);
    return () => {
      gone.current = true;
      quiet();
      navigator.mediaDevices?.removeEventListener?.('devicechange', list);
      if (rec.current && rec.current.state !== 'inactive') {
        rec.current.onstop = null;
        rec.current.stop();
      }
      stopStream();
    };
  }, []);
  useEffect(() => () => take?.url && URL.revokeObjectURL(take.url), [take]);

  // The level, on the meter and as bars along the view (not through React).
  useEffect(() => {
    let raf = 0,
      lastBar = 0;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const a = level.current;
      let lv = 0;
      if (a) {
        a.an.getFloatTimeDomainData(a.buf);
        let peak = 0;
        for (let i = 0; i < a.buf.length; i++)
          peak = Math.max(peak, Math.abs(a.buf[i]));
        lv = levelOfPeak(peak);
      }
      meter.current?.style.setProperty('--lv', lv.toFixed(3));
      const p = phaseRef.current;
      const cv = wave.current;
      if (!cv || p === 'review' || p === 'saving') return;
      // A bar every 50 ms: kept while it records; before, what it hears
      // rolls by, dimmed.
      const list = p === 'rec' ? bars.current : hear.current;
      if (now - lastBar >= 1000 / BARS_PER_S) {
        list.push(lv);
        if (list === hear.current && list.length > 400)
          list.splice(0, list.length - 400);
        lastBar = now;
      }
      drawBars(cv, list, p === 'rec' ? 1 : 0);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // The take, drawn whole, the played part brighter.
  useEffect(() => {
    if (!take?.peaks) return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cv = wave.current,
        a = takeA.current;
      if (!cv) return;
      const d =
        a && Number.isFinite(a.duration) && a.duration > 0
          ? a.duration
          : take.len;
      drawBars(cv, take.peaks, a && d ? a.currentTime / d : 0, true);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [take]);

  /* Recording. */
  const begin = () => {
    const s = stream.current;
    if (!s) return;
    const type = soundType();
    let r;
    try {
      r = new MediaRecorder(s, {
        ...(type ? { mimeType: type } : {}),
        audioBitsPerSecond: SOUND_BITS,
      });
    } catch (err) {
      setWhy(err?.message || '');
      setPhase('error');
      return;
    }
    const chunks = [];
    let bytes = 0;
    r.ondataavailable = (e) => {
      if (!e.data?.size) return;
      chunks.push(e.data);
      bytes += e.data.size;
      // Short of the largest file kept.
      if (max > 0 && bytes > max * 0.94 && r.state === 'recording') {
        setFull(true);
        r.stop();
      }
    };
    const t0 = performance.now();
    r.onstop = async () => {
      quiet();
      const blob = new Blob(chunks, {
        type: (r.mimeType || type || 'audio/webm').split(';')[0],
      });
      const secs = (performance.now() - t0) / 1000;
      if (gone.current) return;
      if (!blob.size) return setPhase('ready');
      // Drawn whole from its sound (the bars recorded, until it's read).
      let peaks = Float32Array.from(bars.current);
      try {
        const ctx = new OfflineAudioContext(1, 1, 48000);
        const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
        peaks = Float32Array.from(peaksOf(buf, 400), levelOfPeak);
      } catch {
        /* the bars it had */
      }
      if (gone.current) return;
      setTake({ blob, url: URL.createObjectURL(blob), len: secs, peaks });
      setPhase('review');
    };
    rec.current = r;
    bars.current = [];
    setFull(false);
    r.start(500);
    setPhase('rec');
    setLeft(0);
    const onPause = target ? pauseStop(target) : null;
    // Drawn again when what the time shows changes, once a second (as the
    // camera's recorder), its bar moved by itself between.
    let shown = '';
    const tick = () => {
      if (rec.current !== r || r.state !== 'recording') return;
      const s2 = (performance.now() - t0) / 1000;
      const now = [
        Math.floor(s2),
        !target && !!span && s2 > span + 0.5,
        !!target && s2 >= target,
      ].join();
      if (now !== shown) {
        shown = now;
        setLeft(s2);
      }
      if (span > 0)
        prog.current?.style.setProperty('--p', Math.min(1, s2 / span));
      if (onPause) {
        const a = level.current;
        if (a) {
          a.an.getFloatTimeDomainData(a.buf);
          let sq = 0;
          for (let i = 0; i < a.buf.length; i++) sq += a.buf[i] * a.buf[i];
          onPause.hear(10 * Math.log10(sq / a.buf.length + 1e-12), s2);
        }
        if (onPause.stop(s2)) return void r.stop();
      }
      later(tick, 100);
    };
    later(tick, 100);
  };
  const start = () => {
    if (phase !== 'ready') return;
    if (!count) return begin();
    setPhase('count');
    setLeft(COUNT);
    if (!leading) {
      for (let i = 1; i <= COUNT; i++)
        later(() => (i === COUNT ? begin() : setLeft(COUNT - i)), i * 1000);
      return;
    }
    // Counted in by the original, as a camera's take is (Recorder.jsx).
    for (let i = 1; i < COUNT; i++) later(() => setLeft(COUNT - i), i * 1000);
    const end = performance.now() + COUNT * 1000;
    const to = clip.rr.a,
      from = Math.max(0, to - LEAD_IN);
    later(
      () => {
        const h = (lead.current = countIn(from, to));
        const wait = () => {
          const t = h.at();
          if ((t != null && t >= to - 0.01) || performance.now() > end + 1500) {
            lead.current?.stop();
            lead.current = null;
            begin();
          } else later(wait, 10);
        };
        wait();
      },
      Math.max(0, COUNT - (to - from)) * 1000,
    );
  };
  const cancelCount = () => {
    quiet();
    setPhase('ready');
  };
  const stop = () => rec.current?.state === 'recording' && rec.current.stop();
  const again = () => {
    setTake(null);
    setPct(null);
    setWhy('');
    bars.current = [];
    if (stream.current?.getAudioTracks()[0]?.readyState === 'live')
      setPhase('ready');
    else open(mic);
  };
  // Matched to the original's timing when that's ticked.
  // (Keep this part: `part`, up to where it says, the rest of its part next.)
  const use = async (part = null) => {
    if (!take || phase === 'saving') return;
    const withMatch = !!match?.on;
    setPhase('saving');
    setPct(null);
    setWhy('');
    try {
      // Where its speech is, heard here (on review already, else now), and
      // what of it goes in, where in its part (its fit on review).
      const h = !redo ? null : hearing || (await hearTake(take.blob));
      const file = await keepSound(
        take.blob,
        takeName('mic').replace(/^Recording/, 'Voice'),
      );
      const f =
        part && fit
          ? { ...fit, r: [fit.r[0], Math.min(fit.r[1], part.to - fit.off)] }
          : fit;
      const k = redo && f ? keptOf(f, h?.len || take.len, spanNow) : null;
      await onTake(file, {
        len: take.len,
        progress: (p) => !gone.current && setPct(p),
        clean: cleanOn ? voice.opts : null,
        match: withMatch,
        trim: !k && !!span && !!takeFit(take.len, span).over,
        stay: !part && multi && !nextPart,
        quiet: redo && !trimQuiet,
        said: h?.said || null,
        fit: k && { from: k.from, to: k.to, lead: k.lead },
        room: !part && !!k && wholeIn > 0 && !withMatch,
        rest: part && { first: part.first, end: part.end },
      });
      // A part at a time, or the rest of one kept: ready for its take.
      if (!gone.current) parts || part ? again() : onClose();
    } catch (err) {
      if (gone.current) return;
      setWhy(err?.message || 'The recording couldn’t be saved.');
      setPhase('review');
    }
  };
  const pickMic = (v) => {
    if (v === NO_MIC) return;
    setMic(v);
    if (
      phase === 'ready' ||
      phase === 'none' ||
      phase === 'busy' ||
      phase === 'lost' ||
      phase === 'error'
    )
      open(v);
  };

  // Its keys: Space records and stops (and plays a take), ↵ uses it, R
  // records again, ← and → slide its part along it, Esc steps back (the
  // countdown, then the panel; while recording it stops).
  const keys = useRef();
  keys.current = (e) => {
    // (A take's More open has its own.)
    if (
      e.target.closest?.('input, textarea, select') ||
      document.querySelector('.menu.on, .ve-rec-pop')
    )
      return;
    const k = e.key;
    let done = true;
    if (k === 'Escape') {
      if (phase === 'count') cancelCount();
      else if (phase === 'rec') stop();
      else if (phase !== 'saving') onClose();
    } else if (k === ' ') {
      if (phase === 'ready') start();
      else if (phase === 'count') {
        quiet();
        begin();
      } else if (phase === 'rec') stop();
      else if (phase === 'review') togglePlay(takeA.current);
      else done = false;
    } else if (k === 'Enter' && phase === 'review') use();
    else if (
      (k === 'k' || k === 'K') &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      phase === 'review' &&
      keepPlan
    )
      use(keepPlan);
    else if (
      (k === 'r' || k === 'R') &&
      phase === 'review' &&
      !e.metaKey &&
      !e.ctrlKey
    )
      again();
    // The part slid along the take, a tenth of a second (Shift: half).
    else if (
      (k === 'ArrowLeft' || k === 'ArrowRight') &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      phase === 'review' &&
      fit
    )
      slide(
        (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.5 : 0.1),
        takeA.current,
      );
    else done = false;
    if (done) e.preventDefault();
    // Nothing under it hears its keys (the canvas's Delete and shortcuts).
    if (done || !(e.metaKey || e.ctrlKey)) e.stopPropagation();
  };
  useEffect(() => {
    const on = (e) => keys.current(e);
    document.addEventListener('keydown', on, true);
    return () => document.removeEventListener('keydown', on, true);
  }, []);

  const more = {
    ask: {
      icon: 'mic',
      title: 'Allow your microphone',
      text: `Fil asks your browser to use your microphone for this recording. Nothing is recorded until you press record.`,
      act: ['Allow microphone', () => open()],
    },
    denied: {
      icon: 'lock',
      title: 'The microphone is blocked',
      text: 'This site isn’t allowed to use your microphone. Click the microphone or settings icon in the address bar, allow Microphone, then try again.',
      act: ['Try again', () => open()],
    },
    system: {
      icon: 'lock',
      title: 'macOS is blocking the microphone',
      text: 'Your browser isn’t allowed to use the microphone. Open System Settings › Privacy & Security › Microphone, turn on your browser, restart it, then try again.',
      act: ['Try again', () => open()],
    },
    none: {
      icon: 'mic-off',
      title: 'No microphone found',
      text: 'Plug in a microphone, or turn one on, then try again.',
      act: ['Try again', () => open('')],
    },
    busy: {
      icon: 'mic',
      title: 'The microphone is in use',
      text: 'Another app or tab is using it. Close it there, then try again.',
      act: ['Try again', () => open()],
    },
    lost: {
      icon: 'mic-off',
      title: 'The microphone stopped',
      text: 'It was unplugged or disconnected. Plug it back in or pick another, then try again.',
      act: ['Try again', () => open('')],
    },
    unsupported: {
      icon: 'warn',
      title: 'This browser can’t record',
      text: 'Recording needs a microphone and MediaRecorder: try Chrome, Edge or Safari.',
      act: null,
    },
    error: {
      icon: 'warn',
      title: 'The microphone couldn’t start',
      text: why || 'Something went wrong opening it.',
      act: ['Try again', () => open()],
    },
  };
  const live = ['ready', 'count', 'rec'].includes(phase);
  const busy = phase === 'rec' || phase === 'count' || phase === 'saving';
  const micName =
    mics.find((m) => m.v === mic)?.label || mics[0]?.label || 'Microphone';
  // What Setup has set, said under it (as the camera's).
  const summary = [
    redo && span > 0 && onTime && 'Stops on time',
    redo && trimQuiet && 'trims silence',
    count && (leading ? `${COUNT} s count-in` : `${COUNT} s countdown`),
    canClean && voice?.on && (voice.label || 'clean voice'),
    canCheck && checkWords && 'checks words',
  ]
    .filter(Boolean)
    .join(' · ')
    .replace(/^./, (c) => c.toUpperCase());
  return (
    <div
      className={recScrim()}
      role="presentation"
      onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        className={
          've-rec rn-mic' +
          (phase === 'rec' ? ' is-rec' : '') +
          (reviewing && redo ? ' is-trim' : '')
        }
        role="dialog"
        aria-modal="true"
        aria-label="Record your voice"
      >
        <header className="ve-rec-h">
          <Icon name="mic" />
          <b>Record your voice</b>
          <span className="ve-rec-for lv-ellipsis">
            {inEdit
              ? `${name || 'The clip'} again`
              : `into ${name || 'Voice recording'}`}
          </span>
          <PrompterToggle />
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            data-tip={
              closeDoes(phase) === 'stop' ? 'Stop, keeping the take' : 'Close'
            }
            data-key="Esc"
            disabled={phase === 'saving'}
            onClick={() => (closeDoes(phase) === 'stop' ? stop() : onClose())}
          >
            <Icon name="x" />
          </button>
        </header>
        {parts && (
          <PartsBar parts={parts} disabled={busy || phase === 'review'} />
        )}

        <div className="ve-rec-view rn-mic-view">
          {(live || (reviewing && !redo)) && (
            <canvas
              ref={wave}
              className={'rn-wave' + (reviewing ? ' is-take' : '')}
              role="img"
              aria-label={reviewing ? 'Your take' : 'What the microphone hears'}
              onClick={() => reviewing && togglePlay(takeA.current)}
            />
          )}
          {reviewing && take && (
            <>
              <audio
                ref={takeA}
                key={take.url}
                src={take.url}
                autoPlay
                aria-hidden="true"
              />
              {!redo && (
                <TakeControls
                  key={'tc-' + take.url}
                  video={takeA}
                  len={take.len}
                />
              )}
            </>
          )}
          {phase === 'ready' && (
            <span className="rn-mic-hint">
              Press record, or Space, and speak.
            </span>
          )}
          {phase === 'count' && (
            <button
              type="button"
              className="ve-rec-count"
              aria-label="Start now"
              onClick={() => (quiet(), begin())}
            >
              <b key={left}>{left}</b>
              <small>
                {leading
                  ? 'The original plays you in · Space to start now'
                  : 'Space to start now · Esc to stop'}
              </small>
            </button>
          )}
          {phase === 'rec' && (
            <span className="ve-rec-on" role="status">
              <i />
              {clock(left)}
              {span > 0 && <small> / {clock(span)}</small>}
              {target && left >= target && (
                <small> · stops at your next pause</small>
              )}
            </span>
          )}
          {phase === 'rec' && span > 0 && (
            <span
              ref={prog}
              className={
                've-rec-prog' + (!target && left > span + 0.5 ? ' is-late' : '')
              }
              style={{ '--p': Math.min(1, left / span) }}
              aria-hidden="true"
            />
          )}
          {phase === 'opening' && (
            <span className="ve-rec-wait">
              <span className="spin" />
              Opening the microphone…
            </span>
          )}
          {!live && !reviewing && phase !== 'opening' && phase !== 'start' && (
            <Said phase={phase} why={why} more={more} onAgain={() => open()} />
          )}
        </div>

        {reviewing && !redo && canClean && voice && (
          <CleanAfter
            opts={voice.opts}
            on={voice.on}
            onChange={voice.set}
            seconds={take?.len || 0}
            disabled={phase === 'saving'}
            label={voice.label}
          />
        )}
        {reviewing && redo ? (
          <TakeTrim
            heard={hearing}
            len={take?.len || 0}
            span={spanNow}
            fit={fit}
            start={fitFrom && { ...fitFrom, r: [fitFrom.r[0], spanNow] }}
            onFit={phase === 'saving' ? null : setFit}
            video={takeA}
            moves={Math.max(0, (spanNow - spanIn) / sp)}
            back={(clip?.rr?.room?.by || 0) * sp}
            sp={sp}
            keep={
              wholeTick && (
                <TakeAdds
                  took={take?.len || 0}
                  whole={wholeTick}
                  disabled={phase === 'saving'}
                />
              )
            }
            note={why || (full ? 'Stopped at the largest file Fil keeps.' : '')}
            marks={marks}
            aside={
              <KeepPart
                plan={keepPlan}
                disabled={phase === 'saving'}
                onKeep={() => use(keepPlan)}
              />
            }
            marked={
              said.checking
                ? 'Checking words…'
                : said.failed
                  ? `Words weren’t checked: ${said.failed.replace(/\.$/, '')}`
                  : marks.length
                    ? marksLine(marks)
                    : said.words
                      ? 'No fillers or lines said again'
                      : ''
            }
          >
            <TakeAdds
              took={take?.len || 0}
              match={match}
              clean={
                canClean && voice
                  ? { on: voice.on, set: voice.set, label: voice.label }
                  : null
              }
              next={multi ? { on: nextPart, set: setNextPart } : null}
              disabled={phase === 'saving'}
            />
            <span className="sp" />
            <button
              type="button"
              className="btn btn-sm"
              disabled={phase === 'saving'}
              onClick={again}
            >
              <Icon name="rotate-cw" />
              Retake
              <kbd>R</kbd>
            </button>
            <UseTake
              credits={takeCredits(take?.len || 0, {
                match,
                clean: cleanOn ? { on: true } : null,
              })}
              saving={phase === 'saving'}
              pct={pct}
              onUse={() => use()}
            />
          </TakeTrim>
        ) : (
          <div className="ve-rec-bar">
            {reviewing ? (
              <>
                <span className="ve-rec-took">
                  <b>
                    Take ·{' '}
                    {E.lengthLabel(Math.round((take?.len || 0) * 10) / 10)}
                  </b>
                  <small>
                    {why ||
                      (full
                        ? 'Stopped at the largest file Fil keeps.'
                        : inEdit
                          ? 'The clip takes its length.'
                          : cleanOn
                            ? 'It goes into this node, then Cleanvoice cleans its voice.'
                            : 'It goes into the library and into this node, as a sound.')}
                  </small>
                </span>
                <span className="sp" />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={phase === 'saving'}
                  onClick={again}
                >
                  <Icon name="rotate-cw" />
                  Retake
                  <kbd>R</kbd>
                </button>
                <UseTake
                  credits={takeCredits(take?.len || 0, {
                    match,
                    clean: cleanOn ? { on: true } : null,
                  })}
                  saving={phase === 'saving'}
                  pct={pct}
                  onUse={() => use()}
                />
              </>
            ) : (
              <>
                <div className="ve-rec-devs">
                  <span className="ve-rec-mic">
                    <Select
                      col={null}
                      tip="Microphone"
                      icon={
                        phase === 'denied' || phase === 'none'
                          ? 'mic-off'
                          : 'mic'
                      }
                      value={mic || mics[0]?.v}
                      options={micChoices(mics).filter(
                        (m) => m.v !== NO_MIC && !m.sep,
                      )}
                      display={
                        phase === 'denied'
                          ? 'Microphone off'
                          : phase === 'none'
                            ? 'No microphone'
                            : micName
                      }
                      onChange={pickMic}
                      className="ve-rec-sel"
                      dim={busy}
                    />
                    <i
                      ref={meter}
                      className={'ve-rec-meter' + (live ? '' : ' off')}
                      aria-hidden="true"
                    />
                  </span>
                </div>
                <button
                  type="button"
                  className={'ve-rec-btn' + (phase === 'rec' ? ' on' : '')}
                  aria-label={phase === 'rec' ? 'Stop recording' : 'Record'}
                  data-tip={
                    phase === 'rec'
                      ? 'Stop'
                      : count
                        ? `Record after ${COUNT} s`
                        : 'Record'
                  }
                  data-key="Space"
                  disabled={
                    !(phase === 'ready' || phase === 'rec' || phase === 'count')
                  }
                  onClick={() =>
                    phase === 'rec'
                      ? stop()
                      : phase === 'count'
                        ? cancelCount()
                        : start()
                  }
                >
                  <i />
                </button>
                <div className="ve-rec-opts">
                  <RecSetup summary={summary} disabled={busy}>
                    <Tick
                      on={count}
                      set={setCount}
                      label={`${COUNT} s countdown`}
                    />
                    {canLead && count && (
                      <Tick
                        on={leadIn}
                        set={setLeadIn}
                        label="Count in with the original"
                      />
                    )}
                    {redo && span > 0 && (
                      <Tick on={onTime} set={setOnTime} label="Stop on time" />
                    )}
                    {redo && (
                      <Tick
                        on={trimQuiet}
                        set={setTrimQuiet}
                        label="Trim silence"
                      />
                    )}
                    {canCheck && (
                      <CheckWords on={checkWords} set={setCheckWords} />
                    )}
                    {canClean && voice && (
                      <CleanVoice
                        on={voice.on}
                        onChange={voice.set}
                        label={voice.label}
                      />
                    )}
                  </RecSetup>
                </div>
              </>
            )}
          </div>
        )}
        {!(reviewing && redo) && (
          <p className="ve-rec-note">
            {max > 0 && !reviewing
              ? `Recordings fit about ${Math.max(1, Math.floor((max * 8 * 0.9) / SOUND_BITS / 60))} min. `
              : ''}
            {redo
              ? `Read along as the words light up. On review you fit your take to the part, and it goes in just there, the original’s sound ${keptUnder(clip, mix) ? 'quieter' : 'off'} under it.`
              : inEdit
                ? 'Read along as the words light up. Your voice goes into the library and onto the canvas, then into the video where the clip is.'
                : 'Your recording goes into the library and plays on the canvas, ready for video edits and audio nodes.'}
          </p>
        )}
      </div>
      {prompt.on && (
        <Prompter
          phase={phase}
          mic={stream.current?.getAudioTracks()[0] || null}
          onClose={promptClose}
        />
      )}
    </div>
  );
}

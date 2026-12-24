import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui.jsx';
import { Select } from '../design/designFields.jsx';
import * as E from './edit.js';
import {
  camWith,
  closeDoes,
  knownSecs,
  recordFiles,
  recScrim,
  startFiles,
  takeAbout,
  takeBits,
  takeName,
  takeSecs,
} from './record.js';
import { recHost, recordCursor } from './cursorRec.js';
import { recordTab } from './captureHandle.js';
import { keepCursor } from './cursorTrack.js';
import { SCREEN_LOOK, autoZooms, drawScreen } from './screenFx.js';
import { fitSize } from './frame.js';
import {
  LookPanel,
  useCamLook,
  useLookCanvas,
  useLookHover,
} from './CamLook.jsx';
import { lookOn, lookingOtherwise } from './camLook.js';
import Prompter, { PrompterToggle, usePrompterPrefs } from './Prompter.jsx';
import { PartsBar, TakeAdds, UseTake } from './RecordAgain.jsx';
import { takeCredits } from './rerecord.js';
import {
  COUNT,
  NO_MIC,
  Said,
  TakeControls,
  access,
  clock,
  devices,
  drawLevel,
  keepable,
  levelOf,
  load,
  micChoices,
  recType,
  save,
  togglePlay,
  trouble,
} from './RecordKit.jsx';
import { CleanVoice } from './CleanUp.jsx';
import './record.css';

/* Recording a screen into a placeholder (record.js), over the video editor.
   First what to record with: the microphone (its level showing), the
   sound of what's shared or not, and the camera too (recorded at the same
   time into the camera clip that starts with the screen's, or a new one in
   the corner), how long (the clip's length or until stopped) and a
   countdown. Then what to record: a tab, a window or a whole screen, picked
   in the browser's own picker, or this tab, for which the editor steps
   aside until it's stopped (a small bar at the foot of the window, kept
   out of the recording where the browser can: Element Capture of the
   page's body, its menus and popovers in it, the bar beside it). A Fil
   page's cursor is recorded too (cursorRec.js): this tab's hidden while
   it's recorded and shown to the person by Fil, outside what's recorded,
   so the video draws it (screenFx.js); another Fil tab's through its
   Capture Handle (captureHandle.js), staying in its video. Its clicks make
   the take's first zooms. Stopped from the bar, the editor, or the
   browser's own Stop sharing. The take plays back (the camera in its
   corner, in step) to use or record again, and goes in as the camera's
   does (the editor's ops.take, both at once).
   Hovering the camera grows it and shows its look (CamLook.jsx, camLook.js),
   which goes on the camera's clip with the take. */

// A take's look and its zooms (where it was clicked), as it goes into its
// clip (record.js withTake): the review shows the same.
const takeFx = (cursor, len) => ({
  ...SCREEN_LOOK,
  zooms: cursor ? autoZooms(cursor, { len }) : [],
});

// A video bitrate for a `w` × `h` capture at `fps`: enough for small text
// (then held to the largest file, record.js takeBits).
const bitsFor = (w, h, fps) =>
  Math.round(
    Math.max(
      2_500_000,
      Math.min(12_000_000, (w || 1920) * (h || 1080) * (fps || 30) * 0.08),
    ),
  );
// The camera's, recorded with it.
const CAM_BITS = 4_000_000;

// Whether stream `s`'s picture is still coming (not unplugged).
const seeing = (s) => s?.getVideoTracks()[0]?.readyState === 'live';
// Whether stream `s` is giving frames (within `ms`).
function flowing(s, ms = 1500) {
  return new Promise((done) => {
    const v = document.createElement('video');
    v.muted = true;
    v.srcObject = s;
    const end = (ok) => {
      clearTimeout(t);
      v.srcObject = null;
      done(ok);
    };
    const t = setTimeout(() => end(false), ms);
    if (v.requestVideoFrameCallback)
      v.requestVideoFrameCallback(() => end(true));
    else v.addEventListener('loadeddata', () => end(true), { once: true });
    v.play().catch(() => {});
  });
}
// Fil's page (its body), made one layer (isolated, flat) so it can be
// recorded alone (Element Capture); undoes it.
function asLayer(el) {
  const was = {
    isolation: el.style.isolation,
    transformStyle: el.style.transformStyle,
  };
  el.style.isolation = 'isolate';
  el.style.transformStyle = 'flat';
  return () => Object.assign(el.style, was);
}

// Tracks heard together, as one (a microphone and what's shared).
function mixed(tracks) {
  if (tracks.length < 2) return { track: tracks[0] || null, ctx: null };
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  for (const t of tracks)
    ctx.createMediaStreamSource(new MediaStream([t])).connect(dest);
  return { track: dest.stream.getAudioTracks()[0], ctx };
}

/** `clip`: the screen placeholder (or take); `edit`, to find the camera
    recorded with it; `onTake(take, { whole, progress, cam })`; `onAway(on)`
    hides the editor while this tab is recorded; `max`: the largest file kept;
    `onClose`. `into`: a screen recording node's name on the canvas
    (recNode.js), recorded until stopped, for its own video; `voice`: its clean
    voice ({ on, set(on) }, recNode.js `rec.auto`), for takes with the
    microphone and without the sound shared (cleaning would take that out).
    `onLookAll`, `lookBacks`: the camera's look, as Recorder.jsx has them;
    `lookStart`: the look to start from, where there's no `edit` (a node's last
    take's). */
export default function ScreenRecorder({
  clip,
  edit,
  onTake,
  onClose,
  max,
  onAway,
  into,
  voice,
  match,
  parts,
  onLookAll,
  lookBacks,
  lookStart,
}) {
  const pair = edit ? camWith(edit, clip) : null;
  const [kept] = useState(load);
  const [phase, setPhase] = useState(() =>
    !navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder
      ? 'unsupported'
      : 'setup',
  );
  const [note, setNote] = useState('');
  const [why, setWhy] = useState('');
  const [mics, setMics] = useState([]);
  const [cams, setCams] = useState([]);
  const [mic, setMic] = useState(kept.mic || '');
  const [cam, setCam] = useState(kept.cam || '');
  const [camToo, setCamToo] = useState(pair ? true : !!kept.camToo);
  const [shared, setShared] = useState(!!kept.shared);
  const [whole, setWhole] = useState(
    into || clip?.rr ? true : (kept.screenWhole ?? true),
  );
  const [count, setCount] = useState(kept.count !== false);
  const [micState, setMicState] = useState('prompt');
  // Its voice cleaned once it's in: with the microphone, and without the
  // sound shared.
  const voiceOk = mic !== NO_MIC && micState !== 'denied' && !shared;
  const cleans = !!voice?.on && voiceOk;
  // What goes in with a take, ticked on review too (RecordAgain.jsx
  // TakeAdds): its timing matched, its voice cleaned.
  const adds = {
    match,
    clean:
      voice && voiceOk
        ? { on: voice.on, set: voice.set, label: voice.label || 'Clean voice' }
        : null,
  };
  const [camState, setCamState] = useState('prompt');
  const [self, setSelf] = useState(false);
  const [away, setAwayState] = useState(false);
  const [left, setLeft] = useState(0);
  const [took, setTook] = useState(0);
  const [takes, setTakes] = useState(null);
  const [pct, setPct] = useState(null);
  const [full, setFull] = useState(false);
  const [size, setSize] = useState(null);
  // The teleprompter: on screen while a take records only where the take
  // leaves it out (This tab's Element Capture).
  const [prompt, setPrompt] = usePrompterPrefs();
  const live = useRef(null);
  const camLive = useRef(null);
  const meter = useRef(null);
  const level = useRef(null);
  const micStream = useRef(null);
  const camStream = useRef(null);
  // The newest ask for each (openMic, openCam): older ones are let go.
  const micAsk = useRef(0);
  const camAsk = useRef(0);
  const display = useRef(null);
  const mix = useRef(null);
  const unlayer = useRef(null);
  // The cursor as it's recorded, and where from.
  const cur = useRef(null);
  const from = useRef(null);
  const recs = useRef([]);
  const timers = useRef([]);
  const gone = useRef(false);
  const takeV = useRef(null);
  const takeC = useRef(null);
  const camV = useRef(null);
  const dur = clip?.dur || 10;
  const target = whole ? null : dur;
  // Where it is, for what's heard later (the browser's Stop sharing).
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  // How the camera looks: its clip's, else what this camera last had here.
  const lookCam = cams.find((c) => c.v === cam)?.label || cams[0]?.label || '';
  const {
    look,
    setLook,
    looks,
    before,
    setBefore,
    effects: lookEffects,
    behind: lookBehind,
    picture: backPicture,
  } = useCamLook({
    can: true,
    edit,
    clip: pair,
    start: lookStart,
    camera: lookCam,
    kept,
    backs: lookBacks,
  });
  useEffect(
    () =>
      save({
        ...load(),
        mic,
        cam,
        camToo,
        shared,
        ...(into ? {} : { screenWhole: whole }),
        count,
        looks,
      }),
    [mic, cam, camToo, shared, whole, count, looks],
  );

  const setAway = (on) => {
    setAwayState(on);
    onAway?.(on);
  };
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const quiet = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const stopTracks = (ref) => {
    ref.current?.getTracks().forEach((t) => t.stop());
    ref.current = null;
  };
  const dropDisplay = () => {
    stopTracks(display);
    mix.current?.close().catch(() => {});
    mix.current = null;
    unlayer.current?.();
    unlayer.current = null;
    if (live.current) live.current.srcObject = null;
  };

  // The microphone, for its level and the take. Only the newest ask opens
  // it: one still waiting (on the browser's question) when another device
  // or No sound is picked is let go.
  const openMic = async (id = mic) => {
    const ask = ++micAsk.current;
    stopTracks(micStream);
    level.current?.ctx.close().catch(() => {});
    level.current = null;
    if (id === NO_MIC) return;
    setMicState((s) => (s === 'granted' || s === 'opening' ? s : 'asking'));
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(id ? { deviceId: { exact: id } } : {}),
        },
      });
      if (gone.current || ask !== micAsk.current)
        return s.getTracks().forEach((t) => t.stop());
      micStream.current = s;
      level.current = levelOf(s);
      setMicState('granted');
      const d = await devices();
      if (!gone.current) {
        setMics(d.mics);
        setCams(d.cams);
      }
    } catch (err) {
      if (gone.current || ask !== micAsk.current) return;
      setMicState(
        trouble(err) === 'denied' || trouble(err) === 'system'
          ? 'denied'
          : 'none',
      );
    }
  };
  // The camera, recorded with it: only the newest ask opens it (Camera
  // unticked while the browser asks lets it go).
  const openCam = async (id = cam) => {
    const ask = ++camAsk.current;
    stopTracks(camStream);
    setCamState((s) => (s === 'granted' || s === 'opening' ? s : 'asking'));
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
          ...(id ? { deviceId: { exact: id } } : {}),
        },
      });
      if (gone.current || ask !== camAsk.current)
        return s.getTracks().forEach((t) => t.stop());
      camStream.current = s;
      setCamState('granted');
      // Unplugged, or gone with Continuity Camera: let go, so a take that
      // hasn't started records the screen alone rather than sticking as it
      // starts (one recording ends its camera's file there).
      s.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (gone.current || camStream.current !== s) return;
        stopTracks(camStream);
        setCamState('lost');
      });
      if (camLive.current) {
        camLive.current.srcObject = s;
        camLive.current.play().catch(() => {});
      }
      const d = await devices();
      if (!gone.current) {
        setCams(d.cams);
        setMics(d.mics);
      }
    } catch (err) {
      if (gone.current || ask !== camAsk.current) return;
      if (
        id &&
        (err?.name === 'OverconstrainedError' || err?.name === 'NotFoundError')
      ) {
        setCam('');
        return openCam('');
      }
      setCamState(trouble(err));
    }
  };

  // Opened: the microphone and camera straight away when they're allowed
  // already, one after the other (else when asked for, or when recording
  // starts).
  useEffect(() => {
    gone.current = false;
    // The microphones and cameras by name where they're listed before
    // anything's allowed, and as they're plugged in or out.
    let again = 0;
    const list = async () => {
      const d = await devices();
      if (gone.current) return;
      setMics(d.mics);
      setCams(d.cams);
      // None yet (the Mac still bringing them up): once more, shortly.
      if (!d.mics.length && !again) again = setTimeout(list, 1200);
    };
    list();
    navigator.mediaDevices?.addEventListener?.('devicechange', list);
    (async () => {
      const [m, c] = await Promise.all([
        access('microphone'),
        access('camera'),
      ]);
      if (gone.current) return;
      setMicState(
        m === 'denied'
          ? 'denied'
          : m === 'granted' && mic !== NO_MIC
            ? 'opening'
            : 'prompt',
      );
      setCamState(
        c === 'denied'
          ? 'denied'
          : c === 'granted' && camToo
            ? 'opening'
            : 'prompt',
      );
      if (m === 'granted' && mic !== NO_MIC) await openMic();
      if (c === 'granted' && camToo && !gone.current) openCam();
    })();
    const stopLevel = drawLevel(level, meter);
    return () => {
      gone.current = true;
      navigator.mediaDevices?.removeEventListener?.('devicechange', list);
      clearTimeout(again);
      quiet();
      stopLevel();
      // The page's own cursor back, whatever happened.
      Promise.resolve(cur.current?.stop()).catch(() => {});
      cur.current = null;
      for (const r of recs.current) {
        r.onstop = null;
        if (r.state !== 'inactive') r.stop();
      }
      stopTracks(micStream);
      stopTracks(camStream);
      level.current?.ctx.close().catch(() => {});
      dropDisplay();
      onAway?.(false);
    };
  }, []);
  useEffect(
    () => () =>
      takes &&
      Object.values(takes).forEach((t) => t?.url && URL.revokeObjectURL(t.url)),
    [takes],
  );
  // The camera's picture, wherever it shows.
  useEffect(() => {
    const v = camLive.current;
    if (v && camStream.current && v.srcObject !== camStream.current) {
      v.srcObject = camStream.current;
      v.play().catch(() => {});
    }
  });

  /* Picking what to record, then recording. */
  const pick = async (here) => {
    if (phase !== 'setup') return;
    setNote('');
    setWhy('');
    setPhase('picking');
    let s;
    try {
      s = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 30, max: 30 },
          width: { max: 3840 },
          height: { max: 2160 },
        },
        audio: shared,
        ...(here
          ? { preferCurrentTab: true, selfBrowserSurface: 'include' }
          : {
              selfBrowserSurface: 'exclude',
              surfaceSwitching: 'include',
              systemAudio: 'include',
              monitorTypeSurfaces: 'include',
            }),
      });
    } catch (err) {
      if (gone.current) return;
      setPhase('setup');
      setNote(
        /system/i.test(err?.message || '')
          ? 'macOS isn’t letting your browser record the screen: turn it on in System Settings › Privacy & Security › Screen & System Audio Recording, then restart it.'
          : 'Nothing was shared.',
      );
      return;
    }
    if (gone.current) return s.getTracks().forEach((t) => t.stop());
    display.current = s;
    // The picker first, while the click still counts; then the microphone
    // and camera (asked for now, when they haven't been).
    if (mic !== NO_MIC && !micStream.current) await openMic();
    if (camToo && !camStream.current) await openCam();
    if (gone.current) return;
    const track = s.getVideoTracks()[0];
    const st = track.getSettings?.() || {};
    setSize(st.width && st.height ? { w: st.width, h: st.height } : null);
    // This tab: only Fil's page is recorded, menus and popovers put on its
    // body included, not Fil's own things put beside the body (recHost: the
    // bar at its foot, the cursor shown), where the browser can.
    const mine =
      !!here && (st.displaySurface === 'browser' || st.displaySurface == null);
    const page = document.body;
    // Another tab: if it's Fil's, its cursor comes from it.
    from.current = mine
      ? { self: true, alone: false }
      : st.displaySurface === 'browser'
        ? {
            handle: track.getCaptureHandle?.() || null,
            w: st.width,
            h: st.height,
          }
        : {};
    if (mine && page && window.RestrictionTarget && track.restrictTo) {
      unlayer.current = asLayer(page);
      try {
        await track.restrictTo(
          await window.RestrictionTarget.fromElement(page),
        );
        // No frames come when the page can't be recorded alone: the whole
        // tab, then.
        if (!(await flowing(s))) throw new Error('No frames');
        from.current.alone = true;
      } catch {
        await track.restrictTo(null).catch(() => {});
        unlayer.current?.();
        unlayer.current = null;
      }
    }
    setSelf(mine);
    // Stopped from the browser's own Stop sharing.
    track.addEventListener('ended', () => {
      if (gone.current) return;
      if (recs.current.some((r) => r.state === 'recording')) stop();
      else if (phaseRef.current === 'count' || phaseRef.current === 'picking') {
        quiet();
        dropDisplay();
        setAway(false);
        setPhase('setup');
      }
    });
    if (live.current) {
      live.current.srcObject = s;
      live.current.play().catch(() => {});
    }
    if (mine) {
      setAway(true);
      // Recorded once the editor's out of the way (a few frames on).
      await new Promise((r) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(r, 250)),
        ),
      );
      if (gone.current) return;
    }
    if (!count) return begin();
    setPhase('count');
    setLeft(COUNT);
    for (let i = 1; i <= COUNT; i++)
      later(() => (i === COUNT ? begin() : setLeft(COUNT - i)), i * 1000);
  };

  const begin = () => {
    const s = display.current;
    if (!s) return;
    const type = recType(true);
    const st = s.getVideoTracks()[0]?.getSettings?.() || {};
    // The microphone (none with No sound picked) and what's shared, heard
    // together.
    const sound = [
      ...(mic !== NO_MIC ? micStream.current?.getAudioTracks() || [] : []),
      ...s.getAudioTracks(),
    ];
    const m = mixed(sound);
    mix.current = m.ctx;
    const screen = new MediaStream([
      s.getVideoTracks()[0],
      ...(m.track ? [m.track] : []),
    ]);
    let t0 = 0;
    // The screen's file and the camera's, each kept short of the largest file
    // on its own: the take stops when either's full.
    const list = recordFiles(
      [
        {
          key: 'screen',
          stream: screen,
          bits: takeBits(
            bitsFor(st.width, st.height, st.frameRate),
            max,
            knownSecs(clip),
          ),
        },
        ...(camToo && seeing(camStream.current)
          ? [
              {
                key: 'cam',
                stream: new MediaStream(camStream.current.getVideoTracks()),
                bits: takeBits(CAM_BITS, max, knownSecs(clip)),
              },
            ]
          : []),
      ],
      {
        type,
        max,
        onFull: () => (setFull(true), stop()),
        onDone: (out) => done(out, (performance.now() - t0) / 1000),
        onError: (err) => setWhy(err?.message || ''),
      },
    );
    const failed = (text) => {
      quiet();
      dropDisplay();
      setAway(false);
      setWhy(text);
      setPhase('error');
    };
    if (!list.length) return failed('');
    setFull(false);
    t0 = performance.now();
    // One that can't start (the camera gone just now) is left out; without
    // the screen's, nothing's recorded.
    const going = startFiles(list);
    recs.current = going;
    if (!going.some((r) => r.file === 'screen')) {
      for (const r of going) {
        r.onstop = null;
        r.stop();
      }
      recs.current = [];
      return failed('What you shared stopped before it could be recorded.');
    }
    // The cursor, from the same moment: this tab's (hidden and drawn by Fil
    // when the page is recorded alone), or another Fil tab's.
    const f = from.current || {};
    cur.current = f.self
      ? recordCursor({
          area: () =>
            f.alone
              ? document.body.getBoundingClientRect()
              : { left: 0, top: 0, width: innerWidth, height: innerHeight },
          hide: f.alone,
          t0,
        })
      : f.w
        ? recordTab(f)
        : null;
    setPhase('rec');
    setLeft(0);
    const tick = () => {
      if (!list.some((r) => r.state === 'recording')) return;
      const secs = (performance.now() - t0) / 1000;
      setLeft(secs);
      if (target && secs >= target) stop();
      else later(tick, 200);
    };
    later(tick, 200);
  };
  const stop = () => {
    for (const r of recs.current) if (r.state === 'recording') r.stop();
  };

  const done = async (out, secs) => {
    quiet();
    const c = cur.current;
    cur.current = null;
    const cursor = c ? await Promise.resolve(c.stop()).catch(() => null) : null;
    if (gone.current) return;
    dropDisplay();
    setAway(false);
    if (!out.screen?.size) {
      setPhase('setup');
      setNote('Nothing was recorded.');
      return;
    }
    setTook(secs);
    setTakes({
      screen: {
        blob: out.screen,
        url: URL.createObjectURL(out.screen),
        len: secs,
        cursor: cursor?.pts?.length ? cursor : null,
      },
      ...(out.cam?.size
        ? {
            cam: {
              blob: out.cam,
              url: URL.createObjectURL(out.cam),
              len: secs,
            },
          }
        : {}),
    });
    setPhase('review');
  };
  const cancelCount = () => {
    quiet();
    dropDisplay();
    setAway(false);
    setPhase('setup');
  };
  const again = () => {
    setTakes(null);
    setTook(0);
    setPct(null);
    setWhy('');
    setNote('');
    setPhase('setup');
  };
  // Matched to the original's timing when that's ticked.
  const use = async () => {
    if (!takes || phase === 'saving') return;
    const withMatch = !!match?.on;
    setPhase('saving');
    setPct(null);
    setWhy('');
    try {
      const name = takeName('screen');
      const cursor = takes.screen.cursor;
      const screen = await keepable(
        takes.screen.blob,
        name,
        { w: size?.w, h: size?.h, len: took },
        { cursor },
      );
      const camTake = takes.cam
        ? await keepable(takes.cam.blob, takeName('cam'), { len: took })
        : null;
      // Its look, and zooms where it was clicked.
      const fx = takeFx(cursor, screen.len);
      await onTake(
        { ...screen, name, cursor, fx },
        {
          whole,
          clean: cleans,
          match: withMatch,
          progress: (p) => !gone.current && setPct(p),
          cam: camTake
            ? {
                take: { ...camTake, name: takeName('cam'), look },
                into: pair?.id || null,
              }
            : null,
        },
      );
      // A part at a time: ready for the next part's take.
      if (!gone.current) parts ? again() : onClose();
    } catch (err) {
      if (gone.current) return;
      setWhy(err?.message || 'The take couldn’t be saved.');
      setPhase('review');
    }
  };

  // Its keys, while it's over the editor (not while this tab's recorded:
  // they're the page's then): Esc steps back, Space stops, ↵ uses the take.
  const keys = useRef();
  keys.current = (e) => {
    // (A look's slider, left in hand, keeps its arrows and gives up the rest.)
    const lookSlider =
      e.target.closest?.('.ve-look input[type="range"]') &&
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'PageUp',
        'PageDown',
        'Home',
        'End',
      ].includes(e.key);
    // (A take's More open has its own.)
    if (
      away ||
      (!lookSlider && e.target.closest?.('input, textarea, select')) ||
      document.querySelector('.menu.on, .ve-rec-pop')
    )
      return;
    const k = e.key;
    let doneKey = true;
    if (k === 'Escape' && lookHover.held) lookHover.setHeld(false);
    else if (k === 'Escape') {
      if (phase === 'count') cancelCount();
      else if (phase === 'rec') stop();
      else if (phase !== 'saving' && phase !== 'picking') onClose();
    } else if (k === ' ' && phase === 'rec') stop();
    else if (k === ' ' && phase === 'review') togglePlay(takeV.current);
    else if (k === 'Enter' && phase === 'review') use();
    else if (
      (k === 'r' || k === 'R') &&
      phase === 'review' &&
      !e.metaKey &&
      !e.ctrlKey
    )
      again();
    else doneKey = false;
    if (doneKey) e.preventDefault();
    if (doneKey || !(e.metaKey || e.ctrlKey)) e.stopPropagation();
  };
  useEffect(() => {
    const on = (e) => keys.current(e);
    document.addEventListener('keydown', on, true);
    return () => document.removeEventListener('keydown', on, true);
  }, []);

  // The take as its clip will show it, drawn as the stage draws it
  // (screenFx.js): the clip's look (or the one a first take brings), zooms
  // where it was clicked, Fil's cursor and motion blur, in the edit's frame.
  // The take's <video>, hidden, plays it and keeps the time.
  const reviewing =
    !!takes?.screen && (phase === 'review' || phase === 'saving');
  // The camera, wherever it shows, drawn with its look (never with this tab
  // being recorded: it isn't on screen). Its lengths a frame's, as the clip's
  // will be; a corner's camera fills its circle.
  const camOn = camToo && camState === 'granted';
  const camShows = reviewing ? !!takes?.cam : camOn && !takes;
  const lookCanvas = useRef(null);
  const lookFrame = E.frameOf(edit?.ratio);
  const lookSource = () =>
    phaseRef.current === 'review' || phaseRef.current === 'saving'
      ? camV.current
      : camLive.current;
  const lookSeen =
    camShows &&
    !before &&
    !away &&
    ['setup', 'picking', 'count', 'rec', 'review', 'saving'].includes(phase);
  const { gaveUp: lookGaveUp, cutting } = useLookCanvas(
    lookCanvas,
    reviewing ? camV : camLive,
    lookSeen ? lookEffects : [],
    {
      k: (w, W, H) => w / fitSize(W, H, lookFrame, pair?.fit || 'contain')[0],
      at: !camShows ? null : reviewing ? takes.cam.url : 'live',
      guard: phase === 'rec',
      back: lookSeen ? lookBehind : null,
      picture: backPicture,
      mirror: !reviewing,
      cover: true,
    },
  );
  // Between takes, its controls when you hover it; never over a take.
  const lookCan = camShows && (phase === 'setup' || phase === 'review');
  const lookHover = useLookHover(lookCan, { near: true });
  useEffect(() => {
    if (!lookCan) setBefore(false);
  }, [lookCan]);
  const lookOthers =
    lookCan && onLookAll ? lookingOtherwise(edit, pair, look) : null;
  useEffect(() => {
    const v = takeV.current,
      cv = takeC.current;
    if (!reviewing || !v || !cv) return;
    const id = 'review:' + takes.screen.url;
    const cursor = takes.screen.cursor;
    if (cursor) keepCursor(id, cursor);
    const { zooms, ...look } = takeFx(cursor, takes.screen.len || took);
    const rc = {
      ...clip,
      ...(clip.asset ? {} : look),
      zooms: zooms.length ? zooms : undefined,
      asset: id,
      rec: 'screen',
      in: 0,
    };
    const F = E.frameOf(edit?.ratio);
    const fps = edit?.fps || 30;
    let raf = 0,
      last = '',
      fresh = 30;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const W = Math.round(cv.clientWidth * devicePixelRatio),
        H = Math.round(cv.clientHeight * devicePixelRatio);
      if (!W || !H || v.readyState < 2 || !v.videoWidth) return;
      // Again only when it's moved, resized, or just begun (pictures load).
      const now = `${v.currentTime}|${W}x${H}`;
      if (now === last && fresh <= 0) return;
      last = now;
      fresh--;
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const ctx = cv.getContext('2d');
      const k = Math.min(W / F.w, H / F.h);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.setTransform(k, 0, 0, k, W / 2, H / 2);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-F.w / 2, -F.h / 2, F.w, F.h);
      ctx.clip();
      ctx.fillStyle = edit?.bg || '#000';
      ctx.fillRect(-F.w / 2, -F.h / 2, F.w, F.h);
      drawScreen(
        ctx,
        rc,
        F,
        { img: v, w: v.videoWidth, h: v.videoHeight },
        v.currentTime,
        { fit: fitSize, fps },
      );
      ctx.restore();
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [takes, reviewing]);

  // The take and its camera, played together.
  useEffect(() => {
    const v = takeV.current,
      c = camV.current;
    if (!v || !c) return;
    const sync = () => {
      if (Math.abs(c.currentTime - v.currentTime) > 0.08)
        c.currentTime = v.currentTime;
    };
    const play = () => (sync(), c.play().catch(() => {}));
    const pause = () => c.pause();
    v.addEventListener('play', play);
    v.addEventListener('pause', pause);
    v.addEventListener('seeked', sync);
    return () => {
      v.removeEventListener('play', play);
      v.removeEventListener('pause', pause);
      v.removeEventListener('seeked', sync);
    };
  }, [takes]);

  if (!clip) return null;
  const busy = ['picking', 'count', 'rec', 'saving'].includes(phase);
  // Nothing to record with here: what's said is all there is.
  const gated = phase === 'unsupported';
  const shorter = takes && !whole && took < dur - 0.25;
  const micLabel =
    mic === NO_MIC
      ? 'No sound'
      : micState === 'denied'
        ? 'Microphone off'
        : micState === 'none'
          ? 'No microphone'
          : mics.find((m) => m.v === mic)?.label ||
            mics[0]?.label ||
            'Microphone';
  const camOff = camState === 'denied' || camState === 'system';
  const micAct =
    mic === NO_MIC ||
    micState === 'granted' ||
    micState === 'opening' ||
    micState === 'none'
      ? null
      : micState === 'asking'
        ? ['Asking…', null]
        : micState === 'denied'
          ? ['Try again', () => openMic()]
          : ['Allow', () => openMic()];
  const blocked =
    mic !== NO_MIC && micState === 'denied'
      ? 'Microphone'
      : camToo && camOff
        ? 'Camera'
        : null;
  // About how long a take fits in the largest file, before it records: for this
  // screen's size (what's picked is about as large or smaller).
  const aboutBits =
    phase !== 'setup' || !(max > 0)
      ? 0
      : takeBits(
          bitsFor(
            screen.width * devicePixelRatio,
            screen.height * devicePixelRatio,
            30,
          ),
          max,
          knownSecs(clip),
        );
  const about = aboutBits ? takeAbout(takeSecs(aboutBits, max), true) : '';
  const asking =
    (mic !== NO_MIC && micState === 'asking') ||
    (camToo && camState === 'asking');
  const more = {
    unsupported: {
      icon: 'warn',
      title: 'This browser can’t record the screen',
      text: 'Screen recording needs Chrome, Edge or Safari.',
      act: null,
    },
    error: {
      icon: 'warn',
      title: 'The recording couldn’t start',
      text: why || 'Something went wrong starting it.',
      act: ['Try again', again],
    },
  };
  return (
    <div
      className={recScrim()}
      role="presentation"
      onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div
        className={'ve-rec ve-rec-scr' + (phase === 'rec' ? ' is-rec' : '')}
        role="dialog"
        aria-modal="true"
        aria-label="Record screen"
      >
        <header className="ve-rec-h">
          <Icon name="monitor" />
          <b>Record screen</b>
          <span className="ve-rec-for lv-ellipsis">
            {into
              ? `into ${into}`
              : `into ${clip.name || 'Screen'} · ${E.lengthLabel(dur)}`}
            {pair ? ' · with its camera' : ''}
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
            disabled={phase === 'saving' || phase === 'picking'}
            onClick={() => (closeDoes(phase) === 'stop' ? stop() : onClose())}
          >
            <Icon name="x" />
          </button>
        </header>
        {parts && <PartsBar parts={parts} disabled={busy} />}

        <div className={'ve-rec-view' + (reviewing ? ' has-player' : '')}>
          <video
            ref={live}
            className={
              've-rec-live ve-rec-shared' +
              (phase === 'rec' || phase === 'count' ? '' : ' off')
            }
            muted
            playsInline
            autoPlay
            aria-label="What’s being recorded"
          />
          {(phase === 'setup' || (phase === 'picking' && !self)) && (
            <div className="ve-rec-pick">
              <button
                type="button"
                className="ve-rec-choice"
                disabled={phase === 'picking'}
                onClick={() => pick(false)}
              >
                <Icon name="monitor" />
                <b>A tab, window or screen</b>
                <span>Pick it in your browser’s list.</span>
              </button>
              <button
                type="button"
                className="ve-rec-choice"
                disabled={phase === 'picking'}
                onClick={() => pick(true)}
              >
                <Icon name="canvas" />
                <b>This tab</b>
                <span>
                  {into
                    ? 'This recorder steps aside while you record this canvas, then comes back.'
                    : 'The editor steps aside while you record this canvas, then comes back.'}
                </span>
              </button>
              {note && <p className="ve-rec-pick-note">{note}</p>}
            </div>
          )}
          {(phase === 'review' || phase === 'saving') && takes && (
            <>
              <video
                ref={takeV}
                key={takes.screen.url}
                className="ve-rec-take-src"
                src={takes.screen.url}
                playsInline
                autoPlay
                aria-hidden="true"
              />
              <canvas
                ref={takeC}
                key={'c-' + takes.screen.url}
                className="ve-rec-take"
                role="img"
                aria-label="Your take, as its clip will show it"
                onClick={() => togglePlay(takeV.current)}
              />
              <TakeControls
                key={'tc-' + takes.screen.url}
                video={takeV}
                len={took}
              />
            </>
          )}
          {camShows && (
            <div
              className={
                've-rec-cam' +
                (reviewing
                  ? ' is-take'
                  : phase === 'setup' || phase === 'picking'
                    ? ' is-small'
                    : '') +
                (lookCan ? ' can-look' : '') +
                (lookHover.open ? ' is-look' : '')
              }
              {...lookHover.view}
            >
              {reviewing ? (
                <video
                  ref={camV}
                  key={takes.cam.url}
                  src={takes.cam.url}
                  muted
                  playsInline
                  autoPlay
                  aria-label="Your camera’s take"
                />
              ) : (
                <video
                  ref={camLive}
                  muted
                  playsInline
                  autoPlay
                  aria-label="What the camera sees"
                />
              )}
              <canvas
                ref={lookCanvas}
                className={
                  've-rec-looked' +
                  (lookSeen && !lookGaveUp && lookOn(look) ? '' : ' off') +
                  (reviewing ? '' : ' is-mirror') +
                  (cutting && lookBehind.cut === 'remove' && !lookBehind.cutBg
                    ? ' is-open'
                    : '')
                }
                aria-hidden="true"
              />
              {lookCan && (
                <button
                  type="button"
                  className={
                    've-look-open' +
                    (lookOn(look) ? ' on' : '') +
                    (lookHover.open ? ' off' : '')
                  }
                  aria-label="Camera look"
                  data-tip="Camera look"
                  aria-expanded={lookHover.open}
                  onClick={() => lookHover.setHeld(!lookHover.held)}
                >
                  <Icon name="sliders" />
                </button>
              )}
            </div>
          )}
          {lookCan && (
            <LookPanel
              look={look}
              onLook={setLook}
              onBefore={setBefore}
              takes={lookOthers?.takes || 0}
              onAll={() => onLookAll(lookOthers.ids, look)}
              onClose={lookHover.held ? () => lookHover.setHeld(false) : null}
              open={lookHover.open}
              panel={lookHover.panel}
              cutting={cutting}
              pictures={lookBacks?.pictures}
              onFile={lookBacks?.upload}
              source={lookSource}
              mirror={!reviewing}
              size={Math.max(lookFrame.w, lookFrame.h)}
            />
          )}
          {phase === 'count' && !self && (
            <button
              type="button"
              className="ve-rec-count"
              aria-label="Start now"
              onClick={() => (quiet(), begin())}
            >
              <b key={left}>{left}</b>
              <small>Esc to stop</small>
            </button>
          )}
          {phase === 'rec' && (
            <span className="ve-rec-on" role="status">
              <i />
              {clock(left)}
              {target ? <small> / {clock(target)}</small> : null}
            </span>
          )}
          {phase === 'rec' && target && (
            <span
              className="ve-rec-prog"
              style={{ '--p': Math.min(1, left / target) }}
              aria-hidden="true"
            />
          )}
          {(phase === 'unsupported' || phase === 'error') && (
            <Said phase={phase} why={why} more={more} />
          )}
        </div>

        {!gated && (
          <div className="ve-rec-bar">
            {phase === 'review' || phase === 'saving' ? (
              <>
                <span className="ve-rec-took">
                  <b>
                    Take · {E.lengthLabel(Math.round(took * 10) / 10)}
                    {takes?.cam ? ' · with your camera' : ''}
                  </b>
                  <small>
                    {why
                      ? why
                      : full
                        ? 'Stopped at the largest file Fil keeps.'
                        : `${into ? `Next, its zooms, cursor and look, then Make video.${cleans ? ' Cleanvoice cleans its voice meanwhile.' : ''}` : shorter ? `Shorter than the clip: it’ll be ${E.lengthLabel(Math.round(took * 10) / 10)} long.` : whole ? 'The clip takes its length.' : 'It fills the clip.'}${takes?.screen.cursor ? ` Fil follows your cursor${takes.screen.cursor.hidden ? ' and draws it' : ''}, zooming in where you clicked.` : ''}`}
                  </small>
                  <TakeAdds
                    took={took}
                    match={match}
                    clean={adds.clean}
                    disabled={phase === 'saving'}
                  />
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
                  credits={takeCredits(took, adds)}
                  saving={phase === 'saving'}
                  pct={pct}
                  onUse={use}
                />
              </>
            ) : phase === 'rec' || phase === 'count' ? (
              <>
                <span className="ve-rec-took">
                  <b>{phase === 'count' ? 'Starting…' : 'Recording'}</b>
                  <small>
                    Stop here, or with Stop sharing in your browser.
                  </small>
                </span>
                <span className="sp" />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  data-key="Esc"
                  onClick={() => (phase === 'count' ? cancelCount() : stop())}
                >
                  <Icon name="stop" />
                  Stop
                </button>
              </>
            ) : (
              <>
                <div className="ve-rec-ctl">
                  <span className="ve-rec-microw">
                    <span className="ve-rec-mic">
                      <Select
                        col={null}
                        tip="Microphone"
                        icon={
                          mic === NO_MIC || micState === 'denied'
                            ? 'mic-off'
                            : 'mic'
                        }
                        value={mic || mics[0]?.v}
                        options={micChoices(mics)}
                        display={micLabel}
                        onChange={(v) => {
                          setMic(v);
                          // Picked: opened (asked for, when it hasn't been).
                          openMic(v);
                        }}
                        className={
                          've-rec-sel' +
                          (micState === 'granted' ? '' : ' is-dim')
                        }
                        dim={busy}
                      />
                      <i
                        ref={meter}
                        className={
                          've-rec-meter' +
                          (mic === NO_MIC || micState !== 'granted'
                            ? ' off'
                            : '')
                        }
                        aria-hidden="true"
                      />
                    </span>
                    {micAct && (
                      <button
                        type="button"
                        className={
                          'btn btn-sm ve-rec-allow' +
                          (micState === 'prompt' ? ' btn-primary' : '')
                        }
                        disabled={busy || !micAct[1]}
                        data-tip={
                          micState === 'prompt'
                            ? 'Your browser asks whether Fil may use your microphone'
                            : undefined
                        }
                        onClick={micAct[1] || undefined}
                      >
                        {micState === 'asking' && <span className="spin" />}
                        {micAct[0]}
                      </button>
                    )}
                  </span>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={camToo}
                    className={'fz-check ve-rec-camtoo' + (camToo ? ' on' : '')}
                    disabled={busy}
                    data-tip={
                      pair
                        ? 'Record its camera clip at the same time'
                        : 'Record your camera at the same time, in the corner'
                    }
                    onClick={() => {
                      const on = !camToo;
                      setCamToo(on);
                      if (on) openCam();
                      else {
                        // One still being asked for isn't opened.
                        camAsk.current++;
                        stopTracks(camStream);
                        setCamState((st) => (st === 'asking' ? 'prompt' : st));
                      }
                    }}
                  >
                    <span className="fz-box">
                      {camToo && <Icon name="check" />}
                    </span>
                    Camera
                    {cams.length === 1 && (
                      <span className="ve-rec-camname lv-ellipsis">
                        {cams[0].label}
                      </span>
                    )}
                  </button>
                  {camToo && cams.length > 1 && (
                    <Select
                      col={null}
                      tip="Camera"
                      icon="webcam"
                      value={cam || cams[0]?.v}
                      options={cams}
                      display={
                        cams.find((c) => c.v === cam)?.label || cams[0]?.label
                      }
                      onChange={(v) => (setCam(v), openCam(v))}
                      className="ve-rec-sel ve-rec-camsel"
                      dim={busy}
                    />
                  )}
                  {camToo && camOff && (
                    <button
                      type="button"
                      className="btn btn-sm ve-rec-allow"
                      disabled={busy}
                      onClick={() => openCam()}
                    >
                      Try again
                    </button>
                  )}
                  {camToo &&
                    (camState === 'busy' ||
                      camState === 'none' ||
                      camState === 'error' ||
                      camState === 'lost') && (
                      <small className="ve-rec-camwhy">
                        {camState === 'busy'
                          ? 'Camera in use'
                          : camState === 'lost'
                            ? 'Camera disconnected'
                            : 'No camera'}
                      </small>
                    )}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={shared}
                    className={'fz-check' + (shared ? ' on' : '')}
                    disabled={busy}
                    data-tip="The sound of the tab or screen you share, with your voice"
                    onClick={() => setShared(!shared)}
                  >
                    <span className="fz-box">
                      {shared && <Icon name="check" />}
                    </span>
                    Sound of what you share
                  </button>
                  <span className="sp" />
                  <span className="ve-rec-when">
                    {!into && !clip?.rr && (
                      <div
                        className="fz-seg ve-rec-len"
                        role="group"
                        aria-label="How long"
                      >
                        <button
                          type="button"
                          className={!whole ? 'on' : undefined}
                          aria-pressed={!whole}
                          disabled={busy}
                          data-tip="Stops by itself at the clip’s length"
                          onClick={() => setWhole(false)}
                        >
                          {clock(dur)}
                        </button>
                        <button
                          type="button"
                          className={whole ? 'on' : undefined}
                          aria-pressed={whole}
                          disabled={busy}
                          data-tip="Until you stop: the clip takes the take’s length"
                          onClick={() => setWhole(true)}
                        >
                          Until I stop
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={count}
                      className={'fz-check ve-rec-cd' + (count ? ' on' : '')}
                      disabled={busy}
                      data-tip="Counts down before it records"
                      onClick={() => setCount(!count)}
                    >
                      <span className="fz-box">
                        {count && <Icon name="check" />}
                      </span>
                      {COUNT} s countdown
                    </button>
                    {voice && (
                      <CleanVoice
                        on={voice.on && voiceOk}
                        onChange={voice.set}
                        disabled={busy || !voiceOk}
                      />
                    )}
                  </span>
                </div>
              </>
            )}
          </div>
        )}
        {!gated && (
          <p
            className={'ve-rec-note' + (blocked && !busy ? ' is-warn' : '')}
            role={blocked ? 'status' : undefined}
          >
            {blocked && !busy ? (
              `Your browser blocks the ${blocked.toLowerCase()} here: allow it from the icon in the address bar, then try again.`
            ) : asking ? (
              'Your browser asks whether Fil may use it: choose Allow.'
            ) : (
              <>
                {size ? `${size.w} × ${size.h} · ` : ''}
                {about ? `${about} ` : ''}
                {into
                  ? `Your take goes into the library, then you set how it looks and make it a video${camToo ? ', your camera in its corner' : ''}.`
                  : `Your take goes into the library and onto the canvas beside this edit, then into the clip${camToo ? ', and your camera into its corner' : ''}.`}
              </>
            )}
          </p>
        )}
      </div>
      {away &&
        createPortal(
          <AwayBar
            phase={phase}
            left={left}
            target={target}
            onStop={() => (phase === 'count' ? cancelCount() : stop())}
          />,
          recHost(),
        )}
      {prompt.on && (
        <Prompter
          phase={phase}
          mic={
            mic === NO_MIC
              ? null
              : micStream.current?.getAudioTracks()[0] || null
          }
          hide={
            (phase === 'count' || phase === 'rec') &&
            !(self && from.current?.alone)
          }
          notice={
            window.RestrictionTarget
              ? 'Recording This tab, it stays on screen, out of the take; it hides for another tab, window or screen.'
              : 'It hides while you record: this browser can’t keep it out of the take.'
          }
          onClose={() => setPrompt({ on: false })}
        />
      )}
    </div>
  );
}

/** This tab being recorded, the editor stepped aside: a countdown, then
    the time and Stop, at the foot of the window (outside Fil's page, so
    left out of the recording where the browser can). */
function AwayBar({ phase, left, target, onStop }) {
  return (
    <div
      className="ve-rec-away"
      role="status"
      aria-live="polite"
      data-fil-rec-ui=""
    >
      {phase === 'count' ? (
        <>
          <b className="ve-rec-away-n" key={left}>
            {left}
          </b>
          <span>Recording this tab…</span>
          <button type="button" onClick={onStop}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <i className="ve-rec-dot" />
          <span className="ve-rec-away-t">
            {clock(left)}
            {target ? <small> / {clock(target)}</small> : null}
          </span>
          <button type="button" onClick={onStop}>
            <Icon name="stop" />
            Stop
          </button>
        </>
      )}
    </div>
  );
}

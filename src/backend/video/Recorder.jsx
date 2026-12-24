import { money } from '../../data/money.js';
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
import {
  CAM_SHAPES,
  camShapeOf,
  closeDoes,
  knownSecs,
  recordFiles,
  recScrim,
  takeAbout,
  takeBits,
  takeFit,
  takeName,
  takeSecs,
} from './record.js';
import {
  COUNT,
  LEAD_IN,
  NO_MIC,
  Said,
  TakeControls,
  access,
  clock,
  keepable,
  load,
  micChoices,
  recType,
  save,
  togglePlay,
  trouble,
} from './RecordKit.jsx';
import ScreenRecorder from './ScreenRecorder.jsx';
import Prompter, {
  PrompterMode,
  TimedScript,
  usePrompterPrefs,
} from './Prompter.jsx';
import { usePrompterApi } from './prompterHost.js';
import { scriptOf } from './prompter.js';
import { CheckWords, KeepPart, useTakeWords } from './TakeWords.jsx';
import { marksLine, reachIn, takeMarks } from './takeWords.js';
import TakeTrim, { useTakeFit } from './TakeTrim.jsx';
import RecSetup, { Tick } from './RecSetup.jsx';
import { hearTake, keptOf } from './takeTrim.js';
import { pauseStop } from './quiet.js';
import { CLEAN_SAYS, CleanVoice } from './CleanUp.jsx';
import { PartsBar, TakeAdds, UseTake } from './RecordAgain.jsx';
import { setRecBusy } from './recBusy.js';
import {
  keptUnder,
  originalAt,
  pictureAt,
  saysOwnTake,
  takeCredits,
} from './rerecord.js';
import { speedAt } from './speedMap.js';
import { cleanCredits } from './recNode.js';
import {
  LookPanel,
  useCamLook,
  useLookCanvas,
  useLookHover,
} from './CamLook.jsx';
import { lookOn, lookingOtherwise } from './camLook.js';
import { fitSize } from './frame.js';
import { readEnds, shortBy } from './takeFrames.js';
import './record.css';

/* Recording into a placeholder (record.js), over the video editor: the
   camera and microphone to use (the ones picked last, kept in this
   browser), what the camera sees, mirrored as a camera app shows it (the
   take isn't), in the clip's shape, the microphone's level, how long to
   record (the clip's length, or until stopped), a countdown, then the take
   played back to use or record again. A take is put in good order before
   it's used (its length known, quick to seek: remuxed by Mediabunny, not
   re-encoded) and goes up into the library and onto the canvas beside the
   edit as an upload does, then into the clip's place (`onTake`, the
   editor's ops.take). When the browser hasn't been asked yet, it says what
   it's about to ask; when the camera's blocked, how to allow it. */

// A camera's video bitrate at `size`, before it's held to the largest file.
const camBits = (size) => ((size?.h || 1080) >= 1000 ? 6_000_000 : 3_500_000);
// The circle a camera of `size` is seen in, as a share of the 16:9
// preview's height (it shows the middle of the picture, as wide as its
// narrower side).
const guide = (size) => {
  const ar = size?.w > 0 && size?.h > 0 ? size.w / size.h : 16 / 9;
  return ar >= 16 / 9 ? 16 / 9 / ar : Math.min(ar, 1);
};
/** `clip`: the placeholder (or take) recorded into; `onTake(take, {
    whole, progress })` puts a take ({ file, w, h, len, name }) in,
    resolving once it's in (throwing when it can't be); `max`: the largest
    file Fil keeps (a take stops short of it); `onClose`. `into`: a
    camera recording node's name on the canvas (recNode.js), recorded until
    stopped, its take the node's video. `voice`: a recording node's clean
    voice ({ on, set(on) }, recNode.js `rec.auto`), shown beside the
    countdown and ticked again on review, its price on Use take.
    `onShape(shape)`: the camera's shape picked here (record.js CAM_SHAPES),
    the video editor's. A clip recorded again (`rr`, rerecord.js) records until it's
    stopped, its bitrate kept to what its length fits, and `match` ({ on,
    set(on), credits(secs) }) is ticked on review beside Studio Sound:
    each sentence where the original's started once it's in, what's
    ticked adding up on Use take. `eyes` ({ on, set(on), credits(secs) }):
    eye contact on a camera take once it's in, ticked on review where it's
    available (NVIDIA's: EyeContactSection.jsx fixEyes), its price on Use take
    too. `parts`: a long stretch a part at a time, or a lane's cameras one after
    another (`parts.lane`, RecordAgain.jsx PartsBar): a take kept, it's ready
    for the next's. P pauses a take and carries it on; with the teleprompter's
    Learn on, a part at a time, each stretch from P to P is a take of the part,
    kept as it pauses (free: on time by its first word), and it stays on the
    part for another; ← and → go between parts (or the teleprompter's lines),
    1–9 put one of the part's takes in. Hovering the camera shows its look
    (CamLook.jsx, camLook.js), which goes on the clip with the take;
    `onLookAll(ids, look)` gives it to the other takes, and `lookBacks` ({
    pictures, picture(id), upload(file) }) has what can go behind you. On a
    canvas's recording node there's no clip to keep it on: `baked` has the
    take's `onTake` make it into the video (RecDialogs.jsx, told how far by
    `progress` and that it's at it by `making(on)`, `skipped()` when it's to be
    left as shot), `lookStart` the node's last. A clip recorded again is counted
    in by what plays before it: `countIn(from, to)` (the editor's player) plays
    the edit's LEAD_IN seconds before its stretch from the count's "2", { at()
    (where it's got to, null till it plays), stop() }, and the take starts as it
    gets there, so you come in on time; and `original` ({ list, url(asset) }:
    rerecord.js originalPictures, a take cut in pieces several), the take said
    again, plays muted in a corner in step with what's recorded, to keep to its
    pace. A tick each in Setup, kept in this browser: the original on to start
    with, the count-in off. */
export default function Recorder(props) {
  // A screen's has its own (ScreenRecorder.jsx).
  return props.clip?.rec === 'screen' ? (
    <ScreenRecorder {...props} />
  ) : (
    <CameraRecorder {...props} />
  );
}
function CameraRecorder({
  clip,
  edit,
  mix,
  onTake,
  onClose,
  max,
  into,
  voice,
  onShape,
  match,
  eyes,
  lips,
  parts,
  onLookAll,
  lookBacks,
  lookStart,
  baked,
  countIn,
  original,
}) {
  const [kept] = useState(load);
  const [phase, setPhase] = useState('start');
  const [why, setWhy] = useState('');
  const [cams, setCams] = useState([]);
  const [mics, setMics] = useState([]);
  const [cam, setCam] = useState(kept.cam || '');
  const [mic, setMic] = useState(kept.mic || '');
  const redo = !!clip?.rr;
  // (Moved along a lane's cameras, the next may be either kind.)
  const [wholeSet, setWhole] = useState(!!kept.whole);
  const whole = !!into || redo || wholeSet;
  const [count, setCount] = useState(kept.count !== false);
  // A clip recorded again: each take stopped at its stretch's length, to
  // review, and the quiet before its first word and after its last left
  // out as it goes in; both on to start with, kept in this browser.
  const [onTime, setOnTime] = useState(kept.onTime !== false);
  const [trimQuiet, setTrimQuiet] = useState(kept.trimQuiet !== false);
  // Counted in by the original's sound (off to start with: the edit
  // playing as you start a take is in the way; kept as `countIn`, not the
  // `leadIn` that had it on), and its picture in the corner.
  const [leadIn, setLeadIn] = useState(kept.countIn === true);
  const [showOrig, setShowOrig] = useState(kept.orig !== false);
  // A part at a time, or a lane's cameras one after another: Use take goes
  // on to the next one to record (on to start with), or stays for another
  // take.
  const [nextPart, setNextPart] = useState(kept.nextPart !== false);
  // Check words: each take's words heard as it records (paid as following
  // your voice is), for review to mark its fillers and what's said again,
  // and to keep a part of it to the end of a sentence. On to start with.
  const [checkWords, setCheckWords] = useState(kept.words !== false);
  const [left, setLeft] = useState(0);
  const [took, setTook] = useState(0);
  // How far the take's picture stops before its sound: it's happened under heavy
  // load. Read from the take here, on the side: Use take doesn't wait for it.
  const [shortTake, setShortTake] = useState(0);
  const [take, setTake] = useState(null);
  const [pct, setPct] = useState(null);
  const [size, setSize] = useState(null);
  // Stopped at the largest file kept.
  const [full, setFull] = useState(false);
  // The microphone blocked (the browser's, or macOS's): takes without sound.
  const [micOff, setMicOff] = useState(false);
  // Its voice cleaned once it's in: on, with sound to clean.
  const cleans = !!voice?.on && mic !== NO_MIC && !micOff;
  // What goes in with a take, ticked on review too (RecordAgain.jsx
  // TakeAdds): its timing matched, its voice cleaned, its eyes on the lens.
  const adds = {
    match,
    clean:
      voice && mic !== NO_MIC && !micOff
        ? { on: voice.on, set: voice.set, label: voice.label || 'Clean voice' }
        : null,
    eyes,
  };
  // The teleprompter, by the camera (only the camera's in the take).
  const [prompt, setPrompt] = usePrompterPrefs();
  // Learn: a line learned, then said to the camera, a beat to look up
  // first. A part at a time (a clip recorded again, `quick`): P ends a take, to
  // review, as Space does.
  const learning = prompt.on && prompt.learn;
  const quick = learning && !!parts && redo && !into;
  // More than one part (a long stretch, or one said a sentence at a time).
  const multi = (parts?.list.length || 0) > 1;
  // Which part this is: of a long stretch, or of its lane's cameras.
  const here = parts?.lane ? parts.list.find((x) => x.on) : null;
  const partNo = clip?.rr?.part || (here ? [here.k, here.n] : null);
  const countFor = learning ? 1 : COUNT;
  // (Not in Learn, a beat to look up first; nor at the edit's start.)
  const canLead = redo && !!countIn && !learning && clip.rr.a > 0.05;
  const leading = canLead && leadIn && count;
  // The original's picture: where it's to be (timeline seconds) as it goes.
  const origAt = useRef(() => clip?.rr?.a || 0);
  const lead = useRef(null);
  // The teleprompter's ← and → (its lines, with no parts to go between).
  const [step, setStep] = useState(null);
  // Time a take's been paused (`ms`, and since `at` while it is), left
  // out of its length.
  const held = useRef({ ms: 0, at: 0 });
  const live = useRef(null);
  const takeV = useRef(null);
  const meter = useRef(null);
  // The bar under a take, moved as it records (begin's tick).
  const prog = useRef(null);
  // Stop on time, as a take records: told the microphone's level, it
  // says when the take's reached a pause past its part (quiet.js pauseStop).
  const onPause = useRef(null);
  const stream = useRef(null);
  const audio = useRef(null);
  const rec = useRef(null);
  const timers = useRef([]);
  const gone = useRef(false);
  // A clip recorded again: its stretch's length (the take's clip may be
  // shorter or longer by now), shown as the time to keep to.
  const span = clip?.rr && clip.rr.b > clip.rr.a ? clip.rr.b - clip.rr.a : 0;
  // The part's stretch, and where its first word is, in a take's seconds.
  const sp = clip ? E.speedOf(clip) : 1;
  const spanIn = span * sp;
  const dur = span || clip?.dur || 10;
  // (On time: as long as the part, and as much later as the teleprompter
  // lights its last word than the original said it, Prompter.jsx.)
  const timed = useContext(TimedScript);
  const target = whole
    ? redo && onTime && span
      ? span + (timed?.lag || 0)
      : null
    : dur;
  // Stopped on time at the first pause past the part, not mid-word.
  const toPause = whole && redo && !!target;
  // Past the original's length, it says so as it records (or that it's
  // waiting for a pause).
  const late = !!span && left > span + 0.5 && !toPause;
  // A take recorded again much longer than its stretch: trimmed where the
  // original ends (asked on review, on to start with).
  const [trimEnd, setTrimEnd] = useState(true);
  // A take recorded again, on review: its sound heard here, its fit to its
  // part, and kept whole (TakeTrim.jsx useTakeFit).
  const { hearing, fit, setFit, fitFrom, slide, wholeIn, spanNow, wholeTick } =
    useTakeFit({
      take,
      on: redo,
      spanIn,
      w0: (clip?.rr?.w0 || 0) * sp,
      fromStart: !trimQuiet,
      took,
      matching: !!match?.on,
    });
  // Its words checked as it records (TakeWords.jsx), here, by its script.
  const prompterApi = usePrompterApi();
  const micTrack =
    micOff || mic === NO_MIC
      ? null
      : stream.current?.getAudioTracks()[0] || null;
  const canCheck = redo && !into && !!prompterApi;
  const said = useTakeWords({
    on: canCheck && checkWords && !!micTrack,
    api: prompterApi,
    track: micTrack,
    phase,
  });
  const script = useMemo(() => {
    if (!timed?.text) return null;
    const s = scriptOf(timed.text);
    return {
      n: s.words.map((w) => w.n),
      t: s.words.map((w) => s.lines[w.line].parts[w.part].t),
      times: timed.orig || timed.times || [],
    };
  }, [timed]);
  const shape = camShapeOf(clip);
  // How the camera looks (CamLook.jsx useCamLook). On a canvas's node (`baked`)
  // it goes into the take's video.
  const canLook = !into || !!baked;
  const lookCam = cams.find((c) => c.v === cam)?.label || cams[0]?.label || '';
  const {
    look,
    setLook,
    looks,
    before,
    setBefore,
    effects: lookEffectsNow,
    behind: lookBehind,
    picture: backPicture,
  } = useCamLook({
    can: canLook,
    edit,
    clip,
    start: lookStart,
    camera: lookCam,
    kept,
    backs: lookBacks,
    solid: !!baked,
  });
  const reviewing = phase === 'review' || phase === 'saving';
  const reviewBlob = reviewing ? take?.blob : null;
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
  // checked) and where the rest of its part starts, recorded next; none when
  // it all fits or little's left.
  const keepPlan = useMemo(() => {
    if (!reviewing || !redo || !fit || !hearing?.said || match?.on) return null;
    const L = hearing.len || took;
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
    took,
    match?.on,
  ]);
  useEffect(() => {
    setShortTake(0);
    if (!reviewBlob) return;
    let gone = false;
    import('./media.js')
      .then(({ mediabunny }) => mediabunny())
      .then((mb) => readEnds(mb, new mb.BlobSource(reviewBlob)))
      .then((f) => !gone && setShortTake(shortBy(f)))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [reviewBlob]);
  const lookCanvas = useRef(null);
  // Its look being made into a video (`baked`): "Keep as shot" lets it go.
  const [making, setMaking] = useState(false);
  const skipLook = useRef(false);
  // Drawn as large as it shows, its lengths (grain, a sharpen's reach) a
  // frame's, as the timeline's are.
  const frameIs = edit ? E.frameOf(edit.ratio) : null;
  const lookSource = useCallback(
    () =>
      phaseRef.current === 'review' || phaseRef.current === 'saving'
        ? takeV.current
        : live.current,
    [],
  );
  const lookK = (w, W, H) =>
    frameIs ? w / fitSize(W, H, frameIs, clip?.fit)[0] : 0;
  const lookSeen =
    canLook &&
    !before &&
    phase !== 'opening' &&
    ['ready', 'count', 'rec', 'paused', 'review', 'saving'].includes(phase);
  const { gaveUp: lookGaveUp, cutting } = useLookCanvas(
    lookCanvas,
    reviewing ? takeV : live,
    lookSeen ? lookEffectsNow : [],
    {
      k: lookK,
      at: reviewing ? take?.url : 'live',
      guard: phase === 'rec' || phase === 'paused',
      back: lookSeen ? lookBehind : null,
      picture: backPicture,
      mirror: !reviewing,
    },
  );
  // Between takes, its controls when you hover; never over a take.
  const lookCan = canLook && (phase === 'ready' || phase === 'review');
  const lookHover = useLookHover(lookCan);
  useEffect(() => {
    if (!lookCan) setBefore(false);
  }, [lookCan]);
  const lookOthers =
    lookCan && onLookAll ? lookingOtherwise(edit, clip, look) : null;
  // Where it is, for what's heard later (the camera unplugged).
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  // Getting ready and recording: the page's yours (recBusy.js).
  useEffect(() => {
    setRecBusy(
      phase === 'ready' ||
        phase === 'count' ||
        phase === 'rec' ||
        phase === 'paused',
    );
    return () => setRecBusy(false);
  }, [phase]);
  // Kept with the screen recorder's picks, not over them.
  useEffect(
    () =>
      save({
        ...load(),
        cam,
        mic,
        ...(into || redo ? {} : { whole }),
        count,
        onTime,
        trimQuiet,
        nextPart,
        looks,
        countIn: leadIn,
        orig: showOrig,
        words: checkWords,
      }),
    [
      cam,
      mic,
      whole,
      count,
      onTime,
      trimQuiet,
      nextPart,
      looks,
      leadIn,
      showOrig,
      checkWords,
    ],
  );

  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const quiet = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    // (The original's sound counting it in, stopped.)
    lead.current?.stop();
    lead.current = null;
  };
  const stopStream = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    audio.current?.ctx.close().catch(() => {});
    audio.current = null;
    if (live.current) live.current.srcObject = null;
  };

  // The devices there are (named once the camera's allowed).
  const listDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const named = (k, word) =>
        all
          .filter((d) => d.kind === k && d.deviceId)
          .map((d, i) => ({
            v: d.deviceId,
            label: (d.label || `${word} ${i + 1}`).replace(
              /\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i,
              '',
            ),
          }));
      if (!gone.current) {
        setCams(named('videoinput', 'Camera'));
        setMics(named('audioinput', 'Microphone'));
      }
    } catch {
      /* none listed */
    }
  }, []);

  // The camera (and microphone) opened, shown, the microphone's level
  // read as it goes.
  const open = useCallback(
    async (camId, micId) => {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        setPhase('unsupported');
        return;
      }
      stopStream();
      setPhase('opening');
      setMicOff(false);
      const video = {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
        ...(camId ? { deviceId: { exact: camId } } : {}),
      };
      const sound =
        micId === NO_MIC
          ? false
          : {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              ...(micId ? { deviceId: { exact: micId } } : {}),
            };
      let s;
      try {
        s = await navigator.mediaDevices.getUserMedia({ video, audio: sound });
      } catch (err) {
        // The microphone blocked: asked together, it blocks the camera too,
        // so the camera alone, a take without sound, said.
        if (sound && trouble(err) === 'denied') {
          try {
            s = await navigator.mediaDevices.getUserMedia({
              video,
              audio: false,
            });
            setMicOff(true);
          } catch (again) {
            err = again;
          }
        }
        // A camera or microphone picked before that's gone: the usual ones.
        if (
          !s &&
          (err?.name === 'OverconstrainedError' ||
            (err?.name === 'NotFoundError' &&
              (camId || (micId && micId !== NO_MIC))))
        ) {
          try {
            s = await navigator.mediaDevices.getUserMedia({
              video: { ...video, deviceId: undefined },
              audio: sound && { ...sound, deviceId: undefined },
            });
            setCam('');
            if (micId !== NO_MIC) setMic('');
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
      if (gone.current) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = s;
      const v = live.current;
      if (v) {
        v.srcObject = s;
        v.play().catch(() => {});
      }
      const st = s.getVideoTracks()[0]?.getSettings?.() || {};
      setSize(st.width && st.height ? { w: st.width, h: st.height } : null);
      // A camera unplugged (or gone with Continuity Camera) while it's
      // open: recording, the take so far is kept to look at; a take in hand
      // stays (Record again opens a camera again); else it says so.
      s.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (gone.current || stream.current !== s) return;
        const p = phaseRef.current;
        if (rec.current && rec.current.state !== 'inactive')
          return void rec.current.stop();
        if (p === 'review' || p === 'saving') return;
        quiet();
        setPhase('lost');
      });
      if (s.getAudioTracks().length) {
        try {
          const ctx = new AudioContext();
          const an = ctx.createAnalyser();
          an.fftSize = 1024;
          ctx.createMediaStreamSource(s).connect(an);
          audio.current = { ctx, an, buf: new Float32Array(an.fftSize) };
        } catch {
          audio.current = null;
        }
      }
      setPhase('ready');
      listDevices();
    },
    [listDevices],
  );

  // Opened: straight to the camera when it's allowed already, else what
  // the browser is about to ask first.
  useEffect(() => {
    gone.current = false;
    let off = false;
    // The cameras and microphones by name where they're listed before
    // anything's allowed.
    listDevices();
    (async () => {
      const state = await access('camera');
      if (off) return;
      if (state === 'granted') open(kept.cam || '', kept.mic || '');
      else if (state === 'denied') setPhase('denied');
      else setPhase('ask');
    })();
    const changed = () => listDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', changed);
    return () => {
      off = true;
      gone.current = true;
      quiet();
      navigator.mediaDevices?.removeEventListener?.('devicechange', changed);
      if (rec.current && rec.current.state !== 'inactive') {
        rec.current.onstop = null;
        rec.current.stop();
      }
      stopStream();
    };
  }, []);
  useEffect(() => () => take?.url && URL.revokeObjectURL(take.url), [take]);
  // The microphone's level, drawn as it goes (not through React).
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const a = audio.current;
      const el = meter.current;
      // (Read once a frame, for the meter and the pause it listens for.)
      const lv = a ? levelOf(a) : null;
      if (lv && el) {
        const db = 20 * Math.log10(Math.max(lv.peak, 1e-4));
        el.style.setProperty(
          '--lv',
          Math.max(0, Math.min(1, (db + 54) / 54)).toFixed(3),
        );
      } else el?.style.setProperty('--lv', '0');
      hearPause(lv);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // The microphone now: its loudest sample and its loudness (RMS, dB).
  const levelOf = (a) => {
    a.an.getFloatTimeDomainData(a.buf);
    let peak = 0,
      sq = 0;
    for (let i = 0; i < a.buf.length; i++) {
      peak = Math.max(peak, Math.abs(a.buf[i]));
      sq += a.buf[i] * a.buf[i];
    }
    return { peak, db: 10 * Math.log10(sq / a.buf.length + 1e-12) };
  };
  const hearPause = (lv = null) => {
    const p = onPause.current;
    if (p && audio.current && rec.current?.state === 'recording')
      p.stop.hear((lv || levelOf(audio.current)).db, p.at());
  };

  /* Recording. */
  const begin = () => {
    const s = stream.current;
    if (!s) return;
    const type = recType();
    const t0 = performance.now();
    held.current = { ms: 0, at: 0 };
    const secsIn = () =>
      (performance.now() -
        t0 -
        held.current.ms -
        (held.current.at ? performance.now() - held.current.at : 0)) /
      1000;
    setFull(false);
    // About 45 MB a minute at 1080p, held to the largest file kept; stopped
    // short of it.
    const [r] = recordFiles(
      [
        {
          key: 'cam',
          stream: s,
          bits: takeBits(camBits(size), max, knownSecs(clip)),
        },
      ],
      {
        type,
        max,
        onFull: () => (setFull(true), r.stop()),
        onDone: ({ cam: blob }) => {
          quiet();
          if (!blob.size) return setPhase('ready');
          const secs = secsIn();
          setTook(secs);
          setTake({ blob, url: URL.createObjectURL(blob), len: secs });
          setPhase('review');
        },
        onError: (err) => {
          setWhy(err?.message || '');
          setPhase('error');
        },
      },
    );
    if (!r) return;
    rec.current = r;
    origAt.current = () => (clip.rr?.a || 0) + secsIn();
    onPause.current = toPause ? { stop: pauseStop(target), at: secsIn } : null;
    r.start(500);
    setPhase('rec');
    setLeft(0);
    // What the time shows changes once a second (the clock, the phone, a
    // part running long, the wait for a pause): the recorder's drawn again
    // only then, not every tick, and its bar moved by itself between.
    let shown = '';
    const tick = () => {
      if (rec.current !== r || r.state === 'inactive') return;
      const s2 = secsIn();
      const now = [
        Math.floor(s2),
        !!span && s2 > span + 0.5,
        !!target && s2 >= target,
      ].join();
      if (now !== shown) {
        shown = now;
        setLeft(s2);
      }
      if (target || span)
        prog.current?.style.setProperty(
          '--p',
          Math.min(1, s2 / (target || span)),
        );
      // On time: stopped, to review (in Learn too, where P keeps a take);
      // a take recorded again at the first pause past its part.
      hearPause();
      const p = onPause.current;
      if (
        target &&
        r.state === 'recording' &&
        (p ? p.stop.stop(s2) : s2 >= target)
      )
        r.stop();
      else later(tick, 100);
    };
    later(tick, 100);
  };
  const start = () => {
    if (phase !== 'ready') return;
    if (!count) return begin();
    setPhase('count');
    setLeft(countFor);
    const end = performance.now() + countFor * 1000;
    origAt.current = () =>
      (clip.rr?.a || 0) - Math.max(0, end - performance.now()) / 1000;
    if (!leading) {
      for (let i = 1; i <= countFor; i++)
        later(
          () => (i === countFor ? begin() : setLeft(countFor - i)),
          i * 1000,
        );
      return;
    }
    // Counted in by the original: what plays before its stretch heard
    // from the count's "2", the take begun as the sound gets there (or a
    // moment after the count, should it not).
    for (let i = 1; i < countFor; i++)
      later(() => setLeft(countFor - i), i * 1000);
    const to = clip.rr.a,
      from = Math.max(0, to - LEAD_IN);
    later(
      () => {
        const h = (lead.current = countIn(from, to));
        origAt.current = () =>
          h.at() ??
          (clip.rr?.a || 0) - Math.max(0, end - performance.now()) / 1000;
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
      Math.max(0, countFor - (to - from)) * 1000,
    );
  };
  const cancelCount = () => {
    quiet();
    setPhase('ready');
  };
  const stop = () =>
    rec.current && rec.current.state !== 'inactive' && rec.current.stop();
  // Paused: nothing's recorded until it carries on, the time between left
  // out of the take.
  const pause = () => {
    if (rec.current?.state !== 'recording') return;
    rec.current.pause();
    held.current.at = performance.now();
    setPhase('paused');
  };
  const resume = () => {
    if (rec.current?.state !== 'paused') return;
    rec.current.resume();
    held.current.ms += performance.now() - held.current.at;
    held.current.at = 0;
    setPhase('rec');
  };
  // P: say it, and pause. In Learn a part at a time, pausing ends the
  // take, to review (nothing goes in till it's used); else the take pauses
  // and carries on.
  const sayOrPause = () => {
    if (phase === 'ready') start();
    else if (phase === 'count') {
      quiet();
      begin();
    } else if (phase === 'rec' && quick) stop();
    else if (phase === 'rec') pause();
    else if (phase === 'paused') resume();
  };
  // (Pause at the line's end, heard in the teleprompter: as P.)
  const sayNow = useRef(sayOrPause);
  sayNow.current = sayOrPause;
  // The teleprompter's, the same from one draw to the next, so drawing the
  // recorder again doesn't draw its script again (Prompter is memo).
  const promptEnd = useCallback(
    () => phaseRef.current === 'rec' && sayNow.current(),
    [],
  );
  const promptClose = useCallback(() => setPrompt({ on: false }), [setPrompt]);
  const again = () => {
    setTake(null);
    setTook(0);
    setPct(null);
    setWhy('');
    if (stream.current?.getVideoTracks()[0]?.readyState === 'live') {
      setPhase('ready');
      const v = live.current;
      if (v && v.srcObject !== stream.current) {
        v.srcObject = stream.current;
        v.play().catch(() => {});
      }
    } else open(cam, mic);
  };
  // Matched to the original's timing when that's ticked.
  const keepTake = async (part = null) => {
    const t = take;
    if (!t || phase === 'saving') return;
    const withMatch = !!match?.on;
    const withEyes = !!eyes?.on;
    setPhase('saving');
    setPct(null);
    setWhy('');
    try {
      const name = takeName(clip.rec);
      // Where its speech is, heard here (on review already, else now), so
      // it goes in from its first word without waiting on the library.
      const h = !redo ? null : hearing || (await hearTake(t.blob));
      const ready = await keepable(t.blob, name, {
        w: size?.w,
        h: size?.h,
        len: t.len,
      });
      // What of it goes in, and where in its part (its fit on review).
      // (Keep this part: up to where it says, the rest of its part next.)
      const f =
        part && fit
          ? { ...fit, r: [fit.r[0], Math.min(fit.r[1], part.to - fit.off)] }
          : fit;
      const k = redo && f ? keptOf(f, h?.len || t.len, spanNow) : null;
      skipLook.current = false;
      await onTake(
        { ...ready, name, ...(canLook ? { look } : {}) },
        {
          whole,
          progress: (p) => !gone.current && setPct(p),
          making: (on) => !gone.current && setMaking(on),
          skipped: () => skipLook.current,
          clean: !!cleans,
          match: withMatch,
          eyes: withEyes,
          lips: !!lips?.on,
          trim: !k && !!span && trimEnd && !!takeFit(t.len, span).over,
          stay: !part && multi && !nextPart,
          quiet: redo && !trimQuiet,
          said: h?.said || null,
          fit: k && { from: k.from, to: k.to, lead: k.lead },
          room: !part && !!k && wholeIn > 0 && !withMatch,
          rest: part && { first: part.first, end: part.end },
        },
      );
      if (gone.current) return;
      if (parts || part) again();
      else onClose();
    } catch (err) {
      if (gone.current) return;
      setWhy(err?.message || 'The take couldn’t be saved.');
      setPhase('review');
    }
  };
  const camLabel = cams.find((c) => c.v === cam)?.label || cams[0]?.label || '';
  const micLabel =
    mic === NO_MIC || micOff
      ? 'No sound'
      : mics.find((m) => m.v === mic)?.label || mics[0]?.label || '';
  const pickCam = (v) => {
    setCam(v);
    if (
      phase === 'ready' ||
      phase === 'busy' ||
      phase === 'none' ||
      phase === 'lost'
    )
      open(v, mic);
  };
  const pickMic = (v) => {
    setMic(v);
    if (phase === 'ready') open(cam, v);
  };

  // Its keys: Space records and stops, ↵ uses the take, Esc steps back
  // (the countdown, then the panel; while recording it stops); P says it
  // and pauses (sayOrPause), ← and → (and a presenter clicker's Page Up
  // and Page Down) go between parts or the teleprompter's lines, 1–9 put
  // one of the part's takes in.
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
    if (!lookSlider && e.target.closest?.('input, textarea, select')) return;
    // A menu open (a device's), or Setup, has its own keys.
    if (document.querySelector('.menu.on, .ve-rec-pop')) return;
    const k = e.key;
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    let done = true;
    if (k === 'Escape' && lookHover.held) lookHover.setHeld(false);
    else if (k === 'Escape') {
      if (phase === 'count') cancelCount();
      else if (phase === 'rec' || phase === 'paused') stop();
      else if (phase !== 'saving') onClose();
    } else if (k === ' ') {
      if (phase === 'ready') start();
      else if (phase === 'count') {
        quiet();
        begin();
      } else if (phase === 'rec' || phase === 'paused') stop();
      else if (phase === 'review') togglePlay(takeV.current);
      else done = false;
    } else if (k === 'Enter' && phase === 'review') keepTake();
    else if (
      (k === 'k' || k === 'K') &&
      plain &&
      phase === 'review' &&
      keepPlan
    )
      keepTake(keepPlan);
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
      plain &&
      phase === 'review' &&
      fit
    )
      slide(
        (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.5 : 0.1),
        takeV.current,
      );
    else if (
      (k === 'p' || k === 'P') &&
      plain &&
      ['ready', 'count', 'rec', 'paused'].includes(phase)
    )
      sayOrPause();
    else if (
      ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'].includes(k) &&
      plain &&
      !e.shiftKey &&
      (phase === 'ready' || phase === 'paused')
    ) {
      const d = k === 'ArrowLeft' || k === 'PageUp' ? -1 : 1;
      const list = parts?.list || [];
      const to = list[list.findIndex((x) => x.on) + d];
      if (list.length > 1 && phase === 'ready') {
        if (to) parts.go(to.id);
      } else if (learning) setStep((x) => ({ k: (x?.k || 0) + 1, d }));
      else done = false;
    } else if (/^[1-9]$/.test(k) && plain && parts && phase === 'ready') {
      const cur = parts.list.find((x) => x.on);
      const t = cur?.takes[+k - 1];
      if (t && !t.used) parts.use(cur.id, t.asset);
      else if (!t) done = false;
    } else done = false;
    if (done) e.preventDefault();
    // Nothing under it hears its keys (the canvas's Delete, the editor's).
    if (done || !(e.metaKey || e.ctrlKey)) e.stopPropagation();
  };
  useEffect(() => {
    const on = (e) => keys.current(e);
    document.addEventListener('keydown', on, true);
    return () => document.removeEventListener('keydown', on, true);
  }, []);

  if (!clip) return null;
  // (A take kept as it pauses in Learn: the camera still shown.)
  const showLive = ['opening', 'ready', 'count', 'rec', 'paused'].includes(
    phase,
  );
  const busy =
    phase === 'rec' ||
    phase === 'paused' ||
    phase === 'count' ||
    phase === 'saving';
  const camName = cams.find((c) => c.v === cam)?.label || cams[0]?.label;
  const shorter = take && !whole && took < dur - 0.25;
  // What Setup has set, said under it.
  const summary = [
    !into && !redo && (whole ? 'Until you stop' : `Stops at ${clock(dur)}`),
    redo && onTime && 'Stops on time',
    redo && trimQuiet && 'trims silence',
    count &&
      (learning || leading ? `${countFor} s count-in` : `${COUNT} s countdown`),
    redo && original && showOrig && 'original shown',
    voice?.on && (voice.label || 'clean voice'),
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
          've-rec' +
          (phase === 'rec' || phase === 'paused' ? ' is-rec' : '') +
          (reviewing && redo ? ' is-trim' : '')
        }
        role="dialog"
        aria-modal="true"
        aria-label="Record camera"
      >
        <header className="ve-rec-h">
          <Icon name="webcam" />
          <b>Record camera</b>
          {partNo && (
            <span className="ve-rec-now">
              Part {partNo[0]} of {partNo[1]}
            </span>
          )}
          <span className="ve-rec-for lv-ellipsis">
            {into
              ? `into ${into}`
              : redo
                ? `${partNo ? '· ' : ''}${clip.rr.name || clip.name || 'The clip'}${clip.rr.line ? ` · line ${clip.rr.line}` : ''} again · ${E.lengthLabel(dur)}`
                : `${partNo ? '· ' : ''}into ${clip.name || 'Camera'} · ${E.lengthLabel(dur)}`}
          </span>
          <PrompterMode disabled={busy} />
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
        <div
          className={
            've-rec-view s-' +
            shape +
            (take && reviewing && !redo ? ' has-player' : '')
          }
          {...lookHover.view}
        >
          <video
            ref={live}
            className={'ve-rec-live' + (showLive ? '' : ' off')}
            muted
            playsInline
            autoPlay
            aria-label="What the camera sees"
          />
          {take && reviewing && (
            <>
              <video
                ref={takeV}
                key={take.url}
                className="ve-rec-take"
                src={take.url}
                playsInline
                autoPlay
                aria-label="Your take"
                onClick={() => togglePlay(takeV.current)}
              />
            </>
          )}
          {canLook && (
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
          )}
          {take && reviewing && !redo && (
            <TakeControls key={'tc-' + take.url} video={takeV} len={took} />
          )}
          {showLive && shape !== 'full' && (
            <i
              className="ve-rec-guide"
              style={{ '--d': guide(size) }}
              aria-hidden="true"
            />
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
                {learning
                  ? 'Eyes on the camera'
                  : leading
                    ? 'The original plays you in · Space to start now'
                    : 'Space to start now · Esc to stop'}
              </small>
            </button>
          )}
          {/* (One player for the recorder's life: each new <video> keeps memory.) */}
          {redo && original && (
            <Original
              list={original.list}
              url={original.url}
              at={phase === 'ready' ? () => clip.rr.a : () => origAt.current()}
              going={phase === 'count' || phase === 'rec'}
              hidden={
                !showOrig ||
                !['ready', 'count', 'rec', 'paused'].includes(phase)
              }
            />
          )}
          {(phase === 'rec' || phase === 'paused') && (
            <span
              className={
                've-rec-on' +
                (late ? ' is-late' : '') +
                (phase === 'paused' ? ' is-paused' : '')
              }
              role="status"
            >
              <i />
              {phase === 'paused' ? 'Paused' : clock(left)}
              {phase === 'paused' ? (
                <small> · {clock(left)}</small>
              ) : target || span ? (
                <small> / {clock(target || span)}</small>
              ) : null}
              {late && <small> · over the original</small>}
              {toPause && phase === 'rec' && left >= target && (
                <small> · stops at your next pause</small>
              )}
            </span>
          )}
          {(phase === 'rec' || phase === 'paused') && (target || span) > 0 && (
            <span
              ref={prog}
              className={'ve-rec-prog' + (late ? ' is-late' : '')}
              style={{ '--p': Math.min(1, left / (target || span)) }}
              aria-hidden="true"
            />
          )}
          {lookCan && (
            <>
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
                size={
                  frameIs
                    ? Math.max(frameIs.w, frameIs.h)
                    : Math.max(size?.w || 0, size?.h || 0) || 1920
                }
                solid={!!baked}
                baked={!!baked}
              />
            </>
          )}
          {!showLive && !take && (
            <Said
              phase={phase}
              why={why}
              onAsk={() => open(cam, mic)}
              onAgain={() => open(cam, mic)}
            />
          )}
          {phase === 'opening' && (
            <span className="ve-rec-wait">
              <span className="spin" />
              Opening the camera…
            </span>
          )}
        </div>

        {reviewing && redo ? (
          <TakeTrim
            heard={hearing}
            len={took}
            span={spanNow}
            fit={fit}
            start={fitFrom && { ...fitFrom, r: [fitFrom.r[0], spanNow] }}
            onFit={phase === 'saving' ? null : setFit}
            video={takeV}
            moves={Math.max(0, (spanNow - spanIn) / sp)}
            back={(clip?.rr?.room?.by || 0) * sp}
            sp={sp}
            keep={
              wholeTick && (
                <TakeAdds
                  took={took}
                  whole={wholeTick}
                  disabled={phase === 'saving'}
                />
              )
            }
            warn={
              shortTake
                ? `The picture stops ${shortTake.toFixed(1)} s before the sound`
                : ''
            }
            note={why || (full ? 'Stopped at the largest file Fil keeps.' : '')}
            marks={marks}
            aside={
              <KeepPart
                plan={keepPlan}
                disabled={phase === 'saving'}
                onKeep={() => keepTake(keepPlan)}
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
              took={took}
              match={match}
              clean={adds.clean}
              eyes={eyes}
              lips={lips}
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
              credits={takeCredits(took, adds)}
              saving={phase === 'saving'}
              pct={pct}
              onUse={() => keepTake()}
            />
          </TakeTrim>
        ) : (
          <div className="ve-rec-bar">
            {reviewing ? (
              <>
                <span
                  className={
                    've-rec-took' +
                    (shortTake ||
                    (span &&
                      (takeFit(took, span).over || takeFit(took, span).under))
                      ? ' is-off'
                      : '')
                  }
                >
                  <b>
                    Take · {E.lengthLabel(Math.round(took * 10) / 10)}
                    {span > 0 && takeFit(took, span).over ? (
                      <em>
                        {' '}
                        · {E.lengthLabel(takeFit(took, span).over)} longer than
                        the original’s{' '}
                        {E.lengthLabel(Math.round(span * 10) / 10)}
                      </em>
                    ) : null}
                    {span > 0 && takeFit(took, span).under ? (
                      <em>
                        {' '}
                        · {E.lengthLabel(takeFit(took, span).under)} shorter
                        than the original’s{' '}
                        {E.lengthLabel(Math.round(span * 10) / 10)}
                      </em>
                    ) : null}
                    {shortTake ? (
                      <em>
                        {' '}
                        · The picture stops {shortTake.toFixed(1)} s before the
                        sound
                      </em>
                    ) : null}
                  </b>
                  <small>
                    {making
                      ? 'Making your look, here in this browser. Keep this tab open until it’s done.'
                      : why
                        ? why
                        : full
                          ? 'Stopped at the largest file Fil keeps.'
                          : redo
                            ? match?.on
                              ? 'It goes in with each sentence where the original’s started.'
                              : match
                                ? 'It goes in on time by its first word. Match the timing moves each sentence to where the original’s started.'
                                : 'It goes in on time with the original.'
                            : into
                              ? `It becomes ${into}’s video${baked && lookOn(look) ? ', with your look' : ''}${cleans ? `${baked && lookOn(look) ? ' and' : ','} its voice cleaned by Cleanvoice` : ''}.`
                              : shorter
                                ? `Shorter than the clip: it’ll be ${E.lengthLabel(Math.round(took * 10) / 10)} long.`
                                : whole
                                  ? 'The clip takes its length.'
                                  : 'It fills the clip.'}
                  </small>
                  <TakeAdds
                    took={took}
                    match={match}
                    clean={adds.clean}
                    eyes={eyes}
                    lips={lips}
                    trim={
                      span > 0 && takeFit(took, span).over
                        ? { on: trimEnd, set: setTrimEnd }
                        : null
                    }
                    next={multi ? { on: nextPart, set: setNextPart } : null}
                    disabled={phase === 'saving'}
                  />
                </span>
                <span className="sp" />
                {making ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => (skipLook.current = true)}
                  >
                    Keep as shot
                  </button>
                ) : (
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
                )}
                <UseTake
                  credits={takeCredits(took, adds)}
                  saving={phase === 'saving'}
                  pct={pct}
                  onUse={() => keepTake()}
                />
              </>
            ) : (
              <>
                <div className="ve-rec-devs">
                  <Select
                    col={null}
                    tip="Camera"
                    icon="webcam"
                    value={cam || cams[0]?.v}
                    display={camName || 'Camera'}
                    options={cams.length ? cams : [{ v: '', label: 'Camera' }]}
                    onChange={pickCam}
                    className="ve-rec-sel"
                    dim={busy}
                  />
                  <span className="ve-rec-mic">
                    <Select
                      col={null}
                      tip="Microphone"
                      icon={mic === NO_MIC || micOff ? 'mic-off' : 'mic'}
                      value={mic || mics[0]?.v}
                      options={micChoices(mics)}
                      display={
                        mic === NO_MIC
                          ? 'No sound'
                          : micOff
                            ? 'Microphone off'
                            : mics.find((m) => m.v === mic)?.label ||
                              mics[0]?.label ||
                              'Microphone'
                      }
                      onChange={pickMic}
                      className="ve-rec-sel"
                      dim={busy}
                    />
                    <i
                      ref={meter}
                      className={
                        've-rec-meter' +
                        (mic === NO_MIC ||
                        micOff ||
                        !['ready', 'count', 'rec'].includes(phase)
                          ? ' off'
                          : '')
                      }
                      aria-hidden="true"
                    />
                  </span>
                </div>
                {quick ? (
                  <button
                    type="button"
                    className={'ve-rec-btn' + (phase === 'rec' ? ' on' : '')}
                    aria-label={phase === 'rec' ? 'Stop' : 'Say it'}
                    data-tip={phase === 'rec' ? 'Stop' : 'Say it'}
                    data-key="P"
                    disabled={
                      !(
                        phase === 'ready' ||
                        phase === 'rec' ||
                        phase === 'count'
                      )
                    }
                    onClick={sayOrPause}
                  >
                    <i />
                  </button>
                ) : (
                  <span className="ve-rec-mid">
                    <button
                      type="button"
                      className={
                        've-rec-btn' +
                        (phase === 'rec' || phase === 'paused' ? ' on' : '')
                      }
                      aria-label={
                        phase === 'rec' || phase === 'paused'
                          ? 'Stop recording'
                          : 'Record'
                      }
                      data-tip={
                        phase === 'rec' || phase === 'paused'
                          ? 'Stop'
                          : count
                            ? `Record after ${countFor} s`
                            : 'Record'
                      }
                      data-key="Space"
                      disabled={
                        !(
                          phase === 'ready' ||
                          phase === 'rec' ||
                          phase === 'paused' ||
                          phase === 'count'
                        )
                      }
                      onClick={() =>
                        phase === 'rec' || phase === 'paused'
                          ? stop()
                          : phase === 'count'
                            ? cancelCount()
                            : start()
                      }
                    >
                      <i />
                    </button>
                    {(phase === 'rec' || phase === 'paused') && (
                      <button
                        type="button"
                        className="icon-btn ve-rec-pause"
                        aria-label={phase === 'paused' ? 'Resume' : 'Pause'}
                        data-tip={phase === 'paused' ? 'Resume' : 'Pause'}
                        data-key="P"
                        onClick={sayOrPause}
                      >
                        <Icon name={phase === 'paused' ? 'play' : 'pause'} />
                      </button>
                    )}
                  </span>
                )}
                <div className="ve-rec-opts">
                  {onShape && !into && (
                    <Select
                      col={null}
                      tip="Shape"
                      value={shape}
                      options={CAM_SHAPES.map(([v, label]) => ({ v, label }))}
                      onChange={(v) => v !== shape && onShape(v)}
                      className="ve-rec-sel ve-rec-shape"
                      dim={busy}
                    />
                  )}
                  <RecSetup summary={summary} disabled={busy}>
                    {!into && !redo && (
                      <div
                        className="fz-seg ve-rec-len"
                        role="group"
                        aria-label="How long"
                      >
                        <button
                          type="button"
                          className={!whole ? 'on' : undefined}
                          aria-pressed={!whole}
                          onClick={() => setWhole(false)}
                        >
                          {clock(dur)}
                        </button>
                        <button
                          type="button"
                          className={whole ? 'on' : undefined}
                          aria-pressed={whole}
                          onClick={() => setWhole(true)}
                        >
                          Until I stop
                        </button>
                      </div>
                    )}
                    <Tick
                      on={count}
                      set={setCount}
                      label={
                        learning
                          ? `${countFor} s count-in`
                          : `${COUNT} s countdown`
                      }
                    />
                    {canLead && count && (
                      <Tick
                        on={leadIn}
                        set={setLeadIn}
                        label="Count in with the original"
                      />
                    )}
                    {redo && original && (
                      <Tick
                        on={showOrig}
                        set={setShowOrig}
                        label="Show the original"
                      />
                    )}
                    {redo && (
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
                    {voice && (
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
        {lookGaveUp ? (
          <p className="ve-rec-note" role="status">
            This computer can’t draw your look and record at once, so it’s
            hidden for this take to keep it smooth. It still goes on the clip.
          </p>
        ) : micOff && mic !== NO_MIC && !reviewing ? (
          <p className="ve-rec-note is-warn" role="status">
            {
              'Your browser blocks the microphone here, so takes have no sound: allow it from the icon in the address bar, then try again.'
            }
          </p>
        ) : quick && !reviewing ? (
          <p className="ve-rec-note ve-rec-keys">
            <span>
              <kbd>P</kbd> Say it · stop
            </span>
            <span>
              <kbd>←</kbd>
              <kbd>→</kbd> Parts
            </span>
            <span>
              <kbd>1</kbd>–<kbd>9</kbd> Use a take
            </span>
          </p>
        ) : reviewing && redo ? null : (
          <p className="ve-rec-note">
            {size ? `${size.w} × ${size.h} · ` : ''}
            {max > 0 && phase !== 'review' && phase !== 'saving'
              ? `${takeAbout(takeSecs(takeBits(camBits(size), max, knownSecs(clip)), max))} `
              : ''}
            {into
              ? `Your take goes into the library and becomes this node’s video.${voice?.on ? ` ${CLEAN_SAYS}, about ${money(cleanCredits(60))} a minute.` : ''}`
              : redo
                ? `Read along as the words light up. On review you fit your take to the part, and it goes in just there${saysOwnTake(clip.rr) ? '.' : `, the original’s sound ${keptUnder(clip, mix) ? 'quieter' : 'off'} under it.`}`
                : 'Your take goes into the library and onto the canvas beside this edit, then into the clip.'}
          </p>
        )}
      </div>
      {prompt.on && (
        <Prompter
          phase={phase}
          step={step}
          onEnd={promptEnd}
          mic={
            micOff || mic === NO_MIC
              ? null
              : stream.current?.getAudioTracks()[0] || null
          }
          onClose={promptClose}
        />
      )}
    </div>
  );
}

// The original's picture is put back in step past this much (s), and
// started this much before its first frame's due.
const DRIFT = 0.15,
  START = 0.1;
/** The take said again (`list`, rerecord.js originalPictures: its pieces,
    their files had from `url(asset)`), muted in the view's corner where
    `at()` says (timeline seconds), playing while `going`, put back in step
    when it drifts; one player for the recorder's life, its file changed only
    when a piece of another plays, hidden while `hidden`. */
function Original({ list, url, at, going, hidden }) {
  const v = useRef(null);
  // The file shown: { asset, src }.
  const [shown, setShown] = useState(null);
  const now = useRef(null);
  now.current = { list, url, at, shown };
  const asking = useRef(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const { list: l, url: link, at: where, shown: s } = now.current;
      const t = where();
      const o = pictureAt(l, t);
      if (!o) return;
      // Another file: asked for once, the last kept till it's here.
      if (o.asset !== s?.asset) {
        if (asking.current !== o.asset) {
          asking.current = o.asset;
          link(o.asset).then(
            (src) =>
              asking.current === o.asset && setShown({ asset: o.asset, src }),
            () => {},
          );
        }
        return;
      }
      const el = v.current;
      if (!el || el.readyState < 1) return;
      const sec = originalAt(o, t);
      const rate = speedAt(o, t - o.at);
      if (Math.abs(el.playbackRate - rate) > 1e-3) el.playbackRate = rate;
      // (Started a moment early: a video takes about that to get going.)
      if (going && t >= o.at - START && t < o.at + o.dur) {
        if (Math.abs(el.currentTime - sec) > DRIFT) el.currentTime = sec;
        if (el.paused) el.play().catch(() => {});
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - sec) > 0.04) el.currentTime = sec;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [going]);
  return (
    <span className={'ve-rec-orig' + (hidden || !shown ? ' off' : '')}>
      <video
        ref={v}
        src={shown?.src}
        muted
        playsInline
        preload="auto"
        aria-label="The original"
      />
      <small>Original</small>
    </span>
  );
}

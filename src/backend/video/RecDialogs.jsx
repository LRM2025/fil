import { useEffect, useRef, useState } from 'react';
import * as E from './edit.js';
import { keepHere } from './fileCache.js';
import { MediaStore } from './media.js';
import { pictureOf } from './render.js';
import {
  lookBack,
  lookList,
  lookOfClip,
  lookOn,
  lookRead,
  lookSolid,
} from './camLook.js';
import { lookVideo } from './lookRender.js';
import { keepCursor } from './cursorTrack.js';
import ScreenRecorder from './ScreenRecorder.jsx';
import Recorder from './Recorder.jsx';
import MicRecorder from './MicRecorder.jsx';
import ScreenTake from './ScreenTake.jsx';
import {
  autoOpts,
  camOf,
  cleanCredits,
  freshRec,
  recOf,
  screenOf,
  takeSound,
  withAuto,
  withClean,
  withLooked,
} from './recNode.js';
import { takeEdit } from './recTake.js';
import { takeOf } from './RecNode.jsx';
import { optsOf } from './CleanUp.jsx';

/* A recording node's recorders, over the canvas (WorkspaceCanvas.jsx,
   recNode.js), loaded with the first one opened: `step` 'record' records
   (a voice, a camera, or a screen as the video editor does), 'look' sets a
   screen take's look and makes its video. A take goes into the library as an
   upload does (`upload(file, onProgress)`: its row, or null), kept here so
   nothing's downloaded again, and the node keeps what it's become
   (`save(patch, said)`, resolving once it's saved). `url(id)`: a library
   file's link now, `link(id)` once it's fetched (one the canvas hasn't
   listed); `max`: the largest file kept; `clean`: a recording's clean voice
   (`run(id, opts, most)`, CleanUp.jsx) where it's set up, started once a take's
   in when the node says so (recNode.js autoOpts); `source`: the credits picked,
   for a phone's teleprompter following your voice; `toast`. A camera's look: on
   a screen recording it goes on the camera's clip; on a camera recording, with
   no clip, into a video of the take, made here once the take as shot is safe in
   the library (recNode.js withLooked). `pictures`: what can go behind someone
   cut out ([{ id, name, thumb }]). */
export default function RecDialogs({
  n,
  step,
  onStep,
  onClose,
  upload,
  save,
  url,
  link,
  max,
  clean,
  source,
  toast,
  pictures,
}) {
  const of = recOf(n.c);
  // The node as it is now (a take saved since this opened).
  const now = useRef(n);
  now.current = n;
  const took = useRef(false);
  const [away, setAway] = useState(false);
  const up = async (file, progress, i = 0, count = 1) => {
    const a = await upload(
      file,
      (p) => p.total > 0 && progress?.((i + p.sent / p.total) / count),
    );
    if (!a) throw new Error('It couldn’t be saved. Try again.');
    await keepHere(a.id, file);
    return a;
  };
  const rec = () => now.current.c.rec || { of };
  // Clean voice, as the node has it (every window the same).
  const voice = clean
    ? {
        on: !!autoOpts(n.c),
        opts: optsOf(n.c),
        set: (v) =>
          save({
            rec: withAuto(rec(), typeof v === 'boolean' && v ? undefined : v),
          }),
      }
    : null;
  // A take just in cleaned, for about what the recorder said (`len`).
  const cleanTake = (len, a) => {
    const opts = autoOpts(now.current.c);
    if (!clean || !opts) return;
    clean
      .run(
        n.id,
        opts,
        cleanCredits(len || (a?.duration_ms > 0 ? a.duration_ms / 1000 : 0)) +
          1,
      )
      .then(
        () =>
          toast?.(
            `Your take is in ${now.current.name}. Cleanvoice is cleaning its voice.`,
            { quiet: true },
          ),
        (e) =>
          toast?.(
            `Your take is in ${now.current.name}, but its voice couldn’t be cleaned: ${e?.message || 'try again from the node'}.`,
            { bad: true },
          ),
      );
  };
  // What can go behind someone cut out: the canvas's pictures, and new ones.
  const backStore = useRef(null);
  const backLinks = useRef({});
  useEffect(() => () => backStore.current?.dispose(), []);
  const lookBacks = {
    pictures,
    picture: async (id) => {
      if (!url(id)) backLinks.current[id] = (await link?.(id))?.url || null;
      backStore.current ||= new MediaStore({
        url: (i) => url(i) || backLinks.current[i] || null,
      });
      return pictureOf(backStore.current, id);
    },
    upload: async (file) => {
      const a = await up(file);
      return {
        asset: a.id,
        name: String(file.name || '')
          .replace(/\.[^.]+$/, '')
          .slice(0, 60),
      };
    },
  };
  // A take's look made into its video, the take as shot `shot` in the node
  // already. Left as shot when it's skipped or can't be made. `quiet`: nothing
  // said when it goes well (what's next says it).
  const makeLook = async (
    take,
    shot,
    look,
    { progress, making, skipped, quiet },
  ) => {
    making?.(true);
    try {
      const back = lookBack(look);
      const file = await lookVideo(take.file, {
        fx: lookList(look),
        back,
        picture: back.cutBg?.asset
          ? await lookBacks.picture(back.cutBg.asset).catch(() => null)
          : null,
        name: `${String(take.name || n.name)
          .replace(/[\\/:*?"<>|]+/g, ' ')
          .slice(0, 80)} with look.mp4`,
        most: max || null,
        stopped: () => !!skipped?.(),
        progress: (p) => progress?.(0.2 + p * 0.6),
      });
      if (skipped?.()) throw new Error('Skipped');
      making?.(false);
      const a = await up(file, (p) => progress?.(0.8 + p * 0.2));
      const { assetId, rec: next } = withLooked(
        now.current.c,
        a.id,
        shot,
        look,
      );
      await save(
        { assetId, rec: next },
        quiet ? null : `Your take is in ${now.current.name}, with your look.`,
      );
    } catch (e) {
      if (skipped?.())
        toast?.(`Your take is in ${now.current.name}, as shot.`, {
          quiet: true,
        });
      else
        toast?.(
          `Your take is in ${now.current.name} as shot: its look couldn’t be made. ${e?.message || ''}`.trim(),
          { bad: true },
        );
    } finally {
      making?.(false);
    }
  };
  // A screen take's files' links, before its settings open (a file just
  // recorded is here already).
  const [links, setLinks] = useState(null);
  const edit = of === 'screen' ? takeOf(n.c) : null;
  const files = [
    edit && screenOf(edit)?.asset,
    edit && screenOf(edit)?.clean?.id,
    ...(edit?.clips
      .filter((c) => c.rec === 'cam' && c.asset)
      .flatMap((c) => [c.asset, c.cutBg?.asset]) || []),
  ].filter(Boolean);
  const filesKey = files.join(',');
  useEffect(() => {
    if (step !== 'look' || !files.length) return;
    let off = false;
    Promise.all(
      files.map(async (id) => [
        id,
        url(id) || (await link?.(id).catch(() => null))?.url || null,
      ]),
    ).then((got) => !off && setLinks(Object.fromEntries(got)));
    return () => {
      off = true;
    };
  }, [step, filesKey]);

  if (step === 'record' && of === 'mic')
    return (
      <MicRecorder
        name={n.name}
        max={max}
        canClean={!!clean}
        voice={voice}
        onClose={onClose}
        onTake={async (file, { progress, len, clean: opts }) => {
          const a = await up(file, progress);
          // A new recording: nothing cleaned of it yet (what to clean kept).
          await save(
            { assetId: a.id, rec: withAuto({ of: 'mic' }, rec().auto) },
            opts ? null : `Your voice is in ${now.current.name}.`,
          );
          if (opts) cleanTake(len, a);
        }}
      />
    );
  if (step === 'record' && of === 'camera')
    return (
      <Recorder
        clip={{ id: n.id, rec: 'cam', name: n.name, dur: 10 }}
        into={n.name}
        max={max}
        voice={voice}
        baked
        lookStart={rec().look ? lookRead(rec().look) : null}
        lookBacks={lookBacks}
        onClose={onClose}
        onTake={async (take, { progress, clean: cleans, making, skipped }) => {
          const look = lookOn(take.look) ? lookSolid(take.look) : null;
          const a = await up(
            take.file,
            look ? (p) => progress?.(p * 0.2) : progress,
          );
          // (The next take starts from this one's look, or none.)
          const { look: _was, ...kept } = freshRec(rec());
          await save(
            {
              assetId: a.id,
              rec: { ...kept, of: 'camera', ...(look ? { look } : {}) },
            },
            cleans || look ? null : `Your take is in ${now.current.name}.`,
          );
          if (look)
            await makeLook(take, a.id, look, {
              progress,
              making,
              skipped,
              quiet: !!cleans,
            });
          // Its voice cleaned from the video with the look, so it has both.
          if (cleans) cleanTake(take.len, a);
        }}
      />
    );
  if (step === 'record' && of === 'screen')
    return (
      // This tab recorded: the recorder steps aside (its bar stays).
      <div className="rn-rec-host" hidden={away}>
        <ScreenRecorder
          clip={{ id: n.id, rec: 'screen', name: n.name, dur: 10 }}
          into={n.name}
          max={max}
          voice={voice}
          lookBacks={lookBacks}
          lookStart={camOf(edit) ? lookOfClip(camOf(edit)) : null}
          onAway={setAway}
          onClose={() => {
            setAway(false);
            if (took.current) onStep('look');
            else onClose();
          }}
          onTake={async (take, { progress, cam, clean: cleans }) => {
            const list = [take, ...(cam?.take ? [cam.take] : [])];
            const got = [];
            for (const [i, t] of list.entries()) {
              const a = await up(t.file, progress, i, list.length);
              // Its cursor known, so it's followed and drawn at once.
              if (t.cursor) keepCursor(a.id, t.cursor);
              got.push({
                asset: a.id,
                name: t.name,
                len:
                  t.len ||
                  (a.duration_ms > 0 ? a.duration_ms / 1000 : undefined),
                w: t.w,
                h: t.h,
                fx: t.fx,
                look: t.look,
              });
            }
            progress?.(1);
            const edit = takeEdit(got[0], {
              cam: got[1],
              was: takeOf(now.current.c),
            });
            const saved = save({
              rec: { ...freshRec(rec()), of: 'screen', edit: E.packEdit(edit) },
            });
            took.current = true;
            // Its voice cleaned meanwhile, once the node has the take.
            if (cleans)
              Promise.resolve(saved).then(
                () => cleanTake(got[0].len),
                () => {},
              );
          }}
        />
      </div>
    );
  if (step === 'look' && of === 'screen') {
    if (!screenOf(edit)?.asset || !links) return null;
    // The node's clean voice kept, landed since this opened.
    const keepClean = (e) =>
      withClean(e, screenOf(takeOf(now.current.c))?.clean);
    return (
      <ScreenTake
        key={screenOf(edit).asset}
        name={n.name}
        edit={edit}
        url={(id) => url(id) || links[id] || null}
        res={rec().res || 1080}
        made={!!n.c.assetId && rec().made === screenOf(edit).asset}
        max={max}
        lookBacks={lookBacks}
        clean={screenOf(edit)?.clean || null}
        cleaning={!!n.c.rec?.job}
        onChange={(e) =>
          save({ rec: { ...rec(), edit: E.packEdit(keepClean(e)) } })
        }
        onMake={async (file, e, res, progress) => {
          const a = await up(file, progress);
          save(
            {
              assetId: a.id,
              rec: {
                ...rec(),
                edit: E.packEdit(e),
                res,
                made: screenOf(e).asset,
                heard: takeSound(screenOf(e)),
              },
            },
            `${now.current.name} is a video now.`,
          );
        }}
        onRetake={() => {
          took.current = false;
          onStep('record');
        }}
        onClose={onClose}
      />
    );
  }
  return null;
}

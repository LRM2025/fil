import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Section, Seg, Slide, Toggle } from './controls.jsx';
import { coverOf, displayName } from './scene.js';
import {
  VIDEO_FITS,
  VIDEO_PLAYS,
  VIDEO_WRAPS,
  videosOf,
} from './videoKinds.js';

/* Part › Video (videoKinds.js): a video shown over the part's own
   material, as Spline's Video layer does: picked from the library or this
   computer (`choose`, the editor's: a menu, then the video as it's kept),
   filling the part's face, fitting in it or stretched, flat (seen from
   its front, for a screen) or along its surface, turned and mirrored;
   shining like a screen or lit like a print; playing as the scene opens
   (after a delay) or waiting for an interaction's Play a video or a key
   on the timeline; looping, with its sound or muted. Play shows it here
   (muted: Preview plays its sound). */

const TURNS = { 0: '0°', 90: '90°', 180: '180°', 270: '270°' };

const secs = (s) =>
  s >= 60
    ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
    : `${Math.round(s * 10) / 10} s`;

export function VideoSection({
  id,
  root,
  locked,
  run,
  preview,
  settle,
  videos,
  choose,
  eye,
  select,
}) {
  const v = videosOf(root)[id] || null;
  // A part in front of it, hiding its video (seen from the view as it is).
  const cover = useMemo(
    () => (v && v.wrap !== 'surface' ? coverOf(root, id, eye?.()) : null),
    [root, id, v?.src, v?.wrap],
  );
  // (A part with a name that says nothing is named for what it now is.)
  const named =
    cover && displayName(cover) !== 'Part' ? displayName(cover) : null;
  const moveTo = () => {
    const to = cover.userData.fid;
    const step = run(
      [
        { t: 'video', id: to, video: v },
        { t: 'video', id, video: null },
        ...(named ? [] : [{ t: 'name', id: to, name: 'Screen' }]),
      ],
      `Video on ${named || 'the screen'}`,
    );
    if (step?.count) select?.(to);
  };
  const [playing, setPlaying] = useState(false);
  const watch = useRef(0);
  useEffect(() => {
    // Whether it's playing here, as it changes (it may end, or a timeline may take it).
    clearInterval(watch.current);
    if (!v) return setPlaying(false);
    watch.current = setInterval(() => setPlaying(!!videos()?.playing(id)), 250);
    return () => clearInterval(watch.current);
  }, [id, !!v, videos]);
  const set = (patch, label) => run([{ t: 'video', id, video: patch }], label);
  const live = (patch, label) =>
    preview({ t: 'video', id, video: patch }, label);
  const pickNew = (e) =>
    choose(e.currentTarget, (spec) => {
      const step = run(
        [{ t: 'video', id, video: spec }],
        v ? 'Replace video' : 'Add video',
      );
      // Shown playing as it's picked.
      if (step?.count) setTimeout(() => videos()?.play(id, 'play'), 0);
    });
  const toggle = () => {
    const vs = videos();
    if (!vs) return;
    vs.play(id, playing ? 'pause' : 'play');
    setPlaying(!playing);
  };
  return (
    <Section
      id="part-video"
      className="m3-video"
      title="Video"
      summary={v ? v.name : 'None'}
      open={!!v}
      actions={
        v && (
          <button
            type="button"
            className="fz-ib"
            aria-label={playing ? 'Pause its video' : 'Play its video'}
            data-tip={playing ? 'Pause' : 'Play'}
            disabled={locked}
            onClick={toggle}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
        )
      }
    >
      {v ? (
        <div className="m3-video-file">
          <Icon name="video" />
          <span className="lv-ellipsis" data-tip={v.name}>
            {v.name}
          </span>
          <small>
            {v.w} × {v.h}
            {v.duration ? ` · ${secs(v.duration)}` : ''}
          </small>
          <button
            type="button"
            className="fz-ib"
            aria-label="Replace video"
            data-tip="Replace"
            disabled={locked}
            onClick={pickNew}
          >
            <Icon name="rotate-cw" />
          </button>
          <button
            type="button"
            className="fz-ib"
            aria-label="Take off video"
            data-tip="Remove"
            disabled={locked}
            onClick={() =>
              run([{ t: 'video', id, video: null }], 'Take off video')
            }
          >
            <Icon name="trash" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-sm m3-video-add"
          disabled={locked}
          onClick={pickNew}
        >
          <Icon name="video" />
          Choose a video…
        </button>
      )}
      {cover && (
        <p className="m3-note">
          {named
            ? `${named} is in front of it, hiding`
            : 'A part in front of it hides'}{' '}
          its video.{' '}
          <button
            type="button"
            className="m3-link"
            disabled={locked}
            onClick={moveTo}
          >
            Show it on {named || 'that part'}
          </button>
        </p>
      )}
      {v && (
        <>
          <Seg
            label="Fit"
            value={v.fit}
            options={VIDEO_FITS}
            disabled={locked}
            onPick={(x) =>
              set({ fit: x }, `Video: ${VIDEO_FITS[x].toLowerCase()}`)
            }
          />
          <Seg
            label="Map"
            value={v.wrap}
            options={VIDEO_WRAPS}
            disabled={locked}
            onPick={(x) =>
              set(
                { wrap: x },
                x === 'flat' ? 'Video: flat' : 'Video: along its surface',
              )
            }
          />
          <Seg
            label="Turn"
            value={String(v.turn)}
            options={TURNS}
            disabled={locked}
            onPick={(x) => set({ turn: Number(x) }, 'Turn video')}
          />
          <Toggle
            label="Mirror"
            on={v.flip}
            disabled={locked}
            onFlip={(x) =>
              set({ flip: x }, x ? 'Mirror video' : 'Unmirror video')
            }
          />
          <Slide
            label="Shine"
            value={v.glow}
            min={0}
            max={1}
            step={0.01}
            disabled={locked}
            onPreview={(x) => live({ glow: x }, 'Video shine')}
            onCommit={settle}
          />
          <Seg
            label="Plays"
            value={v.play}
            options={VIDEO_PLAYS}
            disabled={locked}
            onPick={(x) =>
              set(
                { play: x },
                x === 'start' ? 'Video plays as it opens' : 'Video waits',
              )
            }
          />
          {v.play === 'start' && (
            <Slide
              label="Delay"
              value={v.delay}
              min={0}
              max={10}
              step={0.1}
              unit=" s"
              disabled={locked}
              onPreview={(x) => live({ delay: x }, 'Video delay')}
              onCommit={settle}
            />
          )}
          <Toggle
            label="Loops"
            on={v.loop}
            disabled={locked}
            onFlip={(x) =>
              set({ loop: x }, x ? 'Video loops' : 'Video plays once')
            }
          />
          <Toggle
            label="Sound"
            on={v.sound}
            disabled={locked}
            onFlip={(x) =>
              set({ sound: x }, x ? 'Video sound on' : 'Video muted')
            }
          />
          {v.sound && (
            <Slide
              label="Volume"
              value={v.volume}
              min={0}
              max={1}
              step={0.01}
              disabled={locked}
              onPreview={(x) => live({ volume: x }, 'Video volume')}
              onCommit={settle}
            />
          )}
          <p className="m3-note">
            {v.play === 'start'
              ? 'It plays as the scene opens: in Preview, renders, its page and its code.'
              : 'On its first frame until an interaction’s Play a video plays it, or a key on the timeline (Key › Video).'}
            {v.sound
              ? ' Its sound plays in Preview and on its page (after a first click where a browser asks for one); the editor and renders stay silent.'
              : ''}
          </p>
        </>
      )}
    </Section>
  );
}

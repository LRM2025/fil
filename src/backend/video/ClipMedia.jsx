import { money } from '../../data/money.js';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import {
  Section,
  Select,
  Seg,
  Check,
  Label,
  Popover,
} from '../design/designFields.jsx';
import { MakerMark, modelItems } from '../media.jsx';
import { useLastModels, saveLastModels } from '../lastModels.js';
import { modelLabel } from '../../../server/models.js';
import { takesPicture } from '../design/regen.js';
import * as E from './edit.js';
import {
  KIND_WORD,
  mediumOf,
  usualModel,
  lengthsOf,
  playsFor,
  runFor,
} from './makeRun.js';
import { bytes } from '../../data/fileSizes.js';

/* A scene's file in the video editor's inspector (VideoInspector.jsx): what
   it shows, another from the library in its place (the canvas's
   LibraryPicker), or a new picture or video made for it, or a picture
   turned into motion design (motionAsk.js: an HTML scene as long as the
   clip, made by a Code node). A new one runs on the canvas as a node of
   its own wired into the edit, and goes in the clip's place once it's
   made (VideoEditor.jsx follows it), the clip keeping its place, length,
   layout, animations and transition (edit.js replaceMedia). */

// What's being made, as its run says it.
const makingWord = (k) =>
  k === 'motion' || k === 'code'
    ? 'Making motion design'
    : `Making a ${KIND_WORD[k]}`;
const EFFORT_LABEL = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
};

/** `media` (VideoEditor.jsx): `file(c)` (its asset, thumbnail, size),
    `pick(c, el)`, `make` (the canvas's runs: models, why not, run),
    `making(c)` (its run, while it's made), `reveal(node)` (its run's
    node on the canvas) and `ask` (Generate asked for from the clip's
    menu, on what it opens on; `asked()` once it's open). */
export default function ClipMedia({ c, media, name }) {
  // Generate's popover: where it's anchored, and what it opens on.
  const [gen, setGen] = useState(null);
  const genBtn = useRef(null);
  const ask = media.ask?.id === c.id ? media.ask : null;
  useEffect(() => {
    if (!ask) return;
    const el = genBtn.current;
    if (el && media.make) {
      el.scrollIntoView?.({ block: 'nearest' });
      setGen({ rect: el.getBoundingClientRect(), kind: ask.kind });
    }
    media.asked?.();
  }, [ask]);
  const f = media.file(c);
  const run = media.making(c);
  // Replace in every clip showing its file (one recording cut into many).
  const many = media.showing?.(c) || 0;
  const [all, setAll] = useState(false);
  const facts = [
    f.w > 0 && f.h > 0 ? `${f.w} × ${f.h}` : null,
    c.kind === 'video' && f.len > 0 ? E.lengthLabel(f.len) : null,
    // How big its file is.
    f.asset?.size_bytes > 0 ? bytes(f.asset.size_bytes) : null,
  ].filter(Boolean);
  return (
    <Section title="Media">
      <div
        className="ve-media"
        style={{ gridColumn: '1 / -1' }}
        data-tip={f.asset?.prompt ? f.asset.prompt.slice(0, 200) : undefined}
      >
        <span
          className="fz-thumb ve-media-pic"
          style={{
            '--p': f.thumb
              ? `center / cover no-repeat url("${f.thumb}")`
              : 'var(--surface-3)',
          }}
        >
          {!f.thumb && <Icon name={c.kind === 'video' ? 'film' : 'image'} />}
          {c.kind === 'video' && f.thumb && (
            <Icon name="play" className="i ve-media-play" />
          )}
        </span>
        <span className="ve-media-who">
          <b className="lv-ellipsis">{f.asset?.name || name}</b>
          <small
            className="lv-ellipsis"
            data-tip={[
              ...facts,
              f.asset?.model ? modelLabel(f.asset.model) : 'Uploaded',
            ].join(' · ')}
          >
            {[
              ...facts,
              f.asset?.model ? modelLabel(f.asset.model) : 'Uploaded',
            ].join(' · ')}
          </small>
        </span>
      </div>
      {run && (
        <div
          className="ve-media-run"
          role="status"
          style={{ gridColumn: '1 / -1' }}
        >
          <span className="spin" />
          <span
            className="lv-ellipsis"
            data-tip={`${run.model} is ${makingWord(run.kind).toLowerCase()}`}
          >
            {makingWord(run.kind)}
            <small> · {run.model}</small>
          </span>
          {run.node && (
            <button
              type="button"
              className="ve-media-show"
              onClick={() => media.reveal(run.node)}
            >
              Show
            </button>
          )}
        </div>
      )}
      <div className="ve-media-acts" style={{ gridColumn: '1 / -1' }}>
        <button
          type="button"
          disabled={!media.pick}
          data-tip="Another picture or video from your library, in its place"
          onClick={(e) =>
            media.pick(c, e.currentTarget, { all: all && many > 1 })
          }
        >
          <Icon name="grid" />
          Replace…
        </button>
        <button
          type="button"
          ref={genBtn}
          className={gen ? 'on' : undefined}
          disabled={!media.make}
          data-tip={
            media.make
              ? c.kind === 'image' && media.make.motion
                ? 'Make a new picture or video for it, or turn it into motion design'
                : 'Make a new picture or video for it'
              : 'Generating is off here'
          }
          onClick={(e) =>
            setGen(
              gen ? null : { rect: e.currentTarget.getBoundingClientRect() },
            )
          }
        >
          <Icon name="wand" />
          Generate…
        </button>
      </div>
      {many > 1 && media.pick && (
        <Check
          col="all"
          on={all}
          onChange={setAll}
          label={`Replace in all ${many} clips that show it`}
        />
      )}
      {gen && media.make && (
        <MakePopover
          anchor={gen.rect}
          start={gen.kind}
          c={c}
          file={f}
          name={name}
          make={media.make}
          onClose={() => setGen(null)}
        />
      )}
    </Section>
  );
}

/** What to make for clip `c`, priced: a picture or a video, what it shows
    (a picture's own prompt to start), which model (the one last used for
    that medium, else its default), its shape (the video's) and a video's
    length (enough for the clip), and whether it starts from the picture
    there now; or, for a picture, motion design (`start` 'motion' opens
    on it): what happens (or the model's choice), the code model and how
    hard it works, and whether the picture's own parts show in it, as long
    as the clip. Its button, price and all, is the confirmation. */
function MakePopover({ anchor, start, c, file, name, make, onClose }) {
  const last = useLastModels();
  // Opened, typing goes on from the prompt there, not before it.
  const area = useRef(null);
  useEffect(() => {
    const el = area.current;
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // Motion design is made from a picture.
  const motionOk = !!make.motion && c.kind === 'image';
  const [kind, setKind] = useState(
    start === 'motion' && motionOk
      ? 'motion'
      : c.kind === 'video' || !make.image
        ? 'video'
        : 'image',
  );
  const motion = kind === 'motion';
  const [prompts, setPrompts] = useState(() => ({
    image: (c.kind === 'image' && file.asset?.prompt) || '',
    video: '',
    motion: '',
  }));
  const prompt = prompts[kind];
  const models = make[kind]?.models || [];
  const [picked, setPicked] = useState({});
  const model =
    models.find((m) => m.id === picked[kind]) || usualModel(kind, models, last);
  // Motion design: how hard its model works, and whether the picture's
  // own parts show in it.
  const [effort, setEffort] = useState(null);
  const efforts = motion ? model?.effort || [] : [];
  const [keep, setKeep] = useState(true);
  // Its shape (the nearest to the video's the model makes), a video's
  // length (enough for the clip), and whether it starts from the picture
  // there now, priced as the server quotes it (makeRun.js).
  const shapes = model?.ar || [];
  const [shape, setShape] = useState(null);
  const [lens, setLens] = useState({});
  const ref = c.kind === 'image' ? c.asset : null;
  const [starts, setStarts] = useState({ image: false, video: true });
  const text = prompt.trim();
  const run = runFor({
    c,
    kind,
    model,
    text,
    frame: make.frame,
    shape: make.shape,
    ar: shape,
    dur: model ? lens[model.id] : null,
    from: starts[kind],
    keep,
    effort,
  });
  const {
    settings,
    references: refs,
    prompt: asked,
    cost,
    from,
    ar,
    dur,
    effort: how,
  } = run;
  const why = model
    ? make.whyNot(model, cost)
    : `No ${KIND_WORD[kind]} model is set up here yet.`;
  const pick = (m) => {
    setPicked((p) => ({ ...p, [kind]: m.id }));
    // The model used last for this medium, everywhere (lastModels.js).
    saveLastModels({ [mediumOf(kind)]: m.id });
  };
  const go = () => {
    make.run({
      clip: c,
      kind,
      model,
      settings,
      references: refs,
      prompt: asked,
      words: run.words,
      cost,
      from: refs.length ? c.node : null,
      name: `${name} · ${motion ? 'motion' : KIND_WORD[kind]}`,
    });
    onClose();
  };
  // A video's made as long as the clip plays (its length at its speed),
  // and plays at that speed.
  const sp = c.kind === 'video' ? c.speed || 1 : 1;
  const longer = kind === 'video' && dur && dur > playsFor(c) + 0.05;
  return (
    <Popover
      anchor={anchor}
      title={motion ? 'Turn into motion design' : 'Generate'}
      onClose={onClose}
      width={300}
    >
      <div className="fz-popgrid">
        <Seg
          col="all"
          label="Make a"
          value={kind}
          options={[
            {
              v: 'image',
              label: 'Picture',
              tip: 'A new picture for this scene',
            },
            { v: 'video', label: 'Video', tip: 'A video for this scene' },
            {
              v: 'motion',
              label: 'Motion',
              tip: 'This picture as motion design in code, as long as the clip',
            },
          ].filter((o) => make[o.v] && (o.v !== 'motion' || motionOk))}
          onChange={setKind}
        />
        <Label>{kind === 'image' ? 'What it shows' : 'What happens'}</Label>
        <textarea
          className="fz-area ve-media-prompt"
          rows={4}
          style={{ gridColumn: '1 / -1' }}
          aria-label={
            motion
              ? 'What happens in the motion design'
              : kind === 'video'
                ? 'What happens in the video'
                : 'What the new picture shows'
          }
          placeholder={
            motion
              ? 'Optional: the headline rises in word by word as the light warms…'
              : kind === 'video'
                ? ref
                  ? 'The camera slowly pushes in as the light shifts…'
                  : 'A slow aerial over misty hills at dawn…'
                : 'A clean product shot on a soft grey background…'
          }
          spellCheck={false}
          autoFocus
          ref={area}
          value={prompt}
          onChange={(e) =>
            setPrompts((p) => ({ ...p, [kind]: e.target.value }))
          }
          onKeyDown={(e) => {
            e.stopPropagation();
            if (
              e.key === 'Enter' &&
              (e.metaKey || e.ctrlKey) &&
              (text || motion) &&
              model &&
              !why
            )
              go();
          }}
        />
        <Label>Model</Label>
        <Select
          col="all"
          tip="Model"
          icon={model && <MakerMark endpoint={model.endpoint} />}
          options={modelItems(models, model?.id)}
          value={model?.id}
          onChange={(v) => pick(models.find((m) => m.id === v))}
        />
        {efforts.length > 0 && (
          <Select
            col="all"
            tip="How hard it works: more thinks longer and costs more"
            icon="bulb"
            value={how}
            options={efforts.map((v) => ({
              v,
              label: `${EFFORT_LABEL[v] || v} effort`,
            }))}
            onChange={setEffort}
          />
        )}
        {motion && (
          <Check
            label="Show the picture in it"
            tip="Parts code can’t draw well (a photo, a product, a person) show from the picture itself; its words are set as live type"
            on={keep}
            onChange={setKeep}
          />
        )}
        {(shapes.length > 0 || dur != null) && (
          <div className="ve-media-pair" style={{ gridColumn: '1 / -1' }}>
            {shapes.length > 0 && (
              <Select
                col={null}
                tip="Shape"
                icon="frame"
                value={ar}
                options={shapes.map((s) => ({ v: s, label: s }))}
                onChange={setShape}
              />
            )}
            {dur != null && (
              <Select
                col={null}
                tip="Length"
                icon="clock"
                value={dur}
                options={lengthsOf(model).map((d) => ({
                  v: d,
                  label: `${d} s`,
                }))}
                onChange={(v) => setLens((l) => ({ ...l, [model.id]: v }))}
              />
            )}
          </div>
        )}
        {ref && !motion && (
          <Check
            label={
              kind === 'video'
                ? 'Start from this picture'
                : 'Start from the picture there now'
            }
            tip={
              takesPicture(model)
                ? kind === 'video'
                  ? 'The video opens on this picture and moves from there'
                  : 'It redraws this picture as described'
                : `${model?.name} can’t start from a picture`
            }
            on={from}
            onChange={(on) =>
              takesPicture(model) && setStarts((s) => ({ ...s, [kind]: on }))
            }
          />
        )}
      </div>
      {motion ? (
        <p className="fz-varnote">
          {model
            ? `${model.name} builds this picture in HTML, ${E.lengthLabel(c.dur)} long like the clip, its words, colours and fonts yours to change in the inspector. `
            : ''}
          It shows on the canvas as a Code node wired into this edit and goes in
          this clip’s place when it’s done, for up to {money(cost)}.
        </p>
      ) : (
        <p className="fz-varnote">
          {model
            ? `${model.name} makes ${from ? (kind === 'video' ? 'a video from this picture' : 'this picture again as described') : `a ${KIND_WORD[kind]} from what you write`}${ar ? `, ${ar}` : ''}${dur ? `, ${dur} s${sp !== 1 ? `, played at ${sp}× like the clip` : ''}` : ''}. `
            : ''}
          It shows on the canvas wired into this edit and goes in this clip’s
          place when it’s done
          {longer ? `, which keeps its ${E.lengthLabel(c.dur)}` : ''}, for up to{' '}
          {money(cost)}.
        </p>
      )}
      <button
        type="button"
        className="btn btn-sm btn-primary fz-comp-wide ve-media-go"
        disabled={(!text && !motion) || !model || !!why}
        data-tip={
          why ||
          (!text && !motion
            ? `Say what ${kind === 'video' ? 'happens' : 'it shows'} first`
            : undefined)
        }
        onClick={go}
      >
        <Icon name="wand" />
        {motion ? 'Make motion design' : `Generate ${KIND_WORD[kind]}`} ·{' '}
        {money(cost)}
      </button>
    </Popover>
  );
}

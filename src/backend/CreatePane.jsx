import { isUpscale } from './imageTools.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALPHA_FORMATS,
  RETIRED_FORMATS,
  canUpscale,
  defaultModel,
  FORMAT_LABEL,
  nearestRatio,
  referencePrompt,
  DRAFT_RES,
  FINAL_RES,
  finalCredits,
  finalReady,
  finalSettings,
} from '../../server/models.js';
import { supabase as db } from './supabase.js';
import {
  FileRows,
  QUALITY_HINT,
  effortHint,
  FORMAT_HINT,
  FORMAT_ICON,
  chipIcon,
  SOUND_LABEL,
  SOUND_OPTION,
  SOUND_HINT,
  DRAFT_LABEL,
  DRAFT_OPTION,
  DRAFT_HINT,
  TEXTURE_HINT,
  textureChip,
} from './canvasNodes.jsx';
import { SuggestionCards } from './PromptStarters.jsx';
import { SUGGESTIONS } from './suggestions.js';
import { FullView } from './ImageEditor.jsx';
import { followed } from './ImageTools.jsx';
import { Hairline } from './Hairline.jsx';
import darkroom from './figures/darkroom.js?raw';
import dolly from './figures/dolly.js?raw';
import turntable from './figures/turntable.js?raw';
import sections from './figures/sections.js?raw';
import { Icon, KCOL, KICON, KLABEL, ago, useUI } from './ui.jsx';
import { DesignExit, useExit } from './design/FilMenu.jsx';
import { CopyPrompt } from './PromptText.jsx';
import {
  MAKE_MEDIA,
  composerModels,
  feedHint,
  feedOf,
  showing,
  takesOf,
} from './makeFrom.js';
import {
  KN,
  arCss,
  PLACEHOLDER,
  modelsFor,
  modelLabel,
  useGenSettings,
  fmtRes,
  FullButton,
  Media,
  Tile,
  JobTile,
  buildBatches,
  modelName,
  mb,
  unavailable,
  makersFor,
  useImageSize,
  canCutout,
  downloadHref,
  downloadClick,
  jobOf,
  took,
  clock,
  spentOf,
  creditRange,
  MakerMark,
  modelItems,
  markRecommended,
  useImageTools,
  TileTools,
  measureSize,
  makeItems,
  fmtCost,
  fmtRange,
} from './media.jsx';

const MEDIA = ['image', 'video', '3d', 'code'];
const EFFORT_LABEL = { xhigh: 'Extra high' };
// The settings a model can have, in the composer's order.
const OPTS = [
  'format',
  'ar',
  'res',
  'n',
  'quality',
  'dur',
  'effort',
  'sound',
  'draft',
];
// Models whose clips always have sound (one that can leave it out has a
// sound setting instead).
const AUDIO_MODELS = [
  'seedance-2',
  'seedance-2.5',
  'kling-3-pro',
  'kling-4.0',
  'seedance-2-mini',
  'seedance-2-fast',
  'wan-3.0',
  'wan-3.0-prime',
  'flux-3-video',
  'muse-video-2.0',
];
// How long an empty composer waits before showing suggestion cards.
const SUGGEST_AFTER = 4000;
// The feed draws this many runs to start, and as many more each time it's
// scrolled near its end: a workspace's every image at once is a hundred
// thousand elements, seconds before anything shows.
const FEED_PAGE = 30;
// Each kind of attached file, as a model's limit names it.
const REF_NOUN = {
  image: ['reference image', 'reference images'],
  video: ['reference video', 'reference videos'],
  '3d': ['3D model', '3D models'],
  code: ['page to revise', 'pages to revise'],
};
/** Why `model` can't run with `n` attached files of each kind, or ''. */
function refIssue(model, n) {
  for (const k of MAKE_MEDIA) {
    const most = takesOf(model, k);
    if (n[k] <= most) continue;
    const [one, many] = REF_NOUN[k];
    return most === 0
      ? `${model.name} can’t use ${many}. Pick another model.`
      : most === 1
        ? `${model.name} takes one ${one}. Remove one.`
        : `${model.name} takes up to ${most} ${many}.`;
  }
  return '';
}
/** What the attached files are to a run, as the canvas labels a node's. */
function refLabel(medium, model, n, files) {
  if (model?.post)
    return `${model.post === 'rig' ? 'Rigging' : 'Animating'} ${
      files.find((r) => (r.asset?.kind || r.kind) === '3d')?.asset?.name ||
      'the model'
    }`;
  if (medium === '3d' && n.image) return 'Source image';
  if (medium === 'video' && n.image === 1 && !n.video)
    return model?.avatar
      ? 'Who speaks'
      : model?.id === 'muse-video-2.0'
        ? 'Reference image'
        : 'Start frame';
  const pics = n.image + n.video;
  return [
    pics && `${pics} reference${pics > 1 ? 's' : ''}`,
    n.code && `revising ${n.code} page${n.code > 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join(' · ')
    .replace(/^r/, 'R');
}
/** The prompt's placeholder with files attached. */
function refPlaceholder(medium, model, n) {
  if (model?.id === 'muse-video-2.0')
    return n.video
      ? 'Describe how to edit @Video1 or continue from @PreviousVideo'
      : 'Describe how to use @Image1 in the shot';
  if (model?.post)
    return model.post === 'rig'
      ? 'No prompt needed. Rig adds a skeleton to the model.'
      : 'No prompt needed. Animate adds idle, walk, sit and run.';
  if (n.image)
    return {
      image: 'Describe what to change, or press Enter for a new version',
      video: 'Describe what moves, or press Enter to bring it to life',
      '3d': 'Press Enter to make a 3D model of the image',
      code: 'Describe the page, or press Enter to build it from the image',
    }[medium];
  if (n.code) return 'Describe what to change in the page';
  return 'Describe how to change the video';
}

/** An attached file's thumbnail in the prompt. */
function RefThumb({ r }) {
  const a = r.asset;
  if (r.file || a?.kind === 'image')
    return <img src={r.url || a.thumb || a.url} alt="" draggable="false" />;
  if (a.kind === 'video')
    return <video src={a.url} muted playsInline preload="metadata" />;
  if (a.kind === '3d' && a.thumb)
    return <img src={a.thumb} alt="" draggable="false" />;
  return <Icon name={a.kind === '3d' ? 'cube' : 'terminal'} />;
}
const optTitle = (k, medium) =>
  ({
    ar: 'Aspect ratio',
    res: medium === '3d' ? 'Texture' : 'Resolution',
    n: 'Images per run',
    quality: 'Quality',
    dur: 'Duration',
    effort: 'Effort',
    format: 'What it makes',
    sound: 'Audio',
    draft: 'Draft mode',
  })[k];
/** A setting's value in a menu. */
const optLabel = (k, v) =>
  k === 'format'
    ? FORMAT_LABEL[v]
    : k === 'sound'
      ? SOUND_OPTION[v]
      : k === 'draft'
        ? DRAFT_OPTION[v]
        : k === 'dur'
          ? `${v} seconds`
          : k === 'n'
            ? `${v} ${v === 1 ? 'image' : 'variants'}`
            : k === 'effort'
              ? EFFORT_LABEL[v] || fmtRes(v)
              : k === 'ar'
                ? v
                : fmtRes(v);
/** A setting's value on its chip. */
const chipLabel = (k, v, medium) =>
  k === 'format'
    ? FORMAT_LABEL[v]
    : k === 'sound'
      ? SOUND_LABEL[v]
      : k === 'draft'
        ? DRAFT_LABEL[v]
        : k === 'dur'
          ? `${v} s`
          : k === 'n'
            ? `×${v}`
            : k === 'effort'
              ? `${EFFORT_LABEL[v] || fmtRes(v)} effort`
              : k === 'quality'
                ? `${fmtRes(v)} quality`
                : k === 'res' && medium === '3d'
                  ? textureChip(v)
                  : k === 'ar'
                    ? v
                    : fmtRes(v);

/* The feed's empty state: a Hairline figure for each medium, an
   illustration rather than a copy of the controls, cropped to its drawing
   ([top, height] of the 400 × 320 frame), then the three steps. */
const FIGURES = {
  // Four developing trays; the one under the pointer lifts its print.
  image: [darkroom, [58, 213]],
  // A camera on a curved dolly track, following the pointer.
  video: [dolly, [84, 168]],
  // A vase on a turntable you push round.
  '3d': [turntable, [65, 197]],
  // A page as a stack of its sections, spread and picked by the pointer.
  code: [sections, [44, 244]],
};
function CreateEmptyArt({ medium }) {
  const figure = FIGURES[medium];
  if (!figure) return null;
  return (
    <div className="lv-teach">
      <Hairline src={figure[0]} crop={figure[1]} className="lv-hl-create" />
      <ol className="lv-teach-steps" aria-label="How to generate">
        {['Describe it', 'Pick a model', 'Generate'].map((step, i) => (
          <li key={step}>
            <b>{i + 1}</b>
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A batch standing in for the feed's own while the workspace loads. */
function WaitBatch({ i, grid, ratio }) {
  return (
    <article className="batch lv-batch-wait" aria-hidden="true">
      <div className="batch-h">
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="p">
            <i className="lv-sk" style={{ width: i ? '46%' : '64%' }} />
          </p>
          <div className="batch-meta">
            <i className="lv-sk" style={{ width: 120 }} />
          </div>
        </div>
      </div>
      <div className={'bgrid ' + grid}>
        {[0, 1].map((k) => (
          <div
            key={k}
            className="tile lv-thumb-wait"
            style={{ aspectRatio: ratio }}
          />
        ))}
      </div>
    </article>
  );
}

export default function CreatePane({
  medium,
  assets,
  // Files a newer version has taken the place of (olderVersions).
  older,
  jobs,
  projects,
  stars,
  editable,
  capabilities,
  nameOf,
  pickFiles,
  dropFiles,
  task,
  toast,
  selected,
  setSelected,
  project,
  generate,
  favorite,
  archive,
  edit,
  cancel,
  retry,
  imageEdit,
  design,
  inCanvas,
  refs = [],
  setRefs,
  makeFrom,
  upload,
  openOnCanvas,
  // A prompt handed over (Reuse prompt), taken once.
  seed,
  takeSeed,
  switchFileVis,
  editOn,
  // The workspace still loading: its files and runs.
  loading,
}) {
  const { openMenu } = useUI();
  const [gs, setGs, maker] = useGenSettings(medium);
  // The files attached to the prompt (Workspace's `attached`), each with
  // its library row, or a still added to the library when the run starts.
  // One moved to the trash meanwhile drops out.
  const attached = refs
    .map((r) =>
      r.id
        ? { ...r, asset: assets.find((a) => a.id === r.id && !a.archived) }
        : r,
    )
    .filter((r) => r.asset || r.file);
  const n = Object.fromEntries(
    MAKE_MEDIA.map((k) => [
      k,
      attached.filter((r) => (r.asset?.kind || r.kind) === k).length,
    ]),
  );
  // A 3D model attached in 3D is rigged or animated, by a rigger picked
  // here (Tripo Animate unless one is picked), which takes no prompt.
  const rigging = medium === '3d' && n['3d'] > 0;
  const riggers = composerModels('3d', true);
  const [rigId, setRigId] = useState(null);
  const model = rigging
    ? riggers.find((m) => m.id === rigId) ||
      riggers.find(
        (m) => m.post === 'animate' && !unavailable(m, capabilities),
      ) ||
      riggers[0]
    : maker;
  const ratio =
    medium === '3d' ? '1 / 1' : medium === 'code' ? '16 / 10' : arCss(gs.ar);
  const grid =
    medium === 'image'
      ? 'n2'
      : medium === 'video' || medium === 'code'
        ? 'vid'
        : 'obj';
  const batches = useMemo(
    () => buildBatches({ jobs, assets, medium, older }),
    [jobs, assets, medium, older],
  );
  const outputs = batches.flatMap((b) => b.items);
  // A file a version just took the place of gives way to the newest.
  const sel =
    assets.find(
      (a) =>
        a.id === selected &&
        a.kind === medium &&
        !a.archived &&
        !older?.has(a.id),
    ) ||
    outputs[0] ||
    null;
  const [prompt, setPrompt] = useState('');
  const [drawer, setDrawer] = useState(null);
  const [target, setTarget] = useState(project || '');
  const [dropping, setDropping] = useState(false);
  const [full, setFull] = useState(null);
  // The full view's Fil menu goes back to this view (FilMenu.jsx).
  const [exit, exited] = useExit(
    useMemo(
      () => ({ key: 'view', label: KLABEL[medium], icon: KICON[medium] }),
      [medium],
    ),
  );
  const generationId = useRef(null);
  const input = useRef(null);
  useEffect(() => {
    if (!seed || seed.medium !== medium) return;
    setPrompt(seed.text);
    generationId.current = null;
    takeSeed?.();
    input.current?.focus();
    // Once per prompt handed over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, medium]);
  const [focused, setFocused] = useState(false);
  // While a run is starting: its tile is already in the feed, and Generate
  // waits for the server instead of sending it again.
  const [sending, setSending] = useState(false);
  const off = unavailable(model, capabilities);
  // A rigger has no settings of its own.
  const settings = rigging ? {} : gs;
  // References change some prices, as on the canvas (planFor). A page's is
  // a range: the least it's likely to cost, and the most it holds.
  const { min: least, max: cost } = creditRange(model, {
    ...settings,
    refs: n.image,
    refVideos: n.video,
    pageBytes: attached.reduce(
      (sum, r) => sum + (r.asset?.kind === 'code' ? r.asset.size_bytes : 0),
      0,
    ),
    planned: model?.provider === 'tripo' && n.image > 0,
  });
  const refProblem = attached.length && model ? refIssue(model, n) : '';
  // What a run with files attached makes when nothing's written: something
  // from its image (referencePrompt), or the rig or animation.
  const standIn = !attached.length
    ? ''
    : rigging
      ? model.post === 'rig'
        ? 'Rig'
        : 'Animate'
      : medium === '3d' && n.image
        ? 'Image to 3D model'
        : n.image
          ? referencePrompt(medium, gs.format)
          : '';
  const can = editable && capabilities?.generation && !!model && !off;
  // Whether you can generate is known once the workspace has loaded.
  const known = !loading && capabilities !== undefined;
  const why = !editable
    ? 'Viewers can’t generate in this workspace.'
    : capabilities && !capabilities.generation
      ? undefined
      : off
        ? off
        : '';
  const maxPrompt = model?.maxPrompt || 4000;

  function submit(e) {
    e.preventDefault();
    const typed = prompt.trim();
    const text = typed || standIn;
    if (!text) return input.current?.focus();
    if (sending) return;
    if (refProblem) return toast(refProblem, { bad: true });
    if (!can) return toast(why || 'Generation is unavailable.', { bad: true });
    setSending(true);
    feed.current?.scrollTo({ top: 0, behavior: 'smooth' });
    task(async () => {
      try {
        // Stills join the library first, once: a retry sends those rows.
        let sent = attached;
        const stills = attached.filter((r) => r.file);
        if (stills.length) {
          const rows = await upload(
            stills.map(
              (r) => new File([r.file], r.name, { type: r.file.type }),
            ),
            target || null,
          );
          const row = new Map(stills.map((r, i) => [r.key, rows[i]]));
          const swap = (r) =>
            row.has(r.key)
              ? { key: row.get(r.key).id, id: row.get(r.key).id }
              : r;
          setRefs((list) => list.map(swap));
          stills.forEach((r) => URL.revokeObjectURL(r.url));
          sent = attached.map(swap);
        }
        const references = sent.map((r) => r.id);
        generationId.current ||= crypto.randomUUID();
        await generate({
          id: generationId.current,
          medium,
          maxCents: cost,
          prompt: text,
          projectId: target || null,
          model: model.id,
          ...(rigging
            ? {}
            : {
                ar: gs.ar,
                res: gs.res,
                dur: gs.dur,
                quality: gs.quality,
                n: gs.n,
                effort: gs.effort,
                format: gs.format,
                sound: gs.sound,
                draft: gs.draft,
              }),
          ...(references.length ? { references } : {}),
        });
        generationId.current = null;
        // A next prompt begun meanwhile stays, as do files attached since;
        // the ones sent go with the words.
        setPrompt((p) => (p.trim() === typed ? '' : p));
        const done = new Set(references);
        setRefs((list) => list.filter((r) => !done.has(r.id)));
        toast('Generation started. You can leave and come back.', {
          quiet: true,
        });
      } finally {
        setSending(false);
      }
    });
  }
  // Suggestions show while the box is empty: always on an empty feed,
  // otherwise while the box has focus; not once files are attached, which
  // the run is made from.
  const wantSuggestions =
    editable &&
    !prompt.trim() &&
    !attached.length &&
    (!batches.length || focused);
  // They come up after a while, once the lesson and the sample prompt have
  // had their turn, and go at once when the box fills.
  const [suggestionsDue, setSuggestionsDue] = useState(false);
  useEffect(() => {
    if (!wantSuggestions) {
      setSuggestionsDue(false);
      return;
    }
    const timer = setTimeout(() => setSuggestionsDue(true), SUGGEST_AFTER);
    return () => clearTimeout(timer);
  }, [wantSuggestions]);
  const suggesting = wantSuggestions && suggestionsDue;
  // Files just attached (Turn to…): the prompt takes focus, on a
  // model that takes them, in the shape of the first image among them.
  const freshKey = refs
    .filter((r) => r.fresh)
    .map((r) => r.key)
    .join(',');
  useEffect(() => {
    if (!freshKey) return;
    const fresh = new Set(freshKey.split(','));
    setRefs((list) => list.map((r) => (r.fresh ? { ...r, fresh: false } : r)));
    generationId.current = null;
    setDrawer(null);
    input.current?.focus();
    if (rigging || !maker) return;
    // The medium's default first, then the rest, when the model picked
    // can't take what's attached.
    const ready = composerModels(medium)
      .filter((m) => !unavailable(m, capabilities))
      .sort(
        (a, b) =>
          (b.id === defaultModel(medium).id) -
          (a.id === defaultModel(medium).id),
      );
    const kinds = MAKE_MEDIA.filter((k) => n[k]);
    const next = kinds.every((k) => takesOf(maker, k) >= n[k])
      ? maker
      : ready.find((m) => kinds.every((k) => takesOf(m, k) >= n[k])) ||
        ready.find((m) => kinds.every((k) => takesOf(m, k) > 0)) ||
        maker;
    const first = attached.find((r) => (r.asset?.kind || r.kind) === 'image');
    (async () => {
      const size =
        first && fresh.has(first.key) && next.ar
          ? first.file
            ? [first.w, first.h]
            : await measureSize(first.asset)
          : null;
      if (size) setGs({ model: next.id, ar: nearestRatio(next.ar, ...size) });
      else if (next !== maker) setGs({ model: next.id });
    })();
    if (next !== maker)
      toast(
        `Switched to ${next.name}, which takes the attached ${
          attached.length > 1 ? 'files' : 'file'
        }.`,
        { quiet: true },
      );
    // Runs once per batch of fresh files, reading this render's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshKey]);
  const unattach = (r) => {
    if (r.url) URL.revokeObjectURL(r.url);
    setRefs((list) => list.filter((x) => x.key !== r.key));
    generationId.current = null;
  };
  // Turn to…, as a menu on a tile's button.
  const makeMenu = (a) =>
    makeFrom && MAKE_MEDIA.some((m) => feedOf(a, m))
      ? (e) =>
          openMenu(e.currentTarget, makeItems(a, false), (m) => makeFrom(a, m))
      : undefined;
  const pick = (a) => {
    setSelected(a.id);
    setDrawer('insp');
  };
  const starred = sel && stars.includes(sel.id);
  const selSize = useImageSize(sel);
  // Doubles an image with Magnific, or removes its background, once
  // confirmed; the run arrives as a new batch at the top of the feed,
  // which scrolls up to it.
  const feed = useRef(null);
  // Runs drawn (FEED_PAGE), always as far as the selected file's.
  const [drawn, setDrawn] = useState(FEED_PAGE);
  const selAt = sel ? batches.findIndex((b) => b.items.includes(sel)) : -1;
  const shownBatches = batches.slice(0, Math.max(drawn, selAt + 1));
  const feedEnd = useRef(null);
  const moreToDraw = shownBatches.length < batches.length;
  useEffect(() => {
    const el = feedEnd.current;
    if (!el || !moreToDraw) return;
    const io = new IntersectionObserver(
      ([e]) => e.isIntersecting && setDrawn((n) => n + FEED_PAGE),
      { root: feed.current, rootMargin: '0px 0px 1600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [moreToDraw, shownBatches.length]);
  const { upscaleMenu, cutoutMenu } = useImageTools({
    capabilities,
    generate,
    task,
    toast,
    show: () => {
      setFull(null);
      feed.current?.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });
  const selJob = sel?.model && jobs.find((j) => j.id === jobOf(sel));
  // A Seedance draft selected: its run (status, usage, time), from the
  // runs loaded or, for an older one, read here, for Make final.
  const finalModel =
    sel?.kind === 'video'
      ? modelsFor('video').find((m) => m.draft && m.endpoint === sel.model)
      : null;
  const [readRun, setReadRun] = useState(null);
  const draftRun = finalModel
    ? selJob?.usage
      ? selJob
      : readRun?.id === jobOf(sel)
        ? readRun
        : null
    : null;
  useEffect(() => {
    const id = finalModel && !selJob?.usage ? jobOf(sel) : null;
    if (!id) return;
    let live = true;
    db.from('generation_jobs')
      .select('id,status,usage,created_at')
      .eq('id', id)
      .maybeSingle()
      .then(
        ({ data }) => live && data && setReadRun(data),
        () => {},
      );
    return () => {
      live = false;
    };
  }, [finalModel, selJob?.usage, sel?.id]);
  const [finalizing, setFinalizing] = useState(false);
  /** The selected draft made final: the same take again at FINAL_RES from
      the draft's task, a new run at the top of the feed, for the price its
      button shows. */
  function makeFinal() {
    if (!finalModel || !finalReady(draftRun) || finalizing) return;
    const asset = sel;
    const credits = finalCredits(finalModel, draftRun.usage.draft);
    setFinalizing(true);
    feed.current?.scrollTo({ top: 0, behavior: 'smooth' });
    task(async () => {
      try {
        await generate({
          id: crypto.randomUUID(),
          medium: 'video',
          maxCents: credits,
          // The draft's: BytePlus makes the final from the draft as it was.
          prompt: String(asset.prompt || 'Final').slice(0, 4000),
          projectId: asset.project_id || null,
          model: finalModel.id,
          ...finalSettings(draftRun.usage.draft),
          references: [],
          finalOf: asset.id,
        });
        toast(`Making the draft final at ${FINAL_RES}`, { quiet: true });
      } finally {
        setFinalizing(false);
      }
    });
  }

  // The prompt box: at the foot of the feed here, and on its own as
  const composer = (
    <form
      className="composer"
      data-cmp="create"
      autoComplete="off"
      onSubmit={submit}
    >
      {attached.length > 0 && (
        <div
          className="cmp-refs lv-cmp-refs"
          role="group"
          aria-label="Attached files"
        >
          {attached.map((r) => {
            const name = r.asset?.name || r.name;
            return (
              <span key={r.key} className="lv-cmp-ref" data-tip={name}>
                <RefThumb r={r} />
                <button
                  type="button"
                  className="lv-cmp-ref-x"
                  aria-label={`Remove ${name}`}
                  onClick={() => {
                    unattach(r);
                    input.current?.focus();
                  }}
                >
                  <Icon name="x" />
                </button>
              </span>
            );
          })}
          <span
            className={'lv-cmp-refs-t' + (refProblem ? ' bad' : '')}
            role={refProblem ? 'alert' : undefined}
          >
            {refProblem || refLabel(medium, model, n, attached)}
          </span>
        </div>
      )}
      <label className="vh" htmlFor="createPrompt">
        Prompt
      </label>
      <textarea
        ref={input}
        id="createPrompt"
        rows={2}
        maxLength={maxPrompt}
        placeholder={
          attached.length
            ? refPlaceholder(medium, model, n)
            : PLACEHOLDER[medium]
        }
        value={prompt}
        onChange={(e) => {
          setPrompt(e.target.value);
          generationId.current = null;
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.form.requestSubmit();
          }
        }}
      />
      <div className="cmp-row">
        <div className="seg" role="group" aria-label="Medium">
          {MEDIA.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={m === medium}
              onClick={() => (location.hash = m)}
            >
              <span className={`dot c${KN[m]}`} />
              {KLABEL[m]}
            </button>
          ))}
        </div>
        {/* Every setting, as on a canvas node: a chip each that
            opens its options. They wrap onto another line when the
            row is full; upload, cost and Generate stay together. */}
        <div className="lv-cmp-opts">
          {model && (
            <button
              type="button"
              className="chip lv-cmp-model"
              data-tip="Model"
              onClick={(e) =>
                openMenu(
                  e.currentTarget,
                  [
                    { h: 'Model' },
                    ...markRecommended(
                      modelItems(
                        rigging ? riggers : makersFor(medium),
                        model.id,
                        capabilities,
                      ),
                      'model',
                      medium === 'code' && gs.format,
                    ),
                  ],
                  (v) => (rigging ? setRigId(v) : setGs({ model: v })),
                )
              }
            >
              <span className="lv-cmp-mark">
                <MakerMark endpoint={model.endpoint} />
              </span>
              {model.name}
              <Icon name="chev-d" className="i chev" />
            </button>
          )}
          {OPTS.filter((k) => model?.[k]).map((k) => (
            <button
              key={k}
              type="button"
              className="chip"
              data-tip={optTitle(k, medium)}
              disabled={model[k].length < 2}
              onClick={(e) =>
                openMenu(
                  e.currentTarget,
                  [
                    { h: optTitle(k, medium) },
                    // (A Custom node lives on a canvas: never made here,
                    // nor is a retired format.)
                    ...markRecommended(
                      model[k]
                        .filter(
                          (v) =>
                            k !== 'format' ||
                            (!ALPHA_FORMATS.includes(v) &&
                              !RETIRED_FORMATS.includes(v)),
                        )
                        .map((v) => ({
                          v,
                          label: optLabel(k, v),
                          icon: k === 'format' ? FORMAT_ICON[v] : undefined,
                          sub:
                            k === 'quality'
                              ? QUALITY_HINT[v]
                              : k === 'res' && medium === '3d'
                                ? TEXTURE_HINT[v]
                                : k === 'effort'
                                  ? effortHint(medium, v)
                                  : k === 'format'
                                    ? FORMAT_HINT[v]
                                    : k === 'sound'
                                      ? SOUND_HINT[v]
                                      : k === 'draft'
                                        ? DRAFT_HINT[v]
                                        : undefined,
                          on: gs[k] === v,
                        })),
                      k,
                      medium === 'code' && gs.format,
                    ),
                  ],
                  // A draft is made at 480p: turning it on picks that.
                  (v) =>
                    setGs(
                      k === 'draft' && v === 'on'
                        ? { draft: v, res: DRAFT_RES }
                        : { [k]: v },
                    ),
                )
              }
            >
              {/* As the Audio chip of models that always have it. */}
              {k === 'sound' && <Icon name="music" />}
              {chipIcon(k, gs[k])}
              {chipLabel(k, gs[k], medium)}
              {model[k].length > 1 && <Icon name="chev-d" className="i chev" />}
            </button>
          ))}
          {AUDIO_MODELS.includes(gs.model) && (
            <span
              className="chip lv-static"
              data-tip="Sound designed to match the shot"
            >
              <Icon name="music" />
              Audio
            </span>
          )}
          {projects.length > 0 && (
            <button
              type="button"
              className="chip"
              data-tip="Save to"
              onClick={(e) =>
                openMenu(
                  e.currentTarget,
                  [
                    { h: 'Save to' },
                    { v: '', label: 'No project', on: !target },
                    ...projects.map((p) => ({
                      v: p.id,
                      label: p.name,
                      icon: 'folder',
                      on: target === p.id,
                    })),
                  ],
                  (v) => setTarget(v),
                )
              }
            >
              <Icon name="folder" />
              {projects.find((p) => p.id === target)?.name || 'No project'}
              <Icon name="chev-d" className="i chev" />
            </button>
          )}
        </div>
        <div className="lv-cmp-go">
          {(medium === '3d' || medium === 'code') && (
            <button
              type="button"
              className="icon-btn"
              aria-label={medium === 'code' ? 'Upload HTML' : 'Upload GLB'}
              data-tip={medium === 'code' ? 'Upload HTML' : 'Upload GLB'}
              disabled={!editable}
              onClick={() =>
                pickFiles((added) => added[0] && setSelected(added[0].id))
              }
            >
              <Icon name="upload" />
            </button>
          )}
          <span className="cmp-cost" data-tip={(known && why) || undefined}>
            {!known ? (
              <i className="lv-sk" style={{ width: 64 }} />
            ) : can ? (
              // A page’s, a range (creditRange).
              fmtRange(least, cost)
            ) : (
              ''
            )}
          </span>
          <button
            className="btn btn-primary"
            type="submit"
            disabled={sending || (!prompt.trim() && !standIn)}
            aria-busy={sending || undefined}
          >
            {sending ? (
              <>
                <span className="spin" />
                Starting…
              </>
            ) : (
              <>
                Generate <kbd>↵</kbd>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <section
      className={
        'pane create on lv-nocset' + (drawer === 'insp' ? ' insp-open' : '')
      }
      data-pane="create"
    >
      <div
        className={
          'cfeed' +
          (dropping ? ' lv-dropping' : '') +
          (suggesting ? ' lv-suggesting' : '')
        }
        onDragOver={(e) => {
          if (!editable || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDropping(false);
          dropFiles(
            [...e.dataTransfer.files],
            (added) => added[0] && setSelected(added[0].id),
          );
        }}
      >
        <div className="feed-tools">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setDrawer('insp')}
          >
            <Icon name="panel-r" />
            Details
          </button>
        </div>
        <div className="feed" ref={feed}>
          {batches.length ? (
            shownBatches.map((b) => (
              <article className="batch" key={b.id}>
                <div className="batch-h">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p className="p">{b.prompt}</p>
                    <div className="batch-meta">
                      <span className="tag">
                        <span className={`dot c${KN[medium]}`} />
                        {b.uploaded ? 'Upload' : modelLabel(b.model)}
                      </span>
                      {b.uploaded && b.items[0] && (
                        <span className="tag">{mb(b.items[0].size_bytes)}</span>
                      )}
                      <span className="by">
                        <Icon name="user" />
                        {nameOf(b.by)} · {ago(b.created_at)}
                      </span>
                    </div>
                  </div>
                  <div className="batch-acts">
                    {!b.uploaded && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Reuse prompt"
                        data-tip="Reuse prompt"
                        onClick={() => {
                          setPrompt(b.prompt);
                          generationId.current = null;
                          input.current?.focus();
                        }}
                      >
                        <Icon name="redo" />
                      </button>
                    )}
                    {b.job &&
                      editable &&
                      ['queued', 'in_progress'].includes(b.job.status) && (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Cancel generation"
                          data-tip="Cancel"
                          onClick={() => cancel(b.job)}
                        >
                          <Icon name="stop" />
                        </button>
                      )}
                  </div>
                </div>
                <div className={'bgrid ' + grid}>
                  {b.items.map((a) => (
                    <div key={a.id} className="lv-mtile">
                      <Tile
                        asset={a}
                        selected={sel?.id === a.id}
                        ratio={medium === '3d' ? '1 / 1' : undefined}
                        // Pages as their pictures: a feed of running pages
                        // is slow and shows their loading screens.
                        still={medium === 'code'}
                        onClick={() => pick(a)}
                      />
                      <TileTools
                        asset={a}
                        editable={editable}
                        onVisibility={() => switchFileVis(a)}
                        // Remove background and Upscale ask first, at the
                        // button; Layers opens on a canvas; the rest here,
                        // full screen.
                        onTool={(tool, el) =>
                          tool === 'cutout'
                            ? cutoutMenu(el, a)
                            : isUpscale(tool)
                              ? upscaleMenu(el, a, undefined, tool)
                              : tool === 'layers'
                                ? editOn(a, tool)
                                : setFull({ ...a, editTool: tool })
                        }
                        onFull={() => setFull(a)}
                        onCanvas={inCanvas?.(a) || undefined}
                        onMake={makeMenu(a)}
                        starred={stars.includes(a.id)}
                        onStar={() => favorite(a)}
                      />
                    </div>
                  ))}
                  {b.job && (
                    <JobTile job={b.job} ratio={ratio}>
                      {b.job.status === 'saving' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => retry(b.job)}
                        >
                          Retry saving
                        </button>
                      )}
                    </JobTile>
                  )}
                </div>
              </article>
            ))
          ) : loading ? (
            <>
              <span className="vh" role="status">
                Loading…
              </span>
              {[0, 1].map((i) => (
                <WaitBatch key={i} i={i} grid={grid} ratio={ratio} />
              ))}
            </>
          ) : (
            <div className="empty-mode lv-create-empty">
              <CreateEmptyArt medium={medium} />
              <p>
                {
                  {
                    image: 'No images yet. Describe one below and press Enter.',
                    video:
                      'No clips yet. Describe the shot and what moves in it.',
                    '3d': 'No models yet. Describe one object below, or upload a GLB.',
                    code: 'No pages yet. Describe a page below and press Enter.',
                  }[medium]
                }
              </p>
            </div>
          )}
          {/* Drawing the next runs as this comes near. */}
          {moreToDraw && <div ref={feedEnd} style={{ height: 1 }} />}
        </div>
        <div className="feed-dock">
          {suggesting && (
            <SuggestionCards
              items={SUGGESTIONS[medium] || []}
              kind={medium}
              onPick={(text) => {
                setPrompt(text);
                generationId.current = null;
                input.current?.focus();
              }}
            />
          )}
          {composer}
        </div>
      </div>

      <aside className="insp" aria-label="Selected output">
        <button
          type="button"
          className="icon-btn drawer-x"
          aria-label="Close details"
          onClick={() => setDrawer(null)}
        >
          <Icon name="x" />
        </button>
        {sel ? (
          <>
            <div
              className={
                'insp-prev' +
                (sel.kind === '3d'
                  ? ' obj'
                  : sel.kind === 'code'
                    ? ''
                    : ' lv-free')
              }
              style={{
                aspectRatio:
                  sel.kind === '3d'
                    ? '1 / 1'
                    : sel.kind === 'code'
                      ? '16 / 10'
                      : undefined,
              }}
            >
              {/* A page shows at desktop scale here; the full view runs it. */}
              <Media asset={sel} controls interactive={sel.kind !== 'code'} />
              <FullButton onClick={() => setFull(sel)} />
            </div>
            <div className="insp-h">
              <h3>
                <span className={`dot c${KN[sel.kind]}`} />
                {KLABEL[sel.kind]} · {modelName(sel)}
              </h3>
            </div>
            <p className="insp-prompt">{sel.prompt || sel.name}</p>
            {/* Turn to Image, Video, 3D or Code: that view opens with
                this file attached to its prompt (makeFrom.js). */}
            {makeFrom && MAKE_MEDIA.some((m) => feedOf(sel, m)) && (
              <div className="acts lv-turn" role="group" aria-label="Turn to">
                {MAKE_MEDIA.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="btn"
                    // Still hovered, so its tip says why not.
                    aria-disabled={!feedOf(sel, m) || undefined}
                    data-tip={feedHint(sel, m, true)}
                    onClick={(e) =>
                      // A picture is made of the frame or view showing.
                      feedOf(sel, m) &&
                      makeFrom(
                        sel,
                        m,
                        showing(e.currentTarget.closest('.insp')),
                      )
                    }
                  >
                    <Icon name={KICON[m]} style={{ color: KCOL[m] }} />
                    Turn to {KLABEL[m]}
                  </button>
                ))}
              </div>
            )}
            <div className="acts">
              {(openOnCanvas || inCanvas?.(sel)) && (
                <button
                  type="button"
                  className="btn"
                  data-tip={
                    inCanvas?.(sel)
                      ? 'Go to it on its canvas'
                      : 'Opens it on a new canvas'
                  }
                  onClick={() =>
                    openOnCanvas ? openOnCanvas(sel) : inCanvas(sel)()
                  }
                >
                  <Icon name="canvas" />
                  Open in canvas
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => favorite(sel)}
              >
                <Icon
                  name="star"
                  style={
                    starred
                      ? { fill: 'var(--c1)', color: 'var(--c1)' }
                      : undefined
                  }
                />
                {starred ? 'Starred' : 'Star'}
              </button>
              <a
                className="btn"
                href={downloadHref(sel)}
                onClick={downloadClick(sel)}
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="download" />
                Download
              </a>
              {editable && (
                <button type="button" className="btn" onClick={() => edit(sel)}>
                  <Icon name="compose" />
                  Details
                </button>
              )}
              {sel.prompt && model && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setPrompt(sel.prompt);
                    generationId.current = null;
                    input.current?.focus();
                  }}
                >
                  <Icon name="redo" />
                  Reuse prompt
                </button>
              )}
              {sel.prompt && <CopyPrompt text={sel.prompt} />}
              {/* A Seedance draft: the same take at 1080p, for its price. */}
              {editable &&
                draftRun?.usage?.draft &&
                draftRun.status === 'completed' && (
                  <button
                    type="button"
                    className={
                      'btn' + (finalReady(draftRun) ? ' btn-primary' : '')
                    }
                    data-tip={
                      finalReady(draftRun)
                        ? `Make final at ${FINAL_RES}`
                        : 'Draft expired'
                    }
                    disabled={!finalReady(draftRun) || finalizing}
                    onClick={makeFinal}
                  >
                    <Icon name="spark" />
                    {finalReady(draftRun) ? 'Make final' : 'Draft expired'}
                    {finalReady(draftRun) && (
                      <span className="node-cost lv-price">
                        {fmtCost(
                          finalCredits(finalModel, draftRun.usage.draft),
                        )}
                      </span>
                    )}
                  </button>
                )}
              {editable &&
                sel.kind === 'image' &&
                canUpscale(...(selSize || [])) && (
                  <button
                    type="button"
                    className="btn"
                    data-tip={`Magnific · ${selSize[0] * 2} × ${selSize[1] * 2}`}
                    aria-haspopup="menu"
                    onClick={(e) => upscaleMenu(e.currentTarget, sel)}
                  >
                    <Icon name="upscale" />
                    Upscale ×2
                  </button>
                )}
              {editable && canCutout(sel) && (
                <button
                  type="button"
                  className="btn"
                  aria-haspopup="menu"
                  aria-label="Remove background"
                  data-tip="Removes the background, onto a transparent PNG"
                  onClick={(e) => cutoutMenu(e.currentTarget, sel)}
                >
                  <Icon name="cutout" />
                  Remove BG
                </button>
              )}
              {editable && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => archive(sel)}
                >
                  <Icon name="trash" />
                  Move to trash
                </button>
              )}
            </div>
            <p className="sec-t">Recipe</p>
            <dl className="kv">
              <dt>Model</dt>
              <dd>{sel.model ? modelLabel(sel.model) : 'Uploaded file'}</dd>
              {selJob && took(selJob, sel) != null && (
                <>
                  <dt>Time</dt>
                  <dd>{clock(took(selJob, sel))}</dd>
                </>
              )}
              {spentOf(selJob) && (
                <>
                  <dt>Cost</dt>
                  <dd className="lv-cost-dd">
                    {spentOf(selJob).main}
                    {spentOf(selJob).sub && (
                      <small>{spentOf(selJob).sub}</small>
                    )}
                  </dd>
                </>
              )}
              <FileRows asset={sel} />
              <dt>Project</dt>
              <dd>
                {projects.find((p) => p.id === sel.project_id)?.name || '—'}
              </dd>
              <dt>Made by</dt>
              <dd>{nameOf(sel.created_by)}</dd>
              <dt>Created</dt>
              <dd>
                {new Date(sel.created_at).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </dd>
            </dl>
          </>
        ) : (
          <div className="empty-mode">
            <p>
              {medium === 'code'
                ? 'Pick a page to preview it and see how it was made.'
                : 'Select an output to see its recipe.'}
            </p>
          </div>
        )}
      </aside>
      {full && (
        <DesignExit.Provider value={exit}>
          <FullView
            asset={full}
            // Opened on an edit tool from a tile.
            editing={!!full.editTool}
            tool={full.editTool}
            // Step through the run the image came from.
            items={
              batches.find((b) => b.items.some((x) => x.id === full.id))?.items
            }
            design={design}
            // An edit runs as a batch of its own, at the top of the feed;
            // the full view stays open on a picture's (FullView follows it).
            edit={
              imageEdit && {
                ...imageEdit,
                onSubmit: async (o) => {
                  const ok = await imageEdit.onSubmit(o);
                  if (ok)
                    feed.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  if (ok && !followed(ok)) setFull(null);
                  return ok;
                },
              }
            }
            tools={{
              inCanvas: (a) =>
                inCanvas?.(a) &&
                (() => {
                  setFull(null);
                  inCanvas(a)();
                }),
              starred: (a) => stars.includes(a.id),
              star: favorite,
              ...(editable ? { upscale: upscaleMenu, cutout: cutoutMenu } : {}),
              ...(makeFrom
                ? {
                    make: async (a, m, seen) => {
                      await makeFrom(a, m, seen);
                      setFull(null);
                    },
                  }
                : {}),
            }}
            onClose={() => {
              setFull(null);
              exited();
            }}
          />
        </DesignExit.Provider>
      )}
    </section>
  );
}

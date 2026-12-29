/* Generation models the studio can call. Shared by the server (request
   building and validation) and the UI (pickers). GPT Image runs on OpenAI's
   Image API, Ideogram 4.5 on Ideogram's (developer.ideogram.ai), Nano Banana
   2.1 and 3.0 on Google's Gemini API (ai.google.dev), Grok Imagine
   video on xAI's (docs.x.ai), MiniMax H3 Max on MiniMax's
   (platform.minimax.io), Kling 3.0 on Kling's (kling.ai/document-api),
   Seedance 2.5, Seedance 2.0 (with Fast and Mini) and Seedream 5.0 on
   BytePlus ModelArk (docs.byteplus.com),
   Muse Video 2, Image, Wonder and Spark on Meta's Model API (dev.meta.ai), FLUX 3
   Image and Video on Black Forest Labs' (docs.bfl.ai), MAI-Image-2.6 on
   OpenRouter's Image API (openrouter.ai/docs), HeyGen's talking photos on HeyGen's
   (developers.heygen.com, v3), 3D on Tripo
   (developers.tripo3d.ai, v3), HTML on Claude or OpenAI, and the remaining
   image and video models on the Higgsfield REST API (open.higgsfield.ai).
   A model's `provider` names the server key it needs; Higgsfield is the
   default. */

const IMAGE_AR = ['4:3', '1:1', '3:4', '16:9', '9:16', '3:2', '2:3'];
// GPT Image 2.5 and 2.6 (OpenAI Image API): any size within limits, three
// qualities.
const GPT_IMAGE = {
  provider: 'openai',
  ar: [...IMAGE_AR, '21:9'],
  res: ['1k', '2k', '4k'],
  quality: ['low', 'medium', 'high'],
  // Images per run; each is a variant to pick from on the canvas.
  n: [1, 2, 4],
  images: 16,
  // Edits a marked area of its first image (the canvas's image editor).
  masks: true,
  // Draws on transparency (a PNG with alpha) when the prompt asks for it
  // (asksTransparent); the other image models fill every pixel.
  transparent: true,
};
// GPT Image 2.6: the same, holding more at low quality, where real runs drew
// about four times 2.5's output tokens (4:3: 614 at 1K and
// 1,139 at 2K against 146 and 271); medium and high stayed within 2.5's.
const GPT_IMAGE_26 = { ...GPT_IMAGE, steps: { low: 40, medium: 48, high: 96 } };

/* Not generators: background removers cut the subject of a connected image
   out onto a transparent PNG. The Remove background button runs Ideogram's
   (`remove-background`); an image node fed by an image switches between them
   in its model menu. Each answers only when done (5–30 s), so all three run
   in the background. Ideogram and Magnific keep the image's own
   pixels; GPT Image 2.5 redraws the subject on transparency, at the image's
   shape and the chosen size and quality. */
const CUTOUTS = [
  {
    id: 'remove-background',
    name: 'Ideogram Cutout',
    by: 'Ideogram · keeps the pixels',
    provider: 'ideogram',
    endpoint: 'ideogram/remove-background',
    cutout: true,
    defaults: {},
    images: 1,
  },
  {
    id: 'remove-background-gpt',
    name: 'GPT Image 2.5 Cutout',
    by: 'OpenAI · redraws the subject',
    provider: 'openai',
    endpoint: 'openai/gpt-image-2.5-cutout',
    // Sunburst, the variant made for precise edits.
    version: 'gpt-image-2.5-sunburst',
    res: ['1k', '2k', '4k'],
    quality: ['low', 'medium', 'high'],
    cutout: true,
    defaults: { res: '2k', quality: 'medium' },
    images: 1,
  },
  {
    id: 'remove-background-magnific',
    name: 'Magnific Cutout',
    by: 'Magnific · full size, finest hair',
    provider: 'magnific',
    endpoint: 'magnific/remove-background',
    cutout: true,
    defaults: {},
    images: 1,
  },
];
/* Not a generator either: splits a connected image into its layers, with
   Seedream 5.0 Pro's layer decomposition: the scene behind everything, then
   each element on transparency (up to 16), each named. Only the image
   editor's Layers runs it, so it's in no model menu. */
export const LAYERS_MODEL = {
  id: 'seedream-layers',
  name: 'Seedream 5.0 Layers',
  by: 'ByteDance · splits an image into its layers',
  provider: 'byteplus',
  endpoint: 'byteplus/seedream-5-0-pro-layers',
  version: 'dola-seedream-5-0-pro-260628',
  layers: true,
  defaults: {},
  images: 1,
};
// The prompt a split runs with when nothing's said about what to separate.
export const LAYERS_PROMPT = 'Split into layers';
// Most layers a split returns, besides the scene behind them.
export const MAX_LAYERS = 16;
const CUTOUT_ENDPOINTS = new Set(CUTOUTS.map((m) => m.endpoint));
/** Whether a stored endpoint is a background remover's. */
export const isCutoutModel = (endpoint) => CUTOUT_ENDPOINTS.has(endpoint);
/** Models that take one finished image and no prompt: the upscaler, the
    background removers and the layer splitter. */
export const imageTool = (m) => !!(m?.upscale || m?.cutout || m?.layers);
// The 3D agent as a canvas step (below): its id, the most it may spend in all
// (five replies at Sonnet's most) and about the least a request and a check
// come to.
export const AGENT_STEP_MODEL = 'fil-3d-agent';
export const AGENT_STEP_CREDITS = 120;
export const AGENT_STEP_LEAST = 8;

/* Rigging (Tripo). A generated model can be rigged, or rigged and animated
   with up to five preset motions; an existing one can get either later. A
   biped rig carries the full motion set; other bodies get their own walk. */
export const RIGGING = ['off', 'rig', 'animate'];
export const MOTIONS = [
  'idle',
  'walk',
  'sit',
  'run',
  'jump',
  'turn',
  'climb',
  'dive',
  'slash',
  'shoot',
  'hurt',
  'fall',
];
export const DEFAULT_MOTIONS = ['idle', 'walk', 'sit', 'run'];
export const MAX_MOTIONS = 5;
/** The chosen motions Tripo knows, in menu order, or the defaults. */
export function motionsOf(s = {}) {
  const list = Array.isArray(s.motions)
    ? MOTIONS.filter((m) => s.motions.includes(m)).slice(0, MAX_MOTIONS)
    : [];
  return list.length ? list : DEFAULT_MOTIONS;
}

/* Meshy's rigging (docs.meshy.ai) takes humanoid characters only. Its rig
   comes with a walk and a run; Animate adds up to ten motions from Meshy's
   library of several hundred, chosen by action ID (the canvas lists them,
   from src/data/meshyMotions.js). */
export const MAX_ACTIONS = 10;
// Idle, Casual Walk (in place) and Run 2.
export const DEFAULT_ACTIONS = [0, 613, 14];
/** The chosen Meshy motions, by action ID, once each and in order, or the
    defaults. */
export function actionsOf(s = {}) {
  const list = Array.isArray(s.actions)
    ? [
        ...new Set(
          s.actions.filter((x) => Number.isInteger(x) && x >= 0 && x < 10000),
        ),
      ].slice(0, MAX_ACTIONS)
    : [];
  return list.length ? list : DEFAULT_ACTIONS;
}
/** Whether a finished run's Meshy rig can still take motions: Meshy keeps a
    rig's files for three days, and a run needs some of that left. */
export const meshyRigLive = (usage, now = Date.now()) =>
  typeof usage?.meshyRig === 'string' &&
  Number(usage.meshyRigUntil) > now + 30 * 60 * 1000;

/* How hard a page model works: Claude's output_config.effort and OpenAI's
   reasoning.effort, which both take these five on every code model here.
   More effort thinks longer, takes longer and costs more. Medium is the
   default: it's Claude Opus 5.5's own, and Anthropic's starting point for it. */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
/* The most a page run may write at each effort, thinking included: the
   request's hard limit, and the most it's priced at (creditsFor). A model
   that can't write that much stops at its own limit (`maxOut`). */
export const EFFORT_TOKENS = {
  low: 32000,
  medium: 48000,
  high: 64000,
  xhigh: 96000,
  max: 128000,
};
/** The most a run of page model `model` writes at `effort`. */
export const pageTokens = (model, effort) =>
  Math.min(
    EFFORT_TOKENS[effort] ?? EFFORT_TOKENS.medium,
    model?.maxOut ?? EFFORT_TOKENS.max,
  );
/* What a Code node makes: one self-contained file each, a website by
   default (server/code.js has each one's instructions). An SVG illustration
   is kept as an image, in code (SVG_PNG). */
export const CODE_FORMATS = [
  // A website: pages, its design system and its data, kept apart and in
  // step. The default.
  'site',
  // One self-contained page.
  'website',
  // The same site as a React app: modules, data and tokens in one file,
  // exported as a Vite project (src/backend/reactApp.js).
  'react',
  'component',
  'slides',
  // Writing: an article in Markdown, with its images, and plain text.
  'article',
  'text',
  // A post or thread for X, Threads or LinkedIn, kept as data and shown as
  // the platform shows it (src/backend/posts.js).
  'post',
  // A brand guide: one page laying out a brand's logo, colours, type and voice.
  'brand',
  'motion',
  'svg',
  'three',
  'skill',
  // A design system: tokens and components (src/backend/designSystem.js).
  'system',
  // A site's content: collections of entries (src/backend/siteData.js).
  'data',
  // Dated events, a task list and a Kanban board, kept as data and shown
  // as a calendar, a checklist or board, and columns of cards
  // (src/backend/plans.js).
  'calendar',
  'tasks',
  'kanban',
  // Slides kept as data, edited like Keynote and exported to PowerPoint,
  // Keynote and PDF (src/backend/decks.js).
  'deck',
  // A Custom node: a small tool of the person's own, its page run live on
  // its tile, keeping its state on the node and giving the nodes it feeds
  // its output (src/backend/customNode.js). An experiment (ALPHA_FORMATS).
  'custom',
];
/* Formats that are still experiments: left out of the menus, Auto's plans
   and the agents' tools. */
export const ALPHA_FORMATS = ['custom'];
/* Formats no longer offered: left out of the menus, Auto's and the chat's
   plans, kind suggestions and the agents' tools. A node already on one keeps
   its format and runs as before. HTML slides became Slides (`deck`); a node
   of them offers Make Slides. */
export const RETIRED_FORMATS = ['slides'];
/* Formats a run of reads more than its prompt (`context`): a skill the
   canvas flow before it, a calendar, task list or board the documents
   feeding it, whole. */
export const CONTEXT_FORMATS = ['skill', 'calendar', 'tasks', 'kanban', 'deck'];
/* A revision of one page or file writes edits to it rather than the whole
   thing again: a few hundred tokens instead of thousands (server/code.js). */
export const EDIT_FORMATS = [
  'site',
  'website',
  'react',
  'component',
  'slides',
  'motion',
  'three',
  'brand',
  // Only when the file attached is itself a design system (runBackgroundJob).
  'system',
  'custom',
];
// Formats that are all pages of a site, which revise one another.
const PAGE_KIND = ['site', 'website', 'react'];
/** Whether a page a Code node made in format `from` is material for a run
    making `format`, read for what it says and written from whole, rather
    than the page it revises: another kind of file, as a table page wired
    into slides, a deck or a component is. A design system is made from a
    page whole already, and a design system or site data feeding a page is
    what it's built with (splitCodes), never material. */
export const pageIsMaterial = (from, format) => {
  const kindOf = (f) => (PAGE_KIND.includes(f || 'site') ? 'page' : f);
  return (
    format !== 'system' &&
    !['system', 'data'].includes(from) &&
    kindOf(from) !== kindOf(format)
  );
};
/** What a run makes from its reference image alone, when no prompt says
    more: describing is optional once there's a reference. */
export function referencePrompt(medium, format) {
  if (medium === 'code')
    return (
      {
        component:
          'The UI component shown in the reference image, built to match it.',
        slides:
          'A slide deck built from the reference image: follow its look if it shows a slide design, otherwise feature it.',
        motion:
          'The reference image brought to life as a motion design piece, matching its subject, palette and style.',
        svg: 'The reference image redrawn as an SVG illustration, matching its subject, composition, palette and style.',
        three:
          'A Three.js scene of the subject in the reference image, matching its forms, colours and mood.',
        skill:
          'An agent skill for making work like the reference image again: its subject, style, composition and how it was made.',
        system:
          'The design system the reference image is built from: its colours, type, spacing and components, laid out as a style guide.',
        article:
          'An article about the reference image, showing it, in Markdown.',
        text: 'A description of the reference image, in plain text.',
        post: 'A post sharing the reference image, showing it.',
        brand:
          'The brand guide for the brand in the reference image: its logo, colours, type, imagery and voice.',
        data: 'The content shown in the reference image, as site data: its collections and their entries.',
        calendar:
          'A calendar of every dated item in the attached documents: deadlines, launches, publish dates and invoices.',
        tasks:
          'A task list of every follow-up in the attached documents, with its partner, due date and status.',
        kanban:
          'A Kanban board of the work in the attached documents, each card in the column of where it stands.',
        deck: 'A slide deck about the reference image, showing it.',
        custom:
          'A Custom node built from the reference image: the tool it shows, working.',
      }[format] ||
      'A web page built from the reference image: follow its layout and style if it shows a design, otherwise feature it.'
    );
  if (medium === 'video')
    return 'The reference image brought to life with natural motion and a gentle camera move.';
  if (medium === 'image')
    return 'A new version of the reference image, keeping its subject, composition and style.';
  return '';
}
export const FORMAT_LABEL = {
  site: 'Website',
  website: 'Simple HTML page',
  react: 'React app',
  component: 'HTML component',
  slides: 'HTML slides',
  article: 'Article',
  text: 'Plain text',
  post: 'Social post',
  brand: 'Brand guide',
  motion: 'Motion design',
  svg: 'SVG illustration',
  three: 'Three.js scene',
  skill: 'Skill (SKILL.md)',
  system: 'Design system',
  data: 'Site data',
  calendar: 'Calendar',
  tasks: 'Tasks',
  kanban: 'Kanban board',
  deck: 'Slides',
  custom: 'Custom node',
};
/* Three.js scenes and SVG drawings are the hardest code to get right (real
   runs on Sonnet left flat lights, lumpy floors and faces missing from
   SVGs), so they're made on Claude Opus 5.6 at extra high effort: new nodes
   in those formats start on it, picking the format moves a node to it, and
   the menus say it's recommended. A node
   already on Opus or the more capable Fable keeps its model. */
export const BEST_CODE = {
  model: 'claude-opus-5-6',
  effort: 'xhigh',
  keeps: [
    'claude-opus-5-6',
    'claude-fable-5-2',
    'claude-opus-5-5',
    'claude-fable-5-1',
  ],
};
export const BEST_CODE_FORMATS = ['three', 'svg'];
export const bestCodeFor = (format) =>
  BEST_CODE_FORMATS.includes(format) ? BEST_CODE : null;
/** The effort to make `format` with, at least the recommended one. */
export const bestEffort = (format, effort) => {
  const best = bestCodeFor(format);
  return best && EFFORTS.indexOf(effort) < EFFORTS.indexOf(best.effort)
    ? best.effort
    : effort;
};

/* A skill a Code node writes is Markdown: stored as text, like a page,
   under this type. */
export const MARKDOWN_MIME = 'text/markdown';
export const isMarkdownAsset = (a) => a?.mime_type === MARKDOWN_MIME;
/* An article is Markdown too, told apart from a skill by its variant; plain
   text is just words. Neither is a page. */
export const ARTICLE_MIME = 'text/markdown; variant=article';
export const TEXT_MIME = 'text/plain';
export const isArticleAsset = (a) => a?.mime_type === ARTICLE_MIME;
export const isTextAsset = (a) =>
  a?.kind === 'code' && a.mime_type === TEXT_MIME;
/** A code file of words rather than a page: a skill, an article or plain
    text. */
export const isProseAsset = (a) =>
  isMarkdownAsset(a) || isArticleAsset(a) || isTextAsset(a);
// The most of a canvas flow a skill run is given (characters).
/** The layer a Design-tab agent edit points at (its path and HTML), and the
    earlier requests it continues from: what a code run may carry besides
    its prompt (generationInput in server/higgsfield.js). */
export const MAX_FOCUS = 2500;
// The longest page an edit reads whole (server/jobs.js PAGE_MAX); a longer
// one goes in parts (server/pageExcerpt.js).
export const PAGE_WHOLE_MAX = 400 * 1024;
/** Whether `v` names a part of a page as the Design tab's agent sends it
    for a page too long to send whole (server/pageExcerpt.js): its place,
    the indexes of its elements from <html> down, and what to know it by,
    its tag, and its id, class and Framer layer name when it has them. */
export const validPart = (v) =>
  !!v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  Object.keys(v).every((k) =>
    ['path', 'tag', 'id', 'cls', 'name'].includes(k),
  ) &&
  Array.isArray(v.path) &&
  v.path.length <= 64 &&
  v.path.every((i) => Number.isInteger(i) && i >= 0 && i < 100000) &&
  typeof v.tag === 'string' &&
  /^[a-z][\w-]{0,40}$/i.test(v.tag) &&
  ['id', 'cls', 'name'].every(
    (k) => v[k] == null || (typeof v[k] === 'string' && v[k].length <= 400),
  );
// The pictures and videos being made alongside an agent edit, and where
// each goes (agentTexts in server/code.js).
export const MAX_MAKING = 2000;
// The pages of the site a Design agent edit's page is part of, by name and
// address (siteText in server/code.js).
export const MAX_SITE = 2000;
// What the person typed, when a review rewrote it into the prompt a page
// run sends, and any answer they gave its question (agentTexts).
export const MAX_ASKED = 4500;
export const MAX_HISTORY = 3;
export const MAX_HISTORY_ITEM = 300;
export const MAX_CONTEXT = 60000;
// What a Design agent read for a request before it ran (server/
// agentMedia.js): the workspace's skills and the pages at links people
// gave, at most this many, their text this long in all (agentTexts). The
// run's background trigger carries them, beside its documents.
export const MAX_READS = 4;
export const MAX_READS_TEXT = 40000;
/** Whether `v` is what an agent read, as an edit carries it: [{ kind
    (skill or url), name (the skill's, or the link), file (a skill's),
    title (a page's), text }], within MAX_READS and MAX_READS_TEXT. */
export const validReads = (v) =>
  Array.isArray(v) &&
  v.length <= MAX_READS &&
  v.every(
    (r) =>
      r &&
      typeof r === 'object' &&
      !Array.isArray(r) &&
      Object.keys(r).every((k) =>
        ['kind', 'name', 'file', 'title', 'text'].includes(k),
      ) &&
      ['skill', 'url'].includes(r.kind) &&
      typeof r.name === 'string' &&
      r.name.length > 0 &&
      r.name.length <= 2048 &&
      typeof r.text === 'string' &&
      ['file', 'title'].every(
        (k) => r[k] == null || (typeof r[k] === 'string' && r[k].length <= 300),
      ),
  ) &&
  v.reduce((n, r) => n + r.text.length, 0) <= MAX_READS_TEXT;

// Built-in voices. OpenAI recommends marin or cedar; Gemini's are prebuilt.
// OpenAI's last day of speech from text (its deprecations page, 2026-12-29).
const OPENAI_TTS_END = Date.UTC(2027, 0, 6);
const OPENAI_VOICES = [
  'marin',
  'cedar',
  'alloy',
  'ash',
  'ballad',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
  'verse',
];
const GEMINI_VOICES = [
  'Kore',
  'Puck',
  'Zephyr',
  'Charon',
  'Fenrir',
  'Leda',
  'Orus',
  'Aoede',
  'Callirrhoe',
  'Autonoe',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Erinome',
  'Algenib',
  'Rasalgethi',
  'Laomedeia',
  'Achernar',
  'Alnilam',
  'Schedar',
  'Gacrux',
  'Pulcherrima',
  'Achird',
  'Zubenelgenubi',
  'Vindemiatrix',
  'Sadachbia',
  'Sadaltager',
  'Sulafat',
];
// ElevenLabs' voices: the Voice Library's most used and trending English
// voices (elevenlabs.io/app/voice-library). Library voices need no adding to
// the account, and none of these has a custom rate. Hope (upbeat and clear)
// reads by default, on v4, the default model. A voice of your own works by
// its id (voicePattern).
//
// A voice with `models` reads only on those: picked on another model, the
// node moves to the first.
const ELEVEN_VOICES = [
  {
    id: 'auq43ws1oslv0tO4BDa7',
    name: 'Adam Stone',
    about: 'Smooth and relaxed · British',
  },
  {
    id: 'UgBBYS2sOqTuMpoF3BR0',
    name: 'Mark',
    about: 'Natural conversations · American',
  },
  {
    id: 'NOpBlnGInO9m6vDvFkFC',
    name: 'Spuds Oxley',
    about: 'Grandpa · American',
  },
  {
    id: 'IRHApOXLvnW57QJPQH2P',
    name: 'Adam',
    about: 'Dark and tough · American',
  },
  {
    id: 'EkK5I93UQWFDigLMpZcX',
    name: 'James',
    about: 'Husky, engaging and bold · American',
  },
  {
    id: 'uju3wxzG5OhpWcoi3SMy',
    name: 'Michael C. Vincent',
    about: 'Confident and expressive · American',
  },
  {
    id: 'tnSpp4vdxKPjI9w0GnoV',
    name: 'Hope',
    about: 'Upbeat and clear · American',
  },
  {
    id: '56AoDkrOh6qfVPDXZ7Pt',
    name: 'Cassidy',
    about: 'Crisp, direct and clear · American',
  },
  {
    id: 'kPzsL2i3teMYv0FxEYQ6',
    name: 'Brittney',
    about: 'Social media, fun and youthful · American',
  },
  {
    id: 'Z3R5wn05IrDiVCyEkUrK',
    name: 'Arabella',
    about: 'Mysterious and emotive · American',
  },
  {
    id: 'lxYfHSkYm1EzQzGhdbfc',
    name: 'Jessica Anne Bogart',
    about: 'Voiceover professional · American',
  },
  {
    id: 'Gfpl8Yo74Is0W6cPUWWT',
    name: 'Max',
    about: 'eLearning and documentary · American',
  },
  {
    id: 'Dslrhjl3ZpzrctukrQSN',
    name: 'Hey Its Brad',
    about: 'Clear documentary narrator · American',
  },
  {
    id: 'q0IMILNRPxOgtBTS4taI',
    name: 'Drew',
    about: 'Casual, curious and fun · American',
  },
  {
    id: 'dfeOmy6Uay63tNhyO99j',
    name: 'Kristen',
    about: 'Natural, upbeat and focused · American',
  },
];
const ELEVEN_VOICE = 'tnSpp4vdxKPjI9w0GnoV';
// HeyGen's voices for its talking photos (GET /v3/voices): twelve of its
// public English voices picked for talking to camera. Joanna (warm and
// conversational) reads by default.
const HEYGEN_VOICES = [
  {
    id: '776f9d2ff401499a8f1f2bcb4ca46004',
    name: 'Joanna',
    about: 'Warm and conversational',
  },
  {
    id: 'eae6fca42aae4b78b992533e96ab43c9',
    name: 'Craig',
    about: 'Warm and approachable',
  },
  {
    id: '1d9e45674c7b487fa61ff0cbaed0d1d4',
    name: 'Tori',
    about: 'Warm and engaging',
  },
  {
    id: 'c30ecab014cb4a8d816d07f6b2b625c8',
    name: 'Brodie',
    about: 'Breezy and genuine',
  },
  {
    id: '4845602c87bc4a3892908ec0c49f509c',
    name: 'Henrietta',
    about: 'Clear and engaging',
  },
  {
    id: '2a50d70e96ff44518780c5d150127cce',
    name: 'Liam',
    about: 'Bright and warm',
  },
  {
    id: 'c5e71f9038a2419d9d43c7132c31fe49',
    name: 'Jennifer',
    about: 'Smooth and warm',
  },
  {
    id: '67a1aebae3dd45ebb41eb7cb2c16f4f4',
    name: 'Toby',
    about: 'Upbeat and charismatic',
  },
  {
    id: '9cc364c4dadc444b87b4230e1923b151',
    name: 'Keeva',
    about: 'Bright and sparky',
  },
  {
    id: 'bd24de5f981543f1a03dfbee6d4db375',
    name: 'Callan',
    about: 'Bright and articulate',
  },
  {
    id: 'f3318f83c10547dba19f61533d80e258',
    name: 'Antonia',
    about: 'Calm and articulate',
  },
  {
    id: '0e9125f141ad4c94a79fbed1db8160ee',
    name: 'Gordon',
    about: 'Wise and reassuring',
  },
];
const HEYGEN_VOICE = '776f9d2ff401499a8f1f2bcb4ca46004';
// The prompt a talking photo runs with when a sound wired into it is what
// the person says and nothing's written: the run's name, never read aloud.
export const SOUND_PROMPT = 'Speaks the wired sound';
// xAI's built-in voices (GET /v1/tts/voices, 2026-10-10), Eve its default.
// Voice IDs are case-insensitive, so the names are the IDs.
const GROK_VOICES = [
  'Eve',
  'Ara',
  'Rex',
  'Sal',
  'Leo',
  'Altair',
  'Atlas',
  'Aurora',
  'Carina',
  'Castor',
  'Celeste',
  'Cosmo',
  'Helios',
  'Helix',
  'Iris',
  'Kepler',
  'Liora',
  'Lumen',
  'Luna',
  'Lux',
  'Naksh',
  'Orion',
  'Perseus',
  'Rigel',
  'Sirius',
  'Ursa',
  'Zagan',
  'Zenith',
];

export const MODELS = {
  image: [
    // OpenAI's GPT Image 2.6 (2026-11): Flare for fast rounds, Sunburst for
    // detailed work. The same Image API requests as 2.5 (sizes in steps of
    // 16 up to 3840 a side, low to high quality, WebP, transparency, masks)
    // at the same token prices, but more tokens at low (GPT_IMAGE_26); its
    // GIF and SVG output isn't offered yet. The picture editors, transparent
    // pictures and agents start on these two since 29 Dec 2026, 2.5's before.
    {
      ...GPT_IMAGE_26,
      id: 'gpt-image-2.6-flare',
      name: 'GPT Image 2.6 Flare',
      by: 'OpenAI · fast, four variants, transparent PNGs',
      endpoint: 'openai/gpt-image-2.6-flare',
      defaults: { ar: '4:3', res: '2k', quality: 'medium', n: 4 },
    },
    {
      ...GPT_IMAGE_26,
      id: 'gpt-image-2.6-sunburst',
      name: 'GPT Image 2.6 Sunburst',
      by: 'OpenAI · detailed work, precise edits',
      endpoint: 'openai/gpt-image-2.6-sunburst',
      defaults: { ar: '4:3', res: '2k', quality: 'medium', n: 1 },
    },
    {
      id: 'ideogram-4.5',
      name: 'Ideogram 4.5',
      by: 'Ideogram · type, layout and edits',
      provider: 'ideogram',
      endpoint: 'ideogram/ideogram-4-5',
      ar: IMAGE_AR,
      res: ['1k', '2k'],
      quality: ['low', 'medium', 'high'],
      n: [1, 2, 4],
      defaults: { ar: '4:3', res: '2k', quality: 'medium', n: 1 },
      // The first image is edited; the rest guide it.
      images: 5,
    },
    // Nano Banana 3 (Google, GA 8 Dec 2026), the same Interactions request
    // as 2.1 at the same token prices (NANO_BANANA_USD): every ratio from
    // 1:4 to 4:1, 1K to 4K, Minimal/Medium/High thinking, 14 references,
    // and, unlike 2.1, a transparent PNG when asked (server/google.js).
    // Its 8K output, masks and upscaling aren't offered yet. The default
    // image model (DEFAULTS). The 3D repaint and gear tools still draw on
    // 2.1 (below, retired), as they were tuned on it.
    {
      id: 'nano-banana-3.0',
      name: 'Nano Banana 3.0',
      by: 'Google · newest, plans first, transparent PNGs',
      provider: 'google',
      endpoint: 'google/gemini-nano-banana-3',
      version: 'gemini-nano-banana-3',
      ar: [...IMAGE_AR, '4:5', '5:4', '21:9', '4:1', '1:4'],
      res: ['1k', '2k', '4k'],
      effort: ['minimal', 'medium', 'high'],
      n: [1, 2, 4],
      defaults: { ar: '4:3', res: '2k', effort: 'medium', n: 1 },
      images: 14,
      transparent: true,
    },
    // Microsoft AI's, through OpenRouter's Image API (which relays to
    // Microsoft's Azure deployment, `route`). One PNG a request, at most
    // 1536 × 1536 pixels' worth (MAI_MAX_PX); OpenRouter takes a ratio but
    // no size, so there's no resolution to pick. Up to five reference
    // images, the first the one an edit changes. Each answers only when
    // done, so they run in the background.
    {
      id: 'mai-image-2.6',
      name: 'MAI-Image-2.6',
      by: 'Microsoft AI · text, portraits, precise edits',
      provider: 'openrouter',
      endpoint: 'microsoft/mai-image-2.6',
      version: 'microsoft/mai-image-2.6',
      route: ['azure'],
      ar: IMAGE_AR,
      defaults: { ar: '4:3' },
      images: 5,
    },
    {
      id: 'mai-image-2.6-flash',
      name: 'MAI-Image-2.6 Flash',
      by: 'Microsoft AI · fast, low cost',
      provider: 'openrouter',
      endpoint: 'microsoft/mai-image-2.6-flash',
      version: 'microsoft/mai-image-2.6-flash',
      route: ['azure'],
      ar: IMAGE_AR,
      defaults: { ar: '4:3' },
      images: 5,
    },
    {
      // Not a generator: doubles a connected image. Offered by the Upscale
      // button and on image nodes fed by an image.
      id: 'magnific-upscale',
      name: 'Magnific Upscale ×2',
      by: 'Magnific · doubles resolution',
      provider: 'magnific',
      endpoint: 'magnific/image-upscaler',
      upscale: true,
      defaults: {},
      images: 1,
    },
    {
      // The same doubling on Magnific's Precision V2, which takes no prompt
      // and, as set in server/magnific.js, keeps faces as they are.
      id: 'magnific-upscale-faithful',
      name: 'Magnific Upscale ×2, faithful',
      by: 'Magnific · doubles resolution, keeps faces and detail',
      provider: 'magnific',
      endpoint: 'magnific/image-upscaler-precision-v2',
      upscale: true,
      faithful: true,
      defaults: {},
      images: 1,
    },
    ...CUTOUTS,
    LAYERS_MODEL,
    // ByteDance's own API, BytePlus ModelArk. One image per request, answered
    // only when done, so they run in the background; sizes are
    // its 1K, 1.5K and 2K presets for each ratio (SEEDREAM_SIZES).
    {
      id: 'seedream-5-pro',
      name: 'Seedream 5.0 Pro',
      by: 'ByteDance',
      provider: 'byteplus',
      endpoint: 'byteplus/seedream-5-0-pro',
      version: 'dola-seedream-5-0-pro-260628',
      ar: [...IMAGE_AR, '21:9'],
      res: ['1k', '1.5k', '2k'],
      defaults: { ar: '4:3', res: '2k' },
      images: 10,
    },
    {
      id: 'seedream-5-flash',
      name: 'Seedream 5.0 Flash',
      by: 'ByteDance · fast, low cost',
      provider: 'byteplus',
      endpoint: 'byteplus/seedream-5-0-flash',
      version: 'dola-seedream-5-0-flash-260915',
      ar: [...IMAGE_AR, '21:9'],
      res: ['1k', '1.5k', '2k'],
      defaults: { ar: '4:3', res: '2k' },
      images: 10,
    },
    // Seedream 5.5 (ByteDance), on BytePlus ModelArk. BytePlus draws one image per request, from the prompt or
    // from up to ten images it edits and combines, on transparency when
    // asked, so ×2 and ×4 are that many requests at once (seedreamRun).
    {
      id: 'seedream-5.5',
      name: 'Seedream 5.5',
      by: 'ByteDance · edits, transparent PNGs',
      provider: 'byteplus',
      endpoint: 'byteplus/seedream-5-5',
      version: 'dola-seedream-5-5-261028',
      ar: [...IMAGE_AR, '21:9'],
      res: ['1k', '1.5k', '2k'],
      n: [1, 2, 4],
      defaults: { ar: '4:3', res: '2k', n: 1 },
      images: 10,
      transparent: true,
    },
    {
      // Black Forest Labs' API (BFL_API_KEY), polled like video. Up to ten
      // images, which the prompt edits or combines. Its 768sq draft size
      // and 1.5k (which BFL's price list doesn't give) aren't offered.
      id: 'flux-3-image',
      name: 'FLUX 3 Image',
      by: 'Black Forest Labs · edits, up to 4K',
      provider: 'bfl',
      endpoint: 'bfl/flux-3-image',
      ar: [...IMAGE_AR, '4:5', '5:4', '21:9'],
      res: ['1k', '2k', '4k'],
      defaults: { ar: '4:3', res: '2k' },
      images: 10,
    },
    {
      // Meta's Model API (META_API_KEY), one flat price an image whatever it
      // does first: it may search the web for references and facts, and lay
      // out charts in code, before it draws. It answers only when done, so
      // it runs in the background. It draws at its own resolution
      // (the ratio is all it takes of a size), and Effort is its reasoning
      // strength: high refines over several passes, low draws once.
      id: 'muse-image-2.0',
      name: 'Muse Image 2',
      by: 'Meta · edits, up to 10 references',
      provider: 'meta',
      endpoint: 'meta/muse-image-2.0',
      version: 'muse-image-2.0',
      ar: [...IMAGE_AR, '4:5', '5:4', '21:9'],
      effort: ['low', 'high'],
      n: [1, 2, 4],
      defaults: { ar: '4:3', effort: 'high', n: 1 },
      images: 10,
    },
    {
      id: 'grok-imagine-2',
      name: 'Grok Imagine 2.0',
      by: 'xAI',
      endpoint: 'xai/grok-imagine-image-2.0',
      ar: IMAGE_AR,
      res: ['1k', '2k'],
      defaults: { ar: '4:3', res: '2k' },
      images: 8,
    },
    {
      id: 'soul-2',
      name: 'Soul 2',
      by: 'Higgsfield',
      endpoint: 'higgsfield-ai/soul/v2/standard',
      ar: IMAGE_AR,
      res: ['720p', '1080p'],
      defaults: { ar: '4:3', res: '1080p' },
      images: 0,
    },
    {
      // Higgsfield. Alibaba's Qwen Image 3, at 1K or 2K; with images it
      // edits (up to three, in order). Higgsfield doesn't name the tier, but
      // its price is Alibaba's list price for qwen-image-3.0-pro.
      id: 'qwen-image-3',
      name: 'Qwen Image 3',
      by: 'Alibaba · text in English and Chinese, edits',
      endpoint: 'alibaba/qwen-image-3/text-to-image',
      ar: [...IMAGE_AR, '21:9'],
      res: ['1k', '2k'],
      defaults: { ar: '4:3', res: '2k' },
      images: 3,
    },
    // The image models a newer one has followed (`retired`, as in `code`).
    {
      // Meta's Model API (META_API_KEY), one flat price an image whatever it
      // does first: it may search the web for references and facts, and lay
      // out charts in code, before it draws. It answers only when done, so
      // it runs in the background function. It draws at its own resolution
      // (the ratio is all it takes of a size), and Effort is its reasoning
      // strength: high refines over several passes, low draws once.
      id: 'muse-image-1.0',
      retired: 'muse-image-2.0',
      name: 'Muse Image',
      by: 'Meta · edits, looks things up',
      provider: 'meta',
      endpoint: 'meta/muse-image-1.0',
      version: 'muse-image-1.0',
      ar: [...IMAGE_AR, '4:5', '5:4', '21:9'],
      effort: ['low', 'high'],
      n: [1, 2, 4],
      defaults: { ar: '4:3', effort: 'high', n: 1 },
      images: 10,
    },
    {
      ...GPT_IMAGE,
      id: 'gpt-image-2.5-flare',
      retired: 'gpt-image-2.6-flare',
      name: 'GPT Image 2.5 Flare',
      by: 'OpenAI · fast, four variants, transparent PNGs',
      endpoint: 'openai/gpt-image-2.5-flare',
      defaults: { ar: '4:3', res: '2k', quality: 'medium', n: 4 },
    },
    {
      ...GPT_IMAGE,
      id: 'gpt-image-2.5-sunburst',
      retired: 'gpt-image-2.6-sunburst',
      name: 'GPT Image 2.5 Sunburst',
      by: 'OpenAI · precise edits',
      endpoint: 'openai/gpt-image-2.5-sunburst',
      defaults: { ar: '4:3', res: '2k', quality: 'medium', n: 1 },
    },
    {
      // Google's Gemini API, one image a call (variants run side by side).
      // It always thinks before it draws; Effort sets how long. It also
      // makes 1:8 and 8:1, left out: a node that shape would be too tall.
      id: 'nano-banana-2.1',
      retired: 'nano-banana-3.0',
      name: 'Nano Banana 2.1',
      by: 'Google · plans before it draws',
      provider: 'google',
      endpoint: 'google/gemini-nano-banana-2.1',
      version: 'gemini-nano-banana-2.1',
      ar: [...IMAGE_AR, '4:5', '5:4', '21:9', '4:1', '1:4'],
      res: ['1k', '2k', '4k'],
      effort: ['minimal', 'medium', 'high'],
      n: [1, 2, 4],
      defaults: { ar: '4:3', res: '2k', effort: 'medium', n: 1 },
      images: 14,
    },
  ],
  video: [
    {
      // xAI's own API. Stored as grok/… so it never matches Higgsfield's xai/… paths.
      id: 'grok-imagine-video',
      name: 'Grok Imagine Video 1.5',
      by: 'xAI · with audio',
      provider: 'xai',
      endpoint: 'grok/grok-imagine-video-1.5',
      version: 'grok-imagine-video-1.5',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'],
      res: ['480p', '720p', '1080p'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 7,
      videos: 0,
    },
    {
      // xAI's distilled 1.5: a quarter of the price. xAI documents 1080p and
      // reference images for full 1.5 only, so Lite takes 480p or 720p and
      // one image, as the first frame.
      id: 'grok-imagine-video-lite',
      name: 'Grok Imagine Video 1.5 Lite',
      by: 'xAI · faster, lower cost',
      provider: 'xai',
      endpoint: 'grok/grok-imagine-video-1.5-lite',
      version: 'grok-imagine-video-1.5-lite',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'],
      res: ['480p', '720p'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 1,
      videos: 0,
    },
    {
      // Meta's video API accepts any whole number of seconds from 4 to 30.
      id: 'muse-video-2.0',
      name: 'Muse Video 2',
      by: 'Meta · up to 30 s, with sound',
      provider: 'meta',
      endpoint: 'meta/muse-video-2.0',
      version: 'muse-video-2.0',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['720p'],
      dur: Array.from({ length: 27 }, (_, i) => i + 4),
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 20,
      videos: 5,
      audios: 5,
      // Sounds guide the scene. A talking photo instead speaks its input.
      audioPrompt: 'Create a scene that matches the sound in @Audio1.',
    },
    {
      // Black Forest Labs' API (BFL_API_KEY): the clip and its sound in one
      // generation, 5–20 s. 1080p, 2K and 4K are the same take finished by
      // BFL's upsampler. One image is the first frame, pixel for pixel (the
      // clip follows its shape). Polled; it settles on the cost BFL reports.
      id: 'flux-3-video',
      name: 'FLUX 3 Video',
      by: 'Black Forest Labs · with sound, up to 4K',
      provider: 'bfl',
      endpoint: 'bfl/flux-3-video',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['720p', '1080p', '2k', '4k'],
      dur: [5, 8, 10, 15, 20],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 1,
      videos: 0,
    },
    {
      // ByteDance's own API, BytePlus ModelArk, at about half Higgsfield's
      // price: 480p to 1080p, 4–15 s, with audio. BytePlus also makes 4K,
      // one task at a time per account, which Fil doesn't offer. Stored as
      // byteplus/… (runs made on Higgsfield keep their
      // bytedance/seedance-2.0/… routes).
      id: 'seedance-2',
      name: 'Seedance 2.0',
      by: 'ByteDance',
      provider: 'byteplus',
      endpoint: 'byteplus/dreamina-seedance-2-0',
      version: 'dreamina-seedance-2-0-260128',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['480p', '720p', '1080p'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 9,
      // (BytePlus reads clips only from the web, and yours are on this computer.)
      videos: 0,
    },
    {
      // Google's Gemini API: one call returns the clip, with sound. 1.2 since
      // December 10, 2026, when Google moved 1.1's requests to it. Clips run
      // 3–15 s, as long as asked (its own default is 10 s, which nodes from
      // before the length could be picked keep). Past 10 s a clip can
      // outgrow the 4 MB Google sends back inline, so those aren't offered.
      id: 'gemini-omni-flash',
      name: 'Gemini Omni 1.2 Flash',
      by: 'Google · with sound, up to 10 s',
      provider: 'google',
      endpoint: 'google/gemini-omni-1.2-flash',
      version: 'gemini-omni-1.2-flash',
      ar: ['16:9', '9:16'],
      res: ['720p'],
      dur: [5, 8, 10],
      defaults: { ar: '16:9', res: '720p', dur: 10 },
      // One image is the first frame.
      images: 1,
      videos: 0,
    },
    {
      // ByteDance's own API, BytePlus ModelArk, at half Higgsfield's price;
      // up to 30 s, always with generated audio. Stored as byteplus/… (runs
      // made on Higgsfield keep their bytedance/… routes).
      id: 'seedance-2.5',
      name: 'Seedance 2.5',
      by: 'ByteDance · up to 30 s, with audio',
      provider: 'byteplus',
      endpoint: 'byteplus/dreamina-seedance-2-5',
      version: 'dreamina-seedance-2-5-260628',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['480p', '720p', '1080p'],
      dur: [5, 8, 10, 15, 20, 30],
      // Draft mode (BytePlus's `draft`): a 480p preview, at 480p's price,
      // to check the shot; a finished draft is then made final at 1080p
      // from its task (seedanceFinalRequest), the same take, sharper.
      draft: ['off', 'on'],
      defaults: { ar: '16:9', res: '720p', dur: 5, draft: 'off' },
      images: 9,
      videos: 0,
    },
    {
      // BytePlus ModelArk: the small, low-cost model of the 2.0 series, at
      // 480p or 720p, 4–15 s, with audio; 2.0's sizes.
      id: 'seedance-2-mini',
      name: 'Seedance 2.0 Mini',
      by: 'ByteDance · fast, low cost, with audio',
      provider: 'byteplus',
      endpoint: 'byteplus/dreamina-seedance-2-0-mini',
      version: 'dreamina-seedance-2-0-mini-260615',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['480p', '720p'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 9,
      videos: 0,
    },
    {
      // BytePlus ModelArk: the 2.0 series' faster model, between 2.0 and
      // Mini in quality and price. Like Mini: 480p or 720p, 4–15 s, with
      // audio, at 2.0's sizes.
      id: 'seedance-2-fast',
      name: 'Seedance 2.0 Fast',
      by: 'ByteDance · faster, with audio',
      provider: 'byteplus',
      endpoint: 'byteplus/dreamina-seedance-2-0-fast',
      version: 'dreamina-seedance-2-0-fast-260128',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['480p', '720p'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 9,
      videos: 0,
    },
    {
      // Higgsfield. No resolution option: Kling picks it. Sound is on:
      // Higgsfield takes `sound: "off"`, but its price list doesn't say
      // what that costs (Kling 3.0 below is silent for less). Kling 3.0 is the same model with more choices and Kling
      // 4.0 is on Higgsfield, so `retired` leaves it out of every menu,
      // list and fallback; a node or agent already on it still
      // finds it by id and runs it. `retired` names the model a composer
      // last on it starts on instead.
      id: 'kling-3-pro',
      retired: 'kling-3.0',
      name: 'Kling 3.0 Pro',
      by: 'Kling · with sound',
      endpoint: 'kling-video/v3.0/pro/text-to-video',
      ar: ['16:9', '9:16', '1:1'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', dur: 5 },
      // One image is the first frame; Kling takes no other references.
      images: 1,
      videos: 0,
    },
    {
      // Kling's own API, with native sound or none (a third cheaper below
      // 4K) and a choice of resolution up to 4K. Stored as kling/… so it
      // never matches Higgsfield's kling-video/… routes. Text, or one image
      // as the first frame (the clip takes its shape).
      id: 'kling-3.0',
      name: 'Kling 3.0',
      by: 'Kling · with sound, up to 4K',
      provider: 'kling',
      endpoint: 'kling/kling-3.0',
      version: 'kling-3.0',
      ar: ['16:9', '9:16', '1:1'],
      res: ['720p', '1080p', '4k'],
      dur: [5, 8, 10, 15],
      sound: ['on', 'off'],
      defaults: { ar: '16:9', res: '1080p', dur: 5, sound: 'on' },
      images: 1,
      videos: 0,
      maxPrompt: 3072,
    },
    {
      // Higgsfield (Kling's own API keeps 4.0 to early access, and its
      // resource packages don't cover it). Always with sound, 3–30 s at
      // 720p or 1080p, on the same three routes as Wan 3.0: text, one image
      // as the first frame (the clip takes its shape), or references.
      id: 'kling-4.0',
      name: 'Kling 4.0',
      by: 'Kling · up to 30 s, with sound',
      endpoint: 'kling-video/v4.0/text-to-video',
      ar: ['16:9', '9:16', '1:1', '21:9'],
      res: ['720p', '1080p'],
      dur: [3, 5, 8, 10, 15, 20, 30],
      defaults: { ar: '16:9', res: '1080p', dur: 5 },
      images: 10,
      videos: 3,
    },
    {
      // Higgsfield. MiniMax H3 (Hailuo-03) renders at 2K only.
      id: 'minimax-h3',
      name: 'MiniMax H3',
      by: 'MiniMax · Hailuo 03, 2K',
      endpoint: 'minimax/h3/text-to-video',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['2k'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '2k', dur: 5 },
      images: 9,
      videos: 3,
    },
    {
      // MiniMax's own API: H3 post-trained by fal for speed, at 480P or
      // 768P. Stored as hailuo/… so it never matches Higgsfield's minimax/…
      // routes. Text, one image as the first frame, or references.
      id: 'minimax-h3-max',
      name: 'MiniMax H3 Max',
      by: 'MiniMax · faster, 768p',
      provider: 'minimax',
      endpoint: 'hailuo/minimax-h3-max',
      version: 'MiniMax-H3-Max',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
      res: ['480p', '768p'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '768p', dur: 5 },
      images: 9,
      videos: 3,
    },
    {
      // Higgsfield. Alibaba's Wan 3.0, with sound: up to 30 s at 480p to
      // 1080p. Text, one image as the first frame (the clip takes its
      // shape), or references: up to ten images and five videos (30 s in
      // all).
      id: 'wan-3.0',
      name: 'Wan 3.0',
      by: 'Alibaba · up to 30 s, with audio',
      endpoint: 'alibaba/wan-3.0/text-to-video',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4'],
      res: ['480p', '720p', '1080p'],
      dur: [5, 8, 10, 15, 20, 30],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 10,
      videos: 5,
    },
    {
      // Higgsfield. Wan 3.0's fast mode: the same settings and routes,
      // finished sooner, at a higher price.
      id: 'wan-3.0-prime',
      name: 'Wan 3.0 Prime',
      by: 'Alibaba · faster, up to 30 s, with audio',
      endpoint: 'alibaba/wan-3.0-prime/text-to-video',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4'],
      res: ['480p', '720p', '1080p'],
      dur: [5, 8, 10, 15, 20, 30],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 10,
      videos: 5,
    },
    {
      // Higgsfield. Alibaba's HappyHorse 1.1 at 720p or 1080p, 3–15 s. Text,
      // one image as the first frame, or up to nine reference images
      // (Alibaba's limit); neither image route takes a ratio, so the clip
      // follows the images.
      id: 'happy-horse-1.1',
      name: 'HappyHorse 1.1',
      by: 'Alibaba · up to 1080p and 15 s',
      endpoint: 'alibaba/happy-horse/v1.1/text-to-video',
      ar: ['16:9', '9:16', '1:1', '4:3', '3:4'],
      res: ['720p', '1080p'],
      dur: [5, 8, 10, 15],
      defaults: { ar: '16:9', res: '720p', dur: 5 },
      images: 9,
      videos: 0,
    },
    {
      // HeyGen's Avatar IV on HeyGen's API (server/heygen.js): the person in
      // one photo says the prompt, word for word, in a HeyGen voice, with
      // lip-sync. The clip is as long as the words take, so it has no
      // length to pick and is priced by the characters read (creditsFor),
      // settling on the real length. `avatar`: the prompt is a script,
      // so a run is never reviewed or rewritten, a photo with no words is
      // never given a stock prompt, and it falls back to, and stands in
      // for, no other video model (runFailures.js roleOf). A sound wired in
      // (a voiceover, a recording) is what the person says instead: the
      // video lip-syncs it, as long as it runs, and the prompt and voice go
      // unused.
      id: 'heygen-avatar-iv',
      name: 'HeyGen Avatar IV',
      by: 'HeyGen · a photo of a person says your words',
      provider: 'heygen',
      endpoint: 'heygen/avatar-iv',
      avatar: true,
      ar: ['16:9', '9:16', '1:1', '4:5', '5:4'],
      res: ['720p', '1080p'],
      voiceList: HEYGEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{8,64}$/,
      defaults: { ar: '16:9', res: '1080p', voice: HEYGEN_VOICE },
      // The photo it brings to life; it makes nothing from words alone.
      images: 1,
      videos: 0,
      // The sound it says, in place of the prompt read in a voice.
      audios: 1,
    },
    {
      // HeyGen's Avatar V, its newest engine, on HeyGen's API
      // (server/heygen.js): a talking photo just as Avatar IV's is, with
      // the same voices, shapes and sound, and the same rules as an
      // `avatar`. Avatar V renders only HeyGen's own avatars, never a bare
      // photo, so a run makes the photo a photo avatar first and asks for
      // the video once that's ready (`engine`, HeyGen's name for it). It
      // costs more a second (HEYGEN_SECOND_USD).
      id: 'heygen-avatar-v',
      name: 'HeyGen Avatar V',
      by: 'HeyGen · a photo of a person says your words, on Avatar V',
      provider: 'heygen',
      endpoint: 'heygen/avatar-v',
      engine: 'avatar_v',
      avatar: true,
      ar: ['16:9', '9:16', '1:1', '4:5', '5:4'],
      res: ['720p', '1080p'],
      voiceList: HEYGEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{8,64}$/,
      defaults: { ar: '16:9', res: '1080p', voice: HEYGEN_VOICE },
      images: 1,
      videos: 0,
      audios: 1,
    },
    {
      // HeyGen's Avatar 6, its newest avatar model
      // (developers.heygen.com/docs/models/avatar-6, 2026-11-18), as an
      // engine on HeyGen's API (server/heygen.js): a talking photo just as
      // Avatar V's is, the photo made a photo avatar first (HeyGen's photo
      // avatars list this engine) and the video asked for once that's
      // ready, with the same voices, shapes and sound and the same rules as
      // an `avatar`. It renders at 1080p or 2K, never 720p, and a second
      // costs more at 2K (HEYGEN_SECOND_USD).
      id: 'heygen-avatar-6',
      name: 'HeyGen Avatar 6',
      by: 'HeyGen · a photo of a person says your words, on Avatar 6',
      provider: 'heygen',
      endpoint: 'heygen/avatar-6',
      engine: 'heygen-avatar-6',
      avatar: true,
      ar: ['16:9', '9:16', '1:1', '4:5', '5:4'],
      res: ['1080p', '2k'],
      voiceList: HEYGEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{8,64}$/,
      defaults: { ar: '16:9', res: '1080p', voice: HEYGEN_VOICE },
      images: 1,
      videos: 0,
      audios: 1,
    },
    {
      // Avatar 6 Turbo: the same model's cheaper variant, taking the same
      // request on its own engine, at about half the price a second.
      id: 'heygen-avatar-6-turbo',
      name: 'HeyGen Avatar 6 Turbo',
      by: 'HeyGen · a photo of a person says your words, on Avatar 6, for less',
      provider: 'heygen',
      endpoint: 'heygen/avatar-6-turbo',
      engine: 'heygen-avatar-6-turbo',
      avatar: true,
      ar: ['16:9', '9:16', '1:1', '4:5', '5:4'],
      res: ['1080p', '2k'],
      voiceList: HEYGEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{8,64}$/,
      defaults: { ar: '16:9', res: '1080p', voice: HEYGEN_VOICE },
      images: 1,
      videos: 0,
      audios: 1,
    },
  ],
  '3d': [
    {
      id: 'tripo-3.1',
      name: 'Tripo 3.1',
      by: 'Tripo · textured GLB',
      provider: 'tripo',
      endpoint: 'tripo/v3.1-20260211',
      version: 'v3.1-20260211',
      // Texture quality; shown as the resolution option. Detailed (HD) is
      // what keeps faces sharp; Ultra is that texture on Tripo's finest
      // geometry (its Ultra mode), for faces and hair that hold up close.
      res: ['standard', 'detailed', 'ultra'],
      rigging: RIGGING,
      defaults: { res: 'detailed', rigging: 'off' },
      images: 1,
      maxPrompt: 1024,
    },
    // Tripo's flagship, out on its API December 8, 2026: finer thin parts and
    // recesses than 3.1, for more. Text and a picture cost the same.
    {
      id: 'tripo-3.5',
      name: 'Tripo 3.5',
      by: 'Tripo · finest detail',
      provider: 'tripo',
      endpoint: 'tripo/v3.5-20261108',
      version: 'v3.5-20261108',
      res: ['standard', 'detailed', 'ultra'],
      rigging: RIGGING,
      defaults: { res: 'detailed', rigging: 'off' },
      images: 1,
      maxPrompt: 1024,
    },
    // Tripo switched 2.5 off on December 1, 2026. `runsAs`: a node still on
    // it runs on 3.1 at Standard, which costs the same, and its result says
    // 3.1. It stays here so what it made keeps its name.
    {
      id: 'tripo-2.5',
      retired: 'tripo-3.1',
      runsAs: { model: 'tripo-3.1', set: { res: 'standard' } },
      name: 'Tripo 2.5',
      by: 'Tripo · retired, runs on 3.1',
      provider: 'tripo',
      endpoint: 'tripo/v2.5-20250123',
      rigging: RIGGING,
      defaults: { rigging: 'off' },
      images: 1,
      maxPrompt: 1024,
    },
    // Meshy (docs.meshy.ai). A prompt makes an untextured draft that a second
    // task textures; one to four images make a textured model directly.
    // Tripo Rig and Animate below can rig its models too.
    {
      // Meshy's newest (December 4, 2026): 7.1's requests and prices.
      id: 'meshy-7.5',
      name: 'Meshy 7.5',
      by: 'Meshy · textured GLB, PBR',
      provider: 'meshy',
      endpoint: 'meshy/meshy-7.5',
      version: 'meshy-7.5',
      // Texture size; shown as the resolution option.
      res: ['2k', '4k'],
      defaults: { res: '2k' },
      images: 4,
      maxPrompt: 800,
    },
    {
      id: 'meshy-7.1',
      retired: 'meshy-7.5',
      name: 'Meshy 7.1',
      by: 'Meshy · textured GLB, PBR',
      provider: 'meshy',
      endpoint: 'meshy/meshy-7.1',
      version: 'meshy-7.1',
      // Texture size; shown as the resolution option.
      res: ['2k', '4k'],
      defaults: { res: '2k' },
      images: 4,
      maxPrompt: 800,
    },
    {
      id: 'meshy-6-lite',
      name: 'Meshy 6 Lite',
      by: 'Meshy · faster, lower cost',
      provider: 'meshy',
      endpoint: 'meshy/meshy-6-lite',
      version: 'meshy-6-lite',
      defaults: {},
      images: 4,
      maxPrompt: 800,
    },
    // These take one existing 3D model. Rig adds a skeleton; Animate bakes
    // preset motions onto it (rigging it first unless Tripo already has).
    {
      id: 'tripo-rig',
      name: 'Tripo Rig',
      by: 'Tripo · adds a skeleton',
      provider: 'tripo',
      endpoint: 'tripo/rig',
      post: 'rig',
      defaults: {},
      models: 1,
    },
    {
      id: 'tripo-animate',
      name: 'Tripo Animate',
      by: 'Tripo · preset motions',
      provider: 'tripo',
      endpoint: 'tripo/animate',
      post: 'animate',
      defaults: {},
      models: 1,
    },
    // Meshy's, for humanoid characters only. Rig adds a skeleton with a
    // walk and a run; Animate adds motions from Meshy's library (`actions`
    // at most), reusing a rig Meshy made of the model in the last three days.
    {
      id: 'meshy-rig',
      name: 'Meshy Rig',
      by: 'Meshy · humanoids, with walk and run',
      provider: 'meshy',
      endpoint: 'meshy/rig',
      post: 'rig',
      defaults: {},
      models: 1,
    },
    {
      id: 'meshy-animate',
      name: 'Meshy Animate',
      by: 'Meshy · 580+ motions, humanoids',
      provider: 'meshy',
      endpoint: 'meshy/animate',
      post: 'animate',
      actions: MAX_ACTIONS,
      defaults: {},
      models: 1,
    },
    // Tripo's tools, as the 3D editor runs them (src/backend/model3d/runs.js),
    // on the model wired in: each makes one file, which feeds the next node.
    // What they cost is TOOL_CREDITS; what the server sends, tripoTools.js.
    {
      id: 'tripo-split',
      name: 'Tripo Split',
      label: 'Split into parts',
      by: 'Tripo · one file, its parts named',
      provider: 'tripo',
      endpoint: 'tripo/split',
      post: 'split',
      defaults: {},
      models: 1,
    },
    {
      id: 'tripo-retexture',
      name: 'Tripo Retexture',
      label: 'Retexture',
      by: 'Tripo · new surfaces from words',
      provider: 'tripo',
      endpoint: 'tripo/texture',
      post: 'retexture',
      // It takes a prompt, as Tripo's texture model takes words.
      words: true,
      maxPrompt: 1000,
      defaults: {},
      models: 1,
    },
    {
      id: 'tripo-retopology',
      name: 'Tripo Retopology',
      label: 'Retopology',
      by: 'Tripo · a clean mesh, textures baked on',
      provider: 'tripo',
      endpoint: 'tripo/retopo',
      post: 'retopo',
      mesh: ['quad', 'tri'],
      faces: ['auto', '2000', '5000', '10000', '20000'],
      defaults: { mesh: 'quad', faces: 'auto' },
      models: 1,
    },
    {
      id: 'tripo-upscale',
      name: 'Tripo Upscale',
      label: 'Upscale textures',
      by: 'Tripo · HD or 8K Ultra, its look kept',
      provider: 'tripo',
      endpoint: 'tripo/upscale',
      post: 'upscale',
      texture: ['hd', 'ultra'],
      defaults: { texture: 'hd' },
      models: 1,
    },
    {
      id: 'tripo-fbx',
      name: 'Tripo FBX',
      label: 'Convert to FBX',
      by: 'Tripo · for Blender, Unity or Unreal',
      provider: 'tripo',
      endpoint: 'tripo/convert',
      post: 'fbx',
      mesh: ['keep', 'quad'],
      preset: ['blender', '3dsmax', 'mixamo', 'bake_scale'],
      defaults: { mesh: 'keep', preset: 'blender' },
      models: 1,
    },
    // The 3D agent as a step on a canvas: it changes a wired model by code
    // and checks it, in the asker's open tab (src/backend/model3d/agentRuns.js),
    // never through a provider. Its price is the most its replies may hold
    // all told, each settling at what it used.
    {
      id: AGENT_STEP_MODEL,
      name: '3D agent',
      label: '3D agent',
      by: 'Claude · by code, and it checks its work',
      provider: 'anthropic',
      endpoint: 'fil/3d-agent',
      post: 'agent',
      defaults: {},
      models: 1,
      images: 4,
      // It takes words, as a Retexture does.
      words: true,
      maxPrompt: 4000,
    },
  ],
  // Single-file HTML pages. Images are visual references; `codes` are earlier
  // pages to revise. `price` is USD per million input and output tokens, and
  // `maxOut` the most the model writes in one reply.
  code: [
    // Claude Opus and Sonnet 5.6 (21 Dec 2026) and Fable 5.2 (9 Nov 2026), on
    // the same requests as the models they follow. The ones before them are
    // kept, retired, at the end of the list.
    {
      id: 'claude-opus-5-6',
      name: 'Claude Opus 5.6',
      by: 'Anthropic',
      provider: 'anthropic',
      endpoint: 'anthropic/claude-opus-5-6',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 4, out: 20 },
    },
    {
      // Anthropic's most capable model, for the hardest pages (where Opus at
      // a higher effort still falls short). A hard page can take many
      // minutes.
      id: 'claude-fable-5-2',
      name: 'Claude Fable 5.2',
      by: 'Anthropic · most capable',
      provider: 'anthropic',
      endpoint: 'anthropic/claude-fable-5-2',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 8, out: 40 },
    },
    {
      id: 'claude-sonnet-5-6',
      name: 'Claude Sonnet 5.6',
      by: 'Anthropic · faster',
      provider: 'anthropic',
      endpoint: 'anthropic/claude-sonnet-5-6',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 2, out: 10 },
    },
    {
      // A prompt over 100,000 tokens costs five times as much (TOKEN_USD).
      // Anthropic has no fallback model for it, so a declined page fails.
      id: 'claude-haiku-5-5',
      name: 'Claude Haiku 5.5',
      by: 'Anthropic · fastest, cheapest',
      provider: 'anthropic',
      endpoint: 'anthropic/claude-haiku-5-5',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 0.1, out: 0.5 },
      fallback: false,
    },
    {
      // OpenAI's flagship. A prompt over 272,000 tokens costs twice as much,
      // and its cache writes cost more than plain input (TOKEN_USD).
      id: 'gpt-6.3-astra',
      name: 'GPT-6.3 Astra',
      by: 'OpenAI · most capable',
      provider: 'openai',
      endpoint: 'openai/gpt-6.3-astra',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 100000,
      price: { in: 8, out: 40 },
    },
    {
      id: 'gpt-6.2-sol',
      name: 'GPT-6.2 Sol',
      by: 'OpenAI · faster',
      provider: 'openai',
      endpoint: 'openai/gpt-6.2-sol',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 100000,
      price: { in: 2, out: 10 },
    },
    {
      // Google's flagship, on the Gemini API like Helium (geminiHtml), with
      // three thinking levels. It took Argon's place on December 15, 2026.
      id: 'gemini-4-carbon',
      name: 'Gemini 4 Carbon',
      by: 'Google · most capable',
      provider: 'google',
      endpoint: 'google/gemini-4-carbon',
      effort: ['low', 'medium', 'high'],
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 65536,
      price: { in: 4, out: 20 },
    },
    {
      // Google's fast model (December 18, 2026), streamed (server/code.js
      // geminiHtml). It thinks up to extra high.
      id: 'gemini-helium',
      name: 'Gemini Helium',
      by: 'Google · fast, low cost',
      provider: 'google',
      endpoint: 'google/gemini-helium',
      effort: ['low', 'medium', 'high', 'xhigh'],
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 65536,
      price: { in: 1.5, out: 7.5 },
    },
    // The rest are OpenAI-compatible chat completions on their makers' own
    // APIs, streamed (server/code.js chatHtml), with reference images sent
    // inline. Grok and MiniMax are stored as grok/… and hailuo/…, as their
    // videos are, so they never match Higgsfield's xai/… and minimax/… routes.
    {
      // Meta's Model API (META_API_KEY), standard tier: Meta doesn't train on
      // what it's sent (its cheaper -contributor models would, so they aren't
      // offered). Meta's most capable on the API (Muse Wonder Full is only in
      // its Muse Code plans), priced like Claude Opus 5.5. It thinks at
      // minimal to max (Fil asks low to max) and writes up to 131,072 tokens.
      id: 'muse-wonder-1.0',
      name: 'Muse Wonder 1.0',
      by: 'Meta · most capable',
      provider: 'meta',
      endpoint: 'meta/muse-wonder-1.0',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 131072,
      price: { in: 4, out: 20 },
    },
    {
      // Meta's standard tier too. It always thinks, at every effort up to
      // max, and writes up to 131,072 tokens.
      id: 'muse-spark-1.3',
      name: 'Muse Spark 1.3',
      by: 'Meta · low cost',
      provider: 'meta',
      endpoint: 'meta/muse-spark-1.3',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 131072,
      price: { in: 1.25, out: 4.25 },
    },
    {
      // xAI thinks at four levels, and doesn't publish an output limit (its
      // Responses API allows 128,000 by default). A prompt of 200,000
      // tokens or more costs twice as much (TOKEN_USD).
      id: 'grok-4.7',
      name: 'Grok 4.7',
      by: 'xAI',
      provider: 'xai',
      endpoint: 'grok/grok-4.7',
      effort: ['low', 'medium', 'high', 'xhigh'],
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 2, out: 6 },
    },
    {
      // Moonshot AI's API (MOONSHOT_API_KEY), 2026-10-24: K3 post-trained,
      // and cheaper. It takes K3's settings: always thinking, at low, high
      // or max (its own default), writing up to 131,072 tokens unless asked
      // for more.
      id: 'kimi-k3.1-pro',
      name: 'Kimi K3.1 Pro',
      by: 'Moonshot AI · most capable',
      provider: 'moonshot',
      endpoint: 'moonshot/kimi-k3.1-pro',
      effort: ['low', 'high', 'max'],
      format: CODE_FORMATS,
      defaults: { effort: 'high', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 131072,
      price: { in: 2, out: 10 },
    },
    {
      // K3.1 Pro itself, served two to three times faster at twice the
      // price.
      id: 'kimi-k3.1-pro-highspeed',
      name: 'Kimi K3.1 Pro Highspeed',
      by: 'Moonshot AI · faster',
      provider: 'moonshot',
      endpoint: 'moonshot/kimi-k3.1-pro-highspeed',
      effort: ['low', 'high', 'max'],
      format: CODE_FORMATS,
      defaults: { effort: 'high', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 131072,
      price: { in: 4, out: 20 },
    },
    {
      // Moonshot AI's small, quick model (2026-12): K3.1 Pro's requests, at
      // all five efforts (its own default is max), always thinking.
      id: 'kimi-k3.2-flash',
      name: 'Kimi K3.2 Flash',
      by: 'Moonshot AI · fast, low cost',
      provider: 'moonshot',
      endpoint: 'moonshot/kimi-k3.2-flash',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'high', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 131072,
      price: { in: 0.3, out: 1.2 },
    },
    {
      // MiniMax's flagship text model (its H3 makes video, above), 2026-12.
      // It always thinks, at all five efforts (its own default is max).
      id: 'minimax-m4',
      name: 'MiniMax M4',
      by: 'MiniMax · most capable',
      provider: 'minimax',
      endpoint: 'hailuo/minimax-m4',
      version: 'MiniMax-M4',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'high', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 524288,
      price: { in: 0.8, out: 3.1 },
    },
    {
      // MiniMax's faster, cheaper text model (2026-10-19). It always thinks,
      // at all five efforts (its API rejects none and defaults to max), and
      // keeps its thinking apart from the page (it refuses reasoning_split
      // off). It writes up to 524,288 tokens, as M3 does.
      id: 'minimax-m3.1-flash',
      name: 'MiniMax M3.1 Flash',
      by: 'MiniMax · fast, low cost',
      provider: 'minimax',
      endpoint: 'hailuo/minimax-m3.1-flash',
      version: 'MiniMax-M3.1-Flash',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 524288,
      price: { in: 0.15, out: 0.6 },
    },
    // The models each maker has followed with a newer one. `retired` leaves
    // them out of every menu, list and fallback, and names the one to start on
    // instead; a node already on one keeps it and still runs.
    {
      id: 'claude-opus-5-5',
      retired: 'claude-opus-5-6',
      name: 'Claude Opus 5.5',
      by: 'Anthropic',
      provider: 'anthropic',
      endpoint: 'anthropic/claude-opus-5-5',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 4, out: 20 },
    },
    {
      id: 'claude-fable-5-1',
      retired: 'claude-fable-5-2',
      name: 'Claude Fable 5.1',
      by: 'Anthropic · most capable',
      provider: 'anthropic',
      endpoint: 'anthropic/claude-fable-5-1',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 10, out: 50 },
    },
    {
      id: 'claude-sonnet-5-5',
      retired: 'claude-sonnet-5-6',
      name: 'Claude Sonnet 5.5',
      by: 'Anthropic · faster',
      provider: 'anthropic',
      endpoint: 'anthropic/claude-sonnet-5-5',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 128000,
      price: { in: 2, out: 10 },
    },
    {
      id: 'gpt-6-astra',
      retired: 'gpt-6.3-astra',
      name: 'GPT-6 Astra',
      by: 'OpenAI',
      provider: 'openai',
      endpoint: 'openai/gpt-6-astra',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 100000,
      price: { in: 10, out: 50 },
    },
    {
      id: 'gpt-6.1-sol',
      retired: 'gpt-6.2-sol',
      name: 'GPT-6.1 Sol',
      by: 'OpenAI · faster',
      provider: 'openai',
      endpoint: 'openai/gpt-6.1-sol',
      effort: EFFORTS,
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 100000,
      price: { in: 2, out: 10 },
    },
    {
      // Google switched Argon off and answers it with Carbon since December
      // 15, 2026, at the same price: a node on it runs on Carbon, and says so.
      id: 'gemini-4-argon',
      retired: 'gemini-4-carbon',
      runsAs: { model: 'gemini-4-carbon', set: {} },
      name: 'Gemini 4 Argon',
      by: 'Google · retired, runs on Carbon',
      provider: 'google',
      endpoint: 'google/gemini-4-argon',
      effort: ['low', 'medium', 'high'],
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 65536,
      price: { in: 4, out: 20 },
    },
    {
      // K3, the generation before. It always thinks, at low, high or max
      // (its own default); it writes up to 131,072 tokens unless asked for
      // more.
      id: 'kimi-k3',
      retired: 'kimi-k3.1-pro',
      name: 'Kimi K3',
      by: 'Moonshot AI',
      provider: 'moonshot',
      endpoint: 'moonshot/kimi-k3',
      effort: ['low', 'high', 'max'],
      format: CODE_FORMATS,
      defaults: { effort: 'high', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 131072,
      price: { in: 3, out: 15 },
    },
    {
      // MiniMax's text model (its H3 makes video, above). M3 always thinks
      // at full depth (MiniMax tunes thinking on M3.1 Flash only, below), so
      // it has no effort: each run may write the default effort's tokens.
      id: 'minimax-m3',
      retired: 'minimax-m4',
      name: 'MiniMax M3',
      by: 'MiniMax · low cost',
      provider: 'minimax',
      endpoint: 'hailuo/minimax-m3',
      version: 'MiniMax-M3',
      format: CODE_FORMATS,
      defaults: { format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 524288,
      price: { in: 0.3, out: 1.2 },
    },
    {
      // Google's Gemini API, streamed (server/code.js geminiHtml). It thinks
      // at low, medium or high; its price doubles in 2027 (TOKEN_USD).
      id: 'gemini-3.8-flash',
      retired: 'gemini-helium',
      name: 'Gemini 3.8 Flash',
      by: 'Google · fast, low cost',
      provider: 'google',
      endpoint: 'google/gemini-3.8-flash',
      effort: ['low', 'medium', 'high'],
      format: CODE_FORMATS,
      defaults: { effort: 'medium', format: 'site' },
      images: 8,
      codes: 2,
      maxOut: 65536,
      price: { in: 0.75, out: 3.75 },
    },
  ],
  // Audio: `audio` says what each model makes. Voice models read the prompt
  // aloud; sound and music models take it as a description. None takes
  // references. All run in the background (each answers with the
  // finished file).
  audio: [
    {
      // ElevenLabs' flagship. It reads up to 10,000 characters; Fil's
      // prompts stop at 4,000. The picker offers ELEVEN_VOICES; any voice ID
      // is accepted (an agent's, a clone's, or one picked before), and Hope
      // is the fallback.
      id: 'eleven-v4',
      name: 'ElevenLabs v4',
      by: 'ElevenLabs · most expressive voiceover',
      provider: 'elevenlabs',
      audio: 'voice',
      endpoint: 'elevenlabs/tts/eleven_v4',
      version: 'eleven_v4',
      voiceList: ELEVEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{16,40}$/,
      defaults: { voice: ELEVEN_VOICE },
      maxPrompt: 5000,
    },
    {
      // v4's real-time variant, at half v4's price.
      id: 'eleven-v4-turbo',
      name: 'ElevenLabs v4 Turbo',
      by: 'ElevenLabs · fast voiceover, lower cost',
      provider: 'elevenlabs',
      audio: 'voice',
      endpoint: 'elevenlabs/tts/eleven_v4_turbo',
      version: 'eleven_v4_turbo',
      voiceList: ELEVEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{16,40}$/,
      defaults: { voice: ELEVEN_VOICE },
      maxPrompt: 5000,
    },
    {
      id: 'eleven-v3',
      retired: 'eleven-v4',
      name: 'ElevenLabs v3',
      by: 'ElevenLabs · expressive voiceover',
      provider: 'elevenlabs',
      audio: 'voice',
      endpoint: 'elevenlabs/tts/eleven_v3',
      version: 'eleven_v3',
      voiceList: ELEVEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{16,40}$/,
      defaults: { voice: ELEVEN_VOICE },
      maxPrompt: 5000,
    },
    {
      // The model professional voice clones were first made for; v4 reads
      // them too. Priced as v4 (a credit a character).
      id: 'eleven-multilingual-v2',
      retired: 'eleven-v4',
      name: 'ElevenLabs Multilingual v2',
      by: 'ElevenLabs · your cloned voice, 29 languages',
      provider: 'elevenlabs',
      audio: 'voice',
      endpoint: 'elevenlabs/tts/eleven_multilingual_v2',
      version: 'eleven_multilingual_v2',
      voiceList: ELEVEN_VOICES,
      voicePattern: /^[A-Za-z0-9]{16,40}$/,
      defaults: { voice: ELEVEN_VOICE },
      maxPrompt: 5000,
    },
    {
      // OpenAI switches it off on January 6, 2027, and its new voices only
      // speak live (the Realtime API). From then a node on it reads on Gemini
      // TTS, whose voices have other names, so it takes the default one.
      id: 'openai-tts',
      retired: 'gemini-tts',
      get runsAs() {
        return Date.now() < OPENAI_TTS_END
          ? undefined
          : { model: 'gemini-tts', set: {} };
      },
      name: 'GPT-4o mini TTS',
      by: 'OpenAI · voiceover',
      provider: 'openai',
      audio: 'voice',
      endpoint: 'openai/gpt-4o-mini-tts',
      version: 'gpt-4o-mini-tts',
      voices: OPENAI_VOICES,
      defaults: { voice: 'marin' },
      maxPrompt: 4000,
    },
    {
      id: 'gemini-tts',
      name: 'Gemini 3.8 Flash TTS',
      by: 'Google · voiceover',
      provider: 'google',
      audio: 'voice',
      endpoint: 'google/gemini-3.8-flash-tts',
      version: 'gemini-3.8-flash-tts',
      voices: GEMINI_VOICES,
      defaults: { voice: 'Kore' },
      maxPrompt: 4000,
    },
    {
      // xAI's text to speech (POST /v1/tts), which takes no model ID. Speech
      // tags such as [laugh] and <whisper> steer the delivery.
      id: 'grok-tts',
      name: 'Grok TTS',
      by: 'xAI · expressive voiceover',
      provider: 'xai',
      audio: 'voice',
      endpoint: 'grok/tts',
      version: 'grok-tts',
      voices: GROK_VOICES,
      defaults: { voice: 'Eve' },
      maxPrompt: 4000,
    },
    {
      id: 'eleven-sfx',
      name: 'ElevenLabs Sound Effects',
      by: 'ElevenLabs · 0.5 to 30 s, seamless loops',
      provider: 'elevenlabs',
      audio: 'sfx',
      // v3 since 29 Dec 2026, on v2's request; ElevenLabs removes v2 on
      // March 1, 2027.
      endpoint: 'elevenlabs/sound/eleven_text_to_sound_v3',
      version: 'eleven_text_to_sound_v3',
      // Any length from 0.5 to 30 s, in tenths (`durRange`): a click is a
      // quarter second, an ambience bed 20. `dur` lists the lengths its menu
      // offers. `loop` makes a sound that repeats seamlessly; `influence` is
      // how closely it follows the prompt, 0 to 1.
      dur: [0.5, 1, 1.5, 2, 3, 5, 10, 15, 20, 30],
      durRange: [0.5, 30],
      loop: true,
      influence: true,
      defaults: { dur: 5, loop: false, influence: 0.3 },
      maxPrompt: 1000,
    },
    {
      id: 'eleven-music',
      name: 'ElevenLabs Music',
      by: 'ElevenLabs · songs up to 5 min',
      provider: 'elevenlabs',
      audio: 'music',
      endpoint: 'elevenlabs/music/music_v2_5',
      version: 'music_v2_5',
      dur: [15, 30, 60, 120, 180, 300],
      defaults: { dur: 30 },
      maxPrompt: 2000,
    },
    {
      // Google's song model (December 15, 2026): 45 seconds to 5 minutes, as
      // the prompt says.
      id: 'lyria-4',
      name: 'Lyria 4',
      by: 'Google · full songs, up to 5 min',
      provider: 'google',
      audio: 'music',
      endpoint: 'google/lyria-4',
      version: 'lyria-4',
      defaults: {},
      maxPrompt: 2000,
    },
    {
      id: 'lyria',
      retired: 'lyria-4',
      name: 'Lyria 3.5',
      by: 'Google · full songs',
      provider: 'google',
      audio: 'music',
      endpoint: 'google/lyria-3.5',
      version: 'lyria-3.5',
      defaults: {},
      maxPrompt: 2000,
    },
  ],
};

/** Which service runs a stored endpoint. */
export function providerOf(endpoint = '') {
  const p = endpoint.split('/')[0];
  if (p === 'grok') return 'xai';
  // xAI's own captions (server/captions.js); other xai/ routes are Higgsfield's.
  if (endpoint === 'xai/captions') return 'xai';
  if (p === 'hailuo') return 'minimax';
  // MAI-Image runs on OpenRouter; its endpoint names its maker.
  if (p === 'microsoft') return 'openrouter';
  // Chat replies, the browser agent and the editors' agents store Claude's
  // bare model id (claude-sonnet-5-5), not an endpoint; Higgsfield, the
  // fallback, would be polled for them and answer 404.
  if (/^claude-/.test(endpoint)) return 'anthropic';
  return [
    'kling',
    'byteplus',
    'tripo',
    'meshy',
    'google',
    'elevenlabs',
    'anthropic',
    'openai',
    'ideogram',
    'magnific',
    'moonshot',
    'meta',
    'bfl',
    'cleanvoice',
    // A video's eye contact (server/eyeContact.js).
    'nvidia',
    // Finer edges on a person cut out of a video (server/matte.js).
    'fal',
    // HeyGen's talking photos (server/heygen.js).
    'heygen',
  ].includes(p)
    ? p
    : 'higgsfield';
}
export const PROVIDER_NAMES = {
  higgsfield: 'Higgsfield',
  tripo: 'Tripo',
  meshy: 'Meshy',
  google: 'Google',
  elevenlabs: 'ElevenLabs',
  anthropic: 'Claude',
  openai: 'OpenAI',
  xai: 'xAI',
  minimax: 'MiniMax',
  kling: 'Kling',
  byteplus: 'BytePlus',
  ideogram: 'Ideogram',
  magnific: 'Magnific',
  moonshot: 'Moonshot AI',
  meta: 'Meta',
  bfl: 'Black Forest Labs',
  openrouter: 'OpenRouter',
  cleanvoice: 'Cleanvoice',
  nvidia: 'NVIDIA',
  fal: 'fal',
  heygen: 'HeyGen',
};
/** The providers whose page models are OpenAI-compatible chat completions
    (server/code.js chatHtml). */
export const CHAT_PROVIDERS = ['xai', 'minimax', 'moonshot', 'meta'];
/** Jobs whose provider call outlives a request run as a background job:
    pages stream for minutes (an OpenAI page is polled once it has started);
    GPT Image, Seedream, Muse Image, OpenRouter's images and the background
    removers answer only when finished. `endpoint` is the stored model. */
export const runsInBackground = (provider, medium, endpoint) =>
  isCutoutModel(endpoint) ||
  (provider === 'byteplus' && medium === 'image') ||
  (provider === 'meta' && medium === 'image') ||
  (provider === 'openrouter' && medium === 'image') ||
  provider === 'anthropic' ||
  provider === 'google' ||
  provider === 'elevenlabs' ||
  provider === 'nvidia' ||
  // Finer edges (server/matte.js); fal's images are polled on its queue.
  (provider === 'fal' && medium !== 'image') ||
  medium === 'audio' ||
  (provider === 'openai' && ['image', 'code'].includes(medium)) ||
  (CHAT_PROVIDERS.includes(provider) && medium === 'code');
/** Labels for setting values that aren't pixel sizes. */
export const RES_LABEL = {
  minimal: 'Minimal',
  standard: 'Standard',
  detailed: 'Detailed',
  ultra: 'Ultra',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
};
// Earlier routes still label older files and jobs.
const LEGACY = {
  // The versions before 29 Dec 2026's.
  'google/gemini-omni-1.1-flash': 'Gemini Omni Flash',
  'elevenlabs/sound/eleven_text_to_sound_v2': 'ElevenLabs Sound Effects',
  'marketing-studio/image/flare': 'GPT Image 2.5 Flare',
  'xai/grok-imagine-video/v1.5/reference-to-video': 'Grok Imagine Video 1.5',
  'bytedance/seedance-2.5/text-to-video': 'Seedance 2.5',
  'bytedance/seedance-2.5/image-to-video': 'Seedance 2.5',
  'bytedance/seedance-2.5/reference-to-video': 'Seedance 2.5',
  'bytedance/seedance-2.0/text-to-video': 'Seedance 2.0',
  'bytedance/seedance-2.0/image-to-video': 'Seedance 2.0',
  'bytedance/seedance-2.0/reference-to-video': 'Seedance 2.0',
  // A video edit's captions (server/captions.js), by who transcribed them.
  'elevenlabs/captions': 'Captions · ElevenLabs Scribe',
  'xai/captions': 'Captions · xAI Grok',
  'google/captions': 'Captions · Google Gemini',
  // A voice recording cleaned up (server/cleanVoice.js).
  'cleanvoice/clean': 'Cleaned up · Cleanvoice',
  // A video's eye contact (server/eyeContact.js).
  'nvidia/maxine-eye-contact': 'Eye contact · NVIDIA Maxine',
  // Finer edges on a person cut out of a video (server/matte.js).
  'fal/veed-video-cutout': 'Finer edges · VEED',
  // A video brought in past 100 MB (server/videoImport.js).
  'fil/video-import': 'Video brought in · Fil',
  // A video read (server/videoRead.js): Scribe, Gemini and Claude.
  'fil/video-read': 'Read · Scribe, Gemini and Claude',
  // Clips found in a read video (server/videoClips.js).
  'fil/video-clips': 'Clips · Claude Opus',
  // A read video's words in another language (server/videoTranslate.js).
  'fil/video-translate': 'Translate · Claude Opus',
  // The teleprompter following your voice (server/prompter.js).
  'elevenlabs/prompter': 'Teleprompter · ElevenLabs Scribe',
  // A recorder's takes' words checked as they record (kind 'takes').
  'elevenlabs/take-words': 'Words checked · ElevenLabs Scribe',
  // The 3D editor's runs (server/model3d.js, src/backend/model3d/runs.js).
  'tripo/split': 'Split into parts · Tripo',
  'tripo/texture': 'Retexture · Tripo',
  'tripo/part': 'Made again · Tripo 3.1',
  'tripo/create': 'Tripo 3.1',
  'tripo/picture': 'Tripo 3.1',
  'tripo/retopo': 'Retopology · Tripo',
  'tripo/upscale': 'Upscaled textures · Tripo',
  'tripo/creature': 'Rigged animal · Tripo',
  'tripo/convert': 'FBX · Tripo',
  'meshy/editor-animate': 'Animated · Meshy',
  'meshy/editor-motion': 'Motion from words · Meshy',
};

// The model each medium starts on; a medium without one starts on its first.
const DEFAULTS = {
  image: 'nano-banana-3.0',
  video: 'grok-imagine-video',
  code: 'claude-sonnet-5-6',
  audio: 'eleven-v4',
};

/* Nano Banana 2.1 can't make a transparent PNG (Google's docs say so; it
   returns JPEG), and nor can the other image models but GPT Image, Seedream
   5.5 and Nano Banana 3.0. So an image whose prompt asks for one starts on
   Flare instead of the default (unless its model makes them too),
   and GPT Image is sent `background: 'transparent'` for it. Only clear
   asks count: "transparent background", "transparent PNG", "PNG with
   alpha", "on transparency", "make the background transparent", never
   "transparent glass" or "a background of transparent bubbles". */
export const TRANSPARENT_IMAGE = 'gpt-image-2.6-flare';
// Said right after "transparent(cy)": the end of a phrase, not a noun.
const ENDS = String.raw`(?=\s*(?:[.,;:!?)\n]|$|and\b|so\b|for\b|please\b|with\b))`;
const TRANSPARENT = [
  new RegExp(
    String.raw`(?<!\bnon-|\bnot )\btransparent[\s-]+(?:png|background|bg|backdrop|cut-?out|sticker)s?\b`,
    'i',
  ),
  /\b(?:png|webp)s?\s+(?:with\s+(?:an?\s+)?)?(?:transparency|alpha)\b/i,
  /\balpha[\s-]+(?:channel|transparency|background)\b/i,
  new RegExp(
    String.raw`\b(?:on|with|against|onto|over)\s+(?:an?\s+)?(?:fully\s+|completely\s+)?transparen(?:t|cy)${ENDS}`,
    'i',
  ),
  new RegExp(
    String.raw`\b(?:background|bg|backdrop)\s+(?:(?:is|should\s+be|must\s+be|to\s+be|set\s+to|left|fully|completely|100%)\s+)*transparent${ENDS}`,
    'i',
  ),
];
/** Whether `text` asks for a transparent background. While it's still being
    typed, a phrase that ends it may go on ("on transparent" → "on
    transparent glass"), so it only counts once something follows. */
export const asksTransparent = (text, typing = false) =>
  !!text && TRANSPARENT.some((re) => re.test(typing ? `${text} …` : text));

/** The models of `medium` ('image', 'video', '3d', 'code' or 'audio'). */
export const modelsFor = (medium) => MODELS[medium] || [];
/** The model a medium starts on. */
export const defaultModel = (medium) =>
  modelsFor(medium).find((m) => m.id === DEFAULTS[medium]) ||
  modelsFor(medium)[0];
export const modelFor = (medium, id) =>
  modelsFor(medium).find((m) => m.id === id) || defaultModel(medium);
/** Whether generation node `n` ({ kind, c }) accepts audio files. */
export const hearsSound = (n) =>
  !!n &&
  modelsFor(n.kind).length > 0 &&
  (modelFor(n.kind, n.c?.model)?.audios || 0) > 0;

/** Display name for a stored endpoint (jobs and assets keep the endpoint). */
/** A model's name without the family its maker's logo already shows:
    GPT Image 2.5 Sunburst is 2.5 Sunburst (its version tells it from 2.6
    Sunburst), Claude Opus 5.5 is Opus 5.5; a family followed by its
    version alone (Ideogram 4.5, Tripo 3.1) stays whole. */
export const shortModel = (name) =>
  name
    .replace(/^GPT Image (?=[\d.]+ \D)/, '')
    .replace(
      /^(?:GPT Image|Ideogram|Magnific|Claude|Grok Imagine|ElevenLabs|Tripo|Gemini)\s+(?=\D)/,
      '',
    );
export function modelLabel(endpoint = '') {
  if (LEGACY[endpoint]) return LEGACY[endpoint];
  // Versions saved in the studio, with no model (server/studio.js).
  if (/^edit\//.test(endpoint)) return 'None, made in Fil';
  // Runs store the variant they used: text-, image- or reference-to-video,
  // or an image model's text-to-image or edit.
  const VARIANT = /\/(?:(?:text|image|reference)-to-video|text-to-image|edit)$/;
  const family = (e) => e.replace(VARIANT, '');
  for (const list of Object.values(MODELS))
    for (const m of list)
      if (
        m.endpoint === endpoint ||
        (VARIANT.test(m.endpoint) && family(m.endpoint) === family(endpoint))
      )
        return m.name;
  // A chat reply's run keeps its model's short id (server/chat.js CHAT_MODEL).
  if (/^claude-/.test(endpoint)) return modelLabel('anthropic/' + endpoint);
  return endpoint.replace(/^anthropic\//, '');
}

/** Normalised settings for a model: unknown values fall back to its defaults. */
export function settingsFor(model, s = {}) {
  const pick = (list, v, d) => (list?.includes(v) ? v : d);
  return {
    ar: pick(model.ar, s.ar, model.defaults.ar),
    res: pick(model.res, s.res, model.defaults.res),
    dur: model.dur ? durOf(model, s.dur) : null,
    quality: model.quality
      ? pick(model.quality, s.quality, model.defaults.quality)
      : null,
    n: model.n ? pick(model.n, Number(s.n), model.defaults.n) : null,
    effort: model.effort
      ? pick(model.effort, s.effort, model.defaults.effort)
      : null,
    format: model.format
      ? pick(model.format, s.format, model.defaults.format)
      : null,
    rigging: model.rigging
      ? pick(model.rigging, s.rigging, model.defaults.rigging)
      : null,
    // A clip's sound, where it can be turned off: made to match, or none.
    sound: model.sound
      ? pick(model.sound, s.sound, model.defaults.sound)
      : null,
    // A draft (Seedance 2.5): drafts are made at 480p only, so another
    // resolution picked since turns it off.
    draft: model.draft
      ? pick(model.draft, s.draft, model.defaults.draft) === 'on' &&
        pick(model.res, s.res, model.defaults.res) === DRAFT_RES
        ? 'on'
        : 'off'
      : null,
    // A voice model's voice: one of its own, or any account voice ID.
    voice: model.voices
      ? pick(model.voices, s.voice, model.defaults.voice)
      : model.voicePattern
        ? typeof s.voice === 'string' && model.voicePattern.test(s.voice)
          ? s.voice
          : model.defaults.voice
        : null,
    // Motions matter when the run animates: Tripo's by name, Meshy's by
    // action ID.
    motions:
      (model.post === 'animate' && !model.actions) ||
      (model.rigging && pick(model.rigging, s.rigging) === 'animate')
        ? motionsOf(s)
        : null,
    actions: model.actions ? actionsOf(s) : null,
    // Sound effects: a seamless loop, and how closely they follow the prompt.
    loop: model.loop
      ? typeof s.loop === 'boolean'
        ? s.loop
        : !!model.defaults.loop
      : null,
    influence: model.influence ? influenceOf(model, s.influence) : null,
    // A Tripo tool's own: a mesh of quads or triangles and its polycount
    // (quads go to 10,000 faces, as Tripo's do), a texture's quality, an
    // FBX's preset. Only on the models that have them.
    ...(model.mesh
      ? { mesh: pick(model.mesh, s.mesh, model.defaults.mesh) }
      : {}),
    ...(model.faces ? { faces: facesOf(model, s) } : {}),
    ...(model.texture
      ? { texture: pick(model.texture, s.texture, model.defaults.texture) }
      : {}),
    ...(model.preset
      ? { preset: pick(model.preset, s.preset, model.defaults.preset) }
      : {}),
  };
}
/** The polycount a retopology runs at: one it lists that its mesh can have,
    else Tripo's own choice. */
const facesOf = (model, s) => {
  const v = String(s.faces ?? model.defaults.faces);
  const quad =
    (model.mesh.includes(s.mesh) ? s.mesh : model.defaults.mesh) === 'quad';
  return model.faces.includes(v) && !(quad && Number(v) > RETOPO_QUAD_MOST)
    ? v
    : model.defaults.faces;
};
// Draft mode (Seedance 2.5 on BytePlus): a draft is made at DRAFT_RES; a
// final from it at FINAL_RES, the one size BytePlus takes for a final (a
// real 720p final: "resolution … is not valid … in draft_task
// final stage"), from a draft at most DRAFT_DAYS old (BytePlus keeps a
// draft's task 14 days from its creation, for tasks made since 28 October
// 2026).
export const DRAFT_RES = '480p';
export const FINAL_RES = '1080p';
export const DRAFT_DAYS = 14;
/** What a draft run keeps on its job (usage.draft) for its final: its
    shape, length and how many pictures and clips it was made from. */
export const draftKept = ({ ar, dur }, refs = 0, refVideos = 0) => ({
  ar,
  dur,
  refs,
  refVideos,
});
/** The settings a final from a draft that kept `kept` runs at. */
export const finalSettings = (kept = {}) => ({
  ar: kept.ar,
  dur: kept.dur,
  res: FINAL_RES,
  draft: 'off',
});
/** What a final of draft `kept` holds, on `model`: the draft's length and
    references at FINAL_RES (a real 5 s final settled at its 287 held). */
export const finalCredits = (model, kept = {}) =>
  creditsFor(model, {
    ...finalSettings(kept),
    refs: kept.refs || 0,
    refVideos: kept.refVideos || 0,
  });
/** Whether finished run `job` (with its usage) is a draft that can still be
    made final, at `now`. */
export const finalReady = (job, now = Date.now()) =>
  !!job?.usage?.draft &&
  job.status === 'completed' &&
  now - Date.parse(job.created_at) < DRAFT_DAYS * 86400e3;
/** A run's length: one the model lists, or, for a model that takes any
    length (`durRange`), that length in tenths within its range. */
export function durOf(model, v) {
  if (v === '' || v == null) return model.defaults.dur;
  const n = Number(v);
  if (!model.durRange) return model.dur.includes(n) ? n : model.defaults.dur;
  if (!Number.isFinite(n)) return model.defaults.dur;
  const [lo, hi] = model.durRange;
  return Math.round(Math.min(hi, Math.max(lo, n)) * 10) / 10;
}
const influenceOf = (model, v) => {
  const n = v === '' || v == null ? NaN : Number(v);
  return Number.isFinite(n)
    ? Math.round(Math.min(1, Math.max(0, n)) * 100) / 100
    : model.defaults.influence;
};

/** The ratio in `list` closest in shape to a `w` × `h` image. */
export function nearestRatio(list, w, h) {
  const want = Math.log(w / h);
  let best = list[0],
    gap = Infinity;
  for (const r of list) {
    const [a, b] = r.split(':').map(Number);
    const d = Math.abs(Math.log(a / b) - want);
    if (d < gap) [best, gap] = [r, d];
  }
  return best;
}

const PIXELS = { '1k': 1048576, '2k': 3686400, '4k': 8294400 };
/** GPT Image size for an aspect ratio and resolution: about 1, 3.7 (2560 × 1440)
    or 8.3 megapixels, edges in multiples of 16 and at most 3,840. */
export function imageSize(ar = '4:3', res = '2k') {
  const [w, h] = ar.split(':').map(Number);
  const r = w / h;
  let H = Math.sqrt((PIXELS[res] || PIXELS['1k']) / r),
    W = H * r;
  const k = Math.min(1, 3840 / Math.max(W, H));
  W = Math.floor((W * k) / 16) * 16;
  H = Math.floor((H * k) / 16) * 16;
  return `${W}x${H}`;
}

/* An outpaint (the image editor's Outpaint): the new space around an image,
   as shares of its own width and height, left, top, right and bottom. A
   model that edits marked areas fills it; the frame stays within 3:1
   (openai.js padImage), so a tall picture in a wide frame has the most. */
export const MAX_PAD = 24;
/** Whether `pad` is new space an outpaint can fill: four shares, each from
    0 to MAX_PAD, and some space to fill. */
export const validPad = (pad) =>
  Array.isArray(pad) &&
  pad.length === 4 &&
  pad.every((p) => typeof p === 'number' && p >= 0 && p <= MAX_PAD) &&
  pad.some((p) => p >= 0.01);
/** The frame an outpaint of a `w` × `h` image makes, in its pixels. */
export const paddedSize = (w, h, [l, t, r, b]) => [
  Math.round(w * (1 + l + r)),
  Math.round(h * (1 + t + b)),
];

// The most pixels an outpaint is kept at, its picture at its own size inside
// it: a 4K picture at 1.5×. A larger frame is made smaller, the picture with it.
export const FRAME_MOST = 20e6;
/** The frame an outpaint of a `w` × `h` picture comes back as: { w, h, the
    picture's size in it (its own unless it's too large), left, top, W, H }. */
export function keptFrame(w, h, [l, t, r, b]) {
  const of = (ow, oh) => ({
    w: ow,
    h: oh,
    left: Math.round(l * ow),
    top: Math.round(t * oh),
    W: ow + Math.round(l * ow) + Math.round(r * ow),
    H: oh + Math.round(t * oh) + Math.round(b * oh),
  });
  const own = of(w, h);
  if (own.W * own.H <= FRAME_MOST) return own;
  const s = Math.sqrt(FRAME_MOST / (own.W * own.H));
  return of(Math.max(1, Math.floor(w * s)), Math.max(1, Math.floor(h * s)));
}

/** Magnific doubles an image only below 4K: its output limit is 25.3 MP. */
export const canUpscale = (w, h) =>
  w > 0 && h > 0 && Math.max(w, h) < 3840 && w * h * 4 <= MAGNIFIC_MAX_PX;

/** Who made a stored endpoint's model, for the hover badge on outputs. */
export function brandOf(endpoint = '') {
  const p = (endpoint || '').split('/')[0];
  if (p === 'openai' || p === 'marketing-studio') return 'openai';
  if (p.startsWith('claude-')) return 'anthropic';
  if (p === 'xai' || p === 'grok') return 'xai';
  if (p === 'higgsfield-ai') return 'higgsfield';
  if (p === 'kling-video' || p === 'kling') return 'kling';
  if (p === 'hailuo') return 'minimax';
  if (p === 'byteplus') return 'bytedance';
  // Wan, Qwen and HappyHorse, on Higgsfield's alibaba/… routes.
  if (p === 'alibaba') return 'alibaba';
  return [
    'anthropic',
    'bytedance',
    'ideogram',
    'magnific',
    'tripo',
    'meshy',
    'minimax',
    'google',
    'elevenlabs',
    'moonshot',
    'meta',
    'bfl',
    'microsoft',
  ].includes(p)
    ? p
    : null;
}
export const BRAND_NAMES = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  xai: 'xAI',
  bytedance: 'ByteDance',
  higgsfield: 'Higgsfield',
  ideogram: 'Ideogram',
  magnific: 'Magnific',
  tripo: 'Tripo',
  meshy: 'Meshy',
  google: 'Google',
  elevenlabs: 'ElevenLabs',
  kling: 'Kling',
  minimax: 'MiniMax',
  moonshot: 'Moonshot AI',
  meta: 'Meta',
  bfl: 'Black Forest Labs',
  microsoft: 'Microsoft',
  alibaba: 'Alibaba',
};

/* A 3D file's thumbnail is a transparent PNG stored beside it. Tiles show a
   model live when what they'd load (its view version, or the file itself)
   is at most BIG_MODEL bytes, and its thumbnail otherwise. */
export const MODEL_THUMB = '.thumb.png';
// A page's picture (src/backend/pageThumbs.js): a JPEG of its first screen,
// beside the file.
export const PAGE_THUMB = '.page.jpg';
// A video's poster (src/backend/pageThumbs.js): a JPEG of a frame just past
// its start, beside the file. Named as a PDF's cover is (PDF_COVER), so
// deleting the file forever (delete_files) takes it too.
export const VIDEO_POSTER = '.jpg';
// A video's lighter copies (src/backend/videoCopies.js), beside its file:
// tiles play the small one (480 px on its short side, no sound), its full
// view the view one (1080 px, about VIEW_RATE at that), a download the file
// itself. Only a video over VIDEO_COPY_MIN gets them, and a view copy only
// one much heavier than its copy would be. A browser making them leaves a
// note beside the file meanwhile (VIDEO_COPYING).
export const VIDEO_SMALL = '.small.mp4';
export const VIDEO_VIEW = '.view.mp4';
export const VIDEO_COPYING = '.copying';
export const VIDEO_COPY_MIN = 20 * 1024 * 1024;
export const VIEW_RATE = 4500000;
/** Whether video row `a` gets lighter copies. */
export const wantsCopies = (a) =>
  a?.kind === 'video' && a.size_bytes > VIDEO_COPY_MIN;
/** Whether it gets a view copy too: it plays at over half as much again
    as its view copy would (or its length isn't known yet). */
export const wantsView = (a) =>
  wantsCopies(a) &&
  (!(a.duration_ms > 0) ||
    (a.size_bytes * 8) / (a.duration_ms / 1000) > VIEW_RATE * 1.5);
/** What a tab still has to make of video row `a` (its `small` and `view`
    links signed to null: not there when signed), `there` the paths beside
    its file now: { small, view }, and `found`, whether a copy its links
    don't show is there (made since by another tab). */
export function copiesLeft(a, there) {
  const has = (suffix) => there.has(a.storage_path + suffix);
  return {
    found:
      (a.small === null && has(VIDEO_SMALL)) ||
      (a.view === null && has(VIDEO_VIEW)),
    small: a.small === null && !has(VIDEO_SMALL),
    view: a.view === null && !has(VIDEO_VIEW),
  };
}
/** A copy's size: `w` × `h` brought to at most `most` px on its short
    side (never larger), each even, as H.264 wants. */
export function copySize(w, h, most) {
  const k = Math.min(1, most / Math.max(1, Math.min(w, h)));
  const even = (n) => Math.max(2, 2 * Math.round((n * k) / 2));
  return { w: even(w), h: even(h) };
}
/** Bits a second for a copy `w` × `h`: `rate` at `base` px, by area, and
    never less than 300 kbps. */
export const copyRate = (w, h, rate, base) =>
  Math.max(300000, Math.round((rate * w * h) / base));
/** Whether a video of `size` bytes, `secs` long and `w` × `h` gets a view
    copy: it plays at over half as much again as the copy would. */
export function heavyVideo(size, secs, w, h) {
  if (!(secs > 0)) return false;
  const c = copySize(w, h, 1080);
  return (size * 8) / secs > 1.5 * copyRate(c.w, c.h, VIEW_RATE, 1920 * 1080);
}
// The lighter version a large model is shown as (server/optimize.js); the
// file itself is for downloads and for Tripo.
export const MODEL_VIEW = '.view.glb';
export const BIG_MODEL = 3 * 1024 * 1024;

/* An SVG is kept as code: its markup, stored as plain text so storage
   never serves it as a page that could run scripts, with a PNG of it beside
   it for thumbnails and for what needs pixels (models, image tools, pages).
   The studio shows the SVG itself. */
export const SVG_MIME = 'image/svg+xml';
export const SVG_PNG = '.png';
export const isSvgAsset = (a) => a?.mime_type === SVG_MIME;
/** The file an image's pixels are read from: an SVG's PNG, else the file. */
export const rasterPath = (a) =>
  isSvgAsset(a) ? a.storage_path + SVG_PNG : a.storage_path;
/* A PDF is kept whole (kind 'pdf'), stored as bytes so storage never serves
   it as a document to open, with its first page as a JPEG beside it: its
   cover, for tiles. The studio draws its pages with pdf.js. */
export const PDF_MIME = 'application/pdf';
export const PDF_COVER = '.jpg';
export const isPdfAsset = (a) => a?.kind === 'pdf';
/* A 3D scene's photographed sky of its own (model3d/look.js photo): an HDR
   kept as its bytes, a library file of kind 'file' (stored as
   application/octet-stream), told apart by its row's type. */
export const SKY_MIME = 'image/vnd.radiance';
export const isSkyAsset = (a) => a?.kind === 'file' && a.mime_type === SKY_MIME;
/** Whether a page can show library file `a` by its address (facet:asset/<id>,
    src/backend/pageAssets.js): a picture, a video, a 3D model (a React
    app's scene) or that scene's own sky; never another file. */
export const pageShows = (a) =>
  ['image', 'video', '3d'].includes(a?.kind) || isSkyAsset(a);
/** A file's files in storage: an SVG's PNG and a PDF's cover go with it. */
export const storagePaths = (a) =>
  isSvgAsset(a)
    ? [a.storage_path, a.storage_path + SVG_PNG]
    : isPdfAsset(a)
      ? [a.storage_path, a.storage_path + PDF_COVER]
      : [a.storage_path];

/* What runs cost, in US cents of each provider's list price (called credits
   in the code and the database). creditsFor gives the most a run may cost,
   the price shown on Generate. A run whose provider reports what it actually
   cost (Tripo, Ideogram, xAI, Black Forest Labs, and every token-billed page
   run) is then counted at that (settle_generation); the rest cost exactly
   their list price. Prices checked 2026-10-02 against each provider's own
   pricing. */
export const cents = (usd) => Math.ceil(usd * 100 - 1e-6);

// OpenAI GPT Image 2.5 (all variants), USD per million tokens.
export const GPT_IMAGE_USD = { text: 5, image: 8, cached: 1.25, out: 30 };
// Output tokens per image: OpenAI's calculator, whose steps for each quality
// (16, 48, 96) reproduce its published GPT Image 2 prices exactly (1024²:
// $0.006, $0.053, $0.211). GPT Image 2.5 bills the same token prices; runs
// settle to the tokens actually used, so this only sets the hold (a model's
// own `steps` where it draws more: GPT Image 2.6 at low).
const GPT_IMAGE_Q = { low: 16, medium: 48, high: 96 };
function gptImageUsd(set, refs, steps = GPT_IMAGE_Q) {
  const [w, h] = imageSize(set.ar, set.res).split('x').map(Number);
  const o = steps[set.quality] || steps.medium;
  const tokens = Math.ceil(
    (o * Math.round(o / (Math.max(w, h) / Math.min(w, h))) * (2e6 + w * h)) /
      4e6,
  );
  // The prompt, and each reference image, at about 1,500 tokens.
  const input = 1000 * GPT_IMAGE_USD.text + refs * 1500 * GPT_IMAGE_USD.image;
  return (tokens * (set.n || 1) * GPT_IMAGE_USD.out + input) / 1e6;
}
// Ideogram 4.5 per image, at 1K or 2K alike; high costs more with references.
const IDEOGRAM_USD = { low: 0.03, medium: 0.06, high: 0.1, highWithRefs: 0.22 };
// Grok Imagine 2.0 and Soul 2 on Higgsfield, per image (Higgsfield's estimate
// for this account), and per reference image for Grok.
const GROK_IMAGE_USD = { '1k': 0.06, '2k': 0.08, ref: 0.01 };
const SOUL_USD = { '720p': 0.004, '1080p': 0.006 };
// Magnific prices in euros, charged at the day's ECB rate. Its upscaler is
// priced by the output's area. Every example it publishes (the Upscaler
// Creative FAQ: 1280×960 and 2560×1440 €0.10, 2560×1920 and 3840×2160 €0.20,
// 5120×2880 €0.40, 5120×3840 €0.50) is €0.10 for each 2048 × 2048 of output
// begun, as are the price list's 1K→2K and 2K→4K tiers. Magnific reports no
// cost, so a run is held at that. Removing a background is €0.017 an image at
// any size (the AI Editing API price list). Both checked 2026-10-03.
// Precision V2's page gives no rates of its own; its older Precision page
// shows this same table as the general upscaler's, so it's held at this too.
export const MAGNIFIC_BLOCK = { px: 2048 * 2048, eur: 0.1 };
export const MAGNIFIC_CUTOUT_EUR = 0.017;
// Magnific's largest output (`canUpscale`), held when the size isn't known.
const MAGNIFIC_MAX_PX = 25300000;
/** Magnific's euro price to double a `[w, h]` image. The canvas passes null
    until it has measured the image. */
export function magnificUpscaleEur(size) {
  const [w, h] = size || [];
  const px = w > 0 && h > 0 ? w * h * 4 : MAGNIFIC_MAX_PX;
  return Math.ceil(px / MAGNIFIC_BLOCK.px) * MAGNIFIC_BLOCK.eur;
}
// Ideogram's background remover, per image (its API feature page; the
// response reports no cost).
export const IDEOGRAM_CUTOUT_USD = 0.01;
export const EUR_USD = 1.1298; // ECB reference rate, 2026-10-01
// Grok Imagine Video 1.5 on xAI: per second, plus each input image.
const GROK_VIDEO_USD = {
  '480p': 0.08,
  '720p': 0.14,
  '1080p': 0.25,
  image: 0.01,
};
// Grok Imagine Video 1.5 Lite on xAI: $0.02 a second (xAI's price list,
// 2026-10-08). The list gives one rate, as it gives 1.5 only its 480p rate,
// so 720p holds 1.5's 720p-to-480p ratio. Runs settle on the cost xAI
// reports.
const GROK_LITE_VIDEO_USD = { '480p': 0.02, '720p': 0.035 };
// MiniMax H3 Max on MiniMax's pay-as-you-go API (its price list, 2026-10-08):
// per generated second by resolution; the first two input images are free
// and each after costs $0.074; reference videos cost by their own seconds at
// the output's resolution (held at their 15 s total limit). MiniMax reports
// seconds and images, not cost, so a run settles on these rates.
export const MINIMAX_H3_MAX_USD = {
  second: { '480p': 0.05, '768p': 0.08 },
  videoSecond: { '480p': 0.0553, '768p': 0.143 },
  freeImages: 2,
  image: 0.074,
  refSeconds: 15,
};
/** MiniMax H3 Max's cost at resolution `res` for `seconds` of video made
    from `images` input images and `videoSeconds` of reference video. */
export function minimaxUsd(res, seconds, images = 0, videoSeconds = 0) {
  const p = MINIMAX_H3_MAX_USD;
  const r = res === '480p' ? '480p' : '768p';
  return (
    p.second[r] * seconds +
    p.videoSecond[r] * videoSeconds +
    Math.max(0, images - p.freeImages) * p.image
  );
}
// The Seedance 2.0 series' output sizes by resolution and ratio (BytePlus's
// video generation tutorial), which its tokens are counted from.
const SEEDANCE_SIZE = {
  '480p': {
    '16:9': [864, 496],
    '9:16': [496, 864],
    '1:1': [640, 640],
    '4:3': [752, 560],
    '3:4': [560, 752],
    '21:9': [992, 432],
  },
  '720p': {
    '16:9': [1280, 720],
    '9:16': [720, 1280],
    '1:1': [960, 960],
    '4:3': [1112, 834],
    '3:4': [834, 1112],
    '21:9': [1470, 630],
  },
  '1080p': {
    '16:9': [1920, 1080],
    '9:16': [1080, 1920],
    '1:1': [1440, 1440],
    '4:3': [1664, 1248],
    '3:4': [1248, 1664],
    '21:9': [2206, 946],
  },
};
// Seedance on BytePlus ModelArk (its price list, 2026-10-08), USD per
// million video tokens without and with reference videos, whose seconds
// count too (their length isn't known up front, so held at each model's
// limit, `refSeconds`). 2.5 is $10.70 up to 720p and $11.70 at 1080p, or
// $6.40 and $7.00 with video: half of Higgsfield's rates. 2.0 Mini is
// $3.50, or $2.10 with video (its launch discount ended October 7); 2.0 Fast
// $5.60, or $3.30 with video (the list, 2026-10-10). 2.0 is $7.00 up to
// 720p and $7.70 at 1080p, or $4.30 and $4.70 with video (the list,
// 2026-10-10; Higgsfield's $14.00 and $8.40 at every resolution before). A
// clip's tokens are width × height × frames / 1024, at 24 frames a second
// plus one (a 4 s 640 × 640 task billed 38,800). 2.5's 480p sizes differ
// from 2.0's. Runs settle on the tokens BytePlus reports.
export const SEEDANCE_BYTEPLUS_USD = {
  'dreamina-seedance-2-5-260628': {
    plain: { '480p': 10.7, '720p': 10.7, '1080p': 11.7 },
    withVideo: { '480p': 6.4, '720p': 6.4, '1080p': 7 },
    refSeconds: 30,
  },
  'dreamina-seedance-2-0-260128': {
    plain: { '480p': 7, '720p': 7, '1080p': 7.7 },
    withVideo: { '480p': 4.3, '720p': 4.3, '1080p': 4.7 },
    refSeconds: 15,
  },
  'dreamina-seedance-2-0-mini-260615': {
    plain: { '480p': 3.5, '720p': 3.5 },
    withVideo: { '480p': 2.1, '720p': 2.1 },
    refSeconds: 15,
  },
  'dreamina-seedance-2-0-fast-260128': {
    plain: { '480p': 5.6, '720p': 5.6 },
    withVideo: { '480p': 3.3, '720p': 3.3 },
    refSeconds: 15,
  },
};
// Seedream 5.0's sizes on BytePlus, by resolution and ratio (its image API
// reference): 1K, 1.5K (priced as 1K) and 2K.
export const SEEDREAM_SIZES = {
  '1k': {
    '1:1': '1024x1024',
    '4:3': '1152x864',
    '3:4': '864x1152',
    '16:9': '1424x800',
    '9:16': '800x1424',
    '3:2': '1248x832',
    '2:3': '832x1248',
    '21:9': '1568x672',
  },
  '1.5k': {
    '1:1': '1536x1536',
    '4:3': '1792x1344',
    '3:4': '1344x1792',
    '16:9': '2048x1152',
    '9:16': '1152x2048',
    '3:2': '1872x1248',
    '2:3': '1248x1872',
    '21:9': '2352x1008',
  },
  '2k': {
    '1:1': '2048x2048',
    '4:3': '2368x1776',
    '3:4': '1776x2368',
    '16:9': '2816x1584',
    '9:16': '1584x2816',
    '3:2': '2496x1664',
    '2:3': '1664x2496',
    '21:9': '3136x1344',
  },
};
// Seedream 5.0 on BytePlus (its price list, 2026-10-08), USD per image: Pro
// is $0.045 up to 2.61 million pixels (1.5K and below) and $0.09 above, and
// each input image after the first costs $0.003; Flash is $0.018 with free
// inputs. Failed or moderated images aren't billed. Seedream 5.5 (its price
// list, read 16 Nov 2026) is $0.02 up to 1536² × 1.05² pixels (2,601,123:
// 1K and 1.5K) and $0.035 above, up to 2048² × 1.05²; every input image
// costs $0.008, the first too (`freeRefs`).
export const SEEDREAM_USD = {
  'dola-seedream-5-5-261028': {
    small: 0.02,
    large: 0.035,
    smallPx: 2601123,
    ref: 0.008,
    freeRefs: 0,
  },
  'dola-seedream-5-0-pro-260628': {
    small: 0.045,
    large: 0.09,
    smallPx: 2610000,
    ref: 0.003,
  },
  'dola-seedream-5-0-flash-260915': {
    small: 0.018,
    large: 0.018,
    smallPx: Infinity,
    ref: 0,
  },
};
/** What a layer split costs on BytePlus: every image it returns (the scene
    and each layer) at half the usual price, by that image's own size.
    `sizes` are [w, h]; with none, the most a split can cost: the scene at
    the larger size and MAX_LAYERS small layers. */
export function seedreamLayersUsd(version, sizes) {
  const p = SEEDREAM_USD[version];
  if (!p) return null;
  const half = (px) => (px <= p.smallPx ? p.small : p.large) / 2;
  if (!sizes) return p.large / 2 + MAX_LAYERS * (p.small / 2);
  return sizes.reduce((sum, [w, h]) => sum + half(w * h), 0);
}
/** What one request for `n` Seedream images of `px` pixels from `refs`
    inputs costs. */
export function seedreamUsd(version, px, refs = 0, n = 1) {
  const p = SEEDREAM_USD[version];
  if (!p) return null;
  return (
    n * (px <= p.smallPx ? p.small : p.large) +
    Math.max(0, refs - (p.freeRefs ?? 1)) * p.ref
  );
}
const sizePx = (size = '') => {
  const [w, h] = size.split('x').map(Number);
  return w * h || 0;
};
export const seedreamPx = (res, ar) =>
  sizePx((SEEDREAM_SIZES[res] || SEEDREAM_SIZES['2k'])[ar] || '2048x2048');
/** What `tokens` of a Seedance model (`version`) at `res` cost on BytePlus.
    An unknown model or resolution holds 2.5's highest rate. */
export function byteplusUsd(tokens, res, withVideo = false, version) {
  const p =
    SEEDANCE_BYTEPLUS_USD[version] ||
    SEEDANCE_BYTEPLUS_USD['dreamina-seedance-2-5-260628'];
  const rates = withVideo ? p.withVideo : p.plain;
  return (tokens * (rates[res] || Math.max(...Object.values(rates)))) / 1e6;
}
const SEEDANCE_25_480 = {
  '16:9': [854, 480],
  '9:16': [480, 854],
  '1:1': [640, 640],
  '4:3': [752, 560],
  '3:4': [560, 752],
  '21:9': [992, 432],
};
/** What a run of Seedance `model` on BytePlus costs. */
function seedanceUsd(set, s, model) {
  const sizes =
    model.id === 'seedance-2.5' && set.res === '480p'
      ? SEEDANCE_25_480
      : SEEDANCE_SIZE[set.res] || SEEDANCE_SIZE['720p'];
  // An image-to-video run takes the image's shape: the largest size holds.
  const [w, h] =
    s.refs === 1 && !s.refVideos
      ? Object.values(sizes).sort((a, b) => b[0] * b[1] - a[0] * a[1])[0]
      : sizes[set.ar] || sizes['16:9'];
  const held = SEEDANCE_BYTEPLUS_USD[model.version].refSeconds;
  const seconds = (set.dur || 5) + (s.refVideos ? held : 0);
  return byteplusUsd(
    Math.ceil((w * h * (seconds * 24 + 1)) / 1024),
    set.res,
    !!s.refVideos,
    model.version,
  );
}
// Audio, USD. Voice is priced by the characters read (`chars`): ElevenLabs
// v3, v4 and Multilingual v2 at $0.08 per 1,000 and v4 Turbo at $0.04
// (list prices); OpenAI's speech held at its legacy $0.015 per 1,000
// (gpt-4o-mini-tts bills audio tokens it doesn't report back); xAI's Grok TTS
// at $15 per million; Gemini TTS by tokens at about 15 characters and 25
// audio tokens a second. Sound effects and music by the minute; Lyria per
// song (songUsd).
export const AUDIO_USD = {
  elevenVoicePerChar: 0.00008,
  elevenTurboPerChar: 0.00004,
  openaiVoicePerChar: 0.000015,
  grokVoicePerChar: 0.000015,
  // Google's launch price for Gemini 3.8 Flash TTS ends with 2026, then
  // doubles, as Gemini 3.8 Flash's does (its price list, 2026-12-29).
  get gemini() {
    const k = Date.now() < GEMINI_FLASH_RAISE ? 1 : 2;
    return {
      input: 0.5e-6 * k,
      audio: 9e-6 * k,
      tokensPerSecond: 25,
      charsPerSecond: 15,
    };
  },
  sfxPerMinute: 0.12,
  musicPerMinute: 0.15,
  lyriaSong: { 'lyria-4': 0.1, 'lyria-3.5': 0.08 },
};
/** What a song costs on Lyria `version`, in USD. */
export const songUsd = (version) =>
  AUDIO_USD.lyriaSong[version] ?? AUDIO_USD.lyriaSong['lyria-4'];
/** What one character read aloud costs on a voice model (`version`), in
    USD, for the voices billed by the character. */
export function voicePerChar(version) {
  if (version === 'eleven_v4_turbo') return AUDIO_USD.elevenTurboPerChar;
  if (/^eleven_/.test(version || '')) return AUDIO_USD.elevenVoicePerChar;
  if (version === 'gpt-4o-mini-tts') return AUDIO_USD.openaiVoicePerChar;
  if (version === 'grok-tts') return AUDIO_USD.grokVoicePerChar;
  return null;
}
function audioUsd(model, set, s) {
  const chars = Math.max(1, Number(s.chars) || 0);
  if (model.audio === 'voice' && voicePerChar(model.version) != null)
    return chars * voicePerChar(model.version);
  if (model.id === 'gemini-tts') {
    const g = AUDIO_USD.gemini;
    return (
      (chars / 4) * g.input +
      (chars / g.charsPerSecond) * g.tokensPerSecond * g.audio
    );
  }
  if (model.id === 'eleven-sfx')
    return ((set.dur || 5) / 60) * AUDIO_USD.sfxPerMinute;
  if (model.id === 'eleven-music')
    return ((set.dur || 30) / 60) * AUDIO_USD.musicPerMinute;
  if (/^lyria/.test(model.version)) return songUsd(model.version);
  return 0.1;
}
// Gemini Omni Flash, USD per token: input, text and thinking output, video
// output (5,792 tokens a second at 720p; 1.2's price, 2026-12-29). A run
// holds its 15 s maximum and settles on the tokens Google reports.
export const GEMINI_OMNI_USD = {
  input: 1.5e-6,
  text: 9e-6,
  video: 12e-6,
  videoPerSecond: 5792,
};
// Nano Banana 2.1 and 3.0 on the Gemini API, USD per token: input (text and
// images, about 1,120 tokens an image), text and thinking output, image
// output. An image is 1,120 tokens at 1K, 1,680 at 2K and 3,780 at 4K
// ($0.034, $0.050, $0.113; Google's price list, 2026-10-07 for 2.1, the same
// for 3 on 2026-12-09). A run holds a generous guess at its thinking and
// settles on the tokens Google reports.
export const NANO_BANANA_USD = {
  input: 1.5e-6,
  text: 7.5e-6,
  image: 30e-6,
  imageTokens: { '1k': 1120, '2k': 1680, '4k': 3780 },
  refTokens: 1120,
  thinking: { minimal: 600, medium: 1500, high: 4000 },
};
function nanoBananaUsd(set, refs) {
  const p = NANO_BANANA_USD;
  return (
    ((p.imageTokens[set.res] || p.imageTokens['2k']) * p.image +
      (p.thinking[set.effort] || p.thinking.medium) * p.text +
      (500 + refs * p.refTokens) * p.input) *
    (set.n || 1)
  );
}
// MAI-Image-2.6 and its Flash, USD per token of text input, image input and
// image output: $5, $8 and $38 a million, and $1.75, $2.50 and $19 (Microsoft
// Foundry's launch post and OpenRouter's endpoint list, which match,
// 2026-10-10). An image is at most 2,359,296 pixels, 1536 × 1536 (Microsoft
// Learn). Neither says how many tokens an image is. MAI-Image-2.5 billed a
// 1024 × 1024 image as about 1,024 output tokens on OpenRouter, one for each
// 32 × 32 pixels, so a run holds the largest image at that rate (2,304
// tokens), each reference at the same (they're sent no larger,
// server/openrouter.js), and the longest prompt at 1,500. Runs settle on the
// cost OpenRouter reports.
export const MAI_MAX_PX = 2359296;
export const MAI_IMAGE_USD = {
  'microsoft/mai-image-2.6': { text: 5e-6, image: 8e-6, out: 38e-6 },
  'microsoft/mai-image-2.6-flash': { text: 1.75e-6, image: 2.5e-6, out: 19e-6 },
};
const MAI_TOKENS = {
  out: MAI_MAX_PX / 1024,
  ref: MAI_MAX_PX / 1024,
  text: 1500,
};
function maiUsd(version, refs) {
  const p = MAI_IMAGE_USD[version] || MAI_IMAGE_USD['microsoft/mai-image-2.6'];
  const t = MAI_TOKENS;
  return t.out * p.out + t.text * p.text + refs * t.ref * p.image;
}
// MiniMax H3 on Higgsfield: per generated second; a reference run includes
// five images and adds each one after that.
const MINIMAX_H3_USD = { second: 0.13, extraImage: 0.08, included: 5 };
// Kling 3.0 Pro on Higgsfield with sound on: per second (its higher rate).
const KLING_3_PRO_USD = 0.168;
// Kling 3.0 on Kling's API: per second by resolution, with native sound or
// without. Its price list (kling.ai/dev/pricing, 2026-10-10) gives
// resource-package units, 0.9, 1.2 and 3 a second with sound and 0.6, 0.8
// and 3 without, at $0.14 a unit. Runs settle on the billing Kling reports.
export const KLING_3_USD = {
  sound: { '720p': 0.126, '1080p': 0.168, '4k': 0.42 },
  silent: { '720p': 0.084, '1080p': 0.112, '4k': 0.42 },
  unit: 0.14,
};
// Kling 4.0 on Higgsfield, at its standard rates (each route's page,
// 2026-10-24; Higgsfield shows 50% off for now and reports no cost, so runs
// are held and charged at these), per generated second by resolution. With
// a reference video it's cheaper a second but bills the longer of the
// output and the reference videos, each cut to 30 s, so each one holds 30 s
// and the run settles on their lengths, read from the files (kling4Usage).
export const KLING_4_USD = {
  plain: { '720p': 0.157, '1080p': 0.235 },
  withVideo: { '720p': 0.094, '1080p': 0.141 },
  refSeconds: 30,
};
/** What a Kling 4.0 run costs at `res` for `dur` seconds from reference
    videos `refs` seconds long, each cut to 30 s and counted in whole
    seconds; a video whose length isn't known (null) counts 30 s. */
export function kling4Usd(res, dur, refs = []) {
  const r = res === '720p' ? '720p' : '1080p';
  if (!refs.length) return KLING_4_USD.plain[r] * dur;
  const max = KLING_4_USD.refSeconds;
  const seconds = refs.reduce(
    (n, s) => n + (s > 0 ? Math.min(max, Math.ceil(s - 1e-6)) : max),
    0,
  );
  return KLING_4_USD.withVideo[r] * Math.max(dur, seconds);
}
/** A finished Kling 4.0 run's usage, with its cost, from what it was sent
    with (`usage.kling4`: its resolution, length and its reference videos'
    seconds), as Higgsfield reports none; null for any other run. */
export function kling4Usage(usage) {
  const k = usage?.kling4;
  if (!k) return null;
  return { usd: kling4Usd(k.res, k.dur, k.refs || []), kling4: k };
}
// Alibaba's models on Higgsfield, at its standard rates (each model page,
// 2026-10-10; Higgsfield shows 40–50% off for now, and Higgsfield reports
// no cost, so runs are held and charged at these). Video per generated
// second by resolution, whatever its references; Qwen Image 3 per image.
export const ALIBABA_VIDEO_USD = {
  'wan-3.0': { '480p': 0.05, '720p': 0.1, '1080p': 0.2 },
  'wan-3.0-prime': { '480p': 0.068, '720p': 0.14, '1080p': 0.28 },
  'happy-horse-1.1': { '720p': 0.14, '1080p': 0.18 },
};
export const QWEN_IMAGE_USD = { '1k': 0.04, '2k': 0.075 };
// HeyGen's Avatar IV Photo Avatar, per second of output, the same at 720p
// and 1080p (platform.heygen.com/pricing, 2026-11-02). A run holds the
// length its words take read slowly, `charsPerSecond` and a second's lead
// in, and settles on the clip's real length (heygen.js heygenState). One
// that says a wired sound holds the sound's length and the same lead in.
export const HEYGEN_USD = { second: 0.0385, charsPerSecond: 12, lead: 1 };
// HeyGen's Avatar V, per second of output, the same at 720p and 1080p
// (platform.heygen.com/pricing, 2026-11-03). A run holds and settles as an
// Avatar IV run does, at this rate, plus the photo avatar it makes first:
// HeyGen's wallet fell $2.63 for two of them, so `look` each.
export const HEYGEN_V_USD = { second: 0.12, look: 1.32 };
// HeyGen's Avatar 6 and Avatar 6 Turbo, per second of output at each size
// (platform.heygen.com/models/avatar-6, 2026-11-18). A run holds and
// settles as an Avatar V run does, at its size's rate, plus the photo
// avatar it makes first, as Avatar V's.
export const HEYGEN_6_USD = { '1080p': 0.1, '2k': 0.145 };
export const HEYGEN_6_TURBO_USD = { '1080p': 0.05, '2k': 0.0875 };
// What a second costs on each HeyGen model, by the endpoint its runs store:
// one rate, or one for each size it renders at.
export const HEYGEN_SECOND_USD = {
  'heygen/avatar-iv': HEYGEN_USD.second,
  'heygen/avatar-v': HEYGEN_V_USD.second,
  'heygen/avatar-6': HEYGEN_6_USD,
  'heygen/avatar-6-turbo': HEYGEN_6_TURBO_USD,
};
/** What a second costs on the HeyGen model at `endpoint`, at size `res`. A
    size it has no rate for (one not known) is held at its dearest. */
export function heygenSecondUsd(endpoint, res) {
  const rate = HEYGEN_SECOND_USD[endpoint] ?? HEYGEN_USD.second;
  return typeof rate === 'number'
    ? rate
    : (rate[res] ?? Math.max(...Object.values(rate)));
}
// What a run costs before its first second, by endpoint: the photo avatar
// Avatar V and Avatar 6 make first.
export const HEYGEN_SETUP_USD = {
  'heygen/avatar-v': HEYGEN_V_USD.look,
  'heygen/avatar-6': HEYGEN_V_USD.look,
  'heygen/avatar-6-turbo': HEYGEN_V_USD.look,
};
/** The seconds a talking photo's run holds for `chars` of script, or for
    a wired sound `sound` seconds long. */
export const heygenSeconds = (chars, sound) =>
  (Number(sound) > 0
    ? Math.ceil(Number(sound))
    : Math.ceil(Math.max(1, Number(chars) || 0) / HEYGEN_USD.charsPerSecond)) +
  HEYGEN_USD.lead;
// The longest sound HeyGen says in one video (developers.heygen.com,
// audio to video), and the bytes a second a sound whose length isn't known
// yet is taken to run at: a 64 kbps MP3's, about the least speech is kept
// at, so its run holds for longer than it says rather than shorter.
const SOUND_MAX_SECONDS = 30 * 60;
const SOUND_BYTES_A_SECOND = 8000;
/** How long sound file `a` runs, in seconds, for a run's hold: its length
    when it's known (assets' duration_ms), else as long as its bytes could
    be, at most the longest a talking photo says. */
export const soundSecondsOf = (a) =>
  Math.min(
    SOUND_MAX_SECONDS,
    a?.duration_ms > 0
      ? a.duration_ms / 1000
      : Math.max(1, (Number(a?.size_bytes) || 0) / SOUND_BYTES_A_SECOND),
  );
// Black Forest Labs' price list (docs.bfl.ai, 2026-10-10), where a BFL
// credit is a cent. FLUX 3 Image is per image by resolution; FLUX 3 Video
// per second of output by resolution, the same from text or a first frame,
// sound included. BFL reports each task's settled cost, which runs settle
// on (up to what they hold).
export const FLUX_3_IMAGE_USD = { '1k': 0.048, '2k': 0.1, '4k': 0.607 };
export const FLUX_3_VIDEO_USD = {
  '720p': 0.17,
  '1080p': 0.29,
  '2k': 0.4,
  '4k': 0.8,
};
// BFL's names for FLUX 3 Video's resolutions (1280 × 704, 1920 × 1088,
// 2560 × 1440 and 3840 × 2176 at 16:9).
export const FLUX_3_VIDEO_RES = {
  '720p': 'hd',
  '1080p': 'fhd',
  '2k': 'qhd',
  '4k': 'uhd',
};
// Muse Image on Meta's Model API: a flat $0.01 an image, whatever its effort
// or the searches it makes, for the images it returns (Meta's price list,
// 2026-10-10). Meta reports tokens, not cost, so a run settles on this.
export const MUSE_IMAGE_USD = 0.01;

// Meta charges for generated and input video. The 30 s input limit is
// shared across all clips. Images and sound are included in the price.
export const MUSE_INPUT_SECONDS = 30;
export const museVideoUsd = (seconds, inputSeconds = 0) =>
  0.08 * (seconds + Math.min(MUSE_INPUT_SECONDS, inputSeconds));
// Tripo, in its own credits (one cent each): a model from text or an image
// (multiview costs the same as an image), the detailed texture, Ultra (the
// detailed texture plus 20 for Ultra geometry), the rig, each motion, and a
// redraw for 3D (Banana Pro).
// Meshy, in its own credits per task: a draft from text (then texturing it),
// or a textured model from images. The API spends plan credits; the Pro plan
// ($20 for 1,000) is the cheapest with API access, so a credit is held at
// two cents. Larger plans pay less per credit.
export const MESHY_CREDIT_USD = 0.02;
const MESHY = {
  'meshy-7.5': { draft: 20, refine: 10, image: 30 },
  'meshy-7.1': { draft: 20, refine: 10, image: 30 },
  'meshy-6-lite': { draft: 5, refine: 10, image: 15 },
};
// Meshy's rig, and each motion added to it.
const MESHY_RIG = { rig: 5, action: 3 };
/* Tripo's tools for a model that's going somewhere else, in Tripo's own
   credits (a cent each): one price for a canvas node and the 3D editor
   (src/backend/model3d/runs.js reads these). */
export const TOOL_CREDITS = {
  split: 40,
  retexture: 20,
  retopo: { quad: 40, tri: 35 },
  upscale: { hd: 20, ultra: 30 },
  fbx: { keep: 5, quad: 10 },
};
// Retopology's most faces in quads (mesh/decimate v3.0; triangles go to 20,000).
export const RETOPO_QUAD_MOST = 10000;
/** Whether `model` is one of Tripo's tools on a wired model. */
export const modelTool = (model) =>
  !!model?.post && Object.hasOwn(TOOL_CREDITS, model.post);
/** A tool's words for what each of its settings and states is, for the
    canvas and agents. */
export const TOOL_WORDS = {
  split: {
    doing: 'Splitting',
    made: 'Your model in parts will appear here',
    input: 'Model to split',
  },
  retexture: {
    doing: 'Retexturing',
    made: 'Your retextured model will appear here',
    input: 'Model to retexture',
  },
  retopo: {
    doing: 'Remeshing',
    made: 'Your clean mesh will appear here',
    input: 'Model to remesh',
  },
  upscale: {
    doing: 'Upscaling',
    made: 'Your sharper model will appear here',
    input: 'Model to upscale',
  },
  fbx: {
    doing: 'Converting',
    made: 'Your FBX will appear here',
    input: 'Model to convert',
  },
  // (The 3D agent: not one of Tripo's, but a step as they are.)
  agent: {
    doing: 'Changing',
    made: 'The changed model will appear here',
    input: 'Model to change, and references',
  },
};
export const MESH_LABEL = {
  quad: 'Quads',
  tri: 'Triangles',
  keep: 'Its own mesh',
};
export const TEXTURE_LABEL = { hd: 'HD', ultra: '8K Ultra' };
export const FBX_PRESETS = {
  blender: 'Blender',
  '3dsmax': '3ds Max',
  mixamo: 'Mixamo',
  bake_scale: 'Unity or Unreal',
};
/** A polycount in words: "5,000 faces", or Tripo's own. */
export const facesLabel = (v) =>
  v === 'auto' || v == null
    ? 'Tripo chooses'
    : `${Number(v).toLocaleString('en-US')} faces`;
/** What the words of a Rig, Animate or tool node's run are when no one
    writes them: a tool's are made on the server, from what it's run on
    (toolPrompt), and a Retexture's are the person's own. */
export const postBase = (model) =>
  model.words
    ? ''
    : model.post === 'rig'
      ? 'Rig'
      : model.post === 'animate'
        ? 'Animate'
        : model.label;
/** A tool run's words, as the editor's runs have them (server/model3d.js):
    the model it's run on, the tool and how it's set. `name`: the file's. */
export function toolPrompt(model, s, name, words = '') {
  const set = settingsFor(model, s);
  const of =
    String(name || 'Model')
      .split(' · ')[0]
      .replace(/\.glb$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || 'Model';
  const how = {
    split: '',
    retexture: words.trim(),
    retopo: `${set.mesh === 'quad' ? 'quads' : 'triangles'}, ${set.faces === 'auto' ? 'its own polycount' : `${Number(set.faces).toLocaleString('en-US')} faces`}`,
    upscale: TEXTURE_LABEL[set.texture],
    fbx: `for ${FBX_PRESETS[set.preset]}${set.mesh === 'quad' ? ', quads' : ''}`,
  }[model.post];
  return `${of} · ${model.post === 'fbx' ? 'FBX' : model.label}${how ? `: ${how}` : ''}`.slice(
    0,
    4000,
  );
}
const TRIPO = {
  rig: 25,
  motion: 10,
  prep: 15,
};
// A generation by model: from text or a picture with the standard texture,
// and what the detailed texture, and Ultra (that and Ultra geometry), add.
const TRIPO_MAKE = {
  'tripo-3.1': { text: 20, image: 30, detailed: 10, ultra: 30 },
  'tripo-3.5': { text: 40, image: 40, detailed: 10, ultra: 25 },
};
/** Tripo's newest texture model for v3 geometry: sharper faces, and the
    reference's lighting taken out before texturing (delight, on by
    default). The same credits as the texture it replaces. */
export const tripoTexture = (version) =>
  /^v3\./.test(version || '') ? { texture_version: 'v3.5-20260815' } : {};
/** The most triangles Tripo 3.5 is asked for: what 3.1 makes at each detail.
    Left to itself it makes up to 2 million, or 5 million at Ultra, more than
    a run here can download, simplify and store. */
export const tripoFaces = (version, ultra) =>
  /^v3\.5/.test(version || '') ? { face_limit: ultra ? 2000000 : 1500000 } : {};
// Claude's look at a reference image before a 3D run: about 1¢, held at 2.
export const PLAN_CREDITS = 2;
// When Gemini 3.8 Flash's launch price ends.
const GEMINI_FLASH_RAISE = Date.UTC(2027, 0, 1);
// Token-billed page models, USD per million tokens: input, output, cached
// input and cache writes (input's price when not given). A model priced by
// its prompt's length has a `long` price for every token of a request whose
// prompt (cached and cache writes included) is at least `from` tokens.
export const TOKEN_USD = {
  // Anthropic's price list, 2026-12-29. The 5.5 models stay: a declined 5.6
  // request is answered by one, and older runs name them.
  'claude-opus-5-6': { in: 4, out: 20, cached: 0.2, write: 5 },
  'claude-fable-5-2': { in: 8, out: 40, cached: 0.2, write: 10 },
  'claude-sonnet-5-6': { in: 2, out: 10, cached: 0.1, write: 2.5 },
  'claude-opus-5-5': { in: 4, out: 20, cached: 0.2, write: 5 },
  'claude-fable-5-1': { in: 10, out: 50, cached: 0.25, write: 12.5 },
  'claude-sonnet-5-5': { in: 2, out: 10, cached: 0.1, write: 2.5 },
  'claude-haiku-5-5': {
    in: 0.1,
    out: 0.5,
    cached: 0.01,
    write: 0.125,
    long: { from: 100001, in: 0.5, out: 2.5, cached: 0.05, write: 0.625 },
  },
  // OpenAI's price list, 2026-12-29: writing the cache costs a quarter more
  // than plain input, and a prompt over 272,000 tokens doubles the request.
  'gpt-6.3-astra': {
    in: 8,
    out: 40,
    cached: 0.4,
    write: 10,
    long: { from: 272001, in: 16, out: 60, cached: 0.8, write: 20 },
  },
  'gpt-6.2-sol': {
    in: 2,
    out: 10,
    cached: 0.1,
    write: 2.5,
    long: { from: 272001, in: 4, out: 15, cached: 0.2, write: 5 },
  },
  'gpt-6-astra': { in: 10, out: 50, cached: 1, write: 12.5 },
  'gpt-6.1-sol': { in: 2, out: 10, cached: 0.1, write: 2.5 },
  'grok-4.7': {
    in: 2,
    out: 6,
    cached: 0.5,
    long: { from: 200000, in: 4, out: 12, cached: 1 },
  },
  // Kimi caches on its own; a cache write costs input's price (its price
  // list, 2026-10-24: Highspeed's cached input costs what Pro's does).
  'kimi-k3.1-pro': { in: 2, out: 10, cached: 0.2 },
  'kimi-k3.1-pro-highspeed': { in: 4, out: 20, cached: 0.2 },
  'kimi-k3': { in: 3, out: 15, cached: 0.3 },
  // Its guide's prices, 2026-12-29; its default cache write costs input's.
  'kimi-k3.2-flash': { in: 0.3, out: 1.2, cached: 0.006 },
  // Meta's standard tier, 2026-10-10: caching is automatic and free, and a
  // long prompt costs no more.
  'muse-spark-1.3': { in: 1.25, out: 4.25, cached: 0.15 },
  // Meta's price list, 2026-10-12: the same, with a twentieth for cached.
  'muse-wonder-1.0': { in: 4, out: 20, cached: 0.2 },
  // MiniMax's price list, 2026-12-29.
  'minimax-m4': { in: 0.8, out: 3.1, cached: 0.05 },
  // MiniMax's price list, 2026-10-09 (marked permanently half off).
  'minimax-m3': {
    in: 0.3,
    out: 1.2,
    cached: 0.06,
    long: { from: 512001, in: 0.6, out: 2.4, cached: 0.12 },
  },
  // MiniMax's price list, 2026-10-20: a long prompt costs no more.
  'minimax-m3.1-flash': { in: 0.15, out: 0.6, cached: 0.015 },
  // Output includes thinking. Google's launch price runs to the end of
  // 2026, then doubles (its price list, 2026-10-08).
  get 'gemini-3.8-flash'() {
    return Date.now() < GEMINI_FLASH_RAISE
      ? { in: 0.75, out: 3.75, cached: 0.075 }
      : { in: 1.5, out: 7.5, cached: 0.15 };
  },
  // Google's price list, 2026-12-29. Carbon answers Argon's requests too, at
  // the price Argon had since December 1. Both cache on their own, and a long
  // prompt costs no more.
  'gemini-4-carbon': { in: 4, out: 20, cached: 0.2 },
  'gemini-4-argon': { in: 4, out: 20, cached: 0.2 },
  'gemini-helium': { in: 1.5, out: 7.5, cached: 0.075 },
};
// The input a page run is held for, in tokens: the instructions and the
// prompt's own, each reference image (Claude reads one at up to about
// 4,800), each byte of a page it revises (HTML runs 3 to 4 bytes a token)
// and a skill's canvas flow.
const PAGE_INPUT = { base: 3000, perChar: 1 / 3, image: 5000, perByte: 1 / 3 };
/** A page run's price in cents: the most it can cost, the whole of its
    effort's output (pageTokens) and its input. What it cost in the end is
    the tokens it used. */
function pageCredits(model, s) {
  const set = settingsFor(model, s);
  const input = Math.ceil(
    PAGE_INPUT.base +
      (s.chars || 0) * PAGE_INPUT.perChar +
      (s.refs || 0) * PAGE_INPUT.image +
      (s.pageBytes || 0) * PAGE_INPUT.perByte +
      (CONTEXT_FORMATS.includes(set.format)
        ? MAX_CONTEXT * PAGE_INPUT.perChar
        : 0),
  );
  const usd = tokenUsd(model.id, {
    input,
    output: pageTokens(model, set.effort),
  });
  return Math.max(1, cents(usd ?? 0));
}

/** The id of the model that took `id`'s place, or `id` itself: what a chat
    or a picker remembers, and a page left open since before a model was
    retired still asks for. */
export const currentModel = (id) =>
  Object.values(MODELS)
    .flat()
    .find((m) => m.id === id)?.retired || id;

/** What one run of `model` with settings `s` costs, in US cents. Beyond the model's own
    settings, `s` says what feeds the run: `refs` reference images,
    `refVideos` reference videos, `planned` (a 3D run from an image, which
    Claude checks first), `rigged` (animating a model the run's provider
    already rigged), `size` (the [width, height] of the image an upscale doubles),
    `pageBytes` (the pages a code run revises, in bytes), `chars` (the
    prompt's length) and `eurUsd` (today's rate, for Magnific). */
export function creditsFor(model, s = {}) {
  if (!model) return 0;
  // A model its maker switched off costs what the one it runs on does.
  const as = model.runsAs;
  if (as) {
    const now = Object.values(MODELS)
      .flat()
      .find((m) => m.id === as.model);
    return creditsFor(now, { ...s, ...as.set });
  }
  if (model.post === 'agent') return AGENT_STEP_CREDITS;
  const refs = s.refs || 0;
  if (model.audio)
    return Math.max(1, cents(audioUsd(model, settingsFor(model, s), s)));
  if (model.provider === 'meshy' && model.post)
    return cents(
      ((model.post === 'rig' || !s.rigged ? MESHY_RIG.rig : 0) +
        (model.post === 'animate'
          ? actionsOf(s).length * MESHY_RIG.action
          : 0)) *
        MESHY_CREDIT_USD,
    );
  if (model.provider === 'meshy') {
    const m = MESHY[model.id] || MESHY['meshy-7.5'];
    return cents((refs ? m.image : m.draft + m.refine) * MESHY_CREDIT_USD);
  }
  if (modelTool(model)) {
    const set = settingsFor(model, s);
    const price = TOOL_CREDITS[model.post];
    return typeof price === 'number' ? price : price[set.mesh ?? set.texture];
  }
  if (model.provider === 'tripo') {
    const motions = motionsOf(s).length * TRIPO.motion;
    if (model.post === 'rig') return TRIPO.rig;
    if (model.post === 'animate') return (s.rigged ? 0 : TRIPO.rig) + motions;
    const set = settingsFor(model, s);
    const make = TRIPO_MAKE[model.id] || TRIPO_MAKE['tripo-3.1'];
    const base =
      (s.planned ? make.image + PLAN_CREDITS + TRIPO.prep : make.text) +
      (set.res === 'detailed' || set.res === 'ultra' ? make[set.res] : 0);
    return (
      base +
      (set.rigging === 'rig'
        ? TRIPO.rig
        : set.rigging === 'animate'
          ? TRIPO.rig + motions
          : 0)
    );
  }
  if (model.price) return pageCredits(model, s);
  const set = settingsFor(model, s);
  // A GPT Image cutout takes the image's shape, unknown here: it holds a 4:3
  // estimate and settles on the tokens OpenAI reports.
  if (model.provider === 'openai')
    return cents(gptImageUsd(set, model.cutout ? 1 : refs, model.steps));
  if (model.cutout && model.provider === 'ideogram')
    return cents(IDEOGRAM_CUTOUT_USD);
  if (model.provider === 'ideogram')
    return (
      cents(
        set.quality === 'high'
          ? refs
            ? IDEOGRAM_USD.highWithRefs
            : IDEOGRAM_USD.high
          : IDEOGRAM_USD[set.quality] || IDEOGRAM_USD.medium,
      ) * (set.n || 1)
    );
  if (model.id === 'nano-banana-2.1' || model.id === 'nano-banana-3.0')
    return cents(nanoBananaUsd(set, refs));
  if (MAI_IMAGE_USD[model.version]) return cents(maiUsd(model.version, refs));
  if (model.id.startsWith('muse-image-'))
    return cents(MUSE_IMAGE_USD * (set.n || 1));
  if (model.id === 'muse-video-2.0')
    return cents(museVideoUsd(set.dur, s.refVideos ? MUSE_INPUT_SECONDS : 0));
  if (model.id === 'flux-3-image')
    return cents(FLUX_3_IMAGE_USD[set.res] || FLUX_3_IMAGE_USD['4k']);
  if (model.id === 'flux-3-video')
    return cents(
      (FLUX_3_VIDEO_USD[set.res] || FLUX_3_VIDEO_USD['4k']) * (set.dur || 5),
    );
  if (model.layers) return cents(seedreamLayersUsd(model.version));
  // Each image is a request of its own, so its inputs are paid each time.
  if (SEEDREAM_USD[model.version])
    return cents(
      (set.n || 1) *
        seedreamUsd(model.version, seedreamPx(set.res, set.ar), refs),
    );
  if (model.provider === 'magnific')
    return cents(
      (model.cutout ? MAGNIFIC_CUTOUT_EUR : magnificUpscaleEur(s.size)) *
        (s.eurUsd || EUR_USD),
    );
  if (model.id === 'grok-imagine-video')
    return cents(
      (GROK_VIDEO_USD[set.res] || GROK_VIDEO_USD['720p']) * (set.dur || 5) +
        refs * GROK_VIDEO_USD.image,
    );
  if (model.id === 'grok-imagine-video-lite')
    return cents(
      (GROK_LITE_VIDEO_USD[set.res] || GROK_LITE_VIDEO_USD['720p']) *
        (set.dur || 5),
    );
  if (model.id === 'minimax-h3-max')
    return cents(
      minimaxUsd(
        set.res,
        set.dur || 5,
        refs,
        s.refVideos ? MINIMAX_H3_MAX_USD.refSeconds : 0,
      ),
    );
  if (SEEDANCE_BYTEPLUS_USD[model.version])
    return cents(seedanceUsd(set, s, model));
  if (model.id === 'gemini-omni-flash')
    return cents(
      GEMINI_OMNI_USD.videoPerSecond * (set.dur || 10) * GEMINI_OMNI_USD.video +
        // The prompt, an image and the model's thinking: a few thousand tokens.
        2000 * GEMINI_OMNI_USD.text +
        (refs ? 1500 : 0) * GEMINI_OMNI_USD.input,
    );
  if (model.id === 'minimax-h3') {
    // One image is the first frame; more, or any video, is a reference run.
    const reference = refs > 1 || s.refVideos;
    return cents(
      MINIMAX_H3_USD.second * (set.dur || 5) +
        (reference
          ? Math.max(0, refs - MINIMAX_H3_USD.included) *
            MINIMAX_H3_USD.extraImage
          : 0),
    );
  }
  if (model.id === 'kling-3-pro')
    return cents(KLING_3_PRO_USD * (set.dur || 5));
  if (model.id === 'kling-3.0') {
    const p = set.sound === 'off' ? KLING_3_USD.silent : KLING_3_USD.sound;
    return cents((p[set.res] || p['1080p']) * (set.dur || 5));
  }
  // Each reference video holds 30 s, before it's measured.
  if (model.id === 'kling-4.0')
    return cents(
      kling4Usd(set.res, set.dur || 5, Array(s.refVideos || 0).fill(null)),
    );
  if (model.id === 'grok-imagine-2')
    return cents(
      (GROK_IMAGE_USD[set.res] || GROK_IMAGE_USD['2k']) +
        refs * GROK_IMAGE_USD.ref,
    );
  if (model.id === 'soul-2')
    return cents(SOUL_USD[set.res] || SOUL_USD['1080p']);
  if (ALIBABA_VIDEO_USD[model.id]) {
    const p = ALIBABA_VIDEO_USD[model.id];
    return cents(
      (p[set.res] || Math.max(...Object.values(p))) * (set.dur || 5),
    );
  }
  if (model.id === 'qwen-image-3')
    return cents(QWEN_IMAGE_USD[set.res] || QWEN_IMAGE_USD['2k']);
  // HeyGen's models.
  if (providerOf(model.endpoint) === 'heygen')
    return cents(
      heygenSeconds(s.chars, s.soundSeconds) *
        heygenSecondUsd(model.endpoint, set.res) +
        (HEYGEN_SETUP_USD[model.endpoint] || 0),
    );
  return 10;
}
/* The least a page run is likely to cost: the low end of the price shown for
   it, where creditsFor's is the most (pageCredits). Whatever it writes, it reads all
   it's given: its instructions (1,000 to 2,000 tokens), the prompt, each
   reference image (a screenshot reads at about 1,500) and the pages it
   revises, here at the small end of a token (HTML runs 3 to 4 bytes a token,
   prose about 4 characters). And it writes at least a little: a revision of
   one page writes its edits (EDIT_FORMATS), a few hundred tokens with their
   notes; a new page, site or app a few thousand; something smaller (a
   component, an SVG, an article) about 1,500; plain text a few hundred. */
const PAGE_LEAST = {
  base: 1500,
  perChar: 1 / 4,
  image: 1500,
  perByte: 1 / 4,
  out: { edit: 500, page: 4000, small: 1500, text: 300 },
};
const PAGE_FORMATS = ['site', 'website', 'react', 'slides', 'brand', 'system'];
// The share of its most a GPT Image run is likely to cost: over 91 real edits
// the median was 4 cents, where the most was 9 or so at 2K.
const GPT_IMAGE_LEAST = 0.4;
/** A run's price as { min, max }: `max` is creditsFor's, the most it costs;
    for a page run, which costs the tokens it uses, `min` is the least it's
    likely to cost (PAGE_LEAST). GPT Image's costs its tokens too, and
    usually well under its most. Muse Video adds
    4–30 seconds of input when given clips. */
export function creditRange(model, s = {}) {
  const max = creditsFor(model, s);
  if (model?.id === 'muse-video-2.0' && s.refVideos)
    return {
      min: cents(museVideoUsd(settingsFor(model, s).dur, 4 * s.refVideos)),
      max,
    };
  if (model?.provider === 'openai' && model.masks)
    return { min: max && Math.min(max, Math.ceil(max * GPT_IMAGE_LEAST)), max };
  if (model?.post === 'agent') return { min: AGENT_STEP_LEAST, max };
  if (!model?.price) return { min: max, max };
  const set = settingsFor(model, s);
  const format = set.format || 'website';
  const out =
    s.pageBytes > 0 && EDIT_FORMATS.includes(format) && !s.fresh && !s.material
      ? PAGE_LEAST.out.edit
      : format === 'text'
        ? PAGE_LEAST.out.text
        : PAGE_FORMATS.includes(format)
          ? PAGE_LEAST.out.page
          : PAGE_LEAST.out.small;
  const usd = tokenUsd(model.id, {
    input: Math.ceil(
      PAGE_LEAST.base +
        (s.chars || 0) * PAGE_LEAST.perChar +
        (s.refs || 0) * PAGE_LEAST.image +
        (s.pageBytes || 0) * PAGE_LEAST.perByte,
    ),
    output: Math.min(out, pageTokens(model, set.effort)),
  });
  return { min: Math.min(max, Math.max(1, cents(usd ?? 0))), max };
}
/** The exact cost in USD of a token-billed run, from the tokens it used. */
export function tokenUsd(modelId, u = {}) {
  let p = TOKEN_USD[modelId];
  if (!p) return null;
  if (
    p.long &&
    (u.input || 0) +
      (u.cacheWrite || 0) +
      (u.cacheWrite1h || 0) +
      (u.cached || 0) >=
      p.long.from
  )
    p = p.long;
  return (
    ((u.input || 0) * p.in +
      (u.cacheWrite || 0) * (p.write ?? p.in) +
      // An hour's cache entry is written at twice the input price.
      (u.cacheWrite1h || 0) * (p.write1h ?? p.in * 2) +
      (u.cached || 0) * p.cached +
      (u.output || 0) * p.out) /
    1e6
  );
}

/* A chain of Tripo tasks (generate or import, check, rig, animate) runs as
   one job; its progress lives in the job's provider_request_id as
   chain:<base64url JSON>. Stage s, current task t, the model task to rig b,
   the rig task r, skeleton k, motions m, goal go (rig or animate), credits
   used so far c, g when the chain began with a generation, a, the library
   file being rigged or animated, ts, each motion's retarget task, f when
   Tripo works on a copy turned to face its front (see quarterTurn), l when
   Tripo rigs the lean version (at most 150k triangles, under 3 MB) and v, a
   generation kept while its lean version is rigged. A run
   planned from a reference image (plannedSubmit) can go no further than the
   model (go "model"), may start with a redraw for 3D (stage prep, kept as p),
   and carries Tripo's generation options o and Claude's note n. */
const CHAIN_STAGES = ['prep', 'gen', 'import', 'check', 'rig', 'anim'];
export const TASK_ID = /^[\w-]{8,64}$/;
const b64 = (t) =>
  btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const chainId = (st) => 'chain:' + b64(JSON.stringify(st));
export function parseChain(id) {
  const m = /^chain:([\w-]+)$/.exec(String(id || ''));
  if (!m) return null;
  try {
    const st = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')));
    const task = (x) => x == null || TASK_ID.test(x);
    if (
      !CHAIN_STAGES.includes(st.s) ||
      !TASK_ID.test(st.t || '') ||
      !task(st.b) ||
      !task(st.r) ||
      !task(st.a) ||
      (st.f != null && st.f !== 1) ||
      !task(st.p) ||
      !task(st.v) ||
      (st.l != null && st.l !== 1) ||
      (st.n != null && (typeof st.n !== 'string' || st.n.length > 200)) ||
      (st.o != null &&
        (typeof st.o.m !== 'string' ||
          !/^[\w.-]{2,40}$/.test(st.o.m) ||
          ![null, 'standard', 'detailed'].includes(st.o.q ?? null) ||
          (st.o.u != null && st.o.u !== 1))) ||
      // Each motion's retarget, while animating.
      (st.ts != null &&
        (!Array.isArray(st.ts) ||
          !st.ts.length ||
          st.ts.length > MAX_MOTIONS ||
          !st.ts.every((x) => TASK_ID.test(x)))) ||
      !['model', 'rig', 'animate'].includes(st.go) ||
      !Array.isArray(st.m) ||
      !st.m.every((x) => MOTIONS.includes(x)) ||
      !Number.isFinite(st.c)
    )
      return null;
    return st;
  } catch {
    return null;
  }
}
/** The Tripo rig task behind a finished chain job, if it rigged anything. */
export const rigTaskOf = (st) =>
  st ? st.r || (st.s === 'rig' ? st.t : null) : null;

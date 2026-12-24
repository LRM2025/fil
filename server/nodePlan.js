import { claude } from './anthropic.js';
import {
  CODE_FORMATS as ALL_FORMATS,
  ALPHA_FORMATS,
  RETIRED_FORMATS,
  modelsFor,
} from './models.js';
import { voicePlan, voicesText } from './chatActions.js';

// Auto plans sites, pages and the rest; a design system, site data and a
// React app are made on purpose (the canvas's add menu, the Design tab, a
// Code node's format), and a retired format (HTML slides) never.
const CODE_FORMATS = ALL_FORMATS.filter(
  (f) =>
    !['system', 'data', 'react'].includes(f) && !RETIRED_FORMATS.includes(f),
);

/* Auto: Claude Sonnet 5.5 reads a Prompt node and plans the generation nodes
   it should become (how many, of which kind, each with its own prompt). It
   offers up to three readings of the request; the canvas asks which one to
   make before anything runs. When the request depends on something only the
   user has, such as their face or their product, the plan names it as a
   need: the canvas asks for an image of it, or runs a stand-in. A page is
   planned with the images its sections show, which feed it: they run first
   and the page shows them (see HTML_SYSTEM in server/code.js). An audio
   node is a voiceover, a sound effect or music, and runs on a model that
   makes that sound. A code node makes one of the Code formats, and a change
   asked of an attached video or code file is an edit: a node of the same
   kind and format, which the canvas runs on the file's own model and
   settings. */

export const PLAN_KINDS = ['image', 'video', '3d', 'code', 'audio'];
// What an audio node makes, as the audio models name it (server/models.js).
export const PLAN_SOUNDS = ['voice', 'sfx', 'music'];
// How long a sound effect or a piece of music may run, in seconds.
const SECONDS = { sfx: [0.5, 30], music: [15, 300] };
/** The kinds of node a plan can make on a server whose providers are `on`
    (server/providers.js), and the sounds its audio models make. */
export function planKinds(on) {
  const sounds = PLAN_SOUNDS.filter((s) =>
    modelsFor('audio').some((m) => m.audio === s && on[m.provider]),
  );
  const kinds = PLAN_KINDS.filter(
    (k) =>
      ({
        image:
          on.openai ||
          on.ideogram ||
          on.google ||
          on.openrouter ||
          on.higgsfield ||
          on.meta ||
          on.bfl,
        video:
          on.meta ||
          on.xai ||
          on.minimax ||
          on.kling ||
          on.byteplus ||
          on.higgsfield ||
          on.google ||
          on.bfl,
        '3d': on.tripo || on.meshy,
        code: modelsFor('code').some((m) => on[m.provider]),
        audio: sounds.length > 0,
      })[k],
  );
  return { kinds, sounds };
}
// Most nodes one plan can add, readings it can offer and images it can ask
// for.
export const MAX_PLAN_NODES = 8;
// A page's sections, each its own component, can be more.
export const MAX_SECTION_NODES = 16;
const MAX_OPTIONS = 3;
const MAX_NEEDS = 3;
// Images one page can be fed: its section images and a design.
export const MAX_PAGE_IMAGES = 7;
// Shapes any image or video model may take; each node keeps the ones its
// model supports.
const SHAPES = ['4:3', '1:1', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'];
const RIGS = ['off', 'rig', 'animate'];
// Tripo takes 1,024 characters; the rest leave room for a long brief. Audio
// goes by what each sound's models take.
const PROMPT_MAX = { '3d': 1000, image: 1500, video: 1500, code: 3000 };
const SOUND_MAX = { voice: 4000, sfx: 1000, music: 2000 };
const promptMax = (n) =>
  n.kind === 'audio' ? SOUND_MAX[n.sound] : PROMPT_MAX[n.kind];

const KIND_TEXT = {
  image:
    'image: a still image. Photos, illustrations, logos, posters, UI or web design mockups, character art, concept art, wallpapers, textures.',
  video:
    'video: a clip of 5 to 15 seconds, made from text or a start frame. Motion, scenes, product shots that move, short ads.',
  '3d': 'model: one textured 3D object or character as a GLB. Props, products, creatures, vehicles, buildings. A character can be rigged (posable skeleton) or rigged and animated (walk, run, idle and similar preset motions).',
  code: 'code: one self-contained file written in code, in one of these formats. site: a website the studio keeps as its pages, the design system they share and the content they show, edited as a CMS (websites, landing pages, portfolios, blogs, online stores, marketing sites). website: one self-contained HTML page (app screens, dashboards, browser games, interactive demos, data visualisations, or a website asked for as one simple page). component: one HTML UI element on its own (a button, card, form, pricing table, navigation bar, modal, widget). deck: a slide deck for Fil’s Slides editor, kept as data and laid out in a designed theme, which people edit slide by slide, present and export to PowerPoint, Keynote and PDF (presentations, pitch decks, talks, workshops, lessons, keynotes). article: an article written in Markdown, with headings, paragraphs and lists, showing any images that feed it (articles, blog posts, essays, guides, newsletters, documentation). text: plain text with no formatting, just the words (emails, captions, scripts, bios, product descriptions, copy to paste). post: a social post or thread for X, Threads, LinkedIn, Instagram, TikTok or YouTube (a video’s title and description, a Short, a community post), kept as data and shown exactly as that platform shows it, with its links, mentions, hashtags, pictures and videos (tweets, X threads, Threads posts, LinkedIn posts, Instagram captions, TikTok captions, YouTube titles and descriptions, announcements to post). brand: a brand guide laid out as an HTML page: the logo, colour palette, typography, imagery, voice and tone, and the brand applied (brand guidelines, brand books, identity guides). motion: motion design in HTML, an animated piece that plays and loops on its own (logo reveals, title sequences, kinetic typography, animated banners and infographics). svg: an SVG illustration drawn as vector code and kept as an image (icons, logos, flat or line illustrations, diagrams, patterns, badges). three: a Three.js scene, a real-time 3D scene in the browser that can be turned (made in code, not a 3D model file). skill: an agent skill, a SKILL.md of instructions for making a kind of work again, written from what is attached. calendar: a calendar of dated events (deadlines, launches, publish dates, invoices) kept as data and shown as a month and an agenda, colour-coded by partner or project, made from the prompt and the documents attached (content calendars, deadline trackers, launch schedules). tasks: a task list kept as data and shown as a checklist or a board grouped by due date or by partner, its boxes ticked on the canvas, made from the prompt and the follow-ups in the documents attached (to-do lists, follow-ups, action items). kanban: a Kanban board kept as data, columns of cards dragged from one column to the next on the canvas as work moves on, made from the prompt and the documents attached (Kanban boards, Trello-style boards, pipelines, sprint and project boards, content pipelines).',
};
const SOUND_TEXT = {
  sfx: 'one sound effect of up to 30 seconds (game and UI sounds, foley, impacts, ambience)',
  music:
    'one piece of music of up to 5 minutes (soundtracks, themes, songs, jingles, loops)',
  voice:
    'one voiceover read aloud from a script (narration, dialogue, announcements)',
};
export const kindText = (k, sounds) =>
  k === 'audio'
    ? `audio: an audio file: ${sounds.map((s) => SOUND_TEXT[s]).join('; or ')}.`
    : KIND_TEXT[k];

// What Auto is told about the canvas, before the rules of planning.
const INTRO = `You plan nodes for a node-based creative canvas. The user wrote a prompt on a Prompt node and pressed Generate with the medium set to Auto. Decide which generation nodes the prompt should become; each node makes one thing. The user confirms your plan before anything is generated.

`;
/** How to plan nodes from a request: how many, of which kind, the options,
    each node's fields, needs and pages. Auto's system prompt ends with it,
    and so does a chat's (server/chat.js), so both plan alike. */
export const PLAN_RULES = `Prompts are often dictated, so read them for what the user meant, including slips such as "a A tree".

How many nodes: when the prompt asks for a number ("three images", "4 logo ideas"), make exactly that many. When it lists separate things ("a tree, a mountain, the camera"), make one node per thing. When it asks for several of something without a number ("some sound effects", "a few icons"), make a set of four to six distinct ones that cover what they're for, one node each. Otherwise make one node, unless the request clearly needs several kinds of output (for example a character, its turnaround image and a landing page that features it). Never more than ${MAX_PLAN_NODES}, except a page's sections as components (below), at most ${MAX_SECTION_NODES}.

Which kind: follow the words, and when they name a format, that format. "SVG", ".svg", "vector file" or "in code" for a drawing, icon or logo mean code in the svg format: an SVG is written as code, never made as an image. "slides", "slide deck", "deck", "presentation", "pitch deck", "keynote", and "HTML slides" too, mean code in the deck format: Fil's Slides, which is how every deck is made here. "motion design", "motion graphics", "animated logo", "logo reveal", "title sequence", "kinetic typography", "animated banner", "CSS animation" mean code in the motion format. "Three.js", "WebGL", "shader", "interactive 3D scene", "3D website" mean code in the three format. "component", "UI component", "button", "card", "form", "navbar", "widget" mean code in the component format. "article", "blog post", "essay", "newsletter", "Markdown", ".md" mean code in the article format. "tweet", "X post", "X thread", "Twitter thread", "Threads post", "LinkedIn post", "Instagram post", "Instagram caption", "Reel caption", "TikTok caption", "YouTube title", "YouTube description", "YouTube Short", "community post", "social post" and a "thread" of posts mean code in the post format; a TikTok, a Reel or a YouTube video to film is a video. "plain text", ".txt", "email", "caption", "bio" and "copy" on their own mean code in the text format. "brand guide", "brand guidelines", "brand book", "brand identity guide" mean code in the brand format. "calendar of deadlines", "content calendar", "schedule" of dates to keep, "deadline tracker" mean code in the calendar format, and "to-do list", "task list", "follow-ups", "action items", "checklist" of things to do mean code in the tasks format, and "Kanban", "Kanban board", "Trello board", "board of cards", "pipeline" or "sprint board" of work mean code in the kanban format; a calendar or to-do app to build is a website. "website", "landing page", "site", "portfolio", "blog", "online store" mean code in the site format; "web page", "HTML page", "one page", "single page", "app", "dashboard", "game", "interactive demo" mean code in the website format. "3D", "3D model", "GLB", "mesh", "object to rotate" mean a 3D model; "image", "photo", "picture", "render", "illustration", "poster", "logo" mean an image; "video", "clip", "footage", "animation" of a scene mean a video; "sound", "sound effect", "SFX", "foley", "noise" mean an audio sound effect, "music", "song", "soundtrack", "score", "theme tune", "jingle", "beat" mean audio music, and "voiceover", "narration", "voice line", "read aloud" mean an audio voiceover. Sounds and music are audio nodes even when they're for a game, an app or a page: "sound effects for my game" are sound effects, not a page or a game that plays them. A "character" is a 3D model when the prompt is about 3D, games or animation, otherwise an image. When the medium is genuinely unclear, for example "3D objects" could mean 3D models or rendered images of them, offer each reading as its own option.

Options: give one option, or up to ${MAX_OPTIONS} when the request can fairly be read in different ways (medium, format, count or split). The first option is the one recommended, so it is the reading that follows the user's words most closely: when the prompt names a medium or a format, the first option makes exactly that, and other readings come after it. For example, "Create an SVG" first makes an SVG illustration in code; an image in a vector style can come second. An attached reference never outranks what the words ask for. Options differ in what gets made, never in small wording changes.

Each node:
- name: one to three words naming what it makes, for example "Oak tree" or "Hero section".
- prompt: the complete prompt for this node alone, ready to send to the generator. It must stand on its own: describe only what this node makes, never the other nodes or what to leave out. Keep every name, brand, word of copy and fact from the user's prompt exactly as given, keep the user's style and language, and add the concrete detail that kind of generator needs: for an image, subject, composition, lighting, style; for a video, subject, action, camera move and mood; for a 3D model, one object with its form, materials, colours and style, and a neutral A-pose for a character; for a page, its purpose, sections, content and visual style; for a sound effect, that one sound alone: its source, action, materials, space and character, for example "a heavy iron broadsword whooshing through the air and cleaving into bone, close and dry, dark fantasy"; for music, its genre, mood, instruments, tempo and structure, and whether it loops; for a voiceover, only the exact words to read aloud, since the voice reads the whole prompt, keeping any script the user gave word for word. Keep 3D and sound effect prompts under 600 characters and the others under 1200. When the user asks for a transparent PNG or a transparent background, that image's prompt says "on a transparent background": it then runs on a model that makes one.
- shape: the aspect ratio for an image or video ("16:9" for wide scenes and video, "9:16" for phone wallpapers and stories, "1:1" for logos, icons and avatars, "3:4" or "2:3" for portraits and posters), or "default" when nothing calls for one. Always "default" for 3D models, pages and audio.
- rigging: for a 3D character, "rig" when it should be posable or used in a game, "animate" only when the prompt asks for it to move; "off" for everything else.
- sound: for audio, "sfx" for a sound effect, "music" for music, "voice" for a voiceover; "none" for every other kind.
- format: for code, the format the words ask for: "site", "website", "component", "deck", "article", "text", "brand", "motion", "svg", "three" or "skill" ("site" for a website when nothing narrows it, "website" for any other page; "deck" for any slide deck; "skill" only when the prompt asks for a skill or a SKILL.md); "none" for every other kind.
- edit: the number of the attached file this node makes a new version of (see Edits), or 0.
- seconds: how long a sound effect runs, 0.5 to 30 in tenths (0.5 to 3 for a one-shot such as a hit, a footstep or a UI click; 10 to 30 for ambience or a loop), or how long music runs, 15 to 300 (30 unless the prompt asks for a length or a whole song). 0 for voiceovers and every other kind.
- uses and placeholder: see Needs below.
- feeds and design: see Pages below.

Needs: some requests depend on something only the user has and no generator can know: their own face or body ("my portrait photos", "pictures of me", "my headshot"), their pet, child, product, logo, brand mark, artwork, sketch, house, room or a character they already made. List each one under needs, with:
- name: two to four words, for example "Your photo", "Your product" or "Your logo".
- ask: one short sentence asking the user for an image of it and saying what it's for, for example "Add a clear photo of your face so the portraits look like you."
Only list what is the user's own and already exists. Something to be invented is not a need: "a logo for my new café" asks for a new logo, and "a portrait of a woman" is not the user. Most prompts have no needs.
A node that depends on a need lists its index (counting from 0) in uses and gets two prompts. prompt assumes the image is attached as a reference and says how to use it, for example "the person in the reference photo, keeping their face, hair and skin tone exactly as they are". placeholder is the same prompt for when the user has no image: it describes a fitting stand-in instead and never mentions a reference. A 3D model can use one need at most. Nodes that depend on nothing have an empty uses and an empty placeholder.

Pages: a page (a landing page, website or app screen) looks finished with real pictures in it rather than placeholders. When the prompt asks for a page, plan the images its sections show as image nodes that feed it: a hero shot, product photos, feature or service images, a team or testimonial portrait, a background. Go by the page's sections and plan one image for each picture it needs, at most six, each at the shape it appears in (16:9 or 21:9 for a hero or banner, 4:3, 3:2 or 1:1 for cards and features, 1:1 for portraits). Each image's prompt makes that one picture on its own, as a photograph or illustration, never a screenshot or a page layout, and every image shares one visual style so the page holds together. List the page's index (counting from 0 within the option) in each image's feeds. Write the page's prompt as usual; the images reach it as references, so it needn't describe them.
When the request is mainly for a page, offer these options, in this order:
1. The page with its images.
2. The same with a design first: one more image node named "Page design", with design true, a flat screenshot of the whole page from top to bottom at a desktop width (shape "2:3"), showing its layout, sections, type and colours with the real headings and copy; it feeds the page too, as its layout reference.
3. The page alone, with no images.
When the prompt asks only for a page's images, or says to draw everything in code, follow it.
Articles: an article can be fed images the same way, each a picture it shows (a lead image, figures, illustrations), at most four, in one style. When the request is mainly for an article, offer the article alone first and the article with its images second, unless the prompt asks for pictures, when the article with its images comes first. A slide deck, a page or plain text is another reading of an article only when the words leave it open.
Only images feed nodes, and only pages and articles are fed; every other node has an empty feeds and design false.
Sections as components: when the prompt asks for a page's sections as components or separate files ("break it down into sections, each an HTML component", "each section as its own component", "the hero and the pricing as components"), plan one code node in the component format for each section of the page the user attached (or described), in its order from the navigation to the footer, joining none and leaving none out, or only the sections the prompt names. That is a clear request: never ask what it means or what the page should become. Name each for its section ("Navigation", "Hero", "Pricing"). Each prompt says which section of the attached page it makes, alone as one HTML component, and what that section holds (its layout and the kinds of things in it, not its words), then the same words in every node for what they have in common, written for this one component (never naming the other nodes, a shared direction or "every section"): the change the prompt asks for, applied alike to all. The nodes are made apart and must look like one product, so when the prompt asks for a new brand, names, copy or colours without giving them, those words set them once for all: the new brand's name and what it does, a palette of a few colours with hex codes, its typefaces and a line on its voice. When it keeps the page's words, pictures or look, it says so. Plan no images for them. A page's sections made clearer, added, removed or reordered are still one page, and so is a React app, which keeps each section as its own component.

summary: one short sentence saying what this option makes.
context: what the prompt asks for, in two to five words, for example "Tree, mountain and camera".`;
const SYSTEM = INTRO + PLAN_RULES;

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    context: { type: 'string' },
    needs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          ask: { type: 'string' },
        },
        required: ['name', 'ask'],
        additionalProperties: false,
      },
    },
    options: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          nodes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: PLAN_KINDS },
                name: { type: 'string' },
                prompt: { type: 'string' },
                shape: { type: 'string', enum: ['default', ...SHAPES] },
                rigging: { type: 'string', enum: RIGS },
                sound: { type: 'string', enum: ['none', ...PLAN_SOUNDS] },
                format: { type: 'string', enum: ['none', ...CODE_FORMATS] },
                edit: { type: 'integer' },
                seconds: { type: 'number' },
                uses: { type: 'array', items: { type: 'integer' } },
                placeholder: { type: 'string' },
                feeds: { type: 'array', items: { type: 'integer' } },
                design: { type: 'boolean' },
              },
              required: [
                'kind',
                'name',
                'prompt',
                'shape',
                'rigging',
                'sound',
                'format',
                'edit',
                'seconds',
                'uses',
                'placeholder',
                'feeds',
                'design',
              ],
              additionalProperties: false,
            },
          },
        },
        required: ['summary', 'nodes'],
        additionalProperties: false,
      },
    },
  },
  required: ['context', 'needs', 'options'],
  additionalProperties: false,
};
// Auto's plan when it can make voiceovers: also the voice they read in, by
// its name from Voices (voicesText), or ''.
const VOICED_SCHEMA = {
  ...PLAN_SCHEMA,
  properties: { ...PLAN_SCHEMA.properties, voice: { type: 'string' } },
  required: [...PLAN_SCHEMA.required, 'voice'],
};
const VOICE_RULE = `voice: when a voiceover is planned and the prompt names its voice, or describes one (an accent, an age, a style: the closest in Voices by how it sounds), that voice's name from Voices; every voiceover reads in it, and its prompt keeps only the words to read. Otherwise "", and they read in the default.`;

const NOUN = {
  image: ['image', 'images'],
  sfx: ['sound effect', 'sound effects'],
  music: ['music track', 'music tracks'],
  voice: ['voiceover', 'voiceovers'],
  video: ['video', 'videos'],
  '3d': ['3D model', '3D models'],
  character: ['3D character', '3D characters'],
  design: ['page design', 'page designs'],
  code: ['page', 'pages'],
  // Code in its other formats.
  site: ['site', 'sites'],
  component: ['component', 'components'],
  deck: ['slide deck', 'slide decks'],
  slides: ['HTML slide deck', 'HTML slide decks'],
  article: ['article', 'articles'],
  text: ['text', 'texts'],
  post: ['post', 'posts'],
  brand: ['brand guide', 'brand guides'],
  motion: ['motion piece', 'motion pieces'],
  svg: ['SVG illustration', 'SVG illustrations'],
  three: ['Three.js scene', 'Three.js scenes'],
  skill: ['skill', 'skills'],
  calendar: ['calendar', 'calendars'],
  tasks: ['task list', 'task lists'],
  kanban: ['Kanban board', 'Kanban boards'],
  custom: ['Custom node', 'Custom nodes'],
};
/** What a planned node is called, as a key of NOUN. */
const nounOf = (n) =>
  n.kind === '3d' && n.rigging !== 'off'
    ? 'character'
    : n.design
      ? 'design'
      : n.kind === 'audio'
        ? n.sound
        : n.kind === 'code' && NOUN[n.format] && n.format !== 'website'
          ? n.format
          : n.kind;
/** "3 images" or "1 image · 1 3D character · 1 page", in plan order. */
export function planLabel(nodes) {
  const counts = new Map();
  for (const n of nodes) {
    const k = nounOf(n);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return [...counts]
    .map(([k, c]) => `${c} ${NOUN[k][c === 1 ? 0 : 1]}`)
    .join(' · ');
}

const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/* Formats a prompt can name in so many words. The option that makes the
   one named comes first, whatever order Claude gave: "Create SVG" is first
   an SVG illustration. Only words that can't mean anything else here. */
const NAMED = [
  ['svg', /\bsvgs?\b/i],
  ['three', /\bthree\.?js\b|\bwebgl\b/i],
  // A deck is Fil's Slides, HTML slides included.
  ['deck', /\b(slides|slide ?decks?|pitch ?decks?)\b/i],
  ['motion', /\bmotion (design|graphics)\b/i],
  ['skill', /\bskill\.md\b|\bagent skills?\b/i],
  ['brand', /\bbrand (guides?|guidelines|books?)\b/i],
  ['article', /\barticle\b|\bmarkdown\b/i],
  ['text', /\bplain text\b/i],
];
/** The Code format `prompt` names, or null. */
export const namedFormat = (prompt = '') =>
  NAMED.find(([, re]) => re.test(prompt))?.[0] || null;

/** Claude's answer as options the canvas can make: only `kinds` that can run
    here, at most MAX_PLAN_NODES nodes each, and no option repeated. Needs
    no kept node uses are dropped; a node's `uses` index the rest, and its
    `placeholder` is the prompt to run when the user gives no image. An
    image's `feeds` index the pages in its option it goes into, at most
    MAX_PAGE_IMAGES per page; `design` marks a page's design mockup. An
    audio node's `sound` is one of `sounds`, and `dur` says how many seconds
    a sound effect or music runs. A code node's `format` is one of
    CODE_FORMATS. `edit` numbers the attached file (of `sources`, from 1) a
    node makes a new version of: one of the same kind and format, else
    null. Options that make the format the `prompt` names come first, then
    those that edit an attached file. An experimental format is kept only
    where asked (`alpha`); otherwise it's a page. */
export function resolveNodePlan(
  raw,
  kinds = PLAN_KINDS,
  sounds = PLAN_SOUNDS,
  { imageAttached = true, sources = [], prompt = '', alpha = false } = {},
) {
  const asked = (Array.isArray(raw?.needs) ? raw.needs : [])
    .slice(0, MAX_NEEDS)
    .map((n) => ({ name: clean(n?.name, 40), ask: clean(n?.ask, 200) }));
  const options = [],
    seen = new Set();
  for (const o of Array.isArray(raw?.options) ? raw.options : []) {
    const nodes = (Array.isArray(o?.nodes) ? o.nodes : [])
      .map((n, at) => ({ ...n, at }))
      .filter(
        (n) =>
          kinds.includes(n?.kind) &&
          (n.kind !== 'audio' || sounds.includes(n.sound)),
      )
      .map((n) => {
        const uses = [...new Set(Array.isArray(n.uses) ? n.uses : [])]
          .filter((i) => Number.isInteger(i) && asked[i]?.name)
          // Tripo takes one image.
          .slice(0, n.kind === '3d' ? 1 : MAX_NEEDS);
        // A 3D model is made from an image. With none attached and none of
        // the user's own to ask for, the node makes that image instead.
        const asImage = n.kind === '3d' && !imageAttached && !uses.length;
        if (asImage && !kinds.includes('image')) return null;
        const kind = asImage ? 'image' : n.kind;
        const max = promptMax({ ...n, kind });
        const prompt = asImage
          ? clean(`${clean(n.prompt, promptMax(n))} Shown ${MADE_FOR_3D}.`, max)
          : clean(n.prompt, max);
        const span = n.kind === 'audio' && SECONDS[n.sound];
        // (HTML slides are made as Slides now.)
        const named = n.format === 'slides' ? 'deck' : n.format;
        const format =
          kind === 'code'
            ? CODE_FORMATS.includes(named) &&
              (alpha || !ALPHA_FORMATS.includes(named))
              ? named
              : 'website'
            : null;
        // A new version of an attached file is the same kind and format;
        // anything else made from it is a new node.
        const src = Number.isInteger(n.edit) && sources[n.edit - 1];
        const edit =
          src &&
          src.kind === kind &&
          (kind !== 'code' || (src.format || 'website') === format)
            ? n.edit
            : null;
        return {
          kind,
          format,
          edit,
          name: clean(n.name, 40) || null,
          prompt,
          ar: asImage
            ? RIGS.includes(n.rigging) && n.rigging !== 'off'
              ? '3:4'
              : '1:1'
            : ['image', 'video'].includes(n.kind) && SHAPES.includes(n.shape)
              ? n.shape
              : null,
          rigging:
            kind === '3d' && RIGS.includes(n.rigging) ? n.rigging : 'off',
          sound: n.kind === 'audio' ? n.sound : null,
          dur: span
            ? Math.min(
                span[1],
                Math.max(span[0], Math.round(Number(n.seconds) * 10) / 10 || 0),
              )
            : null,
          uses,
          placeholder: uses.length ? clean(n.placeholder, max) || prompt : '',
          design: n.kind === 'image' && n.design === true,
          at: n.at,
          feeds: n.kind === 'image' && Array.isArray(n.feeds) ? n.feeds : [],
        };
      })
      .filter((n) => n?.prompt);
    // A page's sections as components may be more than the usual most.
    nodes.splice(
      nodes.length > MAX_PLAN_NODES &&
        nodes.every((n) => n.kind === 'code' && n.format === 'component')
        ? MAX_SECTION_NODES
        : MAX_PLAN_NODES,
    );
    if (!nodes.length) continue;
    // Feeds point at Claude's numbering; renumber them for the kept nodes.
    const pos = new Map(nodes.map((n, i) => [n.at, i])),
      fed = new Map();
    for (const n of nodes) {
      n.feeds = [...new Set(n.feeds)]
        .map((t) => pos.get(t))
        .filter((t) => {
          if (t === undefined || nodes[t].kind !== 'code') return false;
          fed.set(t, (fed.get(t) || 0) + 1);
          return fed.get(t) <= MAX_PAGE_IMAGES;
        });
      delete n.at;
    }
    const key = JSON.stringify(
      nodes.map((n) => [n.kind, n.format, n.prompt, n.uses, n.feeds]),
    );
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({
      label: planLabel(nodes),
      summary: clean(o.summary, 200),
      nodes: nodes.map((n, i) => ({
        ...n,
        name:
          n.name ||
          `${NOUN[nounOf(n)][0][0].toUpperCase()}${NOUN[nounOf(n)][0].slice(1)} ${i + 1}`,
      })),
    });
    if (options.length === MAX_OPTIONS) break;
  }
  if (!options.length) throw new Error('No nodes could be planned.');
  // What the words name, then an edit of what's attached, leads (a stable
  // sort keeps Claude's order otherwise).
  const named = namedFormat(prompt);
  const rank = (o) =>
    (named && o.nodes.some((n) => n.format === named) ? 2 : 0) +
    (o.nodes.some((n) => n.edit) ? 1 : 0);
  options.sort((a, b) => rank(b) - rank(a));
  // Keep the needs some node uses, numbered in order.
  const used = [
    ...new Set(options.flatMap((o) => o.nodes.flatMap((n) => n.uses))),
  ].sort((a, b) => a - b);
  for (const o of options)
    for (const n of o.nodes) n.uses = n.uses.map((i) => used.indexOf(i));
  return {
    context: clean(raw?.context, 60),
    needs: used.map((i) => asked[i]),
    options,
  };
}

// How an image made to become a 3D model looks: what Tripo and Meshy model
// best from (server/plan3d.js).
const MADE_FOR_3D = `the subject alone, whole and centred (a character full body from head to feet, standing in a relaxed A-pose facing the viewer), on a plain light grey background in even, flat light, with nothing cropped`;

/** What Claude is told about 3D when no image is attached to the Prompt
    node. A 3D model is made from an image, so with none it plans the image
    to make one from, unless the model is of something the user already has
    and will add an image of (a need). */
export function modelNote({ images = 0 } = {}, kinds = PLAN_KINDS) {
  if (images > 0 || !kinds.includes('3d')) return '';
  return `No image is attached to the Prompt node, and a 3D model is made from an image. So don't plan a 3D model from the prompt alone: plan one only when it uses a need, something of the user's that already exists (their character, creature, product or artwork) and that they'll add an image of. When the prompt asks for a 3D model or a game character with nothing of the user's to model, plan the image to make it from instead: one image node showing ${MADE_FOR_3D}, at shape "3:4" for a character and "1:1" for an object. Its summary says it's ready to turn into a 3D model next.`;
}

/** What the user wired into the Prompt node as references, told to Claude:
    every node the plan makes receives them, so they already answer any need
    for the user's own image. */
export function attachedNote({ images = 0, videos = 0, docs = 0 } = {}) {
  const count = (n, noun) => `${n} ${noun}${n > 1 ? 's' : ''}`;
  const files = [
    images && count(images, 'reference image'),
    videos && count(videos, 'reference video'),
  ].filter(Boolean);
  return [
    files.length &&
      `The user attached ${files.join(' and ')} to the Prompt node. Every node you plan receives ${files.length > 1 || images + videos > 1 ? 'them' : 'it'} as a reference (a node ignores what its kind can't use), so the attached image is what the prompt means by the user's own face, product, logo or artwork: list no needs for it, and leave uses and placeholder empty. Write each prompt for a node that has the reference attached and say how to use it, for example "the person in the reference photo, keeping their face, hair and skin tone exactly as they are".`,
    docs &&
      `The user attached ${count(docs, 'document')}; its text goes to every node as reference notes.`,
  ]
    .filter(Boolean)
    .join('\n');
}

// The most of an attached page's outline a plan reads.
const PAGE_OUTLINE_MAX = 6500;
/** What Claude is told of the pages attached to the Prompt node (`pages`,
    each { name, outline, pasted }: server/pageOutline.js), so a plan that
    takes a page apart goes by its real sections. */
export function pagesNote(pages = []) {
  if (!pages.length) return '';
  return `Pages attached to the Prompt node, which every node you plan receives (a code node reads the page whole; one pasted from the web, with a from address, is a copy of a site the user found, made again from a longer outline of it and pictures of it, keeping its pictures, which show from their addresses on the site). An outline of each, its parts and words in order:\n${pages
    .map(
      (p) =>
        `<page name="${String(p.name || '')
          .replace(/"/g, "'")
          .slice(
            0,
            80,
          )}"${p.pasted ? ` from="${String(p.pasted).replace(/"/g, '%22').slice(0, 200)}"` : ''}>\n${String(p.outline || '').slice(0, PAGE_OUTLINE_MAX)}\n</page>`,
    )
    .join('\n')}`;
}

// Most attached files a plan is told it may change, and the most of each
// one's prompt it reads.
export const MAX_SOURCES = 4;
const SOURCE_PROMPT = 2000;
/** The attached videos and code files a plan request lists, as sourcesNote
    reads them, or null when the list isn't one. */
export function planSources(list) {
  if (list == null) return [];
  if (!Array.isArray(list) || list.length > MAX_SOURCES) return null;
  const text = (v, max) =>
    v == null || v === ''
      ? null
      : typeof v === 'string'
        ? clean(v, max)
        : false;
  const out = [];
  for (const x of list) {
    if (!x || typeof x !== 'object' || !['video', 'code'].includes(x.kind))
      return null;
    const format = x.kind === 'code' ? (x.format ?? 'website') : null;
    const model = text(x.model, 80),
      prompt = text(x.prompt, SOURCE_PROMPT),
      ar = text(x.ar, 8);
    if (
      (format && !CODE_FORMATS.includes(format)) ||
      [model, prompt, ar].includes(false) ||
      (x.dur != null &&
        !(typeof x.dur === 'number' && x.dur > 0 && x.dur <= 600))
    )
      return null;
    out.push({ kind: x.kind, format, model, prompt, ar, dur: x.dur ?? null });
  }
  return out;
}

// An attached file the prompt may change, as Claude is told of it.
const SOURCE_NOUN = {
  video: 'a video',
  website: 'an HTML page',
  component: 'an HTML component',
  slides: 'an HTML slide deck',
  deck: 'a slide deck (JSON)',
  kanban: 'a Kanban board (JSON)',
  article: 'an article in Markdown',
  text: 'a plain text',
  post: 'a social post (JSON)',
  brand: 'a brand guide in HTML',
  motion: 'a motion design piece in HTML',
  svg: 'an SVG illustration in code',
  three: 'a Three.js scene',
  calendar: 'a calendar (JSON)',
  tasks: 'a task list (JSON)',
  custom: 'a Custom node (an HTML page run on its tile)',
};
/** What Claude is told of the videos and code files attached to the Prompt
    node (`sources`, each { kind, format, model, prompt, ar, dur }): a
    change asked of one is an edit, made again as the same kind and format
    with the change, which the canvas runs on the file's own model and
    settings. */
export function sourcesNote(sources = []) {
  if (!sources.length) return '';
  const line = (x, i) => {
    const how = [
      x.model && `made with ${x.model}`,
      x.ar,
      x.dur && `${x.dur} seconds`,
    ].filter(Boolean);
    return `${i + 1}. ${SOURCE_NOUN[x.kind === 'video' ? 'video' : x.format || 'website']}${how.length ? ` (${how.join(', ')})` : ''}, ${x.prompt ? `made from this prompt: "${x.prompt}"` : 'uploaded, with no prompt'}`;
  };
  return `Attached files the prompt may ask to change, numbered:
${sources.map(line).join('\n')}

Edits: when the prompt asks to change one of these files (for example "make it night", "slower camera", "change the colours", "fix the headline", "add a pricing section", "make the logo bigger"), it is an edit. Plan one node that makes its new version, of the same kind and, for code, the same format, with edit set to the file's number: it runs again on the file's own model and settings. Its prompt is the file's prompt with the change made, written out whole: keep everything the change doesn't touch, so the result is the same thing with only that change. For a file with no prompt, say what to change and what to keep. An edit of a video or code file is never an image. Offer the edit alone unless the prompt also asks for something else. Every other node has edit 0, as does every node when the prompt only uses a file as a reference for something new.`;
}

/** Up to three ways to turn `prompt` into generation nodes of `kinds`,
    audio nodes making only `sounds`. `references` counts what is attached
    to the Prompt node, and lists in `sources` the videos and code files
    among it (sourcesNote), and `pages` are the pages attached, each with
    its outline (pagesNote). `alpha` keeps experimental formats, so an
    edit of a Custom node stays one. */
export async function planNodes({
  prompt,
  kinds = PLAN_KINDS,
  sounds = PLAN_SOUNDS,
  references,
  pages = [],
  alpha = false,
}) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'plan');
  const voiced = kinds.includes('audio') && sounds.includes('voice');
  const ask = [
    `Kinds of node this canvas can make:\n${kinds.map((k) => `- ${kindText(k, sounds)}`).join('\n')}`,
    kinds.length < PLAN_KINDS.length ||
    (kinds.includes('audio') && sounds.length < PLAN_SOUNDS.length)
      ? `Only plan nodes of these kinds; the others aren't available here.`
      : '',
    attachedNote(references),
    pagesNote(pages),
    sourcesNote(references?.sources),
    modelNote(references, kinds),
    voiced && `${voicesText()}\n${VOICE_RULE}`,
    `Prompt:\n${prompt}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 8000,
    // Splitting a prompt into nodes is a quick judgement; keep thinking light.
    output_config: {
      effort: 'low',
      format: {
        type: 'json_schema',
        schema: voiced ? VOICED_SCHEMA : PLAN_SCHEMA,
      },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content: ask }],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to plan this prompt.'), {
      safe: true,
    });
  if (message.stop_reason === 'max_tokens')
    throw new Error('The plan was too long. Try a shorter prompt.');
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const raw = JSON.parse(text);
  return voicePlan(
    resolveNodePlan(raw, kinds, sounds, {
      imageAttached: (references?.images || 0) > 0,
      sources: references?.sources || [],
      prompt,
      alpha,
    }),
    voiced ? raw.voice : '',
  );
}

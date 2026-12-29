import { hasKey, missingKey } from './keys.js';
import { claude } from './anthropic.js';
import { take, uuid } from './jobs.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { currentModel } from './models.js';
import { DECK_THEMES, DECK_OUTLINE } from './code.js';
import { cleanDeckOps, MAX_OPS } from '../src/backend/deckEdits.js';
import { DECK_W, DECK_H } from '../src/backend/decks.js';

/* The Slides editor's agent (src/backend/deck/DeckAgent.jsx): the canvas's
   chat (server/chat.js), asked from inside the Slides editor, as the 3D
   editor's is (server/model3dChat.js). A message sent there carries `deck`:
   the deck's node, the folder the editor put the deck (its JSON as it is
   now) and a picture of the slide shown in, the slide shown and the things
   picked, and whether the request is about that slide or the whole deck
   (`scope`, as the Agent tab's chip says it, as Design's selected layer
   or page). It isn't placed on the canvas as a Prompt node, since the deck
   it changes is the node. Claude reads the deck with rules for working in
   it and answers with deck_edit: ops on the deck (src/backend/deckEdits.js)
   the editor makes at once, as one step to undo; then, while checks are
   on, the editor shows Claude the slides it changed to check, each check
   a step of the request's task (src/backend/agentTask.js) until a check
   changes nothing or the task's limits run out. Same model and
   history as the canvas's chat. Before a thread starts, Sonnet looks at
   the deck and suggests what to ask (deckIdeas), free. */

// What the editor puts in a message's folder: the deck, and its slides.
export const DECK_FILE = 'deck.json';
export const VIEW_FILES = ['slide.jpg', 'slide2.jpg', 'slide3.jpg'];
// The deck file a message may bring: any deck the editor holds (300 slides
// at most, decks.js; a 124-slide workshop deck was 1 MB as the editor wrote
// it, 2.5 times the 400 KB this once was, and its agent read nothing).
export const DECK_MAX = 12 * 1024 * 1024;
// The most of a deck's JSON a message shows Claude whole, about 60,000
// tokens (what a deck file under the old 400 KB came to). A longer deck is
// shown in short, the slides the message is about whole, and Claude reads
// the others whole with read_slides as it needs them.
export const DECK_WHOLE_MOST = 200000;
// Slides read_slides reads at once, and the most of their JSON it answers.
export const READ_SLIDES_MOST = 20;
export const READ_SLIDES_CHARS = 120000;
export const MAX_PICKED = 40;
// Times the editor shows Claude its change to check, one request without
// a task (an earlier studio's).
export const MAX_CHECKS = 2;
// Checks a message may be: in a task (src/backend/agentTask.js), one a step,
// as many as a task's steps (server/chat.js taskInput).
export const MAX_CHECK = 100;
const ID = /^[\w-]{1,60}$/;
// The Claude a Slides message may pick (the first is the chat's own), and
// how much it thinks.
export const AGENT_MODELS = ['claude-sonnet-5-6', 'claude-opus-5-6'];
export const AGENT_EFFORTS = ['low', 'medium', 'high'];
// What a request is about: the slide shown (and what's picked on it), or
// the whole deck.
export const SCOPES = ['slide', 'deck'];

/** The `deck` a chat message sent from the Slides editor brings, checked:
    `{ node, folder, slide, slides, picked, scope, check, model, effort }`
    (`slides` the ones its pictures show, as many as VIEW_FILES; `scope`
    'slide' or 'deck', what the request is about); undefined without one,
    null when it's wrong. */
export function deckInput(v) {
  if (v === undefined) return undefined;
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    !uuid(v.node) ||
    !uuid(v.folder)
  )
    return null;
  if (!(v.slide == null || (typeof v.slide === 'string' && ID.test(v.slide))))
    return null;
  const slides = v.slides == null ? [] : v.slides;
  if (
    !Array.isArray(slides) ||
    slides.length > VIEW_FILES.length ||
    !slides.every((id) => typeof id === 'string' && ID.test(id))
  )
    return null;
  const picked = v.picked == null ? [] : v.picked;
  if (
    !Array.isArray(picked) ||
    picked.length > MAX_PICKED ||
    !picked.every((id) => typeof id === 'string' && ID.test(id))
  )
    return null;
  const check = v.check == null ? 0 : v.check;
  if (!Number.isInteger(check) || check < 0 || check > MAX_CHECK) return null;
  if (
    !(v.model == null || AGENT_MODELS.includes(currentModel(v.model))) ||
    !(v.effort == null || AGENT_EFFORTS.includes(v.effort))
  )
    return null;
  if (!(v.scope == null || SCOPES.includes(v.scope))) return null;
  return {
    node: v.node,
    folder: v.folder,
    ...(v.slide ? { slide: v.slide } : {}),
    ...(slides.length ? { slides: [...new Set(slides)] } : {}),
    picked: [...new Set(picked)],
    ...(v.scope ? { scope: v.scope } : {}),
    ...(check ? { check } : {}),
    ...(v.model ? { model: currentModel(v.model) } : {}),
    ...(v.effort ? { effort: v.effort } : {}),
  };
}

/** Where a message's deck and slide pictures are. */
export const deckFiles = (ws, m) => ({
  deck: `${ws}/${m.folder}/${DECK_FILE}`,
  views: VIEW_FILES.map((f) => `${ws}/${m.folder}/${f}`),
});

const clip = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** How Claude works in the Slides editor, after the canvas chat's brief.
    `k` is the deck's canvas number. */
export const deckRules = (k) =>
  [
    'Working in the Slides editor:',
    `- They're editing this deck now and see your reply beside it. To change it, set deck_edit with to ${k}, make false. The editor makes your changes as soon as your reply arrives, as one step they can undo, so say in a sentence or two what you changed (it's done, not proposed) and anything you couldn't do. Don't ask before a change you can make; ask only when the request is unclear in a way that changes the result. A question about the deck is answered with deck_edit to -1.`,
    '- "This", "it" and "here" mean the things picked, else the slide shown; "the deck", "every slide" or "all of them" mean every slide.',
    `- Slides are ${DECK_W} × ${DECK_H} pixels; a thing's x and y are its top left. Lay things out as a designer would: inside the slide, the theme's margins kept (128 at the sides, about 96 at the top and bottom), aligned with each other, nothing overlapping by accident, and every text box tall enough for its words (each line is size × lh high; a long line wraps at the box's width). Keep the theme's look: its colours and font roles over new ones.`,
    "- Keep every name, number and word the user gave exactly, and invent no facts or figures. Write in the deck's voice, short: a slide makes one point.",
    "- A picture is only one of the deck's own or one attached to the message, by its facet:asset/… address exactly; never another link. Without one, leave pictures as they are.",
    '- After you change slides, the editor may show you the slides you changed to check: then fix what is off with another deck_edit (overlaps, words cut off or overflowing their box, misalignment, poor contrast, a slide that says too much), or say in one short sentence that it is right and change nothing. When your change went wrong, start the fix with {"op":"undo"}, which takes back everything that change did, then do again what you want to keep, better.',
    '',
    `ops: a JSON array of changes, made in order ("[]" for none, at most ${MAX_OPS}). Slides and things are named by their ids in the deck; a new slide or thing may take an id you make up ("intro", "q3-chart") so later ops can name it.`,
    '{"op":"set","el":"e12","set":{…}} changes a thing: any of its fields below; style merges into its style · {"op":"add","slide":"s3","el":{"type":"text",…}} adds a thing in front · {"op":"remove","el":"e12"} · {"op":"order","el":"e12","to":"front"} (front, back, forward, backward) · {"op":"slide","slide":"s3","set":{"layout":"two","bg":{"color":"card"},"deco":false,"transition":{"fx":"push","dir":"left"},"notes":"…","skip":false}} (a new layout lays its words out again; "bg": null is the theme\'s ground) · {"op":"outline","slide":"s3","outline":{…}} writes the slide again from an outline, as below, keeping its place and notes · {"op":"add_slide","after":"s3","id":"intro","outline":{…}} ("after": "" puts it first; with no "after", last; "els": [things] in place of an outline for a slide laid out by hand) · {"op":"duplicate_slide","slide":"s3","id":"copy"} · {"op":"move_slide","slide":"s3","to":0} (its new place, from 0) · {"op":"remove_slide","slide":"s3"} · {"op":"deck","set":{"title":"…","theme":"paper","look":"sage","mode":"light","fonts":{"display":"Fraunces"},"numbers":true}} (a new theme lays every slide out again in its design) · {"op":"go","slide":"s3"} shows that slide once the changes are made (a new slide shows by itself) · {"op":"undo"} first takes back your previous change.',
    '',
    'Things (els), each { id, type, x, y, w, h, rot, opacity, build }, in front of the ones before them:',
    '- text: "text" (lines split by \\n; **bold**, *italic* and ==accent== within a line) and "style" { font: display, text, mono or a font\'s name; size; weight 100–900; color; align left, center, right or justify; valign top, middle or bottom; lh (line height, as 1.2); ls (letter spacing, as 0.02); upper; italic; list: bullet or number; plate: a colour behind the words; dot: a colour dot before the first line }.',
    '- shape: "shape" (rect, ellipse, line, arrow, triangle, half, dots, rules), "fill" (a colour or null), "stroke", "sw" (its width), "radius" (a rectangle\'s corners).',
    '- image: "src" (facet:asset/<id>), "fit" (cover or contain), "radius", "alt".',
    '- video, page (a web page made in Fil, playing) and model (a 3D model): "src" (facet:asset/<id> of a file of that kind), "fit" (a video\'s), "radius"; a video plays by itself and loops unless "autoplay": false (it waits on its first frame and starts on the slide\'s first click, or as it builds in when it has a build) or "loop": false (it plays once and stays on its last frame). They\'re made with Generate in Format, which you can\'t run: to suggest one, say so. A thing with "making" is being made: leave it be.',
    '- table: "cells" (its rows, each a list of its cells\' words, the first row its header), "head" and "first" (a header row and column, true or false), "stripe", "mark" (a highlighted column\'s index), "lines" (a colour or null), "style" { size, … }.',
    '- chart: "kind" (bar, line or donut), "labels", "series" [{ "name", "values": plain numbers }], "prefix", "suffix", "legend", "values" (numbers on the chart), "grid", "style" { size }.',
    '- link (any thing): a web address, "https://…", that opens in a new browser tab when it\'s clicked as the slides are presented (null takes it off). Only an address the user gave or one in the deck, on the canvas or in what\'s attached; never a made-up one.',
    '- browser: a web page live on the slide, which they can scroll and click in when presenting: "url" (a site\'s https://… address the user gave, or one in the deck, on the canvas or in what\'s attached, never a made-up one; or a page made in Fil, facet:asset/<id>), "frame" (browser, phone, tablet, laptop, desktop or none), "mode" (light or dark, the frame\'s), "fill" (the frame\'s own colour), "shadow" (false for none), "radius" (its corners), "zoom" (the page\'s scale, 1 as it is). Give it the frame\'s own shape: browser 1280 × 800, phone 400 × 820, tablet 740 × 980, laptop 1360 × 860, desktop 1200 × 920. Its "src" is a picture of the page the editor takes: leave it be.',
    '- build: how it comes in, { "fx": "fade", "by": "all", "start": "after" } (fx appear, fade, rise, drop, left, right, pop, zoom, blur, mask, type; by all, line or word; start click, after or with), or null for none.',
    "Colours are the theme's (ink, muted, accent, accentInk, bg, card, line, c1, c2, c3) or #hex.",
    '',
    'An outline (for outline and add_slide) is a slide as words its theme lays out:',
    DECK_OUTLINE,
    '',
    `Themes, for deck's theme: ${DECK_THEMES}`,
  ].join('\n');

/** What a request is about, as the Agent tab's chip said it when it was
    sent: slide `at` (from 0) and the things picked on it (`picked`), or the
    whole deck; '' when it didn't say. */
function scopeLine(scope, at, picked) {
  if (scope === 'slide')
    return `They're working on slide ${at + 1}${picked ? ', on the things picked there' : ''}: change only ${picked ? 'those' : 'that slide'}, unless the message asks for other slides or the whole deck in words.`;
  if (scope === 'deck')
    return 'They’re working on the whole deck: change whichever slides the message is about.';
  return '';
}

/* A long deck in short: the slides a message is about whole, every other
   a line, read whole with read_slides. */

// Things a slide's line names, and the words it shows of each, and of its
// notes.
const SHORT_ELS = 16;
const SHORT_WORDS = 70;
const SHORT_NOTES = 100;
/** `v`'s words on one line, at most `max`, cut with "…". */
const cut = (v, max) => {
  const s = String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
/** Thing `e`'s words, as its line shows them. */
const elWords = (e) =>
  e.type === 'text'
    ? e.text
    : e.type === 'table'
      ? (e.cells || []).flat().join(' · ')
      : e.type === 'chart'
        ? (e.labels || []).join(', ')
        : '';
/** Slide `s` (number `i`, from 0) as a line: its id and layout, its things'
    ids, kinds and first words, and how its notes start. */
function slideLine(s, i) {
  const els = s.els.slice(0, SHORT_ELS).map((e) => {
    const w = cut(elWords(e), SHORT_WORDS);
    return `${e.id} ${e.type}${w ? ` “${w}”` : ''}`;
  });
  const more = s.els.length - els.length;
  const notes = String(s.notes || '').trim();
  return [
    `Slide ${i + 1} (${s.id}) · ${s.layout}${s.skip ? ' · skipped' : ''}: `,
    els.length ? els.join('; ') : 'nothing on it',
    more > 0 ? `; ${more} more` : '',
    '.',
    notes
      ? ` Notes (${notes.length} characters): “${cut(notes, SHORT_NOTES)}”`
      : '',
  ].join('');
}
/** The deck as a message shows it: `json` whole while it's at most
    DECK_WHOLE_MOST long (`short` null); else `json` holds the deck with
    only slides `keep` (ids) and `short` is every slide in order, a line
    each, those kept said to be whole. */
export function deckView(deck, keep = []) {
  const json = JSON.stringify(deck);
  if (json.length <= DECK_WHOLE_MOST) return { json, short: null, kept: [] };
  const held = new Set(keep);
  const { slides, ...rest } = deck;
  const kept = slides.flatMap((s, i) => (held.has(s.id) ? [i] : []));
  return {
    json: JSON.stringify({ ...rest, slides: kept.map((i) => slides[i]) }),
    short: slides.map((s, i) =>
      held.has(s.id)
        ? `Slide ${i + 1} (${s.id}): whole in the JSON above.`
        : slideLine(s, i),
    ),
    kept,
  };
}

/** The tool that reads a long deck's slides whole (deckView): offered
    with a deck shown in short. */
export const READ_SLIDES = {
  name: 'read_slides',
  description: `Reads slides of the deck open in the Slides editor whole, as JSON, as it was when this message was sent: name them by their ids or their numbers (from 1), at most ${READ_SLIDES_MOST} at once. For the slides the message shows in short, before you change them or answer about what they say.`,
  input_schema: {
    type: 'object',
    properties: {
      slides: {
        type: 'array',
        items: { type: 'string' },
        description: 'The slides: their ids, or their numbers as "5".',
      },
    },
    required: ['slides'],
  },
};

/** read_slides on `deck`: the slides `input.slides` names whole, as a
    tool's answer ({ content, is_error }). Slides in `given` (their places,
    from 0; the ones read already this reply, added to as it reads) aren't
    sent again. */
export function readSlides(deck, input, given = new Set()) {
  const asked = (Array.isArray(input?.slides) ? input.slides : [])
    .map((a) => String(a ?? '').trim())
    .filter(Boolean);
  if (!asked.length)
    return {
      content: 'Name the slides to read: their ids, or their numbers.',
      is_error: true,
    };
  const n = deck.slides.length;
  const at = [];
  const unknown = [];
  for (const a of asked.slice(0, READ_SLIDES_MOST)) {
    let i = deck.slides.findIndex((s) => s.id === a);
    if (i < 0 && /^#?\d+$/.test(a)) i = Number(a.replace('#', '')) - 1;
    if (i >= 0 && i < n) {
      if (!at.includes(i)) at.push(i);
    } else unknown.push(a);
  }
  const parts = [];
  const left = [];
  const again = at.filter((i) => given.has(i));
  let used = 0;
  // (Sonnet 5.5 can read one slide three times over before answering: one
  // it has is said to be above, and it goes on.)
  if (again.length && again.length === at.length)
    return {
      content: `You read slide${again.length > 1 ? 's' : ''} ${again.map((i) => i + 1).join(', ')} whole already, above, and ${again.length > 1 ? 'they haven’t' : 'it hasn’t'} changed: make your change in deck_edit now, with no more reads.`,
    };
  for (const i of at) {
    if (given.has(i)) {
      parts.push(`(Slide ${i + 1}: whole above already.)`);
      continue;
    }
    const json = JSON.stringify(deck.slides[i]);
    if (parts.length && used + json.length > READ_SLIDES_CHARS)
      left.push(i + 1);
    else {
      parts.push(`Slide ${i + 1} of ${n}: ${json}`);
      used += json.length;
      given.add(i);
    }
  }
  if (asked.length > READ_SLIDES_MOST)
    parts.push(
      `(At most ${READ_SLIDES_MOST} at once: these are the first ${READ_SLIDES_MOST} named.)`,
    );
  if (left.length)
    parts.push(
      `(Too much at once: read slide${left.length > 1 ? 's' : ''} ${left.join(', ')} next.)`,
    );
  if (unknown.length)
    parts.push(
      `No slide ${unknown.map((a) => `“${cut(a, 60)}”`).join(', ')} in this deck: it has ${n}, numbered 1 to ${n}.`,
    );
  if (at.length > left.length)
    parts.push(
      'You have these slides whole now, as they are: no need to read them again. Make your change in deck_edit.',
    );
  return {
    content: parts.join('\n'),
    ...(at.length ? {} : { is_error: true }),
  };
}

/** The Slides editor's own read for a message about long deck `deck`
    (chatAgent.js `own`): read_slides, what it's doing in words, and the
    slides it has read this reply. */
export function deckReader(deck) {
  const given = new Set();
  return {
    tools: [READ_SLIDES],
    names: new Set([READ_SLIDES.name]),
    run: (use) => readSlides(deck, use.input, given),
    words: (use) => {
      const asked = (
        Array.isArray(use.input?.slides) ? use.input.slides : []
      ).map(String);
      return `Reading slide${asked.length === 1 ? '' : 's'} ${asked.slice(0, 6).join(', ')}`.trim();
    },
  };
}

/** What the editor shows Claude with a message sent from it: deck node
    `n` (its canvas number `k`), the deck as it is now, the slide shown,
    the things picked, whether the request is about that slide or the
    whole deck (`scope`; without one, as "this" says), the pictures sent,
    the pictures attached to put on slides ({ id, name, k }: k the image
    it's shown as, from 0) and how to work there. A check message says
    what the last change did and couldn't; in a task (`task`), the step it
    is. A long deck comes in short (deckView), the slide shown, the ones
    beside it and those pictured (`slides`) whole, and the rest read with
    read_slides, when the reply can (`readable`). */
export function deckEditorText({
  n,
  k,
  deck,
  slide = null,
  slides = [],
  picked = [],
  scope = null,
  views = 0,
  check = 0,
  attached = [],
  task = null,
  readable = true,
}) {
  const name = String(n?.name || 'Slides').replace(/"/g, "'");
  if (!deck?.slides)
    return [
      `<deck_editor deck="#${k}" name="${name}">`,
      'Its slides couldn’t be read just now: say so, and change nothing.',
      '</deck_editor>',
    ].join('\n');
  const at = Math.max(
    0,
    deck.slides.findIndex((s) => s.id === slide),
  );
  const shown = deck.slides[at];
  const view = deckView(
    deck,
    [...slides, ...[at - 1, at, at + 1].map((i) => deck.slides[i]?.id)].filter(
      Boolean,
    ),
  );
  const nums = view.kept.map((i) => i + 1);
  const whole = view.short
    ? [
        `The deck is long (${deck.slides.length} slides), so its JSON below holds only slide${nums.length > 1 ? 's' : ''} ${nums.join(', ')} whole, the ones this is about; after it, every slide in order, the others in short: their things' ids, kinds and first words (“…” where they go on) and how their notes start.`,
        readable
          ? `Before you change a slide in short, or say what it says, read it whole with read_slides (by ids or numbers, ${READ_SLIDES_MOST} at most at once, several calls at once when you need more): change only what you've read whole.`
          : 'This reply can’t read the slides in short whole: change them only where their line is enough (moving, reordering or removing them, or a thing whose words show whole), and say what you couldn’t do without reading them.',
        'The deck (its JSON, those slides whole):',
        view.json,
        '',
        'Every slide, in order:',
        ...view.short,
      ]
    : ['The deck (its JSON):', view.json];
  const els = new Map(deck.slides.flatMap((s) => s.els.map((e) => [e.id, e])));
  const sel = picked
    .filter((id) => els.has(id))
    .map((id) => {
      const e = els.get(id);
      const words = e.type === 'text' ? ` “${clip(e.text, 60)}”` : '';
      return `${e.type}${words} (${id})`;
    });
  return [
    `<deck_editor deck="#${k}" name="${name}">`,
    check
      ? `This is the editor showing you your change to check (${task ? `step ${task.step} of at most ${task.of} of the task` : `check ${check} of ${MAX_CHECKS}`}${(task ? task.step >= task.of : check >= MAX_CHECKS) ? ': the last, so if a fix might go wrong, keep the change you have' : ''}). The message says what your change did and anything that couldn't be made.`
      : '',
    `The slide shown: ${at + 1} of ${deck.slides.length} (${shown?.id}).`,
    sel.length ? `Picked: ${sel.join(', ')}.` : 'Nothing is picked.',
    check ? '' : scopeLine(scope, at, sel.length > 0),
    views
      ? check
        ? `The first ${views > 1 ? `${views} images are the slides` : 'image is the slide'} your change touched, as they show now.`
        : 'The first image is the slide shown, as they see it.'
      : '',
    attached.length
      ? `Pictures attached to the message, to put on slides by their address: ${attached.map((a) => `“${clip(a.name, 80).replace(/"/g, "'")}”${a.k >= 0 ? ` (image ${a.k + 1})` : ''} facet:asset/${a.id}`).join('; ')}.`
      : '',
    ...whole,
    '',
    deckRules(k),
    '</deck_editor>',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** A reply's deck_edit as the editor makes it, or null: `to` (the deck's
    node id), `summary`, `ops` in order, `undo` (its previous change taken
    back first). `node` is the deck the message was sent about, `ids` its
    slides' and things' (deckEdits.js deckIds). */
export function deckOfReply(raw, { node, ids }) {
  if (!raw || typeof raw !== 'object' || raw.to == null || raw.to < 0)
    return null;
  let list = [];
  try {
    const got = JSON.parse(raw.ops || '[]');
    if (Array.isArray(got)) list = got;
  } catch {
    list = [];
  }
  const ops = cleanDeckOps(list, ids);
  const undo = ops[0]?.op === 'undo';
  const rest = ops.filter((o) => o.op !== 'undo');
  if (!rest.length && !undo) return null;
  return {
    to: node,
    summary: clip(raw.summary, 200),
    ...(undo ? { undo: true } : {}),
    ops: rest,
  };
}

/** The line a reply's Slides edit leaves in the chat's history. */
export function deckPast(m) {
  const e = m.plan?.deck;
  if (!e) return '';
  return `\n\n[Slides edit: ${e.summary || `${e.ops.length} change${e.ops.length === 1 ? '' : 's'}`}.]`;
}

/* Ideas: what to ask the agent, from the deck as it is. */

export const IDEAS_COUNT = 5;
export const IDEA_MAX = 80;
const IDEAS_SEEN_MOST = 20;
const OUTLINE_MAX = 40000;
const IMAGE_MAX = 400 * 1024;
export const DECK_IDEAS_BODY_MAX =
  OUTLINE_MAX * 2 + IMAGE_MAX + IDEAS_SEEN_MOST * IDEA_MAX * 2 + 8 * 1024;
const IDEAS_SCHEMA = {
  type: 'object',
  properties: { ideas: { type: 'array', items: { type: 'string' } } },
  required: ['ideas'],
  additionalProperties: false,
};
const IDEAS_SYSTEM = `You look at a slide deck open in Fil's Slides editor and suggest what its owner could ask the editor's agent to make it better.

You get the deck's name, its design, its words slide by slide (the outline) and a picture of the slide they're on. Read the words closely and look at the picture: what the talk is for, and where it's weak: a slide that says too much, a weak or missing opening or close, a point with no number or example behind it, slides that look alike in a row, words that could be a chart, a table or a timeline, crowded or unbalanced layouts, missing speaker notes.

The agent changes the deck directly: it rewrites slides and their words, adds, reorders and removes slides, changes layouts, styles text and shapes, makes tables and charts from numbers the deck gives, writes speaker notes, and changes the theme, colours and fonts.

Suggest ${IDEAS_COUNT} improvements for this deck, each one thing the agent can do and each different: its story, a slide that needs work, its design, and its notes. Prefer the slide they're on for one or two. Never suggest what it already has, or inventing facts or figures it doesn't give.

Write each as the deck’s maker would ask it: a short imperative request, at most 60 characters, naming slides by what they say or their number ("the pricing slide", "slide 3"), never by ids. No numbering, no full stop at the end. In English.`;

/** Whether `body` is a well-formed deck ideas request. */
export function validDeckIdeas(body) {
  const short = (v, max) => typeof v === 'string' && v.length <= max;
  return (
    uuid(body?.workspaceId) &&
    (body.canvasId == null || uuid(body.canvasId)) &&
    (body.name == null || short(body.name, 200)) &&
    short(body.outline, OUTLINE_MAX) &&
    !!body.outline.trim() &&
    (body.theme == null || short(body.theme, 60)) &&
    (body.slide == null ||
      (Number.isInteger(body.slide) && body.slide >= 1 && body.slide <= 300)) &&
    (body.image == null ||
      (short(body.image, IMAGE_MAX) && /^\/9j\//.test(body.image))) &&
    (body.previous == null ||
      (Array.isArray(body.previous) &&
        body.previous.length <= IDEAS_SEEN_MOST &&
        body.previous.every((d) => short(d, IDEA_MAX * 2))))
  );
}

/** Claude's ideas as the tab shows them: short lines, none twice or from
    `previous`, `IDEAS_COUNT` at most. */
export function deckIdeasFrom(raw, previous = []) {
  const seen = new Set(previous.map((d) => clip(d, IDEA_MAX).toLowerCase()));
  const out = [];
  for (const d of Array.isArray(raw) ? raw : []) {
    if (typeof d !== 'string') continue;
    const idea = clip(d, IDEA_MAX + 40)
      .replace(/^(?:[-*•]|\d+[.)])\s*/, '')
      .replace(/\.+$/, '');
    if (!idea || idea.length > IDEA_MAX || seen.has(idea.toLowerCase()))
      continue;
    seen.add(idea.toLowerCase());
    out.push(idea);
    if (out.length === IDEAS_COUNT) break;
  }
  return out;
}

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
/** Claude Sonnet's answer to `content`, as `schema`. */
async function askSonnet(system, content, schema) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'deck-plan');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 1500,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw fail('Claude declined this. Try again.');
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** Ideas for the deck in `body` (validDeckIdeas): { ideas }. `ask` is
    Claude, or a stand-in in tests. */
export async function askDeckIdeas(body, ask = askSonnet) {
  const previous = (body.previous || [])
    .map((d) => clip(d, IDEA_MAX))
    .filter(Boolean);
  const lines = [
    `The deck: ${clip(body.name, 200) || 'Untitled'}${body.theme ? ` (its design: ${clip(body.theme, 60)})` : ''}`,
    body.slide ? `They’re on slide ${body.slide}, in the picture.` : '',
    '',
    'Its words, slide by slide:',
    body.outline,
  ];
  if (previous.length)
    lines.push(
      '',
      'Ideas they’ve seen already (suggest others):',
      ...previous.map((d) => `- ${d}`),
    );
  const content = [
    ...(body.image
      ? [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: body.image,
            },
          },
        ]
      : []),
    { type: 'text', text: lines.filter((l, i) => l || i > 1).join('\n') },
  ];
  const ideas = deckIdeasFrom(
    (await ask(IDEAS_SYSTEM, content, IDEAS_SCHEMA))?.ideas,
    previous,
  );
  if (!ideas.length)
    throw fail('Claude had no ideas for this deck. Try again.', 502);
  return { ideas };
}

/** The studio's deck ideas request, for `user`: a helper call, free. */
export async function deckIdeas(admin, scoped, user, body) {
  if (!hasKey('anthropic')) throw missingKey('anthropic', '');
  if (!validDeckIdeas(body)) throw fail('Invalid ideas request.');
  const access = await accessIn(scoped, admin, user, body.workspaceId);
  if (!canEdit(access.role)) throw fail('Editor access is required.', 403);
  take(
    await admin.rpc('claim_generation_helper', {
      u: user.id,
      w: body.workspaceId,
      action_name: 'deckIdeas',
    }),
  );
  return askDeckIdeas(body);
}

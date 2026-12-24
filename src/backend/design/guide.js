/* Learning Design where it's used: the first-open guide on the stage
   (DesignGuide.jsx), its steps and what's kept of them for each person, where
   it sits so it never covers what's being worked on, and the suggestions the
   Agent panel offers for what's selected. Pure: nothing here touches a page
   or the browser's storage. */

import { LOOKS } from './looks.js';

/** The guide's steps, in order. Each is ticked when it's done by any way in
    (the editor says so where the thing itself happens), not only by its Show
    me; `hint` is said under the next step to do. */
export const STEPS = [
  {
    id: 'text',
    label: 'Edit words in place',
    hint: 'Double-click any text on the page and type.',
  },
  {
    id: 'ask',
    label: 'Ask the agent about a layer',
    hint: 'Select a layer, then ask in Agent: a question changes nothing.',
  },
  {
    id: 'insert',
    label: 'Insert a section',
    hint: 'Hero, pricing, quotes and more, in this site’s look.',
  },
  {
    id: 'look',
    label: 'Try a look',
    hint: 'The site in other colours and type, nothing kept until you say.',
  },
  {
    id: 'check',
    label: 'Check the page',
    hint: 'A review with notes on its layers. Changes nothing.',
  },
  {
    id: 'play',
    label: 'Preview in Play',
    hint: 'Play shows the page as visitors will. Download gives you its files, to host anywhere.',
  },
];
const IDS = new Set(STEPS.map((s) => s.id));

/** What's kept for a person: the steps done, whether it was put away for
    good (`closed`) or made small, and when it last changed (`at`, ms; 0 for
    a state from before it was kept on the account). Anything else read back
    is dropped. */
export function guideState(raw) {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      v = null;
    }
  }
  const done = Array.isArray(v?.done)
    ? [...new Set(v.done.filter((id) => IDS.has(id)))]
    : [];
  const at = Number(v?.at);
  return {
    done,
    closed: !!v?.closed,
    small: !!v?.small,
    at: Number.isFinite(at) && at > 0 ? Math.round(at) : 0,
  };
}

/** Whether `state` holds anything of a person's: a step done, put away or
    made small. */
export const guideTouched = (state) =>
  !!state && (state.done.length > 0 || state.closed || state.small);

/** Which of this browser's copy (`here`) and the account's (`account`,
    null when it has none) a person's guide goes by: the one changed last.
    A copy from before it was kept on the account (no `at`) loses to the
    account's, and is the one when the account has none. */
export function newerGuide(here, account) {
  if (!account) return here;
  return (here?.at || 0) > (account.at || 0) ? here : account;
}

/** `state` with step `id` done (the same object when it was already). */
export function withDone(state, id) {
  if (!IDS.has(id) || state.done.includes(id)) return state;
  return {
    ...state,
    done: STEPS.map((s) => s.id).filter(
      (s) => s === id || state.done.includes(s),
    ),
  };
}

/** Whether every step is done. */
export const allDone = (state) => STEPS.every((s) => state.done.includes(s.id));

/** The first step not done yet, or null. */
export const nextStep = (state) =>
  STEPS.find((s) => !state.done.includes(s.id)) || null;

/** Opened again (Help, or the list of keys): shown, its ticks kept, unless
    every step was done, when it starts over. */
export const reopened = (state) => ({
  done: allDone(state) ? [] : state.done,
  closed: false,
  small: false,
});

// Room kept from the stage's edges, and around what it must not cover.
const EDGE = 12;
const CLEAR = 8;

const meets = (a, b) =>
  a.left < b.left + b.width + CLEAR &&
  b.left < a.left + a.width + CLEAR &&
  a.top < b.top + b.height + CLEAR &&
  b.top < a.top + a.height + CLEAR;

/** Where the card (`w` × `h`) goes on a stage `sw` × `sh` (stage pixels):
    its bottom right corner, else its bottom left, top right or top left,
    the first clear of every box in `avoid` ({ left, top, width, height }:
    the selection, its floating bar, a bar along the stage's top). Null
    when no corner is clear: it waits out of sight. */
export function guideCorner([sw, sh], [w, h], avoid = []) {
  if (!(sw > 0 && sh > 0)) return null;
  const right = sw - w - EDGE,
    bottom = sh - h - EDGE;
  // (A stage too small to hold it has no corner for it.)
  if (right < EDGE || bottom < EDGE) return null;
  const spots = [
    { corner: 'br', left: right, top: bottom },
    { corner: 'bl', left: EDGE, top: bottom },
    { corner: 'tr', left: right, top: EDGE },
    { corner: 'tl', left: EDGE, top: EDGE },
  ];
  const boxes = avoid.filter((r) => r && r.width > 0 && r.height > 0);
  return (
    spots.find(
      (s) =>
        !boxes.some((r) =>
          meets({ left: s.left, top: s.top, width: w, height: h }, r),
        ),
    ) || null
  );
}

/* ---------- suggestions in the Agent panel ---------- */

/** What's selected, as the suggestions read it: 'none', 'picture', 'text',
    'section' or 'other', from the one element selected (`el`: its
    `localName`, whether it holds text, whether it's one of the page's parts:
    `part`). */
export function selectionKind({
  count = 0,
  tag = '',
  text = false,
  part = false,
} = {}) {
  if (!count) return 'none';
  if (count > 1) return 'other';
  if (tag === 'img') return 'picture';
  if (/^(section|header|footer|article)$/.test(tag) || part) return 'section';
  if (text) return 'text';
  return 'other';
}

/** A look to try that's unlike the page: a dark one for a light page, a
    light one for a dark page (`bg`, its background colour as #rrggbb). */
export function lookToTry(bg) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(bg || '').trim());
  const lum = m
    ? [0, 2, 4]
        .map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
        .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
    : 1;
  const dark = lum < 0.4;
  return {
    look: LOOKS.find((l) => l.id === (dark ? 'paper' : 'midnight')),
    darker: !dark,
  };
}

/** The suggestions for what's selected (`kind`, selectionKind's), as many
    as fit (`most`), each { key, label }: the editor says what each does.
    `can` says what this page offers: review, look ('darker' or 'lighter'),
    section (Insert's sections), alt (the picture is a library one), words
    (quick rewrites), page (new pages of the site), ask (the agent edits).
    `review` adds Review this page to a selection's (on its own, it's the
    first). */
export function suggestionsFor(
  kind,
  can = {},
  { review = true, most = 4 } = {},
) {
  const out = [];
  const add = (on, key, label) => on && out.push({ key, label });
  if (kind === 'none') {
    add(can.review && review, 'review', 'Review this page');
    add(
      !!can.look,
      'look',
      can.look === 'lighter' ? 'Try a lighter look' : 'Try a darker look',
    );
    add(can.section, 'testimonials', 'Add a testimonials section');
    add(can.page, 'about', 'Create an About page');
    add(can.ask && !can.page, 'hero', 'Make the hero heading two lines');
  } else {
    if (kind === 'picture') {
      add(can.ask, 'regen', 'Regenerate this picture');
      add(can.alt, 'alt', 'Write alt text');
    } else if (kind === 'text') {
      add(can.words, 'shorter', 'Rewrite it shorter');
      add(can.words, 'clearer', 'Make it clearer');
      add(can.ask && !can.words, 'shorter-ask', 'Rewrite it shorter');
    } else if (kind === 'section') {
      add(can.ask, 'tighter', 'Make this section tighter');
      add(can.section, 'testimonials', 'Add a testimonials section after it');
    } else add(can.ask, 'better', 'What would make this better?');
    add(can.review && review, 'review', 'Review this page');
  }
  return out.slice(0, most);
}

/** What a suggestion sent to the agent says, by its key (the others are
    done in the editor itself, free). */
export const SENT = {
  regen: 'Regenerate this picture',
  tighter:
    'Make this section tighter: less space around and between its parts, keeping its look.',
  better: 'What would make this better?',
  hero: 'Make the hero heading two lines',
  about: 'Create an About page',
  'shorter-ask': 'Rewrite it shorter, saying the same.',
};

import { claude } from './anthropic.js';
import { readsText } from './agentReads.js';

export { MAX_PLAN } from '../src/backend/design/agentModes.js';

/* Three things the Design tab's agent asks Claude Sonnet 5.6 for besides
   its edits, each free (the helper allowance) and quick:
   - a plan (plan mode, as Lovable's and Claude Code's): before a change is
     priced, what the edit will do, step by step, which the person reads,
     refines by replying, then builds; the approved plan goes to the edit
     as its `plan` (server/code.js agentTexts);
   - directions (variations): two to four clearly different takes on one
     request, each made by an edit of its own from the same page and
     compared side by side on the stage before one is used;
   - a look at the result: once an edit lands, pictures of the page (at a
     desktop's width, and a phone's) beside what was asked, to say whether
     it did it and what a person would see is wrong, with an instruction
     that fixes it, sent as the next edit only when the person asks. */

export const MAX_PLAN_STEPS = 8;
export const MIN_DIRECTIONS = 2;
export const MAX_DIRECTIONS = 4;
// A look's pictures (base64 JPEGs) and how big one may be.
export const LOOK_SHOTS_MOST = 3;
export const LOOK_SHOT_MAX = 600 * 1024;
export const LOOK_BODY_MAX =
  LOOK_SHOTS_MOST * (LOOK_SHOT_MAX + 200) + 32 * 1024;
const MAX_ISSUES = 5;

const clean = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const CONTEXT = `You work with the agent of a web page in the studio's Design tab. The agent edits the page's code, each edit saved as a new version the person can undo or restore. You see what they ask, the page's outline (its sections and words, in order), the layer they've selected when they have, and the conversation so far.`;

const PLAN_SYSTEM = `${CONTEXT}

The person asked to see a plan before anything is built. Write the plan the agent's edit will follow, for them to read before they say build it: what changes on the page, step by step, in their order on the page, each concrete enough to check against the result (the section, what it says or shows, its layout, colours and type in the page's own terms), and nothing they didn't ask for. Keep what the page has unless the request changes it, and say so where a reader might wonder ("The rest of the page stays as it is."). When the conversation holds an earlier plan and they now reply to it, write the plan again with their changes, whole.

summary: one sentence on what the edit does, 30 words at most.
steps: two to ${MAX_PLAN_STEPS} steps, each a short title (a few words) and a detail (one or two sentences).
questions: at most two short questions, only where the request leaves out something the edit can't decide well on its own (which product, which section); empty otherwise. The steps still say what the edit will do meanwhile.`;

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, detail: { type: 'string' } },
        required: ['title', 'detail'],
        additionalProperties: false,
      },
    },
    questions: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'steps', 'questions'],
  additionalProperties: false,
};

const DIRECTIONS_SYSTEM = `${CONTEXT}

The person wants to compare a few directions for their request side by side before they pick one: each direction is made by an edit of its own, from the same page. Write {n} directions that each do what they asked and differ from each other clearly and visibly (layout, type, colour, imagery, tone or density), the way a designer shows a client real options, never three tints of one idea. Keep to what they asked: a request about one section changes that section in each, and every direction keeps the page's content, brand and anything the request doesn't touch. Where they asked for something specific (a colour, a word), every direction has it.

name: two to four words naming the direction ("Bold editorial", "Soft and airy").
brief: two to four sentences telling the edit exactly how this direction does the request: what changes and how it looks, in the page's own terms.`;

const DIRECTIONS_SCHEMA = {
  type: 'object',
  properties: {
    directions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, brief: { type: 'string' } },
        required: ['name', 'brief'],
        additionalProperties: false,
      },
    },
  },
  required: ['directions'],
  additionalProperties: false,
};

const LOOK_SYSTEM = `The agent of a web page in the studio's Design tab just edited the page's code for what a person asked. You see what they asked (and the plan it followed, when there was one), what the edit says it did, then pictures of the page as it is now: drawn at a desktop's width, top to bottom, and at a phone's. The pictures are drawn by the browser from the page's code, so a picture or font that hasn't loaded can show as a blank box or a fallback font: don't fault that.

Judge it as a demanding designer checking the work before handing it back:
1. Did the edit do what was asked? Name anything asked for that isn't there, or is there but different.
2. Is anything visibly broken, on either width: words cut off, overlapping or running out of their box, unreadable (too small, too little contrast), parts overlapping that shouldn't, an empty or collapsed section, something sticking out of the page sideways, a layout fallen apart on the phone, a picture squashed or stretched.
Fault nothing else: never taste, style or choices the request left to the agent.

ok: true when it did what was asked and nothing is visibly broken.
summary: one short sentence to the person, 30 words at most, on what you saw ("The hero now reads in two lines and the buttons sit side by side at both widths.", or what's wrong).
issues: the faults above you see, most serious first, each in a few words with where it is ("Phone: the pricing cards overflow to the right"); empty when ok.
fix: when there are issues, one instruction to the agent's next edit that mends them, in the page's own terms (the section, the element, what to change), changing nothing else; empty when ok.`;

const REVIEW_SYSTEM = `You review a web page in the studio's Design tab as a demanding art director would, before it goes out. You see pictures of the page at a desktop's width and a phone's, its outline, and the names of its layers. The phone's picture shows only the top of the page: note only what the pictures show, never what you can't see in them.

Score it out of 10, nothing rounded up:
10 best in class, something you'd study; 9 excellent, a trained eye finds almost nothing; 8 polished and intentional, only minor nits; 7 good, with a noticeable flaw; 6 works and reads clearly, with visible rough edges; 5 the idea is there, the execution distracts; 3 to 4 broken or wrong in places; 0 to 2 missing, or barely works.

Look at hierarchy, spacing and rhythm, type, colour and contrast, how consistent it is, and how it holds up on a phone.

summary: one sentence to the person, 30 words at most, on what holds the page back or what makes it work.
notes: what would raise the score most, most important first, 8 at most. Only what you can see in the pictures, never a guess at what isn't shown. Each with:
- layer: the name of the layer it's about, exactly as listed; empty when it's about the whole page.
- where: "Desktop", "Phone" or "Both".
- note: what's wrong, in plain words, 25 words at most.
- fix: one instruction to the page's agent that mends it, in the page's own terms, changing nothing else.
A page with nothing to improve has no notes.`;

const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer' },
    summary: { type: 'string' },
    notes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          layer: { type: 'string' },
          where: { type: 'string' },
          note: { type: 'string' },
          fix: { type: 'string' },
        },
        required: ['layer', 'where', 'note', 'fix'],
        additionalProperties: false,
      },
    },
  },
  required: ['score', 'summary', 'notes'],
  additionalProperties: false,
};

const LOOK_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    summary: { type: 'string' },
    issues: { type: 'array', items: { type: 'string' } },
    fix: { type: 'string' },
  },
  required: ['ok', 'summary', 'issues', 'fix'],
  additionalProperties: false,
};

// Each takes seconds: one that hangs says so rather than keeping the person
// waiting.
const QUICK = { timeout: 25000, maxRetries: 1 };

async function ask(
  system,
  schema,
  content,
  { tokens = 3000, effort = 'low' } = {},
) {
  const message = await claude(QUICK, 'edit-plan').beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: tokens,
    output_config: { effort, format: { type: 'json_schema', schema } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to read this request.'), {
      safe: true,
    });
  return JSON.parse(
    message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(''),
  );
}

/** The conversation as the agent's planner reads it (agentMedia.js). */
const threadText = (thread) =>
  thread
    .map(
      (t, i) =>
        `${i + 1}. They wrote: ${t.asked}${t.said ? `\n   The agent answered: ${t.said}` : t.did ? `\n   The agent's edit: ${t.did}` : ''}`,
    )
    .join('\n');

/** What a plan or directions read: the page and the conversation, and
    the skills and pages the agent read for the request (agentMedia.js),
    which the edit reads too. */
export function pageText({
  prompt,
  title = '',
  look = '',
  outline = '',
  focus = '',
  thread = [],
  making = '',
  reads = [],
}) {
  return [
    `Page: ${title || 'Untitled page'}`,
    look ? `Its look: ${look}` : '',
    outline
      ? `Its outline (its sections and words, in order):\n${outline}`
      : '',
    thread.length
      ? `The conversation so far, oldest first:\n${threadText(thread)}`
      : '',
    focus ? `The selected layer:\n${focus}` : '',
    making
      ? `Pictures and videos the studio makes for it alongside the edit (the edit puts each in):\n${making}`
      : '',
    reads.length ? readsText(reads) : '',
    `What they ask now:\n${prompt}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Claude's `raw` plan, cleaned: { summary, steps: [{ title, detail }],
    questions }. Throws when it has no steps. */
export function resolvePlan(raw) {
  const steps = (Array.isArray(raw?.steps) ? raw.steps : [])
    .map((s) => ({ title: clean(s?.title, 80), detail: clean(s?.detail, 400) }))
    .filter((s) => s.title || s.detail)
    .slice(0, MAX_PLAN_STEPS);
  if (!steps.length) throw new Error('The plan came back empty. Try again.');
  return {
    summary: clean(raw?.summary, 240),
    steps,
    questions: (Array.isArray(raw?.questions) ? raw.questions : [])
      .map((q) => clean(q, 200))
      .filter(Boolean)
      .slice(0, 2),
  };
}

/** A plan for `prompt` on a page (pageText's), for the person to read
    before it's built. */
export async function writeAgentPlan(input) {
  return resolvePlan(await ask(PLAN_SYSTEM, PLAN_SCHEMA, pageText(input)));
}

/** Claude's `raw` directions, cleaned: `n` of { name, brief }, each named
    apart. Throws when there are fewer. */
export function resolveDirections(raw, n) {
  const seen = new Set();
  const out = [];
  for (const d of Array.isArray(raw?.directions) ? raw.directions : []) {
    const name = clean(d?.name, 40).replace(/^["“']+|["”'.]+$/g, '');
    const brief = clean(d?.brief, 700);
    if (!name || !brief || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, brief });
  }
  if (out.length < n)
    throw new Error('The directions couldn’t be worked out. Try again.');
  return out.slice(0, n);
}

/** `n` directions for `prompt` on a page (pageText's), to compare. */
export async function agentDirections({ n, ...input }) {
  const count = Math.min(MAX_DIRECTIONS, Math.max(MIN_DIRECTIONS, n | 0));
  return resolveDirections(
    await ask(
      DIRECTIONS_SYSTEM.replace('{n}', String(count)),
      DIRECTIONS_SCHEMA,
      pageText(input),
      { tokens: 2500 },
    ),
    count,
  );
}

/** Claude's `raw` look, cleaned: { ok, summary, issues, fix }. */
export function resolveLook(raw) {
  const issues = (Array.isArray(raw?.issues) ? raw.issues : [])
    .map((x) => clean(x, 200))
    .filter(Boolean)
    .slice(0, MAX_ISSUES);
  const ok = raw?.ok === true && !issues.length;
  return {
    ok,
    summary: clean(raw?.summary, 240),
    issues: ok ? [] : issues,
    fix: ok ? '' : clean(raw?.fix, 1500),
  };
}

/** A review as it's shown: a whole score, and notes that say something, on
    a layer of those `names` when they name one. */
export function resolveReview(raw, names = []) {
  const score = Math.max(0, Math.min(10, Math.round(Number(raw?.score) || 0)));
  const known = new Set(names.map((n) => n.toLowerCase()));
  const notes = (Array.isArray(raw?.notes) ? raw.notes : [])
    .map((n) => {
      const layer = clean(n?.layer, 80);
      return {
        layer: known.has(layer.toLowerCase()) ? layer : '',
        where: ['Desktop', 'Phone', 'Both'].includes(n?.where)
          ? n.where
          : 'Both',
        note: clean(n?.note, 220),
        fix: clean(n?.fix, 500),
      };
    })
    .filter((n) => n.note)
    .slice(0, 8);
  return { score, summary: clean(raw?.summary, 240), notes };
}

/** A review of a whole page: `shots` as a look's, its `outline` and the
    `names` of its layers. Changes nothing. */
export async function reviewPage({
  title = '',
  outline = '',
  names = [],
  shots,
}) {
  const content = [
    {
      type: 'text',
      text: [
        title ? `The page: ${title}` : '',
        outline ? `Its outline:\n${outline}` : '',
        names.length ? `Its layers:\n${names.join('\n')}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];
  for (const s of shots)
    content.push(
      { type: 'text', text: `${s.label}:` },
      {
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: s.data },
      },
    );
  return resolveReview(
    await ask(REVIEW_SYSTEM, REVIEW_SCHEMA, content, { tokens: 3000 }),
    names,
  );
}

/** A look at an edit's result: `shots` ({ label, data }: base64 JPEGs)
    beside what was asked (`prompt`, and the `plan` it followed), what it
    `did` and the layer it was about (`focus`). */
export async function lookAtEdit({
  prompt,
  plan = '',
  did = '',
  focus = '',
  shots,
}) {
  const content = [
    {
      type: 'text',
      text: [
        `What they asked:\n${prompt}`,
        plan ? `The plan the edit followed:\n${plan}` : '',
        focus ? `The layer it was about:\n${focus}` : '',
        did ? `What the edit says it did:\n${did}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];
  for (const s of shots)
    content.push(
      { type: 'text', text: `${s.label}:` },
      {
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: s.data },
      },
    );
  return resolveLook(
    await ask(LOOK_SYSTEM, LOOK_SCHEMA, content, { tokens: 2000 }),
  );
}

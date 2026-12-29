import { claude } from './anthropic.js';
import { take, uuid } from './jobs.js';
import { answerStep } from './takes.js';

/* A workflow's Generate all checks each motion scene it makes (a Motion
   film's scenes), as it checks pictures (server/takes.js), before the
   next scene is built from its last frame (WorkspaceCanvas). The studio
   draws a few of its frames with Fil's own scene runtime and measures
   them; Claude Sonnet 5.6 looks at them
   beside the scene before's last frame, what was measured, the scene's
   prompt, the film's documents and the scene's
   code, against the film's quality bar, and finds the faults an edit of
   the scene's code can mend: a frozen hold, words too small, cut off or
   over each other, an empty first or last frame, a first frame that
   doesn't open on the scene before's last, an animation that never
   plays. When it finds one, it writes the edit that mends it; the canvas
   runs it as the scene's Edit and asks again whether to keep it, and,
   while the workflow allows another edit (`more`), what the next should
   mend. Its frames are too big to hand to the background run, so
   the studio keeps them in the workspace's storage for the look, which
   lets them go once it's done. */

// The frames a look sees, and how big one may be (base64).
export const SCENE_FRAMES_MOST = 12;
export const FRAME_MAX = 400 * 1024;
// A check's request, with its frames and the documents.
export const SCENE_CHECK_BODY_MAX =
  (SCENE_FRAMES_MOST + 1) * FRAME_MAX + 64 * 1024;
// How much of the scene's code Claude reads, and of what was measured.
const CODE_MAX = 60000;
export const MEASURED_MOST = 12;
export const FIX_MAX = 1400;
const BUCKET = 'library';

/** Where frame `name` of a scene's check is kept meanwhile. */
export const framePath = (ws, item, job, name) =>
  `${ws}/checks/${item}/${job}/${name}.jpg`;

const SYSTEM = `You check one scene of a motion design film made in code: an HTML page drawn frame by frame, just made, before the next scene is built from its last frame. You see the scene before's last frame (when there is one), then frames of this scene in order with their times, from its first to its last; then what was measured on them (where nothing on the stage changes, how plain its first and last frames are, how far its first frame is from the scene before's last, and every word on the stage as it's seen, by its size in cqh, its box and when); then the scene's prompt (its line in Film.md: how long it plays, its words spelled exactly, what it opens on and what it hands on), the film's documents and the scene's code.

Judge it as a demanding motion director would against the film's quality bar, and find the faults a viewer would notice that an edit of this scene's code can mend while it stays the scene it is:
1. Frozen: nothing on the stage moves for more than half a second (frames alike that far apart, as measured), or the scene slows to a stop before its cut. Something moves on every frame to the last; a hold drifts or breathes.
2. Words: words to read (headlines, captions, the sign-off and its address) set under 4cqh, anything under 2.5cqh, cut off by the frame's edge or by a mask, outside the safe margins (5% of the stage; on 9:16, 12% top and bottom), over other words or under a shape, on a busy picture without a plate, under 4.5:1 contrast, misspelled, or words the prompt doesn't give. A product's own interface, where the scene rebuilds it, may hold smaller text, and a Kinetic type scene crops huge words by the frame on purpose, never words that must be read whole. Words leaving as the scene moves on to its cut are right, once they've been on long enough to read (about 0.3 s a word, 0.7 s at least). A word's size is as measured, as it's seen: a size in the code is scaled by any group it's in. Measured words are the text on the stage at that moment, which can be a word on its way in or out: judge them with the frames.
3. Empty: its first or last frame an empty stage, or the carrier alone on its ground, rather than a full picture.
4. Handoff: its first frame doesn't open on the scene before's last: what the scene before hands on (its prompt says what) in another place, size or colour, or another picture altogether. The rest may already be moving on.
5. Broken: something drawn wrong that code can mend: letters or parts missing that should show, an element stuck where it starts (an animation that never plays), parts overlapping that shouldn't, something left behind, a picture that doesn't load.
Fault nothing else: never taste, the concept, the colours, the style or its pace. A scene that holds up has no faults.

faults: only faults of the five kinds above that a viewer would notice (never one you'd call acceptable or meant), most serious first, each in a few words with its time ("1.3–2.2 s: the headline holds still"); an empty list when there's none.

fix: when there's a fault above, one instruction to the scene's code agent, who edits this scene's code with its documents in front of it, mending at most the three most serious faults: for each, when and where it is, what's wrong and exactly what to do, in the scene's own terms (the element, the size in cqh, the time, the move), as a motion director asks for a change ("From 1.3 to 2.2 s the headline holds still: keep it drifting, a 2% push to the cut."). When the code shows why (an animation shorthand resetting an animation set apart from it, a mask that never opens, a size in px), say so. Everything else stays as it is (the agent is told to keep the scene's length, sound marks, words and look, and its first and last 0.3 s unless a fix is about them), so say only what to change: never a new idea, another layout, other words or another length. Otherwise null.

summary: one short sentence to the person, 30 words at most: what the check found and what the edit mends ("Its caption is set at 2.6cqh and its last second holds still; the edit sets it at 4.5cqh and keeps it drifting."), or that it holds up ("Every word reads and something moves to its last frame.").

mended and broke: empty lists, and worse false, on a first look. A second look, after the scene's one edit, says so before its frames.`;

const AGAIN = `A second look: this scene was just edited, once, to mend what a first look found, by number:
{found}
The edit asked: "{fix}"
mended: the numbers of those faults the edit mended (a viewer no longer sees it, or barely); a fault it didn't mend is no reason to go back, the scene as it was has it too. broke: each new fault the edit brought that the scene didn't have before (something that was right now broken, the style lost, a hold frozen, words cut or covered), in a few words with its time; empty when it broke nothing. worse: true only when what it broke hurts the scene more than what it mended helps it (a frozen hold or words no one can read come back, the scene stops playing), so the scene was better as it was; a small new fault beside a big mend is not worse. The frames below are of the edited scene. faults: what's still wrong. {next} summary: one short sentence, 30 words at most, on what the edit mended (and what's left, when anything is), or why the scene goes back to how it was ("The edit sets the caption at 4.5cqh and keeps the end moving; the handoff still jumps.").`;

const SCHEMA = {
  type: 'object',
  properties: {
    faults: { type: 'array', items: { type: 'string' } },
    fix: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    mended: { type: 'array', items: { type: 'integer' } },
    broke: { type: 'array', items: { type: 'string' } },
    worse: { type: 'boolean' },
    summary: { type: 'string' },
  },
  required: ['faults', 'fix', 'mended', 'broke', 'worse', 'summary'],
  additionalProperties: false,
};

const clean = (v, max) =>
  String(v ?? '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max);

const strings = (v, most, max) =>
  (Array.isArray(v) ? v : [])
    .map((f) => clean(f, max))
    .filter(Boolean)
    .slice(0, most);
/** Claude's answer kept to what the canvas uses: { faults, fix, keep,
    summary }, `fix` only with a fault to mend, on a first look (`found`
    empty: no edit being weighed) or a later one that may lead to another
    edit (`more`), and only for an edit kept. On a later look, the edit is
    kept when it mended one of the `found` faults at least (by number) and
    what it broke, if anything, doesn't outweigh that: never by default. */
export function resolveSceneCheck(raw, found = [], more = false) {
  const again = found.length > 0;
  const faults = strings(raw?.faults, 5, 200);
  const said =
    faults.length && typeof raw?.fix === 'string' && clean(raw.fix, 10)
      ? clean(raw.fix, FIX_MAX)
      : null;
  const mended = [
    ...new Set((Array.isArray(raw?.mended) ? raw.mended : []).map(Number)),
  ].filter((n) => Number.isInteger(n) && n >= 1 && n <= found.length);
  const worse = raw?.worse !== false && strings(raw?.broke, 5, 200).length > 0;
  const keep = !again || (mended.length > 0 && !worse);
  // Its sentence sometimes comes back with the answer's closing brace on it.
  return {
    faults,
    fix: !again || (more && keep) ? said : null,
    keep,
    summary: clean(raw?.summary, 240).replace(/\s*\}+$/, ''),
  };
}

/** What Claude finds in a scene: `frames` (base64 JPEGs, earliest first)
    at `times` (seconds), `before` the scene before's last frame (or
    null), `measured` what the studio measured on them (lines), `prompt`
    the scene's, `notes` the film's documents and `code` the scene's page;
    with `fixed`, the edit the scene was just made with, `found`, the
    faults it was asked to mend, and `more`, whether another edit may
    follow. { faults, fix, keep, summary }. */
export async function checkScene({
  frames,
  times,
  before = null,
  measured = [],
  prompt = '',
  notes = '',
  code = '',
  fixed = '',
  found = [],
  more = false,
}) {
  const client = claude({ timeout: 240000, maxRetries: 1 }, 'scene-check');
  const picture = (data) => ({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data },
  });
  const content = [];
  // A second look says so first, then what it weighs.
  if (fixed)
    content.push({
      type: 'text',
      text: AGAIN.replace(
        '{found}',
        (found.length ? found : ['(none named)'])
          .map((f, i) => `${i + 1}. ${clean(f, 200)}`)
          .join('\n'),
      )
        .replace('{fix}', clean(fixed, FIX_MAX))
        .replace(
          '{next}',
          more
            ? 'fix: another edit may follow this one: when a fault from the list above is still there, or a new one, the next edit, written as on a first look; otherwise null.'
            : 'Leave fix null.',
        ),
    });
  if (before)
    content.push(
      { type: 'text', text: 'The scene before’s last frame:' },
      picture(before),
    );
  frames.forEach((f, i) => {
    const which =
      i === 0 ? ', its first' : i === frames.length - 1 ? ', its last' : '';
    content.push(
      {
        type: 'text',
        text: `Frame ${i + 1} at ${Number(times[i] || 0).toFixed(2)} s${which}:`,
      },
      picture(f),
    );
  });
  content.push({
    type: 'text',
    text: [
      `Frames: ${frames.length}, from ${Number(times[0] || 0).toFixed(2)} s to ${Number(times.at(-1) || 0).toFixed(2)} s.${before ? '' : ' It is the film’s first scene: there is no scene before.'}`,
      measured.length &&
        `Measured on them:\n${measured.map((l) => `- ${clean(l, 600)}`).join('\n')}`,
      notes && `Documents:\n${notes}`,
      `The scene's prompt:\n${clean(prompt, 4000) || '(empty)'}`,
      code &&
        `The scene's code, to find where a fault you see comes from (judge what the frames show):\n<code>\n${String(code).slice(0, CODE_MAX)}\n</code>`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 4000,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content }],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to check this scene.'), {
      safe: true,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return resolveSceneCheck(
    JSON.parse(text),
    fixed ? (found.length ? found : ['(none named)']) : [],
    more,
  );
}

const text = (v, max) =>
  v == null || (typeof v === 'string' && v.length <= max);
const lines = (v, most, max) =>
  Array.isArray(v) &&
  v.length <= most &&
  v.every((l) => typeof l === 'string' && l.length <= max);
/** Whether `c` is a scene's check the studio started (a background
    trigger's `sceneCheck`): the step's node and run, the scene's page, how
    many frames it keeps and when they are, whether it keeps the scene
    before's last, what was measured, the prompt and documents, and, for a
    second look, the edit and what it mends. */
export function validSceneCheck(c, notesMax) {
  return (
    !!c &&
    typeof c === 'object' &&
    uuid(c.workspaceId) &&
    uuid(c.itemId) &&
    uuid(c.job) &&
    uuid(c.page) &&
    Number.isInteger(c.frames) &&
    c.frames >= 2 &&
    c.frames <= SCENE_FRAMES_MOST &&
    Array.isArray(c.times) &&
    c.times.length === c.frames &&
    c.times.every((t) => Number.isFinite(t) && t >= 0 && t <= 120) &&
    typeof c.before === 'boolean' &&
    lines(c.measured, MEASURED_MOST, 600) &&
    text(c.prompt, 4000) &&
    text(c.notes, notesMax) &&
    text(c.fixed, FIX_MAX) &&
    (c.found == null || lines(c.found, 5, 200)) &&
    (c.more == null || typeof c.more === 'boolean')
  );
}

/** A scene's check the studio started (validSceneCheck), run in the
    background: its frames read from where the studio kept them, its page
    from the library, and its answer, `checkResult` { job, faults, fix,
    keep, summary }, or { job, failed } when it couldn't look, written onto
    the step's node, where the canvas that asked takes it up. Its frames
    are let go either way. */
export async function runSceneCheck(admin, c) {
  const names = [
    ...Array.from({ length: c.frames }, (_, i) => `f${i}`),
    ...(c.before ? ['before'] : []),
  ];
  const paths = names.map((n) => framePath(c.workspaceId, c.itemId, c.job, n));
  let result;
  try {
    const store = admin.storage.from(BUCKET);
    const read = async (path) => {
      const { data, error } = await store.download(path);
      if (error || !data) throw new Error('A frame of the scene is missing.');
      return Buffer.from(await data.arrayBuffer()).toString('base64');
    };
    const row = take(
      await admin
        .from('assets')
        .select('id,kind,storage_path,workspace_id')
        .eq('id', c.page)
        .maybeSingle(),
    );
    if (!row || row.workspace_id !== c.workspaceId || row.kind !== 'code')
      throw new Error('The scene’s page is missing.');
    const [shots, code] = await Promise.all([
      Promise.all(paths.map(read)),
      store
        .download(row.storage_path)
        .then(({ data }) => (data ? data.text() : '')),
    ]);
    const out = await checkScene({
      frames: shots.slice(0, c.frames),
      times: c.times,
      before: c.before ? shots.at(-1) : null,
      measured: c.measured,
      prompt: c.prompt || '',
      notes: c.notes || '',
      code,
      fixed: c.fixed || '',
      found: c.found || [],
      more: !!c.more,
    });
    // Kept small: a canvas item holds 16 KB in all.
    result = {
      job: c.job,
      faults: out.faults,
      fix: out.fix,
      keep: out.keep,
      summary: out.summary,
    };
  } catch (e) {
    console.error('A scene’s check could not run', e?.message);
    result = { job: c.job, failed: true };
  }
  await admin.storage
    .from(BUCKET)
    .remove(paths)
    .catch(() => {});
  await answerStep(admin, c.itemId, c.job, result);
  return result;
}

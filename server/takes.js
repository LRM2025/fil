import { claude } from './anthropic.js';
import { shownClear } from './review.js';
import { REF_COLUMNS, orderedRefs, prepareRefs, take } from './jobs.js';

/* A workflow's Generate all checks each story step once it's made, before
   the steps after it use it (WorkspaceCanvas). Claude Sonnet 5.5 looks at
   the takes beside what they were made from (the reference sheet, the step
   before, the style picture), the prompt they ran on and the documents the
   workflow is written from, and picks the take that tells its part of the
   story and keeps the cast, places and props as they are. When the one it
   picks still has a fault an edit can mend (someone drawn twice, a lost
   prop, a garbled word), it writes that edit; the canvas runs it once and
   then asks again which of the two to keep. When mending it would take a
   new composition (an earlier step's scene drawn again, a missing panel),
   it says instead what one more take must do differently, and the canvas
   makes that take once and asks the same. A cutout (a transparent PNG)
   is shown on a checkerboard and named as one, so its clear ground is
   never taken for white and mended, and the canvas mends it only on a
   model that keeps it clear. A look at several big pictures
   takes from half a minute to well over one, so it runs in the background
   (runCheck) and its answer is written onto the step's node. */

export const MAX_TAKES = 4;
export const MAX_REFS = 6;

const SYSTEM = `You check one step of a creative workflow on a node-based canvas, just after its takes are made and before the next steps use one. A step is one part of a whole told in order: a comic page, a book spread or plate, a film keyframe or still, a slide, a scene. You see the reference images the step was made from, each named (a character or places sheet, an earlier step, a style picture, a product photo), then the takes, then the prompt they ran on and the documents the workflow is written from (its script or brief).

Judge each take as a demanding art director would, against what this step must be:
1. Its part: everything its prompt asks for is there in order (every panel, beat, point or line, with its words), and nothing it doesn't ask for.
2. Continuity: every person, creature, place and prop looks as the reference sheets and the earlier steps draw it (face, hair, ears, outfit and its colours, a building's roof and gate, the product's shape and label), each person appears once in a moment unless the documents say otherwise, anything that came off, broke or changed hands earlier is where the documents say it is now (and nowhere else: a lantern someone carries isn't also still on its hook), nothing the story saves for a later step shows yet (no star in the sky before the first star's spread, no friend before the page-turn), and the light and time of day follow on from the step before as the documents say, never back.
3. Words: every word drawn in the picture is the documents' own for this step, word for word (a headline reworded or shortened is a fault even when the prompt has it so; capitals or lowercase may follow the design), spelled right and easy to read, with no made-up or garbled lettering; a designed series (slides, a carousel) keeps the headline and body typefaces, sizes, colours and line spacing of its earlier steps exactly.
4. Look and place: colour only where the documents' Look allows it, however small (a lit window or a gold bell breaks a Look of black ink with one red accent), and a colour the documents give a thing is allowed all over that thing wherever it appears (a fox's orange fur is her whole coat, body, legs and tail; a round green door stays green): it is never a fault; within the step, each panel's setting follows from the one before and people move only as the documents say; and the step shows something new: never the scene, subject or composition of an earlier step wired in as a reference (a first slide or page lends its look, never its picture), nor of the step before it.
5. Defects: extra or missing fingers, limbs or ears, objects merged into each other or floating, a figure drawn twice, heads or faces cut off by a panel edge, smears and artefacts, a border, margin, frame, torn-paper edge, seam or panel grid the step shouldn't have (a full-bleed spread, plate, slide or keyframe fills its frame edge to edge; only a comic page has panels), and a title, label or page number lettered where the documents give none (PAGE 2 across a comic page's top).
6. Craft: composition, light, and how clearly it reads at a glance.
A style picture lends only its look, never its subject: never fault a take for not showing what the style picture shows.
A cutout (a take or reference named as one) is a transparent PNG: what it shows stands on a clear ground, which you see as a grey and white checkerboard. The clear ground is what the step asks for and is right as it is: it is not white, a backdrop, a border, a margin or a blank strip, the checkerboard is not in the picture, and neither is ever a fault. Judge only what stands on it; a fix never fills, paints, removes or recolours the ground, and a fix for a cutout ends by saying to keep the background fully transparent.

takes: for each take, by its number:
- repeats: the name of a reference image whose picture the take draws again, or null. It does when the two would look alike side by side: the same place from about the same viewpoint and framing (the same stairs, ledge and pillars; the same building from the same side), or the same arrangement of things, even with new words on it or a figure moved. A style picture's own scene counts. The same person or place seen again from a new viewpoint, in a new moment, doesn't.
- split: true when a step that should be one picture (a spread, plate, slide, keyframe or cover) is instead separate scenes side by side, each with its own sky or light, joined at a straight edge, a seam or a border, or panels on a grid; otherwise false.
- off_look: when the Look keeps colour to a few things, everything else in the take with a colour, however small (amber windows, a gold bell, a brown cupboard), each in a few words; never a colour the documents give that thing (her orange fur, all of it; the green door); empty when there's none or the Look is in full colour.
- faults: the faults a viewer would notice, most serious first, these three among them, each in a few words that say where ("panel 3: Kitsu drawn twice"); an empty list when it has none.

pick: the number of the take that does all this best. Faults that break the story or the continuity outweigh small differences in craft, and a take that repeats a reference or is split loses to one that isn't.

fix: when the picked take has a fault that an image edit can mend while its composition stays as it is, one instruction to the image model that edits it: say where in the picture and what to change, describe the right look in the documents' words, and end by saying to keep everything else exactly as it is. An edit can remove a figure drawn twice, add, recolour or correct a prop, respell a word, remove an extra limb, correct a feature drawn wrong (an ear up that should droop, a scar on the wrong cheek), set words back to the documents' own, set text in the series' typeface, size, weight and colour (describe them as the earlier steps set them), recolour anything the Look doesn't allow, from one lit window to the whole picture, in the Look's own terms (grey screentone, the one accent), since a recolour keeps every line (never a colour the documents give a thing: an edit may bring that colour back, never take it away or change its hue), paint over a border or blank strip, and paint out a label or page number the documents don't give. These always need mending when a viewer can see them, however small they seem beside the rest: colour the Look doesn't allow (everything in off_look); text in a designed series set differently from its earlier steps (another face, size, weight or colour, a full stop the others don't have); words that aren't the documents' own; a border, blank strip or seam on a full-bleed step; a page number or label nobody asked for; a figure drawn twice; a prop missing, doubled or wrong. Mend at most the two most serious faults, those first. Otherwise null.

redo: when the picked take has a fault no edit can mend, because mending it means a new composition, one or two sentences to add to the step's prompt for one more take, saying what that take must show and how it differs, in the documents' words ("Show the tiny boat and the huge ship side by side from high above: a new picture, not Slide 1's ledge and stairs."). Always when the picked take repeats a reference or is split, and otherwise only for faults that break the story or the series: a panel, beat or point missing; the picture the documents give the step not drawn (another idea instead); the wrong moment drawn. Otherwise null. A take that needs a redo needs no fix: leave fix null.

summary: one short sentence to the person saying why that take, naming what the other got wrong when there was a choice ("Take 2 keeps Kitsu's drooping ear; take 1 draws her twice on panel 3."); with a redo, why one more take ("Both takes draw Page 1's wide of the path again.").`;

const FIXED = `The last take is the one before it after an edit that was asked to: "{fix}". Look at the spot the edit names in both. Pick the edited take only when it did what was asked and made nothing worse (nothing else changed that was right, the style held, no new fault); otherwise keep the first. Leave fix and redo null.`;

const REDONE = `The last take is a new take of the step, made with this added to its prompt: "{redo}". Pick it only when it does what was added and has no fault worse than the first take's (the story, the continuity, the look and the defects above); otherwise keep the first. Leave fix and redo null.`;

const CUTOUTS = `{takes} {are} on a transparent background, as the step asks: the checkerboard is {its} clear ground, right as it is. Never fault it, call it white or mend it.`;
/** What the check is told of the takes that are cutouts (shownClear), by
    number, or '' when none is. */
export function cutoutsNote(clear) {
  const n = clear.flatMap((c, i) => (c ? [i + 1] : []));
  if (!n.length) return '';
  const takes =
    n.length === 1
      ? `Take ${n[0]}`
      : `Takes ${n.slice(0, -1).join(', ')} and ${n.at(-1)}`;
  return CUTOUTS.replace('{takes}', takes)
    .replace('{are}', n.length === 1 ? 'is a cutout' : 'are cutouts')
    .replace('{its}', n.length === 1 ? 'its' : 'their');
}

const SCHEMA = {
  type: 'object',
  properties: {
    takes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          take: { type: 'integer' },
          repeats: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          split: { type: 'boolean' },
          off_look: { type: 'array', items: { type: 'string' } },
          faults: { type: 'array', items: { type: 'string' } },
        },
        required: ['take', 'repeats', 'split', 'off_look', 'faults'],
        additionalProperties: false,
      },
    },
    pick: { type: 'integer' },
    fix: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    redo: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    summary: { type: 'string' },
  },
  required: ['takes', 'pick', 'fix', 'redo', 'summary'],
  additionalProperties: false,
};

const clean = (v, max) =>
  String(v ?? '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max);

/** Claude's answer kept to the takes there are: { pick, fix, redo,
    summary, faults } with `pick` an index into the takes (the first when
    Claude named none of them), `fix` or `redo` (never both) only on a
    first look (`again` empty: no mend or retake being weighed), and
    `faults` the picked take's. */
export function resolveCheck(raw, count, again = '') {
  const n = Number(raw?.pick);
  const pick = Number.isInteger(n) && n >= 1 && n <= count ? n - 1 : 0;
  const faults =
    (Array.isArray(raw?.takes) ? raw.takes : [])
      .find((t) => Number(t?.take) === pick + 1)
      ?.faults?.map((f) => clean(f, 160))
      .filter(Boolean)
      .slice(0, 4) || [];
  const said = (v) =>
    !again && typeof v === 'string' && clean(v, 10) ? clean(v, 600) : null;
  const redo = said(raw?.redo);
  return {
    pick,
    fix: redo ? null : said(raw?.fix),
    redo,
    summary: clean(raw?.summary, 240),
    faults,
  };
}

/** Which of `takes` (signed links to the pictures a step just made) to
    keep, and the edit that would mend it or what one more take must do
    differently: { pick, fix, redo, summary, faults, clear }, `clear` when
    the take kept is a cutout, whose mend must keep it clear. `refs` are the
    step's reference images as { url, name }, `prompt` what the takes ran
    on, `notes` the documents it's written from, and `fixed` the edit the
    last take was made with, when it's a mended copy of the take before it,
    or `redone` what was added to the prompt of the last take, when it's a
    retake. */
export async function checkTakes({
  takes,
  refs = [],
  prompt = '',
  notes = '',
  fixed = '',
  redone = '',
}) {
  const client = claude({ timeout: 240000, maxRetries: 1 }, 'takes-check');
  const shownRefs = refs.slice(0, MAX_REFS);
  const shownTakes = takes.slice(0, MAX_TAKES);
  // A cutout is shown on a checkerboard and named as one (shownClear).
  const [refPics, takePics] = await Promise.all([
    Promise.all(shownRefs.map((r) => shownClear(r.url))),
    Promise.all(shownTakes.map(shownClear)),
  ]);
  const picture = ({ data }) => ({
    type: 'image',
    source: {
      type: 'base64',
      media_type: 'image/jpeg',
      data: data.toString('base64'),
    },
  });
  const content = [];
  refPics.forEach((pic, i) => {
    content.push({
      type: 'text',
      text: `Reference ${i + 1}: ${shownRefs[i].name ? `"${clean(shownRefs[i].name, 80)}"` : 'an image'}${pic.clear ? ', a cutout' : ''}.`,
    });
    content.push(picture(pic));
  });
  takePics.forEach((pic, i) => {
    content.push({
      type: 'text',
      text: `Take ${i + 1}${pic.clear ? ', a cutout' : ''}:`,
    });
    content.push(picture(pic));
  });
  content.push({
    type: 'text',
    text: [
      refPics.length ? '' : 'No reference images.',
      `Takes: ${takePics.length}.`,
      cutoutsNote(takePics.map((p) => p.clear)),
      fixed && FIXED.replace('{fix}', clean(fixed, 600)),
      !fixed && redone && REDONE.replace('{redo}', clean(redone, 600)),
      notes && `Documents:\n${notes}`,
      `Prompt the takes ran on:\n${clean(prompt, 4000) || '(empty)'}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  });
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 4000,
    // Choosing what the rest of the story is drawn from is worth a careful look.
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
    throw Object.assign(new Error('Claude declined to check these takes.'), {
      safe: true,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const out = resolveCheck(JSON.parse(text), takePics.length, fixed || redone);
  return { ...out, clear: takePics[out.pick].clear };
}

const id36 = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);
const text = (v, max) =>
  v == null || (typeof v === 'string' && v.length <= max);
/** Whether `c` is a check the studio started (a background trigger's
    `check`): the step's node and run, its references by name, its takes,
    what they ran on and the documents. */
export function validCheck(c, notesMax) {
  return (
    !!c &&
    typeof c === 'object' &&
    id36(c.workspaceId) &&
    id36(c.itemId) &&
    id36(c.job) &&
    Array.isArray(c.refs) &&
    c.refs.length <= 8 &&
    c.refs.every((r) => r && id36(r.id) && text(r.name, 80)) &&
    Array.isArray(c.takes) &&
    c.takes.length >= 1 &&
    c.takes.length <= MAX_TAKES &&
    c.takes.every(id36) &&
    text(c.prompt, 4000) &&
    text(c.notes, notesMax) &&
    text(c.fixed, 600) &&
    text(c.redone, 600) &&
    !(c.fixed && c.redone)
  );
}

/** Writes `result` onto canvas item `id` while its run is still `job` (the
    step wasn't run again meanwhile), against the version it read; a
    scene's check answers the same way (server/sceneCheck.js). */
export async function answerStep(admin, id, job, result) {
  for (let i = 0; i < 4; i++) {
    const row = take(
      await admin
        .from('canvas_items')
        .select('id,content,version,deleted')
        .eq('id', id)
        .maybeSingle(),
    );
    if (!row || row.deleted || row.content?.checkJobs?.at(-1) !== job) return;
    const done = take(
      await admin
        .from('canvas_items')
        .update({
          content: { ...row.content, checkResult: result },
          version: row.version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('version', row.version)
        .select('id'),
    );
    if (done.length) return;
  }
}

/** A check the studio started (validCheck), run in the background: its
    answer, `checkResult` { job, pick (the take's id), fix, redo, summary,
    and `clear` when that take is a cutout }, or
    { job, failed } when it couldn't look, is written onto the step's
    node, where the canvas that asked takes it up. */
export async function runCheck(admin, c) {
  let result;
  try {
    const ids = [...c.refs.map((r) => r.id), ...c.takes];
    const rows = orderedRefs(
      take(
        await admin
          .from('assets')
          .select(REF_COLUMNS)
          .in('id', [...new Set(ids)])
          .eq('workspace_id', c.workspaceId),
      ),
      ids,
      c.workspaceId,
    );
    const refRows = rows
      .slice(0, c.refs.length)
      .filter((r) => r.kind === 'image');
    const takeRows = rows.slice(c.refs.length);
    if (takeRows.some((r) => r.kind !== 'image'))
      throw new Error('Only pictures are checked.');
    const name = new Map(c.refs.map((r) => [r.id, r.name]));
    const [refs, takes] = await Promise.all([
      prepareRefs(admin, refRows),
      prepareRefs(admin, takeRows),
    ]);
    const out = await checkTakes({
      takes: takes.images || [],
      refs: (refs.images || []).map((url, i) => ({
        url,
        name: name.get(refRows[i].id) || refRows[i].name || '',
      })),
      prompt: c.prompt || '',
      notes: c.notes || '',
      fixed: c.fixed || '',
      redone: c.redone || '',
    });
    // Kept small: a canvas item holds 16 KB in all.
    result = {
      job: c.job,
      pick: takeRows[out.pick].id,
      fix: out.fix,
      redo: out.redo,
      summary: out.summary,
      ...(out.clear ? { clear: true } : {}),
    };
  } catch (e) {
    console.error('A step’s check could not run', e?.message);
    result = { job: c.job, failed: true };
  }
  await answerStep(admin, c.itemId, c.job, result);
  return result;
}

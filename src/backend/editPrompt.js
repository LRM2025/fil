/* The image editor's words (ImageEditor.jsx): where each marked zone sits,
   and the prompt its notes make. */

/** Where a zone sits on the image, in words the model can place. */
export function placeOf(box, [w, h]) {
  const cx = (box.x + box.w / 2) / w,
    cy = (box.y + box.h / 2) / h;
  const row = cy < 1 / 3 ? 'top' : cy > 2 / 3 ? 'bottom' : '';
  const col = cx < 1 / 3 ? 'left' : cx > 2 / 3 ? 'right' : '';
  return [row, col].filter(Boolean).join(' ') || 'center';
}
// A zone's note for the Remove button, and any like it typed in: a bare
// "remove" says nothing about what should be there instead.
export const REMOVE_NOTE = 'Remove';
const REMOVE_WORDS =
  'Erase what’s in this area and fill it with the background around it, so it looks like it was never there';
const BARE_REMOVE = /^(remove|erase|delete)( (it|this|that))?\.?$/i;
// A picture added to a zone, the second image sent or later (the first is
// the one being edited).
const ORDINAL = ['second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
export const MOST_PICTURES = ORDINAL.length;
const PICTURE_WORDS =
  'attached image here, whole and uncropped, small enough that none of it reaches the edge of the area, in this picture’s light and style';
/** What's sent for a zone: its note, with the picture added to it (`picture`,
    which of them it is from 0) as the words a model can follow. */
function zoneWords(note, picture) {
  const said = note?.trim() || '';
  if (picture != null)
    return `Put the ${ORDINAL[picture]} ${PICTURE_WORDS}${said ? `. ${said}` : ''}`;
  return BARE_REMOVE.test(said) ? REMOVE_WORDS : said;
}
/** Whether a marked edit asks only for its areas to be erased. A model shown
    the picture again keeps what's in them when it isn't told what that is (on
    real runs a sword stayed; without the second copy it went), so this edit
    isn't sent one (server/openai.js). */
export function onlyErases(prompt = '') {
  const lines = String(prompt)
    .split('\n')
    .filter((l) => /^\d+\. /.test(l));
  return (
    lines.length > 0 && lines.every((l) => l.endsWith(`: ${REMOVE_WORDS}`))
  );
}
/** What was written for a zone, from what was sent for it. */
function writtenOf(sent) {
  if (sent === REMOVE_WORDS) return REMOVE_NOTE;
  const m = sent.match(
    new RegExp(`^Put the \\w+ ${PICTURE_WORDS}(?:\\. (.+))?$`),
  );
  return m ? m[1] || 'Put the added picture here' : sent;
}

/** A zone's box as an SVG's own coordinates: `box` is in the pixels of its
    image (`nat`), drawn from the SVG's viewBox `vb` ([x, y, width, height]). */
export function svgArea(box, nat, vb) {
  const sx = vb[2] / nat[0],
    sy = vb[3] / nat[1];
  const r = (v) => Math.round(v);
  return `x ${r(vb[0] + box.x * sx)}–${r(vb[0] + (box.x + box.w) * sx)}, y ${r(vb[1] + box.y * sy)}–${r(vb[1] + (box.y + box.h) * sy)}`;
}
/** The whole prompt: a line for each zone's note, where it is, then what
    was written for the whole image. `masked` says the model is sent the
    marked areas; one that isn't is told to keep the rest instead. An SVG
    (`svg`: its viewBox, and whether a marked copy goes with it) gives each
    zone's area in its own coordinates, so the model edits the shapes there,
    and points to the marked copy, which numbers the zones on the picture.
    With `keep` (Invert), the zones are kept as they are and what was
    written for the whole image changes the rest; nothing's asked without
    it. `pictures` says which picture added, from 0, goes in each zone
    (zone id to number). */
export function promptOf(
  zones,
  notes,
  general,
  nat,
  masked = true,
  svg = null,
  keep = false,
  pictures = null,
) {
  if (keep && zones.length) {
    if (!general.trim()) return '';
    const places = [...new Set(zones.map((z) => `the ${placeOf(z.box, nat)}`))];
    const which =
      places.length > 1
        ? `${places.slice(0, -1).join(', ')} and ${places.at(-1)}`
        : places[0];
    return `Keep ${which} exactly as ${places.length > 1 ? 'they are' : 'it is'}, and change everything else.\n\n${general.trim()}`;
  }
  const lines = zones
    .filter((z) => notes[z.id]?.trim() || pictures?.[z.id] != null)
    .map((z) => {
      const where = placeOf(z.box, nat);
      const area = svg?.viewBox ? `, ${svgArea(z.box, nat, svg.viewBox)}` : '';
      return `${z.n}. ${where[0].toUpperCase() + where.slice(1)}${area}: ${zoneWords(notes[z.id], pictures?.[z.id])}`;
    });
  const lead = svg
    ? [
        'Edit this SVG: make each numbered change below to the shapes in its area, and keep everything else exactly as it is.',
        svg.viewBox &&
          `Areas are in the SVG’s own coordinates (viewBox ${svg.viewBox.join(' ')}).`,
        svg.marked &&
          'The last attached image is the same illustration with each area outlined and numbered; it only shows where the changes go, so draw no marks or numbers.',
      ]
        .filter(Boolean)
        .join(' ')
    : masked
      ? 'Change only the marked areas, and keep anything new wholly inside them.'
      : 'Make these changes, keeping the rest of the image as it is.';
  return [lines.length ? `${lead}\n${lines.join('\n')}` : '', general.trim()]
    .filter(Boolean)
    .join('\n\n');
}

/** A change of the words in a picture (imageTools.js textWords) as what was
    written; any other as it is. */
function wordsOf(note) {
  const m = note.match(
    /^Change the words “.*” to exactly “(.*)”, spelled just like that, /,
  );
  if (m) return `“${m[1]}”`;
  const gone = note.match(
    /^Remove the words “(.*)” and fill in what’s behind them/,
  );
  return gone ? `Take out “${gone[1]}”` : note;
}

/** What an edit's `prompt` asked for, to show beside its result: each
    numbered change with where it is (the place in words, without an SVG's
    coordinates) and what was written for the whole image. A prompt with
    no numbered changes is all `rest`. */
export function askedOf(prompt = '') {
  const text = String(prompt || '').trim();
  const [head, ...after] = text.split(/\n\n/);
  const changes = head
    .split('\n')
    .map((l) => l.match(/^(\d+)\. ([^:,]+)(?:, x [^:]*)?: (.+)$/))
    .filter(Boolean)
    .map((m) => ({
      n: +m[1],
      where: m[2],
      note: wordsOf(writtenOf(m[3].trim())),
    }));
  return changes.length
    ? { changes, rest: after.join('\n\n').trim() }
    : { changes: [], rest: text };
}

/** The words of a prompt a tool wrote (Camera angle, Outpaint, Invert), as
    a title: what the person picked and wrote, not what's sent with it. A
    prompt no tool wrote gives null. */
function toolWords(prompt) {
  const up = (s) => s[0].toUpperCase() + s.slice(1);
  if (prompt.startsWith('Reshoot this scene')) {
    const shot = prompt.match(/The new shot: ([^.]+)\./)?.[1];
    const also = prompt.match(/ Also: ([\s\S]+)$/)?.[1];
    return [shot && up(shot), also].filter(Boolean).join(' · ') || 'New angle';
  }
  if (prompt.startsWith('Relight this picture')) {
    const light = prompt.match(/The new light: (.+?)\. Let shadows/)?.[1];
    const also = prompt.match(/ Also: ([\s\S]+)$/)?.[1];
    return (
      [light && up(light), also].filter(Boolean).join(' · ') || 'New light'
    );
  }
  if (prompt.startsWith('Extend this image outward'))
    return (
      prompt.match(/ In the new space: ([\s\S]+)$/)?.[1] || 'Extended picture'
    );
  return (
    prompt.match(
      /^Keep .+ exactly as (?:it is|they are), and change everything else\.\n\n([\s\S]+)$/,
    )?.[1] || null
  );
}

/** A picture's title in the editor: an edit's own words (each change,
    then what was written for the whole image), not the lines sent with
    them; any other picture's prompt, or its name. */
export function titleOf(asset) {
  const { changes, rest } = askedOf(asset?.prompt || '');
  if (!changes.length)
    return toolWords(asset?.prompt || '') || asset?.prompt || asset?.name || '';
  return [...changes.map((c) => c.note), rest].filter(Boolean).join(' · ');
}

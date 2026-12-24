/* Turn into motion design (the video editor's clip menu, and Generate's
   Motion in the inspector): a picture clip rebuilt as an HTML scene by a
   Code node making motion design (server/code.js MOTION_SYSTEM, which
   already asks for the scene's marks: its length, words, colours, fonts and
   sounds), as long as the clip, which it then takes the place of. What
   the node is asked is kept as its prompt, so a run of it on the canvas
   makes the same again. */

/** Clip length `dur` as the page's fil:duration says it: to the hundredth
    of a second. */
export const motionSecs = (dur) =>
  Math.max(0.5, Math.round((Number(dur) || 0) * 100) / 100);

/** What's asked for a clip `dur` seconds long in a `shape` video ('16:9'):
    `words`, what the person wrote happens (else the model chooses); `keep`,
    the picture's own parts that code can't draw are shown from it. */
export function motionPrompt({ dur, shape = '16:9', words = '', keep = true }) {
  const secs = motionSecs(dur);
  // The finished frame held at the end: a fifth of it, up to a second.
  const hold = Math.max(0.3, Math.min(1, Math.round(secs * 2) / 10));
  const said = String(words || '').trim();
  return [
    `Turn the attached picture into motion design: the same design, brought to life in HTML, framed for a ${shape} video. It takes the picture's place in the video, so it lasts exactly ${secs} seconds (<meta name="fil:duration" content="${secs}">) and plays once, not as a loop: it builds into the picture's design and holds it, finished, for the last ${hold} seconds.`,
    `Keep the picture's composition, colours, type and subject. Set every word in it as live type, spelled exactly as it reads and each marked with data-fil-text, so its words, colours and fonts can be changed.`,
    keep
      ? `Where it shows something code can't draw well (a photo, a product, a person, a room), show that part of the picture itself: an <img> with its address, cropped with object-fit and object-position so none of the picture's own words show (they're live type now), and moved gently (a slow push, a drift, light that shifts).`
      : `Draw everything in HTML, CSS and inline SVG, and don't show the picture itself.`,
    said
      ? `What happens: ${said}`
      : `Choose motion that suits it: the words arrive with weight, and the subject comes alive with a small, telling move.`,
  ].join('\n\n');
}

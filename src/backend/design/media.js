/* Fil's own media on a page in the Design tab (DesignEditor.jsx): a
   library video, playing on its own or looping behind a frame's content;
   and a motion scene made on the canvas (a Code node's self-playing HTML)
   in a frame of its own. Library files are written facet:asset/<id>, so
   the page shows them as it does pictures. */

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// A motion scene's page, at most, inside a page.
export const MOTION_MAX = 200000;
// A video bigger than this says what it adds to the site.
export const VIDEO_HEAVY = 10 * 1024 * 1024;

/** Library video `id` as a layer: playing on its own, looping and quiet,
    as a picture would be (no player controls). */
export function videoHtml(id, name = 'Video') {
  return `<video data-name="${esc(name)}" src="facet:asset/${esc(id)}" autoplay muted loop playsinline style="display: block; width: 480px; max-width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 12px;"></video>`;
}

/** Library video `id` behind a frame's content, filling it to its rounded
    corners: the first layer inside the frame, which then holds it
    (bgHolder). */
export function bgVideoHtml(id) {
  return `<video data-name="Background video" data-fil-bg src="facet:asset/${esc(id)}" autoplay muted loop playsinline aria-hidden="true" style="position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; object-fit: cover; border-radius: inherit; pointer-events: none;"></video>`;
}

/** The styles a frame needs (its inline `position` now) to hold a
    background video behind its content, and no more: placed, unless it
    is already, and a layer of its own, so the video stays behind its
    content and in front of its fill. */
export function bgHolder(position = '') {
  return {
    ...(/^(relative|absolute|fixed|sticky)$/.test(String(position).trim())
      ? {}
      : { position: 'relative' }),
    isolation: 'isolate',
  };
}

/** A motion scene's page (`html`) in a frame of its own on a page, playing
    by itself, or { error } when it's too big. */
export function motionHtml(html, name = 'Motion') {
  const text = String(html || '').trim();
  if (!text) return { error: 'That motion scene is empty.' };
  if (text.length > MOTION_MAX)
    return { error: 'That motion scene is too big to put on a page.' };
  return {
    html: `<iframe data-fil-embed="motion" data-name="${esc(name)}" srcdoc="${esc(text)}" title="${esc(name)}" loading="lazy" style="display: block; width: 100%; aspect-ratio: 16 / 9; border: 0; border-radius: 16px;"></iframe>`,
  };
}

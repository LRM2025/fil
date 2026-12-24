/* Writing the clipboard from a click, for Copy for Figma and Framer
   (layerClipboard.js): Safari lets a click write to it, not a moment after,
   so the write is asked at once with what's on it still to come. Small, so
   the Design tab has it before layerClipboard.js is there (DesignEditor.jsx
   copyFor, in its first seconds). */

/** What a copy for `to` is on the clipboard as: Framer's canvas reads HTML,
    Fil's Figma plugin text. */
export const copyType = (to) => (to === 'framer' ? 'text/html' : 'text/plain');

/** The clipboard written with `text` (a promise) as `type`, asked now, in
    the click: the write, or null where it can't be. */
export function clickWrite(type, text) {
  try {
    if (typeof ClipboardItem === 'function' && navigator.clipboard?.write)
      return navigator.clipboard.write([
        new ClipboardItem({
          [type]: text.then((t) => new Blob([t], { type })),
        }),
      ]);
  } catch {
    /* no clipboard to write to */
  }
  return null;
}

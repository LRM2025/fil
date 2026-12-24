/* What counts as typing in the video editor: keys pressed in a text field
   are its own, not the editor's shortcuts (Space, S, Delete, ⌘Z, the
   arrows). A slider, a checkbox or a button isn't one: the timeline's
   zoom slider, once used, had kept every shortcut off. */

const TEXT =
  'textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';
const NOT_TEXT = new Set([
  'range',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'color',
  'file',
  'image',
]);

/** Whether a key pressed at element `el` is typing. */
export function typingIn(el) {
  if (!el?.closest) return false;
  if (el.closest(TEXT)) return true;
  const input = el.closest('input');
  return (
    !!input &&
    !NOT_TEXT.has(
      String(
        input.getAttribute?.('type') || input.type || 'text',
      ).toLowerCase(),
    )
  );
}

/** Lets go of a text field being typed in, its typing kept (as a click
    elsewhere would), before a press on the timeline or the frame picks
    another clip: those stop the browser moving focus, so the field had
    kept its typing for the next clip and taken the shortcuts' keys. */
export function leaveField() {
  const el = typeof document !== 'undefined' ? document.activeElement : null;
  if (el && el !== document.body && typingIn(el)) el.blur();
}

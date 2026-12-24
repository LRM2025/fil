/* A drag on `el` (which has the pointer), followed until it's let go: at
   pointerup or pointercancel, when `el` loses the pointer, or at a move
   with the button no longer held (let go where the page never heard it,
   outside the window, say), so nothing goes on following the pointer.
   The timeline's drags, the frame's (move, size, turn, the pen, the
   caption) and the timeline's height. */
export function follow(el, move, up) {
  const end = (ev) => {
    el.removeEventListener('pointermove', step);
    el.removeEventListener('pointerup', end);
    el.removeEventListener('pointercancel', end);
    el.removeEventListener('lostpointercapture', end);
    up(ev);
  };
  const step = (ev) => (ev.buttons & 1 ? move(ev) : end(ev));
  el.addEventListener('pointermove', step);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
}

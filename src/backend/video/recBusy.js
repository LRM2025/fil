/* While someone gets ready to record or records (Recorder.jsx), the page is
   theirs: the teleprompter and the camera's picture run on the same thread
   as everything else. Work that can wait, the own-eyes pass (realEyes.js)
   and filmstrips (media.js), waits at each frame for it to be over; and
   over the video editor the page says so (html.fil-rec-editor, a class rather
   than a :has()), so what can't be seen under the recorder isn't drawn each
   frame (record.css). */
let busy = false;
const waiting = new Set();

/** Says whether one is; what waited carries on when it's over. */
export function setRecBusy(on) {
  busy = !!on;
  if (typeof document !== 'undefined')
    document.documentElement.classList.toggle(
      'fil-rec-editor',
      busy && !!document.querySelector('.scrim.lv-editor:not([hidden])'),
    );
  if (busy) return;
  for (const go of waiting) go();
  waiting.clear();
}
/** Resolves once nothing's being recorded (at once if nothing is). */
export const whenFree = () =>
  busy ? new Promise((go) => waiting.add(go)) : Promise.resolve();

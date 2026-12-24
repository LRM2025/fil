/* The video editor's files played while they download (media.js): its
   <video>s are made in a hidden frame at /fil-media/, which the media
   worker (/fil-media/sw.js) looks after, so their requests reach it,
   and it answers them from what's on the disk (fileParts.js). A worker
   only hears the requests of pages in its own folder, and this one is kept
   to /fil-media/ so nothing else of Fil goes through it: hence the frame.

   Where it can't run, a file plays once it's whole, as before: a browser
   other than Chrome's kind (Chrome, Edge, Arc; Safari and Firefox weren't
   tried), a window without service workers or storage, a worker the browser
   refuses.

   A worker that's slow to come (its script waiting for a connection behind
   the page's own downloads, a busy machine) isn't taken as one that never
   will: its files are still downloaded in parts (mayStream), and the frame
   is asked for again a moment on, so they play through it once it answers.
   Taken as "never" for the tab, a 1 GB file would play only once it was
   whole, 100 s and more on, because the worker's script waited for a
   connection while Home's videos held them all (on one HTTP/1.1 host). */

const SCOPE = '/fil-media/';
// How long the worker and the frame get to be ready, each try.
const READY_MS = 5000;
// After a try that ran out of time, how soon another may begin: twice as
// long after each, up to a minute (a worker that never answers costs a
// frame made and let go that often, not every few seconds for good).
const AGAIN_MS = 2000,
  AGAIN_MOST = 60000;

let trying = null; // the try under way
let ready = null; // the frame, once its worker answered
let never = false; // this window can't play files as they come
let failedAt = -Infinity;
let tries = 0; // tries that ran out of time
const heard = new Set(); // what hears of the frame once it answers

/** Calls `fn()` once the media frame answers (a video waiting for its
    worker gets its link then); the function it returns stops it. */
export function onFrame(fn) {
  heard.add(fn);
  return () => heard.delete(fn);
}

/** The media frame, { doc, win }, once its worker answers; null where it
    can't play files as they come, or while its worker is still on its way
    (a later call asks again). */
export function mediaFrame() {
  if (ready || never) return Promise.resolve(ready);
  if (
    !trying &&
    Date.now() - failedAt <
      Math.min(AGAIN_MOST, AGAIN_MS * 2 ** Math.max(0, tries - 1))
  )
    return Promise.resolve(null);
  return (trying ||= setUp().then(
    (f) => {
      trying = null;
      if (f) {
        ready = f;
        for (const fn of [...heard]) fn();
      } else never = true;
      return f;
    },
    (e) => {
      trying = null;
      if (e?.forGood) never = true;
      else {
        failedAt = Date.now();
        tries++;
      }
      return null;
    },
  ));
}
/** The media frame now, if its worker has answered, else null (and, where
    it can still come, it's asked for again). */
export function frameNow() {
  if (!ready && !never) mediaFrame();
  return ready;
}
/** Whether a file here can play as it comes, as far as is known now: this
    is a browser that can, and its worker wasn't refused. Its file is then
    downloaded in parts from the start, whether or not the worker has
    answered yet: it plays through the frame once it does (frameNow), and
    whole once it's here if it never does. */
export function mayStream() {
  if (!capable()) return false;
  frameNow();
  return !never;
}

// Whether this is a browser of Chrome's kind.
const chromium = () =>
  !!navigator.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
// (A sandboxed frame's navigator.serviceWorker throws as it's read.)
const capable = () => {
  try {
    return (
      typeof document !== 'undefined' &&
      !!window.isSecureContext &&
      !!navigator.serviceWorker &&
      !!globalThis.caches &&
      !!navigator.locks &&
      typeof BroadcastChannel !== 'undefined' &&
      chromium()
    );
  } catch {
    return false;
  }
};
const within = (p, what) =>
  Promise.race([
    p,
    new Promise((_, no) =>
      setTimeout(() => no(new Error(`${what} took too long.`)), READY_MS),
    ),
  ]);

async function setUp() {
  if (!capable()) return null;
  // (Refused, as a browser blocking this site's storage does: for good. Not
  // in time: it's still on its way, and the next try finds it.)
  const asked = navigator.serviceWorker.register(SCOPE + 'sw.js', {
    scope: SCOPE,
    updateViaCache: 'none',
  });
  asked.catch(() => {});
  const reg = await within(
    asked.catch((e) =>
      Promise.reject(
        Object.assign(e instanceof Error ? e : new Error(String(e)), {
          forGood: true,
        }),
      ),
    ),
    'The media worker',
  );
  await within(activated(reg), 'The media worker');
  const f = document.createElement('iframe');
  f.src = SCOPE + 'frame.html';
  f.title = 'Fil media';
  f.tabIndex = -1;
  f.setAttribute('aria-hidden', 'true');
  f.style.display = 'none';
  try {
    const loaded = new Promise((done) =>
      f.addEventListener('load', done, { once: true }),
    );
    document.body.appendChild(f);
    await within(loaded, 'The media frame');
    const win = f.contentWindow;
    if (!win?.navigator.serviceWorker?.controller)
      throw new Error('The media worker doesn’t look after its frame.');
    const res = await within(
      win.fetch(SCOPE + 'ping', { cache: 'no-store' }),
      'The media worker',
    );
    if ((await res.text()) !== 'fil-media')
      throw new Error('The media worker didn’t answer.');
    return { doc: f.contentDocument, win };
  } catch (e) {
    f.remove();
    throw e;
  }
}

// Once registration `reg`'s worker is running.
const activated = (reg) =>
  new Promise((done, fail) => {
    const w = reg.active || reg.waiting || reg.installing;
    if (!w) return fail(new Error('No media worker.'));
    if (w.state === 'activated') return done();
    w.addEventListener('statechange', () => {
      if (w.state === 'activated') done();
      else if (w.state === 'redundant')
        fail(new Error('The media worker stopped.'));
    });
  });

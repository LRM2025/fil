/* A show (Present.jsx) draws in a host (`.dk-show-host`, what goes full
   screen), its slides in a box of their own. Presenter view
   (PresenterView.jsx) draws in a second box: over the slides in the same
   host (presenterHere, on one screen), or in the presenter's own window,
   with a host there too (attachPresenter). Swapping screens moves the two
   boxes between the hosts: what's in them stays as it was (the slide and
   its builds, the timer), each window stays on its screen, and the one
   clicked in fills its screen with the slides, which a browser lets only a
   click in that window do. */
const hostIn = (doc) => {
  const h = doc.createElement('div');
  h.className = 'dk-show-host';
  doc.body.appendChild(h);
  return h;
};
const boxIn = (doc) => {
  const b = doc.createElement('div');
  b.className = 'dk-show-box';
  return b;
};

/** A show's places in Fil's window `doc`: { main, slides } now, and
    { pop, view } once there's presenter view (presenterHere,
    attachPresenter). */
export function openShow(doc = document) {
  const main = hostIn(doc);
  const slides = boxIn(doc);
  main.appendChild(slides);
  return { main, slides, pop: null, view: null };
}

/** Presenter view over the slides in Fil's window (`on`), or gone from
    it, the slides shown again. Not while it has a window of its own. */
export function presenterHere(sh, on) {
  if (!sh || sh.pop) return false;
  if (on) {
    sh.view = sh.view || boxIn(sh.main.ownerDocument);
    sh.main.appendChild(sh.view);
  } else {
    sh.view?.remove();
    sh.view = null;
  }
  return true;
}

/** Gives show `sh` the presenter's window `w`, opened (again). Presenter
    view already over the slides moves into it as it is. */
export function attachPresenter(sh, w) {
  sh.pop?.remove();
  sh.pop = hostIn(w.document);
  sh.view = sh.view || boxIn(w.document);
  sh.pop.appendChild(sh.view);
}

/** Turns show `sh` round: the slides into the window presenter view was
    in, filling its screen, and presenter view into theirs. Called on a
    click in presenter view's window. False when there's nothing to swap. */
export function swapShow(sh) {
  const a = sh?.slides?.parentNode,
    b = sh?.view?.parentNode;
  if (!a || !b || a === b) return false;
  b.appendChild(sh.slides);
  a.appendChild(sh.view);
  if (!b.ownerDocument.fullscreenElement)
    b.requestFullscreen?.()?.catch?.(() => {});
  return true;
}

/** The page's look in window `w` as the page changes it: its stylesheets
    (Vite's too, as they reload), its theme on <html> and <body>, and
    `title` as its own. Returns the stop. */
export function dress(w, title) {
  const d = w.document;
  d.title = `${title} · Fil`;
  const copies = new Map();
  const sheets = () =>
    document.head.querySelectorAll('link[rel~="stylesheet"], style');
  const same = (from, to) => {
    for (const a of [...to.attributes])
      if (!from.hasAttribute(a.name)) to.removeAttribute(a.name);
    for (const a of from.attributes)
      if (to.getAttribute(a.name) !== a.value) to.setAttribute(a.name, a.value);
  };
  const sync = () => {
    const now = new Set(sheets());
    for (const [from, to] of copies)
      if (!now.has(from)) {
        to.remove();
        copies.delete(from);
      }
    for (const from of now) {
      let to = copies.get(from);
      if (!to) {
        to = d.createElement(from.localName);
        copies.set(from, to);
        d.head.append(to);
      }
      same(from, to);
      // Links by their whole address: the window's own is about:blank.
      if (from.localName === 'link') to.href = from.href;
      else if (to.textContent !== from.textContent)
        to.textContent = from.textContent;
    }
    same(document.documentElement, d.documentElement);
    same(document.body, d.body);
    d.documentElement.classList.add('fil-presenter-win');
  };
  sync();
  const watch = new MutationObserver(sync);
  watch.observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  });
  watch.observe(document.documentElement, { attributes: true });
  watch.observe(document.body, { attributes: true });
  // The page's tips (data-tip) as the system's own: the page's tip layer
  // doesn't reach this window.
  const tip = (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && el.title !== el.dataset.tip) el.title = el.dataset.tip;
  };
  d.addEventListener('pointerover', tip, true);
  return () => {
    watch.disconnect();
    d.removeEventListener('pointerover', tip, true);
  };
}

/** The presenter's window going: the slides come back to Fil's window if
    they were in it. True when they did. */
export function rescueSlides(sh) {
  if (!sh) return false;
  const back = !!sh.pop && sh.slides.parentNode === sh.pop;
  if (back) sh.main.appendChild(sh.slides);
  sh.view?.remove();
  sh.pop?.remove();
  sh.view = sh.pop = null;
  return back;
}

/** The show over: out of full screen in both windows, and its places gone. */
export function closeShow(sh) {
  for (const h of [sh?.main, sh?.pop]) {
    const d = h?.ownerDocument;
    if (d?.fullscreenElement) d.exitFullscreen?.().catch(() => {});
    h?.remove();
  }
}

/** What a click on the room's live picture (PresenterView.jsx) does, at
    element `el` of the slides' window, as one on the slide drawn in
    presenter view does: { link } (a thing's link: its page opens),
    { close } (beside an open page: it closes), { press } (its drawer's
    own buttons: Reload, Close), { page } (in a page from another site,
    which only the room's screen can click or type in), or null (the
    slide). */
export function roomTarget(el) {
  if (!el?.closest) return null;
  const a = el.closest('a.dk-link');
  if (a) return { link: a.getAttribute('href') };
  if (el.closest('.dk-dw-scrim')) return { close: true };
  const b = el.closest('.dk-drawer button');
  if (b) return { press: b };
  if (el.closest('iframe, .dk-dw-body, .dk-bw-screen')) return { page: true };
  return null;
}

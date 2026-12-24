/* The room's screen, live in presenter view (PresenterView.jsx's Now): a
   picture of the slides' window as the audience sees it, the slide with its
   builds as they play, a black screen, a link's page as it's scrolled, a
   browser frame on the slide, a shared screen. A page from another site
   can't be read or driven from Fil's page, so drawing it a second time in
   presenter view would drift from the room's; its picture can't.

   The browser asks which tab, window or screen, on the click: the Fil tab
   the slides are in, where Chrome and Edge can also scroll the room's page
   from presenter view (Captured Surface Control, asked once), or the
   screen the room sees. Clicking and typing in another site's page can't
   go from presenter view to the room's: that's done on the room's screen,
   watched here. */

/** Whether the room's screen can come live: the browser's picker, from
    presenter view's window `win`. */
export const canLive = (win) =>
  typeof win?.navigator?.mediaDevices?.getDisplayMedia === 'function';

const trouble = (why, e) => Object.assign(new Error(why), { why, cause: e });

/** The room's screen live: { stream, surface, ctl } (ctl: the browser's
    CaptureController, when it has one), or throws with `why`: 'cancel'
    (the picker closed) or 'failed'. */
export async function openLive(win) {
  const C = win.CaptureController;
  const ctl = typeof C === 'function' ? new C() : null;
  // Presenter view keeps the focus: a browser goes to the tab it shares.
  try {
    ctl?.setFocusBehavior?.('no-focus-change');
  } catch {
    /* only once it's shared, in older browsers */
  }
  let stream;
  try {
    stream = await win.navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser', frameRate: { ideal: 30 } },
      audio: false,
      ...(ctl ? { controller: ctl } : {}),
      // The slides' tab, not presenter view's.
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'exclude',
      monitorTypeSurfaces: 'include',
    });
  } catch (e) {
    throw trouble(
      e?.name === 'NotAllowedError' || e?.name === 'AbortError'
        ? 'cancel'
        : 'failed',
      e,
    );
  }
  try {
    ctl?.setFocusBehavior?.('no-focus-change');
  } catch {
    /* set already */
  }
  const surface =
    stream.getVideoTracks()[0]?.getSettings?.().displaySurface || 'browser';
  return { stream, surface, ctl };
}

/** Ends live picture `live`. */
export function closeLive(live) {
  live?.ctl?.forwardWheel?.(null)?.catch?.(() => {});
  live?.stream?.getTracks().forEach((t) => t.stop());
}

/** Whether the room's page can be scrolled from presenter view: a browser
    sharing the slides' tab (Captured Surface Control). */
export const canScroll = (live) =>
  live?.surface === 'browser' && typeof live.ctl?.forwardWheel === 'function';

/** Scrolls go from element `el` (the live picture) to the room's page,
    asking the browser the first time (on a click). True once they do. */
export async function scrollFrom(live, el) {
  if (!canScroll(live) || !el) return false;
  try {
    await live.ctl.forwardWheel(el);
    return true;
  } catch {
    return false;
  }
}

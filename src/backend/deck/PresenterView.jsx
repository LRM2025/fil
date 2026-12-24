import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui.jsx';
import * as D from '../decks.js';
import { SlideView, SlideThumb } from './SlideView.jsx';
import { LiveVideo } from './Present.jsx';
import {
  NOTES_MAX,
  NOTES_MIN,
  clockOf,
  presenterGeometry,
  presenterPrefs,
  roomPoint,
  savePresenterPrefs,
  screenName,
  settledStep,
  twoScreens,
  upNext,
  waitingEls,
} from './presenter.js';
import {
  canLive,
  canScroll,
  closeLive,
  openLive,
  scrollFrom,
} from './roomLive.js';
import { dress, roomTarget } from './show.js';

/* Presenter view: the presenter's own window beside the slides the
   audience sees (Present.jsx, full screen on another screen where the
   browser places it), as Keynote's presenter display and Figma Slides'
   presenter view. It shows the slide as the audience sees it, what the
   next click brings (a build or the next slide), the notes, a timer and
   the clock, and the controls: back, next, black screen, any slide from
   the strip, End. Three layouts (presenter.js): the notes big (the first
   one), the notes alone as a teleprompter, or the slide big; each keeps
   its own notes size. Screens says where the slides are: swap the two
   screens, show the slides in a window to share in a call, or fill a
   screen with them. Both are drawn by one page, so they can't fall out of
   step; the keys work in either window. A link clicked on the slide
   here opens its page over the audience's slides (Present.jsx's drawer),
   and Close page, on that slide here, shuts it. Live puts the room's own
   screen in the slide's place (roomLive.js): what's on it as it plays, a
   page as it's scrolled, a shared screen; a click on it does what one on
   the slide here does. */

/** Whether a second display is connected (presenter.js twoScreens), kept
    up to date while `on`: a display plugged in or out during the show. */
export function useTwoScreens(on) {
  const [two, setTwo] = useState(() => twoScreens());
  useEffect(() => {
    if (!on) return undefined;
    const s = window.screen;
    const look = () => setTwo(twoScreens());
    look();
    s?.addEventListener?.('change', look);
    // Where the screen doesn't say it changed.
    const t = setInterval(look, 2000);
    return () => {
      s?.removeEventListener?.('change', look);
      clearInterval(t);
    };
  }, [on]);
  return two;
}

/** Opens presenter view's window at `box` ({ left, top, width, height }),
    dressed in the page's look: null where the browser blocks it. */
export function openPresenterWindow(box) {
  let w = null;
  try {
    w = window.open(
      '',
      'fil-presenter',
      `popup,width=${box.width},height=${box.height},left=${box.left},top=${box.top}`,
    );
  } catch {
    w = null;
  }
  if (!w || w.closed) return null;
  w.__filUndress?.();
  w.__filUndress = dress(w, 'Presenter view');
  w.focus?.();
  return w;
}
export function closePresenterWindow(w) {
  if (!w) return;
  w.__filUndress?.();
  w.__filUndress = null;
  if (!w.closed) w.close();
}

/** A page's address as its drawer's bar shows it: the site. */
const pageHost = (url) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** The room's screen live in presenter view (roomLive.js), from window
    `win` while the slides are in window `room`, none while `off`
    (presenter view over the slides): { can, live, busy, why, start, stop }.
    The browser asks on the click. It ends with presenter view, and when
    the slides move to another window (Swap screens). */
function useRoomLive({ win, room, off }) {
  const can = !off && !!room && canLive(win);
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  const cur = useRef(null);
  const gen = useRef(0);
  const stop = useCallback(() => {
    gen.current++;
    closeLive(cur.current);
    cur.current = null;
    setLive(null);
    setBusy(false);
  }, []);
  const start = async () => {
    if (!can || cur.current) return;
    const n = ++gen.current;
    setBusy(true);
    setWhy('');
    // The browser's picker lists tabs by their titles: the slides' says so.
    const d = room.document;
    const title = d.title;
    d.title = 'Slides the room sees';
    try {
      const l = await openLive(win);
      if (n !== gen.current) return closeLive(l);
      // Stopped from the browser's own bar.
      l.stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (cur.current !== l) return;
        cur.current = null;
        setLive(null);
      });
      cur.current = l;
      setLive(l);
    } catch (e) {
      if (n === gen.current)
        setWhy(e?.why === 'cancel' ? '' : e?.why || 'failed');
    } finally {
      d.title = title;
      if (n === gen.current) setBusy(false);
    }
  };
  useEffect(() => stop, [room, off, stop]);
  return { can, live, busy, why, start, stop, setWhy };
}

/** The room's screen live (`live`, useRoomLive's), over the slide drawn
    under it once its picture comes (`onShown`). A click on it is a click
    at that place on the slides' window `room`, told to `onPick`
    (show.js roomTarget's); scrolls go to the room's page where the
    browser lets them (roomLive.js scrollFrom), asked on the first click. */
function RoomPicture({ live, room, onPick, onShown }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  const scrolls = useRef(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    scrolls.current = false;
    v.srcObject = live.stream;
    v.play?.()?.catch?.(() => {});
    const shown = () => v.videoWidth > 0 && setOn(true);
    v.addEventListener('loadeddata', shown);
    v.addEventListener('resize', shown);
    // Scrolls go on from the click that started it, where that still counts.
    scrollFrom(live, v).then((ok) => (scrolls.current = scrolls.current || ok));
    return () => {
      v.removeEventListener('loadeddata', shown);
      v.removeEventListener('resize', shown);
      v.srcObject = null;
    };
  }, [live]);
  useEffect(() => {
    onShown?.(on);
    return () => onShown?.(false);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  // Where an event on the picture falls in the room's window, and what's there.
  const at = (e) => {
    const v = ref.current;
    if (!v || !room) return null;
    const r = v.getBoundingClientRect();
    return roomPoint(
      { x: e.clientX - r.left, y: e.clientY - r.top },
      { w: r.width, h: r.height },
      { w: v.videoWidth, h: v.videoHeight },
      { w: room.innerWidth, h: room.innerHeight },
    );
  };
  const targetAt = (p) => {
    try {
      return roomTarget(p ? room.document.elementFromPoint(p.x, p.y) : null);
    } catch {
      // The window's gone.
      return null;
    }
  };
  const down = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const v = ref.current;
    if (!v || !room) return;
    if (!scrolls.current && canScroll(live))
      scrollFrom(live, v).then(
        (ok) => (scrolls.current = scrolls.current || ok),
      );
    onPick(targetAt(at(e)), canScroll(live));
  };
  return (
    <video
      ref={ref}
      className={'dk-pv-room' + (on ? ' on' : '')}
      autoPlay
      muted
      playsInline
      onPointerDown={down}
    />
  );
}

const HEAD = 76,
  FOOT = 128,
  GAP = 14;
const LAYOUT_OPTS = [
  ['notes', 'pv-notes', 'Notes big'],
  ['prompt', 'pv-prompt', 'Notes only'],
  ['slide', 'pv-slide', 'Slide big'],
];

/** Presenter view, in box `box` of window `win`, for `deck`'s show, at
    `at` ({ i, step, black, full }: Present's onState), driving it through
    `ctl`. `screens` ({ slides, you }): the screens each is on, where the
    browser said. `onSwap`, `onSlidesWindow` and `onSlidesFull` (a promise
    of whether it could) move the slides. `here`: over the slides in their
    own window (one screen), with `onAudience` to show them again,
    `onWindow` for the bar's Full screen | In window (on, In window),
    `onApart` to give presenter view a window of its own (for a call),
    and, with a second display connected (`two`), `onPush` to send them
    there.
    `share` ({ stream, shown, label, whole }): a screen or window shared
    into the room's view (`onShare` asks for one, `onShareShow` shows it
    or the slides, `onShareStop` ends it); `shareSeen`: the room sees it
    now (a whole screen only while you're out of presenter view). `room`:
    the slides' window, for Live. What stops a share from starting is said
    here (`onShare` gives the words), never on the room's screen. */
export function PresenterView({
  win,
  box,
  deck,
  pic,
  at,
  ctl,
  onEnd,
  screens = null,
  onSwap,
  onSlidesWindow,
  onSlidesFull,
  here = false,
  onAudience = null,
  onWindow = null,
  onApart = null,
  two = null,
  onPush = null,
  share = null,
  shareSeen = false,
  onShare = null,
  onShareShow,
  onShareStop,
  room = null,
}) {
  const slides = useMemo(() => D.shownSlides(deck), [deck]);
  const i = Math.max(0, Math.min(at.i, slides.length - 1));
  const cur = slides[i];
  const up = upNext(slides, i, at.step);
  const [size, setSize] = useState(() => ({
    w: win.innerWidth,
    h: win.innerHeight,
  }));
  const [now, setNow] = useState(() => Date.now());
  // The timer: from when the show began, or held (paused) at `held` ms.
  const [timer, setTimer] = useState(() => ({ from: Date.now(), held: null }));
  const [prefs, setPrefs] = useState(() => presenterPrefs());
  const [own, setOwn] = useState(false);
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState('');
  // What kept a share from starting.
  const [shareErr, setShareErr] = useState('');
  useEffect(() => {
    if (!shareErr) return undefined;
    const t = setTimeout(() => setShareErr(''), 9000);
    return () => clearTimeout(t);
  }, [shareErr]);
  const startShare = async () => {
    setShareErr('');
    setShareErr((await onShare?.()) || '');
  };
  // The room's screen live in the slide's place, and a line under it for
  // a moment (what a click on it couldn't do).
  const rl = useRoomLive({ win, room, off: here });
  const [seen, setSeen] = useState(false);
  const [say, setSay] = useState('');
  const sayT = useRef(0);
  const strip = useRef(null);
  const root = useRef(null);
  // The bar's Full screen | In window, for F.
  const toggleRef = useRef(null);
  const layout = prefs.layout;
  const notesSize = prefs.sizes[layout];
  const save = (patch) => setPrefs(savePresenterPrefs(patch));
  const resize = (by) =>
    save({
      sizes: {
        [layout]: Math.max(NOTES_MIN, Math.min(NOTES_MAX, notesSize + by)),
      },
    });

  // The window it's in: Fil's after a swap.
  useEffect(() => {
    const fit = () => setSize({ w: win.innerWidth, h: win.innerHeight });
    const fs = () => setOwn(!!win.document.fullscreenElement);
    fit();
    fs();
    win.addEventListener('resize', fit);
    win.document.addEventListener('fullscreenchange', fs);
    return () => {
      win.removeEventListener('resize', fit);
      win.document.removeEventListener('fullscreenchange', fs);
    };
  }, [win]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  // The strip follows the show.
  useEffect(() => {
    strip.current
      ?.querySelector('.on')
      ?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [i, layout]);
  // Screens shuts on a click outside it.
  useEffect(() => {
    if (!open) return;
    const away = (e) => {
      if (!e.target.closest?.('.dk-pv-scrw')) setOpen(false);
    };
    win.document.addEventListener('pointerdown', away, true);
    return () => win.document.removeEventListener('pointerdown', away, true);
  }, [open, win]);
  useEffect(() => {
    if (!open) setHint('');
  }, [open]);
  useEffect(() => () => clearTimeout(sayT.current), []);
  // Why Live didn't come, said where it would have.
  useEffect(() => {
    if (!rl.why) return;
    clearTimeout(sayT.current);
    setSay('The room’s screen couldn’t be shown here.');
    sayT.current = setTimeout(() => {
      setSay('');
      rl.setWhy('');
    }, 6000);
  }, [rl.why]); // eslint-disable-line react-hooks/exhaustive-deps

  // The show's keys, in this window: Present's own in the slides'.
  useEffect(() => {
    const key = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const c = ctl.current;
      if (!c) return;
      const k = e.key;
      if (k === 'Escape' && open) setOpen(false);
      else if (
        [
          'ArrowRight',
          'ArrowDown',
          ' ',
          'Enter',
          'PageDown',
          'n',
          'N',
        ].includes(k)
      )
        c.next();
      else if (
        ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k)
      )
        c.prev();
      else if (k === 'Home') c.go(0, true);
      else if (k === 'End') c.go(slides.length - 1, true);
      else if (k === 'b' || k === 'B' || k === '.') c.black();
      else if (k === 'f' || k === 'F') toggleRef.current?.();
      else if (k === 'Escape' && !win.document.fullscreenElement) onEnd();
      else if (k === '=' || k === '+') resize(2);
      else if (k === '-') resize(-2);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    win.addEventListener('keydown', key, true);
    return () => win.removeEventListener('keydown', key, true);
  }, [win, ctl, slides.length, onEnd, open, layout, notesSize]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cur || !box) return null;
  const held = timer.held != null;
  const elapsed = held ? timer.held : now - timer.from;
  const pause = () =>
    setTimer((t) =>
      t.held != null
        ? { from: Date.now() - t.held, held: null }
        : { ...t, held: Date.now() - t.from },
    );
  const restart = () =>
    setTimer((t) => ({ from: Date.now(), held: t.held != null ? 0 : null }));
  const g = presenterGeometry(layout, size.w, size.h, {
    head: HEAD,
    foot: FOOT + GAP,
    ratio: D.DECK_H / D.DECK_W,
  });
  const keep = (e) => e.preventDefault(); // buttons don't take the keys' focus
  const c = () => ctl.current;
  const time = new Date(now).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  const fillOwn = () =>
    (root.current?.closest('.dk-show-host') || win.document.documentElement)
      .requestFullscreen?.()
      ?.catch?.(() => {});
  // Full screen or in the window: Fil's (here, the pick kept for the next
  // show), or presenter view's own.
  const toggleFull = () =>
    onWindow
      ? onWindow(own)
      : own
        ? win.document.exitFullscreen?.().catch(() => {})
        : fillOwn();
  toggleRef.current = toggleFull;
  const where = here
    ? two === true
      ? 'Second display'
      : two === false
        ? 'One display'
        : 'Screens'
    : at.full
      ? screens?.slides
        ? `Slides on ${screenName(screens.slides)}`
        : 'Slides full screen'
      : 'Slides in a window';

  // A line under the slide for a moment.
  const tell = (t) => {
    clearTimeout(sayT.current);
    setSay(t);
    sayT.current = setTimeout(() => setSay(''), 4000);
  };
  // A click on the room's live picture, at what's there (show.js roomTarget).
  const pick = (t, scrolls) => {
    if (t?.link) c()?.page(t.link);
    else if (t?.close) c()?.page(null);
    else if (t?.press) t.press.click();
    else if (t?.page)
      tell(
        scrolls
          ? 'Scrolling here scrolls the room’s page. To click or type in it, use it on the room’s screen.'
          : 'To click, type or scroll in the page, use it on the room’s screen.',
      );
  };
  const live = !!rl.live && seen;
  const toggleLive = () => (rl.live ? rl.stop() : rl.start());
  const nowHead = (
    <div className="dk-pv-nowh">
      <h3>Now</h3>
      {rl.can && (
        <button
          type="button"
          className={'dk-pv-livebtn' + (rl.live ? ' on' : '')}
          aria-pressed={!!rl.live}
          disabled={rl.busy}
          onMouseDown={keep}
          onClick={toggleLive}
        >
          <span className="dot" />
          {rl.live ? 'Live' : 'Show live'}
        </button>
      )}
    </div>
  );
  const nowSlide = (w) => (
    <div
      className="dk-pv-slide"
      style={{ width: w, height: Math.round((w * D.DECK_H) / D.DECK_W) }}
      onClick={(e) => {
        const a = e.target.closest?.('a.dk-link');
        if (!a) return;
        e.preventDefault();
        c()?.page(a.getAttribute('href'));
      }}
    >
      {/* Drawn still under the room's picture: its pages and browsers
          needn't run twice. */}
      <SlideView
        deck={deck}
        slide={cur}
        width={w}
        pic={pic}
        number={D.slideNumber(deck, cur)}
        hidden={waitingEls(cur, settledStep(cur, at.step))}
        held={D.heldVideos(cur, settledStep(cur, at.step))}
        links
        still={live}
      />
      {/* What the room sees instead of the slide: what's shared. */}
      {shareSeen && !live && (
        <LiveVideo stream={share.stream} className="dk-pv-shared" />
      )}
      {/* A link's page open over the audience's slides, as their drawer
          draws it, until the room's picture shows the page itself. */}
      {at.page && !live && (
        <div className="dk-pv-drawer">
          <div className="pnl">
            <div className="bar">
              <Icon name="globe" />
              <b>{pageHost(at.page)}</b>
              <button
                type="button"
                onMouseDown={keep}
                onClick={() => c()?.page(null)}
              >
                Close page
              </button>
            </div>
            <div className="body">
              {rl.can ? (
                <button
                  type="button"
                  className="dk-pv-livebtn big"
                  disabled={rl.busy}
                  onMouseDown={keep}
                  onClick={toggleLive}
                >
                  <span className="dot" />
                  See it live
                </button>
              ) : (
                <span>The room sees this page</span>
              )}
            </div>
          </div>
        </div>
      )}
      {rl.live && (
        <RoomPicture
          live={rl.live}
          room={room}
          onPick={pick}
          onShown={setSeen}
        />
      )}
      {at.black && (
        <div className="dk-pv-black">
          <Icon name="eye-off" />
          The screen is black: B shows the slide again
        </div>
      )}
      {share?.shown && (
        <div className="dk-pv-live">
          <span className="dot" />
          {share.whole
            ? 'Your screen goes to the room while you’re in another app'
            : `The room sees ${share.label || 'what you share'}`}
        </div>
      )}
      {at.page && live && (
        <div className="dk-pv-page">
          <Icon name="globe" />
          <span>{pageHost(at.page)}</span>
          <button
            type="button"
            onMouseDown={keep}
            onClick={() => c()?.page(null)}
          >
            Close page
          </button>
        </div>
      )}
      {say && (
        <div className="dk-pv-say" role="status">
          {say}
        </div>
      )}
    </div>
  );
  const nextLabel = !up
    ? 'Next'
    : up.at === i
      ? `Next: build ${up.build} of ${up.builds}`
      : 'Next slide';
  const nextSlide = (w) => (
    <div
      className="dk-pv-next"
      style={{ width: w, height: Math.round((w * D.DECK_H) / D.DECK_W) }}
    >
      {up ? (
        <SlideView
          deck={deck}
          slide={up.slide}
          width={w}
          pic={pic}
          number={D.slideNumber(deck, up.slide)}
          hidden={waitingEls(up.slide, up.step)}
          still
        />
      ) : (
        <span>The end of the slides</span>
      )}
    </div>
  );
  const notes = (
    <>
      <div className="dk-pv-notes-h">
        <h3>Notes</h3>
        <span className="dk-pv-size">{notesSize}</span>
        <button
          type="button"
          className="dk-pv-ic"
          aria-label="Smaller notes"
          data-tip="Smaller notes"
          data-key="−"
          disabled={notesSize <= NOTES_MIN}
          onMouseDown={keep}
          onClick={() => resize(-2)}
        >
          <Icon name="minus" />
        </button>
        <button
          type="button"
          className="dk-pv-ic"
          aria-label="Bigger notes"
          data-tip="Bigger notes"
          data-key="+"
          disabled={notesSize >= NOTES_MAX}
          onMouseDown={keep}
          onClick={() => resize(2)}
        >
          <Icon name="plus" />
        </button>
      </div>
      <div className="dk-pv-notes" style={{ fontSize: notesSize }}>
        {cur.notes?.trim() ? (
          cur.notes
            .trim()
            .split(/\n\s*\n/)
            .map((t, n) => <p key={n}>{t}</p>)
        ) : (
          <p className="none">No notes on this slide.</p>
        )}
      </div>
    </>
  );

  let main;
  if (layout === 'prompt')
    main = (
      <main className="dk-pv-main">
        <section className="dk-pv-text">{notes}</section>
        <aside className="dk-pv-side" style={{ width: g.side }}>
          {nowHead}
          {nowSlide(g.now.w)}
          <h3 className="gap">{nextLabel}</h3>
          {nextSlide(g.next.w)}
        </aside>
      </main>
    );
  else if (layout === 'slide')
    main = (
      <main className="dk-pv-main">
        <section className="dk-pv-now" style={{ width: g.now.w }}>
          {nowHead}
          {nowSlide(g.now.w)}
        </section>
        <aside className="dk-pv-side" style={{ width: g.side }}>
          <h3>{nextLabel}</h3>
          {nextSlide(g.next.w)}
          <div className="dk-pv-col-notes">{notes}</div>
        </aside>
      </main>
    );
  else
    main = (
      <main className="dk-pv-main">
        <section className="dk-pv-now" style={{ width: g.side }}>
          {nowHead}
          {nowSlide(g.now.w)}
          <h3 className="gap">{nextLabel}</h3>
          {nextSlide(g.next.w)}
        </section>
        <section className="dk-pv-text">{notes}</section>
      </main>
    );

  // Screens: the two screens drawn to scale, the slides' one with the slide.
  const pair =
    screens?.slides && screens?.you ? [screens.slides, screens.you] : null;
  const k = pair
    ? Math.min(
        176 / Math.max(...pair.map((s) => s.width || 1)),
        100 / Math.max(...pair.map((s) => s.height || 1)),
      )
    : 0;
  const dims = (s) => ({
    width: Math.max(72, Math.round((s.width || 1) * k)),
    height: Math.max(44, Math.round((s.height || 1) * k)),
  });
  const fill = async () => {
    setHint('');
    const ok = await onSlidesFull?.();
    if (ok === false)
      setHint('Click the slides once, then press F to fill their screen.');
    else setOpen(false);
  };
  const screensPop = open && (
    <div className="dk-pv-pop" role="dialog" aria-label="Screens">
      <h4>Screens</h4>
      {pair ? (
        <div className="dk-pv-arr">
          <figure className="aud">
            <div className="scr" style={dims(pair[0])}>
              <SlideThumb
                deck={deck}
                slide={cur}
                width={dims(pair[0]).width}
                pic={pic}
              />
              <span>Slides</span>
            </div>
            <figcaption>
              {screenName(pair[0])}
              <small>
                {pair[0].width} × {pair[0].height}
              </small>
            </figcaption>
          </figure>
          <figure>
            <div className="scr you" style={dims(pair[1])}>
              <i />
              <span>You</span>
            </div>
            <figcaption>
              {screenName(pair[1])}
              <small>
                {pair[1].width} × {pair[1].height}
              </small>
            </figcaption>
          </figure>
        </div>
      ) : (
        !here && (
          <p className="dk-pv-pop-note">
            {at.full
              ? 'The slides fill a screen.'
              : 'The slides are in Fil’s window. Move it to the screen the room sees, then pick Full screen.'}
          </p>
        )
      )}
      {here ? (
        <>
          <p className="dk-pv-pop-note">
            {two === true
              ? 'A second display is connected. Push the slides to it, and presenter view gets a window of its own on this screen.'
              : two === false
                ? 'One display. Connect a second display or a projector to push the slides to it.'
                : 'This browser can’t tell whether a second display is connected. Chrome and Edge can.'}
          </p>
          {two === true && (
            <button
              type="button"
              className="dk-pv-swap"
              onMouseDown={keep}
              onClick={() => {
                setOpen(false);
                onPush?.();
              }}
            >
              <Icon name="screen-share" />
              Push to second display
            </button>
          )}
          {onApart && (
            <>
              <div className="dk-pv-sep" />
              <button
                type="button"
                className="dk-pv-row"
                onMouseDown={keep}
                onClick={() => {
                  setOpen(false);
                  onApart();
                }}
              >
                <span className="ck" />
                <Icon name="app-window" />
                <span className="t">
                  Presenter view in its own window
                  <small>
                    For a call: share Fil’s window, and the call sees only the
                    slides.
                  </small>
                </span>
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            className="dk-pv-swap"
            onMouseDown={keep}
            onClick={() => {
              setOpen(false);
              onSwap?.();
            }}
          >
            <Icon name="swap" />
            Swap screens
          </button>
          <div className="dk-pv-sep" />
          <h4>Show the slides</h4>
          <button
            type="button"
            className={'dk-pv-row' + (at.full ? ' on' : '')}
            aria-pressed={!!at.full}
            onMouseDown={keep}
            onClick={fill}
          >
            <span className="ck">{at.full && <Icon name="check" />}</span>
            <Icon name="monitor" />
            <span className="t">Full screen</span>
            {pair && <small>{screenName(pair[0])}</small>}
          </button>
          <button
            type="button"
            className={'dk-pv-row' + (!at.full ? ' on' : '')}
            aria-pressed={!at.full}
            onMouseDown={keep}
            onClick={() => {
              onSlidesWindow?.();
              setOpen(false);
            }}
          >
            <span className="ck">{!at.full && <Icon name="check" />}</span>
            <Icon name="app-window" />
            <span className="t">
              In a window
              <small>
                To share in a call: you keep presenter view, the call gets the
                slides.
              </small>
            </span>
          </button>
          {hint && <p className="dk-pv-pop-hint">{hint}</p>}
        </>
      )}
      <div className="dk-pv-sep" />
      <button
        type="button"
        className="dk-pv-row sw"
        role="switch"
        aria-checked={prefs.auto}
        onMouseDown={keep}
        onClick={() => save({ auto: !prefs.auto })}
      >
        <span className="t">
          Presenter view with two screens
          <small>
            Present starts it whenever a second screen is connected.
          </small>
        </span>
        <span className={'dk-pv-switch' + (prefs.auto ? ' on' : '')} />
      </button>
    </div>
  );

  const view = (
    <div className={'dk-pv l-' + layout} ref={root}>
      <header className="dk-pv-bar">
        <div className="dk-pv-timer">
          <b className={held ? 'held' : ''} aria-label="Time presenting">
            {clockOf(elapsed)}
          </b>
          <button
            type="button"
            className="dk-pv-ic"
            aria-label={held ? 'Resume timer' : 'Pause timer'}
            data-tip={held ? 'Resume timer' : 'Pause timer'}
            onMouseDown={keep}
            onClick={pause}
          >
            <Icon name={held ? 'play' : 'pause'} />
          </button>
          <button
            type="button"
            className="dk-pv-ic"
            aria-label="Restart timer"
            data-tip="Restart timer"
            onMouseDown={keep}
            onClick={restart}
          >
            <Icon name="rotate-cw" />
          </button>
        </div>
        <div className="dk-pv-where">
          Slide {i + 1} of {slides.length}
        </div>
        <div className="dk-pv-acts">
          <span className="dk-pv-clock">{time}</span>
          {here && onAudience && (
            <div className="dk-pv-view" role="group" aria-label="View">
              <button
                type="button"
                aria-pressed="false"
                onMouseDown={keep}
                onClick={onAudience}
              >
                Audience
              </button>
              <button
                type="button"
                className="on"
                aria-pressed="true"
                onMouseDown={keep}
              >
                Presenter
              </button>
            </div>
          )}
          <div className="dk-pv-seg" role="group" aria-label="Layout">
            {LAYOUT_OPTS.map(([v, icon, label]) => (
              <button
                key={v}
                type="button"
                className={v === layout ? 'on' : ''}
                aria-pressed={v === layout}
                aria-label={label}
                data-tip={label}
                onMouseDown={keep}
                onClick={() => save({ layout: v })}
              >
                <Icon name={icon} />
              </button>
            ))}
          </div>
          <div className="dk-pv-scrw">
            <button
              type="button"
              className={'dk-pv-scr' + (open ? ' open' : '')}
              aria-expanded={open}
              aria-haspopup="dialog"
              onMouseDown={keep}
              onClick={() => setOpen((o) => !o)}
            >
              <span
                className={
                  'dot' + ((here ? two === true : at.full) ? ' on' : '')
                }
              />
              <span className="t">{where}</span>
              <Icon name="chev-d" />
            </button>
            {screensPop}
          </div>
          <button
            type="button"
            className="dk-pv-btn"
            onMouseDown={keep}
            onClick={toggleFull}
          >
            <Icon name={own ? 'minimize' : 'expand'} />
            {own ? 'In window' : 'Full screen'}
          </button>
          <button
            type="button"
            className="dk-pv-btn end"
            onMouseDown={keep}
            onClick={onEnd}
          >
            <Icon name="x" />
            End
          </button>
        </div>
      </header>

      {main}

      <footer className="dk-pv-foot">
        <div className="dk-pv-ctl">
          <button
            type="button"
            className="dk-pv-ic big"
            aria-label="Back"
            data-tip="Back"
            disabled={i === 0}
            onMouseDown={keep}
            onClick={() => c()?.prev()}
          >
            <Icon name="arrow-l" />
          </button>
          <button
            type="button"
            className="dk-pv-go"
            onMouseDown={keep}
            onClick={() => c()?.next()}
          >
            {up ? 'Next' : 'End the show'}
            <Icon name="arrow-r" />
          </button>
          <button
            type="button"
            className={'dk-pv-ic big' + (at.black ? ' on' : '')}
            aria-pressed={!!at.black}
            aria-label="Black screen"
            data-tip="Black screen"
            data-key="B"
            onMouseDown={keep}
            onClick={() => c()?.black()}
          >
            <Icon name="eye-off" />
          </button>
          {/* A screen or window shown to the room, for a demo. */}
          {share ? (
            <div className="dk-pv-sharing">
              <button
                type="button"
                className={'dk-pv-share' + (share.shown ? ' on' : '')}
                aria-pressed={share.shown}
                onMouseDown={keep}
                onClick={() => onShareShow?.(!share.shown)}
              >
                <Icon name={share.shown ? 'slides' : 'screen-share'} />
                {share.shown ? 'Back to slides' : 'Show screen'}
              </button>
              <button
                type="button"
                className="dk-pv-ic big"
                aria-label="Stop sharing"
                data-tip="Stop sharing"
                onMouseDown={keep}
                onClick={onShareStop}
              >
                <Icon name="screen-share-off" />
              </button>
            </div>
          ) : (
            onShare && (
              <button
                type="button"
                className="dk-pv-share"
                onMouseDown={keep}
                onClick={startShare}
              >
                <Icon name="screen-share" />
                Share screen
              </button>
            )
          )}
          {shareErr && (
            <p className="dk-pv-share-err" role="alert">
              {shareErr}
            </p>
          )}
        </div>
        <nav className="dk-pv-strip" ref={strip} aria-label="Slides">
          {slides.map((s, n) => (
            <button
              key={s.id}
              type="button"
              className={'dk-pv-th' + (n === i ? ' on' : '')}
              aria-label={`Slide ${n + 1}`}
              aria-current={n === i}
              onMouseDown={keep}
              onClick={() => c()?.go(n)}
            >
              <SlideThumb
                deck={deck}
                slide={s}
                width={128}
                pic={pic}
                number={D.slideNumber(deck, s)}
              />
              <span>{n + 1}</span>
            </button>
          ))}
        </nav>
      </footer>
    </div>
  );
  return createPortal(view, box);
}

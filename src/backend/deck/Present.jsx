import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../ui.jsx';
import { api } from '../supabase.js';
import * as D from '../decks.js';
import { SlideView } from './SlideView.jsx';
import { preloadPages } from './pageHtml.js';
import {
  magicPairs,
  playBuild,
  playMagic,
  playTransition,
  settle,
} from './motion.js';

/* A deck presented: full screen, a slide at a time as big as the screen
   allows, each arriving with its transition and its builds coming in on
   their clicks (or by themselves), as Keynote plays a deck. A click (but
   one in a browser on the slide, which is used), →, Space or Return goes
   on; ← goes back to the slide before, built; Esc
   ends. `preview`: played inside its box instead, from the slide before
   into slide `start` and through its builds, then `onClose`.

   `audience`: the slides the audience sees beside presenter view
   (PresenterView.jsx), which drives them through `ctl` ({ next, prev, go,
   black }) and hears where they are from `onState` ({ i, step, black,
   full }). They go full screen on `screen` (Window Management's, another
   display) when given, else they stay in the window until F or Full
   screen; notes stay in the presenter's window, and `onPresenter` (while
   that window is shut) opens it again. With presenter view they draw in
   `box` (PresenterView.jsx's openShow), whose host the show puts full
   screen, in window `win`: Fil's, or the presenter's after a swap.
   The bar switches the show between the audience's view and presenter
   view (`onView`: in this window, over the slides, on one screen), and
   with a second display connected (`two`) pushes the slides to it
   (`onPush`), presenter view coming here. `quiet`: presenter view is over
   the slides and takes the keys. `share`: a screen or window the
   presenter shares from presenter view, drawn over the slides while
   `shareOn`; the next click or key takes the room back to the slides
   (`onShareHide`), the share kept for Show screen. On one screen the
   bar shows it or the slides too (`shareShown`, `onShareShow`).
   `onWindow`: the bar's Full screen | In window, for a show in Fil's own
   window (on, In window); `stay`: leaving full screen keeps the show on,
   back in the window, instead of ending it.

   A thing's link (decks.js `link`), clicked, opens its page in a drawer
   over the slides, so the show stays full screen; Esc, the next click
   or key, or the slide beside it close it, and Open in browser (or a
   ⌘-click on the thing) takes it to a tab of its own. A site that won't
   be shown in other sites' pages (the server reads it: `workspaceId`'s
   fetchLink) says so there. */

const groupsOf = (s) => (s ? D.buildSteps(s) : []);
/** The ids of slide `s`'s elements still waiting for builds, `shown`
    groups of them in; not those Magic Move carried in (`carry`), which
    arrive moving. */
function waiting(s, shown, carry = null) {
  const out = new Set();
  groupsOf(s).forEach((g, i) => {
    if (i >= shown)
      for (const it of g.items)
        if (it.kind !== 'play' && !carry?.has(it.el)) out.add(it.el);
  });
  return out;
}
/** What Magic Move carries from slide `a` into slide `b`: the ids of
    `b`'s elements matched on `a`. */
const carried = (a, b) =>
  a && b && b.transition?.fx === 'magic'
    ? new Set(magicPairs(a, b).keys())
    : null;

const hostOf = (url) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};
const stop = (e) => e.stopPropagation();

/** Whether `url` is on the address this page is on. */
const filsOwn = (url) => {
  try {
    return new URL(url).origin === location.origin;
  } catch {
    return false;
  }
};

/** The page a thing's link opens, in a drawer over the show: its address,
    Reload, Open in browser and Close; the slide beside it closes it too. */
function PageDrawer({ page, workspaceId, onClose }) {
  const [tick, setTick] = useState(0);
  const [ready, setReady] = useState(false);
  const [refused, setRefused] = useState(false);
  const { url } = page;
  // Whether the site lets other sites frame it.
  useEffect(() => {
    if (!workspaceId) return undefined;
    let on = true;
    api('fetchLink', { url, workspaceId })
      .then((r) => on && r?.frameable === false && setRefused(true))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [url, workspaceId]);
  const host = hostOf(url);
  let rest = '';
  try {
    const u = new URL(url);
    rest = (u.pathname === '/' ? '' : u.pathname) + u.search;
  } catch {
    // (decks.js keeps only whole addresses.)
  }
  const out = (
    <a
      className="dk-dw-btn"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-tip="Open in browser"
      aria-label="Open in browser"
    >
      <Icon name="external" />
    </a>
  );
  return (
    <div
      className="dk-drawer"
      onPointerDown={stop}
      onClick={stop}
      onContextMenu={stop}
      onDoubleClick={stop}
    >
      <div className="dk-dw-scrim" aria-hidden="true" onPointerDown={onClose} />
      <section className="dk-dw-panel" role="dialog" aria-label={host}>
        <header className="dk-dw-bar">
          <span className="dk-dw-addr">
            <Icon name="globe" />
            <b>{host}</b>
            {rest && <span>{rest}</span>}
          </span>
          {!refused && (
            <button
              type="button"
              className="dk-dw-btn"
              data-tip="Reload"
              aria-label="Reload"
              onClick={() => {
                setReady(false);
                setTick((t) => t + 1);
              }}
            >
              <Icon name="redo" />
            </button>
          )}
          {out}
          <button
            type="button"
            className="dk-dw-btn"
            data-tip="Close"
            data-key="Esc"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </header>
        <div className="dk-dw-body">
          {refused ? (
            <div className="dk-dw-refused">
              <Icon name="globe" />
              <p>{host} can’t be shown inside another page.</p>
              <a
                className="dk-chip"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="external" />
                Open in browser
              </a>
            </div>
          ) : (
            <iframe
              key={tick}
              title={host}
              src={url}
              // Without credentials it has none of the person's sign-ins.
              credentialless
              // (A page on this address runs apart from it, or it could reach
              // the studio.)
              sandbox={`allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox${filsOwn(url) ? '' : ' allow-same-origin'}`}
              referrerPolicy="no-referrer"
              allow="fullscreen; clipboard-write"
              onLoad={() => setReady(true)}
            />
          )}
          {!ready && !refused && <span className="spin dk-dw-spin" />}
        </div>
      </section>
    </div>
  );
}

/** A live screen share (a MediaStream) drawn in a video, in whichever
    window it's in. */
export function LiveVideo({ stream, className }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || v.srcObject === stream) return;
    v.srcObject = stream;
    v.play?.()?.catch?.(() => {});
  }, [stream]);
  return <video ref={ref} className={className} autoPlay muted playsInline />;
}

export function Present({
  deck,
  start = 0,
  pic,
  onClose,
  preview = false,
  onAt,
  audience = false,
  screen = null,
  ctl,
  onState,
  onPresenter,
  box = null,
  win = window,
  workspaceId = null,
  onView = null,
  two = null,
  onPush = null,
  quiet = false,
  share = null,
  shareOn = false,
  onShareHide = null,
  shareShown = false,
  onShareShow = null,
  onWindow = null,
  stay = false,
}) {
  const slides = useMemo(
    () => (preview ? deck.slides : D.shownSlides(deck)),
    [deck, preview],
  );
  const first = Math.max(
    0,
    Math.min(slides.length - 1, preview ? Math.max(0, start - 1) : start),
  );
  const [st, setSt] = useState(() => ({
    i: first,
    step: preview ? 99 : 0,
    from: null,
    dir: 1,
    carry: null,
  }));
  const root = useRef(null);
  const stage = useRef(null);
  const layers = useRef({});
  const busy = useRef(null);
  const [size, setSize] = useState(() => ({
    w: win.innerWidth,
    h: win.innerHeight,
  }));
  const [chrome, setChrome] = useState(!preview);
  const [notes, setNotes] = useState(false);
  const [black, setBlack] = useState(false);
  const [full, setFull] = useState(false);
  // A window filling its screen without being full screen in the page's
  // sense: the browser's own full screen.
  const [fills, setFills] = useState(false);
  // A thing's link open in the drawer ({ url }), and whether full screen
  // was taken away by a link opened in a tab of its own (`out`: the show
  // stays, and goes full screen again on F or the next click or key).
  const [page, setPage] = useState(null);
  const pageRef = useRef(null);
  pageRef.current = page;
  const [out, setOut] = useState(false);
  const away = useRef(0);
  const back = useRef(0);
  const idle = useRef(0);
  const live = useRef(st);
  live.current = st;
  // Read when full screen is left (the show stays on beside presenter
  // view, or once in the window): presenter view may have come or gone.
  const audRef = useRef(audience);
  audRef.current = audience || stay;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const shareRef = useRef(null);
  shareRef.current = share && shareOn && onShareHide;
  const cur = slides[st.i];

  // As big as the box (the screen) allows.
  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const fit = () => setSize({ w: box.clientWidth, h: box.clientHeight });
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  const k = Math.min(size.w / D.DECK_W, size.h / D.DECK_H);
  const W = Math.floor(D.DECK_W * k),
    H = Math.floor(D.DECK_H * k);

  // Full screen, and ended when full screen is left (the audience's only
  // leave it: a browser may take it back as presenter view's window
  // opens, and Esc again or End stops the show). Asked for as it's drawn,
  // so that window can open after it on the same click (a browser lets
  // one click do both only in that order). In a show's box, the show asks.
  useLayoutEffect(() => {
    if (preview || box) return;
    const el = root.current;
    if (!audience || screen)
      el?.requestFullscreen?.(screen ? { screen } : undefined)?.catch?.(
        () => {},
      );
    return () => {
      if (document.fullscreenElement)
        document.exitFullscreen?.().catch(() => {});
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (preview) return;
    const doc = win.document;
    // Gone to a link's tab: hidden, or back for under a moment (a browser
    // may only say full screen is over once the page shows again).
    const gone = () =>
      away.current &&
      (doc.hidden ||
        !doc.hasFocus() ||
        performance.now() - Math.max(away.current, back.current) < 1500);
    const left = () => {
      setFull(!!doc.fullscreenElement);
      if (doc.fullscreenElement) return setOut(false);
      if (audRef.current) return;
      // Taken away by a link (its tab, Esc on the page's drawer): the show
      // stays.
      if (gone() || pageRef.current) {
        away.current = 0;
        setPage(null);
        return setOut(true);
      }
      closeRef.current();
    };
    const shown = () => {
      if (away.current && !doc.hidden) back.current = performance.now();
    };
    setFull(!!doc.fullscreenElement);
    const fit = () =>
      setFills(
        win.innerWidth >= win.screen.width &&
          win.innerHeight >= win.screen.height,
      );
    fit();
    win.addEventListener('resize', fit);
    doc.addEventListener('fullscreenchange', left);
    doc.addEventListener('visibilitychange', shown);
    win.addEventListener('focus', shown);
    return () => {
      win.removeEventListener('resize', fit);
      doc.removeEventListener('fullscreenchange', left);
      doc.removeEventListener('visibilitychange', shown);
      win.removeEventListener('focus', shown);
    };
  }, [win]); // eslint-disable-line react-hooks/exhaustive-deps
  const goFull = () =>
    (box?.parentNode || root.current)?.requestFullscreen?.()?.catch?.(() => {});
  // Out of full screen into the window, where the show stays on then.
  const canWindow = !!onWindow || audience;
  const goWindow = () =>
    onWindow ? onWindow(true) : win.document.exitFullscreen?.().catch(() => {});
  const toFull = () => (onWindow ? onWindow(false) : goFull());
  // Back to full screen after a link took it, on the click or key that
  // goes on.
  const again = () => {
    if (out && !win.document.fullscreenElement) goFull();
  };
  const openPage = useCallback((url) => {
    const link = D.readLink(url);
    if (link) setPage({ url: link });
  }, []);
  const closePage = useCallback(() => setPage(null), []);
  // Esc closes the page, not full screen, while it's open (Keyboard Lock,
  // where the browser has it; held down, Esc still leaves).
  useEffect(() => {
    const kb = win.navigator?.keyboard;
    if (!page || !kb?.lock || !win.document.fullscreenElement) return undefined;
    kb.lock(['Escape']).catch(() => {});
    return () => kb.unlock?.();
  }, [page, win]);

  /** Plays build group `g` of the slide shown; its elements are in once
      it's begun. */
  const playGroup = useCallback((s, g) => {
    const layer = layers.current[s.id];
    const group = groupsOf(s)[g];
    if (!layer || !group) return Promise.resolve();
    const carry = live.current.carry;
    const runs = group.items.map((it) => {
      // A video's own click starts it (SlideView's held), building nothing in.
      if (it.kind === 'play' || carry?.has(it.el)) return null;
      const e = s.els.find((x) => x.id === it.el);
      const node = layer.querySelector(`[data-el="${CSS.escape(it.el)}"]`);
      return e && node ? playBuild(node, e, it.at) : null;
    });
    return Promise.all(runs);
  }, []);

  // Every slide's page fetched ahead, from this one on: one fetched as its
  // slide came showed its picture, then started over as the page.
  useEffect(() => {
    if (!preview) preloadPages(slides, pic, live.current.i);
  }, [slides, pic, preview]);

  // A slide arriving: its transition from the slide before, then the
  // builds that don't wait for a click.
  useLayoutEffect(() => {
    if (st.from == null) return;
    const a = slides[st.from],
      b = slides[st.i];
    const outEl = layers.current[a?.id],
      inEl = layers.current[b?.id];
    if (!a || !b || !inEl) return;
    let on = true;
    const t = b.transition || { fx: 'none' };
    const back = st.dir < 0;
    const run =
      back || t.fx === 'none' || !outEl
        ? Promise.resolve()
        : t.fx === 'magic'
          ? playMagic(
              outEl,
              inEl,
              a,
              b,
              deck,
              t.dur,
              waiting(b, st.step, st.carry),
            )
          : playTransition(stage.current, outEl, inEl, t);
    busy.current = run;
    run.then(() => {
      if (!on) return;
      busy.current = null;
      setSt((s) => ({ ...s, from: null }));
    });
    return () => {
      on = false;
    };
  }, [st.i, st.from]); // eslint-disable-line react-hooks/exhaustive-deps

  // Builds that start on their own, once the slide is in.
  useEffect(() => {
    if (st.from != null || !cur) return;
    const gs = groupsOf(cur);
    if (st.step < gs.length && !gs[st.step].click) {
      const g = st.step;
      busy.current = playGroup(cur, g).then(() => (busy.current = null));
      setSt((s) => ({ ...s, step: Math.max(s.step, g + 1) }));
    }
  }, [st.from, st.i, st.step]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback(
    (to, built = false) => {
      const s = live.current;
      if (to < 0 || to >= slides.length || to === s.i) return false;
      for (const l of Object.values(layers.current)) settle(l);
      settle(stage.current);
      const back = to < s.i;
      const from = back || Math.abs(to - s.i) > 1 ? null : s.i;
      setSt({
        i: to,
        step: built ? groupsOf(slides[to]).length : 0,
        from,
        dir: back ? -1 : 1,
        carry: from == null || built ? null : carried(slides[from], slides[to]),
      });
      onAt?.(to);
      return true;
    },
    [slides, onAt],
  );
  const next = useCallback(() => {
    const s = live.current;
    if (pageRef.current) return setPage(null);
    if (black) return setBlack(false);
    // Sharing a screen: back to the slide, not on from it.
    if (shareRef.current) return shareRef.current();
    const slide = slides[s.i];
    // Mid-animation: it finishes at once, and the click does no more.
    if (busy.current) {
      for (const l of Object.values(layers.current)) settle(l);
      settle(stage.current);
      return;
    }
    const gs = groupsOf(slide);
    if (s.step < gs.length) {
      const g = s.step;
      busy.current = playGroup(slide, g).then(() => (busy.current = null));
      setSt((x) => ({ ...x, step: g + 1 }));
      return;
    }
    if (!go(s.i + 1) && !preview) onClose();
  }, [slides, go, playGroup, black, preview, onClose]);
  const prev = useCallback(
    () =>
      pageRef.current
        ? setPage(null)
        : shareRef.current
          ? shareRef.current()
          : go(live.current.i - 1, true),
    [go],
  );

  // Presenter view's hold on the show, and where it's at.
  useEffect(() => {
    if (ctl)
      ctl.current = {
        next,
        prev,
        go: (i, built) => go(i, built),
        black: (on) => setBlack((b) => (on == null ? !b : !!on)),
        page: (url) => (url ? openPage(url) : closePage()),
      };
  });
  useEffect(() => {
    onState?.({
      i: st.i,
      step: st.step,
      black,
      full: full || fills,
      page: page?.url || null,
    });
  }, [st.i, st.step, black, full, fills, page]); // eslint-disable-line react-hooks/exhaustive-deps

  // A preview plays through by itself: into the slide, then each build.
  useEffect(() => {
    if (!preview) return;
    const target = Math.min(start, slides.length - 1);
    let on = true;
    const tick = async () => {
      await new Promise((ok) => setTimeout(ok, 120));
      if (!on) return;
      if (target !== first) go(target);
      else setSt((s) => ({ ...s, step: 0 }));
      // Each click group a moment after the one before.
      for (let n = 0; n < 40 && on; n++) {
        await new Promise((ok) => setTimeout(ok, 250));
        if (busy.current) await busy.current;
        const s = live.current;
        if (s.from != null) continue;
        const gs = groupsOf(slides[target]);
        if (s.step >= gs.length) break;
        if (gs[s.step].click) next();
      }
      await new Promise((ok) => setTimeout(ok, 700));
      if (on) onClose();
    };
    tick();
    return () => {
      on = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (preview || quiet) return;
    const key = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      const on =
        [
          'ArrowRight',
          'ArrowDown',
          ' ',
          'Enter',
          'PageDown',
          'n',
          'N',
        ].includes(k) && !(k.toLowerCase() === 'n' && e.shiftKey);
      const off = [
        'ArrowLeft',
        'ArrowUp',
        'PageUp',
        'Backspace',
        'p',
        'P',
      ].includes(k);
      // A page open: Esc, or a key that goes on or back, closes it.
      if (pageRef.current) {
        if (!(on || off || k === 'Escape')) return;
        setPage(null);
      } else if (on) next();
      else if (off) prev();
      else if (k === 'Home') go(0, true);
      else if (k === 'End') go(slides.length - 1, true);
      else if (k === 'Escape') onClose();
      else if (k === 'b' || k === 'B' || k === '.') setBlack((b) => !b);
      else if ((k === 's' || k === 'S') && !audience) setNotes((n) => !n);
      else if (
        (k === 'f' || k === 'F') &&
        canWindow &&
        win.document.fullscreenElement
      )
        goWindow();
      else if (
        (k === 'f' || k === 'F') &&
        (canWindow || out) &&
        !win.document.fullscreenElement
      )
        toFull();
      else return;
      if ((on || off) && out && !win.document.fullscreenElement) goFull();
      e.preventDefault();
      e.stopPropagation();
    };
    win.addEventListener('keydown', key, true);
    return () => win.removeEventListener('keydown', key, true);
  }, [
    next,
    prev,
    go,
    slides.length,
    onClose,
    preview,
    audience,
    out,
    win,
    quiet,
    onWindow,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // The controls show while the pointer moves, and go after a moment.
  const wake = () => {
    if (preview) return;
    setChrome(true);
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setChrome(false), 2200);
  };
  useEffect(() => {
    wake();
    return () => clearTimeout(idle.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cur) return null;
  const from = st.from != null ? slides[st.from] : null;
  const view = (
    <div
      ref={root}
      className={
        'dk-present' + (preview ? ' dk-preview' : '') + (chrome ? '' : ' calm')
      }
      onPointerMove={wake}
      // Portaled out of a canvas tile: its events stop here, so the node
      // under it isn't picked or dragged.
      onPointerDown={(e) => {
        e.stopPropagation();
        // A link is opened by its click (below), not gone on from; a browser
        // on the slide is used, and its clicks stay in it.
        if (
          preview ||
          e.button !== 0 ||
          e.target.closest('.dk-pbar, .dk-pnotes, .dk-link, .dk-browser')
        )
          return;
        again();
        next();
      }}
      onClick={(e) => {
        e.stopPropagation();
        const a = e.target.closest?.('a.dk-link');
        if (!a || preview) return;
        // ⌘- or ⇧-click: a tab of its own, as a browser does.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
          away.current = performance.now();
          return;
        }
        e.preventDefault();
        openPage(a.getAttribute('href'));
      }}
      onAuxClick={(e) => {
        if (e.target.closest?.('a.dk-link')) away.current = performance.now();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.stopPropagation();
        if (preview) return;
        e.preventDefault();
        prev();
      }}
    >
      <div
        ref={stage}
        className="dk-pstage"
        style={{ width: W, height: H, '--dk-depth': `${W}px` }}
      >
        {[from, cur].filter(Boolean).map((s) => (
          <div
            key={s.id}
            className={'dk-player' + (s === cur ? ' in' : ' out')}
            ref={(n) =>
              n ? (layers.current[s.id] = n) : delete layers.current[s.id]
            }
          >
            {/* The slide going stays as it was while it goes, its page
                and videos playing, not swapped for their pictures. */}
            <SlideView
              deck={deck}
              slide={s}
              width={W}
              pic={pic}
              number={D.slideNumber(deck, s)}
              hidden={s === cur ? waiting(s, st.step, st.carry) : null}
              held={s === cur ? D.heldVideos(s, st.step) : null}
              play={s === cur}
              links={s === cur && !preview}
            />
          </div>
        ))}
        {black && <div className="dk-blackout" />}
      </div>
      {share && !preview && (
        <LiveVideo
          stream={share}
          className={'dk-pshare' + (shareOn && !black ? ' on' : '')}
        />
      )}
      {page && (
        <PageDrawer
          key={page.url}
          page={page}
          workspaceId={workspaceId}
          onClose={closePage}
        />
      )}
      {!preview && (
        <>
          {notes && (
            <div
              className="dk-pnotes"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <b>Notes · slide {st.i + 1}</b>
              <p>{cur.notes?.trim() || 'No notes on this slide.'}</p>
            </div>
          )}
          <div className="dk-pbar" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="dk-chip round"
              aria-label="Previous slide"
              data-tip="Previous"
              disabled={st.i === 0}
              onClick={prev}
            >
              <Icon name="arrow-l" />
            </button>
            <span className="dk-chip count">
              {st.i + 1} / {slides.length}
            </span>
            <button
              type="button"
              className="dk-chip round"
              aria-label="Next"
              data-tip="Next"
              onClick={next}
            >
              <Icon name="arrow-r" />
            </button>
            {!audience && (
              <button
                type="button"
                className={'dk-chip' + (notes ? ' on' : '')}
                aria-pressed={notes}
                onClick={() => setNotes((n) => !n)}
              >
                <Icon name="sticky" />
                Notes
              </button>
            )}
            {onView && (
              <div className="dk-pseg" role="group" aria-label="View">
                <button type="button" className="on" aria-pressed="true">
                  Audience
                </button>
                <button
                  type="button"
                  aria-pressed="false"
                  onClick={() => onView('presenter')}
                >
                  Presenter
                </button>
              </div>
            )}
            {onView && share && onShareShow && (
              <button
                type="button"
                className={'dk-chip' + (shareShown ? ' on' : '')}
                aria-pressed={shareShown}
                onClick={() => onShareShow(!shareShown)}
              >
                <Icon name={shareShown ? 'slides' : 'screen-share'} />
                {shareShown ? 'Back to slides' : 'Show screen'}
              </button>
            )}
            {onPush && two === true && (
              <button type="button" className="dk-chip" onClick={onPush}>
                <Icon name="screen-share" />
                Push to second display
              </button>
            )}
            {onPush && two === false && (
              <span className="dk-chip dim">
                <Icon name="monitor" />
                One display
              </span>
            )}
            {audience && onPresenter && (
              <button type="button" className="dk-chip" onClick={onPresenter}>
                <Icon name="monitor" />
                Presenter view
              </button>
            )}
            {full
              ? canWindow && (
                  <button
                    type="button"
                    className="dk-chip"
                    data-key="F"
                    onClick={goWindow}
                  >
                    <Icon name="minimize" />
                    In window
                  </button>
                )
              : (canWindow || out) && (
                  <button
                    type="button"
                    className="dk-chip"
                    data-key="F"
                    onClick={toFull}
                  >
                    <Icon name="expand" />
                    Full screen
                  </button>
                )}
            <button type="button" className="dk-chip" onClick={onClose}>
              <Icon name="x" />
              End
            </button>
          </div>
        </>
      )}
    </div>
  );
  return preview ? view : createPortal(view, box || document.body);
}

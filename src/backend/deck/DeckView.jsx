import {
  Suspense,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon, useUI, lazyPart } from '../ui.jsx';
import { PlanBridge } from '../planView.jsx';
import * as D from '../decks.js';
import { SlideView, useDeckPics } from './SlideView.jsx';
import { useDeckDoc } from './useDeck.js';
import { Present } from './Present.jsx';
import './deck.css';

const DeckEditor = lazyPart(() => import('./DeckEditor.jsx'));
const NO_ROWS = [];

/* Slides (decks.js) as a Code node shows them: on a canvas tile, a slide
   at a time with arrows to step through and Play to present; in the full
   view, the editor (DeckEditor.jsx). Changes save as new versions of the
   file through the canvas (PlanBridge's save). */

/** Stops a control inside a canvas tile from moving or opening the node. */
const own = {
  onPointerDown: (e) => e.stopPropagation(),
  onDoubleClick: (e) => e.stopPropagation(),
};

/** The width of `ref`'s box, followed. */
function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () =>
      setW(
        Math.min(el.clientWidth, (el.clientHeight * D.DECK_W) / D.DECK_H) ||
          el.clientWidth,
      );
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return w;
}

/** A deck Code node made (decks.js), from its `asset`; `interactive` in
    the full view. `still`: only a picture (the full view's strip, the
    Library), nothing in it a button. */
export function DeckView({ asset, interactive = false, still = false }) {
  const canvas = useContext(PlanBridge);
  const bridge = still ? null : canvas;
  const { toast } = useUI();
  const doc = useDeckDoc(asset, interactive ? bridge?.save : null, toast);
  if (!doc.deck)
    return (
      <div className={'dk-tile' + (interactive ? ' dk-full-ph' : '')}>
        <span className={'dk-ph' + (doc.error ? ' bad' : '')}>
          {doc.error ? (
            <>
              <Icon name="warn" />
              {doc.error}
            </>
          ) : (
            <span className="spin" />
          )}
        </span>
      </div>
    );
  if (interactive)
    return (
      <Suspense
        fallback={
          <div className="dk-tile dk-full-ph">
            <span className="dk-ph">
              <span className="spin" />
            </span>
          </div>
        }
      >
        <DeckEditor asset={asset} doc={doc} bridge={bridge} />
      </Suspense>
    );
  return <DeckTile asset={asset} deck={doc.deck} still={still || !canvas} />;
}

/** A deck on a canvas tile: a slide, stepped through with the arrows
    (shown on hover), Play to present it from that slide. */
function DeckTile({ asset, deck, still }) {
  const box = useRef(null);
  const width = useWidth(box);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(null);
  // A video's, page's or 3D model's links, from the canvas's library.
  const lib = useContext(PlanBridge)?.library?.() || NO_ROWS;
  const rowOf = useMemo(() => {
    const by = new Map(lib.map((a) => [a.id, a]));
    return (id) => by.get(id) || null;
  }, [lib]);
  const pic = useDeckPics(deck, asset.workspace_id, rowOf);
  const slides = deck.slides;
  const i = Math.min(at, Math.max(0, slides.length - 1));
  const slide = slides[i];
  return (
    <div ref={box} className="dk-tile">
      {slide && width > 0 && (
        <SlideView deck={deck} slide={slide} width={width} pic={pic} still />
      )}
      {!slide && (
        <span className="dk-ph">
          <Icon name="slides" />
        </span>
      )}
      {!still && slides.length > 0 && (
        <div className="dk-tile-bar">
          <button
            type="button"
            className="dk-chip round"
            aria-label="Previous slide"
            data-tip="Previous slide"
            disabled={i === 0}
            {...own}
            onClick={(e) => (e.stopPropagation(), setAt(i - 1))}
          >
            <Icon name="chev-l" />
          </button>
          <span className="dk-chip count">
            {i + 1} / {slides.length}
          </span>
          <button
            type="button"
            className="dk-chip round"
            aria-label="Next slide"
            data-tip="Next slide"
            disabled={i >= slides.length - 1}
            {...own}
            onClick={(e) => (e.stopPropagation(), setAt(i + 1))}
          >
            <Icon name="chev-r" />
          </button>
          <span className="dk-gap" />
          <button
            type="button"
            className="dk-chip"
            data-tip="Present from this slide"
            {...own}
            onClick={(e) => {
              e.stopPropagation();
              const shown = D.shownSlides(deck);
              setPlaying(Math.max(0, shown.indexOf(slide)));
            }}
          >
            <Icon name="play" />
            Play
          </button>
        </div>
      )}
      {playing != null && (
        <Present
          deck={deck}
          start={playing}
          pic={pic}
          onAt={(n) => {
            const s = D.shownSlides(deck)[n];
            if (s) setAt(slides.indexOf(s));
          }}
          onClose={() => setPlaying(null)}
          workspaceId={asset.workspace_id || null}
        />
      )}
    </div>
  );
}

import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon, Modal } from '../ui.jsx';
import * as D from '../decks.js';
import {
  TEMPLATES,
  TEMPLATE_GROUPS,
  TEMPLATE_BY_ID,
  templateDeck,
  templateSlides,
} from '../deckTemplates.js';
import { SlideView } from './SlideView.jsx';
import './deck.css';

/* Templates, as Figma Slides shows them: whole decks by what they're for
   (a pitch, a review, a lesson), each card flipping through its slides
   under the pointer; one opened shows every slide, big. From the canvas
   a template starts new slides (or a theme starts them blank); in the
   editor its slides join the deck, laid out in the deck's own theme
   (`deck`), all of them or the one shown. */

// Template pictures are the app's own files, shown by their paths.
const own = (src) => (src && !/^facet:/.test(src) ? src : null);

/** A template as a deck: in its own theme, or in `deck`'s. */
const deckOf = (id, deck) =>
  deck
    ? { ...deck, slides: templateSlides(id, deck, new Set()) }
    : templateDeck(id);

const Card = memo(function Card({ tp, deck, onOpen }) {
  const d = useMemo(
    () => deckOf(tp.id, deck),
    [tp.id, deck?.theme, deck?.look, deck?.mode, deck?.fonts],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0);
  const timer = useRef(0);
  // Under the pointer it flips through its slides.
  const flip = (on) => {
    clearInterval(timer.current);
    if (!on) return setAt(0);
    timer.current = setInterval(
      () => setAt((n) => (n + 1) % d.slides.length),
      850,
    );
  };
  useEffect(() => () => clearInterval(timer.current), []);
  const theme = D.THEME_BY_ID[tp.theme];
  return (
    <button
      type="button"
      className="dk-gal-card"
      onClick={onOpen}
      onPointerEnter={() => flip(true)}
      onPointerLeave={() => flip(false)}
      onFocus={() => flip(true)}
      onBlur={() => flip(false)}
    >
      <span className="dk-gal-shot">
        <SlideView
          deck={d}
          slide={d.slides[at] || d.slides[0]}
          width={260}
          pic={own}
        />
        <span className="dk-gal-dots" aria-hidden="true">
          {d.slides.map((s, i) => (
            <i key={s.id} className={i === at ? 'on' : ''} />
          ))}
        </span>
      </span>
      <b>{tp.name}</b>
      <small>
        {d.slides.length} slides{!deck && theme ? ` · ${theme.name}` : ''}
      </small>
    </button>
  );
});

const BlankCard = memo(function BlankCard({ theme, onPick }) {
  const d = useMemo(() => {
    const x = { title: 'Slides', ...D.themeLook(theme.id), slides: [] };
    return {
      ...x,
      slides: [
        D.makeSlide(
          x,
          'title',
          {
            label: theme.name,
            title: 'Your title here',
            subtitle: theme.short,
          },
          new Set(),
        ),
      ],
    };
  }, [theme.id]);
  return (
    <button type="button" className="dk-gal-card" onClick={onPick}>
      <span className="dk-gal-shot">
        <SlideView deck={d} slide={d.slides[0]} width={260} />
      </span>
      <b>{theme.name}</b>
      <small>One slide · blank</small>
    </button>
  );
});

/** A template opened: its slides big, one at a time, and every one under
    it to pick from. */
function Detail({ tp, deck, adding, onBack, onUse, stepper }) {
  const d = useMemo(() => deckOf(tp.id, deck), [tp.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(0);
  const strip = useRef(null);
  // The slide as big as its room allows, whole.
  const room = useRef(null);
  const [bigW, setBigW] = useState(0);
  useLayoutEffect(() => {
    const el = room.current;
    if (!el) return;
    const fit = () =>
      setBigW(
        Math.floor(
          Math.max(
            160,
            Math.min(
              860,
              el.clientWidth - 40,
              ((el.clientHeight - 40) * D.DECK_W) / D.DECK_H,
            ),
          ),
        ),
      );
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    strip.current
      ?.querySelector('.on')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [at]);
  // ← → step through its slides (the gallery passes them on).
  useEffect(() => {
    const key = (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      setAt((n) =>
        Math.max(
          0,
          Math.min(d.slides.length - 1, n + (e.key === 'ArrowRight' ? 1 : -1)),
        ),
      );
    };
    stepper.current = key;
    return () => (stepper.current = null);
  }, [d.slides.length, stepper]);
  const theme = D.THEME_BY_ID[tp.theme];
  return (
    <div className="dk-gal-detail">
      <div className="dk-gal-dh">
        <button type="button" className="dk-gal-back" onClick={onBack}>
          <Icon name="chev-l" />
          Templates
        </button>
        <div className="dk-gal-dt">
          <b>{tp.name}</b>
          <span>
            {tp.about} {d.slides.length} slides
            {!deck && theme ? `, in ${theme.name}` : ''}.
          </span>
        </div>
        <div className="dk-gal-acts">
          {adding && (
            <button
              type="button"
              className="btn"
              onClick={() => onUse(tp.id, at)}
            >
              Add this slide
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onUse(tp.id, null)}
          >
            {adding ? `Add all ${d.slides.length} slides` : 'Use template'}
          </button>
        </div>
      </div>
      <div className="dk-gal-big" ref={room}>
        {bigW > 0 && (
          <SlideView
            deck={d}
            slide={d.slides[at]}
            width={bigW}
            pic={own}
            className="dk-gal-bigslide"
          />
        )}
      </div>
      <div
        className="dk-gal-strip"
        ref={strip}
        role="listbox"
        aria-label="Slides"
      >
        {d.slides.map((s, i) => (
          <button
            key={s.id}
            type="button"
            role="option"
            aria-selected={i === at}
            className={i === at ? 'on' : ''}
            aria-label={`Slide ${i + 1}`}
            onClick={() => setAt(i)}
          >
            <SlideView deck={d} slide={s} width={128} pic={own} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** The templates window. `deck`: the deck being edited, whose theme the
    slides take (adding to it); else new slides are made. `onUse(pick)`:
    { template, slide } (a slide's index, or null for all of them), or
    { theme } for blank slides in a theme. */
export function TemplateGallery({ deck = null, onUse, onClose }) {
  const adding = !!deck;
  const [group, setGroup] = useState('all');
  const [open, setOpen] = useState(null);
  const groups = [
    { id: 'all', name: 'All templates' },
    ...TEMPLATE_GROUPS,
    ...(adding ? [] : [{ id: 'blank', name: 'Blank' }]),
  ];
  const list =
    group === 'all' ? TEMPLATES : TEMPLATES.filter((t) => t.group === group);
  const tp = open && TEMPLATE_BY_ID[open];
  // Its keys first, before the editor's and the full view's behind it
  // (whose Escape would close the slides, and arrows step to other files):
  // Escape closes it (or goes back from a template), arrows stay in it.
  const back = useRef(null);
  const stepper = useRef(null);
  back.current = tp ? () => setOpen(null) : onClose;
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        back.current();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.stopImmediatePropagation();
        stepper.current?.(e);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return (
    <Modal
      title={adding ? 'Add slides from a template' : 'New slides'}
      onClose={onClose}
      wide
      top={adding}
    >
      <div className="dk-gal">
        <nav className="dk-gal-nav" aria-label="Kinds of template">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              className={group === g.id && !tp ? 'on' : ''}
              aria-current={group === g.id && !tp}
              onClick={() => {
                setGroup(g.id);
                setOpen(null);
              }}
            >
              {g.name}
              <small>
                {g.id === 'all'
                  ? TEMPLATES.length
                  : g.id === 'blank'
                    ? D.THEMES.length
                    : TEMPLATES.filter((t) => t.group === g.id).length}
              </small>
            </button>
          ))}
        </nav>
        <div className="dk-gal-main">
          {tp ? (
            <Detail
              key={tp.id}
              tp={tp}
              deck={deck}
              adding={adding}
              stepper={stepper}
              onBack={() => setOpen(null)}
              onUse={(template, slide) => onUse({ template, slide })}
            />
          ) : group === 'blank' ? (
            <div className="dk-gal-grid">
              {D.THEMES.map((t) => (
                <BlankCard
                  key={t.id}
                  theme={t}
                  onPick={() => onUse({ theme: t.id })}
                />
              ))}
            </div>
          ) : (
            <div className="dk-gal-grid">
              {list.map((t) => (
                <Card
                  key={t.id}
                  tp={t}
                  deck={deck}
                  onOpen={() => setOpen(t.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

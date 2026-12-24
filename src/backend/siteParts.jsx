import { useEffect, useMemo, useState } from 'react';
import { Icon } from './ui.jsx';
import {
  componentsOf,
  tokensOf,
  fontLinks,
  systemLook,
  paletteShown,
} from './designSystem.js';

/* A design system's components on its canvas node, each one to open on
   its own in the Design tab: change it there, save, and every page using
   it follows. */

/** The components in system `asset` (read with `pageText`), as chips. */
export function SystemParts({ asset, pageText, onOpen }) {
  const [list, setList] = useState(null);
  const { id, url } = asset;
  useEffect(() => {
    let on = true;
    pageText({ id, url })
      .then(
        (t) =>
          on &&
          setList(componentsOf(t).map((c) => ({ key: c.key, name: c.name }))),
      )
      .catch(() => on && setList([]));
    return () => {
      on = false;
    };
    // The file, by its id and link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, url]);
  if (!list?.length) return null;
  return (
    <div className="lv-parts" onPointerDown={(e) => e.stopPropagation()}>
      <span className="lv-parts-h">
        <Icon name="component" />
        {list.length === 1 ? '1 component' : `${list.length} components`}
      </span>
      <div className="lv-parts-l">
        {list.map((c) => (
          <button
            key={c.key}
            type="button"
            className="chip lv-part"
            disabled={!onOpen}
            data-tip={
              onOpen
                ? `Edit ${c.name} on its own: every page using it follows`
                : c.name
            }
            onClick={() => onOpen?.(c.key)}
          >
            <Icon name="diamond" />
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- a design system's card ---------- */

// The Google Fonts a system's card shows, loaded into the studio once each.
const fontsIn = new Set();
export function useSystemFonts(urls) {
  const key = urls.join(' ');
  useEffect(() => {
    for (const href of urls) {
      if (fontsIn.has(href)) continue;
      fontsIn.add(href);
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = href;
      document.head.append(l);
    }
    // The links, by their addresses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** A system card's shape: taller than a page's 16:10, for its type, its
    colours and what it has. */
export const SYSTEM_RATIO = '4 / 3';
// Swatches a card has room for; past them, "+N".
const SWATCHES = 12;

/** A design system on its canvas node: on its own page colour, its
    heading font large, each font named in itself, a ladder of its text
    styles, its colours as one bar (the accent first), and what it has,
    read from its tokens (the whole style guide is in the full view and
    the Design tab). */
export function SystemCard({ asset, pageText }) {
  // The file's text, read for its id (another system shows nothing of
  // this one's while it loads), once it has a link.
  const [got, setGot] = useState(null);
  const { id, url } = asset;
  useEffect(() => {
    if (!url) return;
    let on = true;
    pageText({ id, url }).then(
      (t) => on && setGot({ id, text: t }),
      () => on && setGot({ id, text: '', failed: true }),
    );
    return () => {
      on = false;
    };
    // The file, by its id, once it has a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!url]);
  const text = got?.id === id ? got.text : null;
  const tokens = useMemo(() => (text ? tokensOf(text) : []), [text]);
  const look = useMemo(() => systemLook(tokens), [tokens]);
  useSystemFonts(useMemo(() => fontLinks(text), [text]));
  if (text == null)
    return (
      <span className="lv-ph">
        <span className="spin" />
      </span>
    );
  if (!tokens.length)
    return (
      <div className="lv-sys lv-sys-empty">
        <Icon name={got.failed ? 'warn' : 'palette'} />
        <span>
          {got.failed ? 'This design system couldn’t be read' : 'No tokens yet'}
        </span>
      </div>
    );
  const v = (name, fallback) => (name ? `var(${name}, ${fallback})` : fallback);
  const style = {
    // (Not a picture's link: the card fetches nothing but its fonts.)
    ...Object.fromEntries(
      tokens
        .filter((t) => !/url\(/i.test(t.value))
        .map((t) => [t.name, t.value]),
    ),
    '--sys-bg': v(look.role.bg, '#f6f6f4'),
    '--sys-heading': v(look.role.heading, '#16171a'),
    '--sys-text': v(look.role.text, '#26272b'),
    '--sys-muted': look.role.muted
      ? `var(${look.role.muted})`
      : 'color-mix(in srgb, var(--sys-text) 62%, transparent)',
    '--sys-r': `${look.radius}px`,
  };
  const head = look.fonts[0];
  // As many as fit, every hue among them, then "+N".
  const { shown, rest } = paletteShown(look.palette, SWATCHES);
  const facts = [
    look.colours.length && plural(look.colours.length, 'colour'),
    look.fonts.length && plural(look.fonts.length, 'font'),
    look.styles && plural(look.styles, 'text style'),
  ].filter(Boolean);
  return (
    <div className={'lv-sys' + (look.dark ? ' dark' : '')} style={style}>
      <div className="lv-sys-in">
        <div className="lv-sys-type">
          <span
            className="lv-sys-aa"
            aria-hidden="true"
            style={
              head
                ? {
                    fontFamily: `var(${head.v})`,
                    fontWeight: head.weight || 600,
                    letterSpacing: look.headingSpacing || undefined,
                  }
                : undefined
            }
          >
            Aa
          </span>
          <div className="lv-sys-side">
            {look.fonts.length > 0 && (
              <div className="lv-sys-fonts">
                {look.fonts.map((f) => (
                  <div key={f.v} className="lv-sys-font">
                    <b
                      style={{
                        fontFamily: `var(${f.v})`,
                        fontWeight: f.weight || (f.role === 'Body' ? 400 : 600),
                      }}
                    >
                      {f.name}
                    </b>
                    <small>
                      {f.role}
                      {f.weight ? ` · ${f.weight}` : ''}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        {/* Its text styles, largest to smallest, each as it's set. */}
        {look.ladder.length > 1 && (
          <div className="lv-sys-ladder" role="list" aria-label="Text styles">
            {look.ladder.map((t) => (
              <span
                key={t.style}
                role="listitem"
                aria-label={`${t.style}: ${t.size}`}
                data-tip={`${t.style} · ${t.size}${t.weight ? ` · ${t.weight}` : ''}`}
                style={{
                  fontFamily: t.family ? `var(${t.family})` : undefined,
                  fontWeight: t.weight || undefined,
                }}
              >
                Ag
              </span>
            ))}
          </div>
        )}
        {shown.length > 0 && (
          <div className="lv-sys-pal" role="list" aria-label="Colours">
            {shown.map((c) => (
              <span
                key={c.name}
                role="listitem"
                // Its accent, the brand's colour, wider.
                className={
                  'lv-sys-sw' + (c.name === look.role.accent ? ' accent' : '')
                }
                style={{ background: `var(${c.name})` }}
                aria-label={`${c.same.map((n) => n.slice(2)).join(', ')}: ${c.value}`}
                data-tip={`${c.same.map((n) => n.slice(2)).join(', ')} · ${c.value}`}
              />
            ))}
            {rest.length > 0 && (
              <span
                className="lv-sys-more"
                role="listitem"
                aria-label={`${rest.length} more: ${rest.flatMap((c) => c.same.map((n) => n.slice(2))).join(', ')}`}
                data-tip={rest
                  .flatMap((c) => c.same.map((n) => n.slice(2)))
                  .join(', ')}
              >
                +{rest.length}
              </span>
            )}
          </div>
        )}
        <p className="lv-sys-facts">{facts.join(' · ')}</p>
      </div>
    </div>
  );
}

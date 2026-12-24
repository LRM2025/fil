import {
  Fragment,
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, useUI } from './ui.jsx';
import { api } from './supabase.js';
import { evaluate, lineLinks } from './calc.js';
import { ownHash } from './chatLists.js';
import { fitBytes, textBytes } from './docEdit.js';
import { DOC_BYTES, TEXT_BYTES, sizeWords } from './longDocs.js';
import './calc.css';

/* A calculator node's sheet (calc.js): its lines typed on the left, each
   one's answer beside it, as Soulver shows them. The lines are typed in a
   textarea whose text is drawn underneath it, coloured by what each part
   is, on the same grid rows as the answers, so a line that wraps keeps
   its answer level with it. Saved as a document's text is: a moment after
   typing stops, against the version it started from; a sheet longer than a
   node holds (longDocs.js) as typing leaves it, since each save is a new
   version of its file.

   A link on a line ([words](address), or an address as it is: calc.js
   lineLinks) is drawn as what it opens, an icon and a name, and opens with
   a click, whenever the lines aren't being typed in. While they are, every
   line shows as typed, since the textarea over them can only break its
   text as written; ⌘-click opens a link then. */

/** What a link to Fil itself opens, for a sheet to draw it by: a function
    of its in-app address (its hash) giving { name, icon, color }, or null
    for what isn't known here. The canvas gives it (WorkspaceCanvas.jsx). */
export const CalcLinks = createContext(null);

/* ---------- what web links call themselves ---------- */

// A link written as its address shows as its page's title, asked of the
// studio (server/linkPreview.js linkTitles: public pages, read as text)
// a few at a time and kept in the browser: a month, or a day for a page
// that said nothing. Until it's known, and for a page with no title, the
// link reads as its site (webName).
const TITLES_KEY = 'fil.calcTitles';
const TITLE_FOR = 30 * 86400e3,
  TITLE_AGAIN = 86400e3,
  TITLES_KEPT = 400;
let titles;
const titleAsked = new Set();
const titleHearing = new Set();
function titlesKept() {
  if (titles) return titles;
  try {
    titles = new Map(
      Object.entries(
        JSON.parse(localStorage.getItem(TITLES_KEY) || '{}') || {},
      ),
    );
  } catch {
    titles = new Map();
  }
  return titles;
}
/** The title kept for `href`: a string ('' for none), or undefined when
    it's to be asked for. */
function titleOf(href, now = Date.now()) {
  const t = titlesKept().get(href);
  return t && now - t.at < (t.t ? TITLE_FOR : TITLE_AGAIN) ? t.t : undefined;
}
function askTitles(hrefs) {
  const want = hrefs.filter(
    (h) => titleOf(h) === undefined && !titleAsked.has(h),
  );
  for (let i = 0; i < want.length; i += 8) {
    const urls = want.slice(i, i + 8);
    urls.forEach((u) => titleAsked.add(u));
    api('linkTitles', { urls })
      .then(
        (r) => {
          const at = Date.now();
          for (const u of urls)
            titlesKept().set(u, { t: String(r?.titles?.[u]?.title || ''), at });
          while (titles.size > TITLES_KEPT)
            titles.delete(titles.keys().next().value);
          try {
            localStorage.setItem(
              TITLES_KEY,
              JSON.stringify(Object.fromEntries(titles)),
            );
          } catch {
            /* kept for this tab */
          }
        },
        // Asked again when the sheet's links are next read.
        () => urls.forEach((u) => titleAsked.delete(u)),
      )
      .then(() => titleHearing.forEach((f) => f()));
  }
}
/** Asks for the titles of `hrefs` not known yet, and draws again as they
    come. */
function useTitles(hrefs) {
  const [, hear] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    titleHearing.add(hear);
    return () => titleHearing.delete(hear);
  }, []);
  const key = hrefs.join('\n');
  useEffect(() => {
    if (key) askTitles(key.split('\n'));
  }, [key]);
}

/** A web address in a few words: its site and where on it. */
function webName(href) {
  try {
    const u = new URL(href);
    const host = u.hostname.replace(/^www\./, '');
    let path = u.pathname.replace(/\/+$/, '');
    try {
      path = decodeURIComponent(path);
    } catch {
      /* as written */
    }
    // A long way in reads as its site and its last part.
    const last = path.slice(path.lastIndexOf('/') + 1);
    return (
      host +
      (path.length <= 26
        ? path
        : '/…/' + (last.length > 22 ? last.slice(0, 21) + '…' : last))
    );
  } catch {
    return href;
  }
}
/** Opens `href`: Fil's own links here, any other in a new tab. */
function openLink(href) {
  const own = ownHash(href, location.origin);
  if (own) location.hash = own;
  else if (/^(https?|mailto|tel):/i.test(href))
    window.open(href, '_blank', 'noopener,noreferrer');
}
/** Link `k` of line `l`, as what it opens. */
function CalcLink({ l, k, refOf }) {
  const link = l.links[k];
  const own = ownHash(link.href, location.origin);
  const to = own ? refOf?.(own) : null;
  const words = link.label
    ? l.text.slice(link.label[0], link.label[1]).trim()
    : to?.name || (own ? 'Fil link' : titleOf(link.href) || webName(link.href));
  return (
    <a
      className="lv-calc-link"
      href={own || link.href}
      {...(own ? null : { target: '_blank', rel: 'noreferrer noopener' })}
      // Inside a node on the canvas, it doesn't move the node.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <Icon
        name={to?.icon || (own ? 'canvas' : 'link')}
        style={to?.color ? { color: to.color } : undefined}
      />
      {words}
    </a>
  );
}

/* ---------- the day's exchange rates ---------- */

// Asked of the studio (server/rates.js: the European Central Bank's,
// once a working day) only when a sheet changes money from one currency
// to another; kept in the browser for 12 hours.
const RATES_KEY = 'fil.calcRates';
const RATES_FOR = 12 * 3600e3;
let rates;
let asking = null;
let failedAt = 0;
// Whether the last ask failed: until the next one, a line that waits for
// the rates shows "—" rather than "…".
let failed = false;
const hearing = new Set();
const tell = () => hearing.forEach((f) => f());
/** The rates in hand ({ base, date, rates, at }), or null. */
export function calcRates() {
  if (rates === undefined) {
    try {
      const r = JSON.parse(localStorage.getItem(RATES_KEY) || 'null');
      rates = r?.rates ? r : null;
    } catch {
      rates = null;
    }
  }
  return rates;
}
function askRates() {
  if (asking || Date.now() - failedAt < 60e3) return;
  asking = api('rates')
    .then((r) => {
      if (!r?.rates) throw new Error('No rates.');
      rates = { ...r, at: Date.now() };
      failed = false;
      try {
        localStorage.setItem(RATES_KEY, JSON.stringify(rates));
      } catch {
        /* kept for this visit only */
      }
    })
    .catch(() => {
      failedAt = Date.now();
      failed = true;
      // Asked again in a minute by the sheets still waiting.
      setTimeout(tell, 61e3);
    })
    .finally(() => {
      asking = null;
      tell();
    });
  tell();
}
/** The rates, asked for when `want` and not fresh: { rates, loading }. */
function useRates(want) {
  const [heard, hear] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    hearing.add(hear);
    return () => hearing.delete(hear);
  }, []);
  const r = calcRates();
  useEffect(() => {
    if (want && !(r && Date.now() - r.at < RATES_FOR)) askRates();
  }, [want, r, heard]);
  // Waiting for them: asked, or about to be.
  return { rates: r, loading: !!asking || (!r && !failed) };
}

/* Where you are's currency (from your time zone), which sums of money
   in more than one currency land in, as Soulver adds in your local
   currency; null where it can't be told. */
const ZONES = {
  'Asia/Singapore': 'SGD',
  'Asia/Tokyo': 'JPY',
  'Asia/Hong_Kong': 'HKD',
  'Asia/Shanghai': 'CNY',
  'Asia/Kolkata': 'INR',
  'Asia/Calcutta': 'INR',
  'Asia/Seoul': 'KRW',
  'Asia/Bangkok': 'THB',
  'Asia/Kuala_Lumpur': 'MYR',
  'Asia/Jakarta': 'IDR',
  'Asia/Manila': 'PHP',
  'Asia/Jerusalem': 'ILS',
  'Pacific/Auckland': 'NZD',
  'Europe/London': 'GBP',
  'Europe/Zurich': 'CHF',
  'Europe/Stockholm': 'SEK',
  'Europe/Oslo': 'NOK',
  'Europe/Copenhagen': 'DKK',
  'Europe/Warsaw': 'PLN',
  'Europe/Prague': 'CZK',
  'Europe/Budapest': 'HUF',
  'Europe/Bucharest': 'RON',
  'Europe/Sofia': 'BGN',
  'Europe/Istanbul': 'TRY',
  'Atlantic/Reykjavik': 'ISK',
  'Africa/Johannesburg': 'ZAR',
  'America/Sao_Paulo': 'BRL',
  'America/Mexico_City': 'MXN',
};
const CANADA =
  /^America\/(Toronto|Vancouver|Montreal|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Moncton|Whitehorse)$/;
export const HOME = (() => {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (ZONES[z]) return ZONES[z];
    if (CANADA.test(z)) return 'CAD';
    if (z.startsWith('Australia/')) return 'AUD';
    if (z.startsWith('Europe/')) return 'EUR';
    if (z.startsWith('America/') || z.startsWith('US/')) return 'USD';
  } catch {
    /* unknown */
  }
  return null;
})();

/** The time, a minute at a time ("now", "today"). */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30e3);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Copies `text`, saying so. */
function copy(text, ui) {
  const done = () => ui?.toast(`Copied ${text}`, { quiet: true });
  if (navigator.clipboard?.writeText)
    navigator.clipboard
      .writeText(text)
      .then(done, () =>
        ui?.toast('Select the answer and copy it', { bad: true }),
      );
}

/* ---------- the sheet ---------- */

// What an empty sheet shows, faded, until something's typed.
const NONE = [];
const GHOST = [
  'Flights to Tokyo $1,240',
  'Hotel 4 nights at $180',
  'Food $45 × 5 days',
  'sum',
  '',
  '20% off $80',
  '5 km in miles',
  'days until Dec 25',
];

/** The sheet of a calculator node: `text` and its `version` (a document's
    text and node version), `save(text, base)` saving it (→ the version
    saved, or false when it changed meanwhile); `onPreview` hears what's typed
    as it is. `big` in the full view. `onText` hears the
    text shown as it changes (a line count that keeps up with the typing).
    `partial`: the opening lines of a long sheet (longDocs.js), whose total
    would be wrong. Its ref can `insert(line)` at the end and `focus()`. */
export const CalcSheet = forwardRef(function CalcSheet(
  {
    text: value = '',
    version,
    onPreview,
    editable,
    save,
    big = false,
    autoFocus = false,
    label = 'Calculator',
    onRates,
    onText,
    partial = false,
  },
  ref,
) {
  const ui = useUI();
  const refOf = useContext(CalcLinks);
  const [text, setText] = useState(value);
  const [conflict, setConflict] = useState(false);
  // Being typed in: its links show as written.
  const [typing, setTyping] = useState(false);
  const area = useRef(null);
  const focused = useRef(false),
    timer = useRef(0),
    last = useRef(value),
    // The text and version this edit started from, for conflicts.
    base = useRef({ text: value, version }),
    // Changed here and not yet saved.
    pending = useRef(false);
  useEffect(() => {
    // Lines changed here and not saved yet (a subtotal made from its menu,
    // while the lines aren't being typed in) are never replaced by a
    // version saved before them.
    if ((!focused.current || !editable) && !conflict && !pending.current) {
      setText(value);
      last.current = value;
      base.current = { text: value, version };
    }
  }, [value, version, conflict, editable]);
  const flush = async (v, force) => {
    clearTimeout(timer.current);
    if (!editable || (v === last.current && !force)) {
      pending.current = false;
      return;
    }
    last.current = v;
    const saved = await save(v, force ? null : base.current);
    if (saved) base.current = { text: v, version: saved };
    // Saved, unless more was changed meanwhile.
    if (live.current.text === v) pending.current = false;
    setConflict(!saved);
  };
  const later = (v) => {
    pending.current = true;
    clearTimeout(timer.current);
    // A long sheet waits for typing to leave it.
    if (textBytes(v) <= TEXT_BYTES)
      timer.current = setTimeout(() => flush(v), 900);
  };
  // What's typed is saved when the sheet goes away (the full view closed).
  const live = useRef(null);
  live.current = { text, flush };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (live.current.text !== last.current)
        live.current.flush(live.current.text);
    },
    [],
  );
  const change = (v, caret) => {
    v = fitBytes(v, DOC_BYTES);
    setText(v);
    onPreview?.(v);
    later(v);
    if (caret != null)
      requestAnimationFrame(() => {
        const el = area.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(caret, caret);
        // The new line in view.
        el.closest('.lv-calc-scroll, .lv-calc-page')
          ?.querySelector(
            `[data-ln="${v.slice(0, caret).split('\n').length - 1}"]`,
          )
          ?.scrollIntoView({ block: 'nearest' });
      });
  };
  useImperativeHandle(ref, () => ({
    insert(line) {
      const cur = area.current?.value ?? text;
      const v = cur.replace(/\n*$/, '')
        ? cur.replace(/\n+$/, '') + '\n' + line
        : line;
      change(v, v.length);
    },
    focus() {
      area.current?.focus({ preventScroll: true });
    },
  }));
  useEffect(() => {
    const el = area.current;
    // A sheet with links opens with them drawn; a click types.
    if (!autoFocus || !el || !editable || lineLinks(el.value).length) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus, editable]);

  const heard = useRef(onText);
  heard.current = onText;
  useEffect(() => {
    heard.current?.(text);
  }, [text]);
  const now = useNow();
  const [want, setWant] = useState(false);
  const { rates: r, loading } = useRates(want);
  const sheet = useMemo(
    () => evaluate(text, { rates: r, now, home: HOME }),
    [text, r, now],
  );
  useEffect(() => {
    if (sheet.needsRates || sheet.usedRates) setWant(true);
  }, [sheet.needsRates, sheet.usedRates]);
  useEffect(() => {
    onRates?.(sheet.usedRates ? r : null);
  }, [sheet.usedRates, r, onRates]);
  const lines = sheet.lines;
  const empty = !text;
  const rich = !(typing && editable);
  const linked = useMemo(() => lines.some((l) => l.links), [lines]);
  // The web links written as their addresses, for their pages' titles.
  const bare = useMemo(
    () =>
      [
        ...new Set(
          lines.flatMap((l) =>
            (l.links || [])
              .filter((k) => !k.label && !ownHash(k.href, location.origin))
              .map((k) => k.href),
          ),
        ),
      ].slice(0, 60),
    [lines],
  );
  useTitles(rich ? bare : NONE);
  /** Line `i`'s start in the text. */
  const lineStart = (v, i) => {
    let at = 0;
    for (let k = 0; k < i; k++) at = v.indexOf('\n', at) + 1;
    return at;
  };
  /** The line of the grid at the pointer, or -1. */
  const lineAt = (e) => {
    const g = grid.current;
    if (!g) return -1;
    // Measured unscaled: the canvas may be zoomed.
    const box = g.getBoundingClientRect();
    const y = (e.clientY - box.top) / (box.height / (g.offsetHeight || 1) || 1);
    for (const el of g.querySelectorAll(':scope > .lv-calc-ln[data-ln]'))
      if (y >= el.offsetTop && y < el.offsetTop + el.offsetHeight)
        return +el.dataset.ln;
    return -1;
  };
  const ghost = useMemo(
    () => (empty ? evaluate(GHOST.join('\n'), { now }).lines : []),
    [empty, now],
  );
  // In the full view the lines' rows end in one that fills the page, so
  // the answers' rule runs down it and a click anywhere below types.
  const fill = big ? 1 : 0;
  // The line under the pointer, whose ⋯ shows when it has no answer.
  const grid = useRef(null);
  const [hover, setHover] = useState(-1);
  const track = (e) => {
    if (!editable) return;
    const at = lineAt(e);
    setHover((h) => (h === at ? h : at));
  };
  /** Line `i`'s menu: a blank line made a subtotal of the lines above it,
      or any line deleted. */
  const lineMenu = (anchor, i, l) =>
    ui.openMenu(
      anchor,
      [
        ...(l.kind === 'blank'
          ? [
              {
                v: 'sub',
                label: 'Make subtotal',
                sub: 'Adds up the lines above, to a blank line or heading',
                icon: 'plus',
              },
              { sep: 1 },
            ]
          : []),
        { v: 'del', label: 'Delete line', icon: 'trash', danger: true },
      ],
      (v) => {
        const list = text.split('\n');
        if (v === 'sub') list[i] = 'subtotal';
        else if (v === 'del') list.splice(i, 1);
        else return;
        change(list.join('\n'));
      },
    );

  return (
    <div className={'lv-calc' + (big ? ' big' : '') + (empty ? ' empty' : '')}>
      <div className="lv-calc-scroll">
        <div
          ref={grid}
          className="lv-calc-grid"
          style={
            fill
              ? {
                  gridTemplateRows: `repeat(${lines.length}, auto) minmax(var(--calc-lh), 1fr)`,
                }
              : undefined
          }
          onMouseMove={track}
          onMouseLeave={() => setHover(-1)}
        >
          {lines.map((l, i) => (
            <Fragment key={i}>
              {/* Read from the textarea, except its links where they're drawn. */}
              <div
                className={
                  'lv-calc-ln k-' + l.kind + (l.subtotal ? ' sub' : '')
                }
                style={{ gridRow: i + 1 }}
                data-ln={i}
                aria-hidden={rich && l.links ? undefined : 'true'}
              >
                {l.text
                  ? l.spans.map(([a, b, k, which], j) =>
                      k === 'w' ? (
                        l.text.slice(a, b)
                      ) : k === 'k' && rich ? (
                        <CalcLink key={j} l={l} k={which} refOf={refOf} />
                      ) : (
                        <span key={j} className={'c-' + k}>
                          {l.text.slice(a, b)}
                        </span>
                      ),
                    )
                  : '​'}
              </div>
              <div
                className={
                  'lv-calc-ans' +
                  (l.kind === 'heading' ? ' head' : '') +
                  (l.subtotal ? ' sub' : '')
                }
                style={{ gridRow: i + 1 }}
              >
                {l.answer ? (
                  <button
                    type="button"
                    className={l.sums ? 'sum' : undefined}
                    data-tip="Copy"
                    aria-label={`Copy ${l.answer}`}
                    // The caret stays where it was in the lines.
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => copy(l.answer, ui)}
                  >
                    {l.answer}
                  </button>
                ) : l.waits ? (
                  // "…" while the rates come; "—" when they can't be had
                  // (or have no rate for that currency).
                  <span
                    className="lv-calc-wait"
                    data-tip={
                      loading
                        ? 'Exchange rates are loading.'
                        : r
                          ? l.error
                          : 'The exchange rates couldn’t be fetched. Trying again in a minute.'
                    }
                  >
                    {loading ? '…' : '—'}
                  </span>
                ) : editable && !empty ? (
                  // A line with no answer: Make subtotal, Delete line.
                  <button
                    type="button"
                    className={
                      'icon-btn lv-calc-more' + (hover === i ? ' on' : '')
                    }
                    aria-label={`Line ${i + 1} options`}
                    data-tip="Line options"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => lineMenu(e.currentTarget, i, l)}
                  >
                    <Icon name="dots" />
                  </button>
                ) : null}
              </div>
            </Fragment>
          ))}
          {fill > 0 && (
            <>
              <div
                className="lv-calc-ln"
                style={{ gridRow: lines.length + 1 }}
                aria-hidden="true"
              />
              <div
                className="lv-calc-ans"
                style={{ gridRow: lines.length + 1 }}
              />
            </>
          )}
          {empty && (
            // Examples to start from, faded, until something's typed.
            <div className="lv-calc-ghost" aria-hidden="true">
              {ghost.map((l, i) => (
                <Fragment key={i}>
                  <span>{l.text || '\u200b'}</span>
                  <span>{l.answer}</span>
                </Fragment>
              ))}
            </div>
          )}
          <textarea
            ref={area}
            className="lv-calc-ta"
            style={{ gridRow: `1 / span ${lines.length + fill}` }}
            rows={1}
            value={text}
            readOnly={!editable}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label={label}
            onFocus={() => {
              focused.current = true;
              setTyping(true);
            }}
            onBlur={() => {
              focused.current = false;
              setTyping(false);
              flush(text);
            }}
            onChange={(e) => change(e.target.value)}
            onMouseDown={(e) => {
              // Links drawn by name take less room than as written, so the
              // lines under one may sit higher than the textarea's: a
              // click to start typing lands on the line it was made on.
              if (!rich || !linked || e.button || e.shiftKey) return;
              const at = lineAt(e),
                el = e.currentTarget;
              if (at < 0) return;
              requestAnimationFrame(() => {
                if (
                  document.activeElement !== el ||
                  el.selectionStart !== el.selectionEnd
                )
                  return;
                if (
                  el.value.slice(0, el.selectionStart).split('\n').length -
                    1 ===
                  at
                )
                  return;
                const end =
                  lineStart(el.value, at) +
                  (el.value.split('\n')[at] || '').length;
                el.setSelectionRange(end, end);
              });
            }}
            onClick={(e) => {
              // ⌘-click opens the link the click is in, while typing.
              if (!(e.metaKey || e.ctrlKey) || !linked) return;
              const el = e.currentTarget,
                at = el.selectionStart;
              if (at !== el.selectionEnd) return;
              const i = el.value.slice(0, at).split('\n').length - 1,
                col = at - lineStart(el.value, i);
              const hit = lines[i]?.links?.find(
                (k) => col >= k.start && col <= k.end,
              );
              if (hit) openLink(hit.href);
            }}
            onPaste={(e) => {
              // An address pasted over selected words links them.
              const el = e.currentTarget,
                url = (e.clipboardData?.getData('text/plain') || '').trim(),
                [a, b] = [el.selectionStart, el.selectionEnd],
                sel = el.value.slice(a, b);
              if (
                !editable ||
                a === b ||
                !/^https?:\/\/\S+$/i.test(url) ||
                /[\n[\]]/.test(sel) ||
                !sel.trim() ||
                lineLinks(sel).length
              )
                return;
              e.preventDefault();
              const made = `[${sel}](${url})`;
              change(
                el.value.slice(0, a) + made + el.value.slice(b),
                a + made.length,
              );
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !big) e.currentTarget.blur();
            }}
          />
        </div>
      </div>
      {partial && (
        <div className="lv-calc-rest">
          First lines only. Full screen has them all and the total.
        </div>
      )}
      {sheet.total && !partial && (
        <div className="lv-calc-total">
          <span>Total</span>
          <button
            type="button"
            data-tip="Copy"
            aria-label={`Copy the total, ${sheet.total.answer}`}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => copy(sheet.total.answer, ui)}
          >
            {sheet.total.answer}
          </button>
        </div>
      )}
      {editable && textBytes(text) >= DOC_BYTES * 0.8 && (
        <div
          className={
            'lv-bytes' + (textBytes(text) > DOC_BYTES * 0.97 ? ' full' : '')
          }
        >
          {sizeWords(textBytes(text))} of {sizeWords(DOC_BYTES)}
        </div>
      )}
      {conflict && (
        <div className="lv-conflict">
          <span>This was changed elsewhere. Your lines are kept.</span>
          <button type="button" onClick={() => flush(text, true)}>
            Keep mine
          </button>
          <button
            type="button"
            onClick={() => {
              setConflict(false);
              setText(value);
              last.current = value;
              base.current = { text: value, version };
            }}
          >
            Use theirs
          </button>
        </div>
      )}
    </div>
  );
});

/* ---------- the full view ---------- */

// What a sheet can say, by kind, each tried as it's shown.
const EXAMPLES = [
  [
    'Everyday sums',
    [
      'Flights to Tokyo $1,240',
      'Hotel 4 nights at $180',
      'Lunch $24 + 18% tip',
      'sum',
    ],
  ],
  [
    'Percentages',
    ['20% off $80', '5% on $200', '30 as a % of 120', '$30 is 20% of what'],
  ],
  [
    'Names and lines',
    ['rent = $1,500', 'rent × 12', 'line1 + line2', 'average'],
  ],
  ['Units', ['5 km in miles', '72 °F in °C', '$25/h × 40 h', '500 GB in TB']],
  ['Money', ['$100 in EUR', '¥50,000 in SGD', '€80 + $20']],
  ['Dates and times', ['today + 3 weeks', 'days until Dec 25', '3pm + 90 min']],
  [
    'Notes',
    [
      '# A heading',
      'Label: 42',
      '5 + 5 // a comment',
      '[Invoice](https://example.com) $400',
    ],
  ],
];

/** Calculator node `node` full screen: its sheet, large, and what a
    sheet can say beside it (each example adds its line). */
export function CalcFull({
  node,
  text = node.c.text || '',
  editable,
  save,
  onPreview,
  onClose,
  closeAsk = 0,
}) {
  const sheet = useRef(null);
  const ui = useUI();
  const [help, setHelp] = useState(() => !text || window.innerWidth >= 1100);
  const [used, setUsed] = useState(null);
  const now = useNow();
  const r = calcRates();
  const done = useRef(onClose);
  done.current = onClose;
  useEffect(() => {
    const prev = document.activeElement;
    const key = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      done.current();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      prev?.focus?.({ preventScroll: true });
    };
  }, []);
  // Closed as by its ✕ when the address leaves it (what's typed is saved
  // as the sheet goes).
  const closeAsked = useRef(closeAsk);
  useEffect(() => {
    if (closeAsk === closeAsked.current) return;
    closeAsked.current = closeAsk;
    done.current();
  }, [closeAsk]);
  // Its lines as they're typed, not as last saved.
  const count = (text) => (text || '').replace(/\n+$/, '').split('\n').length;
  const [typed, setTyped] = useState(null);
  const lines = typed ?? count(text);
  const outside = (e) => e.target === e.currentTarget && onClose();
  return createPortal(
    <div
      className="scrim on lv-lightbox lv-calc-view"
      role="dialog"
      aria-modal="true"
      aria-label={node.name}
      onPointerDown={outside}
    >
      <div className="lv-lb-bar">
        <span className="lv-lb-title">
          <b className="lv-ellipsis">{node.name}</b>
          <small>
            Calculator · {lines.toLocaleString()}{' '}
            {lines === 1 ? 'line' : 'lines'}
            {used?.date &&
              ` · exchange rates of ${new Date(used.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} (ECB)`}
          </small>
        </span>
        <button
          type="button"
          className={'btn btn-sm' + (help ? ' on' : '')}
          aria-pressed={help}
          data-tip={
            help ? 'Hide what you can write' : 'Show what you can write'
          }
          onClick={() => setHelp(!help)}
        >
          <Icon name="book" />
          Examples
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Copy every line and its answer"
          data-tip="Copy with answers"
          onClick={() => {
            const { lines: ls } = evaluate(text, { rates: r, now, home: HOME });
            copy(
              ls
                .map((l) =>
                  l.answer
                    ? `${l.text.replace(/\s+$/, '')}\t${l.answer}`
                    : l.text,
                )
                .join('\n'),
              null,
            );
            ui.toast('Copied the lines and their answers', { quiet: true });
          }}
        >
          <Icon name="copy" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close full view"
          data-tip="Close"
          data-key="esc"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
      <div
        className={'lv-calc-stage' + (help ? ' help' : '')}
        onPointerDown={outside}
      >
        <div className="lv-calc-page">
          <CalcSheet
            ref={sheet}
            big
            autoFocus
            text={text}
            version={node.version}
            onPreview={onPreview}
            editable={editable}
            save={save}
            label={node.name}
            onRates={setUsed}
            onText={(text) => setTyped(count(text))}
          />
        </div>
        {help && (
          <aside className="lv-calc-help" aria-label="What you can write">
            <p>
              Type sums as you’d say them, a line each. Words around numbers are
              passed over.{editable ? ' Pick one to add it.' : ''}
            </p>
            {EXAMPLES.map(([title, list]) => {
              // Each kind tried together, so sum and line1 have lines above.
              const said = evaluate(list.join('\n'), {
                rates: r,
                now,
                home: HOME,
              }).lines;
              return (
                <section key={title}>
                  <h4>{title}</h4>
                  {list.map((x, i) => (
                    <button
                      key={x}
                      type="button"
                      disabled={!editable}
                      onClick={() => sheet.current?.insert(x)}
                    >
                      <span>{x}</span>
                      <span>{said[i].answer}</span>
                    </button>
                  ))}
                </section>
              );
            })}
          </aside>
        )}
      </div>
    </div>,
    document.body,
  );
}

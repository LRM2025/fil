import { pageInStep } from '../siteSync.js';
import { tokensOf, withGuide } from '../designSystem.js';
import { readData, plainOf } from '../siteData.js';

/* Going back in time on a site (the Design tab's version history). A
   version of one of its files stands for the whole site as it was while
   that version was current: its design system, its data and every page.
   Restoring it restores them all, and looking at it shows them all.

   Each part goes back to the version it had then: the newest one made
   before the chosen version's file was next saved (`endOf`). Where parts
   must agree, the one chosen decides: a page's tokens and components are
   its system's, and its bound content is its data's. So the system and
   data are the newest versions before then that the page agrees with
   (when one does), and the other pages are brought in step with them, as
   a change to the system or data brings them in step. A page made after
   that moment stays, in step with the rest.

   Needs a DOM (syncPage, pageInStep): the browser's, or server/siteDom.js
   in tests. */

const ms = (iso) => Date.parse(iso || 0) || 0;

/** A page as the browser reads it: two texts that read as the same page
    are the same (filling in its data writes it out again, however it
    was written). */
const canon = (text) =>
  new DOMParser().parseFromString(
    String(text || '').replace(/(<\/html\s*>)\s+$/i, '$1'),
    'text/html',
  ).documentElement.outerHTML;
/** Whether two texts of a page read as the same page. */
export const samePage = (a, b) => a === b || canon(a) === canon(b);

/** When `row`, a version of a file, stopped being its current one: when
    its next version was made (`rows`: the file's versions, in any order),
    or null when it's the newest. */
export function endOf(rows, row) {
  const t = ms(row?.at);
  let next = null;
  for (const r of rows || []) {
    if (!r.assetId || r.jobId === row?.jobId) continue;
    const at = ms(r.at);
    if (at > t && (next == null || at < next)) next = at;
  }
  return next == null ? null : new Date(next).toISOString();
}

/** A file's versions made before `end` (ISO; null: any time), newest
    first. */
export function madeBefore(rows, end) {
  const t = end == null ? Infinity : ms(end);
  return (rows || [])
    .filter((r) => r.assetId && ms(r.at) < t)
    .sort((a, b) => ms(b.at) - ms(a.at));
}

/** The version of a part to go back to: the newest made before `end`
    whose text `fits` (reading at most `tries` of them with `read`), else
    the newest made before `end` (`fits: false`). Null when the part had no
    version then (it was made after). */
export async function pickVersion(rows, end, { read, fits = null, tries = 8 }) {
  const list = madeBefore(rows, end);
  if (!list.length) return null;
  if (!fits) return { row: list[0], text: await read(list[0]), fits: true };
  let first = null;
  for (const row of list.slice(0, tries)) {
    const text = await read(row);
    if (!first) first = { row, text };
    if (fits(text)) return { row, text, fits: true };
  }
  return { ...first, fits: false };
}

/** Site data files' texts as the pages read them (plainOf), skipping any
    that don't read. `list`: [{ text, kind, name }]. */
export function plainOfTexts(list) {
  const datas = [];
  for (const d of list) {
    if (d?.text == null) continue;
    try {
      datas.push(readData(d.text, d.kind || 'json', d.name));
    } catch {
      /* not readable as data: left out */
    }
  }
  return datas.length ? plainOf(...datas) : null;
}

/** The site as it was while version `row` of part `anchor` was current,
    and what restoring it writes.
    `parts`: the site's files, each { key, type: 'system' | 'data' |
    'page', versions (its versions, any order: { jobId, assetId, at }),
    text (as it is now), kind and name (data), data (a page's: the keys of
    the data files feeding it), slug (a page's address, "" for home) }.
    `read(row)`: a version's text.
    Returns { end, picked: Map(key → { row, text, fits } | null), writes:
    [{ key, text, restore }] }: each part whose text changes, with
    `restore` the version it goes back to when its text is that version's
    as it was (else null: brought in step too). */
export async function siteMoment({ anchor, row, parts, read }) {
  const me = parts.find((p) => p.key === anchor);
  if (!me) throw new Error('That file isn’t part of this site.');
  const end = endOf(me.versions, row);
  const picked = new Map();
  const mine = { row, text: await read(row), fits: true };
  picked.set(anchor, mine);
  const sys = parts.find((p) => p.type === 'system') || null;
  const datas = parts.filter((p) => p.type === 'data');
  const pages = parts.filter((p) => p.type === 'page');
  const page = me.type === 'page' ? mine.text : null;
  const textOf = (x) =>
    picked.has(x.key) ? (picked.get(x.key)?.text ?? x.text) : x.text;
  /** Page `p`'s data as picked (data file `swap` as its text instead). */
  const plainFor = (p, swap = null) =>
    plainOfTexts(
      (p.data || [])
        .map((k) => datas.find((d) => d.key === k))
        .filter(Boolean)
        .map((d) => ({
          text: swap?.key === d.key ? swap.text : textOf(d),
          kind: d.kind,
          name: d.name,
        })),
    );
  /** Whether page text `t` agrees with system text `system` and data
      `plain` (either left out): bringing it in step changes nothing. */
  const agrees = (t, { system = null, plain = null } = {}) =>
    samePage(
      pageInStep(t, {
        system: system && sys ? { text: system, node: sys.key } : null,
        plain,
      }),
      t,
    );
  /** The newest version of each of `list` before then that `fits`. */
  const pickAll = async (list, fits) => {
    for (const x of list)
      if (x !== me)
        picked.set(
          x.key,
          await pickVersion(x.versions, end, { read, fits: fits(x) }),
        );
  };
  // The page the system and data are checked against when the version
  // chosen isn't a page's: the home page, else the first.
  const refPage = () => pages.find((p) => p.slug === '') || pages[0] || null;

  if (me.type === 'page') {
    // The design system and each data file: the newest the page chosen
    // agrees with (its tokens and components, the content it shows).
    if (sys) await pickAll([sys], () => (t) => agrees(page, { system: t }));
    await pickAll(datas, (d) =>
      me.data?.includes(d.key)
        ? (t) => {
            const plain = plainFor(me, { key: d.key, text: t });
            return !plain || agrees(page, { plain });
          }
        : null,
    );
  } else if (me.type === 'system') {
    // Each page: the newest that agrees with the system chosen; then each
    // data file: the newest the home page shows as it is.
    await pickAll(pages, () => (t) => agrees(t, { system: mine.text }));
    const ref = refPage();
    await pickAll(datas, (d) =>
      ref?.data?.includes(d.key)
        ? (t) => {
            const plain = plainFor(ref, { key: d.key, text: t });
            return !plain || agrees(textOf(ref), { plain });
          }
        : null,
    );
  } else {
    // The other data files as they were; each page the newest that shows
    // the data chosen as it is; the system the newest the home page agrees
    // with.
    await pickAll(datas, () => null);
    await pickAll(pages, (p) =>
      p.data?.includes(me.key)
        ? (t) => {
            const plain = plainFor(p);
            return !plain || agrees(t, { plain });
          }
        : null,
    );
    const ref = refPage();
    if (sys)
      await pickAll([sys], () =>
        ref ? (t) => agrees(textOf(ref), { system: t }) : null,
      );
  }
  // The system as it goes back: when no version agreed with the page
  // chosen, the one it had then with the page's tokens (the page's look
  // wins: it's what was chosen).
  let sysText = sys ? textOf(sys) : null;
  const sysPick = sys && picked.get(sys.key);
  if (sysPick && !sysPick.fits && page != null && tokensOf(page).length)
    sysText = withGuide(sysText, tokensOf(page));
  // The other pages, after a page was chosen: the newest that agree with
  // the system and data as they go back (else as they were then, or as
  // they are when made since).
  if (me.type === 'page')
    await pickAll(
      pages,
      (p) => (t) => agrees(t, { system: sysText, plain: plainFor(p) }),
    );

  // What each part is once restored: the system and data as picked; each
  // page in step with them (the one chosen, too: unchanged when they agree).
  const final = new Map();
  if (sys) final.set(sys.key, sysText);
  for (const d of datas) final.set(d.key, textOf(d));
  for (const p of pages) {
    const base = picked.get(p.key)?.text ?? p.text;
    const plain = plainOfTexts(
      (p.data || [])
        .map((k) => datas.find((d) => d.key === k))
        .filter(Boolean)
        .map((d) => ({ text: final.get(d.key), kind: d.kind, name: d.name })),
    );
    const next = pageInStep(base, {
      system: sys ? { text: sysText, node: sys.key, feeding: p.links } : null,
      plain,
      slug: p.slug ?? null,
    });
    // (As it was, when bringing it in step changed nothing.)
    final.set(p.key, samePage(next, base) ? base : next);
  }
  const writes = [];
  for (const p of parts) {
    const text = final.get(p.key);
    if (
      text == null ||
      text === p.text ||
      (p.type === 'page' && samePage(text, p.text))
    )
      continue;
    const got = picked.get(p.key);
    writes.push({
      key: p.key,
      text,
      restore: got && got.text === text ? got.row.assetId : null,
    });
  }
  return { end, picked, final, writes };
}

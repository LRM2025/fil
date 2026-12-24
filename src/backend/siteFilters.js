/* Filters a list's visitors use, as Framer's dynamic filters: a block marked
   data-fil-filter="posts" (the Design tab's Insert › Filter, blocks.js) works
   the page's list of that collection, its first after the block (else the last
   before it), with what's in it:
   - a choice: [data-fil-filter-field="topic"] holding buttons, each
     data-fil-filter-value="Brewing" ("" for all of them), or a <select>
     whose options' values are the choices. Its choices are the list's own
     values, made again from the data whenever the page is filled in
     (dataBind.js): a copy of its first choice for each value, those it
     has already kept as they are (their words may be the page's own).
   - a sort: <select data-fil-filter-sort> whose options' values are paths
     ("-date" newest first, "price" lowest first; "" the list's own order).
   - a search box: <input data-fil-filter-search>, every word typed found
     in an entry's words, accents aside.
   - [data-fil-filter-none]: shown while nothing matches.
   Each of the list's entries carries the values its filters read
   (data-fil-v, JSON), written when the page is filled in, so they need
   nothing else from Fil. What runs them (filterScript) is added wherever
   the page plays (interactions.js withInteractions: Play, View, the zip), never
   in the Design tab's frame. What's chosen is kept in the page's address
   (?topic=Brewing&sort=-date&q=tea), so a filtered list can be shared; a paged
   list's other pages are fetched once something is chosen, so all its entries
   are filtered. Pure but for the runtime. */

export const FILTER = 'data-fil-filter';
export const FILTER_FIELD = 'data-fil-filter-field';
export const FILTER_VALUE = 'data-fil-filter-value';
export const FILTER_SORT = 'data-fil-filter-sort';
/** An entry's values for the filters of its list (JSON). */
export const FILTER_VALUES = 'data-fil-v';
/** At most this many choices from one field. */
export const MAX_CHOICES = 40;

// A path as a filter names a field: words joined by dots (topic.name).
const pathOf = (p) => {
  const s = String(p ?? '').trim();
  return /^[\w-]+(\.[\w-]+)*$/.test(s) ? s : '';
};

/** The paths the page's filters read, by the collection each works:
    Map(collection → Set of paths), from its choices and its sort's
    options. */
export function filterPaths(doc) {
  const out = new Map();
  for (const f of doc?.querySelectorAll?.(`[${FILTER}]`) || []) {
    const key = String(f.getAttribute(FILTER) || '').trim();
    if (!key) continue;
    const set = out.get(key) || new Set();
    for (const g of f.querySelectorAll(`[${FILTER_FIELD}]`)) {
      const p = pathOf(g.getAttribute(FILTER_FIELD));
      if (p) set.add(p);
    }
    for (const o of f.querySelectorAll(
      `select[${FILTER_SORT}] option[value]`,
    )) {
      const p = pathOf(String(o.getAttribute('value')).replace(/^-/, ''));
      if (p) set.add(p);
    }
    out.set(key, set);
  }
  return out;
}

// Whether list `l` is a page's own, not one inside another's entries.
const topList = (l) => !l.parentElement?.closest('[data-fil-each]');
/** The list filter block `f` works: the page's first list of its
    collection after it, else the last before it; null when it has none. */
export function filterList(f) {
  const key = String(f?.getAttribute?.(FILTER) || '').trim();
  const doc = f?.ownerDocument;
  if (!key || !doc) return null;
  const lists = [...doc.querySelectorAll('[data-fil-each]')].filter(
    (l) => l.getAttribute('data-fil-each').trim() === key && topList(l),
  );
  return (
    lists.find((l) => f.compareDocumentPosition(l) & 4) || lists.at(-1) || null
  );
}

// One value as a filter compares it: a number, else its words (an entry a
// reference names, by its name).
const one = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'object')
    return one(v.name ?? v.title ?? v.label ?? v.slug ?? null);
  const s = String(v).trim().slice(0, 200);
  return s || null;
};
/** A value as an entry's data-fil-v holds it: a number, words, or a list
    of them (tags, a multi-reference); null for none. */
export function filterValue(v) {
  if (Array.isArray(v)) {
    const xs = v.map(one).filter((x) => x != null);
    return xs.length ? xs : null;
  }
  return one(v);
}
/** The choices `values` (filterValue's, one per entry) make: each value
    once, in the order the entries have them, at most MAX_CHOICES. */
export function choicesFrom(values) {
  const seen = new Set();
  for (const x of values)
    for (const y of Array.isArray(x) ? x : x == null ? [] : [x]) {
      if (seen.size >= MAX_CHOICES) break;
      seen.add(String(y));
    }
  return [...seen];
}

/* ---------- what plays them ---------- */

// Runs in the page: nothing here may use anything outside it.
function filterRuntime() {
  const d = document,
    w = window;
  if (w.__filFilters) return;
  w.__filFilters = true;
  const F = 'data-fil-filter',
    FIELD = 'data-fil-filter-field',
    VAL = 'data-fil-filter-value',
    SORT = 'data-fil-filter-sort',
    SEARCH = 'data-fil-filter-search',
    NONE = 'data-fil-filter-none',
    V = 'data-fil-v',
    OUT = 'data-fil-out',
    EACH = 'data-fil-each';
  const fold = (s) =>
    String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  const keyOf = (l) => (l.getAttribute(EACH) || '').trim();
  const top = (l) =>
    !l.parentElement || !l.parentElement.closest('[' + EACH + ']');
  const listOf = (f) => {
    const key = (f.getAttribute(F) || '').trim();
    const ls = [].filter.call(
      d.querySelectorAll('[' + EACH + ']'),
      (l) => keyOf(l) === key && top(l),
    );
    return (
      ls.find((l) => f.compareDocumentPosition(l) & 4) ||
      ls[ls.length - 1] ||
      null
    );
  };
  // Its place in the address: the field's first word (topic for topic.name).
  const param = (p) => String(p).split('.')[0];
  const copies = (l) =>
    [].filter.call(
      l.children,
      (k) => k.hasAttribute('data-fil-i') && !k.hasAttribute('hidden'),
    );
  let seq = 0;
  const place = (k) => (k.__filAt != null ? k.__filAt : (k.__filAt = seq++));
  const valuesOf = (k) => {
    if (!k.__filV)
      try {
        k.__filV = JSON.parse(k.getAttribute(V) || '{}') || {};
      } catch (e) {
        k.__filV = {};
      }
    return k.__filV;
  };
  const wordsOf = (k) =>
    k.__filT || (k.__filT = fold(k.textContent).replace(/\s+/g, ' '));
  const has = (x, want) =>
    (Array.isArray(x) ? x : x == null ? [] : [x]).some(
      (y) => String(y) === want,
    );
  const num = (x) =>
    typeof x === 'number'
      ? x
      : typeof x === 'string' && x.trim() !== '' && isFinite(x)
        ? Number(x)
        : NaN;
  const first = (x) => (Array.isArray(x) ? x[0] : x);
  // What's chosen for each list: { blocks, fields: { path: value }, sort, q }.
  const lists = new Map();
  const active = (s) =>
    !!(s.sort || s.q.trim() || Object.keys(s.fields).some((p) => s.fields[p]));

  function apply(l) {
    const s = lists.get(l);
    const on = active(s);
    const words = fold(s.q).split(/\s+/).filter(Boolean);
    const ks = copies(l);
    ks.forEach(place);
    let shown = 0;
    ks.forEach((k) => {
      const ok =
        (on || !k.__filMore) &&
        Object.keys(s.fields).every(
          (p) => !s.fields[p] || has(valuesOf(k)[p], s.fields[p]),
        ) &&
        words.every((x) => wordsOf(k).indexOf(x) >= 0);
      if (ok) {
        if (k.hasAttribute(OUT)) k.removeAttribute(OUT);
        shown++;
      } else k.setAttribute(OUT, '');
    });
    // In the order asked for (entries without that value last), else as
    // the page had them.
    const desc = s.sort.charAt(0) === '-';
    const path = s.sort.replace(/^-/, '');
    const order = ks.slice().sort((a, b) => {
      if (path) {
        const x = first(valuesOf(a)[path]),
          y = first(valuesOf(b)[path]);
        const nx = x == null,
          ny = y == null;
        if (nx !== ny) return nx ? 1 : -1;
        if (!nx) {
          const p = num(x),
            q = num(y);
          const r =
            !isNaN(p) && !isNaN(q)
              ? p - q
              : String(x).localeCompare(String(y), undefined, {
                  numeric: true,
                  sensitivity: 'base',
                });
          if (r) return desc ? -r : r;
        }
      }
      return a.__filAt - b.__filAt;
    });
    if (order.some((k, i) => k !== ks[i]))
      order.forEach((k) => l.appendChild(k));
    // A paged list's pager while every entry is filtered.
    if (l.hasAttribute('data-fil-paged'))
      [].forEach.call(d.querySelectorAll('[data-fil-pager]'), (p) =>
        on ? p.setAttribute(OUT, '') : p.removeAttribute(OUT),
      );
    s.blocks.forEach((f) =>
      [].forEach.call(
        f.querySelectorAll('[' + NONE + ']'),
        (x) => (x.hidden = shown > 0 || s.loading),
      ),
    );
  }

  // A paged list's other pages, fetched once (their links and pictures
  // read from where they came from), their entries added hidden.
  function abs(el, base) {
    ['src', 'href', 'poster'].forEach((n) =>
      [].forEach.call(el.querySelectorAll('[' + n + ']'), (x) => {
        const v = x.getAttribute(n);
        if (v && !/^(#|[a-z][\w+.-]*:)/i.test(v))
          try {
            x.setAttribute(n, new URL(v, base).href);
          } catch (e) {}
      }),
    );
    [].forEach.call(el.querySelectorAll('[srcset]'), (x) =>
      x.setAttribute(
        'srcset',
        x
          .getAttribute('srcset')
          .split(',')
          .map((p) => {
            const t = p.trim().split(/\s+/);
            try {
              t[0] = new URL(t[0], base).href;
            } catch (e) {}
            return t.join(' ');
          })
          .join(', '),
      ),
    );
  }
  const nextOf = (doc, base) => {
    const m = doc.querySelector('[data-fil-pager-next], [data-fil-more]');
    const h = m && !m.hasAttribute('hidden') && m.getAttribute('href');
    if (!h || h.charAt(0) === '#') return null;
    try {
      return new URL(h, base).href;
    } catch (e) {
      return null;
    }
  };
  function loadAll(l) {
    const s = lists.get(l);
    if (s.loading || s.loaded || !l.hasAttribute('data-fil-paged')) return;
    s.loaded = true;
    let url = nextOf(d, location.href);
    if (!url) return;
    s.loading = true;
    const key = keyOf(l);
    const seen = {};
    copies(l).forEach((k) => (seen[k.getAttribute('data-fil-i')] = 1));
    let n = 0;
    const done = () => {
      s.loading = false;
      apply(l);
    };
    const step = () => {
      if (!url || n++ >= 40) return done();
      const base = url;
      fetch(base)
        .then((r) => {
          if (!r.ok) throw 0;
          return r.text();
        })
        .then((t) => {
          const doc = new DOMParser().parseFromString(t, 'text/html');
          const src = [].find.call(
            doc.querySelectorAll('[' + EACH + '][data-fil-paged]'),
            (x) => keyOf(x) === key,
          );
          if (!src) throw 0;
          [].slice.call(src.children).forEach((k) => {
            const i = k.getAttribute('data-fil-i');
            if (k.hasAttribute('hidden') || i == null || seen[i]) return;
            seen[i] = 1;
            abs(k, base);
            const c = d.importNode(k, true);
            c.__filMore = true;
            c.setAttribute(OUT, '');
            l.appendChild(c);
          });
          const next = nextOf(doc, base);
          url = next && next !== base ? next : null;
          step();
        })
        .catch(done);
    };
    apply(l);
    step();
  }

  // Choice `value` in group `g`: a button takes the look the chosen one
  // had, in trade (as tabs do), or the dropdown shows it. False when the
  // group has no such choice.
  function choose(g, value) {
    if (g.localName === 'select') {
      if (![].some.call(g.options, (o) => o.value === value)) return false;
      g.value = value;
      return true;
    }
    const opts = [].filter.call(
      g.querySelectorAll('[' + VAL + ']'),
      (b) => b.closest('[' + FIELD + ']') === g,
    );
    const b = opts.find((x) => x.getAttribute(VAL) === value);
    if (!b) return false;
    const cur = opts.find((x) => x.getAttribute('aria-pressed') === 'true');
    if (cur && cur !== b)
      ['style', 'class'].forEach((n) => {
        const x = cur.getAttribute(n),
          y = b.getAttribute(n);
        if (y == null) cur.removeAttribute(n);
        else cur.setAttribute(n, y);
        if (x == null) b.removeAttribute(n);
        else b.setAttribute(n, x);
      });
    opts.forEach((x) =>
      x.setAttribute('aria-pressed', x === b ? 'true' : 'false'),
    );
    return true;
  }

  // The address says what's chosen, so it can be shared.
  function remember() {
    let u;
    try {
      u = new URL(location.href);
    } catch (e) {
      return;
    }
    if (!/^https?:$/.test(u.protocol)) return;
    lists.forEach((s) => {
      Object.keys(s.fields).forEach((p) =>
        s.fields[p]
          ? u.searchParams.set(param(p), s.fields[p])
          : u.searchParams.delete(param(p)),
      );
      if (s.hasSort)
        s.sort
          ? u.searchParams.set('sort', s.sort)
          : u.searchParams.delete('sort');
      if (s.hasSearch)
        s.q.trim()
          ? u.searchParams.set('q', s.q.trim())
          : u.searchParams.delete('q');
    });
    try {
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    } catch (e) {}
  }
  const changed = (l) => {
    apply(l);
    if (active(lists.get(l))) loadAll(l);
    remember();
  };
  const blockOf = (el) => {
    const f = el && el.closest && el.closest('[' + F + ']');
    const l = f && f.__filList;
    return l && lists.get(l) ? { f, l, s: lists.get(l) } : null;
  };

  d.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('[' + VAL + ']');
    const g = b && b.closest('[' + FIELD + ']');
    const at = g && blockOf(g);
    if (!at || g.localName === 'select' || e.button) return;
    e.preventDefault();
    if (!choose(g, b.getAttribute(VAL) || '')) return;
    at.s.fields[(g.getAttribute(FIELD) || '').trim()] =
      b.getAttribute(VAL) || '';
    changed(at.l);
  });
  d.addEventListener('change', (e) => {
    const t = e.target;
    const at = t && t.localName === 'select' && blockOf(t);
    if (!at) return;
    if (t.hasAttribute(FIELD))
      at.s.fields[(t.getAttribute(FIELD) || '').trim()] = t.value;
    else if (t.hasAttribute(SORT)) at.s.sort = t.value;
    else return;
    changed(at.l);
  });
  let soon = 0;
  d.addEventListener('input', (e) => {
    const t = e.target;
    const at = t && t.hasAttribute && t.hasAttribute(SEARCH) && blockOf(t);
    if (!at) return;
    at.s.q = t.value || '';
    clearTimeout(soon);
    soon = setTimeout(() => changed(at.l), 120);
  });
  // A filter in a form is never sent.
  d.addEventListener('submit', (e) => {
    if (blockOf(e.target)) e.preventDefault();
  });

  function start() {
    const blocks = d.querySelectorAll('[' + F + ']');
    if (!blocks.length) return;
    const css = d.createElement('style');
    css.textContent = '[' + OUT + ']{display:none!important}';
    (d.head || d.documentElement).appendChild(css);
    let asked;
    try {
      asked = new URLSearchParams(location.search);
    } catch (e) {
      asked = new URLSearchParams('');
    }
    [].forEach.call(blocks, (f) => {
      const l = listOf(f);
      if (!l) return;
      f.__filList = l;
      let s = lists.get(l);
      if (!s) {
        s = { blocks: [], fields: {}, sort: '', q: '' };
        lists.set(l, s);
        copies(l).forEach(place);
      }
      s.blocks.push(f);
      [].forEach.call(f.querySelectorAll('[' + FIELD + ']'), (g) => {
        const p = (g.getAttribute(FIELD) || '').trim();
        if (!p) return;
        const want = asked.get(param(p));
        s.fields[p] = want && choose(g, want) ? want : s.fields[p] || '';
      });
      [].forEach.call(f.querySelectorAll('select[' + SORT + ']'), (x) => {
        s.hasSort = true;
        const want = asked.get('sort');
        if (want && [].some.call(x.options, (o) => o.value === want))
          x.value = want;
        if (x.value) s.sort = x.value;
      });
      [].forEach.call(f.querySelectorAll('[' + SEARCH + ']'), (x) => {
        s.hasSearch = true;
        const want = asked.get('q');
        if (want) x.value = want;
        if (x.value) s.q = x.value;
      });
    });
    lists.forEach((s, l) => {
      apply(l);
      if (active(s)) loadAll(l);
    });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start);
  else start();
}

/** The script that plays a page's filters. */
export function filterScript() {
  return `<script data-fil-filters>(${filterRuntime.toString()})();</script>`;
}

const SCRIPT_RE =
  /<script\b[^>]*\bdata-fil-filters\b[^>]*>[\s\S]*?<\/script>\s*/gi;
const BLOCK_RE = /\sdata-fil-filter\s*=/i;
/** `html` without the filters' script. */
export const withoutFilters = (html) =>
  String(html ?? '').replace(SCRIPT_RE, '');
/** `html` with today's filters' script at the end of its body when it has
    a filter block, and without one when it has none. */
export function withFilters(html) {
  const s = withoutFilters(html);
  if (!BLOCK_RE.test(s)) return s;
  const tag = filterScript();
  const end = s.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
  return end >= 0 ? s.slice(0, end) + tag + s.slice(end) : s + tag;
}

/** For the agent: how a list gets filters its visitors use. */
export const filtersGuide = () =>
  `- Filters for a list of the site's data (visitors pick a topic, sort it, search it): a <form role="search" data-fil-block="filter" data-fil-filter="posts"> just before the list (data-fil-each="posts"), holding a row of <button type="button"> choices inside <div role="group" data-fil-filter-field="topic">, the first data-fil-filter-value="" aria-pressed="true" for all (styled as the chosen one), then one per value of that field, data-fil-filter-value="<the value as the data has it>" aria-pressed="false" (styled as the rest); a <select data-fil-filter-sort aria-label="Sort"> whose first option has value="" and the others a field ("-date" newest first, "date", "price", "-price", "title"); an <input type="search" data-fil-filter-search aria-label="Search …">; and <p data-fil-filter-none hidden> saying nothing matches. Fil keeps the choices in step with the data and makes them work; never write scripts for them.`;

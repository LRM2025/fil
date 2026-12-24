import { ownSlug, cleanPath } from '../previewLinks.js';

/* What an agent asks of a page's own settings (the MCP's set_site), checked
   against the page as it is now before anything changes, as Page settings
   checks it: its title, description, social image and whether search
   engines may list it, all in its head (siteRules.js withPageHead), its
   address in its site, and whether it's the site's home page, both kept on
   its node (previewLinks.js siteSlug). Free; nothing here saves. */

const LABEL = {
  title: 'Title',
  description: 'Description',
  search: 'Search engines',
  image: 'Social image',
  path: 'Address',
  home: 'Home page',
};
const said = (v, max = 80) => {
  const s = String(v).replace(/\s+/g, ' ').trim();
  return `“${s.length > max ? s.slice(0, max - 1) + '…' : s}”`;
};

/** What `ask` ({ title, description, search: 'show' or 'hide', image: { id,
    name }, path, home }) changes on `page` ({ id, name, title, description,
    noindex, image, path, home, inSite, bound }), of the site whose pages
    (canvas nodes, in order) are `pages`. An empty title, description or
    image takes it out. Returns { rows: [{ id, label, from, to, bad, note }],
    same: [what's so already], meta (withPageHead's changes, or null),
    nodes: Map(node id → the fields it takes), moves: [{ id, from, to }] };
    a row with `bad` can't be made, and says why. */
export function pageSteps(ask, { page, pages = [] }) {
  const rows = [];
  const same = [];
  const meta = {};
  const nodes = new Map();
  const moves = [];
  const add = (id, r) => rows.push({ id, label: LABEL[id], ...r });

  for (const k of ['title', 'description']) {
    if (ask[k] === undefined) continue;
    const v = String(ask[k] ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (page.bound?.[k])
      add(k, {
        bad: `Each entry’s page shows its own ${k}, from its ${page.bound[k]}.`,
      });
    else if ((page[k] || '') === v)
      same.push(`its ${k} is ${v ? said(v) : 'empty'}`);
    else {
      meta[k] = v;
      add(k, {
        from: page[k] || '',
        to: v || (k === 'title' ? page.name : ''),
      });
    }
  }
  if (ask.search) {
    const hide = ask.search === 'hide';
    if (!!page.noindex === hide)
      same.push(`it’s ${hide ? 'hidden from' : 'open to'} search engines`);
    else {
      meta.noindex = hide;
      add('search', {
        from: page.noindex ? 'Hidden' : 'Listed',
        to: hide ? 'Hidden' : 'Listed',
      });
    }
  }
  if (ask.image !== undefined) {
    if (!ask.image && !page.image) same.push('it has no social image');
    else {
      meta.image = ask.image ? `facet:asset/${ask.image.id}` : '';
      add('image', {
        from: page.image ? 'A picture' : '',
        to: ask.image?.name || '',
      });
    }
  }

  const at = (slug) => `/${slug}`;
  const nameOf = (p) => p.name || 'Another page';
  const mine = pages.find((p) => p.id === page.id);
  const home = pages.find((p) => p.slug === '');
  if (ask.path != null && ask.home)
    add('path', { bad: 'The home page is at /: give path or home, not both.' });
  else if (ask.path != null) {
    const to = cleanPath(ask.path);
    const taken = pages.find((p) => p.id !== page.id && p.slug === to);
    if (!page.inSite || !mine)
      add('path', {
        bad: 'Only a page of a site with a design system has an address of its own.',
      });
    else if (page.home)
      add('path', {
        bad: 'The home page is at /. Make another page the home page to move this one.',
      });
    else if (!to) add('path', { bad: 'Give an address, like about.' });
    else if (to === 'index' || to === 'home')
      add('path', {
        bad: `/${to} is the home page’s address. Use home instead.`,
      });
    else if (to === page.path) same.push(`it’s at ${at(to)}`);
    else if (taken)
      add('path', { bad: `${nameOf(taken)} is at ${at(to)} already.` });
    else {
      // Its name's own slug: no path of its own, so it follows its name.
      nodes.set(page.id, {
        path: ownSlug({ name: mine.name, c: {} }) === to ? null : to,
      });
      moves.push({ id: page.id, from: page.path, to });
      add('path', { from: at(page.path), to: at(to) });
    }
  }
  if (ask.home && ask.path == null) {
    if (!page.inSite || !mine)
      add('home', {
        bad: 'Only a page of a site with a design system can be its home page.',
      });
    else if (page.home) same.push('it’s the home page');
    else {
      for (const p of pages)
        if (p.id === page.id || p.c?.home)
          nodes.set(p.id, { home: p.id === page.id ? true : null });
      moves.push({ id: page.id, from: page.path, to: '' });
      let note = '';
      if (home) {
        // The old home page at its own address, or the next free one.
        const others = new Set(
          pages.filter((p) => p !== home && p !== mine).map((p) => p.slug),
        );
        const base = ownSlug(home);
        let to = base;
        for (let k = 2; others.has(to); k++) to = `${base}-${k}`;
        nodes.set(home.id, {
          home: null,
          ...(to !== base ? { path: to } : {}),
        });
        moves.push({ id: home.id, from: '', to });
        note = `${nameOf(home)} is at ${at(to)} now`;
      }
      add('home', {
        from: home ? nameOf(home) : '',
        to: page.name,
        ...(note ? { note } : {}),
      });
    }
  }
  return {
    rows,
    same,
    meta: Object.keys(meta).length ? meta : null,
    nodes,
    moves,
  };
}

import { Fragment, useEffect, useMemo, useRef } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { cleanPath } from '../siteRules.js';
import { Section, Label, TextField, Check } from './designFields.jsx';
import { ID, nameOf } from './designDoc.js';
import { readMeta, metaOps, SERP } from './pageMeta.js';
import { deadLinks } from '../siteFinish.js';
import {
  isExternal,
  linkSlug,
  pageSlug,
  pageFor,
  siteAddresses,
} from '../previewLinks.js';
import { entryLinkOf } from '../detailPages.js';

/* A page's settings in the Design tab, as Framer's and Figma Sites' page
   settings: where it lives (its address, or the home page), its title,
   description and social image, whether search engines may list it, how
   it reads in search results, and its links that lead nowhere. They show
   in the inspector when nothing is selected (DesignInspector's
   PageInspector), and its row's menu in Pages opens them there.

   Title, description, image and search live in the page's own <head>
   (pageMeta.js), so they're undone and saved with the page. Its address
   and the home page are the canvas's (its node's path and home): changing
   them moves every link to it across the site (WorkspaceCanvas.jsx). Its
   address in each of the site's other languages is the site's (Site
   settings › Languages › Addresses: settings.langPaths), saved there. */

const ASSET = /^facet:asset\/([0-9a-f-]{36})$/;
// A slug read as words: "our-menu" is "Our menu".
const words = (slug) =>
  (slug || '').replace(/-+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** What the Design tab knows of the page open (`d`, its document, at
    version `ver`) for its settings, its links and its row in Pages:
    { settings, links } (each null where they don't apply). */
export function usePageTools({
  d,
  ver,
  kind,
  isSystem,
  commit,
  setSel,
  showInspector,
  studio,
  pageKey,
  site,
  base,
  library,
  newPage,
  pickImage,
  active,
  title,
}) {
  const isPage = kind === 'html' && !isSystem && !!d;
  // The site's pages ({key, name, href, slug, home, here, inSite}).
  const sitePages = isPage && site?.pagesOf ? site.pagesOf(base.current) : [];
  const me = studio?.list?.find((p) => p.key === pageKey) || null;
  const inSite = !!(me?.inSite || sitePages.find((p) => p.here)?.inSite);
  const slugsSig = sitePages
    .map((p) => `${p.key}:${p.slug}:${p.name}:${p.path || ''}`)
    .join('|');
  const slugs = useMemo(() => siteAddresses(sitePages), [slugsSig]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its links leading nowhere, as the page is now (in a site: a page on its own
  // may link to pages kept elsewhere).
  const dead = useMemo(
    () => (isPage && inSite ? deadLinks(d.doc, slugs) : []),
    [isPage, inSite, d, ver, slugs],
  ); // eslint-disable-line react-hooks/exhaustive-deps
  // Pages shows them on its row at once.
  const deadSig = dead.map((x) => x.href).join('|');
  useEffect(() => {
    if (isPage && pageKey && studio?.reportDead)
      studio.reportDead(pageKey, dead);
    // When they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadSig, isPage, pageKey]);

  /** A new blank page for a link that leads nowhere (`x`: deadLinks'),
      named by its words when they name the address, else by the address;
      the link then leads to it. The page shown stays shown. */
  const createFor = (x) => {
    const name =
      x.text && pageSlug(x.text).replace(/-page$/, '') === x.slug
        ? x.text
        : words(x.slug);
    return newPage('blank', null, { name, stay: true });
  };

  const links = !isPage
    ? null
    : {
        /** What `href` leads to: { kind: 'page', page } (a page of the
            site), 'section' ({ label }), 'external', or where it leads
            nowhere: 'dead' ({ name, slug }: no such page, `name` the one
            to make) or 'deadSection' ({ hash }). Null for nothing. */
        check: (href, text = '') => {
          const h = String(href || '').trim();
          if (!h || /^\s*javascript:/i.test(h)) return null;
          if (h.charAt(0) === '#') {
            const id = h.slice(1);
            if (!id || id === 'top')
              return { kind: 'section', label: 'Top of the page' };
            const el = [...d.doc.querySelectorAll('[id]')].find(
              (e) => e.getAttribute('id') === id,
            );
            return el
              ? { kind: 'section', label: nameOf(el) }
              : { kind: 'deadSection', hash: id };
          }
          if (isExternal(h)) return { kind: 'external' };
          const slug = linkSlug(h);
          if (slug == null) return { kind: 'external' };
          // (As a preview opens it: by address, else by name.)
          const page = pageFor(h, sitePages);
          if (page) return { kind: 'page', page };
          // An entry's own page, made by its collection's detail page.
          const entry = entryLinkOf(h);
          const detail =
            entry && sitePages.find((p) => p.detail === entry.collection);
          if (detail) return { kind: 'entry', page: detail, key: entry.key };
          if (!inSite) return null;
          const name =
            text && pageSlug(text).replace(/-page$/, '') === slug
              ? text
              : words(slug);
          return { kind: 'dead', slug, name };
        },
        /** The page's sections a link can scroll to, as Framer's link
            picker lists them: its layers with an id, and its sections,
            headers, footers and top-level blocks (an id made for them when
            picked). [{ id (the layer), label, anchor, has }] */
        sections: () => {
          const out = [];
          const taken = new Set(
            [...d.doc.querySelectorAll('[id]')].map((e) =>
              e.getAttribute('id'),
            ),
          );
          const seen = new Set();
          const body = d.doc.body;
          const add = (el) => {
            if (
              !el ||
              seen.has(el) ||
              out.length >= 24 ||
              el.closest('script,style,template,svg')
            )
              return;
            const fid = el.getAttribute(ID);
            if (!fid) return;
            seen.add(el);
            const own = el.getAttribute('id');
            const label = nameOf(el) || el.localName;
            let anchor = own;
            if (!own) {
              const stem = pageSlug(label) || el.localName;
              anchor = stem;
              for (let k = 2; taken.has(anchor); k++) anchor = `${stem}-${k}`;
              taken.add(anchor);
            }
            out.push({ id: fid, label, anchor, has: !!own });
          };
          for (const el of body.querySelectorAll('[id]'))
            if (!/^(fil-|data-)/.test(el.getAttribute('id'))) add(el);
          const blocks = (root, depth) => {
            for (const el of root.children) {
              if (
                /^(section|header|footer|main|article|aside|nav)$/i.test(
                  el.localName,
                ) ||
                depth === 0
              )
                add(el);
              if (depth < 2 && /^(main|div)$/i.test(el.localName))
                blocks(el, depth + 1);
            }
          };
          blocks(body, 0);
          // In the page's order.
          const order = [...body.querySelectorAll('[' + ID + ']')].map((e) =>
            e.getAttribute(ID),
          );
          return out.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        },
        /** Link layer `linkId` scrolling to section `s` (sections()'s),
            given an id first when it has none: one step. */
        toSection: (linkId, s) =>
          commit([
            ...(s.has ? [] : [{ t: 'attr', id: s.id, n: 'id', v: s.anchor }]),
            { t: 'attr', id: linkId, n: 'href', v: '#' + s.anchor },
            { t: 'attr', id: linkId, n: 'target', v: null },
            { t: 'attr', id: linkId, n: 'rel', v: null },
          ]),
        createFor,
      };

  // Asked for from its row in Pages: the inspector shown, nothing selected.
  const handled = useRef(0);
  const ask = studio?.settingsAsk;
  const focus = ask?.key === pageKey ? ask.seq : 0;
  useEffect(() => {
    if (!focus || !active || !isPage || focus === handled.current) return;
    handled.current = focus;
    showInspector?.();
    setSel([]);
  }, [focus, active, isPage]); // eslint-disable-line react-hooks/exhaustive-deps

  const settings = !isPage
    ? null
    : (() => {
        const meta = readMeta(d.doc);
        const id = ASSET.exec(meta.image)?.[1];
        const pic = id ? library.find((a) => a.id === id) : null;
        const sysName =
          studio?.list?.find((p) => p.kind === 'system')?.name || '';
        return {
          meta,
          name: me?.name || title || 'Page',
          siteName:
            sysName.replace(/\s+(design\s+)?system$/i, '') ||
            me?.name ||
            title ||
            'Site',
          inSite,
          home: !!me?.home,
          slug: me?.slug ?? null,
          // A collection's detail page: a page per entry, its title and
          // description filled in from each (data-fil-bind).
          detail: me?.detail || null,
          bound: {
            title:
              d.doc
                .querySelector('head title[data-fil-bind]')
                ?.getAttribute('data-fil-bind') || null,
            description:
              d.doc
                .querySelector(
                  'head meta[name="description"][data-fil-bind-content]',
                )
                ?.getAttribute('data-fil-bind-content') || null,
          },
          imageUrl: pic
            ? pic.thumb || pic.png || pic.url
            : /^https:\/\//.test(meta.image)
              ? meta.image
              : null,
          // A title cleared is the page's name again: a page always has one.
          set: (changes) =>
            commit(
              metaOps(
                d,
                'title' in changes && !String(changes.title).trim()
                  ? { ...changes, title: me?.name || title || 'Page' }
                  : changes,
              ),
            ),
          setPath: (v) => studio.setPath(pageKey, v),
          // Its own address in each of the site's other languages (not the
          // home page's, which is each language's folder, nor a collection
          // entry's), where it has one: [{ code, name, dir, value }].
          languages: (() => {
            const own = me?.slug ? cleanPath(me.slug) : null;
            return [];
          })(),
          /** Its address in language `code` made `typed` (with or without
              the language's folder before it); empty, its own words. */
          setLangPath: (code, typed) => {
            const own = me?.slug ? cleanPath(me.slug) : null;
            return Promise.resolve();
          },
          setHome: () => studio.setHome(pageKey),
          pickImage: () =>
            pickImage((src) => commit(metaOps(d, { image: src }))),
          dead,
          createFor,
          selectLink: (fid) => fid && setSel([fid]),
          focus: focus === handled.current ? focus : 0,
        };
      })();
  return { settings, links };
}

/** The page's settings, at the top of the inspector with nothing selected. */
export function PageSettings({ s }) {
  const { toast } = useUI();
  const ref = useRef(null);
  useEffect(() => {
    if (!s.focus || !ref.current) return;
    ref.current.scrollIntoView({ block: 'start', behavior: 'smooth' });
    ref.current.classList.remove('is-asked');
    // (Restarts the glow.)
    void ref.current.offsetWidth;
    ref.current.classList.add('is-asked');
    ref.current
      .querySelector(
        s.home || !s.inSite
          ? 'input[aria-label^="Title"]'
          : 'input[aria-label^="Address"]',
      )
      ?.focus();
  }, [s.focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const { meta } = s;
  const shownTitle = meta.title || s.name;
  return (
    <div ref={ref} className="fz-psettings">
      <Section
        title="Page settings"
        actions={
          s.inSite &&
          (s.home ? (
            <span
              className="fz-home-tag"
              data-tip="The site opens on this page, at /"
            >
              <Icon name="home" />
              Home page
            </span>
          ) : (
            <button
              type="button"
              className="fz-hm fz-sethome"
              data-tip="Make this the home page, at /: links follow it"
              onClick={s.setHome}
            >
              <Icon name="home" />
              Set as home
            </button>
          ))
        }
      >
        {s.inSite && (
          <>
            <Label>Address</Label>
            {s.home ? (
              <span
                className="fz-field text fz-path is-home"
                style={{ gridColumn: '1 / -1' }}
                data-tip="The home page is at the site’s root"
              >
                <input
                  type="text"
                  className="mono"
                  value="/"
                  readOnly
                  aria-label="Address (the home page)"
                />
                <small>index.html</small>
              </span>
            ) : s.detail ? (
              <span
                className="fz-field text fz-path is-home"
                style={{ gridColumn: '1 / -1' }}
                data-tip={`Each entry of ${s.detail} has a page of its own, at its slug`}
              >
                <input
                  type="text"
                  className="mono"
                  value={`/${s.detail}/:slug`}
                  readOnly
                  aria-label="Address (a page per entry)"
                />
                <small>a page per entry</small>
              </span>
            ) : (
              <TextField
                col="all"
                mono
                tip="Address: links to this page follow it"
                value={`/${s.slug || ''}`}
                ph="/page"
                onChange={(v) => s.setPath(v)}
              />
            )}
            {s.languages.map((l) => (
              <Fragment key={l.code}>
                <Label>{`In ${l.name}`}</Label>
                <TextField
                  col="all"
                  mono
                  tip={`Address in ${l.name}`}
                  value={l.value ? `/${l.dir}/${l.value}` : ''}
                  ph={`/${l.dir}/${s.slug || ''}`}
                  onChange={(v) =>
                    s
                      .setLangPath(l.code, v)
                      .catch((e) =>
                        toast(e.message || 'That address couldn’t be saved.'),
                      )
                  }
                />
              </Fragment>
            ))}
          </>
        )}
        <Label>
          <span>Title</span>
          <small
            className={
              'fz-count' + (meta.title.length > SERP.title ? ' over' : '')
            }
          >
            {meta.title
              ? `${meta.title.length} / ${SERP.title}`
              : 'The page’s name'}
          </small>
        </Label>
        {s.bound.title ? (
          <Bound field={s.bound.title} value={meta.title} />
        ) : (
          <TextField
            col="all"
            tip="Title: the browser tab, search results and shared links"
            value={meta.title}
            ph={s.name}
            onChange={(v) => s.set({ title: v })}
          />
        )}
        <Label>
          <span>Description</span>
          <small
            className={
              'fz-count' +
              (meta.description.length > SERP.description ? ' over' : '')
            }
          >
            {meta.description
              ? `${meta.description.length} / ${SERP.description}`
              : ''}
          </small>
        </Label>
        {s.bound.description ? (
          <Bound field={s.bound.description} value={meta.description} />
        ) : (
          <TextField
            area
            rows={3}
            col="all"
            tip="Description: under the title in search results and shared links"
            value={meta.description}
            ph="A sentence or two on what this page is about"
            onChange={(v) => s.set({ description: v })}
          />
        )}
        <Label>Social image</Label>
        <div className="fz-imgrow fz-social" style={{ gridColumn: '1 / -1' }}>
          <span
            className="fz-thumb fz-social-pic"
            style={{
              '--p': s.imageUrl
                ? `center / cover no-repeat url("${s.imageUrl}")`
                : 'var(--surface-3)',
            }}
          >
            {!s.imageUrl && <Icon name="image" />}
          </span>
          <div>
            <b>
              {meta.image
                ? s.imageUrl
                  ? 'Shown when it’s shared'
                  : 'A picture link'
                : 'None yet'}
            </b>
            <span className="fz-imgacts">
              <button
                type="button"
                className="btn btn-sm"
                onClick={s.pickImage}
              >
                {meta.image ? 'Replace…' : 'Choose…'}
              </button>
              {meta.image && (
                <button
                  type="button"
                  className="btn btn-sm btn-plain"
                  onClick={() => s.set({ image: '' })}
                >
                  Remove
                </button>
              )}
            </span>
          </div>
        </div>
        <Check
          label="Hide from search engines"
          tip="Adds noindex: search engines leave this page out of their results"
          on={meta.noindex}
          onChange={(on) => s.set({ noindex: on })}
        />
        <div
          className={'fz-serp' + (meta.noindex ? ' off' : '')}
          style={{ gridColumn: '1 / -1' }}
          aria-label="How it reads in search results"
        >
          <span className="fz-serp-site">
            <span className="fz-serp-mark" aria-hidden="true">
              {(s.siteName || 'S').trim()[0]?.toUpperCase()}
            </span>
            <span>
              <b>{s.siteName}</b>
              {s.inSite && (
                <small>
                  {s.home
                    ? '/'
                    : s.detail
                      ? `/${s.detail}/…`
                      : `/${s.slug || ''}`}
                </small>
              )}
            </span>
          </span>
          <span className="fz-serp-t">{shownTitle}</span>
          <span className={'fz-serp-d' + (meta.description ? '' : ' none')}>
            {meta.description ||
              'No description yet: search engines pick words from the page.'}
          </span>
          {meta.noindex && (
            <span className="fz-serp-hid">
              <Icon name="eye-off" />
              Hidden from search engines
            </span>
          )}
        </div>
        {s.dead.length > 0 && (
          <DeadLinks
            list={s.dead}
            onSelect={s.selectLink}
            onCreate={s.createFor}
          />
        )}
      </Section>
    </div>
  );
}

/** A head tag a detail page fills in from each entry: which field, and
    what this one shows. */
function Bound({ field, value }) {
  return (
    <div
      className="fz-bound"
      style={{ gridColumn: '1 / -1' }}
      data-tip="Each entry’s page shows its own"
    >
      <Icon name="database" />
      <span>
        <b>{value || '—'}</b>
        <small>From each entry’s {field}</small>
      </span>
    </div>
  );
}

/** The page's links that lead nowhere: each selects its link on the page;
    one to a page the site hasn't got can make that page. */
function DeadLinks({ list, onSelect, onCreate }) {
  return (
    <div className="fz-dead" style={{ gridColumn: '1 / -1' }}>
      <span className="fz-dead-h">
        <Icon name="warn" />
        {list.length === 1
          ? 'A link leads nowhere'
          : `${list.length} links lead nowhere`}
      </span>
      <small className="fz-dead-sub">
        {list.some((x) => x.slug != null)
          ? 'To pages the site doesn’t have yet'
          : 'To sections this page doesn’t have'}
        {list.some((x) => x.slug != null) && list.some((x) => x.slug == null)
          ? ', or sections it doesn’t have'
          : ''}
      </small>
      {list.map((x) => (
        <div key={x.href} className="fz-dead-row">
          <button
            type="button"
            className="fz-dead-go"
            data-tip="Select this link"
            onClick={() => onSelect(x.ids?.[0])}
            disabled={!x.ids?.length}
          >
            <b>{x.text || x.href}</b>
            <small>{x.href}</small>
          </button>
          {x.slug != null && (
            <button
              type="button"
              className="btn btn-sm"
              data-tip={`A blank page at /${x.slug}, with the site’s navigation`}
              onClick={() => onCreate(x)}
            >
              <Icon name="plus" />
              Create page
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

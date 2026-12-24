import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { frontMatter } from './docs.js';
import {
  blocks,
  INLINE,
  picSize,
  safeHref as safe,
  webPic,
} from './mdBlocks.js';
import { assetLinks, knownLinks, pageAssetIds } from './pageAssets.js';

/* A small Markdown renderer for document nodes. It builds React elements
   directly, so text is always escaped and a shared file can't inject HTML:
   raw HTML shows as text, and only http(s) and mailto links are clickable,
   besides any a reader draws itself (the chat's links to canvas nodes).
   Pictures show from the library (facet:asset/<id>, by signed links, in the
   workspace MarkdownPics names or the `pics` given), and in a document or
   file (`web`) from https addresses too; elsewhere, as a chat's answer,
   they show their words, so what an answer read can't be sent off in a
   picture's address. `![Logo|48](…)` sizes one (pixels wide, or `|120x40`).
   Covers headings, paragraphs, emphasis, code, lists (nested and task),
   quotes, rules and tables, and the YAML front matter at the top of a file
   (a skill's name and description), shown as a short framed block of its
   fields. */

// The pictures it shows (signed links by address, facet:asset/…), whether
// web pictures show, and how a reader draws links of its own:
// { pics, web, link }.
const Pics = createContext(null);
/** The workspace the library pictures Markdown shows are in: a canvas's. */
export const MarkdownPics = createContext(null);

// Signed links by id, by address instead; null for none.
const byAddress = (m) =>
  m.size
    ? new Map([...m].map(([id, url]) => [`facet:asset/${id}`, url]))
    : null;
/** Signed links to the library pictures `text` shows in workspace `ws`, by
    address (facet:asset/<id>); those already signed at once, the rest once
    they are. Null for none. */
export function useLibraryPics(text, ws) {
  const ids = useMemo(() => (text && ws ? pageAssetIds(text) : []), [text, ws]);
  const key = ids.length ? ws + ':' + ids.join(',') : '';
  // `key` stands for `ws` and `ids`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const known = useMemo(
    () => (key ? byAddress(knownLinks(ws, ids)) : null),
    [key],
  );
  const [signed, setSigned] = useState(null);
  useEffect(() => {
    if (!key) return;
    let on = true;
    assetLinks(ws, ids).then(
      (m) => on && setSigned({ key, pics: byAddress(m) }),
      () => {},
    );
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return !key ? null : signed?.key === key ? signed.pics : known;
}

/** A picture's address as it shows: a library picture's signed link, or a
    web picture's own address where those show; else null. */
const picUrl = (src, ctx) =>
  ctx?.pics?.get(src) || (ctx?.web && webPic(src) ? src : null);

function inline(text, ctx) {
  const out = [];
  let rest = text,
    k = 0;
  while (rest) {
    let best = null;
    for (const [type, re] of INLINE) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.m.index)) best = { type, m };
    }
    if (!best) {
      out.push(rest.replace(/\n/g, ' '));
      break;
    }
    const { type, m } = best;
    if (m.index) out.push(rest.slice(0, m.index).replace(/\n/g, ' '));
    const key = k++;
    if (type === 'code') out.push(<code key={key}>{m[2]}</code>);
    else if (type === 'img') {
      const { alt, w, h } = picSize(m[1]);
      const url = picUrl(m[2], ctx);
      out.push(
        url ? (
          <img
            key={key}
            className={'md-pic' + (w ? ' md-pic-sized' : '')}
            src={url}
            alt={alt}
            style={w ? { width: w, height: h || undefined } : undefined}
            loading="lazy"
            draggable="false"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span key={key} className="md-img">
            {alt || 'Image'}
          </span>
        ),
      );
    } else if (type === 'link' || type === 'auto') {
      const href = type === 'link' ? m[2] : m[1];
      const label = type === 'link' ? inline(m[1], ctx) : m[1];
      const own = ctx?.link?.(href, label, key);
      out.push(
        own ? (
          own
        ) : safe(href) ? (
          <a key={key} href={href} target="_blank" rel="noreferrer noopener">
            {label}
          </a>
        ) : (
          <span key={key} className="md-link">
            {label}
          </span>
        ),
      );
    } else if (type === 'strong')
      out.push(<strong key={key}>{inline(m[2], ctx)}</strong>);
    else if (type === 'em') out.push(<em key={key}>{inline(m[2], ctx)}</em>);
    else if (type === 'del') out.push(<del key={key}>{inline(m[1], ctx)}</del>);
    else out.push(<br key={key} />);
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

function Block({ b }) {
  const ctx = useContext(Pics);
  switch (b.t) {
    case 'h': {
      const H = `h${b.level}`;
      return <H>{inline(b.text, ctx)}</H>;
    }
    case 'p':
      return <p>{inline(b.text, ctx)}</p>;
    case 'code':
      return (
        <pre>
          <code>{b.text}</code>
        </pre>
      );
    case 'hr':
      return <hr />;
    case 'quote':
      return (
        <blockquote>
          <Blocks list={b.children} />
        </blockquote>
      );
    case 'table':
      return (
        <div className="md-table">
          <table>
            <thead>
              <tr>
                {b.head.map((c, i) => (
                  <th key={i}>{inline(c, ctx)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {b.head.map((_, j) => (
                    <td key={j}>{inline(r[j] || '', ctx)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'list': {
      const L = b.ordered ? 'ol' : 'ul';
      return (
        <L start={b.ordered && b.start !== 1 ? b.start : undefined}>
          {b.items.map((x, i) => (
            <li key={i} className={x.check == null ? undefined : 'md-task'}>
              {x.check != null &&
                (ctx.onTask ? (
                  // Ticked here, saved in the document (`onTask`): its
                  // place among the document's tasks, as they're drawn.
                  <input
                    type="checkbox"
                    className="md-check"
                    checked={x.check}
                    aria-label={x.check ? 'Done' : 'Not done'}
                    onChange={(e) => {
                      const all = [
                        ...(e.currentTarget
                          .closest('.md')
                          ?.querySelectorAll('input.md-check') || []),
                      ];
                      ctx.onTask(
                        all.indexOf(e.currentTarget),
                        e.currentTarget.checked,
                      );
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <input type="checkbox" checked={x.check} readOnly disabled />
                ))}
              {inline(x.text, ctx)}
              {x.sub.length > 0 && <Blocks list={x.sub} />}
            </li>
          ))}
        </L>
      );
    }
  }
  return null;
}
function Blocks({ list }) {
  return list.map((b, i) => <Block key={i} b={b} />);
}

/** Rendered Markdown, its front matter framed at the top. `pics` maps the
    library images it shows by address to signed links (else they're signed
    in MarkdownPics's workspace); `web` shows pictures from the web too (a
    document's or a file's, never a chat's answer); `link(href, label,
    key)` draws a link itself, or returns null to leave it as it is;
    `onTask(n, checked)` lets its tasks be ticked (the nth, counted as
    mdBlocks.js toggleTask counts them). */
export function Markdown({
  text,
  pics = null,
  web = false,
  link = null,
  onTask = null,
}) {
  const { meta, body } = useMemo(() => frontMatter(text), [text]);
  const list = useMemo(() => blocks(body), [body]);
  const own = useLibraryPics(pics ? null : body, useContext(MarkdownPics));
  const shown = pics || own;
  const ctx = useMemo(
    () => ({ pics: shown, web, link, onTask }),
    [shown, web, link, onTask],
  );
  return (
    <Pics.Provider value={ctx}>
      <div className="md">
        {meta && (
          <dl className="md-front" aria-label="Front matter">
            {meta.map(([k, v], i) => (
              <div key={i}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <Blocks list={list} />
      </div>
    </Pics.Provider>
  );
}

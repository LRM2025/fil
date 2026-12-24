import { useMemo, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { Section, Seg, Slide, Toggle } from './controls.jsx';
import { coverOf, displayName } from './scene.js';
import { WEB_WIDTHS, websOf } from './webKinds.js';

/* Part › Web page (webKinds.js): a live web page on the part, a laptop's
   or a phone's screen with a site on it. Its address (any page, or a site of
   yours by the address it's at); the width it's shown at, as a laptop, a tablet
   or a phone shows it, and how far down; whether it's live in the scene's code.
   The editor and renders show a picture of the page (`capture`, the editor's:
   the page read as a pasted link is, drawn as it shows at that width, kept in
   the library); its code shows the page itself, live and clickable, where its
   site lets other sites show it. */

const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

export function WebSection({ id, root, locked, run, capture, eye, select }) {
  const { toast } = useUI();
  const p = websOf(root)[id] || null;
  const [address, setAddress] = useState(p?.url || '');
  const [busy, setBusy] = useState(null);
  const [scroll, setScroll] = useState(null);
  const cover = useMemo(
    () => (p ? coverOf(root, id, eye?.()) : null),
    [root, id, p?.url],
  );
  /** The page as `patch` says, its picture drawn again first. */
  const show = async (patch, label) => {
    if (busy) return;
    const url = patch.url ?? p?.url;
    setBusy('Reading the page…');
    try {
      const got = await capture(id, url, {
        w: patch.w ?? p?.w,
        scroll: patch.scroll ?? p?.scroll ?? 0,
        onStep: (s) => setBusy(s),
      });
      run(
        [
          {
            t: 'web',
            id,
            web: { ...patch, ...got, live: patch.live ?? p?.live ?? true },
          },
        ],
        label,
      );
      setAddress(got.url);
    } catch (e) {
      toast(e?.message || 'That page couldn’t be read.', { bad: true });
    } finally {
      setBusy(null);
      setScroll(null);
    }
  };
  const go = () => {
    const url = address.trim();
    if (url && url !== p?.url)
      show({ url }, p ? 'Another web page' : 'Show a web page');
  };
  const named =
    cover && displayName(cover) !== 'Part' ? displayName(cover) : null;
  const moveTo = () => {
    const to = cover.userData.fid;
    const step = run(
      [
        { t: 'web', id: to, web: p },
        { t: 'web', id, web: null },
        ...(named ? [] : [{ t: 'name', id: to, name: 'Screen' }]),
      ],
      `Web page on ${named || 'the screen'}`,
    );
    if (step?.count) select?.(to);
  };
  return (
    <Section
      id="part-web"
      className="m3-web"
      title="Web page"
      summary={p ? host(p.url) : 'None'}
      open={!!p}
    >
      <div className="m3-web-url">
        <input
          className="input"
          type="url"
          inputMode="url"
          aria-label="Web page address"
          placeholder="https://… or a site on your canvas"
          value={address}
          disabled={locked || !!busy}
          spellCheck={false}
          onChange={(e) => setAddress(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') go();
            if (e.key === 'Escape') setAddress(p?.url || '');
          }}
        />
        <button
          type="button"
          className="btn btn-sm"
          disabled={
            locked || !!busy || !address.trim() || address.trim() === p?.url
          }
          onClick={go}
        >
          {p ? 'Go' : 'Show it'}
        </button>
      </div>
      {busy && (
        <p className="m3-note m3-web-busy">
          <span className="spin" /> {busy}
        </p>
      )}
      {p && (
        <>
          <div className="m3-video-file">
            <Icon name="globe" />
            <span className="lv-ellipsis" data-tip={p.url}>
              {p.title || host(p.url)}
            </span>
            <small>
              {p.w} × {p.h}
            </small>
            <a
              className="fz-ib"
              href={p.url}
              target="_blank"
              rel="noreferrer"
              aria-label="Open the page"
              data-tip="Open"
            >
              <Icon name="arrow-ne" />
            </a>
            <button
              type="button"
              className="fz-ib"
              aria-label="Draw its picture again"
              data-tip="Refresh"
              disabled={locked || !!busy}
              onClick={() => show({}, 'Refresh web page')}
            >
              <Icon name="rotate-cw" />
            </button>
            <button
              type="button"
              className="fz-ib"
              aria-label="Take off web page"
              data-tip="Remove"
              disabled={locked || !!busy}
              onClick={() =>
                run([{ t: 'web', id, web: null }], 'Take off web page')
              }
            >
              <Icon name="trash" />
            </button>
          </div>
          {cover && (
            <p className="m3-note">
              {named
                ? `${named} is in front of it, hiding`
                : 'A part in front of it hides'}{' '}
              its page.{' '}
              <button
                type="button"
                className="m3-link"
                disabled={locked}
                onClick={moveTo}
              >
                Show it on {named || 'that part'}
              </button>
            </p>
          )}
          <Seg
            label="Width"
            value={String(p.w)}
            options={Object.fromEntries(
              Object.entries(WEB_WIDTHS).map(([w, l]) => [w, l]),
            )}
            disabled={locked || !!busy}
            onPick={(w) =>
              +w !== p.w &&
              show({ w: +w }, `Web page as a ${WEB_WIDTHS[w].toLowerCase()}`)
            }
          />
          <Slide
            label="Scroll"
            value={scroll ?? p.scroll}
            min={0}
            max={3000}
            step={50}
            unit=" px"
            disabled={locked || !!busy}
            onPreview={(v) => setScroll(v)}
            onCommit={() =>
              scroll !== null &&
              scroll !== p.scroll &&
              show({ scroll }, 'Scroll web page')
            }
          />
          <Toggle
            label="Live on its page"
            on={p.live}
            disabled={locked || !!busy}
            onFlip={(v) =>
              run(
                [{ t: 'web', id, web: { live: v } }],
                v ? 'Web page live' : 'Web page as a picture',
              )
            }
          />
          <p className="m3-note">
            {!p.live
              ? 'Its picture shows here, in renders, and on its page and in its code too.'
              : p.frames === false
                ? `${host(p.url)} doesn’t let other sites show it, so its page and its code show this picture. Open it to visit it.`
                : 'A picture of it here and in renders. In its code it’s the page itself, live: scroll it, click it, type in it.'}
          </p>
        </>
      )}
      {!p && !busy && (
        <p className="m3-note">
          A page on the part: live and clickable in the scene’s code, a picture
          of it here and in renders.
        </p>
      )}
    </Section>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Seg } from './controls.jsx';
import { polyHavenSkies } from './polyHaven.js';
import { SKY_KINDS, SKY_PICKS, skiesFound, skyThumb } from './skies.js';

/* Scene › Lighting › Sky › Photo (HDRI): a real place's light around the
   model, which shines in its metal, glass and skin. Poly Haven's HDRIs
   (CC0), live from its API, to search and filter, or a file of one's own
   (an .hdr or .exr); what shows behind it (nothing, the sky, the sky
   blurred); and the key light turned to where its sun is, so shadows fall
   as the photo's do. Each a step to undo; the agent's sky command does the
   same. `own`: { onFile(file), busy (a file being read and kept), loading
   (the sky on its way), sun (its sun, a light's { around, height, color },
   or null), onSun() }. */

const SHOWN = 24;
const BACKGROUND = { none: 'None', sky: 'Sky', blurred: 'Blurred' };

export default function SkyPanel({ look, locked, patch, own = null }) {
  const [listing, setListing] = useState({ list: null, error: null });
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(SHOWN);
  const fileRef = useRef(null);
  useEffect(() => {
    if (listing.list || listing.error) return undefined;
    let live = true;
    polyHavenSkies()
      .then((list) => live && setListing({ list, error: null }))
      .catch(
        (e) =>
          live &&
          setListing({
            list: null,
            error: e?.message || 'Poly Haven didn’t answer.',
          }),
      );
    return () => {
      live = false;
    };
  }, [listing]);
  // Until Poly Haven answers (or when it can't), the well-liked ones.
  const all = listing.list || SKY_PICKS;
  const found = useMemo(() => skiesFound(all, kind, q), [all, kind, q]);
  const p = look.photo;
  const b = look.background;
  const behind =
    b.kind === 'sky'
      ? b.blur > 0
        ? 'blurred'
        : 'sky'
      : b.kind === 'none'
        ? 'none'
        : null;
  const show = (v) =>
    v === 'none'
      ? patch({ background: { kind: 'none' } }, 'Background: none')
      : patch(
          {
            background: {
              kind: 'sky',
              blur:
                v === 'sky' ? 0 : b.kind === 'sky' && b.blur > 0 ? b.blur : 0.5,
            },
          },
          v === 'sky' ? 'Background: the sky' : 'Background: the sky, blurred',
        );

  return (
    <div className="m3-sky">
      <div className="m3-sky-now">
        <i
          style={
            p?.ph ? { backgroundImage: `url(${skyThumb(p.ph)})` } : undefined
          }
        >
          {!p?.ph && <Icon name="image" />}
        </i>
        <div>
          <b className="lv-ellipsis">{p?.name || 'Photo sky'}</b>
          <small>
            {own?.loading
              ? 'Loading…'
              : p?.ph
                ? 'Poly Haven · CC0'
                : 'Your own file'}
          </small>
        </div>
        {own?.loading && <span className="spin" />}
      </div>
      <Seg
        label="Behind it"
        value={behind}
        options={BACKGROUND}
        disabled={locked}
        onPick={show}
      />
      {own?.sun && (
        <button
          type="button"
          className="btn btn-sm m3-sky-sun"
          disabled={locked}
          onClick={own.onSun}
        >
          <Icon name="sun" />
          Light from its sun
        </button>
      )}

      <label className="m3-add-search m3-sky-search">
        <Icon name="search" />
        <input
          type="search"
          placeholder="Search skies: beach, sunset, studio…"
          value={q}
          aria-label="Search skies"
          onChange={(e) => (setQ(e.target.value), setShown(SHOWN))}
        />
      </label>
      <div className="m3-kinds" role="group" aria-label="Kind of sky">
        {[['all', 'All'], ...Object.entries(SKY_KINDS)].map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={kind === v}
            onClick={() => (setKind(v), setShown(SHOWN))}
          >
            {l}
          </button>
        ))}
      </div>
      {listing.error && (
        <p className="m3-note">
          {listing.error} These are a few of its skies.{' '}
          <button
            type="button"
            className="m3-link"
            onClick={() => setListing({ list: null, error: null })}
          >
            Try again
          </button>
        </p>
      )}
      {found.length ? (
        <div
          className="m3-presets m3-skies"
          role="radiogroup"
          aria-label="Skies"
        >
          {found.slice(0, shown).map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={p?.ph === s.id}
              disabled={locked}
              data-tip={s.name}
              onClick={() =>
                p?.ph !== s.id &&
                patch({ photo: { ph: s.id, name: s.name } }, `Sky: ${s.name}`)
              }
            >
              <i style={{ backgroundImage: `url(${s.thumb})` }} />
              <span className="lv-ellipsis">{s.name}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="m3-note">No skies match “{q.trim()}”.</p>
      )}
      {found.length > shown && (
        <button
          type="button"
          className="m3-link m3-sky-more"
          onClick={() => setShown((n) => n + SHOWN * 2)}
        >
          {found.length - shown} more
        </button>
      )}
      {own?.onFile && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept=".hdr,.exr"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) own.onFile(f);
            }}
          />
          <button
            type="button"
            className="btn btn-sm m3-sky-own"
            disabled={locked || own.busy}
            onClick={() => fileRef.current?.click()}
          >
            {own.busy ? <span className="spin" /> : <Icon name="upload" />}
            Your own HDRI…
          </button>
        </>
      )}
      <p className="m3-credit">
        Skies from{' '}
        <a href="https://polyhaven.com/hdris" target="_blank" rel="noreferrer">
          Poly Haven
        </a>
        , free to use (CC0). Your own: an .hdr or .exr panorama.
      </p>
    </div>
  );
}

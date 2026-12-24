import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { fmtCost } from '../media.jsx';
import { LIBRARY_3D, LIBRARY_3D_KINDS } from '../../data/library3d.js';
import { TEMPLATES_3D } from '../../data/templates3d.js';
import { RUNS } from './runs.js';
import { SHAPE_KINDS, SVG_MOST } from './shapeKinds.js';
import { shapeThumbs } from './shapeThumbs.js';
import { polyHavenModels } from './polyHaven.js';
import { readSvgFile } from './ShapePanel.jsx';
import {
  PART_SHADERS,
  SHADER_OBJECT_ORDER,
  SHADER_OBJECTS,
} from './shaderKinds.js';
import { shaderObjectThumbs } from './shaderThumbs.js';
import { PARTICLE_PRESET_ORDER, PARTICLE_PRESETS } from './particleKinds.js';
import { particleThumbs } from './particleThumbs.js';

/* Add (the left panel's second tab): everything that can go in the scene,
   with one search over all of it. Make something new from words or a
   picture (Tripo, priced on its button), or with code (the agent writes
   it as a generator with its settings, kept on the part to regrow it in
   Part › Code); shapes, each keeping its settings
   to change after; shapes wearing a shader (a floor, a portal, fog); a
   video or a live web page on a screen of its size;
   the library, low-poly models kept with Fil (Kenney, CC0) or photoreal ones
   from Poly Haven, live; your own models; the templates; a camera where you're
   looking. Click a tile to add it beside what's there, or drag it into the view
   to put it where it lands. */

// Poly Haven's categories, as the chips say them.
const REAL_KINDS = {
  furniture: 'Furniture',
  nature: 'Nature',
  'food & kitchen': 'Food',
  'decor & art': 'Decor',
  'tools & equipment': 'Tools',
  'containers & storage': 'Containers',
  'electronics & appliances': 'Electronics',
  lighting: 'Lighting',
  'industrial & infrastructure': 'Industrial',
  architecture: 'Architecture',
  'apparel & personal items': 'Apparel',
  'vehicles & transport': 'Vehicles',
  'office & stationery': 'Office',
  leisure: 'Leisure',
  weapons: 'Weapons',
};
export const DRAG_TYPE = 'application/x-fil-3d';
const SHOWN_MOST = 120;

const words = (s) =>
  String(s || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
/** Whether `item` answers search `q`: every word in it starts a word of
    its name or tags. */
function matches(q, ...fields) {
  const want = words(q);
  if (!want.length) return true;
  const have = fields.flatMap((f) =>
    Array.isArray(f) ? f.flatMap(words) : words(f),
  );
  return want.every((w) => have.some((h) => h.startsWith(w)));
}

/** A tile to click or drag into the view. */
function Tile({
  label,
  thumb,
  icon,
  drag,
  busy,
  disabled,
  onClick,
  className = '',
}) {
  return (
    <button
      type="button"
      className={'m3-tile' + (className ? ' ' + className : '')}
      data-tip={label}
      aria-label={`Add ${label}`}
      disabled={disabled}
      draggable={!disabled && !!drag}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(drag));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={onClick}
    >
      <span className="m3-tile-pic">
        {busy ? (
          <span className="spin" />
        ) : thumb ? (
          <img src={thumb} alt="" loading="lazy" draggable={false} />
        ) : (
          <Icon name={icon || 'cube'} />
        )}
      </span>
      <small className="lv-ellipsis">{label}</small>
    </button>
  );
}

/** Add › Shaders' tiles, each a shape wearing its shader (drawn once,
    when they're first shown). */
function ShaderTiles({ kinds, locked, busy, onAdd }) {
  const thumbs = useMemo(() => shaderObjectThumbs(), []);
  return (
    <div className="m3-tiles is-shapes">
      {kinds.map((k) => (
        <Tile
          key={k}
          className="is-shader"
          label={SHADER_OBJECTS[k].label}
          thumb={thumbs[k]}
          icon="sparkle"
          drag={{ type: 'shaderObject', id: k }}
          disabled={locked}
          busy={busy === 'shader:' + k}
          onClick={() => onAdd(k)}
        />
      ))}
    </div>
  );
}

/** Add › Particles' tiles, each its preset's particles drawn (once, when
    they're first shown). */
function ParticleTiles({ kinds, locked, busy, onAdd }) {
  const thumbs = useMemo(() => particleThumbs(), []);
  return (
    <div className="m3-tiles is-shapes">
      {kinds.map((k) => (
        <Tile
          key={k}
          className="is-shader"
          label={PARTICLE_PRESETS[k].label}
          thumb={thumbs[k]}
          icon="sparkle"
          drag={{ type: 'particles', id: k }}
          disabled={locked}
          busy={busy === 'particles:' + k}
          onClick={() => onAdd(k)}
        />
      ))}
    </div>
  );
}

export function AddPanel({
  locked,
  yours,
  pictures,
  onShape,
  onShaderObject,
  onParticles,
  onVideo,
  onWeb,
  onSvg,
  onAsset,
  onYours,
  onTemplate,
  onCamera,
  gen,
  searchRef,
}) {
  const { openMenu, toast } = useUI();
  const [q, setQ] = useState('');
  const [style, setStyle] = useState('low');
  const [kind, setKind] = useState('all');
  const [real, setReal] = useState({ list: null, error: null });
  const [busy, setBusy] = useState(null);
  const [ask, setAsk] = useState('');
  const [picture, setPicture] = useState(null);
  // How it's made: a model (Tripo) or code (the agent).
  const [how, setHow] = useState('model');
  const [paste, setPaste] = useState(null);
  // A web page's address as it's typed (null: not asked).
  const [webAsk, setWebAsk] = useState(null);
  const svgFile = useRef(null);
  const picFile = useRef(null);
  const thumbs = useMemo(() => shapeThumbs(), []);
  useEffect(() => {
    if (style !== 'real' || real.list) return;
    let live = true;
    polyHavenModels()
      .then((list) => live && setReal({ list, error: null }))
      .catch(
        (e) =>
          live &&
          setReal({
            list: null,
            error: e?.message || 'Poly Haven didn’t answer.',
          }),
      );
    return () => {
      live = false;
    };
  }, [style, real.list]);
  // A picture shown while it's attached; let go when it's swapped or sent.
  useEffect(
    () => () => picture?.preview && URL.revokeObjectURL(picture.preview),
    [picture],
  );

  const add = async (key, fn) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  const shapes = Object.entries(SHAPE_KINDS).filter(([k, s]) =>
    matches(q, s.label, k),
  );
  const shaded = SHADER_OBJECT_ORDER.filter((k) =>
    matches(q, SHADER_OBJECTS[k].label, [
      'shader',
      'effect',
      'glow',
      PART_SHADERS[SHADER_OBJECTS[k].shader.type].label,
    ]),
  );
  const kinds = style === 'low' ? LIBRARY_3D_KINDS : REAL_KINDS;
  const list = style === 'low' ? LIBRARY_3D : real.list || [];
  const found = list.filter(
    (m) =>
      (kind === 'all' || m.kind === kind) &&
      matches(q, m.name, m.tags, kinds[m.kind]),
  );
  const mine = yours.filter((a) => matches(q, a.name));
  const tpls = TEMPLATES_3D.filter((t) =>
    matches(q, t.name, t.note, 'Character'),
  );
  const searching = !!q.trim();
  const sprays = onParticles
    ? PARTICLE_PRESET_ORDER.filter((k) =>
        matches(q, PARTICLE_PRESETS[k].label, [
          'particles',
          'effect',
          'emitter',
          PARTICLE_PRESETS[k].is,
        ]),
      )
    : [];
  const video =
    !!onVideo && matches(q, 'Video', ['screen', 'film', 'movie', 'clip', 'tv']);
  const webTile =
    !!onWeb &&
    matches(q, 'Web page', [
      'browser',
      'site',
      'website',
      'screen',
      'iframe',
      'link',
      'url',
    ]);
  const nothing =
    searching &&
    !video &&
    !webTile &&
    !shapes.length &&
    !shaded.length &&
    !found.length &&
    !mine.length &&
    !tpls.length &&
    !(style === 'real' && !real.list);

  const svgMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { v: 'file', label: 'Choose an SVG file…', icon: 'upload' },
        { v: 'paste', label: 'Paste SVG…', icon: 'code' },
        ...(pictures.svg.length
          ? [
              { sep: true },
              { h: 'In your library' },
              ...pictures.svg.slice(0, 20).map((a) => ({
                v: 'lib:' + a.id,
                label: a.name,
                icon: 'pen-tool',
              })),
            ]
          : []),
      ],
      (v) => {
        if (v === 'file') svgFile.current?.click();
        else if (v === 'paste') setPaste('');
        else if (v.startsWith('lib:'))
          add('svg', () =>
            pictures
              .svgText(v.slice(4))
              .then((text) =>
                onSvg(
                  text,
                  pictures.svg.find((a) => a.id === v.slice(4))?.name,
                ),
              )
              .catch((err) =>
                toast(err?.message || 'That SVG couldn’t be read.', {
                  bad: true,
                }),
              ),
          );
      },
    );
  const pictureMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { v: 'file', label: 'From this computer…', icon: 'upload' },
        ...(pictures.images.length
          ? [
              { sep: true },
              { h: 'From your library' },
              ...pictures.images.slice(0, 24).map((a) => ({
                v: 'lib:' + a.id,
                label: a.name,
                icon: 'image',
              })),
            ]
          : []),
      ],
      (v) => {
        if (v === 'file') picFile.current?.click();
        else if (v.startsWith('lib:')) {
          const a = pictures.images.find((x) => x.id === v.slice(4));
          if (a)
            setPicture({
              asset: a,
              name: a.name,
              preview: null,
              thumb: a.thumb || null,
            });
        }
      },
    );
  const byCode = how === 'code' && !!gen.code;
  const genKind = picture ? 'picture' : 'create';
  const genWhy = byCode
    ? !ask.trim()
      ? 'Describe what to make'
      : null
    : gen.why(genKind) ||
      (!picture && !ask.trim()
        ? 'Describe what to make, or add a picture'
        : null);

  return (
    <div className="m3-add">
      <label className="m3-add-search">
        <Icon name="search" />
        <input
          ref={searchRef}
          type="search"
          placeholder="Search shapes and models"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && q) {
              e.stopPropagation();
              setQ('');
            }
          }}
        />
      </label>
      <div className="m3-add-scroll">
        {!searching && (
          <section className="m3-add-sec m3-make">
            <h3>Make with AI</h3>
            {gen.code && (
              <div
                className="seg m3-seg m3-make-how"
                role="group"
                aria-label="Make it as"
              >
                {[
                  ['model', 'Model'],
                  ['code', 'Code'],
                ].map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={how === v}
                    onClick={() => {
                      setHow(v);
                      if (v === 'code') setPicture(null);
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            )}
            <div className="m3-make-box">
              {picture ? (
                <div className="m3-make-pic">
                  {picture.preview || picture.thumb ? (
                    <img src={picture.preview || picture.thumb} alt="" />
                  ) : (
                    <Icon name="image" />
                  )}
                  <span className="lv-ellipsis">{picture.name}</span>
                  <button
                    type="button"
                    className="fz-ib"
                    aria-label="Remove picture"
                    data-tip="Remove"
                    onClick={() => setPicture(null)}
                  >
                    <Icon name="x" />
                  </button>
                </div>
              ) : (
                <textarea
                  rows={2}
                  placeholder={
                    byCode
                      ? 'A monstera in a pot, a picket fence, a field of rocks…'
                      : 'A mossy stone pedestal, a red vintage scooter…'
                  }
                  value={ask}
                  maxLength={1000}
                  disabled={locked}
                  onChange={(e) => setAsk(e.target.value)}
                />
              )}
              <div className="m3-make-row">
                {byCode ? (
                  <span />
                ) : (
                  <button
                    type="button"
                    className="fz-ib"
                    aria-label="Make from a picture"
                    data-tip="Picture"
                    disabled={locked}
                    onClick={pictureMenu}
                  >
                    <Icon name="image" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm m3-run"
                  disabled={
                    locked || !!genWhy || (byCode ? gen.codeBusy : gen.busy)
                  }
                  data-tip={genWhy || undefined}
                  onClick={async () => {
                    if (byCode) {
                      // The agent writes it: its thread shows it working.
                      const words = ask.trim();
                      setAsk('');
                      if (!(await gen.code(words))) setAsk((a) => a || words);
                      return;
                    }
                    const ok = picture
                      ? gen.picture(picture)
                      : gen.words(ask.trim());
                    if (ok !== false) {
                      setAsk('');
                      setPicture(null);
                    }
                  }}
                >
                  {(byCode ? gen.codeBusy : gen.busy) ? (
                    <span className="spin" />
                  ) : (
                    <Icon name={byCode ? 'code' : 'wand'} />
                  )}
                  Make
                  <span className="m3-price">
                    {byCode
                      ? `≤${fmtCost(gen.codePrice)}`
                      : RUNS[genKind].credits}
                  </span>
                </button>
              </div>
            </div>
            <input
              ref={picFile}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f)
                  setPicture({
                    file: f,
                    name: f.name,
                    preview: URL.createObjectURL(f),
                  });
              }}
            />
          </section>
        )}

        {shapes.length > 0 && (
          <section className="m3-add-sec">
            <h3>Shapes</h3>
            <div className="m3-tiles is-shapes">
              {shapes.map(([k, s]) =>
                k === 'svg' ? (
                  <Tile
                    key={k}
                    label={s.label}
                    icon={s.icon}
                    disabled={locked}
                    busy={busy === 'svg'}
                    onClick={svgMenu}
                  />
                ) : (
                  <Tile
                    key={k}
                    label={s.label}
                    thumb={thumbs[k]}
                    icon={s.icon}
                    drag={{ type: 'shape', id: k }}
                    disabled={locked}
                    busy={busy === 'shape:' + k}
                    onClick={() => add('shape:' + k, () => onShape(k))}
                  />
                ),
              )}
            </div>
            {paste != null && (
              <div className="m3-paste">
                <textarea
                  className="m3-words"
                  rows={4}
                  placeholder="<svg …>…</svg>"
                  value={paste}
                  maxLength={SVG_MOST}
                  autoFocus
                  onChange={(e) => setPaste(e.target.value)}
                />
                <div className="m3-acts">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPaste(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!paste.trim()}
                    onClick={() => {
                      const text = paste;
                      setPaste(null);
                      add('svg', () => onSvg(text, 'Drawing'));
                    }}
                  >
                    Make it 3D
                  </button>
                </div>
              </div>
            )}
            <input
              ref={svgFile}
              type="file"
              accept=".svg,image/svg+xml"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f)
                  add('svg', () =>
                    readSvgFile(f)
                      .then((text) =>
                        onSvg(text, f.name.replace(/\.svg$/i, '')),
                      )
                      .catch((err) =>
                        toast(err?.message || 'That SVG couldn’t be read.', {
                          bad: true,
                        }),
                      ),
                  );
              }}
            />
          </section>
        )}

        {sprays.length > 0 && (
          <section className="m3-add-sec">
            <h3>Particles</h3>
            <ParticleTiles
              kinds={sprays}
              locked={locked}
              busy={busy}
              onAdd={(k) => add('particles:' + k, () => onParticles(k))}
            />
          </section>
        )}

        {shaded.length > 0 && (
          <section className="m3-add-sec">
            <h3>Shaders</h3>
            <ShaderTiles
              kinds={shaded}
              locked={locked}
              busy={busy}
              onAdd={(k) => add('shader:' + k, () => onShaderObject(k))}
            />
          </section>
        )}

        {(video || webTile) && (
          <section className="m3-add-sec">
            <h3>Screens</h3>
            <div className="m3-tiles is-shapes">
              {video && (
                <Tile
                  label="Video"
                  icon="video"
                  disabled={locked}
                  onClick={(e) => onVideo(e.currentTarget)}
                />
              )}
              {webTile && (
                <Tile
                  label="Web page"
                  icon="globe"
                  disabled={locked}
                  busy={busy === 'web'}
                  onClick={() => setWebAsk((s) => (s === null ? '' : null))}
                />
              )}
            </div>
            {webAsk !== null && (
              <form
                className="m3-paste m3-web-ask"
                onSubmit={(e) => {
                  e.preventDefault();
                  const url = webAsk.trim();
                  if (!url) return;
                  setWebAsk(null);
                  add('web', () => onWeb(url));
                }}
              >
                <input
                  className="input"
                  type="url"
                  inputMode="url"
                  aria-label="Web page address"
                  placeholder="https://… or a site on your canvas"
                  value={webAsk}
                  autoFocus
                  spellCheck={false}
                  onChange={(e) => setWebAsk(e.target.value)}
                  onKeyDown={(e) => e.key === 'Escape' && setWebAsk(null)}
                />
                <div className="m3-acts">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setWebAsk(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm"
                    disabled={!webAsk.trim()}
                  >
                    Add page
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        <section className="m3-add-sec">
          <h3>Library</h3>
          <div
            className="seg m3-seg m3-add-style"
            role="group"
            aria-label="Style"
          >
            {[
              ['low', 'Low poly'],
              ['real', 'Realistic'],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={style === v}
                onClick={() => {
                  setStyle(v);
                  setKind('all');
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="m3-kinds" role="group" aria-label="Kind">
            {[['all', 'All'], ...Object.entries(kinds)].map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={kind === v}
                onClick={() => setKind(v)}
              >
                {l}
              </button>
            ))}
          </div>
          {style === 'real' && !real.list && !real.error ? (
            <p className="m3-note m3-add-wait">
              <span className="spin" />
            </p>
          ) : style === 'real' && real.error ? (
            <p className="m3-note">
              {real.error}{' '}
              <button
                type="button"
                className="m3-link"
                onClick={() => setReal({ list: null, error: null })}
              >
                Try again
              </button>
            </p>
          ) : found.length ? (
            <div className="m3-tiles">
              {found.slice(0, SHOWN_MOST).map((m) => (
                <Tile
                  key={m.id}
                  label={m.name}
                  thumb={m.thumb || `/library/3d/${m.id}.webp`}
                  drag={{ type: 'asset', id: m.id }}
                  disabled={locked}
                  busy={busy === m.id}
                  onClick={() => add(m.id, () => onAsset(m))}
                />
              ))}
            </div>
          ) : (
            <p className="m3-note">
              {searching
                ? `No ${style === 'real' ? 'realistic' : 'low-poly'} models match “${q.trim()}”.`
                : 'Nothing here yet.'}
            </p>
          )}
          {found.length > SHOWN_MOST && (
            <p className="m3-note">
              {found.length - SHOWN_MOST} more: search to find them.
            </p>
          )}
          <p className="m3-credit">
            {style === 'real' ? (
              <>
                From{' '}
                <a
                  href="https://polyhaven.com/models"
                  target="_blank"
                  rel="noreferrer"
                >
                  Poly Haven
                </a>
                , free to use (CC0).
              </>
            ) : (
              <>
                By{' '}
                <a
                  href="https://kenney.nl/assets"
                  target="_blank"
                  rel="noreferrer"
                >
                  Kenney
                </a>
                , free to use (CC0). Each colour is its own part to recolour.
              </>
            )}
          </p>
        </section>

        {mine.length > 0 && (
          <section className="m3-add-sec">
            <h3>Your models</h3>
            <div className="m3-tiles">
              {mine.slice(0, 60).map((a) => (
                <Tile
                  key={a.id}
                  label={a.name?.replace(/\.glb$/i, '') || 'Model'}
                  thumb={a.thumb || null}
                  icon="cube"
                  drag={{ type: 'yours', id: a.id }}
                  disabled={locked}
                  busy={busy === a.id}
                  onClick={() => add(a.id, () => onYours(a))}
                />
              ))}
            </div>
          </section>
        )}

        {tpls.length > 0 && (
          <section className="m3-add-sec">
            <h3>Characters</h3>
            <div className="m3-tiles">
              {tpls.map((t) => (
                <Tile
                  key={t.id}
                  label={t.name}
                  thumb={t.thumb}
                  drag={{ type: 'template', id: t.id }}
                  disabled={locked}
                  busy={busy === t.id}
                  onClick={() => add(t.id, () => onTemplate(t))}
                />
              ))}
            </div>
          </section>
        )}

        {!searching && (
          <button
            type="button"
            className="m3-add-row"
            disabled={locked}
            onClick={onCamera}
          >
            <Icon name="camera" />
            Camera, from this view
          </button>
        )}
        {nothing && (
          <p className="m3-note">
            Nothing matches “{q.trim()}”. Make it with AI instead: clear the
            search and describe it above.
          </p>
        )}
      </div>
    </div>
  );
}

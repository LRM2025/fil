import { Icon } from '../ui.jsx';
import {
  Section,
  TextField,
  ColorRow,
  Label,
  IconBtn,
  Seg,
} from '../design/designFields.jsx';
import { FontField } from '../design/FontPicker.jsx';
import { sceneFont } from '../../data/sceneFonts.js';

/* An HTML scene's own section in the video editor's inspector
   (VideoInspector.jsx): the words it marks as changeable, the pictures its
   slots show (a library picture, or what the scene draws there), its mode
   (light or dark), its fonts and the colours of the mode it shows
   (scene.js), each set on the clip (`html`: { t, v, vd, f, m, i }) without
   rewriting the scene, which is drawn again with them. Colours are kept
   for each mode: switching back finds them as they were. `media`
   (VideoEditor.jsx): `pickPicture(label, el, done)` and `picture(id)`.
   `tie`: its group of layers while it's expanded (sceneFold.js). */

export default function SceneSection({ c, tie, info, ops, media }) {
  const custom = c.html && typeof c.html === 'object' ? c.html : {};
  const save = (html, merge) => {
    for (const k of Object.keys(html))
      if (
        html[k] == null ||
        (typeof html[k] === 'object' && !Object.keys(html[k]).length)
      )
        delete html[k];
    ops.patch(c.id, { html }, { merge });
  };
  const set = (part, key, value, o) => {
    const next = { ...(custom[part] || {}) };
    if (value == null) delete next[key];
    else next[key] = value;
    save({ ...custom, [part]: next }, o?.merge && `scene-${part}-${key}`);
  };
  const mode = custom.m || info?.mode || 'light';
  const part = mode === 'dark' ? 'vd' : 'v';
  const colors = info?.palettes?.[mode] || info?.colors || [];
  const changed =
    ['t', 'v', 'vd', 'f', 'i'].reduce(
      (n, k) => n + Object.keys(custom[k] || {}).length,
      0,
    ) + (custom.m ? 1 : 0);
  return (
    <Section
      title="Scene"
      actions={
        changed > 0 && (
          <IconBtn
            icon="undo"
            tip="Back to the scene as made"
            onClick={() =>
              ops.patch(c.id, { html: custom.h ? { h: custom.h } : {} })
            }
          />
        )
      }
    >
      {!info ? (
        <Label tone="ve-hint">
          <span className="spin" /> Reading the scene…
        </Label>
      ) : info.failed ? (
        <Label tone="ve-hint">
          <Icon name="warn" /> This scene couldn’t be read.
        </Label>
      ) : (
        <>
          {info.texts.map((x) => (
            <div
              key={x.key}
              className="ve-scene-f"
              style={{ gridColumn: '1 / -1' }}
            >
              <span className="ve-scene-l">{x.label}</span>
              <TextField
                col="all"
                area={x.text.length > 36 || x.list}
                rows={x.list ? 3 : 2}
                tip={x.label}
                value={custom.t?.[x.key] ?? x.text}
                ph={x.text}
                onChange={(v) => set('t', x.key, v === x.text ? null : v)}
              />
              {x.list && (
                <small className="ve-scene-hint">
                  Separate each with “ · ”
                </small>
              )}
            </div>
          ))}
          {!info.texts.length && (
            <Label tone="ve-hint">This scene marks no words to change.</Label>
          )}
          {info.images?.map((x) => {
            const id = custom.i?.[x.key];
            const p = id ? media?.picture?.(id) : null;
            return (
              <div
                key={x.key}
                className="ve-scene-f"
                style={{ gridColumn: '1 / -1' }}
              >
                <span className="ve-scene-l">{x.label}</span>
                <div className="ve-scene-pic">
                  <span className="ve-scene-pic-i">
                    {p?.thumb ? (
                      <img src={p.thumb} alt="" draggable="false" />
                    ) : (
                      <Icon name="image" />
                    )}
                  </span>
                  <span className="ve-scene-pic-n lv-ellipsis">
                    {id
                      ? p?.name || 'A picture from the library'
                      : 'Drawn in the scene'}
                  </span>
                  {media?.pickPicture && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={(e) =>
                        media.pickPicture(x.label, e.currentTarget, (a) =>
                          set('i', x.key, a.id),
                        )
                      }
                    >
                      {id ? 'Replace' : 'Choose'}
                    </button>
                  )}
                  {id && (
                    <IconBtn
                      icon="undo"
                      tip="Back to what the scene draws"
                      onClick={() => set('i', x.key, null)}
                    />
                  )}
                </div>
              </div>
            );
          })}
          {colors.length > 0 && (
            <div className="ve-scene-f" style={{ gridColumn: '1 / -1' }}>
              <span className="ve-scene-l">Mode</span>
              <Seg
                col="all"
                label="Light or dark"
                value={mode}
                options={[
                  {
                    v: 'light',
                    label: 'Light',
                    tip:
                      info.mode === 'light'
                        ? 'Light, the scene’s own'
                        : 'Light',
                  },
                  {
                    v: 'dark',
                    label: 'Dark',
                    tip:
                      info.mode === 'dark' ? 'Dark, the scene’s own' : 'Dark',
                  },
                ]}
                // Its own mode leaves `m` out, unless light colours alone
                // would then read as a dark page's own (scene.js customize).
                onChange={(v) =>
                  save({
                    ...custom,
                    m:
                      v === info.mode &&
                      !(info.mode === 'dark' && custom.v && !custom.vd)
                        ? null
                        : v,
                  })
                }
              />
            </div>
          )}
          {info.fonts?.map((x) => {
            const own = sceneFont(x.value)?.name;
            const value = custom.f?.[x.name] || own || x.value;
            return (
              <div
                key={x.name}
                className="ve-scene-f"
                style={{ gridColumn: '1 / -1' }}
              >
                <span className="ve-scene-l">{x.label}</span>
                <FontField
                  tip={`${x.label} font`}
                  value={value}
                  roles={
                    own
                      ? [{ v: own, label: `${own} · the scene’s`, font: own }]
                      : undefined
                  }
                  rolesTitle="The scene’s"
                  onChange={(v) => set('f', x.name, v === own ? null : v)}
                />
              </div>
            );
          })}
          {colors.map((x) => (
            <div
              key={mode + x.name}
              className="ve-scene-f"
              style={{ gridColumn: '1 / -1' }}
            >
              <span className="ve-scene-l">{x.label}</span>
              <ColorRow
                value={custom[part]?.[x.name] ?? x.value}
                tip={`${x.label}, ${mode}`}
                onChange={(v, o) =>
                  set(
                    part,
                    x.name,
                    !v || v.toLowerCase() === x.value.toLowerCase() ? null : v,
                    { merge: o?.merge ?? true },
                  )
                }
                onRemove={
                  custom[part]?.[x.name]
                    ? () => set(part, x.name, null)
                    : undefined
                }
              />
            </div>
          ))}
          {/* Its words, pictures, boxes and lines as clips of their own,
              or back in the one clip (sceneLayers.js, sceneFold.js): as its
              twirl on the timeline does. */}
          {ops.twirl && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ gridColumn: '1 / -1' }}
              disabled={!!ops.opening}
              onClick={() => ops.twirl(c.id)}
            >
              <Icon name="layers" />
              {ops.opening === c.id
                ? 'Expanding into layers…'
                : tie && !tie.shut
                  ? 'Collapse layers'
                  : 'Expand into layers'}
            </button>
          )}
          {custom.h?.length > 0 && (
            <Label tone="ve-hint">
              {tie
                ? 'What was split from it is drawn by its layers.'
                : 'Opened as layers: what was split is drawn by the clips grouped with it.'}
            </Label>
          )}
        </>
      )}
    </Section>
  );
}

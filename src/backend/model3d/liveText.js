import { BufferGeometry, Float32BufferAttribute } from 'three';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { creasedGeometry, layoutText } from './textAnim.js';
import { textWithVars } from './logic.js';

/* Texts showing the scene's variables ({score} in their words, logic.js),
   made again with the values as they change, from the letters each keeps
   (fil.liveTexts, shapes.js liveTextData: every printable glyph's
   outline), so they change without the font wherever the scene plays:
   Preview, its page and its code. A text's own mesh is its words as
   written ("Score: {score}"), given back when it stops. Its baseline and
   alignment stay where they were. */

const fonts = new WeakMap();
/** The font a text's data keeps (just its glyphs), made once. */
export function liveFont(data) {
  let f = fonts.get(data);
  if (!f) {
    // Copies: three's Font keeps each outline it reads on the glyph.
    const glyphs = Object.fromEntries(
      Object.entries(data.font?.glyphs || {}).map(([k, g]) => [
        k,
        { ha: g.ha, o: g.o },
      ]),
    );
    f = new Font({
      glyphs,
      resolution: data.font?.resolution || 1000,
      boundingBox: { yMin: 0, yMax: 0 },
      underlineThickness: 0,
      familyName: 'its font',
    });
    fonts.set(data, f);
  }
  return f;
}
/** Words `text` drawn as data `data`'s text draws its own: its letters
    merged, placed as its part's are. */
export function liveGeometry(data, text) {
  const { letters, geos } = layoutText(liveFont(data), {
    text,
    size: data.size,
    depth: data.depth,
    round: data.round,
    spacing: data.spacing ?? 0,
    leading: data.leading,
    align: data.align || 'center',
  });
  if (!letters.length)
    return new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute([], 3),
    );
  const g = creasedGeometry(
    mergeGeometries(
      letters.map(([ch, x, y]) => geos.get(ch).clone().translate(x, y, 0)),
    ),
  );
  const [x, y, z] = data.shift || [0, 0, 0];
  g.translate(x, y, z);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Model `root`'s texts that show variables: set(values) draws each with
    the values in `values` ({ name: value }); stop() gives each its own
    words back. */
export function createLiveTexts(root) {
  const kept = root?.userData?.fil?.liveTexts || {};
  const parts = [];
  root?.traverse((o) => {
    const data = o.isMesh && o.userData?.fid ? kept[o.userData.fid] : null;
    if (data?.font && typeof data.text === 'string')
      parts.push({ o, data, was: null, shown: null, made: null });
  });
  return {
    get parts() {
      return parts.map((x) => x.o.userData.fid);
    },
    /** What text part `id` shows now, or null. */
    shown: (id) => parts.find((x) => x.o.userData.fid === id)?.shown ?? null,
    set(values = {}) {
      for (const x of parts) {
        const text = textWithVars(x.data.text, values);
        if (text === x.shown) continue;
        let g;
        try {
          g = liveGeometry(x.data, text);
        } catch {
          continue;
        }
        x.shown = text;
        x.was ||= x.o.geometry;
        x.made?.dispose();
        x.made = g;
        x.o.geometry = g;
      }
    },
    stop() {
      for (const x of parts) {
        if (x.was) x.o.geometry = x.was;
        x.made?.dispose();
        Object.assign(x, { was: null, made: null, shown: null });
      }
    },
  };
}

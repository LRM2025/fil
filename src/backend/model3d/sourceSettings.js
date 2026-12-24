/* A Three.js scene's settings (Regrow, Scene › Source): the seed and the few
   main numbers, colours and switches a page declares in one JSON block,
   which its code reads instead of writing them in (server/code.js
   THREE_SYSTEM asks for it):

     <script type="application/json" id="fil-settings">
     {"seed": {"value": 42, "min": 1, "max": 99999, "label": "Seed"},
      "leaves": {"value": 11, "min": 3, "max": 20, "label": "Leaves"},
      "potColor": {"value": "#b5623c", "label": "Pot"}}
     </script>

   A model made from the page keeps them (fil.source.settings and .values);
   Regrow writes the values it's given back into the block and runs the page
   again. A number has a min, max and step; a colour is #rrggbb; a switch
   true or false; a choice one of its options. Pure: the tests read it. */

export const SETTINGS_MOST = 12;
const BLOCK =
  /(<script\b[^>]*\bid\s*=\s*["']fil-settings["'][^>]*>)([\s\S]*?)(<\/script>)/i;
const HEX = /^#[0-9a-f]{6}$/i;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const words = (v, n) =>
  typeof v === 'string' && v.trim()
    ? v.trim().replace(/\s+/g, ' ').slice(0, n)
    : '';
/** A code name as a label: leafSize → Leaf size. */
const labelOf = (k) => {
  const w = k
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return w ? w[0].toUpperCase() + w.slice(1) : k;
};
/** Whether setting `k` is a seed: the dice picks it. */
export const isSeed = (k, s) =>
  s?.kind === 'number' && (s.seed === true || /seed$/i.test(k));

/** One setting as kept, or null when it isn't one. */
function normalSetting(k, raw) {
  const r =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? raw
      : { value: raw };
  const label = words(r.label, 30) || labelOf(k);
  const v = r.value;
  if (typeof v === 'boolean') return { kind: 'boolean', value: v, label };
  if (typeof v === 'string' && HEX.test(v))
    return { kind: 'color', value: v.toLowerCase(), label };
  if (typeof v === 'string' && Array.isArray(r.options)) {
    const options = r.options
      .filter((o) => typeof o === 'string' && o.trim())
      .map((o) => o.slice(0, 40))
      .slice(0, 12);
    return options.includes(v)
      ? { kind: 'choice', value: v, options, label }
      : null;
  }
  if (!finite(v)) return null;
  // (A seed given alone ranges wide, for the dice.)
  const seed = r.seed === true || /seed$/i.test(k);
  let min = finite(r.min) ? r.min : seed ? Math.min(1, v) : Math.min(0, v);
  let max = finite(r.max)
    ? r.max
    : seed
      ? Math.max(99999, v)
      : Math.max(1, v * 2);
  if (max < min) [min, max] = [max, min];
  if (max === min) max = min + 1;
  const whole =
    Number.isInteger(v) &&
    Number.isInteger(min) &&
    Number.isInteger(max) &&
    !(finite(r.step) && !Number.isInteger(r.step));
  const step =
    finite(r.step) && r.step > 0
      ? r.step
      : whole
        ? 1
        : Math.max(1e-4, Math.round(((max - min) / 100) * 1e4) / 1e4);
  const out = {
    kind: 'number',
    value: Math.min(max, Math.max(min, v)),
    min,
    max,
    step,
    label,
  };
  if (r.seed === true) out.seed = true;
  return out;
}
/** The settings as kept: { key: setting }, at most SETTINGS_MOST, keys as
    code writes them. */
export function normalSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (Object.keys(out).length >= SETTINGS_MOST) break;
    if (!/^[A-Za-z_$][\w$]{0,40}$/.test(k)) continue;
    const s = normalSetting(k, v);
    if (s) out[k] = s;
  }
  return out;
}
/** The settings page `html` declares ({} when none, or they can't be read). */
export function settingsOf(html) {
  const m = BLOCK.exec(String(html || ''));
  if (!m) return {};
  try {
    return normalSettings(JSON.parse(m[2]));
  } catch {
    return {};
  }
}
/** Value `v` as setting `s` takes it: a number in range and on its step,
    a colour, a switch, one of the options; else the setting's own. */
export function normalValue(s, v) {
  if (!s) return undefined;
  if (s.kind === 'boolean') return typeof v === 'boolean' ? v : s.value;
  if (s.kind === 'color')
    return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : s.value;
  if (s.kind === 'choice') return s.options.includes(v) ? v : s.value;
  const n = Number(v);
  if (!Number.isFinite(n)) return s.value;
  const stepped =
    s.min +
    Math.round((Math.min(s.max, Math.max(s.min, n)) - s.min) / s.step) * s.step;
  // (Rounded to the step's decimals: 0.1 steps give 0.3, not 0.30000000000000004.)
  const dp = Math.min(6, (String(s.step).split('.')[1] || '').length);
  return Math.min(s.max, Math.max(s.min, Number(stepped.toFixed(dp))));
}
/** Each setting's value: `values`' where they're right, else its own. */
export const valuesOf = (settings, values = {}) =>
  Object.fromEntries(
    Object.entries(settings).map(([k, s]) => [
      k,
      normalValue(s, values?.[k] ?? s.value),
    ]),
  );
/** Page `html` with `values` written into its settings block (what it reads
    when it runs); the page as it is when it has none. */
export function withSettings(html, values) {
  const text = String(html || '');
  const m = BLOCK.exec(text);
  if (!m) return text;
  let raw;
  try {
    raw = JSON.parse(m[2]);
  } catch {
    return text;
  }
  const settings = normalSettings(raw);
  for (const [k, s] of Object.entries(settings)) {
    if (!(k in (values || {}))) continue;
    const v = normalValue(s, values[k]);
    raw[k] =
      raw[k] && typeof raw[k] === 'object' && !Array.isArray(raw[k])
        ? { ...raw[k], value: v }
        : v;
  }
  // (`<` written as <, so no value can end the script early.)
  const json = JSON.stringify(raw, null, 1).replace(/</g, '\\u003c');
  return (
    text.slice(0, m.index) +
    m[1] +
    json +
    m[3] +
    text.slice(m.index + m[0].length)
  );
}
/** A seed the dice picks, in the setting's range and other than `was`. */
export function randomSeed(s, was, rand = Math.random) {
  const lo = Math.ceil(s?.min ?? 1),
    hi = Math.floor(s?.max ?? 999999);
  if (hi <= lo) return lo;
  for (let i = 0; i < 8; i++) {
    const v = lo + Math.floor(rand() * (hi - lo + 1));
    if (v !== was) return v;
  }
  return was === hi ? lo : hi;
}
/** The settings that differ from `was`, in words: "Seed 4512, Leaves 14". */
export function changedWords(settings, values, was = {}) {
  return Object.entries(settings)
    .filter(([k]) => values[k] !== undefined && values[k] !== was[k])
    .map(
      ([k, s]) =>
        `${s.label} ${s.kind === 'boolean' ? (values[k] ? 'on' : 'off') : values[k]}`,
    )
    .join(', ');
}

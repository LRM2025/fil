/* Materials past colour, metal and roughness (the Part tab's Finish, the
   agent's material command): clearcoat, sheen, glass, iridescence and
   brushed metal, as glTF's own material extensions, so a saved model
   keeps them in any tool that reads glTF; and finishes that set them
   together. No three.js here: the server checks the agent's with it. */

/** Each physical setting: its range and its value on a plain material. */
export const PHYSICAL = {
  clearcoat: { label: 'Clearcoat', min: 0, max: 1, off: 0 },
  clearcoatRoughness: { label: 'Coat rough', min: 0, max: 1, off: 0 },
  sheen: { label: 'Sheen', min: 0, max: 1, off: 0 },
  sheenRoughness: { label: 'Sheen soft', min: 0, max: 1, off: 1 },
  transmission: { label: 'Glass', min: 0, max: 1, off: 0 },
  ior: { label: 'IOR', min: 1, max: 2.33, off: 1.5 },
  iridescence: { label: 'Iridescence', min: 0, max: 1, off: 0 },
  anisotropy: { label: 'Brushed', min: 0, max: 1, off: 0 },
};
export const PHYSICAL_KEYS = Object.keys(PHYSICAL);

const f = (fields) => fields;
/** Finishes: what each sets. A finish sets every physical setting (those
    it doesn't name back to plain) and takes off any glow, so one replaces
    another cleanly; a textured part keeps its texture, the colour tinting
    it (a metal one only its texture's detail: scene.js materialValues). */
export const FINISHES = {
  gold: f({ label: 'Gold', color: '#f0cb6e', metalness: 1, roughness: 0.28 }),
  chrome: f({
    label: 'Chrome',
    color: '#eceef2',
    metalness: 1,
    roughness: 0.06,
  }),
  brushed: f({
    label: 'Brushed steel',
    color: '#c7cbd1',
    metalness: 1,
    roughness: 0.32,
    anisotropy: 0.85,
  }),
  copper: f({
    label: 'Copper',
    color: '#cf7a4f',
    metalness: 1,
    roughness: 0.28,
  }),
  carpaint: f({
    label: 'Car paint',
    color: '#b0131c',
    metalness: 0.55,
    roughness: 0.38,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  }),
  glass: f({
    label: 'Glass',
    color: '#ffffff',
    metalness: 0,
    roughness: 0.02,
    transmission: 1,
    ior: 1.5,
  }),
  frosted: f({
    label: 'Frosted glass',
    color: '#f2f6fa',
    metalness: 0,
    roughness: 0.42,
    transmission: 1,
    ior: 1.45,
  }),
  velvet: f({
    label: 'Velvet',
    color: '#5b1838',
    metalness: 0,
    roughness: 0.92,
    sheen: 1,
    sheenColor: '#ff9fcf',
    sheenRoughness: 0.45,
  }),
  leather: f({
    label: 'Leather',
    color: '#4b2c1c',
    metalness: 0,
    roughness: 0.58,
    clearcoat: 0.25,
    clearcoatRoughness: 0.55,
  }),
  rubber: f({
    label: 'Rubber',
    color: '#1d1d20',
    metalness: 0,
    roughness: 0.88,
  }),
  plastic: f({
    label: 'Gloss plastic',
    color: '#e9e9ec',
    metalness: 0,
    roughness: 0.28,
    clearcoat: 0.5,
    clearcoatRoughness: 0.08,
  }),
  ceramic: f({
    label: 'Ceramic',
    color: '#f4f0e8',
    metalness: 0,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  }),
  pearl: f({
    label: 'Pearl',
    color: '#f5efe8',
    metalness: 0.1,
    roughness: 0.22,
    iridescence: 1,
  }),
  neon: f({
    label: 'Neon',
    color: '#101012',
    metalness: 0,
    roughness: 0.4,
    emissive: '#35e8ff',
    emissiveIntensity: 4,
  }),
};

/** The values finish `name` writes: its own, every physical setting it
    doesn't name back to plain, and no glow unless it has one. */
export function finishValues(name) {
  const fin = FINISHES[name];
  if (!fin) return null;
  const { label, ...own } = fin;
  const out = {
    emissive: '#000000',
    emissiveIntensity: 1,
    sheenColor: '#ffffff',
  };
  for (const [k, p] of Object.entries(PHYSICAL)) out[k] = p.off;
  return { ...out, ...own };
}

/** Whether `values` need a physical material (a setting off its plain value). */
export const needsPhysical = (values) =>
  PHYSICAL_KEYS.some(
    (k) => typeof values[k] === 'number' && values[k] !== PHYSICAL[k].off,
  );

/** A swatch for a finish in the panel: its colour, lit like it. */
export function finishSwatch(name) {
  const x = FINISHES[name];
  if (!x) return '';
  if (x.emissive)
    return `radial-gradient(circle at 50% 50%, ${x.emissive} 0 30%, ${x.emissive}55 60%, #101012 100%)`;
  if (x.transmission)
    return `linear-gradient(135deg, #ffffff66, ${x.color}22 45%, #ffffff88 55%, ${x.color}33)`;
  if (x.iridescence)
    return `radial-gradient(circle at 35% 30%, #fff 0 12%, transparent 30%), conic-gradient(from 200deg, #f5d0e8, #cfe8f7, #d9f5d6, #f7ecc8, #f5d0e8)`;
  const shine =
    x.metalness > 0.5 || x.clearcoat > 0.4 ? '#ffffffcc' : '#ffffff40';
  return `radial-gradient(circle at 34% 28%, ${shine} 0 10%, transparent ${x.roughness > 0.5 ? 55 : 32}%), radial-gradient(circle at 50% 60%, ${x.color}, ${x.sheenColor || x.color} 70%, #000000aa 125%)`;
}

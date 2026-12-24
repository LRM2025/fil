/* Backgrounds for a page's video in a frame (deviceFrames.js): deep
   gradients of three colours, top left to bottom right, and bright ones of
   two. Pure. */

/** Three colours each: { id, name, colors }. */
export const GRADIENT_WALLPAPERS = [
  {
    id: 'azure-mist',
    name: 'Azure Mist',
    colors: ['#1a5473', '#213352', '#0a1421'],
  },
  {
    id: 'forest-night',
    name: 'Forest Night',
    colors: ['#143d33', '#0f1f1c', '#080d12'],
  },
  {
    id: 'violet-glow',
    name: 'Violet Glow',
    colors: ['#45246b', '#211c4a', '#0a0f1f'],
  },
  {
    id: 'sunrise-fog',
    name: 'Sunrise Fog',
    colors: ['#7585a1', '#455470', '#212b3d'],
  },
  {
    id: 'graphite-blue',
    name: 'Graphite Blue',
    colors: ['#1a2433', '#1c3047', '#0a0f1c'],
  },
];
/** Two colours each: { id, name, colors }. */
export const GRADIENTS = [
  { id: 'sky', name: 'Clear Sky', colors: ['#0a85ff', '#5cd1ff'] },
  { id: 'iris', name: 'Iris', colors: ['#bf59f2', '#5e5ce6'] },
  { id: 'coral', name: 'Coral', colors: ['#ff385e', '#ff9e0a'] },
  { id: 'spring', name: 'Spring', colors: ['#30d159', '#00c7bf'] },
  { id: 'lake', name: 'Lake', colors: ['#5e5ce6', '#5cd1ff'] },
].map((g) => ({ ...g, id: `gradient-${g.id}` }));

const ALL = [...GRADIENT_WALLPAPERS, ...GRADIENTS];
const slug = (s) =>
  String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
/** The preset named `v`, by its id or its name ("Azure Mist"), or null. */
export function presetOf(v) {
  const s = slug(v);
  return ALL.find((p) => p.id === s || slug(p.name) === s) || null;
}
/** Background `id`'s colours, or null. */
export const gradientOf = (id) => ALL.find((g) => g.id === id)?.colors || null;
/** CSS for preset `id`'s tile. */
export function presetCss(id) {
  const g = gradientOf(id);
  return g ? `linear-gradient(135deg, ${g.join(', ')})` : null;
}

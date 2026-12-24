/* Photographed skies (HDRIs) to pick in Scene › Lighting › Sky and for the
   agent's sky command ("light it like a beach at sunset"): Poly Haven's
   (polyhaven.com, CC0), listed live from its API by polyHaven.js, the
   kinds its chips filter by, and which one answers some words best. Pure,
   so it's tested on its own; a few well-liked ones are kept here for when
   Poly Haven doesn't answer. */

// The chips: each a test of a sky's category, time of day or weather.
export const SKY_KINDS = {
  studio: 'Studio',
  skies: 'Skies',
  sunset: 'Sunset',
  night: 'Night',
  city: 'City',
  nature: 'Nature',
  coast: 'Coast',
  indoor: 'Indoors',
};
const KIND_TESTS = {
  studio: (a) => /^studio/.test(a.top),
  skies: (a) => a.top === 'pure skies',
  sunset: (a) => ['sunset', 'sunrise', 'dusk'].includes(a.time),
  night: (a) => a.time === 'night',
  city: (a) => ['streets & town', 'industrial'].includes(a.top),
  nature: (a) =>
    [
      'fields & countryside',
      'mountains & hills',
      'forest & woodland',
      'parks & gardens',
      'desert & arid',
    ].includes(a.top),
  coast: (a) => a.top === 'coast & water',
  indoor: (a) =>
    a.top === 'interiors' || (a.env === 'indoor' && !/^studio/.test(a.top)),
};

const STOP = new Set([
  'a',
  'an',
  'the',
  'of',
  'with',
  'and',
  'on',
  'in',
  'at',
  'for',
  'like',
  'some',
  'hdri',
  'light',
  'lit',
  'lighting',
  'it',
  'its',
  'by',
  'to',
  'as',
  'from',
  'place',
  'scene',
  'look',
  'feel',
  'photo',
  'real',
  'please',
  'hour',
  'shot',
  'time',
]);
// What people say for what Poly Haven calls it.
const SAYS = {
  golden: 'sunset',
  dusk: 'sunset',
  evening: 'sunset',
  sundown: 'sunset',
  dawn: 'sunrise',
  morning: 'morning',
  sunny: 'clear',
  noon: 'midday',
  daytime: 'midday',
  day: 'midday',
  ocean: 'coast',
  sea: 'coast',
  seaside: 'coast',
  shore: 'beach',
  sand: 'beach',
  sandy: 'beach',
  city: 'urban',
  town: 'urban',
  street: 'urban',
  downtown: 'urban',
  room: 'indoor',
  interior: 'indoor',
  inside: 'indoor',
  moon: 'night',
  moonlight: 'night',
  moonlit: 'night',
  starry: 'night',
  star: 'night',
  dark: 'night',
  cloud: 'cloudy',
  grey: 'overcast',
  gray: 'overcast',
  wood: 'forest',
  tree: 'forest',
  woodland: 'forest',
  product: 'studio',
  softbox: 'studio',
  mountain: 'mountain',
  hill: 'mountain',
  field: 'field',
  meadow: 'field',
  grass: 'field',
};
// Times and weather that look alike: a sunrise for a sunset.
const NEAR = {
  sunset: ['sunrise', 'dusk'],
  sunrise: ['sunset', 'morning'],
  dusk: ['sunset'],
  midday: ['afternoon', 'morning'],
  afternoon: ['midday'],
  morning: ['sunrise', 'midday'],
  cloudy: ['overcast', 'partly'],
  overcast: ['cloudy'],
};
// "beaches" finds "beach", "clouds" "cloud", "hills" "hill".
const stem = (w) =>
  w
    .replace(/(ches|shes|xes|sses)$/, (m) => m.slice(0, -2))
    .replace(/ies$/, 'y')
    .replace(/([^s])s$/, '$1');
const words = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
const said = (w) => SAYS[w] || w;

/** Poly Haven's listing entry `a` (its API's, by id `id`) as a sky to
    pick: { id, name, kinds (SKY_KINDS it's among), place (what it's filed
    under: a beach, a forest), words (that, and when and in what weather it
    was taken), tags (the rest it's tagged with), downloads, thumb }. */
export function skyOf(id, a) {
  const top = String(a.category || '')
    .split('/')[0]
    .toLowerCase();
  const attrs = a.attributes || {};
  const facts = {
    top,
    time: String(attrs.time_of_day || '').toLowerCase(),
    env: String(attrs.environment || '').toLowerCase(),
  };
  const place = [
    ...new Set(words(String(a.category || '').replace(/\//g, ' ')).map(said)),
  ];
  const own = [
    ...new Set([
      ...place,
      ...Object.values(attrs)
        .flatMap((v) => words(String(v).replace(/_/g, ' ')))
        .map(said),
    ]),
  ];
  return {
    id,
    name: a.name || id.replace(/_/g, ' '),
    kinds: Object.keys(SKY_KINDS).filter((k) => KIND_TESTS[k](facts)),
    place,
    words: own,
    tags: [
      ...new Set(
        [...(a.tags || []), ...(a.categories || [])].flatMap(words).map(said),
      ),
    ].filter((w) => !own.includes(w)),
    downloads: a.download_count || 0,
    thumb: skyThumb(id),
  };
}

/** Poly Haven sky `id`'s picture (a 4:3 tile: the place, and balls of
    chrome, glass and white in its light). */
export const skyThumb = (id) =>
  `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=256&height=192&format=webp`;

/** How well sky `item` (skyOf's) answers `query`: 0 when not at all. */
export function skyScore(query, item) {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) return 0;
  if (q === item.id || q === String(item.name).toLowerCase()) return 100;
  const asked = [...new Set(words(q))];
  if (!asked.length) return 0;
  const name = words(item.name);
  const all = [...item.words, ...item.tags];
  let score = 0;
  let hit = 0;
  for (const w of asked) {
    const s = said(w);
    // Its name, then what it's filed under (a beach, a sunset), then a tag.
    // (A word that means something else isn't its name: golden hour isn't Golden Gate.)
    if (name.includes(SAYS[w] ? s : w) || item.place.includes(s)) score += 3;
    else if (item.words.includes(s)) score += 2.5;
    else if (NEAR[s]?.some((x) => item.words.includes(x))) score += 2.2;
    else if (item.tags.includes(s)) score += 2;
    else if (
      all.some(
        (x) =>
          x.length > 3 && s.length > 3 && (x.startsWith(s) || s.startsWith(x)),
      )
    )
      score += 0.5;
    else continue;
    hit += 1;
  }
  if (!hit) return 0;
  // Everything asked for, not half of it.
  if (hit === asked.length) score += 2;
  // Dark unless night was asked for: a night sky lights little.
  if (item.words.includes('night') && !asked.some((w) => said(w) === 'night'))
    score -= 0.5;
  // Among equals, the one more people pick.
  return score + Math.log10(1 + item.downloads) / 10;
}

/** The sky of `list` (skyOf's) that best answers `query`, or null. */
export function bestSky(query, list) {
  let best = null;
  let top = 0;
  for (const item of list) {
    const s = skyScore(query, item);
    if (s > top) {
      top = s;
      best = item;
    }
  }
  return top >= 2 ? best : null;
}

/** `list` (skyOf's) among kind `kind` ('all' for all) answering search
    `q`: every word of it among a sky's words or name. */
export function skiesFound(list, kind, q) {
  const asked = [...new Set(words(q))];
  return list.filter(
    (s) =>
      (kind === 'all' || s.kinds.includes(kind)) &&
      asked.every(
        (w) =>
          words(s.name).some((n) => n.startsWith(w)) ||
          [...s.words, ...s.tags].some((x) => x.startsWith(said(w))),
      ),
  );
}

const pick = (id, name, category, time, tags) =>
  skyOf(id, {
    name,
    category,
    attributes: {
      time_of_day: time,
      environment: /^(Studio|Interiors)/.test(category) ? 'indoor' : 'outdoor',
    },
    tags,
    download_count: 0,
  });
/** Well-liked skies, for when Poly Haven's list can't be had. */
export const SKY_PICKS = [
  pick('studio_small_09', 'Studio Small 09', 'Studio/Photo Studios', '', [
    'softbox',
    'product',
    'studio',
  ]),
  pick(
    'brown_photostudio_02',
    'Brown Photostudio 02',
    'Studio/Photo Studios',
    '',
    ['studio', 'window', 'natural light'],
  ),
  pick('photo_studio_01', 'Photo Studio 01', 'Studio/Photo Studios', '', [
    'studio',
  ]),
  pick(
    'kloofendal_48d_partly_cloudy_puresky',
    'Kloofendal 48d Partly Cloudy (Pure Sky)',
    'Pure Skies',
    'midday',
    ['blue sky', 'partly cloudy', 'clear'],
  ),
  pick(
    'venice_sunset',
    'Venice Sunset',
    'Coast & Water/Harbours & Piers',
    'sunset',
    ['sunset', 'sea', 'golden'],
  ),
  pick(
    'the_sky_is_on_fire',
    'The Sky Is On Fire',
    'Coast & Water/Harbours & Piers',
    'dusk',
    ['sunset', 'red clouds'],
  ),
  pick(
    'spiaggia_di_mondello',
    'Spiaggia di Mondello',
    'Coast & Water/Beaches/Sandy Beaches',
    'afternoon',
    ['beach', 'sand', 'sea', 'clear'],
  ),
  pick(
    'umhlanga_sunrise',
    'Umhlanga Sunrise',
    'Coast & Water/Beaches/Sandy Beaches',
    'sunrise',
    ['beach', 'sunrise', 'sea'],
  ),
  pick('moonless_golf', 'Moonless Golf', 'Fields & Countryside', 'night', [
    'night',
    'stars',
  ]),
  pick('shanghai_bund', 'Shanghai Bund', 'Streets & Town', 'night', [
    'city',
    'night',
    'lights',
  ]),
  pick('wide_street_01', 'Wide Street 01', 'Streets & Town', 'midday', [
    'street',
    'city',
    'sunny',
  ]),
  pick('meadow_2', 'Meadow 2', 'Forest & Woodland/Clearings', 'morning', [
    'meadow',
    'trees',
    'grass',
  ]),
  pick(
    'golden_gate_hills',
    'Golden Gate Hills',
    'Mountains & Hills',
    'midday',
    ['hills', 'mountain'],
  ),
  pick(
    'overcast_soil_puresky',
    'Overcast Soil (Pure Sky)',
    'Pure Skies',
    'afternoon',
    ['overcast', 'cloudy', 'grey'],
  ),
  pick('fireplace', 'Fireplace', 'Interiors/Residential', 'night', [
    'room',
    'fire',
    'warm',
    'cozy',
  ]),
  pick('cayley_interior', 'Cayley Interior', 'Interiors/Residential', '', [
    'room',
    'window',
    'interior',
  ]),
];

/* Fonts an HTML scene (src/backend/video/scene.js) or a deck can be set
   in: any on Fil's list (fonts.js), Google Fonts each with the address part
   that loads it, its kind (for its fallback) and, for headlines, the weight
   and tracking it looks right at; or a font on someone's computer, by its
   name (sceneFont is fonts.js's fontCalled). A scene names its fonts as
   variables in its first :root rule: --font-display (headlines),
   --font-text (other words) and --font-mono (labels, code); a clip, or a
   whole film's brand, sets them by name. */

export {
  FONTS as SCENE_FONTS,
  fontCalled as sceneFont,
  fontStack,
  fontsHref,
} from './fonts.js';

/* Type pairings a whole film's brand can take at once (the video editor's brand
   for all scenes): Fil's own first. */
export const TYPE_PAIRS = [
  {
    id: 'geist',
    name: 'Geist',
    about: 'Fil’s own: Geist and Geist Mono.',
    fonts: {
      '--font-display': 'Geist',
      '--font-text': 'Geist',
      '--font-mono': 'Geist Mono',
    },
  },
  {
    id: 'tight',
    name: 'Inter Tight',
    about: 'Inter Tight headlines, Inter text, JetBrains Mono labels.',
    fonts: {
      '--font-display': 'Inter Tight',
      '--font-text': 'Inter',
      '--font-mono': 'JetBrains Mono',
    },
  },
  {
    id: 'instrument',
    name: 'Instrument',
    about: 'Instrument Serif headlines, Instrument Sans text, DM Mono labels.',
    fonts: {
      '--font-display': 'Instrument Serif',
      '--font-text': 'Instrument Sans',
      '--font-mono': 'DM Mono',
    },
  },
  {
    id: 'bricolage',
    name: 'Bricolage',
    about: 'Bricolage Grotesque headlines, DM Sans text, DM Mono labels.',
    fonts: {
      '--font-display': 'Bricolage Grotesque',
      '--font-text': 'DM Sans',
      '--font-mono': 'DM Mono',
    },
  },
  {
    id: 'funnel',
    name: 'Funnel',
    about: 'Funnel Display headlines, Funnel Sans text, JetBrains Mono labels.',
    fonts: {
      '--font-display': 'Funnel Display',
      '--font-text': 'Funnel Sans',
      '--font-mono': 'JetBrains Mono',
    },
  },
  {
    id: 'fraunces',
    name: 'Fraunces',
    about: 'Fraunces headlines, Manrope text, IBM Plex Mono labels.',
    fonts: {
      '--font-display': 'Fraunces',
      '--font-text': 'Manrope',
      '--font-mono': 'IBM Plex Mono',
    },
  },
];
export const PAIR_BY_ID = Object.fromEntries(TYPE_PAIRS.map((p) => [p.id, p]));

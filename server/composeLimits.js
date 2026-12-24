/* What compose_image takes (composeImage.js makes it), apart so that the MCP
   catalog, which the studio's pages read too, doesn't bring sharp along. */

/** The most layers in one composition. */
export const COMPOSE_LAYERS = 24;
/** The blends both the server and the editor draw. */
export const COMPOSE_BLENDS = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
];

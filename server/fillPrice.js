/* What a node made from what's wired into it (server/fillFrom.js) costs:
   Claude Opus reading the connected nodes and writing it, held at its most
   when Generate is pressed and charged for the tokens it used once it's
   written. The canvas shows the same range on the node's Generate. */
import { tokenUsd } from './models.js';

export const FILL_MODEL = 'claude-opus-5-6';
// The most it writes, in tokens: a long table's rows.
export const FILL_OUTPUT = 32000;
const cents = (u) => Math.ceil(tokenUsd(FILL_MODEL, u) * 100);
// What it holds: pictures in parts and pages of words, then the most it writes…
export const FILL_CREDITS = cents({ input: 40000, output: FILL_OUTPUT });
// …and what a short one costs.
export const FILL_LEAST = Math.max(1, cents({ input: 3000, output: 500 }));

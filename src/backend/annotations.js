/* Annotations, as in Figma's Dev Mode: notes about a node, each a card
   beside it with a line to it, in a category. An annotation is a canvas
   item of its own ({ type: 'annotation', text, category, node, dx, dy, x,
   y }): `node` is the node it's about and (dx, dy) where its card sits from
   that node's corner, so it follows the node; (x, y) is where the card was
   last, where it stays if it's about nothing or its node has gone.
   CanvasAnnotations.jsx draws them. */

export const ANN_W = 240;
// The card's header, where its line leaves from.
const ANN_HEAD = 18;

export const CATEGORIES = {
  development: { label: 'Development', color: '#3b82f6' },
  interaction: { label: 'Interaction', color: '#8b5cf6' },
  accessibility: { label: 'Accessibility', color: '#22c55e' },
  content: { label: 'Content', color: '#f59e0b' },
};
/** A category's name and colour; anything else is a plain note. */
export const categoryOf = (c) =>
  CATEGORIES[c] || { label: 'Note', color: null };

/** A card's rect for framing the canvas: about as tall as a short note. */
export const cardRect = (at) => ({ x: at.x, y: at.y, w: ANN_W, h: 96 });

/** Where annotation `a`'s card is: beside its node (`node`, a rect) while
    that's there, else where it was left. */
export function cardAt(a, node) {
  const c = a.c || a;
  return node
    ? { x: node.x + (c.dx ?? node.w + 48), y: node.y + (c.dy ?? 0) }
    : { x: c.x ?? 0, y: c.y ?? 0 };
}

/** A new annotation's place for a click at (x, y), on node `on` (a rect)
    or on empty canvas: beside the node, level with the click. */
export function placeFor(x, y, on) {
  if (!on) return { node: null, x: Math.round(x), y: Math.round(y - ANN_HEAD) };
  const dy = Math.round(Math.max(0, Math.min(y - on.y - ANN_HEAD, on.h - 40)));
  const dx = on.w + 48;
  return { node: on.id, dx, dy, x: on.x + dx, y: on.y + dy };
}

/** The same card moved to (x, y): its offset from its node, if it has one. */
export const movedTo = (a, x, y, node) =>
  node
    ? {
        dx: Math.round(x - node.x),
        dy: Math.round(y - node.y),
        x: Math.round(x),
        y: Math.round(y),
      }
    : { x: Math.round(x), y: Math.round(y) };

/** The line from card `card` ({ x, y }, ANN_W wide) to node rect `n`: from
    the card's top to the node's bottom when it's below the node, else from
    the card's side facing the node, at its header, to the nearest point of
    the node's edge. */
export function leader(card, n) {
  if (card.y >= n.y + n.h && card.x < n.x + n.w && card.x + ANN_W > n.x) {
    const x = Math.max(
      card.x + 24,
      Math.min(n.x + n.w / 2, card.x + ANN_W - 24),
    );
    return {
      from: { x, y: card.y },
      to: { x: Math.max(n.x, Math.min(x, n.x + n.w)), y: n.y + n.h },
    };
  }
  const cy = card.y + ANN_HEAD;
  const left = card.x + ANN_W / 2 >= n.x + n.w / 2;
  const from = { x: left ? card.x : card.x + ANN_W, y: cy };
  const to = {
    x: Math.max(n.x, Math.min(from.x, n.x + n.w)),
    y: Math.max(n.y, Math.min(from.y, n.y + n.h)),
  };
  // Over the node itself: to its nearest side.
  if (to.x === from.x && to.y === from.y) to.x = left ? n.x + n.w : n.x;
  return { from, to };
}

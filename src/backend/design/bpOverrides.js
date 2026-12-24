import { BREAKPOINTS } from './cssValues.js';

/* A layer's changes at Tablet and Phone, seen from any breakpoint: the
   Design tab keeps them as rules of the layer's design class (fd-…) in the
   breakpoints' stylesheet (cssValues.js parseSheet), so they're read and
   reset from that model. Desktop's own values are the layer's, not
   overrides. */

/** The breakpoints that can hold overrides, as BREAKPOINTS has them now
    (a site may add Large and Small phone: cssValues.js). */
export const overrideBps = () => BREAKPOINTS.filter((b) => b.id !== 'base');

/** The changes classes `classes` (fd-…) have at breakpoint `bp`, as
    [[prop, value]], each property once (the first class's value). */
export function overridesAt(sheet, classes, bp) {
  const out = new Map();
  for (const cls of classes || []) {
    if (!cls) continue;
    for (const [p, v] of Object.entries(sheet?.[bp]?.[cls] || {}))
      if (v !== '' && v != null && !out.has(p)) out.set(p, v);
  }
  return [...out];
}

/** For a field showing properties `props`: each breakpoint other than
    `except` where classes `classes` change one of them, as
    [{ id, label, vals: [[prop, value]] }]. */
export function overrideMarks(sheet, classes, props, except) {
  const want = new Set(props.filter(Boolean));
  return overrideBps()
    .filter((b) => b.id !== except)
    .map((b) => ({
      id: b.id,
      label: b.label,
      vals: overridesAt(sheet, classes, b.id).filter(([p]) => want.has(p)),
    }))
    .filter((m) => m.vals.length);
}

/** The model `sheet` without classes' changes at breakpoint `bp`: of
    properties `props`, or all of them (null). A class left with none goes. */
export function resetAt(sheet, classes, bp, props = null) {
  const model = structuredClone(sheet || {});
  const part = model[bp] || {};
  let changed = false;
  for (const cls of classes || []) {
    const rule = part[cls];
    if (!rule) continue;
    for (const p of Object.keys(rule))
      if (!props || props.includes(p)) {
        delete rule[p];
        changed = true;
      }
    if (!Object.keys(rule).length) delete part[cls];
  }
  model[bp] = part;
  return changed ? model : null;
}

/** Whether a layer is hidden at breakpoint `bp`. A size's own display rule
    says; without one, what the next wider size hands down (Tablet's rules
    reach Phone, as they do in the stylesheet), and last the layer's own
    `baseHidden`. Large only adds to Desktop, so it hands nothing down. */
export function hiddenAtBp(sheet, classes, bp, baseHidden = false) {
  const list = (classes || []).filter(Boolean);
  const say = (id) =>
    overridesAt(sheet, list, id).find(([p]) => p === 'display')?.[1];
  if (!sheet || !list.length || bp === 'base') return !!baseHidden;
  if (bp === 'large') {
    const v = say('large');
    return v != null ? v === 'none' : !!baseHidden;
  }
  const down = overrideBps().filter((b) => b.id !== 'large');
  for (let i = down.findIndex((b) => b.id === bp); i >= 0; i--) {
    const v = say(down[i].id);
    if (v != null) return v === 'none';
  }
  return !!baseHidden;
}

/** The model `sheet` with no display rule for classes at any size, for a
    layer hidden or shown at every size; null when there are none. */
export function clearDisplayRules(sheet, classes) {
  let model = null;
  for (const b of overrideBps())
    model = resetAt(model || sheet, classes, b.id, ['display']) || model;
  return model;
}

/** Which breakpoints classes `classes` have any change at (for a dot on
    the layer's row). */
export const overriddenAt = (sheet, classes) =>
  overrideBps()
    .filter((b) => overridesAt(sheet, classes, b.id).length)
    .map((b) => b.id);

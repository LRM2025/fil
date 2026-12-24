// Changes the Design tab makes to a React app's preview in place, kept by
// the app's text before and after each, so undo and redo step the preview
// the same way (at once, without running the app again) and it shows the
// state they step to.

// The part of the preview a message sets: a later message for the same
// part takes the place of an earlier one.
const partOf = (m) =>
  JSON.stringify([m.filDesign, m.module, m.src, m.prop, m.add, m.remove]);
/** Messages `list` with only the last for each part, in their order. */
export function squash(list) {
  const seen = new Set();
  const out = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const k = partOf(list[i]);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(list[i]);
  }
  return out.reverse();
}

/** The steps made in the preview, the last `max` of them. */
export function frameSteps(max = 200) {
  const steps = new Map();
  return {
    /** A change from text `from` to `to`, shown in the preview with
        messages `fwd` and taken back there with `back` (null: it can't
        be); `merged`: it was folded into the change that led to `from`,
        as one undo step. */
    add(from, to, back, fwd, merged = false) {
      // (Nothing changed.)
      if (from === to) return;
      if (merged) {
        const was = steps.get(from);
        steps.delete(from);
        if (!was) return;
        ({ from, back } = was);
        fwd = fwd && squash([...was.fwd, ...fwd]);
      }
      steps.delete(to);
      if (from === to || !back || !fwd) return;
      steps.set(to, { from, back, fwd });
      while (steps.size > max) steps.delete(steps.keys().next().value);
    },
    /** The messages that step the preview from showing text `from` to
        showing `to`; null when it has to run the app again for it. */
    between(from, to) {
      if (from === to) return null;
      const s = steps.get(from);
      if (s?.from === to) return s.back;
      const t = steps.get(to);
      if (t?.from === from) return t.fwd;
      return null;
    },
  };
}

/** The preview's document `next`, made different from the one it has
    (`now`) when they're the same, so the app runs again anyway (a frame
    given the document it has doesn't). */
export const runAgainDoc = (now, next) =>
  now === next ? next + '\n<!-- fil: run again -->' : next;

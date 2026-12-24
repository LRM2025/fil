import { EYE_MODEL } from './eyeCloud.js';

/* What's been done to a clip that its frames don't show, marked on the
   timeline beside its name (Timeline.jsx), a small icon each named by its
   tip: Studio Sound (its sound cleaned, as mix.js soundOf plays it), eye
   contact (a take whose eyes were turned to the lens: its file made by
   EYE_MODEL, EyeContactSection.jsx), its sound matched to its lips
   (`lipMatch`, lipSync.js) and its background blurred or removed (`cut`,
   cutout.js). Studio Sound and eye contact on their way show working. */

/** Each mark's icon and tip, by id. */
export const MARKS = {
  sound: { icon: 'wand', tip: 'Studio Sound' },
  eyes: { icon: 'scan-eye', tip: 'Eye contact' },
  lips: { icon: 'smile', tip: 'Lips matched' },
  blur: { icon: 'bg-blur', tip: 'Background blurred' },
  remove: { icon: 'cutout', tip: 'Background removed' },
};

/** Clip `c`'s marks, in order, as ids (MARKS'), one on its way ending
    '~' ('sound~'). `model(id)`: what made library file `id`; `eyes(id)`:
    whether eye contact is being made of it. */
export function marksOf(c, { model = () => '', eyes = () => false } = {}) {
  if (!c?.asset || c.html || (c.kind !== 'video' && c.kind !== 'audio'))
    return [];
  const out = [];
  const k = c.clean;
  if (k?.id && !k.off && k.id !== c.asset) out.push('sound');
  else if (k?.job && !k.id && !k.err) out.push('sound~');
  if (c.kind !== 'video') return out;
  if (model(c.asset) === EYE_MODEL) out.push('eyes');
  else if (eyes(c.asset)) out.push('eyes~');
  if (c.lipMatch && c.lipMatch === c.asset) out.push('lips');
  if (c.cut === 'blur' || c.cut === 'remove') out.push(c.cut);
  return out;
}

// An icon and the gap between two, the dot, the label's own room (its
// insets, padding and the gap after its name) and the most of a name
// always kept beside them, in pixels; a name is about CHAR_PX a letter.
const ICON_PX = 12,
  GAP_PX = 3,
  DOT_PX = 5,
  INSET_PX = 29,
  NAME_PX = 44,
  CHAR_PX = 6;

/** How a clip `width` pixels wide, named `name`, shows `n` marks: 'icons',
    'dot' (one for them all, where the icons would crowd its name) or null
    (no room even for that). */
export function markFit(width, n, name = '') {
  if (!n) return null;
  const room = width - INSET_PX;
  const keep = Math.min(NAME_PX, String(name).length * CHAR_PX);
  if (room - (n * ICON_PX + (n - 1) * GAP_PX) >= keep) return 'icons';
  return room - DOT_PX >= Math.min(keep, 24) ? 'dot' : null;
}

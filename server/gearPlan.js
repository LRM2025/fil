/* A character split for 3D into its body and its gear (gearSplit.js plans
   it from the picture): the body redrawn as a T-pose turnaround without
   the gear, each piece of gear drawn alone, each made in 3D (the body
   rigged, on Tripo's Ultra geometry), then the gear equipped on the body's
   bones in the 3D editor (model3d/equip.js). The body is rigged without
   Tripo's motions: the editor's Make 4 by code gives it idle, walk, run and
   jump for free, so a character costs about $2, not $2.90. Gear made as
   part of the body fuses into it, bends with the arms and can't be held; made alone, a
   sword stays straight in the hand and a shield on the forearm.

   Shared by the canvas (WorkspaceCanvas.jsx), the server (studio.js) and
   agents (mcpTools.js split_gear): nothing here but data. */

/** Where a piece of gear goes on the body, by the bone it's worn on. */
export const GEAR_SLOTS = {
  right_hand: { label: 'Right hand', bone: 'rightHand' },
  left_hand: { label: 'Left hand', bone: 'leftHand' },
  left_forearm: { label: 'Left forearm', bone: 'leftForearm' },
  right_forearm: { label: 'Right forearm', bone: 'rightForearm' },
  back: { label: 'Back', bone: 'chest' },
  left_hip: { label: 'Left hip', bone: 'hips' },
  right_hip: { label: 'Right hip', bone: 'hips' },
};
export const GEAR_KINDS = ['weapon', 'shield', 'cape', 'bag', 'other'];
// A pole held in the hand (a staff, a spear), by its name: about its
// holder's height and upright (equip.js), not a sword's size held out.
export const POLE =
  /staff|spear|lance|pike|polearm|halberd|glaive|scythe|trident|quarterstaff|banner|flag|crook|sceptre|scepter|wand of/;
export const isPoleName = (name) => POLE.test(String(name || '').toLowerCase());
// What a split takes off: not capes and cloaks, which stay on the body. Made
// apart, a cape is rigid on one bone and cuts through the legs as they move;
// left on, it's rigged with the body (and saves a piece). Capes made by hand
// still equip (GEAR_KINDS).
export const SPLIT_KINDS = GEAR_KINDS.filter((k) => k !== 'cape');
// What bends with the body once it's on (model3d/bind.js): soft gear, its
// points following the bones under them, not stiff on one. Equip's `bend`
// says otherwise for one piece.
export const SOFT_KINDS = ['cape'];
export const bendsOnEquip = (g) =>
  typeof g?.bend === 'boolean' ? g.bend : SOFT_KINDS.includes(g?.kind);
// How a held piece comes out of the fist: its top out of the thumb's side
// (forward: a sword, an axe, a staff, a bow), or the little finger's
// (reverse: a dagger held point down).
export const GEAR_AIMS = ['forward', 'reverse'];
// At most this many pieces: more is a costume, not gear.
export const MAX_GEAR = 4;

// The frame each piece is drawn in: a sword upright, a shield face-on, a
// cape hanging as worn.
const GEAR_AR = {
  weapon: '9:16',
  shield: '1:1',
  cape: '3:4',
  bag: '1:1',
  other: '1:1',
};

const clip = (s, n) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const num = (v, lo, hi, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/** Claude's answer (gearSplit.js) checked: the body's prompt, and at most
    MAX_GEAR pieces each with a known slot and kind (never a cape: it stays
    on the body), a size (its height
    along its own length, as a share of the character's height), where it's
    held (from its bottom end, 0–1) and which way it points. Null when
    there's no body to make. */
export function resolveGear(out) {
  const body = clip(out?.body?.prompt, 4000);
  if (!body) return null;
  const names = new Set();
  const gear = [];
  for (const g of Array.isArray(out?.gear) ? out.gear : []) {
    const name = clip(g?.name, 40);
    const prompt = clip(g?.prompt, 2000);
    if (!name || !prompt || names.has(name.toLowerCase())) continue;
    if (!GEAR_SLOTS[g?.slot] || g?.kind === 'cape') continue;
    names.add(name.toLowerCase());
    const kind = GEAR_KINDS.includes(g?.kind) ? g.kind : 'other';
    gear.push({
      name,
      kind,
      slot: g.slot,
      size: num(
        g?.size,
        0.05,
        1.5,
        kind === 'weapon' ? (isPoleName(name) ? 1 : 0.5) : 0.35,
      ),
      // (A pole's grip is worked out from where its foot meets the ground.)
      grip: num(
        g?.grip,
        0,
        1,
        kind === 'weapon' ? (isPoleName(name) ? undefined : 0.1) : 0.5,
      ),
      aim: GEAR_AIMS.includes(g?.aim) ? g.aim : 'forward',
      prompt,
    });
    if (gear.length === MAX_GEAR) break;
  }
  return {
    subject: clip(out?.subject, 80) || 'Character',
    body,
    gear,
    note: clip(out?.note, 240),
  };
}

// The models a split's nodes start on: the default image model (as
// workflows' do), and Tripo 3.1, the body on Ultra geometry and rigged (its
// motions made by code after, free), each piece on detailed textures and
// left unrigged (it's equipped).
export const GEAR_MODELS = { image: 'nano-banana-2.1', model: 'tripo-3.1' };

/** The nodes a split makes, laid out from (x, y): the body's turnaround and
    each piece's picture in one column (fed by the source picture), and each
    one's 3D node beside it, each row as tall as its taller node (a picture
    node is `chrome` and its picture at `imageW` wide; a 3D node `modelH`).
    Each node: { ref, kind, name, prompt?, from, settings, fixed?, at, h,
    gear?, note? }; `from` is 'source' or another node's ref, `h` its height
    as estimated, `fixed` what a picture node keeps as it is: its own ratio
    (not its reference's) and no template (the character sheet's would add
    expressions and swatches, which Tripo fuses into the model). A piece's 3D node carries what equipping it needs ({ body:
    the body's 3D ref, name, kind, slot, size, grip, aim }). */
export function gearGraph(
  plan,
  { x = 0, y = 0, imageW = 336, modelH = 480, chrome = 210, gap = 72 } = {},
) {
  const subject = plan.subject;
  const colW = imageW + gap;
  const tall = (ar) => {
    const [w, h] = ar.split(':').map(Number);
    return Math.round(chrome + (imageW * h) / w);
  };
  const nodes = [];
  let row = y;
  const fixed = { arSet: true, template: 'none' };
  const pair = (pic, model) => {
    nodes.push(
      { ...pic, fixed, at: [x, row], h: tall(pic.settings.ar) },
      { ...model, at: [x + colW, row], h: modelH },
    );
    row += Math.max(tall(pic.settings.ar), modelH) + gap;
  };
  pair(
    {
      ref: 'body',
      kind: 'image',
      name: `${subject} · T-pose`.slice(0, 60),
      prompt: plan.body,
      from: 'source',
      settings: {
        model: GEAR_MODELS.image,
        ar: '21:9',
        res: '4k',
        effort: 'high',
        n: 1,
      },
    },
    {
      ref: 'body3d',
      kind: '3d',
      name: `${subject} · 3D`.slice(0, 60),
      from: 'body',
      settings: { model: GEAR_MODELS.model, res: 'ultra', rigging: 'rig' },
      note: 'No motions yet: Make 4 by code in its 3D editor adds idle, walk, run and jump, free',
    },
  );
  for (const [i, g] of plan.gear.entries())
    pair(
      {
        ref: `gear${i}`,
        kind: 'image',
        name: g.name,
        prompt: g.prompt,
        from: 'source',
        settings: {
          model: GEAR_MODELS.image,
          ar: GEAR_AR[g.kind] || '1:1',
          res: '2k',
          n: 1,
        },
      },
      {
        ref: `gear${i}3d`,
        kind: '3d',
        name: `${g.name} · 3D`.slice(0, 60),
        from: `gear${i}`,
        settings: { model: GEAR_MODELS.model, res: 'detailed', rigging: 'off' },
        gear: {
          body: 'body3d',
          name: g.name,
          kind: g.kind,
          slot: g.slot,
          size: g.size,
          grip: g.grip,
          aim: g.aim,
        },
        note: `Equip: ${GEAR_SLOTS[g.slot].label.toLowerCase()} · ${Math.round(g.size * 100)}% of the height`,
      },
    );
  return nodes;
}
/** How much room a split's nodes take: { w, h } from their top left. */
export function gearRoom(nodes, { imageW = 336, modelW = 280, gap = 72 } = {}) {
  const top = Math.min(...nodes.map((n) => n.at[1]));
  return {
    w: imageW + gap + modelW,
    h: Math.max(...nodes.map((n) => n.at[1] + n.h)) - top,
  };
}

/** A piece's equip settings as a node keeps them, checked (the canvas's
    copy may be old or edited). */
export function gearOfContent(c) {
  const g = c?.gear;
  if (!g || !GEAR_SLOTS[g.slot]) return null;
  return {
    name: clip(g.name, 40) || 'Gear',
    kind: GEAR_KINDS.includes(g.kind) ? g.kind : 'other',
    slot: g.slot,
    size: num(
      g.size,
      0.05,
      1.5,
      isPoleName(g.name) ? 1 : g.kind === 'cape' ? 0.7 : 0.4,
    ),
    grip: num(g.grip, 0, 1, isPoleName(g.name) ? undefined : 0.1),
    aim: GEAR_AIMS.includes(g.aim) ? g.aim : 'forward',
    body: typeof g.body === 'string' ? g.body : null,
  };
}

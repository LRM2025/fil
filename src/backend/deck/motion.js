import * as D from '../decks.js';

/* How slides move (decks.js TRANSITIONS, BUILDS), with the Web Animations
   API on a slide's drawing (SlideView.jsx): a build on an element, or on
   each of its lines or words in turn; a transition between two slides'
   layers; Magic Move, which moves what's on both slides from where it was
   to where it is. The eases are the motion films': out-expo for words
   coming up out of masks, springy overshoot for pops, nothing linear. */

export const EASE = {
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  soft: 'cubic-bezier(0.25, 0.8, 0.25, 1)',
  in: 'cubic-bezier(0.55, 0, 1, 0.45)',
};
const reduced = () =>
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Keyframes and an ease for build `fx`. */
export function buildFrames(fx) {
  switch (fx) {
    case 'appear':
      return [[{ opacity: 0 }, { opacity: 1 }], 'step-end'];
    case 'rise':
      return [
        [
          { opacity: 0, transform: 'translateY(56px)' },
          { opacity: 1, transform: 'none' },
        ],
        EASE.out,
      ];
    case 'drop':
      return [
        [
          { opacity: 0, transform: 'translateY(-72px)' },
          { opacity: 1, transform: 'translateY(10px)', offset: 0.68 },
          { opacity: 1, transform: 'none' },
        ],
        EASE.soft,
      ];
    case 'mask':
      // The words rise out of their own box, which stays where it is.
      return [
        [
          {
            transform: 'translateY(112%)',
            clipPath: 'inset(-40% -12% 112% -12%)',
          },
          { transform: 'none', clipPath: 'inset(-40% -12% 0% -12%)' },
        ],
        EASE.out,
      ];
    case 'wipe':
      return [
        [
          { clipPath: 'inset(-20% 100% -20% -2%)' },
          { clipPath: 'inset(-20% -2% -20% -2%)' },
        ],
        EASE.inOut,
      ];
    case 'pop':
      return [
        [
          { opacity: 0, transform: 'scale(0.55)' },
          { opacity: 1, transform: 'scale(1.06)', offset: 0.62 },
          { opacity: 1, transform: 'scale(0.985)', offset: 0.84 },
          { opacity: 1, transform: 'none' },
        ],
        EASE.soft,
      ];
    case 'blur':
      return [
        [
          { opacity: 0, filter: 'blur(28px)', transform: 'scale(1.04)' },
          { opacity: 1, filter: 'blur(0px)', transform: 'none' },
        ],
        EASE.out,
      ];
    case 'scale':
      return [
        [
          { opacity: 0, transform: 'scale(1.3)' },
          { opacity: 1, transform: 'none' },
        ],
        EASE.out,
      ];
    default:
      return [[{ opacity: 0 }, { opacity: 1 }], EASE.soft];
  }
}

/** Plays element `e`'s build on its drawing `node` (a [data-el]), `at`
    seconds from now; resolves when it's in. Its lines or words go one
    after another when it builds by them. */
export function playBuild(node, e, at = 0, speed = 1) {
  if (!node || !e.build) return Promise.resolve();
  const b = e.build;
  node.classList.remove('dk-hide');
  if (reduced() || b.fx === 'appear') {
    const a = node.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: reduced() ? 200 : 1,
      delay: at * 1000 * speed,
      fill: 'backwards',
    });
    return a.finished.catch(() => {});
  }
  const [frames0, easing] = buildFrames(b.fx);
  const parts =
    b.by && b.by !== 'all' ? [...node.querySelectorAll('[data-part]')] : [];
  const list = parts.length ? parts : [node];
  // On the element itself, its own turn and see-through stay as they are.
  const frames = parts.length
    ? frames0
    : frames0.map((f) => ({
        ...f,
        ...(e.rot && f.transform
          ? {
              transform:
                `rotate(${e.rot}deg) ${f.transform === 'none' ? '' : f.transform}`.trim(),
            }
          : {}),
        ...(f.opacity === 1 && e.opacity != null && e.opacity < 1
          ? { opacity: e.opacity }
          : {}),
      }));
  const gap = D.stagger(b) * 1000 * speed;
  // A part is laid out inline (a word) or as a block (a line); words need
  // to be blocks of their own to move.
  return Promise.all(
    list.map((n, i) =>
      n
        .animate(frames, {
          duration: b.dur * 1000 * speed,
          delay: (at * 1000 + i * gap) * speed,
          easing,
          fill: 'backwards',
        })
        .finished.catch(() => {}),
    ),
  );
}

/** Stops every animation on and in `root`, leaving things as they end. */
export function settle(root) {
  if (!root?.getAnimations) return;
  for (const a of root.getAnimations({ subtree: true })) a.finish?.();
}

const AXIS = {
  left: ['X', -1],
  right: ['X', 1],
  up: ['Y', -1],
  down: ['Y', 1],
};
/** Keyframes for slide transition `fx` in direction `dir`: { in, out,
    under }, `under` true when the slide before stays on top. */
export function transitionFrames(fx, dir = 'left') {
  const [ax, s] = AXIS[dir] || AXIS.left;
  const off = (n) => `translate${ax}(${n}%)`;
  switch (fx) {
    case 'push':
      return {
        in: [{ transform: off(-s * 100) }, { transform: 'none' }],
        out: [{ transform: 'none' }, { transform: off(s * 100) }],
        easing: EASE.inOut,
      };
    case 'move':
      return {
        in: [
          { transform: off(-s * 100), boxShadow: '0 0 80px rgba(0,0,0,0.35)' },
          { transform: 'none', boxShadow: '0 0 80px rgba(0,0,0,0)' },
        ],
        out: [{ filter: 'brightness(1)' }, { filter: 'brightness(0.7)' }],
        easing: EASE.out,
      };
    case 'reveal':
      return {
        in: [{ filter: 'brightness(0.7)' }, { filter: 'brightness(1)' }],
        out: [{ transform: 'none' }, { transform: off(s * 100) }],
        easing: EASE.inOut,
        under: true,
      };
    case 'wipe': {
      const from =
        {
          left: 'inset(0 0 0 100%)',
          right: 'inset(0 100% 0 0)',
          up: 'inset(100% 0 0 0)',
          down: 'inset(0 0 100% 0)',
        }[dir] || 'inset(0 0 0 100%)';
      return {
        in: [{ clipPath: from }, { clipPath: 'inset(0 0 0 0)' }],
        out: null,
        easing: EASE.inOut,
      };
    }
    case 'zoom':
      return {
        in: [
          { opacity: 0, transform: 'scale(0.62)' },
          { opacity: 1, transform: 'none' },
        ],
        out: [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'scale(1.25)' },
        ],
        easing: EASE.out,
      };
    case 'blur':
      return {
        in: [
          { opacity: 0, filter: 'blur(40px)', offset: 0 },
          { opacity: 0, filter: 'blur(40px)', offset: 0.35 },
          { opacity: 1, filter: 'blur(0px)' },
        ],
        out: [
          { opacity: 1, filter: 'blur(0px)' },
          { opacity: 0, filter: 'blur(40px)', offset: 0.6 },
          { opacity: 0, filter: 'blur(40px)' },
        ],
        easing: EASE.soft,
      };
    case 'flip': {
      const r = ax === 'X' ? 'rotateY' : 'rotateX';
      const k = ax === 'X' ? -s : s;
      // Each side shows for its half of the turn.
      return {
        in: [
          { transform: `${r}(${k * 90}deg)`, opacity: 0, offset: 0 },
          { transform: `${r}(${k * 90}deg)`, opacity: 0, offset: 0.5 },
          { transform: `${r}(${k * 90}deg)`, opacity: 1, offset: 0.5001 },
          { transform: `${r}(0deg)`, opacity: 1, offset: 1 },
        ],
        out: [
          { transform: `${r}(0deg)`, opacity: 1, offset: 0 },
          { transform: `${r}(${-k * 90}deg)`, opacity: 1, offset: 0.5 },
          { transform: `${r}(${-k * 90}deg)`, opacity: 0, offset: 0.5001 },
          { transform: `${r}(${-k * 90}deg)`, opacity: 0, offset: 1 },
        ],
        easing: EASE.inOut,
        depth: true,
      };
    }
    case 'cube': {
      const r = ax === 'X' ? 'rotateY' : 'rotateX';
      const k = ax === 'X' ? -s : s;
      const z = (deg) =>
        `translateZ(calc(var(--dk-depth) * -0.5)) ${r}(${deg}deg) translateZ(calc(var(--dk-depth) * 0.5))`;
      return {
        in: [{ transform: z(k * 90) }, { transform: z(0) }],
        out: [{ transform: z(0) }, { transform: z(-k * 90) }],
        easing: EASE.inOut,
        depth: true,
      };
    }
    case 'black':
      return {
        in: [
          { opacity: 0, offset: 0 },
          { opacity: 0, offset: 0.5 },
          { opacity: 1 },
        ],
        out: [{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }],
        easing: 'linear',
        black: true,
      };
    case 'dissolve':
      return {
        in: [{ opacity: 0 }, { opacity: 1 }],
        out: null,
        easing: EASE.soft,
      };
    default:
      return null;
  }
}

/** Plays transition `t` between layer `outEl` (the slide before) and
    `inEl` (the slide arriving) inside `stage`; resolves when it's done. */
export function playTransition(stage, outEl, inEl, t, speed = 1) {
  const fx = reduced() && t.fx !== 'none' ? 'dissolve' : t.fx;
  const f = transitionFrames(fx, t.dir);
  if (!f || !outEl) return Promise.resolve();
  const dur = (reduced() ? 0.3 : t.dur || 0.8) * 1000 * speed;
  stage.classList.toggle('dk-3d', !!f.depth);
  stage.classList.toggle('dk-black', !!f.black);
  if (f.under) outEl.style.zIndex = '2';
  const opts = { duration: dur, easing: f.easing, fill: 'both' };
  const runs = [];
  if (f.in) runs.push(inEl.animate(f.in, opts).finished);
  if (f.out) runs.push(outEl.animate(f.out, opts).finished);
  return Promise.all(runs)
    .catch(() => {})
    .finally(() => {
      stage.classList.remove('dk-3d', 'dk-black');
      for (const a of inEl.getAnimations()) a.cancel();
    });
}

/* Magic Move: an element on both slides (the same id, as a duplicated
   slide keeps; else the only title, number or big number on each) moves
   from where it was to where it is, growing or shrinking on the way; what
   only the slide before has fades out, and what only the new one has
   fades in. */
const ROLES = ['title', 'stat', 'number', 'label', 'quote', 'picture'];
export function magicPairs(a, b) {
  const pairs = new Map();
  const left = new Map(a.els.map((e) => [e.id, e]));
  for (const e of b.els)
    if (left.has(e.id) && left.get(e.id).type === e.type)
      pairs.set(e.id, left.get(e.id));
  for (const r of ROLES) {
    const A = a.els.filter(
      (e) => e.role === r && ![...pairs.values()].includes(e),
    );
    const B = b.els.filter((e) => e.role === r && !pairs.has(e.id));
    if (A.length === 1 && B.length === 1 && A[0].type === B[0].type)
      pairs.set(B[0].id, A[0]);
  }
  return pairs;
}

/** Plays Magic Move from slide `a` (drawn in layer `outEl`) to slide `b`
    (in `inEl`) of `deck`, `skip` the ids of `b`'s elements that wait for
    a build. */
export function playMagic(
  outEl,
  inEl,
  a,
  b,
  deck,
  dur = 0.9,
  skip = new Set(),
  speed = 1,
) {
  const ms = (reduced() ? 0.3 : dur) * 1000 * speed;
  const pairs = magicPairs(a, b);
  const p = D.paletteOf(deck);
  const runs = [];
  const opts = { duration: ms, easing: EASE.inOut, fill: 'both' };
  const node = (root, id) =>
    root.querySelector(`[data-el="${CSS.escape(id)}"]`);
  // The slide before stays on top while what's on it fades or moves, its
  // ground fading to show the new one's under it.
  outEl.style.zIndex = '2';
  // The slide's own colour under its ground would hide the new slide
  // all the way through.
  const sheet = outEl.querySelector('.dk-slide');
  if (sheet) sheet.style.background = 'transparent';
  const ground = outEl.querySelector('.dk-ground');
  const same =
    JSON.stringify([a.bg || null, a.deco !== false]) ===
    JSON.stringify([b.bg || null, b.deco !== false]);
  if (ground && same) ground.style.visibility = 'hidden';
  else if (ground)
    runs.push(
      ground.animate([{ opacity: 1 }, { opacity: 0 }], {
        ...opts,
        duration: ms * 0.5,
        easing: EASE.soft,
      }).finished,
    );
  const moved = new Set();
  for (const e of b.els) {
    const n = node(inEl, e.id);
    if (!n || skip.has(e.id)) continue;
    const from = pairs.get(e.id);
    if (!from) {
      runs.push(
        n.animate(
          [
            { opacity: 0 },
            { opacity: 0, offset: 0.35 },
            { opacity: e.opacity ?? 1 },
          ],
          { ...opts, easing: EASE.soft },
        ).finished,
      );
      continue;
    }
    moved.add(from.id);
    // From the old box to the new, by a transform from the new one's
    // corner (or its middle, for text set in the middle).
    let sx = from.w / e.w,
      sy = from.h / e.h;
    let ox = 0;
    if (e.type === 'text') {
      const fs = D.textStyle(from.style),
        es = D.textStyle(e.style);
      sx = sy = fs.size / es.size;
      if (es.align === 'center')
        ox = from.x + from.w / 2 - (e.x + e.w / 2) - (e.w * (sx - 1)) / 2;
      else if (es.align === 'right')
        ox = from.x + from.w - (e.x + e.w) - e.w * (sx - 1);
      else ox = from.x - e.x;
      const tx = n.querySelector('.dk-tx');
      const c0 = D.colorOf(fs.color, p),
        c1 = D.colorOf(es.color, p);
      if (tx && c0 && c1 && c0 !== c1)
        runs.push(tx.animate([{ color: c0 }, { color: c1 }], opts).finished);
    } else ox = from.x - e.x;
    const oy = from.y - e.y;
    const r0 = from.rot || 0,
      r1 = e.rot || 0;
    // Words that change on the way cross-fade, the old ones moving to
    // where the new ones land.
    const swap =
      e.type === 'text' && D.plainText(from.text) !== D.plainText(e.text);
    n.style.transformOrigin = '0 0';
    runs.push(
      n
        .animate(
          [
            {
              transform: `translate(${ox}px, ${oy}px) rotate(${r0}deg) scale(${sx}, ${sy})`,
              opacity: swap ? 0 : (from.opacity ?? 1),
            },
            ...(swap ? [{ opacity: e.opacity ?? 1, offset: 0.6 }] : []),
            {
              transform: `translate(0px, 0px) rotate(${r1}deg) scale(1, 1)`,
              opacity: e.opacity ?? 1,
            },
          ].map((f, i) =>
            swap && i === 1
              ? {
                  ...f,
                  transform: `translate(${ox * 0.4}px, ${oy * 0.4}px) rotate(${r0 + (r1 - r0) * 0.6}deg) scale(${sx + (1 - sx) * 0.6}, ${sy + (1 - sy) * 0.6})`,
                }
              : f,
          ),
          opts,
        )
        .finished.finally(() => (n.style.transformOrigin = '')),
    );
    if (swap) {
      const old = node(outEl, from.id);
      if (old) {
        const dx = from.x - e.x,
          dy = from.y - e.y;
        const tx = -dx + (dx - ox) / sx,
          ty = -dy + (dy - oy) / sy;
        old.style.transformOrigin = '0 0';
        old.dataset.dkSwap = '1';
        runs.push(
          old
            .animate(
              [
                {
                  transform: `translate(0px, 0px) scale(1, 1)`,
                  opacity: from.opacity ?? 1,
                },
                {
                  transform: `translate(${tx * 0.6}px, ${ty * 0.6}px) scale(${1 + (1 / sx - 1) * 0.6}, ${1 + (1 / sy - 1) * 0.6})`,
                  opacity: 0,
                  offset: 0.5,
                },
                {
                  transform: `translate(${tx}px, ${ty}px) scale(${1 / sx}, ${1 / sy})`,
                  opacity: 0,
                },
              ],
              opts,
            )
            .finished.finally(() => (old.style.transformOrigin = '')),
        );
      }
    }
  }
  // The old slide: what moved is the new slide's now; the rest fades.
  for (const e of a.els) {
    const n = node(outEl, e.id);
    if (!n) continue;
    if (n.dataset.dkSwap) continue;
    if (moved.has(e.id)) n.style.visibility = 'hidden';
    else
      runs.push(
        n.animate(
          [
            { opacity: e.opacity ?? 1 },
            { opacity: 0, offset: 0.5 },
            { opacity: 0 },
          ],
          { ...opts, easing: EASE.soft },
        ).finished,
      );
  }
  return Promise.all(runs).catch(() => {});
}

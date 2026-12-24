import {
  normalParticle,
  PARTICLE_PRESET_ORDER,
  PARTICLE_PRESETS,
} from './particleKinds.js';
import { createSim } from './particleSim.js';

/* The presets' tiles, each its own particles worked out for real and drawn
   flat (so a tile shows what the preset does, and needs no 3D to draw). */

const SIZE = 168;
let made = null;

function draw(key) {
  const k = PARTICLE_PRESETS[key];
  // A small scene, with a floor, the emitter where it goes in one.
  const spec = normalParticle({
    preset: key,
    unit: 1,
    ...(k.wide
      ? {
          area: k.at === 'around' ? [3, 3, 3] : [4, 0, 4],
          rate: k.rate * (k.at === 'around' ? 3 : 0.5),
        }
      : {}),
  });
  const y =
    k.at === 'over'
      ? 3
      : k.at === 'around' || k.at === 'middle' || k.at === 'front'
        ? 1.2
        : 0;
  const sim = createSim(spec, {
    matrix: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1],
    floor: () => 0,
  });
  const seconds =
    spec.run === 'once'
      ? spec.life * 0.42
      : spec.warm
        ? spec.life
        : Math.min(4, spec.life * 1.2);
  sim.begin(false);
  sim.steps(Math.round(seconds * 60));
  const list = [];
  let lox = Infinity,
    hix = -Infinity,
    loy = Infinity,
    hiy = -Infinity;
  sim.each((i, px, py, pz, vx, vy, vz, s, rot, r, g, b, alpha) => {
    // Seen from a little to the side.
    const sx = px + pz * 0.4;
    lox = Math.min(lox, sx);
    hix = Math.max(hix, sx);
    loy = Math.min(loy, py);
    hiy = Math.max(hiy, py);
    list.push({ x: sx, y: py, vx: vx + vz * 0.4, vy, s, rot, r, g, b, alpha });
  });
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d');
  g.fillStyle = '#111217';
  g.fillRect(0, 0, SIZE, SIZE);
  if (!list.length) return c.toDataURL('image/png');
  const across = Math.max(hix - lox, hiy - loy, 0.5) * 1.18;
  const at = SIZE / across;
  const mx = (lox + hix) / 2;
  const my = (loy + hiy) / 2;
  const css = (v) =>
    Math.round(
      255 *
        Math.min(
          1,
          Math.max(
            0,
            v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055,
          ),
        ),
    );
  g.globalCompositeOperation = spec.blend === 'add' ? 'lighter' : 'source-over';
  // (A tile is small: each a little larger than life.)
  const grow =
    k.at === 'around'
      ? 5
      : spec.look === 'soft' || spec.look === 'smoke'
        ? 1.15
        : 1.9;
  // (Many faint ones add up: in a tile, sooner than in a scene's light.)
  const faint =
    spec.blend === 'add' && spec.look === 'soft' && k.at !== 'around'
      ? 0.34
      : 1;
  for (const p of list) {
    const x = SIZE / 2 + (p.x - mx) * at;
    const y2 = SIZE / 2 - (p.y - my) * at;
    const s = Math.max(0.6, p.s * at * grow);
    const rgb = `${css(p.r)},${css(p.g)},${css(p.b)}`;
    if (spec.look === 'spark' || spec.look === 'drop') {
      const k2 = (spec.stretch / 60) * at;
      g.strokeStyle = `rgba(${rgb},${p.alpha})`;
      g.lineWidth = Math.max(1, s);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x - p.vx * k2, y2 + p.vy * k2);
      g.lineTo(x + p.vx * k2, y2 - p.vy * k2);
      g.stroke();
    } else if (spec.look === 'confetti' || spec.look === 'square') {
      g.save();
      g.translate(x, y2);
      g.rotate(p.rot);
      g.fillStyle = `rgba(${rgb},${p.alpha})`;
      g.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
      g.restore();
    } else if (spec.look === 'soft' || spec.look === 'smoke') {
      const f = g.createRadialGradient(x, y2, 0, x, y2, s);
      f.addColorStop(0, `rgba(${rgb},${p.alpha * faint})`);
      f.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = f;
      g.fillRect(x - s, y2 - s, s * 2, s * 2);
    } else {
      g.fillStyle = `rgba(${rgb},${p.alpha})`;
      g.beginPath();
      g.arc(x, y2, s * 0.7, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c.toDataURL('image/png');
}

/** Each preset's picture ({ preset: its address }), made once. */
export function particleThumbs() {
  if (made) return made;
  made = {};
  for (const k of PARTICLE_PRESET_ORDER) {
    try {
      made[k] = draw(k);
    } catch {
      made[k] = null;
    }
  }
  return made;
}

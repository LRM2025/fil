import { Plane, Quaternion, Vector3 } from 'three';

/* A part dragged (a Drag interaction, logic.js; interact.js asks for it):
   it follows the pointer along the floor, one of its parent's axes or the
   screen, as far from where it starts as the interaction lets it; or it
   turns about its pivot on one axis, like a lid or a dial, the place it
   was grabbed by keeping as near the pointer as it can, between two
   angles. */

const AXES = {
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1),
};
const UP = new Vector3(0, 1, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The point on the line through `at` along `dir` (a unit) nearest ray
    `ray`, as how far along the line; 0 when they run side by side. */
function alongLine(ray, at, dir) {
  const w = at.clone().sub(ray.origin);
  const b = dir.dot(ray.direction);
  const d = dir.dot(w);
  const e = ray.direction.dot(w);
  const den = 1 - b * b;
  return den < 1e-6 ? 0 : (b * e - d) / den;
}

/** Part `o` dragged as Drag interaction `e` says, from where ray `ray`
    (three's Ray, in the world) first met it at `point` (in the world;
    else its origin). `base`: where it is at rest (interact.js snapshot:
    p, q in its parent's space), what its limits are from. move(ray)
    follows the pointer; `moved` says whether it went anywhere. */
export function createDrag(o, e, ray, point, base) {
  const parent = o.parent;
  parent?.updateWorldMatrix(true, false);
  o.updateWorldMatrix(true, false);
  const grab = point ? point.clone() : o.getWorldPosition(new Vector3());
  const local = (v) => (parent ? parent.worldToLocal(v.clone()) : v.clone());
  const worldDir = (v) =>
    parent ? v.clone().transformDirection(parent.matrixWorld) : v.clone();
  const plane = new Plane();
  const hit = new Vector3();
  let moved = false;
  if (e.along === 'turn') {
    const axis = AXES[e.axis] || AXES.y;
    // How far it's turned from rest about its axis now, in radians.
    const rel = o.quaternion.clone().multiply(base.q.clone().invert());
    const twist = new Vector3(rel.x, rel.y, rel.z).dot(axis);
    let angle = 2 * Math.atan2(twist, rel.w);
    if (angle > Math.PI) angle -= 2 * Math.PI;
    const from = angle;
    const lo = (Math.min(e.min, e.max) * Math.PI) / 180;
    const hi = (Math.max(e.min, e.max) * Math.PI) / 180;
    // The place it was grabbed by, in its own space: it turns with it,
    // round the circle its pivot and axis draw.
    const held = o.worldToLocal(grab.clone());
    const arm = grab.clone().sub(o.getWorldPosition(new Vector3()));
    const ax = worldDir(axis);
    const reach = arm.sub(ax.multiplyScalar(arm.dot(ax))).lengthSq() || 1e-6;
    const q = new Quaternion();
    const at = new Vector3();
    /** How far from the pointer's ray the grabbed place is at angle `a`
        (and a little for how far that is from where it is, so of two as
        near it keeps to its side). */
    const off = (r, a) => {
      at.copy(held)
        .multiply(o.scale)
        .applyQuaternion(q.setFromAxisAngle(axis, a).multiply(base.q))
        .add(o.position);
      if (parent) parent.localToWorld(at);
      return r.distanceSqToPoint(at) + 0.002 * reach * (a - angle) ** 2;
    };
    return {
      get moved() {
        return moved;
      },
      move(r) {
        parent?.updateWorldMatrix(true, false);
        // The angle that brings the grabbed place nearest the pointer:
        // the best of a few along its way, then nearer.
        let best = angle;
        let least = off(r, angle);
        const steps = 48;
        for (let k = 0; k <= steps; k++) {
          const a = lo + ((hi - lo) * k) / steps;
          const d = off(r, a);
          if (d < least) [best, least] = [a, d];
        }
        for (let step = (hi - lo) / steps / 2; step > 1e-4; step /= 2)
          for (const a of [best - step, best + step]) {
            if (a < lo || a > hi) continue;
            const d = off(r, a);
            if (d < least) [best, least] = [a, d];
          }
        angle = clamp(best, lo, hi);
        o.quaternion.setFromAxisAngle(axis, angle).multiply(base.q);
        moved ||= Math.abs(angle - from) > 1e-4;
      },
    };
  }
  const start = o.position.clone();
  const grabbed = local(grab);
  const i = 'xyz'.indexOf(e.along);
  if (e.along === 'floor') plane.setFromNormalAndCoplanarPoint(UP, grab);
  else if (i < 0)
    plane.setFromNormalAndCoplanarPoint(ray.direction.clone().negate(), grab);
  return {
    get moved() {
      return moved;
    },
    move(r) {
      if (i >= 0) {
        const dir = worldDir(AXES[e.along]);
        hit.copy(grab).addScaledVector(dir, alongLine(r, grab, dir));
      } else if (!r.intersectPlane(plane, hit)) return;
      // Where it'd be, measured from rest, within its limits.
      const off = start.clone().add(local(hit).sub(grabbed)).sub(base.p);
      if (i >= 0) {
        const keep = start.clone().sub(base.p);
        off.setComponent((i + 1) % 3, keep.getComponent((i + 1) % 3));
        off.setComponent((i + 2) % 3, keep.getComponent((i + 2) % 3));
        off.setComponent(i, clamp(off.getComponent(i), e.min, e.max));
      } else {
        if (e.along === 'floor') off.y = start.y - base.p.y;
        const flat =
          e.along === 'floor' ? Math.hypot(off.x, off.z) : off.length();
        if (flat > e.max) {
          const k = e.max / flat;
          off.x *= k;
          off.z *= k;
          if (e.along !== 'floor') off.y *= k;
        }
      }
      o.position.copy(base.p).add(off);
      moved ||= o.position.distanceToSquared(start) > 1e-10;
    },
  };
}

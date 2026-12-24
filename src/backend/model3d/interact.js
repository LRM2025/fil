/* States and interactions played (states.js has what they are): parts
   eased from where they are to a state's place, turn, size, colour,
   opacity and glow, as the pointer hovers, clicks or presses them, a key
   goes down, the wheel scrolls or the scene starts; a part turning toward
   the cursor or the page says a name; and the motions, timelines,
   cameras, links and names told to the page an interaction asks for
   (`hooks`), and physics' own (physicsPlay.js): a part hit, an area walked
   into, a push, back to the start. A timeline an interaction played goes
   back the way it came when it's undone (the pointer leaves, a second
   click, a key let go). Its variables change and what waits on them runs,
   its sounds play, an interaction's conditions pick which of its actions
   run, and a part with a Drag follows the pointer (logic.js, dragPlay.js).
   Everything goes back as it was when it stops. The editor's Preview plays
   it; showState shows one state while it's being edited. */
import { Color, Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { easeAt, eventsOf, signalName, statesOf } from './states.js';
import {
  applySet,
  branchOf,
  changeFires,
  varName,
  varsOf,
  varValue,
} from './logic.js';
import { createDrag } from './dragPlay.js';

const byFid = (root, id) => {
  let hit = null;
  root.traverse((o) => (hit ||= o.userData?.fid === id ? o : null));
  return hit;
};
const materialsIn = (o) => {
  const out = [];
  o.traverse((m) => {
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material])
      if (mat && !out.includes(mat)) out.push(mat);
  });
  return out;
};
const quatOf = (r) =>
  new Quaternion().setFromEuler(new Euler(...r.map(MathUtils.degToRad)));

/** Part `o` as it is: its place, turn and size, whether it shows, and
    each of its materials' colour, opacity and glow. */
export function snapshot(o) {
  return {
    p: o.position.clone(),
    q: o.quaternion.clone(),
    s: o.scale.clone(),
    visible: o.visible,
    mats: materialsIn(o).map((m) => ({
      m,
      color: m.color?.clone(),
      opacity: m.opacity,
      transparent: m.transparent,
      emissive: m.emissive?.clone(),
      glow: m.emissiveIntensity,
    })),
  };
}
/** Puts snapshot `v` back on part `o`. */
export function restore(o, v) {
  o.position.copy(v.p);
  o.quaternion.copy(v.q);
  o.scale.copy(v.s);
  o.visible = v.visible;
  for (const x of v.mats) {
    if (x.color) x.m.color.copy(x.color);
    x.m.opacity = x.opacity;
    x.m.transparent = x.transparent;
    if (x.emissive) x.m.emissive.copy(x.emissive);
    if (x.glow !== undefined) x.m.emissiveIntensity = x.glow;
  }
}
/** Where state `st` (states.js values) puts part `o`, from its base
    snapshot: a snapshot of the same shape. */
function target(base, st) {
  if (!st) return base;
  return {
    p: st.p ? new Vector3(...st.p) : base.p,
    q: st.r ? quatOf(st.r) : base.q,
    s: st.s ? new Vector3(...st.s) : base.s,
    visible: st.visible ?? base.visible,
    mats: base.mats.map((x) => ({
      ...x,
      color: st.color && x.color ? new Color(st.color) : x.color,
      opacity: st.opacity ?? x.opacity,
      transparent:
        st.opacity !== undefined
          ? st.opacity < 1 || x.transparent
          : x.transparent,
      emissive: st.glow && x.emissive ? new Color(st.glow) : x.emissive,
      glow: st.glow ? Math.max(1, x.glow || 0) : x.glow,
    })),
  };
}
/** Part `o` `k` of the way from snapshot `a` to `b`. Visibility turns on
    at the start and off at the end, so a part fades or grows in. */
function blend(o, a, b, k) {
  o.position.lerpVectors(a.p, b.p, k);
  o.quaternion.slerpQuaternions(a.q, b.q, k);
  o.scale.lerpVectors(a.s, b.s, k);
  o.visible = b.visible || (a.visible && k < 1);
  // Colours and opacity don't overshoot (a spring's bounce is in its moves).
  const c = Math.min(1, Math.max(0, k));
  a.mats.forEach((x, i) => {
    const y = b.mats[i];
    if (x.color && y.color) x.m.color.copy(x.color).lerp(y.color, c);
    x.m.opacity = x.opacity + (y.opacity - x.opacity) * c;
    x.m.transparent = y.transparent || x.transparent || x.m.opacity < 1;
    if (x.emissive && y.emissive)
      x.m.emissive.copy(x.emissive).lerp(y.emissive, c);
    if (x.glow !== undefined && y.glow !== undefined)
      x.m.emissiveIntensity = x.glow + (y.glow - x.glow) * c;
  });
}

/** Shows part `id` in its state `sid` (while it's edited); returns what
    puts it back. */
export function showState(root, id, sid) {
  const o = byFid(root, id);
  const st = (statesOf(root)[id] || []).find((s) => s.id === sid);
  if (!o || !st) return () => {};
  const base = snapshot(o);
  restore(o, target(base, st));
  return () => restore(o, base);
}

/** A player for model `root`'s interactions. `hooks`: { clip(name, loop),
    timeline(a, e) (a Play a timeline action, states.js; timeline.js
    timelineAction does it), text(part, mode, e) (an Animate text action:
    textAnim.js play), video(part, mode, e) (a Play a video action:
    videoPlay.js play), particles(part, mode, e) (a Particles action:
    particlePlay.js play), camera(id, seconds), link(url), emit(name, e)
    (a Tell the page action), sound(a, e) (a Play a sound action:
    soundPlay.js play), silence(a, e) (Stop sounds), vars(values, name)
    (the variables as they are: as it starts, and as `name` changes;
    liveText.js set),
    event(e, back) (an interaction set off; `back`: undone by its toggle),
    push(part, dir, speed, e) and restart(part, e) (physics' Push and Back
    to start: part 'player', or none for restart's everything),
    scrollCamera(ids, k, rest) (a scroll's cameras: the view `k` of the way
    down their path, holding `rest` of each stop's share there, shots.js
    viewAlong) }.
    Call tick(seconds) each frame, pointer/key/wheel as they happen (a
    pointer's `ray`, three's Ray in the world, and `point`, where it meets
    the part, for a drag) and trigger(name) when the page says a name;
    stop() puts everything back. */
export function createPlayer(root, hooks = {}) {
  const states = statesOf(root);
  const events = eventsOf(root);
  const base = new Map();
  const partOf = new Map();
  const part = (id) => {
    if (!partOf.has(id)) partOf.set(id, byFid(root, id));
    return partOf.get(id);
  };
  // Every part an interaction moves, as it was.
  for (const id of new Set(
    [
      ...Object.keys(states),
      ...events.flatMap((e) => [
        e.part,
        ...[...e.actions, ...(e.else || [])].map((a) => a.part || e.part),
      ]),
    ].filter(Boolean),
  )) {
    const o = part(id);
    if (o) base.set(id, snapshot(o));
  }
  const stateOf = (id, sid) =>
    sid === 'base'
      ? null
      : (states[id] || []).find((s) => s.id === sid) || null;
  // Where each part is going: { from, to, t, duration, ease, repeat }; and
  // moves waiting for their time (a delay, or the move before them).
  const moving = new Map();
  let waiting = [];
  // The state each part was last sent to (click toggles), and the
  // interactions set off and not yet undone (a toggle with no state).
  const at = new Map();
  const flipped = new Set();
  // The actions each interaction ran last: its own, or (its conditions
  // not holding) its else.
  const ran = new Map();
  let time = 0;
  // The scene's variables, at their start values (logic.js).
  const kinds = new Map(varsOf(root).map((v) => [v.name, v.kind]));
  const values = Object.fromEntries(varsOf(root).map((v) => [v.name, v.start]));
  let depth = 0;
  /** Part `id` on its way to state `sid` now, from where it is. */
  const start = (id, sid, a = {}) => {
    const o = part(id);
    const b = base.get(id);
    if (!o || !b) return;
    moving.set(id, {
      from: snapshot(o),
      to: target(b, stateOf(id, sid)),
      sid,
      t: 0,
      duration: a.duration ?? 0.4,
      ease: a.ease || 'ease',
      repeat: a.repeat || 'once',
    });
  };
  /** Part `id` to state `sid` after `wait` seconds (a new go cancels what
      was waiting for that part). */
  const go = (id, sid, a = {}, wait = a.delay || 0) => {
    if (!part(id) || !base.has(id)) return;
    at.set(id, sid);
    waiting = waiting.filter((w) => w.id !== id);
    if (wait > 0) waiting.push({ id, sid, a, when: time + wait });
    else start(id, sid, a);
  };
  const run = (e, actions = branchOf(e, values)) => {
    hooks.event?.(e, false);
    ran.set(e.id, actions);
    if (!actions.length) return;
    flipped.add(e.id);
    // Moves of one part in one interaction go one after another (pressed
    // down, then springing back); different parts move at once.
    const free = new Map();
    for (const a of actions) {
      if (a.do === 'state') {
        const id = a.part || e.part;
        const after = free.get(id);
        const wait = (after ?? 0) + (a.delay || 0);
        if (after === undefined) go(id, a.state, a, wait);
        else {
          at.set(id, a.state);
          waiting.push({
            id,
            sid: a.state,
            a,
            when: time + wait,
            chained: true,
          });
        }
        free.set(id, wait + (a.duration ?? 0.4));
      } else if (a.do === 'clip') hooks.clip?.(a.name, a.loop);
      else if (a.do === 'timeline') hooks.timeline?.(a, e);
      else if (a.do === 'text') hooks.text?.(a.part || e.part, a.mode, e);
      else if (a.do === 'video') hooks.video?.(a.part || e.part, a.mode, e);
      else if (a.do === 'particles')
        hooks.particles?.(a.part || e.part, a.mode, e);
      else if (a.do === 'camera') hooks.camera?.(a.camera, a.duration);
      else if (a.do === 'link') hooks.link?.(a.url);
      else if (a.do === 'emit') hooks.emit?.(a.name, e);
      else if (a.do === 'sound') hooks.sound?.(a, e);
      else if (a.do === 'silence') hooks.silence?.(a, e);
      else if (a.do === 'set')
        setVar(
          a.variable,
          applySet(a, values[a.variable], kinds.get(a.variable)),
        );
      else if (a.do === 'push')
        hooks.push?.(a.part || e.part, a.dir, a.speed, e);
      else if (a.do === 'restart') hooks.restart?.(a.part || null, e);
      else if (a.do === 'reset')
        for (const id of base.keys()) go(id, 'base', a);
    }
  };
  /** Variable `name` set to `value`; what waits on it changing runs (so
      far: a change setting off changes that go round for ever stops). */
  const setVar = (name, value) => {
    if (!kinds.has(name)) return false;
    const was = values[name];
    const now = varValue(kinds.get(name), value);
    if (now === was) return false;
    values[name] = now;
    hooks.vars?.({ ...values }, name);
    if (depth < 8) {
      depth++;
      try {
        for (const e of on('change').filter(
          (x) => x.variable === name && changeFires(x, was, now),
        ))
          run(e);
      } finally {
        depth--;
      }
    }
    return true;
  };
  /** Each part an event's actions sent somewhere, back to Base (`again`:
      a toggle's second click or key, which the page hears too). */
  const undo = (e, again = false) => {
    if (again) hooks.event?.(e, true);
    flipped.delete(e.id);
    for (const a of ran.get(e.id) || e.actions) {
      if (a.do === 'state') go(a.part || e.part, 'base', a);
      // A timeline it played, back the way it came, from where it is.
      else if (
        a.do === 'timeline' &&
        (a.mode === 'play' || a.mode === 'reverse')
      )
        hooks.timeline?.(
          {
            ...a,
            mode: a.mode === 'play' ? 'reverse' : 'play',
            repeat: 'once',
            count: undefined,
            delay: 0,
            keep: true,
          },
          e,
        );
      // A text it animated, back the other way.
      else if (a.do === 'text')
        hooks.text?.(a.part || e.part, a.mode === 'out' ? 'in' : 'out', e);
      // A video it played, paused; one it paused, played on.
      else if (a.do === 'video' && a.mode !== 'stop')
        hooks.video?.(
          a.part || e.part,
          a.mode === 'play' ? 'pause' : 'play',
          e,
        );
      // Particles it started, stopped; those it stopped or paused, going again.
      else if (a.do === 'particles' && a.mode !== 'clear')
        hooks.particles?.(
          a.part || e.part,
          a.mode === 'play' ? 'stop' : 'play',
          e,
        );
      // A sound it looped, stopped.
      else if (a.do === 'sound' && a.loop)
        hooks.silence?.({ do: 'silence', src: a.src }, e);
    }
  };
  /** Whether toggle `e` is set off now: its first state reached, or (with
      no state) run and not undone. */
  const isOn = (e) => {
    const first = (ran.get(e.id) || e.actions).find((a) => a.do === 'state');
    return first
      ? at.get(first.part || e.part) === first.state
      : flipped.has(e.id);
  };
  const owner = (obj) => {
    // (A variable changing is the scene's, not the pointer's.)
    const ids = new Set(
      events
        .filter((e) => e.on !== 'change')
        .map((e) => e.part)
        .filter(Boolean),
    );
    for (let o = obj; o; o = o.parent)
      if (o.userData?.fid && ids.has(o.userData.fid)) return o.userData.fid;
    return null;
  };
  const on = (kind, id) =>
    events.filter((e) => e.on === kind && (id === undefined || e.part === id));
  let hovered = null;
  let pressed = null;
  let cursor = { x: 0, y: 0 };
  let scroll = 0;
  const scrolls = events.filter((e) => e.on === 'scroll');
  const follows = events
    .filter((e) => e.on === 'follow')
    .map((e) => ({ e, yaw: 0, pitch: 0 }));
  // A part being dragged: { e, drag (dragPlay.js) }.
  let dragging = null;
  // The variables as they start (a text shows them), then Start: as it begins.
  hooks.vars?.({ ...values }, null);
  for (const e of on('start')) run(e);
  return {
    /** Whether part object `obj` (a mesh hit) answers the pointer. */
    wants: (obj) => !!owner(obj),
    /** Whether part object `obj` is one people drag. */
    grabs: (obj) => {
      const id = obj ? owner(obj) : null;
      return !!id && events.some((e) => e.on === 'drag' && e.part === id);
    },
    /** Whether a part is being dragged now. */
    get dragging() {
      return !!dragging;
    },
    /** The pointer: true when it took a part to drag (so the view doesn't turn). */
    pointer({
      type,
      object = null,
      x = cursor.x,
      y = cursor.y,
      ray = null,
      point = null,
    }) {
      cursor = { x, y };
      // Dragging: the part follows, until it's let go.
      if (dragging) {
        if (type === 'move' && ray) dragging.drag.move(ray);
        if (type !== 'up') return type !== 'click';
        const { e, drag } = dragging;
        dragging = null;
        pressed = null;
        for (const p of on('press', e.part)) undo(p);
        if (drag.moved) run(e);
        return true;
      }
      const id = object ? owner(object) : null;
      if (type === 'move' && id !== hovered) {
        if (hovered) for (const e of on('hover', hovered)) undo(e);
        hovered = id;
        if (id) for (const e of on('hover', id)) run(e);
      }
      if (type === 'down' && id) {
        pressed = id;
        const d = ray && events.find((e) => e.on === 'drag' && e.part === id);
        if (d && part(id) && base.has(id)) {
          // It stops where it's going and goes where it's dragged.
          moving.delete(id);
          waiting = waiting.filter((w) => w.id !== id);
          dragging = {
            e: d,
            drag: createDrag(part(id), d, ray, point, base.get(id)),
          };
        }
        for (const e of on('press', id)) run(e);
        if (dragging) return true;
      }
      if (type === 'up') {
        if (pressed) for (const e of on('press', pressed)) undo(e);
        pressed = null;
      }
      if (type === 'click' && id)
        for (const e of on('click', id)) {
          if (e.toggle && isOn(e)) undo(e, true);
          else run(e);
        }
    },
    key({ type, key }) {
      const same = (k) =>
        k.toLowerCase() === String(key).toLowerCase() ||
        (k.toLowerCase() === 'space' && key === ' ');
      for (const e of on('key').filter((x) => same(x.key))) {
        if (type === 'down') {
          if (e.toggle && isOn(e)) undo(e, true);
          else run(e);
        } else if (type === 'up' && e.hold) undo(e);
      }
    },
    /** The wheel: scrolls the scroll interactions; true when it did. */
    wheel(dy) {
      if (!scrolls.length) return false;
      scroll = Math.min(1, Math.max(0, scroll + dy / 1500));
      return true;
    },
    get scroll() {
      return scroll;
    },
    /** The page scrolled to `k` (0–1) at once: a video's sequence. */
    setScroll(k) {
      scroll = Math.min(1, Math.max(0, k));
    },
    /** Part `id` sent to state `sid` ('base' back), as an action would. */
    send(id, sid, a = {}) {
      go(id, sid, a);
    },
    /** The scene's variables as they are now ({ name: value }). */
    get variables() {
      return { ...values };
    },
    /** Variable `name` set to `value` (as a Set a variable action would,
        what waits on it running); whether it changed. */
    setVariable: (name, value) => setVar(varName(name), value),
    /** Physics says part `part` was hit by `other` (null: the floor) at
        `speed` m/s (kind 'collide'), or the player walked into area `part`
        ('area'): the interactions waiting for it run. How many did. */
    physics(kind, part, other = null, speed = 0) {
      const hits = on(kind, part).filter(
        (e) =>
          kind !== 'collide' ||
          ((!e.with || e.with === other) && speed >= (e.speed || 0)),
      );
      for (const e of hits) run(e);
      return hits.length;
    },
    /** The page says `name`: its interactions that wait for it run. How
        many did. */
    trigger(name) {
      const want = signalName(name);
      const hits = want ? on('page').filter((e) => e.name === want) : [];
      for (const e of hits) run(e);
      return hits.length;
    },
    tick(dt) {
      time += dt;
      for (const [id, m] of moving) {
        const o = part(id);
        m.t += dt;
        const t = m.t;
        const k = m.duration > 0 ? t / m.duration : 1;
        if (k < 1) {
          blend(o, m.from, m.to, easeAt(m.ease, k));
          continue;
        }
        blend(o, m.from, m.to, 1);
        // Again from here: back to where it started (yoyo), or from the
        // start again (loop).
        if (m.repeat === 'yoyo')
          moving.set(id, { ...m, from: m.to, to: m.from, t: 0 });
        else if (m.repeat === 'loop') {
          blend(o, m.to, m.from, 1);
          moving.set(id, { ...m, t: 0 });
        } else moving.delete(id);
      }
      // Moves whose time has come start from where the part is then (the
      // move before them has just finished its last frame).
      if (waiting.length) {
        const due = waiting.filter((w) => w.when <= time + 1e-9);
        waiting = waiting.filter((w) => w.when > time + 1e-9);
        for (const w of due.sort((x, y) => x.when - y.when))
          start(w.id, w.sid, w.a);
      }
      // Scroll: each part as far toward its state as the page has scrolled.
      for (const e of scrolls)
        for (const a of e.actions) {
          if (a.do !== 'state') continue;
          const id = a.part || e.part;
          const b = base.get(id);
          const o = part(id);
          if (!b || !o || moving.has(id)) continue;
          blend(o, b, target(b, stateOf(id, a.state)), easeAt(a.ease, scroll));
        }
      // Scroll: the view down its cameras' path, as far as the page has.
      for (const e of scrolls) {
        const cams = e.actions
          .filter((a) => a.do === 'camera')
          .map((a) => a.camera);
        if (cams.length) hooks.scrollCamera?.(cams, scroll, e.rest || 0);
      }
      // Follow: turned toward the cursor, easing there.
      for (const f of follows) {
        const o = part(f.e.part);
        const b = base.get(f.e.part);
        if (!o || !b || moving.has(f.e.part) || dragging?.e.part === f.e.part)
          continue;
        const max = MathUtils.degToRad(f.e.amount);
        const k = 1 - Math.exp(-dt * 8);
        f.yaw += (cursor.x * max - f.yaw) * k;
        f.pitch += (-cursor.y * max * 0.6 - f.pitch) * k;
        o.quaternion
          .copy(b.q)
          .multiply(
            new Quaternion().setFromEuler(new Euler(f.pitch, f.yaw, 0)),
          );
      }
      return time;
    },
    /** Everything back as it was. */
    stop() {
      for (const [id, b] of base) {
        const o = part(id);
        if (o) restore(o, b);
      }
      moving.clear();
      waiting = [];
      dragging = null;
    },
  };
}

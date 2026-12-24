/* Interactions played on their own, for a video (render.js; the Render
   tab's Motion › Interactions, the agent's render_video): each one the
   scene has, set off in turn as a visitor would (the pointer over a part
   and away, a click, a press held, a key, the page scrolled, the cursor
   swept for a part that follows it, the page saying a name the scene
   waits for), or, in a scene with states and no
   interactions, each part's states shown one after another. Steps are
   plain data (sequenceSteps); cuesOf says when each thing happens; and
   createSequence plays them on interact.js's player at any time asked
   (asked for an earlier time, it plays again from the start), so a video
   can be drawn frame by frame. */
import { easeAt, eventsOf, stateOf, statesOf } from './states.js';
import { createPlayer } from './interact.js';
import {
  createTimelines,
  findTimeline,
  timelineAction,
  timelineOf,
} from './timeline.js';

// Before the first step, and after each.
export const LEAD = 0.6;
const GAP = 0.5;
// A step's moves are counted to this long at most (a loop never ends),
// and a timeline it plays to this.
const MOVE_MOST = 3;
const TIMELINE_MOST = 10;
const r2 = (v) => Math.round(v * 100) / 100;

/** How long event `e`'s moves take, one part's after another as the
    player plays them, and the timelines it plays (on model `root`):
    seconds. */
export function chainSeconds(e, root = null) {
  const free = new Map();
  let most = 0;
  let timed = 0;
  for (const a of e.actions || []) {
    if (a.do === 'camera')
      most = Math.max(most, (a.delay || 0) + (a.duration ?? 1));
    if (a.do === 'timeline' && (a.mode === 'play' || a.mode === 'reverse')) {
      const id = root && findTimeline(root, a.timeline);
      const tl = id ? timelineOf(root, id) : null;
      // Once through, there and back, or as many times as it says (forever: once).
      const passes =
        a.repeat === 'once' || !a.repeat
          ? 1
          : a.count
            ? a.repeat === 'yoyo'
              ? 2 * a.count
              : a.count
            : a.repeat === 'yoyo'
              ? 2
              : 1;
      timed = Math.max(timed, (a.delay || 0) + (tl ? tl.length * passes : 0));
    }
    if (a.do !== 'state') continue;
    const id = a.part || e.part;
    const end = (free.get(id) ?? 0) + (a.delay || 0) + (a.duration ?? 0.4);
    free.set(id, end);
    most = Math.max(most, end);
  }
  return Math.max(Math.min(MOVE_MOST, most), Math.min(TIMELINE_MOST, timed));
}

/** When step `s` of a sequence (its start at 0) does what: [{ at, act,
    … }] (enter, leave, click, down, up, keydown, keyup, send, scroll,
    sweep), and how long it lasts. */
function stepCues(s, e, root = null) {
  const move = e ? Math.max(0.3, chainSeconds(e, root)) : 0.6;
  if (s.kind === 'follow')
    return { cues: [{ at: 0, act: 'sweep', seconds: 3 }], seconds: 3 + GAP };
  if (s.kind === 'state')
    return {
      cues: [{ at: 0, act: 'send', part: s.part, state: s.state }],
      seconds: r2(Math.max(1.2, move + 0.8)),
    };
  if (!e) return { cues: [], seconds: 0 };
  switch (e.on) {
    case 'hover': {
      const leave = r2(Math.max(1.2, move + 0.6));
      return {
        cues: [
          { at: 0, act: 'enter', part: e.part },
          { at: leave, act: 'leave' },
        ],
        seconds: r2(leave + move + GAP),
      };
    }
    case 'click': {
      const again = r2(move + 0.8);
      const cues = [{ at: 0, act: 'click', part: e.part }];
      if (e.toggle) cues.push({ at: again, act: 'click', part: e.part });
      return {
        cues,
        seconds: r2((e.toggle ? again + move : move) + GAP + 0.4),
      };
    }
    case 'press': {
      const up = r2(Math.max(0.5, move + 0.3));
      return {
        cues: [
          { at: 0, act: 'down', part: e.part },
          { at: up, act: 'up' },
        ],
        seconds: r2(up + move + GAP),
      };
    }
    case 'key': {
      const cues = [{ at: 0, act: 'keydown', key: e.key }];
      let end = move;
      if (e.hold) {
        const up = r2(Math.max(0.8, move + 0.4));
        cues.push({ at: up, act: 'keyup', key: e.key });
        end = up + move;
      } else {
        cues.push({ at: 0.15, act: 'keyup', key: e.key });
        if (e.toggle) {
          const again = r2(move + 0.8);
          cues.push(
            { at: again, act: 'keydown', key: e.key },
            { at: again + 0.15, act: 'keyup', key: e.key },
          );
          end = again + move;
        }
      }
      return { cues, seconds: r2(end + GAP + 0.4) };
    }
    case 'scroll': {
      // Down and back; down slower past each camera its view goes through.
      const cams = (e.actions || []).filter((a) => a.do === 'camera').length;
      const down = r2(2 + 1.6 * cams);
      const back = r2(1.2 + 0.6 * cams);
      return {
        cues: [
          { at: 0, act: 'scroll', from: 0, to: 1, seconds: down },
          { at: r2(down + 0.4), act: 'scroll', from: 1, to: 0, seconds: back },
        ],
        seconds: r2(down + 0.4 + back + GAP),
      };
    }
    case 'page':
      return {
        cues: [{ at: 0, act: 'trigger', name: e.name }],
        seconds: r2(move + 0.8 + GAP),
      };
    default:
      return { cues: [], seconds: 0 };
  }
}

/** The steps model `root`'s interactions play in, in order: [{ id, kind
    ('event', 'follow' or 'state'), event, part, state, seconds }]. Start
    interactions play throughout and aren't steps; a part that follows the
    cursor is one sweep for them all. With no interactions, each part's
    states in turn and then Base. */
export function sequenceSteps(root) {
  const events = eventsOf(root);
  const steps = [];
  for (const e of events) {
    if (e.on === 'start') continue;
    if (e.on === 'follow') {
      if (!steps.some((s) => s.kind === 'follow'))
        steps.push({
          id: 'follow',
          kind: 'follow',
          seconds: stepCues({ kind: 'follow' }).seconds,
        });
      continue;
    }
    const { seconds } = stepCues({ kind: 'event' }, e, root);
    if (seconds > 0)
      steps.push({ id: e.id, kind: 'event', event: e.id, seconds });
  }
  if (!steps.length)
    for (const [part, list] of Object.entries(statesOf(root))) {
      if (!list.length) continue;
      for (const st of list)
        steps.push({
          id: `${part}:${st.id}`,
          kind: 'state',
          part,
          state: st.id,
          seconds: stepCues({ kind: 'state', part, state: st.id }).seconds,
        });
      steps.push({
        id: `${part}:base`,
        kind: 'state',
        part,
        state: 'base',
        seconds: stepCues({ kind: 'state', part, state: 'base' }).seconds,
      });
    }
  return steps;
}

/** How long steps `steps` play: seconds (a scene that only starts things
    plays four). */
export const sequenceSeconds = (steps) =>
  r2(steps.length ? LEAD + steps.reduce((n, s) => n + s.seconds, 0) : 4);

/** Every cue of steps `steps` on model `root`, at its time from the start,
    in order. */
export function cuesOf(root, steps) {
  const byId = new Map(eventsOf(root).map((e) => [e.id, e]));
  const out = [];
  let t = LEAD;
  for (const s of steps) {
    const { cues } = stepCues(
      s,
      s.kind === 'event' ? byId.get(s.event) : null,
      root,
    );
    for (const c of cues) out.push({ ...c, at: r2(t + c.at) });
    t += s.seconds;
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Step `s` in words, for the Render tab ("Hover · Button"). `nameOf`
    names a part by its id. */
export function stepWords(root, s, nameOf = (id) => id) {
  if (s.kind === 'follow') return 'The cursor moves across';
  if (s.kind === 'state')
    return `${nameOf(s.part)} → ${s.state === 'base' ? 'Base' : stateOf(root, s.part, s.state)?.name || 'a state'}`;
  const e = eventsOf(root).find((x) => x.id === s.event);
  if (!e) return 'An interaction';
  if (e.on === 'key') return `${e.hold ? 'Hold' : 'Press'} ${e.key}`;
  if (e.on === 'scroll') return 'Scroll down and back';
  if (e.on === 'page') return `The page says ${e.name}`;
  return `${{ hover: 'Hover', click: 'Click', press: 'Press' }[e.on] || 'On'} · ${nameOf(e.part)}`;
}

/** Steps `steps` played on model `root`: { seconds, at(t), stop() }. at(t)
    puts every part where the interactions have it `t` seconds in (asked
    for an earlier time, it plays again from the start). `hooks` as
    createPlayer's, each given the time it happens too (clip(name, loop,
    t), camera(id, seconds, t), text(part, mode, t), video(part, mode,
    t), particles(part, mode, t), vars(values, t): the variables as
    they are, logic.js), reset() when it
    starts again, and
    `timelines`: createTimeline's hooks for the timelines its interactions
    play (each from its start again when it begins). */
export function createSequence(root, steps, hooks = {}) {
  const cues = cuesOf(root, steps);
  const seconds = sequenceSeconds(steps);
  const parts = new Map();
  const part = (id) => {
    if (!parts.has(id)) {
      let hit = null;
      root.traverse((o) => (hit ||= o.userData?.fid === id ? o : null));
      parts.set(id, hit);
    }
    return parts.get(id);
  };
  let player = null,
    timelines = new Map(),
    now = 0,
    next = 0,
    going = [];
  const begin = () => {
    player?.stop();
    for (const t of timelines.values()) t.stop();
    hooks.reset?.();
    now = 0;
    next = 0;
    going = [];
    timelines = createTimelines(root, hooks.timelines || {});
    player = createPlayer(root, {
      clip: (name, loop) => hooks.clip?.(name, loop, now),
      timeline: (a) => timelineAction(timelines, a, root),
      text: (part, mode) => hooks.text?.(part, mode, now),
      video: (part, mode) => hooks.video?.(part, mode, now),
      particles: (part, mode) => hooks.particles?.(part, mode, now),
      camera: (id, s) => hooks.camera?.(id, s, now),
      scrollCamera: (ids, k, rest) => hooks.scrollCamera?.(ids, k, now, rest),
      vars: (values) => hooks.vars?.(values, now),
    });
  };
  const fire = (c) => {
    if (c.act === 'enter')
      player.pointer({ type: 'move', object: part(c.part) });
    else if (c.act === 'leave') player.pointer({ type: 'move', object: null });
    else if (c.act === 'click')
      player.pointer({ type: 'click', object: part(c.part) });
    else if (c.act === 'down')
      player.pointer({ type: 'down', object: part(c.part) });
    else if (c.act === 'up') player.pointer({ type: 'up' });
    else if (c.act === 'keydown') player.key({ type: 'down', key: c.key });
    else if (c.act === 'keyup') player.key({ type: 'up', key: c.key });
    else if (c.act === 'send')
      player.send(c.part, c.state, { duration: 0.6, ease: 'ease' });
    else if (c.act === 'trigger') player.trigger(c.name);
    else if (c.act === 'scroll' || c.act === 'sweep') going.push(c);
  };
  // What goes on over time: the page scrolled, the cursor swept.
  const drive = () => {
    for (const c of going) {
      const k = Math.min(1, Math.max(0, (now - c.at) / c.seconds));
      if (c.act === 'scroll')
        player.setScroll(c.from + (c.to - c.from) * easeAt('ease', k));
      else
        player.pointer({
          type: 'move',
          object: null,
          x: Math.sin(k * Math.PI * 2) * 0.9,
          y: Math.sin(k * Math.PI) * -0.3,
        });
    }
    going = going.filter((c) => now < c.at + c.seconds);
  };
  begin();
  return {
    seconds,
    at(t) {
      if (t < now - 1e-6) begin();
      while (now < t - 1e-9) {
        while (next < cues.length && cues[next].at <= now + 1e-9)
          fire(cues[next++]);
        drive();
        const dt = Math.min(1 / 60, t - now);
        for (const x of timelines.values()) x.tick(dt);
        player.tick(dt);
        now += dt;
      }
      while (next < cues.length && cues[next].at <= now + 1e-9)
        fire(cues[next++]);
      drive();
      player.tick(0);
    },
    stop() {
      player?.stop();
      player = null;
      for (const x of timelines.values()) x.stop();
      timelines = new Map();
    },
  };
}

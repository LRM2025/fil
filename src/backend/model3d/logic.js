/* Logic in interactions (pure: the server checks the agent's with it;
   interact.js plays it): the scene's variables, sounds, conditions and
   dragging, as Spline's and ProtoPie's are.

   fil.vars: [{ name, kind: 'number' | 'text' | 'bool', start }]: values
   the scene keeps as it plays (a score, a name, whether a lid is open),
   each at its start value as the scene opens, wherever it plays. A text
   part shows one where its words say {score} (liveText.js), its letters
   kept for it (fil.liveTexts, shapes.js liveTextData).

   Actions: { do: 'set', variable, how: 'set' | 'add' | 'subtract' |
   'toggle', value } changes a variable; { do: 'sound', src, name,
   duration, volume, loop, from } plays a sound (a library file,
   facet:asset/<id>, a copy shipped beside the model where it's exported;
   `from`: a part it's heard from, nearer or further as the view moves, else
   everywhere); { do: 'silence', src } stops that sound, or (no src) every
   sound.

   Events: { on: 'change', variable, test: 'any' | 'to' | 'above' |
   'below', value } runs as a variable changes (at all, to a value, past
   one); { on: 'drag', part, along: 'floor' | 'x' | 'y' | 'z' | 'view' |
   'turn', axis, min, max } lets people drag the part: along the floor,
   one of its axes or the screen, `min` to `max` metres from where it
   starts (the floor's and the screen's: `max` all round), or turning
   about its pivot on `axis`, `min` to `max` degrees; its actions run as
   it's let go.

   Any interaction: `if` [{ variable, op, value }] (several joined by
   `join`, 'and' or 'or') says when its actions run, and `else` the
   actions that run instead when it doesn't hold. */

export const VAR_KINDS = { number: 'Number', text: 'Text', bool: 'Yes or no' };
/** How a Set a variable action changes it. */
export const SET_HOWS = {
  set: 'Set to',
  add: 'Add',
  subtract: 'Subtract',
  toggle: 'Flip',
};
/** When A variable changes runs. */
export const CHANGE_TESTS = {
  any: 'Changes',
  to: 'Becomes',
  above: 'Goes above',
  below: 'Goes below',
};
export const IF_OPS = {
  '=': 'is',
  '!=': 'isn’t',
  '>': 'is above',
  '<': 'is below',
  '>=': 'is at least',
  '<=': 'is at most',
};
export const IF_JOINS = { and: 'All', or: 'Any' };
/** Where a part is dragged. */
export const DRAG_ALONG = {
  floor: 'The floor',
  x: 'Left and right',
  y: 'Up and down',
  z: 'Front and back',
  view: 'The screen',
  turn: 'Turning',
};
/** What a turning part turns about (its parent's axes, at its pivot). */
export const DRAG_AXES = {
  x: 'x, like a lid',
  y: 'y, like a door',
  z: 'z, like a dial',
};
export const VARS_MOST = 20;
export const IFS_MOST = 4;
// Sound files a scene plays (each a copy that goes with every download).
export const SOUNDS_MOST = 16;
export const SOUND_BYTES_MOST = 20 * 1024 * 1024;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi, d) =>
  finite(Number(v)) && v !== null && v !== ''
    ? Math.min(hi, Math.max(lo, Number(v)))
    : d;
const r3 = (v) => Math.round(v * 1000) / 1000;
const words = (v, n) =>
  typeof v === 'string' && v.trim()
    ? v.trim().replace(/\s+/g, ' ').slice(0, n)
    : undefined;
const pruned = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A variable's name as the scene keeps it and a text writes it
    ("High score" → high_score), or '' for none. */
export const varName = (v) =>
  typeof v === 'string'
    ? v
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^[_\d]+|_+$/g, '')
        .slice(0, 30)
    : '';

const yes = (v) =>
  v === true ||
  v === 1 ||
  (typeof v === 'string' && /^(true|yes|on|1)$/i.test(v.trim()));
/** `v` as a value of a variable of kind `kind`. */
export function varValue(kind, v) {
  if (kind === 'bool') return yes(v);
  if (kind === 'text')
    return v === undefined || v === null
      ? ''
      : typeof v === 'boolean'
        ? v
          ? 'Yes'
          : 'No'
        : String(v).slice(0, 200);
  const n = typeof v === 'boolean' ? Number(v) : Number(v);
  return Number.isFinite(n)
    ? Math.min(1e9, Math.max(-1e9, Math.round(n * 1e6) / 1e6))
    : 0;
}
/** A value as given (a number, yes or no, or words), else undefined. */
export function plainValue(v) {
  if (typeof v === 'boolean') return v;
  if (finite(v)) return Math.min(1e9, Math.max(-1e9, v));
  if (typeof v === 'string') return v.slice(0, 200);
  return undefined;
}

/** A variable as kept, or null. */
export function normalVar(raw) {
  const name = varName(raw?.name);
  if (!name) return null;
  const kind = Object.hasOwn(VAR_KINDS, raw.kind)
    ? raw.kind
    : typeof raw.start === 'boolean'
      ? 'bool'
      : typeof raw.start === 'string' && !finite(Number(raw.start))
        ? 'text'
        : 'number';
  return { name, kind, start: varValue(kind, raw.start) };
}
/** A scene's variables (fil.vars) as kept: each name once. */
export function normalVars(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const v = normalVar(raw);
    if (v && !out.some((x) => x.name === v.name) && out.length < VARS_MOST)
      out.push(v);
  }
  return out;
}
/** Model `root`'s variables. */
export const varsOf = (root) => normalVars(root?.userData?.fil?.vars);

/** A sound's address as kept: a library file, a web address, a blob, or
    (its code) one beside the page ('./sounds/click.mp3'); null for
    anything else. */
export function soundSrc(src) {
  const s = String(src || '').trim();
  const m = /^facet:asset\/(.+)$/.exec(s);
  if (m) return UUID.test(m[1]) ? `facet:asset/${m[1].toLowerCase()}` : null;
  if (!s || s.length > 2000 || /[\s"'<>]/.test(s)) return null;
  if (/^(https?:\/\/|blob:)/i.test(s)) return s;
  return /^[a-z][\w+.-]*:/i.test(s) ? null : s;
}
/** The library file sound `src` is (its id), or null. */
export const soundAsset = (src) =>
  /^facet:asset\/([0-9a-f-]{36})$/i
    .exec(String(src || ''))?.[1]
    ?.toLowerCase() || null;

/** A Set a variable, Play a sound or Stop sounds action as kept, or null
    (undefined: not one of these). */
export function logicAction(a) {
  if (a.do === 'set') {
    const variable = varName(a.variable);
    if (!variable) return null;
    const how = Object.hasOwn(SET_HOWS, a.how) ? a.how : 'set';
    // (Adding nothing adds one.)
    const value = plainValue(a.value);
    return pruned({
      do: 'set',
      variable,
      how,
      value:
        how === 'toggle'
          ? undefined
          : how !== 'set' && (value === undefined || value === '')
            ? 1
            : value,
    });
  }
  if (a.do === 'sound') {
    const src = soundSrc(a.src);
    if (!src) return null;
    const volume = clamp(a.volume, 0, 1, 1);
    return pruned({
      do: 'sound',
      src,
      name: words(a.name, 120) || 'Sound',
      duration:
        clamp(a.duration, 0, 3600, 0) > 0
          ? r3(clamp(a.duration, 0, 3600, 0))
          : undefined,
      volume: volume < 1 ? r3(volume) : undefined,
      loop: a.loop ? true : undefined,
      from:
        typeof a.from === 'string' && a.from ? a.from.slice(0, 40) : undefined,
    });
  }
  if (a.do === 'silence')
    return pruned({ do: 'silence', src: soundSrc(a.src) || undefined });
  return undefined;
}

const OP_WORDS = {
  '==': '=',
  '===': '=',
  is: '=',
  '≠': '!=',
  '<>': '!=',
  not: '!=',
  '≥': '>=',
  '=>': '>=',
  '≤': '<=',
  '=<': '<=',
  above: '>',
  below: '<',
};
/** Conditions as kept: [{ variable, op, value }]. */
export function normalIfs(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => {
      const variable = varName(c?.variable);
      if (!variable) return null;
      const op = Object.hasOwn(IF_OPS, c.op)
        ? c.op
        : OP_WORDS[
            String(c.op || '')
              .trim()
              .toLowerCase()
          ] || '=';
      return { variable, op, value: plainValue(c.value) ?? 0 };
    })
    .filter(Boolean)
    .slice(0, IFS_MOST);
}

/** What an interaction keeps for its logic: its conditions (if, join),
    and A variable changes' or Drag's own settings; null when it can't
    be (a change of no variable). Its else actions are states.js's. */
export function logicEvent(e) {
  const out = {};
  if (e.on === 'change') {
    out.variable = varName(e.variable);
    if (!out.variable) return null;
    out.test = Object.hasOwn(CHANGE_TESTS, e.test) ? e.test : 'any';
    if (out.test !== 'any') out.value = plainValue(e.value) ?? 0;
  }
  if (e.on === 'drag') {
    out.along = Object.hasOwn(DRAG_ALONG, e.along) ? e.along : 'floor';
    if (out.along === 'turn') {
      out.axis = Object.hasOwn(DRAG_AXES, e.axis) ? e.axis : 'y';
      out.min = Math.round(clamp(e.min, -3600, 3600, -90) * 10) / 10;
      out.max = Math.round(clamp(e.max, -3600, 3600, 90) * 10) / 10;
    } else if (out.along === 'floor' || out.along === 'view')
      out.max = r3(clamp(e.max, 0, 1e4, 1));
    else {
      out.min = r3(clamp(e.min, -1e4, 1e4, -1));
      out.max = r3(clamp(e.max, -1e4, 1e4, 1));
    }
    if (out.min !== undefined && out.min > out.max)
      [out.min, out.max] = [out.max, out.min];
  }
  const ifs = normalIfs(e.if);
  if (ifs.length) {
    out.if = ifs;
    if (ifs.length > 1 && e.join === 'or') out.join = 'or';
  }
  return out;
}

/** Whether `a` compared with `b` by `op` holds: numbers as numbers, yes
    or no as yes or no, words as words (any case). */
export function compare(a, op, b) {
  let x = a;
  let y = b;
  if (
    typeof a === 'boolean' ||
    (typeof b === 'boolean' && typeof a !== 'number')
  ) {
    x = yes(a) ? 1 : 0;
    y = yes(b) ? 1 : 0;
  } else if (
    typeof a === 'string' &&
    !(a.trim() !== '' && finite(Number(a)) && finite(Number(b)))
  ) {
    x = a.trim().toLowerCase();
    y = String(b ?? '')
      .trim()
      .toLowerCase();
  } else {
    x = Number(a);
    y = Number(b);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return op === '!=';
  }
  switch (op) {
    case '!=':
      return x !== y;
    case '>':
      return x > y;
    case '<':
      return x < y;
    case '>=':
      return x >= y;
    case '<=':
      return x <= y;
    default:
      return x === y;
  }
}
/** Whether interaction `e`'s conditions hold for variables `values`
    ({ name: value }): every one (and), or any (or); none always do. A
    variable the scene hasn't got holds none. */
export function conditionHolds(e, values = {}) {
  const ifs = e?.if || [];
  if (!ifs.length) return true;
  const one = (c) =>
    Object.hasOwn(values, c.variable) &&
    compare(values[c.variable], c.op, c.value);
  return e.join === 'or' ? ifs.some(one) : ifs.every(one);
}
/** The actions interaction `e` runs now: its own when its conditions
    hold, else its else actions. */
export const branchOf = (e, values) =>
  conditionHolds(e, values) ? e.actions || [] : e.else || [];

/** What Set a variable action `a` makes a variable of kind `kind` that is
    `now`. */
export function applySet(a, now, kind = 'number') {
  const v = a.value;
  if (a.how === 'toggle')
    return kind === 'bool'
      ? !yes(now)
      : kind === 'number'
        ? Number(now)
          ? 0
          : 1
        : now;
  if (a.how === 'add' || a.how === 'subtract') {
    if (kind === 'text')
      return a.how === 'add' ? varValue('text', `${now ?? ''}${v ?? ''}`) : now;
    if (kind === 'bool') return a.how === 'add';
    const n = Number(v ?? 1);
    return varValue(
      'number',
      (Number(now) || 0) +
        (a.how === 'add' ? 1 : -1) * (Number.isFinite(n) ? n : 1),
    );
  }
  return varValue(kind, v);
}
/** Whether A variable changes `e` runs as its variable goes from `was`
    to `now`: any change; to its value (from another); or past it, above
    or below (from not). */
export function changeFires(e, was, now) {
  if (was === now) return false;
  if (e.test === 'to')
    return compare(now, '=', e.value) && !compare(was, '=', e.value);
  if (e.test === 'above')
    return compare(now, '>', e.value) && !compare(was, '>', e.value);
  if (e.test === 'below')
    return compare(now, '<', e.value) && !compare(was, '<', e.value);
  return true;
}

/** Value `v` as a text shows it: whole numbers whole, others to two
    places, yes or no. */
export function shownValue(v) {
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (finite(v))
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
  return String(v ?? '');
}
const PLACE = /\{\s*([A-Za-z_][\w ]{0,40}?)\s*\}/g;
/** The variables words `text` shows ({score}), by name. */
export const varsIn = (text) => [
  ...new Set(
    [...String(text || '').matchAll(PLACE)]
      .map((m) => varName(m[1]))
      .filter(Boolean),
  ),
];
/** Words `text` with each {name} the value of that variable in `values`;
    a name the scene hasn't got stays as it is. */
export const textWithVars = (text, values = {}) =>
  String(text || '').replace(PLACE, (all, n) =>
    Object.hasOwn(values, varName(n)) ? shownValue(values[varName(n)]) : all,
  );

/** Words `text` with variable `from` shown as `to` ({score} → {points}). */
export const renameVarIn = (text, from, to) =>
  String(text || '').replace(PLACE, (all, n) =>
    varName(n) === from ? `{${to}}` : all,
  );
/** Every sound interactions `events` play or stop, once each (their addresses),
    for its code to take along. */
export function soundsOf(events = []) {
  const out = [];
  for (const e of events)
    for (const a of [...(e.actions || []), ...(e.else || [])])
      if (a.do === 'sound' && a.src && !out.includes(a.src)) out.push(a.src);
  return out;
}
/** Each sound's name in `events` by its address. */
export function soundNames(events = []) {
  const out = {};
  for (const e of events)
    for (const a of [...(e.actions || []), ...(e.else || [])])
      if (a.do === 'sound' && a.src && !out[a.src])
        out[a.src] = a.name || 'a sound';
  return out;
}
/** Every action of `events` (theirs and their else's) mapped by `fn`. */
export const mapActions = (events, fn) =>
  events.map((e) => ({
    ...e,
    actions: (e.actions || []).map((a) => fn(a, e)),
    ...(e.else ? { else: e.else.map((a) => fn(a, e)) } : {}),
  }));

const n2 = (v) =>
  finite(v) ? String(Math.round(v * 1000) / 1000) : shownValue(v);
/** A Set a variable, Play a sound or Stop sounds action in words, or
    undefined (another action). */
export function logicActionWords(a, nameOf = (id) => id, names = {}) {
  if (a.do === 'set') {
    if (a.how === 'toggle') return `flips ${a.variable}`;
    if (a.how === 'add') return `adds ${n2(a.value ?? 1)} to ${a.variable}`;
    if (a.how === 'subtract')
      return `subtracts ${n2(a.value ?? 1)} from ${a.variable}`;
    return `sets ${a.variable} to ${a.value === undefined ? 'its start' : JSON.stringify(a.value)}`;
  }
  if (a.do === 'sound')
    return `plays the sound ${a.name}${a.duration ? ` (${a.duration} s)` : ''}${a.loop ? ', looping' : ''}${a.volume !== undefined && a.volume < 1 ? ` at ${Math.round(a.volume * 100)}%` : ''}${a.from ? `, heard from ${nameOf(a.from)}` : ''}`;
  if (a.do === 'silence')
    return a.src
      ? `stops the sound ${names[a.src] || 'it played'}`
      : 'stops every sound';
  return undefined;
}
const VALUE_WORDS = (v) =>
  typeof v === 'string' ? JSON.stringify(v) : shownValue(v).toLowerCase();
/** When A variable changes or Drag runs, in words, or undefined. */
export function logicWhenWords(e) {
  if (e.on === 'change')
    return e.test === 'any' || !e.test
      ? `${e.variable} changes`
      : `${e.variable} ${{ to: 'becomes', above: 'goes above', below: 'goes below' }[e.test]} ${VALUE_WORDS(e.value)}`;
  if (e.on === 'drag')
    return e.along === 'turn'
      ? `dragged, turning about ${e.axis} from ${e.min}° to ${e.max}° (on letting go)`
      : `dragged along ${e.along === 'floor' ? 'the floor' : e.along === 'view' ? 'the screen' : `its ${e.along} axis`}, ${e.min !== undefined ? `${e.min} to ${e.max} m from where it starts` : `up to ${e.max} m from where it starts`} (on letting go)`;
  return undefined;
}
/** What the agent is told variables, sounds, conditions and dragging are
    (server/model3dChat.js). */
export function logicRules() {
  return [
    `Variables, sounds, conditions and dragging, free, as in Spline or ProtoPie. {"op":"variable","name":"score","kind":"${Object.keys(VAR_KINDS).join('|')}","start":0} adds one of the scene's variables (up to ${VARS_MOST}), or changes its kind or start ("rename":"points" renames it, what uses it following; "delete":true takes it away with what set it, waited on it or asked about it). The scene lists them (variables: name, kind, start, the texts showing them). A text part shows one where its words say {score} ("Score: {score}" in add_shape text or set_shape text): the editor shows its words as written, and Preview, its page and its code show the value, its letters made again as it changes. Add a variable before what uses it, in the same reply.`,
    `Their actions: {"do":"set","variable":"score","how":"${Object.keys(SET_HOWS).join('|')}","value":1} changes one (add to a text adds to its end; toggle flips yes or no); {"do":"sound","file":"<a name in librarySounds>","volume":0.8,"loop":false,"from":"p3"} plays a sound, file one of librarySounds (this canvas's first: Fil's sound effects and music; with none, say so, and that they can make one on the canvas or pick one from their computer in the action), from: heard from that part, louder near it (else everywhere), loop for a hum or music, up to ${SOUNDS_MOST} sounds a scene; a background sound is a start interaction playing a looping sound: on its page it comes in with the first tap or click, as browsers ask, and the page has a mute button; {"do":"silence","file":"<a sound's name>"} stops that sound, and without file every sound.`,
    `Their events: {"on":"change","variable":"score","test":"${Object.keys(CHANGE_TESTS).join('|')}","value":5,"part":"p3"} runs as a variable changes (at all; to 5 from something else; past 5 going up, or down), part the part it's about (it shows under it in Part › Interactions; without part it's the scene's own, shown with nothing picked, and under each part it acts on); {"on":"drag","part":"p3","along":"${Object.keys(DRAG_ALONG).join('|')}","axis":"x|y|z","min":-110,"max":0} lets people drag a part, on its page and in Preview: along the floor, its parent's x, y or z axis or the screen, min to max metres from where it starts (floor and view: max all round), or (turn) turning about its pivot on axis, like a lid (x), a door (y) or a dial (z), min to max degrees from rest (set_pivot it to its hinge first, in the same reply; a closed lid opens upward with negative degrees about x); its actions run as it's let go, and it may have none.`,
    `Any interaction takes "if":[{"variable":"score","op":"${Object.keys(IF_OPS).join('|')}","value":5}] with "join":"and|or": its actions run only when that holds, and "else":[…actions] run instead when it doesn't ("if":null takes them off). A click counter that wins at 5: a number score; a click adding 1 to score with a click sound; and a change of score to 5 playing a win sound and going to a state (or one click with "if" score >= 4: the win, "else": the click sound). It all plays in Preview, on its page and in its code (Copy HTML, React, Framer); use it for games, counters, quizzes, configurators, switches that remember and sound on clicks.`,
  ].join('\n');
}
/** Interaction `e`'s conditions in words (" only if score is at least
    10 and lid is yes"), or ''. */
export function ifWords(e) {
  if (!e?.if?.length) return '';
  return ` only if ${e.if.map((c) => `${c.variable} ${IF_OPS[c.op]} ${VALUE_WORDS(c.value)}`).join(e.join === 'or' ? ' or ' : ' and ')}`;
}

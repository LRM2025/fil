/* A 3D scene as code (Export › Code; pure): the model and three.js code that
   plays it on any site, its look, cameras, motions and every interaction
   included, from the source of filScene.js and the eleven files it imports, as
   they are in Fil.

   - scene data: its look, cameras, states, interactions, scene timeline
     and motion roles
     as a module of their own (<name>.scene.js), to read and change, its
     parts named beside their ids; the model file keeps none of it
   - Copy HTML: one page, three.js from a CDN by an import map, the
     runtime bundled into its script (each file in a function of its own)
   - Copy React: one component file, the runtime bundled the same way
   - Copy for Framer: a Framer code component with property controls, the
     runtime bundled the same way, three.js from a CDN by address
   - Copy prompt: for any AI agent in any three.js project: what the scene
     is and does, how to add it, and every file in full
   - Download: an HTML folder or a React app (Vite), the runtime's files
     and the model in it, to run as it is
   The model goes beside the code, downloaded. */

import {
  BACKDROPS,
  EFFECTS,
  LIGHTINGS,
  normalLook,
  photoFile,
  SHADES,
} from './look.js';
import {
  bgShaderLabel,
  normalShaders,
  partShaderLabel,
} from './shaderKinds.js';
import { LAYER_KINDS, normalStacks } from './layerKinds.js';
import { normalVideos } from './videoKinds.js';
import { normalParticles } from './particleKinds.js';
import {
  hasPhysics,
  normalPhysics,
  physicsActionWords,
  physicsWhen,
} from './physicsKinds.js';
import { normalWebs } from './webKinds.js';
import { rolesOf } from './motion.js';
import { pageSignals } from './states.js';
import {
  ifWords,
  logicActionWords,
  logicWhenWords,
  mapActions,
  normalVars,
  soundNames,
  soundsOf,
} from './logic.js';

export const RUNTIME_ENTRY = 'filScene.js';
// The three.js the runtime is written for (Fil's own).
export const THREE_VERSION = '0.172.0';
export const IMPORT_MAP = {
  imports: {
    three: `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build/three.module.js`,
    'three/addons/': `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/examples/jsm/`,
  },
};
export const CODE_KINDS = {
  prompt: 'Prompt',
  html: 'HTML',
  react: 'React',
  r3f: 'React Three Fiber',
  framer: 'Framer component',
};
/** Where three's module `from` ('three', 'three/addons/…') is on jsDelivr
    as an ES module, its addons importing that same three by address: for
    code with no import map (a Framer code component). */
export function threeModule(from) {
  const base = `https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/`;
  if (from === 'three') return `${base}+esm`;
  const m = /^three\/(?:addons|examples\/jsm)\/(.+)$/.exec(from);
  if (!m) throw new Error(`The runtime imports ${from}, which has no address.`);
  return `${base}examples/jsm/${m[1]}/+esm`;
}
const REACT = { react: '^18.3.1', 'react-dom': '^18.3.1' };
const VITE = { '@vitejs/plugin-react': '^6.1.1', vite: '^8.3.2' };

/** `name` as a file's name ("Ashen Knight" → ashen-knight). */
export function slugOf(name) {
  return (
    String(name || '')
      .replace(/\.glb$/i, '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'scene'
  );
}

/** `name` as a component's ("Ashen Knight" → AshenKnightScene). */
export function componentOf(name) {
  const words = String(name || '')
    .replace(/\.glb$/i, '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1));
  const n = words.join('') || 'Model';
  return /^\d/.test(n)
    ? `Model${n}Scene`
    : `${n}${/scene$/i.test(n) ? '' : 'Scene'}`;
}

const IMPORT = /^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?[ \t]*\r?\n?/gm;
const EXPORT =
  /^export\s+((?:async\s+)?(?:function\*?|const|let|class)\s+)([A-Za-z_$][\w$]*)/gm;
const specs = (list) =>
  list
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [name, as] = s.split(/\s+as\s+/);
      return { name: name.trim(), as: (as || name).trim() };
    });

/** The files `file` imports from beside it ('./x.js' → 'x.js'). */
export function localImports(src) {
  return [...src.matchAll(IMPORT)]
    .map((m) => m[2])
    .filter((p) => p.startsWith('./'))
    .map((p) => p.slice(2));
}

/** The runtime's files in the order they run: each after those it imports. */
export function runtimeOrder(sources, entry = RUNTIME_ENTRY) {
  const out = [];
  const visit = (f, path = []) => {
    if (out.includes(f)) return;
    if (path.includes(f))
      throw new Error(`${f} imports itself through ${path.join(' → ')}.`);
    if (typeof sources[f] !== 'string')
      throw new Error(`The runtime's ${f} is missing.`);
    for (const g of localImports(sources[f])) visit(g, [...path, f]);
    out.push(f);
  };
  visit(entry);
  return out;
}

const scopeOf = (f) => '$' + f.replace(/\.js$/, '').replace(/[^\w$]/g, '_');

/** The runtime as one script: three's imports once at the top (`head`),
    then each file in a function of its own, in the order they run,
    handing on what it exports (`body`), ending with `take` from `entry`
    (mountScene). Its files are as they are in Fil but for their import and
    export words. */
export function bundleRuntime(
  sources,
  entry = RUNTIME_ENTRY,
  take = ['mountScene'],
) {
  const order = runtimeOrder(sources, entry);
  const outside = new Map();
  const parts = [];
  for (const f of order) {
    const src = sources[f];
    const inside = [];
    const exported = [];
    let body = src.replace(IMPORT, (_, list, from) => {
      if (from.startsWith('./')) {
        inside.push(
          `const { ${specs(list)
            .map((s) => (s.as === s.name ? s.name : `${s.name}: ${s.as}`))
            .join(', ')} } = ${scopeOf(from.slice(2))};`,
        );
        return '';
      }
      if (!outside.has(from)) outside.set(from, new Map());
      for (const s of specs(list)) {
        const was = outside.get(from).get(s.as);
        if (was && was !== s.name)
          throw new Error(`${s.as} is imported as two things.`);
        outside.get(from).set(s.as, s.name);
      }
      return '';
    });
    body = body.replace(EXPORT, (_, kind, name) => {
      exported.push(name);
      return kind + name;
    });
    if (/^export\b/m.test(body) || /^import\b/m.test(body))
      throw new Error(
        `${f} imports or exports in a way the bundle doesn't read.`,
      );
    parts.push(
      `// ── ${f} ──\nconst ${scopeOf(f)} = (() => {\n${inside.join('\n')}${inside.length ? '\n' : ''}${body.trimEnd()}\n\nreturn { ${exported.join(', ')} };\n})();`,
    );
  }
  const head = [...outside]
    .map(
      ([from, names]) =>
        `import { ${[...names].map(([as, name]) => (as === name ? name : `${name} as ${as}`)).join(', ')} } from '${from}';`,
    )
    .join('\n');
  return {
    head,
    body: `${parts.join('\n\n')}\n\nconst { ${take.join(', ')} } = ${scopeOf(entry)};`,
    order,
  };
}

/* The scene's data. */

const cleanCamera = (c) => {
  const { dof, ...rest } = c || {};
  return dof && (dof.blur || dof.focus) ? { ...rest, dof } : rest;
};

/** Model file extras `fil` as the code keeps them: its look, cameras,
    states, interactions, parts' shaders, texts' animations, parts' videos and web pages, and motion roles. With `has` (a
    part id is in the part being exported): that part's states, shaders and
    the interactions on it alone, actions on other parts left out, and no cameras (they frame the
    whole scene). `fileSrc(src, item)` (or videoSrc): where each video and
    each web page's picture is for the code (beside it), else its src as it
    is. */
export function sceneData(
  fil = {},
  has = null,
  { videoSrc = null, fileSrc = videoSrc } = {},
) {
  let states = fil.states || {};
  let events = fil.events || [];
  let cameras = (fil.cameras || []).map(cleanCamera);
  let shaders = normalShaders(fil.shaders);
  let matLayers = normalStacks(fil.matLayers);
  let texts = fil.texts && typeof fil.texts === 'object' ? fil.texts : {};
  let videos = normalVideos(fil.videos);
  let particles = normalParticles(fil.particles);
  let webs = normalWebs(fil.webs);
  // Its variables, and the letters of texts that show them (logic.js).
  const vars = normalVars(fil.vars);
  let liveTexts =
    fil.liveTexts && typeof fil.liveTexts === 'object' ? fil.liveTexts : {};
  // Its physics: the bodies of the parts it has, and its player.
  let physics = hasPhysics(fil.physics) ? normalPhysics(fil.physics) : null;
  if (has) {
    liveTexts = Object.fromEntries(
      Object.entries(liveTexts).filter(([id]) => has(id)),
    );
    if (physics)
      physics = {
        ...physics,
        bodies: Object.fromEntries(
          Object.entries(physics.bodies).filter(([id]) => has(id)),
        ),
        player:
          physics.player && has(physics.player.part) ? physics.player : null,
      };
    webs = Object.fromEntries(Object.entries(webs).filter(([id]) => has(id)));
    shaders = Object.fromEntries(
      Object.entries(shaders).filter(([id]) => has(id)),
    );
    matLayers = Object.fromEntries(
      Object.entries(matLayers).filter(([id]) => has(id)),
    );
    texts = Object.fromEntries(Object.entries(texts).filter(([id]) => has(id)));
    videos = Object.fromEntries(
      Object.entries(videos).filter(([id]) => has(id)),
    );
    particles = Object.fromEntries(
      Object.entries(particles).filter(([id]) => has(id)),
    );
    states = Object.fromEntries(
      Object.entries(states).filter(([id]) => has(id)),
    );
    const mine = (e) => (a) =>
      a.do === 'state' ||
      a.do === 'text' ||
      a.do === 'video' ||
      a.do === 'particles'
        ? has(a.part || e.part)
        : a.do !== 'camera';
    // (A sound heard from a part left behind is heard everywhere.)
    const near = (a) =>
      a.do === 'sound' && a.from && !has(a.from)
        ? (({ from, ...rest }) => rest)(a)
        : a;
    events = events
      .filter((e) => !e.part || has(e.part))
      .map((e) => ({
        ...e,
        actions: e.actions.filter(mine(e)).map(near),
        ...(e.else ? { else: e.else.filter(mine(e)).map(near) } : {}),
      }))
      .filter(
        (e) =>
          e.on === 'follow' ||
          e.on === 'drag' ||
          e.actions.length ||
          e.else?.length,
      );
    cameras = [];
  }
  // Its scene timelines: a part alone keeps its own keys, not the camera's.
  const mine = (tl) => {
    if (!tl || !Object.keys(tl.tracks || {}).length) return null;
    if (!has) return tl;
    const tracks = Object.fromEntries(
      Object.entries(tl.tracks).filter(([, tr]) =>
        tr.kind === 'part' ||
        tr.kind === 'text' ||
        tr.kind === 'video' ||
        tr.kind === 'particles'
          ? has(tr.target)
          : tr.kind !== 'camera',
      ),
    );
    return Object.keys(tracks).length ? { ...tl, tracks } : null;
  };
  const timeline = mine(fil.timeline);
  const timelines = (fil.timelines || []).map(mine).filter(Boolean);
  const out = {};
  // (A photographed sky it isn't showing stays behind: its file isn't needed.)
  if (fil.look)
    out.look =
      fil.look.photo && fil.look.sky !== 'photo'
        ? (({ photo, ...l }) => l)(fil.look)
        : fil.look;
  if (cameras.length) out.cameras = cameras;
  if (Object.keys(states).length) out.states = states;
  // (Its sounds where its code has them, as its videos are.)
  if (events.length)
    out.events =
      fileSrc && soundsOf(events).length
        ? mapActions(events, (a) =>
            (a.do === 'sound' || a.do === 'silence') && a.src
              ? { ...a, src: fileSrc(a.src, a) || a.src }
              : a,
          )
        : events;
  if (vars.length) out.vars = vars;
  if (Object.keys(liveTexts).length) out.liveTexts = liveTexts;
  if (Object.keys(shaders).length) out.shaders = shaders;
  if (Object.keys(matLayers).length)
    out.matLayers = fileSrc
      ? Object.fromEntries(
          Object.entries(matLayers).map(([id, st]) => [
            id,
            st.map((l) =>
              l.src ? { ...l, src: fileSrc(l.src, l) || l.src } : l,
            ),
          ]),
        )
      : matLayers;
  if (Object.keys(texts).length) out.texts = texts;
  if (Object.keys(videos).length)
    out.videos = fileSrc
      ? Object.fromEntries(
          Object.entries(videos).map(([id, v]) => [
            id,
            { ...v, src: fileSrc(v.src, v) || v.src },
          ]),
        )
      : videos;
  if (Object.keys(particles).length) out.particles = particles;
  if (physics && hasPhysics(physics)) out.physics = physics;
  if (Object.keys(webs).length)
    out.webs = fileSrc
      ? Object.fromEntries(
          Object.entries(webs).map(([id, p]) => [
            id,
            {
              ...p,
              picture: p.picture && (fileSrc(p.picture, p) || p.picture),
            },
          ]),
        )
      : webs;
  if (timeline) out.timeline = timeline;
  if (timelines.length) out.timelines = timelines;
  if (fil.roles && Object.values(fil.roles).some(Boolean))
    out.roles = fil.roles;
  return out;
}

const KIND_WORDS = {
  hover: 'Hover',
  click: 'Click',
  press: 'Press and hold',
  key: 'Key',
  scroll: 'Scroll',
  start: 'Start',
  follow: 'Follow the cursor',
  page: 'The page says',
  change: 'A variable changes',
  drag: 'Drag',
  collide: 'Collides with',
  area: 'Player enters an area',
};
/** Interaction `e` in words, its parts by name. */
export function eventLine(e, data, nameOf = (id) => id) {
  const stateName = (part, sid) =>
    sid === 'base'
      ? 'Base'
      : (data.states?.[part] || []).find((s) => s.id === sid)?.name || sid;
  if (e.on === 'follow')
    return `${nameOf(e.part)} turns toward the cursor, up to ${e.amount ?? 25}°`;
  const when =
    logicWhenWords(e)?.replace(/^./, (c) => c.toUpperCase()) ||
    (e.on === 'key'
      ? `Key ${e.key}${e.toggle ? ' (again: back)' : ''}${e.hold ? ' (while held)' : ''}`
      : e.on === 'page'
        ? `The page says ${e.name}`
        : e.on === 'collide' || e.on === 'area'
          ? `${KIND_WORDS[e.on]} (${physicsWhen(e, nameOf)})`
          : `${KIND_WORDS[e.on] || e.on}${e.on === 'click' && e.toggle ? ' (again: back)' : ''}`);
  // A scroll's cameras: one path down the page.
  const path =
    e.on === 'scroll'
      ? (e.actions || [])
          .filter((a) => a.do === 'camera')
          .map(
            (a) =>
              (data.cameras || []).find((c) => c.id === a.camera)?.name ||
              a.camera,
          )
      : [];
  const names = soundNames(data.events || []);
  const words = (list) =>
    list
      .filter((a) => !(path.length && a.do === 'camera'))
      .map(
        (a) =>
          logicActionWords(a, nameOf, names) ??
          (a.do === 'state'
            ? `${nameOf(a.part || e.part)} to ${stateName(a.part || e.part, a.state)} (${a.duration ?? 0.4} s, ${a.ease || 'ease'}${a.delay ? `, after ${a.delay} s` : ''}${a.repeat && a.repeat !== 'once' ? `, ${a.repeat}` : ''})`
            : a.do === 'clip'
              ? `plays ${a.name}${a.loop ? ', looping' : ''}`
              : a.do === 'camera'
                ? `looks through ${(data.cameras || []).find((c) => c.id === a.camera)?.name || a.camera}`
                : a.do === 'link'
                  ? `opens ${a.url}`
                  : a.do === 'emit'
                    ? `tells the page ${a.name}`
                    : a.do === 'text'
                      ? `animates ${nameOf(a.part || e.part)}'s letters ${a.mode}`
                      : a.do === 'video'
                        ? `${{ play: 'plays', pause: 'pauses', stop: 'stops' }[a.mode] || 'plays'} ${nameOf(a.part || e.part)}'s video`
                        : a.do === 'particles'
                          ? `${{ play: 'starts', stop: 'stops', pause: 'pauses', clear: 'clears' }[a.mode] || 'starts'} ${nameOf(a.part || e.part)}'s particles`
                          : a.do === 'timeline'
                            ? `${a.mode || 'play'}s the timeline ${a.timeline}`
                            : a.do === 'push' || a.do === 'restart'
                              ? physicsActionWords(a, nameOf, e.part)
                              : 'everything back to Base'),
      );
  const did = words(e.actions || []);
  if (path.length)
    did.push(
      `the view goes through ${path.join(', then ')} as the page scrolls${e.rest ? `, holding at each for ${Math.round(e.rest * 100)}% of its part of the page` : ''}`,
    );
  return `${when}${e.part && e.on !== 'page' && e.on !== 'change' ? ` on ${nameOf(e.part)}` : ''}${ifWords(e)}: ${did.join('; ') || 'nothing'}${e.else?.length ? `; otherwise: ${words(e.else).join('; ')}` : ''}`;
}

const SCHEMA = `   look     lights, sky, background, backdrop, reflection { on, strength, blur,
            fade } (its floor mirroring what stands on it), fog { on, color,
            height (in the model's radii), thickness } (low on its floor) and
            effects (look.js reads it);
            sky 'photo' is a photographed sky (an HDRI), look.photo: Poly
            Haven's { ph (its id), res } or a file's { src, small (a phone's) }
   cameras  [{ id, name, position: [x, y, z], target: [x, y, z], lens (mm) }]
   states   { <part id>: [{ id, name, p: [x, y, z], r: [x, y, z] (degrees),
            s: [x, y, z], color: '#rrggbb', opacity (0–1), glow: '#rrggbb',
            visible }] }: other ways a part can be (only what changes)
   events   [{ id, part, on: 'hover' | 'click' | 'press' | 'key' | 'scroll' |
            'start' | 'follow' | 'page' | 'change' | 'drag', key, name (page:
            the name the page says), toggle, hold, amount, rest (scroll: 0–0.9 of each
            camera's part of the page the view holds there), actions: [{ do: 'state' |
            'clip' | 'camera' | 'link' | 'emit' | 'reset' | 'sound' |
            'silence' | 'set', part, state,
            duration (s), delay (s), ease, repeat: 'once' | 'yoyo' | 'loop',
            name (a motion; emit: the name told to the page), loop, camera,
            url }], if, join, else }]; change: as a variable changes
            (variable, test: 'any' | 'to' | 'above' | 'below', value); drag:
            people drag the part (along: 'floor' | 'x' | 'y' | 'z' | 'view'
            | 'turn', axis (turn: 'x' | 'y' | 'z'), min, max: metres from
            where it starts, a turn's degrees), its actions run as it's let
            go; sound: plays one ({ src (its address), name, volume (0–1),
            loop, from (a part it's heard from) }); silence: stops one (src)
            or all; set: changes a variable ({ variable, how: 'set' | 'add'
            | 'subtract' | 'toggle', value }); if: [{ variable, op: '=' |
            '!=' | '>' | '<' | '>=' | '<=', value }] (join 'and' | 'or'):
            the actions run only when it holds, else: the ones run when not
   vars     [{ name, kind: 'number' | 'text' | 'bool', start }]: the values
            it keeps as it plays (view.variables, view.setVariable(name,
            value)); a text part shows one where its words say {name}
   liveTexts { <part id>: { text, font: { glyphs }, size, … } }: the letters
            of each text that shows variables, made again as they change
            (liveText.js)
   timeline { length (s), loop, autoplay (plays as it opens), frame,
            tracks: { 'kind:target:prop': { kind: 'part' | 'light' |
            'look' | 'camera', target, prop, keys: [{ t (s), v, e (the ease
            to the next key), cut }] } } }: the scene over time (timeline.js);
            a part's position, rotation (degrees), scale, color, opacity,
            glow, visible; a light's strength, color, around, height; the
            look's exposure, background, skyStrength, skyRotation; the
            camera's shot: { camera: <its id> } or { position, target, lens };
            the character's motion clip: { clip (a motion's name), len (s),
            speed }, a block playing from its time; markers [{ t (s), name }]:
            named times, view.timeline.seek('<a marker's name>') goes there
   timelines [{ id, name, … as timeline }]: its other timelines, played by
            its interactions' timeline actions ({ do: 'timeline', timeline
            (an id), mode: 'play' | 'reverse' | 'pause' | 'stop', repeat,
            count, delay }) or view.timelines[name].play()
   shaders  { <part id>: { type, colors: ['#rrggbb', …], speed, scale, …its
            own setting } }: a moving shader over the part's own material
            (shaderKinds.js PART_SHADERS lists each type and its settings)
   matLayers { <part id>: [{ id, type, blend, strength, hidden, mask, maskAt,
            colors, …its own settings }, …] }: a stack of layers over the
            part's own material, top first (layerKinds.js lists each kind);
            type 'lighting' is the part's own light: what's below it is
            painted on and lit, what's above it sits over the lit picture
   videos   { <part id>: { src (its address), name, w, h, duration, fit:
            'cover' | 'contain' | 'stretch', wrap: 'flat' | 'surface', turn,
            flip, play: 'start' | 'wait', loop, sound, volume, delay, glow } }:
            a video shown over the part's own material (videoKinds.js),
            played, paused or stopped by an action ({ do: 'video', part,
            mode: 'play' | 'pause' | 'stop' }), a timeline's video keys or
            view.playVideo(part, mode)
   particles { <part id>: { look, blend, colors, rate, burst, life, size, speed,
            … } }: particles from the part (particleKinds.js lists each
            setting), started, stopped, paused or cleared by an action ({ do:
            'particles', part, mode: 'play' | 'stop' | 'pause' | 'clear' }), a
            timeline's particle keys or view.playParticles(part, mode)
   webs     { <part id>: { url, title, w, h (the window it's shown in, CSS
            px), scroll, live, frames (whether its site lets it be framed),
            picture (its address), at } }: a web page on the part's face,
            live and clickable in a frame where its site lets it (webPlay.js),
            else its picture
   physics  { gravity (m/s²), floor (whether it collides), bodies: { <part
            id>: { body: 'fixed' | 'dynamic' | 'kinematic' | 'area', shape:
            'box' | 'sphere' | 'capsule' | 'hull' | 'mesh', mass (kg),
            bounce, friction } }, player: { part, camera: 'behind' | 'side'
            | 'top' | 'still', speed, jump (m) } }: live physics (Rapier,
            loaded only for a scene that has it, physicsPlay.js) and a player
            walked by WASD or the arrows, Space and Shift (a stick and a jump
            button on a touch screen); interactions 'collide' (with, speed)
            and 'area', actions { do: 'push', part, dir, speed } and
            { do: 'restart', part }
   roles    { idle, walk, run, jump }: its motions by role (idle loops; the
            player's by its speed)
   An ease: linear, ease, in, out, back, spring, or cubic-bezier(x1, y1, x2, y2);
   a timeline key's: linear, inout, in, out, step, or a cubic-bezier.`;

/** Look `raw` in words: its lighting, background, backdrop, style and
    effects. */
export function lookWords(raw) {
  const l = normalLook(raw);
  const bg = l.background;
  const out = [`${LIGHTINGS[l.lighting]?.label || 'its own'} lighting`];
  if (l.sky === 'photo' && l.photo)
    out.push(
      l.photo.ph
        ? `lit by ${l.photo.name}, a photographed sky (an HDRI, CC0) the runtime loads from Poly Haven (dl.polyhaven.org: ${l.photo.res}, 1k on a phone)`
        : `lit by ${l.photo.name}, a photographed sky of its own (an HDRI: ${l.photo.src}${l.photo.small ? `, ${l.photo.small} on a phone` : ''})`,
    );
  out.push(
    bg.kind === 'none'
      ? 'no background of its own: a soft stage shows behind it, as in Fil (`background: false` shows the page through instead)'
      : bg.kind === 'color'
        ? `a ${bg.color} background`
        : bg.kind === 'gradient'
          ? `a ${bg.color} to ${bg.color2} gradient background`
          : bg.kind === 'shader'
            ? `a moving ${bgShaderLabel(bg.shader)} shader background (${bg.shader.colors.join(', ')}), drawn by the runtime`
            : bg.blur > 0
              ? 'its sky, blurred, as the background'
              : 'its sky as the background',
  );
  if (l.backdrop.kind !== 'none')
    out.push(
      `a ${l.backdrop.color} ${BACKDROPS[l.backdrop.kind].toLowerCase()} backdrop`,
    );
  if (l.reflection.on)
    out.push(
      'a blurred reflection of what stands on its floor, drawn by the runtime',
    );
  if (l.fog.on) out.push(`${l.fog.color} fog low on its floor`);
  if (l.shade !== 'none' && SHADES[l.shade])
    out.push(`the ${SHADES[l.shade].label} style`);
  const fx = Object.keys(l.effects || {}).filter(
    (k) => EFFECTS[k] && l.effects[k]?.on !== false,
  );
  if (fx.length)
    out.push(
      `effects: ${fx.map((k) => EFFECTS[k].label.toLowerCase()).join(', ')}`,
    );
  return out.join(', ');
}

/** What the scene is, in words: its parts, what it does, its cameras and
    motions, the one that loops as it stands (for the scene module's
    comment and the prompt). */
export function sceneFacts(data, { parts = {}, clips = [] } = {}) {
  const nameOf = (id) => parts[id] || id;
  const all = [data.timeline, ...(data.timelines || [])].filter(Boolean);
  const tracks = all.flatMap((tl) => Object.values(tl.tracks || {}));
  const used = new Set(
    [
      ...Object.keys(data.states || {}),
      ...(data.events || []).flatMap((e) => [
        e.part,
        ...(e.actions || []).map((a) => a.part || e.part),
      ]),
      ...tracks.filter((t) => t.kind === 'part').map((t) => t.target),
      ...Object.keys(data.shaders || {}),
      ...Object.keys(data.matLayers || {}),
    ].filter(Boolean),
  );
  return {
    parts: [...used].map((id) => ({ id, name: nameOf(id) })),
    does: [
      ...(data.events || []).map((e) => eventLine(e, data, nameOf)),
      ...all
        .filter((tl) => Object.keys(tl.tracks || {}).length)
        .map((tl) => timelineLine(tl, nameOf, tl !== data.timeline)),
    ],
    cameras: (data.cameras || []).map((c) => c.name || c.id),
    shaders: Object.entries(data.shaders || {}).map(
      ([id, sh]) => `${nameOf(id)} (${partShaderLabel(sh)})`,
    ),
    layers: Object.entries(data.matLayers || {}).map(
      ([id, st]) =>
        `${nameOf(id)} (${st.map((l) => LAYER_KINDS[l.type].label).join(', ')})`,
    ),
    clips,
    idle: clips.length ? rolesOf(clips, data.roles).idle : null,
    // Its variables, and the sounds it plays.
    vars: (data.vars || []).map(
      (v) =>
        `${v.name} (${v.kind === 'bool' ? 'yes or no' : v.kind}, starting at ${JSON.stringify(v.start)})`,
    ),
    sounds: [...new Set(Object.values(soundNames(data.events || [])))],
    // The names it tells its page, and those it waits to hear.
    ...pageSignals(data.events),
  };
}

/** Scene timeline `tl` in a line: how long, how it plays, what it keys
    (`other`: one of its other timelines, played by name). */
function timelineLine(tl, nameOf, other = false) {
  const by = new Map();
  for (const tr of Object.values(tl.tracks)) {
    const on =
      tr.kind === 'part'
        ? nameOf(tr.target)
        : tr.kind === 'light'
          ? `light ${tr.target}`
          : tr.kind === 'look'
            ? 'the look'
            : tr.kind === 'motion'
              ? 'the character'
              : 'the camera';
    by.set(on, [
      ...(by.get(on) || []),
      tr.kind === 'camera'
        ? `${tr.keys.length} keys`
        : tr.kind === 'motion'
          ? tr.keys.map((k) => k.v.clip).join(' then ')
          : tr.prop,
    ]);
  }
  const call = other
    ? `view.timelines[${JSON.stringify(tl.name || tl.id)}]`
    : 'view.timeline';
  const plays = `${tl.loop === false ? 'once' : 'looping'}${tl.autoplay === false || (other && !tl.autoplay) ? `, waiting for an interaction or ${call}.play()` : ', from the start'}`;
  return `${other ? `Its timeline ${tl.name || tl.id}` : 'Its timeline'}, ${tl.length} s, ${plays}: ${[...by].map(([on, what]) => `${on} (${what.join(', ')})`).join('; ')}`;
}

/** `v` as a JavaScript literal to read: keys bare where they can be,
    a list of numbers or words on one line. */
export function literal(v, pad = '') {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  const inner = pad + '  ';
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    if (v.every((x) => x === null || typeof x !== 'object'))
      return `[${v.map((x) => literal(x)).join(', ')}]`;
    return `[\n${v.map((x) => inner + literal(x, inner)).join(',\n')},\n${pad}]`;
  }
  const keys = Object.keys(v).filter((k) => v[k] !== undefined);
  if (!keys.length) return '{}';
  return `{\n${keys.map((k) => `${inner}${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${literal(v[k], inner)}`).join(',\n')},\n${pad}}`;
}

/** The scene module (<name>.scene.js): its data, with what it is and how
    to change it in its comment. */
export function sceneModule(
  data,
  { name = 'Scene', file = 'scene.glb', parts = {}, clips = [] } = {},
) {
  const f = sceneFacts(data, { parts, clips });
  const pad = Math.max(4, ...f.parts.map((p) => p.id.length)) + 2;
  const lines = [
    `/* ${String(name).replace(/\*\//g, '')}, made in Fil's 3D editor: its look, cameras,`,
    `   states and interactions, for mountScene() (fil-scene/index.js) to play`,
    `   over ${file}. Change them here.`,
  ];
  if (f.parts.length)
    lines.push(
      '',
      '   Its parts, by the id each keeps in the model (userData.fid):',
      ...f.parts.map((p) => `     ${p.id.padEnd(pad)}${p.name}`),
    );
  if (f.does.length)
    lines.push('', '   What it does:', ...f.does.map((d) => `     ${d}`));
  if (f.tells.length)
    lines.push(
      '',
      `   It tells the page: ${f.tells.join(', ')} (mountScene's onEvent, view.on(name)).`,
    );
  if (f.hears.length)
    lines.push(
      ...(f.tells.length ? [] : ['']),
      `   It listens for: ${f.hears.join(', ')} (view.trigger(name)).`,
    );
  if (f.shaders.length)
    lines.push('', `   Shaders on its parts: ${f.shaders.join(', ')}.`);
  if (f.layers.length)
    lines.push('', `   Material layers on its parts: ${f.layers.join(', ')}.`);
  if (f.vars.length)
    lines.push(
      '',
      `   Variables: ${f.vars.join(', ')} (view.variables, view.setVariable(name, value)).`,
    );
  if (f.sounds.length) lines.push(`   Sounds: ${f.sounds.join(', ')}.`);
  if (f.cameras.length) lines.push('', `   Cameras: ${f.cameras.join(', ')}.`);
  if (f.clips.length)
    lines.push(`   Motions in the model: ${f.clips.join(', ')}.`);
  lines.push('', SCHEMA, '*/');
  return `${lines.join('\n')}\nexport default ${literal(data)};\n`;
}

/* The code. */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
const hasScroll = (data) => (data.events || []).some((e) => e.on === 'scroll');
/** A scroll story: the scroll interaction that moves the view down the
    scene's cameras, as { rest, stops } (the names of the views the page
    goes through after the one it opens on: a first camera it opens
    through already isn't a stop twice), or null. */
export function storyOf(data) {
  const e = (data.events || []).find(
    (x) =>
      x.on === 'scroll' && (x.actions || []).some((a) => a.do === 'camera'),
  );
  const cams = data.cameras || [];
  const camOf = (ref) =>
    cams.find((c) => c.id === ref) ||
    cams.find((c) => c.name.toLowerCase() === String(ref || '').toLowerCase());
  let list = e
    ? e.actions
        .filter((a) => a.do === 'camera')
        .map((a) => camOf(a.camera))
        .filter(Boolean)
    : [];
  if (list[0] && list[0] === cams[0]) list = list.slice(1);
  return list.length
    ? { rest: e.rest || 0, stops: list.map((c) => c.name) }
    : null;
}
// A story's page: its sections, one per view, beside the scene held in place.
const STORY = '.story section';
/** mountScene's options, as code ("src: './x.glb', scene"). */
const optionsCode = (src, scene, set = {}) => {
  const o = [`src: ${js(src)}`, scene];
  if (set.clear) o.push('background: false');
  if (set.orbit === false) o.push('orbit: false');
  if (set.spin) o.push('spin: true');
  if (set.scroll) o.push(`scroll: ${js(set.scroll)}`);
  if (set.sections) o.push(`sections: ${js(set.sections)}`);
  if (set.poster) o.push(`poster: ${js(set.poster)}`);
  return o.join(', ');
};
const storyStyle = () =>
  `html,body{margin:0}body{background:#f4f4f6;color:#1d1d1f;font:17px/1.55 -apple-system,system-ui,sans-serif}@media (prefers-color-scheme:dark){body{background:#121316;color:#ececf1}}.story{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr)}.stage{grid-column:2;grid-row:1;position:sticky;top:0;height:100vh}#scene{width:100%;height:100%}.sections{grid-column:1;grid-row:1}.story section{min-height:100vh;display:flex;flex-direction:column;justify-content:center;padding:0 6vw 0 8vw;box-sizing:border-box}.story h1,.story h2{font-size:clamp(30px,4vw,52px);line-height:1.05;letter-spacing:-.02em;margin:0 0 14px}.story p{margin:0;max-width:30em;opacity:.72}@media (max-width:760px){.story{display:block}.stage{height:55vh;z-index:1}.sections{position:relative;z-index:0}.story section{min-height:80vh;padding:24px}}`;
const pageStyle = (full, tall) =>
  `html,body{margin:0}body{min-height:100vh;background:radial-gradient(circle at 50% 40%,#fbfbfc,#e8e8ec)}@media (prefers-color-scheme:dark){body{background:radial-gradient(circle at 50% 40%,#25272d,#121316)}}#scene{${full ? 'position:fixed;inset:0' : 'width:100%;aspect-ratio:16/9'}}${tall ? '.scroll{height:300vh}' : ''}`;

/** A story page's sections: the one it opens on, named for the scene, and
    one per view after it, each with a line to put the page's own words in. */
const storyBody = (name, story) =>
  `    <main class="story">
      <div class="stage"><div id="scene"></div></div>
      <div class="sections">
        <section>
          <h1>${esc(name)}</h1>
          <p>Where the scene opens. Scroll: each section brings the next view, held while it's on screen.</p>
        </section>
${story.stops.map((s) => `        <section>\n          <h2>${esc(s)}</h2>\n          <p>What the page says while the view is on ${esc(s)}.</p>\n        </section>`).join('\n')}
      </div>
    </main>`;

/** A React app's page of a scroll story: the scene held in place beside a
    section for each of its views, as a story page (storyBody) has them. */
const storyApp = (C, name, story) => {
  const jsx = (t) => String(t).replace(/[{}<>]/g, (c) => `{'${c}'}`);
  return `import ${C} from './${C}.jsx';

const STYLE = ${js(storyStyle())};

export default function App() {
  return (
    <main className="story">
      <style>{STYLE}</style>
      <div className="stage">
        <${C} scroll="sections" sections="${STORY}" style={{ height: '100%', aspectRatio: 'auto' }} />
      </div>
      <div className="sections">
        <section>
          <h1>${jsx(name)}</h1>
          <p>Where the scene opens. Scroll: each section brings the next view, held while it's on screen.</p>
        </section>
${story.stops.map((s) => `        <section>\n          <h2>${jsx(s)}</h2>\n          <p>What the page says while the view is on ${jsx(s)}.</p>\n        </section>`).join('\n')}
      </div>
    </main>
  );
}
`;
};

/** A page of it (index.html). `inline`: the runtime and its data in the
    page's script, one file; else imported from beside it. A scene with
    scroll interactions fills the window over a page three windows tall,
    scrolled through; a scroll story (storyOf) is held in place beside a
    section for each of its views, each bringing its view. */
export function htmlPage({
  name = 'Scene',
  src,
  data,
  set = {},
  inline = null,
  slug = 'scene',
}) {
  const story = storyOf(data);
  const tall = hasScroll(data) && !story;
  const map = JSON.stringify(IMPORT_MAP, null, 2).replace(/\n/g, '\n    ');
  const { tells, hears } = pageSignals(data.events);
  // What it tells the page, each heard; what the page can tell it.
  const talk = [
    ...(tells.length
      ? [
          '',
          '// What the scene tells the page: do what each means here.',
          ...tells.map(
            (n) => `view.on(${js(n)}, (e) => console.log(${js(n)}, e));`,
          ),
        ]
      : []),
    ...(hears.length
      ? [
          '',
          '// What the page can tell the scene, from a button or code of its own:',
          ...hears.map((n) => `// view.trigger(${js(n)});`),
        ]
      : []),
  ].join('\n');
  const mount = `${talk ? 'const view = ' : ''}mountScene(document.getElementById('scene'), { ${optionsCode(src, inline ? 'scene: SCENE' : 'scene', { ...set, ...(story ? { scroll: 'sections', sections: STORY } : { scroll: tall ? 'page' : undefined }) })} });${talk ? '\n' + talk : ''}`;
  const script = inline
    ? `${inline.head}\n\n${inline.body}\n\n// ${name}'s look, cameras, states and interactions.\nconst SCENE = ${literal(data)};\n\n${mount}`
    : `import { mountScene } from './fil-scene/index.js';\nimport scene from './${slug}.scene.js';\n\n${mount}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(name)}</title>
    <!-- ${esc(name)}, made in Fil's 3D editor, drawn with three.js. -->
    <style>${story ? storyStyle() : pageStyle(true, tall)}</style>
    <script type="importmap">
    ${map}
    </script>
  </head>
  <body>
${story ? storyBody(name, story) : `    <div id="scene"></div>${tall ? '\n    <div class="scroll"></div>' : ''}`}
    <script type="module">
${script.replace(/<\/script/gi, '<\\/script')}
    </script>
  </body>
</html>
`;
}

/** A React component of it. `inline`: the runtime and its data in the
    file, one file; else imported from beside it. */
export function reactComponent({
  name = 'Scene',
  src,
  data,
  set = {},
  inline = null,
  slug = 'scene',
  runtime = './fil-scene/index.js',
  component = null,
}) {
  const C = component || componentOf(name);
  // A story goes by the page's sections, else the whole page.
  const story = !!storyOf(data);
  const top = inline
    ? `import { useEffect, useRef } from 'react';\n${inline.head}\n\n/* ${name}, made in Fil's 3D editor: three.js plays its look, cameras,\n   motions and interactions. Under the component: Fil's 3D runtime (filScene.js and the\n   files it imports), each file in a function of its own, then the scene's data. */\n\n${inline.body}\n\n// ${name}'s look, cameras, states and interactions.\nconst SCENE = ${literal(data)};\n`
    : `import { useEffect, useRef } from 'react';\nimport { mountScene } from '${runtime}';\nimport SCENE from './${slug}.scene.js';\n\n/* ${name}, made in Fil's 3D editor: three.js plays its look, cameras,\n   motions and interactions (fil-scene/), as ${slug}.scene.js has them. */\n`;
  return `'use client';
${top}
/** ${name} in 3D. \`src\`: its model. \`scroll\`: what moves its scroll interactions
    ('view': this element passing through the window; 'page': the whole page;
    'sections': the page's \`sections\` (a selector, or the elements), each bringing
    the next of its views, a scroll story; 'wheel'; 'none' with the \`onReady\`
    view's setScroll). \`onEvent(e)\`: what it tells
    the page${tellsWords(data)} and each interaction set off ({ name, on, part }).
    \`onReady(view)\`: the scene, to view.trigger(name)${hearsWords(data)}, send a part to a state or play a motion. */
export default function ${C}({
  src = ${js(src)},
  background = ${!set.clear},
  orbit = ${set.orbit !== false},
  spin = ${!!set.spin},
  camera = null,
  clip = null,
  scroll = ${story ? "'sections'" : "'view'"},
  sections = ${story ? js(STORY) : 'null'},
  poster = ${js(set.poster || null)},
  className,
  style,
  onReady,
  onEvent,
}) {
  const ref = useRef(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  const heard = useRef(onEvent);
  heard.current = onEvent;
  useEffect(() => {
    const view = mountScene(ref.current, { src, scene: SCENE, background, orbit, spin, camera, clip, scroll, sections, poster, onEvent: (e) => heard.current?.(e) });
    view.ready.then(() => ready.current?.(view)).catch(() => {});
    return () => view.dispose();
  }, [src, background, orbit, spin, camera, clip, scroll, sections, poster]);
  return <div ref={ref} className={className} style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', ...style }} />;
}
`;
}

/** The runtime's files as the code keeps them (fil-scene/): filScene.js
    as index.js, the rest by their own names. */
export function runtimeFiles(sources, dir = 'fil-scene') {
  return Object.fromEntries(
    runtimeOrder(sources)
      .reverse()
      .map((f) => [
        `${dir}/${f === RUNTIME_ENTRY ? 'index.js' : f}`,
        sources[f],
      ]),
  );
}

const tellsWords = (data) => {
  const { tells } = pageSignals(data.events);
  return tells.length ? ` (${tells.map((n) => `'${n}'`).join(', ')})` : '';
};
const hearsWords = (data) => {
  const { hears } = pageSignals(data.events);
  return hears.length ? ` (${hears.map((n) => `'${n}'`).join(', ')})` : '';
};

const OPTIONS_WORDS = `- \`src\`: the model's address. \`scene\`: its data (the scene module).
- \`background: false\`: see-through, the model and its shadow over the page.
- \`orbit: false\`: dragging doesn't turn it. \`spin: true\`: it turns slowly by itself.
- \`camera\`: the camera it's seen through first (id or name). \`clip\`: the motion that loops.
- \`scroll\`: what moves its scroll interactions: 'view' (the element passing through the window, the default), 'page' (the whole page), 'sections' (the page's \`sections\`: a scroll story), 'wheel', or 'none' (call \`setScroll(k)\` yourself, e.g. from GSAP ScrollTrigger).
- \`sections\`: with scroll 'sections', the page's sections in order, a selector (\`'.story section'\`) or the elements: the view is at its first camera while the first section's middle is in the window's middle, at the next as the next comes there, held there as long as the scroll interaction says.
- \`keys: false\`: its key interactions don't listen. \`onLink(url)\`: a link interaction (else a new tab).
- \`poster\`: a picture of it shown while it loads (fades once it's drawn).
- \`onEvent(e)\`: what it tells the page (below).
- \`sound: false\`: its sounds don't play. They start once the page is first tapped, clicked or keyed, as browsers ask; a scene with sounds has a mute button in its corner (\`muteButton: false\` hides it; \`view.mute(on)\` does the same).
- It returns \`{ ready, scene, camera, renderer, controls, root, clips, on(name, fn), trigger(name), play(name, loop), lookThrough(camera, seconds), send(part, state), animateText(part, mode), playVideo(part, mode), playParticles(part, mode), setScroll(k), variables, setVariable(name, value), mute(on), dispose() }\`. Call \`dispose()\` when the element goes (a React effect's cleanup).`;

/** The prompt (Copy prompt): for an AI agent in any three.js project, the
    scene, how to add it, and every file in full. `model`: { src, file,
    bytes } (`src` is where it'll be, as the page sees it). */
export function promptText({
  name = 'Scene',
  data,
  sources,
  types = null,
  model,
  parts = {},
  clips = [],
  part = null,
  set = {},
}) {
  const slug = slugOf(name);
  const f = sceneFacts(data, { parts, clips });
  const runtime = {
    ...runtimeFiles(sources),
    ...(types ? { 'fil-scene/index.d.ts': types } : {}),
  };
  const files = {
    ...runtime,
    [`${slug}.scene.js`]: sceneModule(data, {
      name,
      file: model.file,
      parts,
      clips,
    }),
  };
  const what = part ? 'object' : 'scene';
  const has = [
    data.look && 'its look',
    f.cameras.length && 'its cameras',
    f.clips.length && 'its motions',
    'every interaction',
  ].filter(Boolean);
  const hasWords =
    has.length > 1
      ? `${has.slice(0, -1).join(', ')} and ${has.at(-1)}`
      : has[0];
  const where = `Its model is \`${model.file}\`${model.bytes ? ` (${(model.bytes / 1048576).toFixed(1)} MB)` : ''}, which comes with this prompt (downloaded from Fil). Put it where the project serves static files: \`public/\` in a Vite or Next.js app (then \`src: '/${model.file}'\`), beside a plain page otherwise (\`src: './${model.file}'\`). \`src\` is the model's address as the page sees it, not a path from the module.`;
  // A scroll story: held in place beside the page's sections, one per view.
  const story = storyOf(data);
  const opts = optionsCode(
    model.src,
    'scene',
    story ? { ...set, scroll: 'sections', sections: STORY } : set,
  );
  // Which interaction tells the page name `n` (" on click on Button").
  const toldBy = (n) => {
    const e = (data.events || []).find((x) =>
      (x.actions || []).some((a) => a.do === 'emit' && a.name === n),
    );
    if (!e) return '';
    const when =
      e.on === 'key'
        ? `key ${e.key}`
        : e.on === 'page'
          ? `the page saying ${e.name}`
          : (KIND_WORDS[e.on] || e.on).toLowerCase();
    return ` (on ${when}${e.part && e.on !== 'page' ? ` on ${parts[e.part] || e.part}` : ''})`;
  };
  const out = [
    `# Add "${name}", a 3D ${what} made in Fil, to this project with three.js`,
    '',
    `Add this interactive 3D ${what} to the project so it plays exactly as it does in Fil's 3D editor, with ${hasWords}. The full source is below: Fil's 3D runtime (\`fil-scene/\`, which draws it with three.js) and the ${what}'s data (\`${slug}.scene.js\`). Use them as they are; don't rewrite them.`,
    '',
    '## What it is',
    '',
    `- ${part ? `${part}, one object on its own` : name}${f.parts.length ? `, with ${f.parts.length === 1 ? 'a part' : `${f.parts.length} parts`} that ${f.parts.length === 1 ? 'moves' : 'move'}: ${f.parts.map((p) => `${p.name} (${p.id})`).join(', ')}` : ''}.`,
    ...(f.does.length
      ? ['- What it does:', ...f.does.map((d) => `  - ${d}`)]
      : ['- It has no interactions: it shows the model with its look.']),
    ...(data.look ? [`- Its look: ${lookWords(data.look)}.`] : []),
    ...(f.shaders.length
      ? [
          `- Moving shaders on its parts, over their own materials, drawn by the runtime: ${f.shaders.join(', ')}.`,
        ]
      : []),
    ...(f.layers.length
      ? [
          `- Stacks of material layers on its parts, over their own materials, drawn by the runtime: ${f.layers.join(', ')}.`,
        ]
      : []),
    ...(f.cameras.length
      ? [
          `- Cameras: ${f.cameras.join(', ')}. It's seen through the first; without one it's framed from three-quarters.`,
        ]
      : [
          `- It's framed from three-quarters, all of it in view; dragging turns it.`,
        ]),
    ...(f.clips.length
      ? [
          `- Motions in the model: ${f.clips.join(', ')}.${f.idle ? ` ${f.idle} loops as it stands; the others play when an interaction asks.` : ''}`,
        ]
      : []),
    ...(f.vars.length
      ? [
          `- Variables it keeps as it plays: ${f.vars.join(', ')}. Its interactions set them and ask about them; a text part shows one where its words say {name}.`,
        ]
      : []),
    ...(f.sounds.length
      ? [
          `- Sounds it plays: ${f.sounds.join(', ')}, files beside the model. Browsers let them play only once the page has been tapped, clicked or keyed: the runtime waits for that, and puts a mute button in the scene's corner.`,
        ]
      : []),
    `- ${where} It's compressed with meshopt, which the runtime decodes itself.`,
    '',
    '## How to add it',
    '',
    `1. three.js ${THREE_VERSION}: \`npm install three@${THREE_VERSION}\` (a page without a bundler: the import map below). Newer three may work; ${THREE_VERSION} is what it's written for.`,
    `2. Create every file below exactly as given: \`fil-scene/\` and \`${slug}.scene.js\` side by side, next to the file that mounts it (\`src/\` in a Vite app).`,
    `3. Mount it in an element with a size: it fills the element (16:9 suits it unless the page says otherwise).`,
    '',
    '```js',
    `import { mountScene } from './fil-scene/index.js';`,
    `import scene from './${slug}.scene.js';`,
    '',
    `const view = mountScene(document.getElementById('scene'), { ${opts} });`,
    '```',
    '',
    `   In React, mount it in an effect and dispose of it in the cleanup:`,
    '',
    '```jsx',
    `useEffect(() => {`,
    `  const view = mountScene(ref.current, { ${opts} });`,
    `  return () => view.dispose();`,
    `}, []);`,
    `// <div ref={ref} style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9' }} />`,
    '```',
    '',
    `   In Next.js, in a client component ('use client'). A plain HTML page needs this import map before its module script:`,
    '',
    '```html',
    `<script type="importmap">${JSON.stringify(IMPORT_MAP)}</script>`,
    '```',
    '',
    '## Its options',
    '',
    OPTIONS_WORDS,
    '',
    '## How it behaves on a page',
    '',
    `- Key interactions listen on the whole page (not while someone types in a field) and keep their key from doing anything else, such as Space scrolling; \`keys: false\` turns them off.`,
    `- The wheel scrolls the page, not the zoom. Scroll interactions follow the element passing through the window (\`scroll: 'page'\` for the whole page).`,
    ...(story
      ? [
          `- It's a scroll story: as the page scrolls, the view goes from where it opens through ${story.stops.join(', then ')}${story.rest ? `, holding at each for ${Math.round(story.rest * 100)}% of its part of the page` : ''}. Give the page a section for each view, in that order (${story.stops.length + 1} in all, the first for where it opens), hold the scene in place beside or behind them (an element with \`position: sticky; top: 0; height: 100vh\`), and mount it with \`scroll: 'sections', sections: '<a selector for those sections>'\`: each section brings its view as its middle reaches the window's middle. Write each section's words about what its view shows.`,
        ]
      : []),
    `- It draws only while it's in view, and \`dispose()\` frees everything it holds.`,
    '',
    '## Talking to the page',
    '',
    ...(f.tells.length
      ? [
          `- It tells the page: ${f.tells.map((n) => `\`${n}\`${toldBy(n)}`).join(', ')}. Listen with \`view.on('${f.tells[0]}', (e) => …)\` (or the \`onEvent\` option) and make each do what it means in this project: open the checkout, show the form, scroll to the section. Where that isn't clear, leave a clearly marked handler and say so.`,
        ]
      : []),
    ...(f.hears.length
      ? [
          `- It listens for: ${f.hears.map((n) => `\`${n}\``).join(', ')}. Say one with \`view.trigger('${f.hears[0]}')\` from the page's own buttons or code.`,
        ]
      : []),
    ...(f.vars.length
      ? [
          `- Its variables: \`view.variables\` has them as they are, \`view.setVariable('${(data.vars || [])[0].name}', value)\` changes one (what waits on it runs), and each change is heard as \`view.on('variable', (e) => e.variable, e.value)\`.`,
        ]
      : []),
    `- Every interaction is heard too, by its kind: \`view.on('click', (e) => e.part.name)\`; \`view.on('*', fn)\` hears everything. An event is \`{ name, on, part: { id, name }, key, back }\`, and the element it's in gets it as a \`fil-event\` DOM event's \`detail\`.`,
    `- From the page, \`view.push(part, 'up', 4)\` and \`view.restart(part)\` push a part with physics (or \`'player'\`) and put it back where it started, \`view.send(part, state)\` sends a part to a state (by their names), \`view.play(name)\` plays a motion, \`view.animateText(part, 'in' | 'out')\` plays a text's letters in or out, \`view.playVideo(part, 'play' | 'pause' | 'stop')\` plays, pauses or stops a part's video, \`view.playParticles(part, 'play' | 'stop' | 'pause' | 'clear')\` starts, stops, pauses or clears a part's particles and \`view.lookThrough(camera)\` moves to a camera.`,
    '',
    '## Changing it',
    '',
    `- Its interactions, states, cameras and look are in \`${slug}.scene.js\` (its comment says what each field is). Change them there; the model file holds the meshes, materials and motions alone.`,
    `- A part is the object whose \`userData.fid\` is its id (\`view.root\` is the model).`,
    '',
    '## The files',
    '',
  ];
  for (const [path, text] of Object.entries(files))
    out.push(`### ${path}`, '', '```js', text.trimEnd(), '```', '');
  return out.join('\n');
}

/** Copy HTML, Copy React or Copy for Framer: one file, the runtime in it
    (`file` its model's name, `clips` its motions). */
export function oneFile(
  kind,
  { name = 'Scene', src, file, data, sources, set = {}, clips = [] },
) {
  if (kind === 'r3f')
    return r3fComponent({
      name,
      src,
      data,
      inline: bundleRuntime(
        { ...sources, [R3F_ENTRY]: R3F_SOURCE },
        R3F_ENTRY,
        [
          'createPlayer',
          'createTimelines',
          'timelineAction',
          'poseMotions',
          'rolesOf',
          'createTexts',
          'createVideos',
          'createParticles',
          'createWebs',
          'partShadersFrame',
          'checkBasis',
          'createSounds',
          'createLiveTexts',
          'soundsOf',
        ],
      ),
    });
  const inline = bundleRuntime(sources);
  if (kind === 'framer')
    return framerComponent({ name, src, file, data, clips, inline });
  return kind === 'react'
    ? reactComponent({ name, src, data, set, inline })
    : htmlPage({ name, src, data, set, inline });
}

// What a React Three Fiber model takes of the runtime: its player and
// motion roles, the scene's look and cameras being the host scene's own.
const R3F_ENTRY = 'filPlayer.js';
const R3F_SOURCE = `import { createPlayer as player } from './interact.js';
import { createTimelines as timelines, poseMotions as pose, timelineAction as action } from './timeline.js';
import { rolesOf as roles } from './motion.js';
import { createTexts as texts } from './textAnim.js';
import { createVideos as videos } from './videoPlay.js';
import { createParticles as particles } from './particlePlay.js';
import { createWebs as webs } from './webPlay.js';
import { partShadersFrame as shaders } from './shaderLib.js';
import { checkBasis as basis } from './basisCheck.js';
import { createSounds as sounds } from './soundPlay.js';
import { createLiveTexts as lives } from './liveText.js';
import { soundsOf as soundList } from './logic.js';
export const partShadersFrame = shaders;
export const createPlayer = player;
export const createTexts = texts;
export const createVideos = videos;
export const createParticles = particles;
export const createWebs = webs;
export const createTimelines = timelines;
export const timelineAction = action;
export const poseMotions = pose;
export const rolesOf = roles;
export const checkBasis = basis;
export const createSounds = sounds;
export const createLiveTexts = lives;
export const soundsOf = soundList;
`;

/** Copy React Three Fiber: the scene as a model for a <Canvas> of one's
    own, with its motions and every interaction (Fil's player, interact.js,
    bundled in), heard by R3F's pointer events; the host scene's lights and
    camera light and frame it. */
/** A photographed sky (look.js sky 'photo') as the R3F model lights your
    scene with it: its file (and a phone's), light, turn and background;
    null for another sky. */
export function r3fSky(raw) {
  if (!raw || raw.sky !== 'photo') return null;
  const l = normalLook(raw);
  if (!l.photo) return null;
  const bg = l.background.kind === 'sky';
  return {
    file: photoFile(l.photo),
    phone: photoFile(l.photo, true),
    strength: l.skyStrength,
    turn: l.skyRotation,
    background: bg,
    blur: bg ? l.background.blur : 0,
  };
}

export function r3fComponent({ name = 'Scene', src, data, inline }) {
  const M = componentOf(name).replace(/Scene$/, 'Model');
  const sky = r3fSky(data.look);
  // three's names, the player's with the model's own, in one import.
  const THREE = /^import \{([^}]*)\} from 'three';\n?/m;
  const names = new Set([
    'AnimationMixer',
    'Box3',
    'LoopOnce',
    'LoopRepeat',
    'Vector3',
    ...(sky ? ['EquirectangularReflectionMapping', 'PMREMGenerator'] : []),
    ...(inline.head.match(THREE)?.[1] || '').split(',').map((n) => n.trim()),
  ]);
  names.delete('');
  return `'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { ${[...names].sort().join(', ')} } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';${sky ? "\nimport { RGBELoader } from 'three/addons/loaders/RGBELoader.js';" : ''}
${inline.head.replace(THREE, '')}

/* ${name}, made in Fil's 3D editor, as a model for your own React Three Fiber
   <Canvas>: its motions and every interaction play (hover, click, press, keys, the page's
   scroll), its sounds heard from your camera once the page is first touched, and its texts
   show its variables as they change, lit and framed by your scene. Under the component: Fil's interaction player
   (interact.js and the files it imports), each file in a function of its own, then the
   scene's states and interactions. */

${inline.body}

// ${name}'s states and interactions.
const SCENE = ${literal(data)};
// Basis Universal's transcoder, for the model's KTX2 textures (one for the page), kept off ETC where the GPU draws it wrong.
const BASIS = 'https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/examples/jsm/libs/basis/';
let ktx2 = null;${
    sky
      ? `
// Its photographed sky (an HDRI): its file, a phone's, its light and turn, and whether it shows behind.
const SKY = ${literal(sky)};`
      : ''
  }

/** ${name} in your <Canvas> (<${M} position={[0, 0, 0]} />, any <primitive> prop).
    \`onEvent(e)\`: what it tells the page${tellsWords(data)} and each interaction set off
    ({ name, on, part }). \`onReady(model)\`: { root, trigger(name)${hearsWords(data)}, send(part, state),
    play(motion), animateText(part, 'in' | 'out'), playVideo(part, 'play' | 'pause' | 'stop'), playParticles(part, 'play' | 'stop' | 'pause' | 'clear'), mute(on), variables (as they are now), timeline (its scene timeline: at(seconds), play(), pause()), timelines (each by its name) }. \`keys\`, \`scroll\`, \`sound\`: false turns them off.${
      sky
        ? ' `sky`: its photographed sky lights your scene (its environment, and its background when it shows one), as in Fil; false leaves your own.'
        : ''
    } */
export default function ${M}({ src = ${js(src)}, clip = null, keys = true, scroll = true, sound = true, ${sky ? 'sky = true, ' : ''}onEvent, onReady, ...props }) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const heardFrom = useRef(camera);
  heardFrom.current = camera;
  const sounds = useRef(null);${
    sky
      ? `
  const scene = useThree((s) => s.scene);
  // Its photographed sky as your scene's light and reflections (1k on a phone), put back as it was when it goes.
  useEffect(() => {
    if (!sky) return;
    const was = { environment: scene.environment, environmentIntensity: scene.environmentIntensity, background: scene.background, backgroundBlurriness: scene.backgroundBlurriness, backgroundIntensity: scene.backgroundIntensity };
    const turn = (SKY.turn * Math.PI) / 180;
    const phone = window.innerWidth < 700 || matchMedia('(pointer: coarse)').matches;
    let live = true;
    let env = null;
    new RGBELoader().load(phone ? SKY.phone : SKY.file, (tex) => {
      if (!live) return tex.dispose();
      tex.mapping = EquirectangularReflectionMapping;
      const pmrem = new PMREMGenerator(gl);
      env = pmrem.fromEquirectangular(tex).texture;
      tex.dispose();
      pmrem.dispose();
      scene.environment = env;
      scene.environmentIntensity = SKY.strength;
      scene.environmentRotation.set(0, turn, 0);
      if (SKY.background) {
        scene.background = env;
        scene.backgroundBlurriness = SKY.blur;
        scene.backgroundIntensity = Math.max(0.05, SKY.strength);
        scene.backgroundRotation.set(0, turn, 0);
      }
    });
    return () => {
      live = false;
      if (env && scene.environment === env) Object.assign(scene, was);
      env?.dispose();
    };
  }, [scene, gl, sky]);`
      : ''
  }
  const gltf = useLoader(GLTFLoader, src, (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.setKTX2Loader((ktx2 ||= checkBasis(new KTX2Loader().setTranscoderPath(BASIS).detectSupport(gl), gl)));
  });
  const heard = useRef(onEvent);
  heard.current = onEvent;
  const ready = useRef(onReady);
  ready.current = onReady;
  const model = useMemo(() => {
    const root = gltf.scene;
    root.userData.fil = { ...(root.userData.fil || {}), ...SCENE };
    const clips = gltf.animations || [];
    const mixer = new AnimationMixer(root);
    const named = (n) => clips.find((c) => c.name === n) || clips.find((c) => c.name.toLowerCase() === String(n || '').toLowerCase()) || null;
    let playing = null;
    const play = (c, loop = true) => {
      if (!c) return;
      const a = mixer.clipAction(c);
      a.reset();
      a.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
      a.clampWhenFinished = !loop;
      if (playing && playing !== a) a.crossFadeFrom(playing, 0.25, false);
      a.play();
      playing = a;
    };
    const idle = named(clip) || named(rolesOf(clips.map((c) => c.name), SCENE.roles).idle);
    // A motion played once goes back to the idle one.
    mixer.addEventListener('finished', (e) => e.action === playing && idle && play(idle));
    if (idle) play(idle);
    const fid = (ref) => {
      let hit = null;
      root.traverse((o) => (hit ||= o.userData?.fid && (o.userData.fid === ref || o.name === ref) ? o : null));
      return hit;
    };
    const partOf = (id) => (id && fid(id) ? { id, name: fid(id).name || id } : null);
    const tell = (e) => heard.current?.(e);
    // Its texts' letters as they come in, and its timelines' parts and
    // motions (your scene's camera and lights stay yours): the first from
    // the start unless it waits, the others as its interactions play them.
    const texts = createTexts(root);
    texts.start();
    // The videos on its parts, those that play as it opens playing.
    const videos = createVideos(root);
    videos.start();
    // Its particles, drawn beside it once it's in the scene.
    const particles = createParticles(root);
    particles.start();
    // Its web pages' pictures (live pages are mountScene's: Copy HTML or React).
    const webs = createWebs(root);
    // Its texts that show its variables ({score}), drawn again as they change.
    const lives = createLiveTexts(root);
    const driven = new Map();
    const timelines = createTimelines(root, {
      text: (list) => {
        for (const x of list || []) texts.set(x.part, x.at, x.mode);
      },
      video: (list) => videos.set(list),
      particles: (list) => particles.set(list),
      motion: (list) => {
        if (list?.length && playing) {
          playing.stop();
          playing = null;
        }
        poseMotions(mixer, clips, list?.length ? list : null, driven);
        if (!list?.length && !playing && idle) play(idle);
      },
    });
    const kept = [SCENE.timeline && { ...SCENE.timeline, id: 'main' }, ...(SCENE.timelines || [])].filter(Boolean);
    for (const [id, t] of timelines)
      if (id === 'main' ? SCENE.timeline?.autoplay !== false : kept.find((x) => x.id === id)?.autoplay) {
        t.at(0);
        t.play();
      }
    const timeline = timelines.get('main') || null;
    const player = createPlayer(root, {
      clip: (n, loop) => play(named(n), loop),
      timeline: (a) => timelineAction(timelines, a, root),
      text: (part, mode) => texts.play(part, mode),
      video: (part, mode) => videos.play(part, mode),
      particles: (part, mode) => particles.play(part, mode),
      link: (url) => window.open(url, '_blank', 'noopener'),
      sound: (a) => sounds.current?.play(a, a.from ? fid(a.from) : null),
      silence: (a) => sounds.current?.stop(a.src || null),
      vars: (values, n) => {
        lives.set(values);
        if (n) tell({ name: 'variable', part: null, variable: n, value: values[n] });
      },
      emit: (n, e) => tell({ name: n, on: e.on, part: partOf(e.part) }),
      event: (e, back) => tell({ name: e.on, on: e.on, part: partOf(e.part), ...(e.key ? { key: e.key } : {}), ...(back ? { back: true } : {}) }),
    });
    const send = (part, state) => {
      const id = fid(part)?.userData.fid;
      const want = String(state ?? '').toLowerCase();
      const sid = want === 'base' ? 'base' : ((SCENE.states || {})[id] || []).find((s) => s.id === state || s.name.toLowerCase() === want)?.id;
      if (id && sid) player.send(id, sid);
    };
    const byName = Object.fromEntries([...timelines].map(([id, t]) => [kept.find((x) => x.id === id)?.name || id, t]));
    const animateText = (part, mode = 'in') => {
      const id = fid(part)?.userData.fid;
      if (id) texts.play(id, mode === 'out' ? 'out' : 'in');
    };
    const playVideo = (part, mode = 'play') => {
      const id = fid(part)?.userData.fid;
      if (id) videos.play(id, ['pause', 'stop'].includes(mode) ? mode : 'play');
    };
    const playParticles = (part, mode = 'play') => {
      const id = fid(part)?.userData.fid;
      if (id) particles.play(id, ['stop', 'pause', 'clear'].includes(mode) ? mode : 'play');
    };
    const api = {
      root,
      trigger: (n) => player.trigger(n),
      send,
      play: (n, loop = true) => play(named(n), loop),
      animateText,
      playVideo,
      playParticles,
      mute: (on = true) => sounds.current?.mute(on),
      get variables() {
        return player.variables || {};
      },
      timeline,
      timelines: byName,
    };
    return { root, mixer, player, timelines, texts, videos, particles, webs, lives, api };
  }, [gltf, clip]);
  const { root, mixer, player, timelines, texts, videos, particles, webs, lives, api } = model;
  useEffect(() => {
    ready.current?.(api);
    return () => {
      player.stop();
      for (const t of timelines.values()) t.stop();
      texts.stop();
      videos.dispose();
      particles.dispose();
      webs.dispose();
      lives.stop();
      mixer.stopAllAction();
    };
  }, [api, player, timelines, texts, videos, particles, webs, lives, mixer]);
  // Its sounds (soundPlay.js), heard from your camera, a part's nearer or further as it
  // moves: none until the page is first tapped, clicked or keyed, as browsers ask.
  useEffect(() => {
    const list = soundsOf(SCENE.events || []);
    if (!sound || !list.length) return;
    const s = createSounds({ size: new Box3().setFromObject(root).getSize(new Vector3()).length() / 2 || 1, camera: () => heardFrom.current, unlocked: !!navigator.userActivation?.hasBeenActive });
    s.preload(list);
    sounds.current = s;
    const touch = () => s.unlock();
    const kinds = ['pointerdown', 'keydown', 'touchstart'];
    for (const k of kinds) window.addEventListener(k, touch, { capture: true, passive: true });
    return () => {
      for (const k of kinds) window.removeEventListener(k, touch, { capture: true });
      if (sounds.current === s) sounds.current = null;
      s.dispose();
    };
  }, [root, sound]);
  // Its key interactions, on the page (not while typing in a field).
  useEffect(() => {
    if (!keys) return;
    const keyOf = (e) => (e.key === ' ' ? 'Space' : e.key);
    const typing = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''));
    const wanted = (e) => !typing(e.target) && (SCENE.events || []).some((x) => x.on === 'key' && String(x.key).toLowerCase() === keyOf(e).toLowerCase());
    const down = (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || !wanted(e)) return;
      e.preventDefault();
      player.key({ type: 'down', key: keyOf(e) });
    };
    const up = (e) => wanted(e) && player.key({ type: 'up', key: keyOf(e) });
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [player, keys]);
  // Its scroll interactions, as the page scrolls from top to bottom.
  useEffect(() => {
    if (!scroll || !(SCENE.events || []).some((e) => e.on === 'scroll')) return;
    const on = () => {
      const most = document.documentElement.scrollHeight - window.innerHeight;
      player.setScroll(most > 0 ? window.scrollY / most : 0);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [player, scroll]);
  useFrame((state, dt) => {
    // (A text's letters rising from under their line are cut along it.)
    state.gl.localClippingEnabled = true;
    mixer.update(dt);
    for (const t of timelines.values()) t.tick(dt);
    player.tick(dt);
    texts.tick(dt);
    videos.tick(dt);
    particles.tick(dt);
    webs.tick();
    sounds.current?.tick();
    // Its parts' shaders and material layers, on their own materials.
    partShadersFrame(root, null, { renderer: state.gl });
  });
  // (Where it meets the part too, for a part people drag.)
  const at = (e) => ({ object: e.object, x: e.pointer.x, y: e.pointer.y, ray: e.ray, point: e.point });
  return (
    <primitive
      object={root}
      {...props}
      onPointerMove={(e) => {
        player.pointer({ type: 'move', ...at(e) });
        document.body.style.cursor = player.wants(e.object) ? 'pointer' : '';
      }}
      onPointerOut={() => {
        player.pointer({ type: 'move', object: null });
        document.body.style.cursor = '';
      }}
      onPointerDown={(e) => {
        // A part dragged keeps the pointer until it's let go.
        if (player.pointer({ type: 'down', ...at(e) })) e.target.setPointerCapture?.(e.pointerId);
      }}
      onPointerUp={() => player.pointer({ type: 'up' })}
      onClick={(e) => player.pointer({ type: 'click', ...at(e) })}
    />
  );
}
`;
}

// A name the scene tells the page as a Framer event's prop ('open-checkout'
// → onOpenCheckout), past the events Framer and React have of their own.
const pascal = (n) => {
  const p =
    String(n)
      .split(/[^A-Za-z0-9]+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join('') || 'Event';
  return /^\d/.test(p) ? `Event${p}` : p;
};
const OWN_EVENTS =
  /^on(Tap|Click|Hover|Focus|Blur|Load|Change|Submit|Scroll|Wheel|Appear|Mouse|Pointer|Key|Drag|Touch|Pan|Context)/;
const handlerOf = (n) =>
  OWN_EVENTS.test(`on${pascal(n)}`) ? `onScene${pascal(n)}` : `on${pascal(n)}`;
const titleOf = (n) => {
  const t = String(n).replace(/[-_]+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : n;
};

/** Copy for Framer: the scene as a Framer code component, one file to
    paste into a code file of a Framer project. Its controls: its model (a
    GLB picked in Framer), background, drag
    to turn, spin, camera, motion, what moves its scroll interactions, its
    keys and what the page says to it; what it tells the page are events
    for Framer's interactions. On Framer's canvas it's drawn but still,
    drags and keys left to Framer. The runtime is bundled in (`inline`,
    bundleRuntime's), three.js imported by address (threeModule), as a code
    file has no import map; SSR safe: nothing runs until it's on a page. `src`
    its model's address ('' when it's picked in Framer: `file`), `clips` its
    motions. */
export function framerComponent({
  name = 'Scene',
  src = '',
  file = 'scene.glb',
  data,
  inline,
  clips = [],
}) {
  const C = componentOf(name);
  const label = String(name)
    .replace(/\*\//g, '')
    .replace(/[\r\n]+/g, ' ');
  const { tells, hears } = pageSignals(data.events);
  const cameras = (data.cameras || []).map((c) => [c.id, c.name || c.id]);
  const scrolled = hasScroll(data);
  const keys = [
    ...new Set(
      (data.events || [])
        .filter((e) => e.on === 'key' && e.key)
        .map((e) => e.key),
    ),
  ];
  const has = {
    camera: cameras.length > 0,
    motion: clips.length > 0,
    scroll: scrolled,
    keys: keys.length > 0,
    say: hears.length > 0,
  };
  const props = [
    'model?: string',
    'background?: boolean',
    'orbit?: boolean',
    'spin?: boolean',
    ...(has.camera ? ['camera?: string | null'] : []),
    ...(has.motion ? ['motion?: string | null'] : []),
    ...(has.scroll ? ['scroll?: "view" | "page"'] : []),
    ...(has.keys ? ['keys?: boolean'] : []),
    ...(has.say ? ['say?: string | null'] : []),
    ...tells.map((n) => `${handlerOf(n)}?: (e: SceneEvent) => void`),
    'style?: CSSProperties',
  ];
  const given = [
    `model = ${js(src || '')}`,
    'background = true',
    'orbit = true',
    'spin = false',
    ...(has.camera ? ['camera = null'] : []),
    ...(has.motion ? ['motion = null'] : []),
    ...(has.scroll ? ['scroll = "view"'] : []),
    ...(has.keys ? ['keys = true'] : []),
    ...(has.say ? ['say = null'] : []),
    'style',
  ];
  const options = [
    'src: model',
    'scene: SCENE',
    'background',
    'orbit: orbit && !still',
    'spin: spin && !still',
    ...(has.camera ? ['camera'] : []),
    ...(has.motion ? ['clip: motion'] : []),
    ...(has.scroll ? ['scroll'] : []),
    `keys: ${has.keys ? 'keys && ' : ''}!still`,
    ...(tells.length
      ? [
          "// What it tells the page: its event in Framer's interactions.",
          'onEvent: (e) => latest.current[EVENTS[e.name]]?.(e)',
        ]
      : []),
  ];
  const deps = [
    'model',
    'background',
    'orbit',
    'spin',
    ...(has.camera ? ['camera'] : []),
    ...(has.motion ? ['motion'] : []),
    ...(has.scroll ? ['scroll'] : []),
    ...(has.keys ? ['keys'] : []),
    'still',
  ];
  const control = (key, lines) =>
    `    ${key}: {\n${lines.map((l) => `        ${l},`).join('\n')}\n    },`;
  const controls = [
    control('model', [
      'type: ControlType.File',
      'title: "Model"',
      'allowedFileTypes: ["glb"]',
      `description: ${js(`Its GLB: pick ${file}, downloaded from Fil.`)}`,
    ]),
    control('background', [
      'type: ControlType.Enum',
      'title: "Background"',
      'options: [true, false]',
      'optionTitles: ["Its own", "None"]',
      'displaySegmentedControl: true',
      'defaultValue: true',
    ]),
    control('orbit', [
      'type: ControlType.Boolean',
      'title: "Drag to turn"',
      'defaultValue: true',
    ]),
    control('spin', [
      'type: ControlType.Boolean',
      'title: "Spin"',
      'defaultValue: false',
    ]),
    ...(has.camera
      ? [
          control('camera', [
            'type: ControlType.Enum',
            'title: "Camera"',
            `options: [null, ${cameras.map(([id]) => js(id)).join(', ')}]`,
            `optionTitles: ["Its first", ${cameras.map(([, n]) => js(n)).join(', ')}]`,
            'defaultValue: null',
          ]),
        ]
      : []),
    ...(has.motion
      ? [
          control('motion', [
            'type: ControlType.Enum',
            'title: "Motion"',
            `options: [null, ${clips.map((c) => js(c)).join(', ')}]`,
            `optionTitles: ["Its idle", ${clips.map((c) => js(c.replace(/_+/g, ' ').trim() || c)).join(', ')}]`,
            'defaultValue: null',
          ]),
        ]
      : []),
    ...(has.scroll
      ? [
          control('scroll', [
            'type: ControlType.Enum',
            'title: "Scroll"',
            'options: ["view", "page"]',
            'optionTitles: ["This frame", "The page"]',
            'displaySegmentedControl: true',
            'defaultValue: "view"',
            'description: "What moves its scroll interactions: this frame passing through the window, or the whole page."',
          ]),
        ]
      : []),
    ...(has.keys
      ? [
          control('keys', [
            'type: ControlType.Boolean',
            'title: "Keys"',
            'defaultValue: true',
            `description: ${js(`Its key interactions: ${keys.join(', ')}.`)}`,
          ]),
        ]
      : []),
    ...(has.say
      ? [
          control('say', [
            'type: ControlType.Enum',
            'title: "Say"',
            `options: [null, ${hears.map((n) => js(n)).join(', ')}]`,
            `optionTitles: ["Nothing", ${hears.map((n) => js(n)).join(', ')}]`,
            'defaultValue: null',
            'description: "Each name it\'s set to is said to the scene: set it in a variant, or by a variable."',
          ]),
        ]
      : []),
    ...tells.map((n) =>
      control(handlerOf(n), [
        'type: ControlType.EventHandler',
        `title: ${js(titleOf(n))}`,
      ]),
    ),
  ];
  const where = `Its model is ${file}, downloaded from Fil: pick it in Model.`;
  return `// @ts-nocheck (Fil's 3D runtime has no types here)
/* ${label}, made in Fil's 3D editor, as a Framer code component: three.js plays
   its look, cameras, motions and interactions, with controls for its model, background,
   camera and motion${tells.length ? ", and what it tells the page as events for Framer's interactions" : ''}.

   In Framer: Assets › Code › Create Code File, paste this over its code and save, then drag
   ${C} onto a page. ${where}

   three.js comes from jsDelivr. Under the component and its controls: the scene's data,
   then Fil's 3D runtime (filScene.js and the files it imports), each file in a function
   of its own. */
import { useEffect, useRef, type CSSProperties } from "react"
import { addPropertyControls, ControlType, useIsStaticRenderer } from "framer"
${inline.head.replace(/from '([^']+)';/g, (_, from) => `from ${js(threeModule(from))}`)}

type SceneEvent = { name: string; on: string; part: { id: string; name: string } | null; key?: string; back?: boolean }

interface Props {
${props.map((p) => `    ${p}`).join('\n')}
}

/**
 * ${label}
 *
 * @framerIntrinsicWidth 640
 * @framerIntrinsicHeight 400
 *
 * @framerSupportedLayoutWidth fixed
 * @framerSupportedLayoutHeight fixed
 */
export default function ${C}(props: Props) {
    const {
${given.map((g) => `        ${g},`).join('\n')}
    } = props
    // On Framer's canvas it's drawn but still: drags and keys are Framer's.
    const still = useIsStaticRenderer()
    const ref = useRef<HTMLDivElement>(null)${has.say ? '\n    const view = useRef(null)' : ''}${tells.length ? '\n    const latest = useRef(props)\n    latest.current = props' : ''}
    useEffect(() => {
        if (!model || !ref.current) return
        const v = mountScene(ref.current, {
${options.map((o) => (o.startsWith('//') ? `            ${o}` : `            ${o},`)).join('\n')}
        })${has.say ? '\n        view.current = v' : ''}
        return () => {${has.say ? '\n            view.current = null' : ''}
            v.dispose()
        }
    }, [${deps.join(', ')}])${
      has.say
        ? `
    // Say: each name it's set to, said to the scene (The page says).
    useEffect(() => {
        const v = view.current
        if (say && v) v.ready.then(() => v.trigger(say))
    }, [say])`
        : ''
    }
    return (
        <div ref={ref} style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", pointerEvents: still ? "none" : undefined, ...style }}>
            {!model && <p style={NOTE}>{${js(`Pick its model, ${file}, in Model.`)}}</p>}
        </div>
    )
}

${C}.displayName = ${js(label)}

addPropertyControls(${C}, {
${controls.join('\n')}
})

const NOTE: CSSProperties = { position: "absolute", inset: 0, display: "grid", placeItems: "center", margin: 0, padding: 16, textAlign: "center", font: "500 13px/1.4 system-ui, sans-serif", color: "rgba(128, 128, 128, 0.9)" }${
    tells.length
      ? `
// The names it tells the page, and each one's event.
const EVENTS = { ${tells.map((n) => `${js(n)}: ${js(handlerOf(n))}`).join(', ')} }`
      : ''
  }

// ${label}'s look, cameras, states and interactions.
const SCENE = ${literal(data)};

// Fil's 3D runtime.
${inline.body}
`;
}

/** Model `bytes`' fingerprint (SHA-256, its first 16 hex digits): whether
    it changed since a React app got its copy. */
export async function fingerprint(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d.slice(0, 8)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Where scene `key` (its node, and part) goes in a React app, from the
    app's record of its scenes (`scenes`, by key): the place it has there
    already, to update it as it is now (`updating`), else a new one named
    for `name`, numbered past another scene's of that name.
    { component, componentPath, modulePath, updating }. */
export function sitePlace(scenes = {}, key, name) {
  const had = scenes?.[key];
  if (had?.component && had.componentPath && had.modulePath)
    return {
      component: had.component,
      componentPath: had.componentPath,
      modulePath: had.modulePath,
      updating: true,
    };
  const taken = new Set(
    Object.entries(scenes || {})
      .filter(([k]) => k !== key)
      .map(([, s]) => s?.component),
  );
  const first = componentOf(name);
  let C = first;
  let n = 1;
  while (taken.has(C)) C = first.replace(/Scene$/, `${++n}Scene`);
  const slug = n > 1 ? `${slugOf(name)}-${n}` : slugOf(name);
  return {
    component: C,
    componentPath: `src/components/${C}.jsx`,
    modulePath: `src/components/${slug}.scene.js`,
    updating: false,
  };
}

/** The scene as a component in a Fil React app (Export › Code › Add to a
    React app), at `place` (sitePlace's: src/components/<Name>Scene.jsx with
    its data beside it), the runtime in src/fil-scene/. `src`: its model,
    the app's own copy in the library (facet:asset/<id>, which the app shows and
    downloads as it does its pictures), named `file`; `poster` its picture while
    it loads, the same way. */
export function siteFiles({
  name = 'Scene',
  src,
  file = src,
  poster = null,
  data,
  sources,
  parts = {},
  clips = [],
  set: given = {},
  place = sitePlace({}, '', name),
}) {
  const set = poster ? { ...given, poster } : given;
  const slug = place.modulePath
    .split('/')
    .pop()
    .replace(/\.scene\.js$/, '');
  const up = place.componentPath.split('/').length - 2;
  return {
    ...runtimeFiles(sources, 'src/fil-scene'),
    [place.modulePath]: sceneModule(data, { name, file, parts, clips }),
    [place.componentPath]: reactComponent({
      name,
      src,
      data,
      set,
      slug,
      component: place.component,
      runtime: `${'../'.repeat(up)}fil-scene/index.js`,
    }),
  };
}

/** A download's files ({ path: text or bytes }): 'html', a folder with
    its page; 'react', a React app (Vite) with the component in it. `glb`:
    the model's bytes; `poster` ({ bytes, ext }) its picture while it
    loads; `videos` ([{ file, bytes }]) its parts' videos, each at `file`
    beside the page (in a React app, its public folder), where `data`
    says they are. */
export function projectFiles(
  kind,
  {
    name = 'Scene',
    data,
    sources,
    types = null,
    glb,
    poster = null,
    videos = [],
    parts = {},
    clips = [],
    set: given = {},
  },
) {
  const slug = slugOf(name);
  const file = `${slug}.glb`;
  const art = poster ? `poster.${poster.ext}` : null;
  const module = sceneModule(data, { name, file, parts, clips });
  if (kind === 'react') {
    const C = componentOf(name);
    return {
      'package.json':
        JSON.stringify(
          {
            name: `${slug}-scene`,
            private: true,
            version: '0.1.0',
            type: 'module',
            scripts: {
              dev: 'vite',
              build: 'vite build',
              preview: 'vite preview',
            },
            dependencies: { ...REACT, three: `~${THREE_VERSION}` },
            devDependencies: VITE,
          },
          null,
          2,
        ) + '\n',
      'vite.config.js': `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n});\n`,
      'index.html': `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>${esc(name)}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n`,
      'src/main.jsx': `import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.jsx';\n\ncreateRoot(document.getElementById('root')).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n);\n`,
      'src/App.jsx': storyOf(data)
        ? storyApp(C, name, storyOf(data))
        : `import ${C} from './${C}.jsx';\n\nexport default function App() {\n  return (\n    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, fontFamily: 'system-ui, sans-serif' }}>\n      <${C} style={{ maxWidth: 1100 }} />\n    </main>\n  );\n}\n`,
      [`src/${C}.jsx`]: reactComponent({
        name,
        src: `/${file}`,
        data,
        set: art ? { ...given, poster: `/${art}` } : given,
        slug,
      }),
      [`src/${slug}.scene.js`]: module,
      ...runtimeFiles(sources, 'src/fil-scene'),
      ...(types ? { 'src/fil-scene/index.d.ts': types } : {}),
      [`public/${file}`]: glb,
      ...(art ? { [`public/${art}`]: poster.bytes } : {}),
      ...Object.fromEntries(videos.map((v) => [`public/${v.file}`, v.bytes])),
      'README.md': `# ${String(name).replace(/[\r\n#]+/g, ' ')}\n\nA 3D scene made in Fil's 3D editor, as a React component drawn with three.js: its look, cameras, motions and interactions.\n\n\`\`\`\nnpm install\nnpm run dev\n\`\`\`\n\n- \`src/${C}.jsx\` is the component: copy it, \`src/${slug}.scene.js\` and \`src/fil-scene/\` into any React app, and \`public/${file}\` where it serves files.\n- \`src/${slug}.scene.js\` holds its interactions, states, cameras and look: change them there.\n- \`src/fil-scene/\` is Fil's 3D runtime (\`mountScene\`), the source as it is in Fil.\n`,
    };
  }
  return {
    'index.html': htmlPage({
      name,
      src: `./${file}`,
      data,
      set: art ? { ...given, poster: `./${art}` } : given,
      slug,
    }),
    [`${slug}.scene.js`]: module,
    ...runtimeFiles(sources),
    ...(types ? { 'fil-scene/index.d.ts': types } : {}),
    [file]: glb,
    ...(art ? { [art]: poster.bytes } : {}),
    ...Object.fromEntries(videos.map((v) => [v.file, v.bytes])),
    'README.md': `# ${String(name).replace(/[\r\n#]+/g, ' ')}\n\nA 3D scene made in Fil's 3D editor, drawn with three.js: its look, cameras, motions and interactions.\n\nServe this folder and open it (a browser won't load the model from a file on its own):\n\n\`\`\`\nnpx serve .\n\`\`\`\n\n- \`${slug}.scene.js\` holds its interactions, states, cameras and look: change them there.\n- \`fil-scene/\` is Fil's 3D runtime (\`mountScene\`), the source as it is in Fil; three.js comes from a CDN (the import map in \`index.html\`).\n`,
  };
}

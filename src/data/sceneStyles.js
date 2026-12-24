/* Scene styles: Fil's own HTML motion design scenes, five seconds each,
   in public/video-kit/3/scenes/<id>.html with a picture of each at
   <id>.jpg, in families that each have a motion design language of their
   own (SCENE_FAMILIES): Canvas tells a launch with Fil's own canvas
   (nodes, threads, runs), Kinetic type with type alone, Product UI with
   the person's screenshots in its picture slots. Each style is one device
   of a launch film: the video editor's Insert tab offers them
   as scenes whose words, colours, mode and fonts can be changed
   (src/backend/video/scene.js). `fits` says what kind of message the style carries best, for
   Claude picking one. */

export const SCENE_KIT = 'kit:3/scenes/';

/** The families scene styles come in, each its own motion design language. */
export const SCENE_FAMILIES = [
  {
    id: 'canvas',
    name: 'Canvas',
    about: 'Told with Fil’s own canvas: nodes, threads and runs.',
  },
  {
    id: 'type',
    name: 'Kinetic type',
    about: 'The type is the picture: big words that move with weight.',
  },
  {
    id: 'ui',
    name: 'Product UI',
    about: 'Your screenshots in clean frames, with camera moves and callouts.',
  },
];
export const FAMILY_BY_ID = Object.fromEntries(
  SCENE_FAMILIES.map((f) => [f.id, f]),
);

const CANVAS_STYLES = [
  {
    id: 'compare',
    name: 'Days to minutes',
    about:
      'Three days of steps by hand fill a timeline, night by night; then they fold into a sliver of twenty minutes with Fil as the headline lands.',
    fits: 'the hook, the problem, time saved, a before and after',
  },
  {
    id: 'strike',
    name: 'Cross it out',
    about:
      'One thread strikes through the pile of files a launch takes by hand, pulls taut into a wire, and the film opens on it.',
    fits: 'the problem, before and after, simplicity, replacing busywork',
  },
  {
    id: 'pulse',
    name: 'Run',
    about:
      'Run is pressed and one pulse travels the threads; each node resolves its result as the next words of the headline land.',
    fits: 'cause and effect, the turn, pressing go, it just works',
  },
  {
    id: 'thread',
    name: 'One thread',
    about:
      'The camera follows one thread from an idea through pictures and a film to a site, each node filling as the thread reaches it, then pulls back to the whole chain.',
    fits: 'the name and its line, how it works, steps that connect',
  },
  {
    id: 'generate-all',
    name: 'Generate all',
    about:
      'Generate all is pressed and the camera pulls back as a whole workflow fills step by step, from the script to the finished cut, every node showing its result.',
    fits: 'automation, many steps at once, a pipeline, speed',
  },
  {
    id: 'branch',
    name: 'Every format',
    about:
      'A document node sends a thread to each of five output cards (a poster, a film, a post, a page, a 3D model), each landing with its own picture, and pulses run the threads as the headline lands.',
    fits: 'one thing becoming many, formats, reach, write once',
  },
  {
    id: 'agent',
    name: 'Change a step',
    about:
      'A step is swapped from its menu and only its branch runs again; every other node is marked kept and the edit picks up the new take.',
    fits: 'editing, iteration, control, changing one thing',
  },
  {
    id: 'models',
    name: 'Every model',
    about:
      'Each model plugs into one node and fills its part in turn (a picture, a film, a voice) until the words model writes the headline.',
    fits: 'choice, integrations, the best tools for each job',
  },
  {
    id: 'inline',
    name: 'Sentence to nodes',
    about:
      'The nouns of a sentence turn into nodes, threads branch between them and their outputs drop out below, the film feeding the site.',
    fits: 'the pitch, one thing becoming others, how it works',
  },
  {
    id: 'ribbon',
    name: 'Pull it through',
    about:
      'The headline rides a slack thread from a prompt that pulls taut into a film node, and the film resolves as a pulse runs through.',
    fits: 'the brand line, connection, from an idea to a result',
  },
  {
    id: 'pull-back',
    name: 'Everything follows',
    about:
      'A swatch changes on the moodboard and, as the camera pulls back, the change runs down the threads through scenes, film, site and posts.',
    fits: 'consistency, one change everywhere, a system',
  },
  {
    id: 'brand-swap',
    name: 'Brand colours',
    about:
      'A colour is picked on the brand node and runs down the threads, restyling each scene in turn.',
    fits: 'personalisation, themes, brand, every scene in your colours',
  },
  {
    id: 'cursors',
    name: 'Side by side',
    about:
      'Two people build a poster at the same time, one setting the words and one placing the tiles, then the camera pulls back to the brief and brand feeding it.',
    fits: 'collaboration, teams, real time',
  },
  {
    id: 'lens',
    name: 'Versions',
    about:
      'An earlier version is picked from a node’s history and run again; the new take branches from it and joins every version kept.',
    fits: 'history, nothing lost, trying again',
  },
  {
    id: 'timeline',
    name: 'Cut together',
    about:
      'Clips drop into a timeline and close their gaps, the playhead runs the cut and the export lands at no cost.',
    fits: 'editing, assembling, it comes together',
  },
  {
    id: 'publish',
    name: 'Live',
    about:
      'Publish is pressed, the page’s thread draws its address and goes live, and people arrive along the threads.',
    fits: 'launch, going live, sharing, reach, the proof',
  },
  {
    id: 'mark',
    name: 'The mark',
    about:
      'Three pieces of work fold into the faces of the logo cube, the name slides out beside it, then the line and where to get it.',
    fits: 'the close: the name, the line, where to get it',
  },
];
const TYPE_STYLES = [
  {
    id: 'kt-hook',
    name: 'Knock-on',
    about:
      'The set-up rises in big, a word at a time, then shrinks and steps back as its payoff comes up under it at twice the size, and a small kicker follows.',
    fits: 'the hook: a set-up and its payoff, a promise or a question',
  },
  {
    id: 'kt-problem',
    name: 'Gives way',
    about:
      'The old way’s steps hang between two points as a chain of words that sags with each one, until the weakest link snaps and the headline drops into the gap.',
    fits: 'the problem: a slow, many-step process that breaks down',
  },
  {
    id: 'kt-shift',
    name: 'Through the old',
    about:
      'The camera dives through a closed letter of the old phrase and comes out on the new one, waiting inside it.',
    fits: 'the turn: the old way to the new, from this to that',
  },
  {
    id: 'kt-name',
    name: 'Out from behind',
    about:
      'The logo turns in at the centre, then slides aside as the name slides out from behind it and the line follows.',
    fits: 'the product’s name and what it is, with its logo',
  },
  {
    id: 'kt-feature',
    name: 'Sorts itself',
    about:
      'Two words of the line start in each other’s places and swap on crossing arcs, so the sentence sorts itself out.',
    fits: 'a feature about sorting or putting things in order, in a line that still reads with two words swapped',
  },
  {
    id: 'kt-list',
    name: 'Lined up',
    about:
      'Each feature rises big, low in the frame, and is carried up into its numbered line of a list, the next already rising; then the headline lands under the list.',
    fits: 'three features or three things it makes, and what they add up to',
  },
  {
    id: 'kt-number',
    name: 'Closing the gap',
    about:
      'The number’s figures come in from either side and slam together, knocking its unit up beside them; what it means rises under it, and its payoff closes up into full ink.',
    fits: 'the proof: one number that says it all, a time, a count or a price',
  },
  {
    id: 'kt-quote',
    name: 'Word for word',
    about:
      'A quote is said phrase by phrase, each line rising into place as the camera steps back, then the name and role land under it.',
    fits: 'a customer’s or a user’s words',
  },
  {
    id: 'kt-line',
    name: 'Justified',
    about:
      'The line is set as a stacked poster, every row scaled to one width, the rows sliding in from alternating sides into one block and a full stop rolling in.',
    fits: 'the film’s one line to remember',
  },
  {
    id: 'kt-end',
    name: 'Close ranks',
    about:
      'The name’s letters, spread wide, close ranks into the wordmark as the logo turns in beside it; the line rises under it, then where to get it, and the logo presses in like a seal.',
    fits: 'the close: the name, the line and where to get it, with the logo',
  },
];
const UI_STYLES = [
  {
    id: 'ui-hero',
    name: 'Out of the screen',
    about:
      'The screenshot opens full frame and the camera pulls back out of it into a window as the headline lands in two beats.',
    fits: 'the hook, or introducing the product over its screen',
  },
  {
    id: 'ui-compare',
    name: 'Room to think',
    about:
      'A space opens in the middle of the before screenshot and grows into the after, then the old one docks beside it.',
    fits: 'a redesign, a cleanup or any before and after',
  },
  {
    id: 'ui-features',
    name: 'In step',
    about:
      'The screenshot’s window turns toward a numbered list, and as each feature lights up its part of the picture lifts out of the window, one at a time.',
    fits: 'how it works: three features, shown on the product’s own screen',
  },
  {
    id: 'ui-scroll',
    name: 'A scroll away',
    about:
      'The window rises out of a tilt under a stepped headline, its page scrolls home to the top, and the camera pushes in.',
    fits: 'everything in one place: a library, a feed, all your work',
  },
  {
    id: 'ui-phone',
    name: 'Unlocked',
    about:
      'A close-up lock screen unlocks into the phone screenshot, the camera pulls back as the phone turns beside the headline, and a notification drops in.',
    fits: 'a phone app, or work that goes with you',
  },
];

export const SCENE_STYLES = [
  ...CANVAS_STYLES.map((s) => ({ ...s, family: 'canvas' })),
  ...TYPE_STYLES.map((s) => ({ ...s, family: 'type' })),
  ...UI_STYLES.map((s) => ({ ...s, family: 'ui' })),
];

export const SCENE_BY_ID = Object.fromEntries(
  SCENE_STYLES.map((s) => [s.id, s]),
);
/** The scene style a clip's file names, in any kit (clips made before a
    style moved to a newer kit keep their file), or null. */
export const sceneIdOf = (asset) =>
  /^kit:\d+\/scenes\/([\w-]+)\.html$/.exec(String(asset || ''))?.[1] || null;

/* Looks: the colours a whole launch film's scenes share, each with a dark
   and a light side (a scene's mode picks which), set as each scene's :root
   variables (scene.js): --bg … --accent-ink, and --c1/--c2/--c3, three
   small marks' colours (Fil's own are its cube's amber, rose and sky).
   Fil's own look first. */
const LOOK = (id, name, about, dark, light) => ({
  id,
  name,
  about,
  dark,
  light,
});
const pal = (bg, ink, muted, card, line, accent, accentInk, c1, c2, c3) => ({
  '--bg': bg,
  '--ink': ink,
  '--muted': muted,
  '--card': card,
  '--line': line,
  '--accent': accent,
  '--accent-ink': accentInk,
  '--c1': c1,
  '--c2': c2,
  '--c3': c3,
});
export const SCENE_LOOKS = [
  LOOK(
    'fil',
    'Fil',
    'Fil’s own: near-black or soft white, a periwinkle accent, amber, rose and sky marks.',
    pal(
      '#08090a',
      '#f3f4f5',
      '#8a8e96',
      '#141518',
      '#26282c',
      '#a3abff',
      '#0b0c10',
      '#efb36c',
      '#ef7d9b',
      '#82c1ee',
    ),
    pal(
      '#f5f5f3',
      '#111215',
      '#6a6e75',
      '#ffffff',
      '#dddcd8',
      '#5560e0',
      '#ffffff',
      '#e39a45',
      '#e2617f',
      '#4f9fd8',
    ),
  ),
  LOOK(
    'volt',
    'Volt',
    'Graphite with an electric lime accent, or cool white with a deep green one.',
    pal(
      '#0c0d0a',
      '#f1f3ea',
      '#8b8f80',
      '#16180f',
      '#2a2d22',
      '#c6f432',
      '#0c0d0a',
      '#f5d742',
      '#7ee0a1',
      '#67c8f0',
    ),
    pal(
      '#f3f4ee',
      '#12140d',
      '#686c5f',
      '#ffffff',
      '#dcdfd2',
      '#3f7d0a',
      '#ffffff',
      '#c99a0e',
      '#2f9e5f',
      '#2f86b8',
    ),
  ),
  LOOK(
    'cobalt',
    'Cobalt',
    'Deep navy with a warm yellow accent, or white with a cobalt one.',
    pal(
      '#070b24',
      '#eef0ff',
      '#8f97c7',
      '#10173d',
      '#222c5e',
      '#ffd24a',
      '#141414',
      '#ffd24a',
      '#ff8fa3',
      '#7fb2ff',
    ),
    pal(
      '#f2f4fd',
      '#0b1340',
      '#5f679a',
      '#ffffff',
      '#d7dcf3',
      '#2338d9',
      '#ffffff',
      '#e0a800',
      '#e24f6c',
      '#2f6fe0',
    ),
  ),
  LOOK(
    'rose',
    'Rose',
    'Dark plum with a pink accent, or blush white with a raspberry one.',
    pal(
      '#130d11',
      '#f8eef3',
      '#a1909a',
      '#1f161c',
      '#35262f',
      '#ff7ab6',
      '#130d11',
      '#ffb38a',
      '#ff7ab6',
      '#b39cff',
    ),
    pal(
      '#fbf3f6',
      '#1d1218',
      '#806a75',
      '#ffffff',
      '#ecdae2',
      '#d0306f',
      '#ffffff',
      '#e0794a',
      '#d0306f',
      '#7c5cdf',
    ),
  ),
  LOOK(
    'sage',
    'Sage',
    'Forest dark with a mint accent, or sage paper with a forest-green one.',
    pal(
      '#0b120e',
      '#e9f1eb',
      '#86978c',
      '#142019',
      '#24342a',
      '#7bdca3',
      '#0b120e',
      '#e7c46a',
      '#e8917a',
      '#7cc4c9',
    ),
    pal(
      '#eef2ec',
      '#13251b',
      '#637568',
      '#f9fbf8',
      '#d3ddd2',
      '#1f7a4d',
      '#ffffff',
      '#b88a1c',
      '#c0573f',
      '#2f8a93',
    ),
  ),
  LOOK(
    'mono',
    'Mono',
    'Black and white with one signal-red accent.',
    pal(
      '#000000',
      '#ffffff',
      '#8a8a8a',
      '#111111',
      '#262626',
      '#ff3b2f',
      '#ffffff',
      '#ffffff',
      '#ff3b2f',
      '#8a8a8a',
    ),
    pal(
      '#ffffff',
      '#0b0b0b',
      '#7a7a7a',
      '#f4f4f4',
      '#e3e3e3',
      '#ff3b2f',
      '#ffffff',
      '#0b0b0b',
      '#ff3b2f',
      '#9a9a9a',
    ),
  ),
];
/** A whole film's brand as a scene clip's changes (scene.js): look `look`'s
    colours on both sides, mode `mode` and pairing `pair`'s fonts; any of
    them left out stays the scene's own. */
export const brandCustom = ({ look, mode, pair } = {}) => ({
  ...(look ? { v: { ...look.light }, vd: { ...look.dark } } : {}),
  ...(mode ? { m: mode } : {}),
  ...(pair ? { f: { ...pair.fonts } } : {}),
});

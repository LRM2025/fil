// Fil's 3D runtime (fil-scene/index.js): a 3D scene made in Fil's 3D editor,
// drawn on any page with its look, cameras, motions and interactions.
import type {
  AnimationClip,
  Object3D,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** What a scene tells the page, or an interaction set off. */
export interface SceneEvent {
  /** A name it tells the page ('open-checkout'), or the interaction's kind ('click'). */
  name: string;
  /** The interaction's kind: 'hover', 'click', 'press', 'key', 'scroll', 'start', 'follow', 'page', 'change' or 'drag' (none for a variable's change). */
  on?: string;
  /** The part it was on, if any. */
  part: { id: string; name: string } | null;
  /** The key, for a key interaction. */
  key?: string;
  /** True when a toggled interaction goes back. */
  back?: boolean;
  /** With name 'variable': the variable that changed, and its value now. */
  variable?: string;
  value?: number | string | boolean;
}

/** A scene's data, as its <name>.scene.js exports it: its look, cameras, states, interactions, scene timeline, parts' shaders and material layers, and motion roles. */
export type SceneData = Record<string, unknown>;

export interface MountOptions {
  /** The model: a GLB's address, as an <img>'s src. */
  src: string;
  /** Its look, cameras, states and interactions (its .scene.js); else those in the model file. */
  scene?: SceneData;
  /** false: see-through, the model and its shadow over the page. */
  background?: boolean;
  /** false: dragging doesn't turn it. */
  orbit?: boolean;
  /** true: it turns slowly by itself. */
  spin?: boolean;
  /** The camera it's seen through first (its id or name); else its first, else three-quarters. */
  camera?: string | null;
  /** The motion that loops (its name); else its idle. */
  clip?: string | null;
  /** What moves its scroll interactions: the element passing through the window ('view', the default), the whole page ('page'), the page's sections ('sections': a scroll story), the wheel over it ('wheel'), or nothing but setScroll ('none'). */
  scroll?: 'view' | 'page' | 'sections' | 'wheel' | 'none';
  /** With scroll 'sections': the page's sections in order (a selector, or the elements). Each brings the next of its cameras as its middle reaches the window's middle, held there as long as the scroll interaction says. */
  sections?: string | ArrayLike<Element>;
  /** Whether the wheel and a pinch zoom it (on with scroll 'wheel' and no scroll interactions). */
  zoom?: boolean;
  /** false: its key interactions don't listen, nor does its player (WASD or the arrows, Space, Shift; a stick and a jump button on a touch screen). */
  keys?: boolean;
  /** Where Rapier is, for a scene with physics: an address of its ES module, a list tried in turn, or a function giving the module (else jsDelivr's, then unpkg's). Loaded only for a scene with physics. */
  physics?: string | string[] | (() => Promise<unknown>);
  /** Where Draco's decoder is, for models compressed with it. */
  draco?: string;
  /** Where Basis Universal's transcoder is, for KTX2 textures: an address, or a list tried in turn (else three's, from jsDelivr, then unpkg). Where none can be had, the model is drawn without them. */
  basis?: string | string[];
  /** false: on a phone, its full pixel ratio and shaders (else at most 1.5 pixels a point, less while it can't keep up, its shaders' noise in less detail). */
  budget?: boolean;
  /** A picture of it shown while it loads, fading once it's drawn. */
  poster?: string | null;
  /** A video's or a web page picture's address from its src (its parts' videos and pages); else the src as it is. */
  fileSrc?: (src: string) => string | Promise<string>;
  /** The same as fileSrc. */
  videoSrc?: (src: string) => string | Promise<string>;
  /** A link interaction (else it opens in a new tab). */
  onLink?: (url: string) => void;
  /** What it tells the page, each interaction set off and each variable as it changes. */
  onEvent?: (e: SceneEvent) => void;
  /** false: its sounds don't play (else from the page's first tap, click or key). */
  sound?: boolean;
  /** false: no mute button in its corner (a scene with sounds has one). */
  muteButton?: boolean;
}

/** How a timeline plays when told to: backward, once, over and over or back and forth, a number of times (none: forever), after a delay in seconds. */
export interface TimelinePlay {
  reverse?: boolean;
  repeat?: 'once' | 'loop' | 'yoyo';
  count?: number;
  delay?: number;
}

/** A scene's timeline: its parts, lights, look, camera and motions keyed over time. */
export interface SceneTimeline {
  /** Its name, as the editor shows it. */
  name?: string;
  /** Plays on from where it is (from the start once a timeline that plays once has ended), or as `how` says. */
  play(how?: TimelinePlay): void;
  pause(): void;
  /** Back to its start, and held there. */
  rewind(): void;
  /** Shows it at `seconds`, or at the marker of that name. */
  seek(seconds: number | string): void;
  readonly time: number;
  readonly length: number;
  readonly playing: boolean;
}

export interface SceneView {
  /** Resolves once the model is loaded and drawn. */
  ready: Promise<void>;
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  controls: OrbitControls;
  /** The model's motions. */
  clips: AnimationClip[];
  /** The model: a part is the object whose userData.fid is its id. */
  readonly root: Object3D | null;
  /** Plays motion `name`, looping unless `loop` is false (then back to its idle). */
  play(name: string, loop?: boolean): void;
  /** Moves the view to camera `camera` (its id or name) in `seconds`. */
  lookThrough(camera: string, seconds?: number): void;
  /** Sends part `part` to state `state` (ids or names; 'base' is as it was). */
  send(part: string, state: string): void;
  /** Plays text part `part`'s (id or name) letters in, or out, as its text animation says. */
  animateText(part: string, mode?: 'in' | 'out'): void;
  /** Plays, pauses or stops the video on part `part` (id or name). */
  playVideo(part: string, mode?: 'play' | 'pause' | 'stop'): void;
  /** Starts, stops, pauses or clears the particles from part `part` (id or name). */
  playParticles(part: string, mode?: 'play' | 'stop' | 'pause' | 'clear'): void;
  /** Pushes part `part` (id or name, or 'player') with physics up, away from the player, the way it faces, or along [x, y, z], at `speed` m/s. */
  push(
    part: string,
    dir?: 'up' | 'away' | 'forward' | [number, number, number],
    speed?: number,
  ): void;
  /** Puts part `part` (id or name, or 'player') back where it started; none: everything. */
  restart(part?: string | null): void;
  /** Listens for `name` (a name it tells the page, or a kind like 'click'; '*' for all); returns what stops it. */
  on(name: string, fn: (e: SceneEvent) => void): () => void;
  /** The page says `name`: the interactions waiting for it run. Returns how many did. */
  trigger(name: string): number;
  /** Its scroll interactions as far along as `k` (0 to 1). */
  setScroll(k: number): void;
  /** What moves its scroll interactions from now on (as the `scroll` option). */
  scrollWith(mode: 'view' | 'page' | 'sections' | 'wheel' | 'none'): void;
  /** Its variables as they are now, by name. */
  readonly variables: Record<string, number | string | boolean>;
  /** Sets variable `name` as a Set a variable action would (what waits on it runs, texts showing it change); whether it changed. */
  setVariable(name: string, value: number | string | boolean): boolean;
  /** Mutes its sounds, or (false) lets them be heard again. */
  mute(on?: boolean): void;
  readonly muted: boolean;
  /** Its first scene timeline once loaded (it plays from the start unless it was set to wait); null without one. */
  timeline: SceneTimeline | null;
  /** Each of its timelines by its name, once loaded (its interactions play them too). */
  timelines: Record<string, SceneTimeline>;
  /** Stops it and frees what it holds (a React effect's cleanup). */
  dispose(): void;
}

/** Draws the scene inside element `host`, filling it. */
export function mountScene(host: HTMLElement, options: MountOptions): SceneView;
/** Where three's Basis Universal transcoder is on its CDNs (the `basis` option's default). */
export const BASIS: string[];
/** The pixel ratio a phone's scene draws at next, from the gaps (ms) between its last frames. */
export function budgetRatio(gaps: number[], ratio: number): number;
/** Whether most of the gaps (ms) between a phone's last frames are longer than a frame of 45 a second. */
export function budgetSlow(gaps: number[]): boolean;
/** The most triangles of a scene a phone draws a floor reflection for. */
export const REFLECT_MOST: number;

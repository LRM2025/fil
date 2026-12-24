/* Rive animations on the canvas. A Rive file (.riv: Rive's runtime file,
   its artboards with their animations and state machines) dropped, pasted,
   picked or linked comes in as a library file of kind 'file' told apart by
   its row's type, as a Lottie is (lottieFile.js), and plays on its node
   (RiveView.jsx) through Rive's own runtime, its WebAssembly served from
   the studio. Its bytes are kept as they came, so it downloads as the same
   file. Pure. */

// Rive has no registered type; this one names it on the row.
export const RIVE_MIME = 'application/x-rive';
// The most of a Rive file read to play it.
export const RIVE_MAX = 60 * 1024 * 1024;

/** Whether library file `a` is a Rive animation. */
export const isRiveAsset = (a) =>
  a?.kind === 'file' && a.mime_type === RIVE_MIME;

/** Whether `bytes` (the start of a file is enough) are a Rive file: its
    runtime files begin "RIVE". */
export function isRiveBytes(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  return (
    b.length > 4 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x56 &&
    b[3] === 0x45
  );
}

/** Rive file `bytes`' format version, { major, minor }, read from its
    header (two variable-length numbers after "RIVE"), or null. */
export function riveVersion(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (!isRiveBytes(b)) return null;
  let at = 4;
  const uint = () => {
    let n = 0,
      shift = 0;
    for (let i = 0; i < 5 && at < b.length; i++) {
      const x = b[at++];
      n += (x & 0x7f) * 2 ** shift;
      if (!(x & 0x80)) return n;
      shift += 7;
    }
    return null;
  };
  const major = uint(),
    minor = uint();
  return major == null || minor == null ? null : { major, minor };
}

/** File `f` (dropped, pasted, picked or linked) as a Rive animation: its
    file typed as one ({ file, bytes }), null when it isn't one. A .riv
    that isn't one throws, saying why. */
export async function riveFileOf(f) {
  const name = f.name || '';
  const named = /\.riv$/i.test(name) || f.type === RIVE_MIME;
  if (!named) {
    // A link whose name says nothing (a CDN address): by its first bytes.
    if (
      f.size < 8 ||
      f.size > RIVE_MAX ||
      (f.type && !/^application\/octet-stream$|^binary\//.test(f.type))
    )
      return null;
    if (!isRiveBytes(new Uint8Array(await f.slice(0, 8).arrayBuffer())))
      return null;
  }
  if (f.size > RIVE_MAX)
    throw new Error(
      `${name} is too large to play: a Rive file can be up to ${RIVE_MAX / 1048576} MB.`,
    );
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (!isRiveBytes(bytes))
    throw new Error(
      `${name} isn’t a Rive file. Export it from Rive as a .riv (Export › For runtime).`,
    );
  const file = new File(
    [bytes],
    named ? name : `${name.replace(/\.[^.]*$/, '') || 'Rive animation'}.riv`,
    { type: RIVE_MIME },
  );
  return { file, bytes };
}

/** What a Rive file's artboard `a` (the runtime's contents) can play: its
    state machines first, then its animations, as [{ kind, name }]. */
export function riveChoices(a) {
  return [
    ...(a?.stateMachines || []).map((s) => ({
      kind: 'machine',
      name: s.name ?? s,
    })),
    ...(a?.animations || []).map((n) => ({
      kind: 'animation',
      name: n?.name ?? n,
    })),
  ].filter((c) => typeof c.name === 'string' && c.name);
}

/** What artboard `a` plays first: its first state machine, as Rive's editor
    does (interactive), else its first animation; null when it has neither. */
export const riveDefault = (a) => riveChoices(a)[0] || null;

// What each Rive file's full view plays now, by file id: { artboard,
// choice: { kind, name } } (RiveView.jsx), for its Export video to start
// on (MotionExport.jsx).
const playing = new Map();
/** Rive file `id`'s full view plays `now` ({ artboard, choice }). */
export const rivePlays = (id, now) => void playing.set(id, now);
/** What Rive file `id`'s full view plays, or null. */
export const rivePlaying = (id) => playing.get(id) || null;

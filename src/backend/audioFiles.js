/* Sound files people drop or pick in the studio: WAV, MP3, M4A/AAC, OGG
   and FLAC, named by the browser's type or else the file's extension (the
   MCP server reads agents' files by their bytes, server/mediaFiles.js). */

const BY_TYPE = {
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/mpeg': 'audio/mpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/mp4': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/aac': 'audio/aac',
  'audio/x-aac': 'audio/aac',
  'audio/ogg': 'audio/ogg',
  'audio/opus': 'audio/ogg',
  'audio/flac': 'audio/flac',
  'audio/x-flac': 'audio/flac',
  'audio/webm': 'audio/webm',
};
const BY_EXT = {
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  weba: 'audio/webm',
};
/** For file pickers. */
export const AUDIO_ACCEPT =
  'audio/wav,audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/flac,.wav,.mp3,.m4a,.aac,.ogg,.oga,.opus,.flac,.weba';

/** The MIME type a sound file is stored as, or null when it isn't one. */
export function audioMime(file) {
  const type = String(file?.type || '').toLowerCase();
  if (BY_TYPE[type]) return BY_TYPE[type];
  const ext = /\.(\w{2,5})$/.exec(file?.name || '')?.[1]?.toLowerCase();
  return (!type ||
    type === 'application/octet-stream' ||
    type.startsWith('audio/')) &&
    BY_EXT[ext]
    ? BY_EXT[ext]
    : null;
}

/** A sound's or video's length in seconds, read by the browser from file
    `file` (or from the link `file` is, a file already kept), or null. */
export function audioLength(file) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !file) return resolve(null);
    const link = typeof file === 'string';
    const el = document.createElement('audio');
    const url = link ? file : URL.createObjectURL(file);
    let done = false;
    const end = (v) => {
      if (done) return;
      done = true;
      if (!link) URL.revokeObjectURL(url);
      el.removeAttribute('src');
      resolve(Number.isFinite(v) && v > 0 ? v : null);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      if (el.duration !== Infinity) return end(el.duration);
      // A recording's WebM says no length until it's been looked at its end.
      el.ondurationchange = () =>
        Number.isFinite(el.duration) && end(el.duration);
      el.currentTime = 1e9;
    };
    el.onerror = () => end(null);
    setTimeout(() => end(null), link ? 8000 : 4000);
    el.src = url;
  });
}

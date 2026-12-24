/* The names files download under, and the formats they're named for. */

export const FORMATS = {
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
  'image/webp': 'WEBP',
  'image/gif': 'GIF',
  'image/svg+xml': 'SVG',
  'video/mp4': 'MP4',
  'video/webm': 'WEBM',
  'model/gltf-binary': 'GLB',
  'model/gltf+json': 'GLTF',
  'text/html': 'HTML',
  'text/markdown': 'MD',
  'text/markdown; variant=article': 'MD',
  'text/plain': 'TXT',
  'audio/mpeg': 'MP3',
  'audio/wav': 'WAV',
  'audio/x-wav': 'WAV',
  'audio/ogg': 'OGG',
  'audio/mp4': 'M4A',
  'audio/webm': 'WEBM',
  'audio/flac': 'FLAC',
  'audio/aac': 'AAC',
  'video/quicktime': 'MOV',
  'application/pdf': 'PDF',
  'application/vnd.fil.calendar+json': 'JSON',
  'application/vnd.fil.tasks+json': 'JSON',
  'application/vnd.fil.kanban+json': 'JSON',
  'application/vnd.fil.deck+json': 'JSON',
  'application/vnd.fil.post+json': 'JSON',
};
// Code that isn't a page: site data, drawings, articles and plain text.
const CODE_EXT = {
  'application/json': '.json',
  'text/csv': '.csv',
  'application/sql': '.sql',
  'image/svg+xml': '.svg',
  'text/markdown; variant=article': '.md',
  'text/plain': '.txt',
  // A calendar, a task list and a Kanban board (plans.js).
  'application/vnd.fil.calendar+json': '.json',
  'application/vnd.fil.tasks+json': '.json',
  'application/vnd.fil.kanban+json': '.json',
  // Slides (decks.js), as data; Export in their full view makes PowerPoint
  // and PDF.
  'application/vnd.fil.deck+json': '.json',
  // A post (posts.js).
  'application/vnd.fil.post+json': '.json',
};
const KNOWN_EXT =
  /\.(png|jpe?g|webp|gif|svg|mp4|mov|webm|glb|gltf|html?|mp3|wav|ogg|opus|m4a|aac|flac|pdf)$/i;
/** The file name `asset` downloads as. Outputs are named by their prompt,
    which has no extension and often a full stop ("A fox. Soft light"), so
    the name is made safe, cut at a word near 80 characters, and given its
    format's extension: "A fox. Soft light.png". Pages are .html files,
    site data its own format's, an article .md and plain text .txt. */
export function downloadName(asset) {
  // A skill a Code node wrote is a SKILL.md, as agents look for it.
  if (asset?.mime_type === 'text/markdown') return 'SKILL.md';
  if (asset?.kind === 'code')
    return (
      (String(asset.name || '')
        .replace(/\.(json|csv|sql|svg|html?|md|txt)$/i, '')
        .replace(/[^\w\- ]+/g, '')
        .trim()
        .slice(0, 60) || 'page') + (CODE_EXT[asset.mime_type] || '.html')
    );
  const ext = (FORMATS[asset?.mime_type] || '').toLowerCase();
  let base = String(asset?.name || '')
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (ext) base = base.replace(KNOWN_EXT, '');
  if (base.length > 80) base = base.slice(0, 81).replace(/\s+\S*$/, '');
  base =
    base.slice(0, 80).replace(/[\s.]+$/, '') ||
    { '3d': 'model' }[asset?.kind] ||
    asset?.kind ||
    'file';
  return ext ? `${base}.${ext}` : base;
}

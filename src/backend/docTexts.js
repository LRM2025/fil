/* Long documents' texts in the studio (longDocs.js): read from their files
   once a tab, by file id (a file never changes once saved), and kept, so
   the canvas, its runs and the full view read all of a document while its
   node holds only the opening. One longer than Fil edits (DOC_BYTES) is
   read in full only for the full view; runs and reviews read its first
   READ_BYTES. Whoever listens (onDocText) hears when one arrives. */

import { keepText, keptText, pageText } from './pageText.js';
import { api, signLink, supabase } from './supabase.js';
import {
  DOC_BYTES,
  DOC_FILE_MIMES,
  READ_BYTES,
  docFields,
  docFileKind,
  isLongDoc,
} from './longDocs.js';

const hearing = new Set();
/** Calls `fn` whenever a long document's text has been read; returns how
    to stop. */
export function onDocText(fn) {
  hearing.add(fn);
  return () => hearing.delete(fn);
}

// The openings of documents too long to read whole for a run, by file.
const heads = new Map();
const huge = (c) => (c.size || 0) > DOC_BYTES;

/** The text of document content `c` as far as it's known here: its
    file's once read (the first READ_BYTES of one too long to edit, until
    it's read whole), else what its node holds (the opening). */
export const docText = (c) =>
  isLongDoc(c)
    ? (keptText(c.textId) ?? heads.get(c.textId) ?? c.text ?? '')
    : (c?.text ?? '');
/** Whether document content `c`'s text is here for a run: all of it, or
    as much as a run reads of one too long to edit. */
export const docTextReady = (c) =>
  !isLongDoc(c) ||
  keptText(c.textId) != null ||
  (huge(c) && heads.has(c.textId));
/** Whether all of document content `c`'s text is here (the full view). */
export const docWholeReady = (c) => !isLongDoc(c) || keptText(c.textId) != null;
/** Keeps `text` as file `id`'s, as it's saved: read at once, not fetched. */
export function keepDocText(id, text) {
  keepText(id, text);
  hearing.forEach((f) => f(id));
}

const reading = new Map();
/** The text of document content `c`: its file read (from `asset`, the
    file as the library has it, when it's there), once; with `run`, only
    as much as a run reads of one too long to edit. Rejects when it can't
    be read. */
export function loadDocText(c, asset = null, { run = false } = {}) {
  if (!isLongDoc(c)) return Promise.resolve(c?.text ?? '');
  const id = c.textId;
  const had = keptText(id) ?? (run && huge(c) ? heads.get(id) : undefined);
  if (had != null) return Promise.resolve(had);
  const part = run && huge(c);
  const key = (part ? 'head:' : '') + id;
  if (!reading.has(key))
    reading.set(
      key,
      (async () => {
        const url = asset?.url || (await linkOf(id));
        if (!url) throw new Error('unread');
        if (!part) {
          const text = await pageText({ id, url });
          keepDocText(id, text);
          return text;
        }
        // Its opening only: a host that sends the whole file is cut here.
        const r = await fetch(url, {
          headers: { Range: `bytes=0-${READ_BYTES - 1}` },
        });
        if (!r.ok) throw new Error('unread');
        const bytes = new Uint8Array(await r.arrayBuffer()).subarray(
          0,
          READ_BYTES,
        );
        const text = new TextDecoder().decode(bytes).replace(/�$/, '');
        heads.set(id, text);
        hearing.forEach((f) => f(id));
        return text;
      })()
        .catch(() => {
          throw new Error(
            `The rest of ${c.name || 'this document'} couldn’t be read. Try again.`,
          );
        })
        .finally(() => reading.delete(key)),
    );
  return reading.get(key);
}

/** A link to file `id` the library doesn't list (yet, or not on this
    page of it). */
async function linkOf(id) {
  const { data } = await supabase
    .from('assets')
    .select('storage_path')
    .eq('id', id)
    .maybeSingle();
  return data?.storage_path ? signLink(data.storage_path) : null;
}

/** Long `text` of document content `c`, edited in Fil (up to DOC_BYTES),
    saved as its file (the studio's docSave: a new version of the one it
    has, or its first) in workspace `workspaceId`, on canvas `canvasId`:
    the fields its node then has. Throws why it couldn't be saved. */
export async function saveDocText(c, text, { workspaceId, canvasId = null }) {
  const { asset } = await api('docSave', {
    workspaceId,
    canvasId,
    from: isLongDoc(c) ? c.textId : null,
    name: String(c?.name || 'Document').slice(0, 120),
    kind: docFileKind({ ...c, text }),
    text,
  });
  keepDocText(asset.id, text);
  return docFields(text, asset.id, c);
}

/** Long `text` of document content `c` as the file a drop uploads to
    keep it (Workspace.jsx uploadFiles, `doc`): named as the document,
    a page's or PDF's text as plain text, typed as its file will be. */
export function docUpload(c, text) {
  const kind = docFileKind({ ...c, text });
  const name =
    String(c?.name || 'Document').replace(/\.(pdf|html?)$/i, '') +
    (kind === 'text' && /\.(pdf|html?)$/i.test(c?.name || '') ? '.txt' : '');
  return new File([text], name.slice(0, 200), { type: DOC_FILE_MIMES[kind] });
}

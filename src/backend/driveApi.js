import { supabase } from './supabase.js';
import { typeOf } from './folderImport.js';

/* What a Drive (drive.js) asks of the server: links to download its files
   with. */

/** Download links, lasting ten minutes, for Drive files `ids` the person
    may read (server/files.js /d/sign): a Map of id to link. */
export async function driveSign(ids) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const r = await fetch('/d/sign', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify({ ids }),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !Array.isArray(data?.links))
    throw new Error(
      data?.error || 'That file couldn’t be downloaded. Try again shortly.',
    );
  return new Map(data.links.filter((l) => l.url).map((l) => [l.id, l.url]));
}

/** Drive file `a` saved to this computer. */
export async function downloadDrive(a) {
  const url = (await driveSign([a.id])).get(a.id);
  if (!url)
    throw new Error(
      'That file can’t be downloaded: it’s in the Trash, or it was deleted.',
    );
  startDownload(url);
}

/** A link to Drive file `a`'s bytes to read them here: its picture being
    drawn, or it being opened full size. */
export async function driveReadLink(a) {
  const { data, error } = await supabase.storage
    .from('library')
    .createSignedUrl(a.storage_path, 6 * 3600);
  if (error || !data?.signedUrl)
    throw new Error('That file can’t be read right now.');
  return data.signedUrl;
}

/** Drive file `a`'s bytes (stored as bytes, whatever it is) under the type
    its name says. */
export async function driveBlob(a) {
  const r = await fetch(await driveReadLink(a));
  if (!r.ok) throw new Error('The file didn’t load.');
  return new Blob([await r.blob()], { type: typeOf(a.name || '') });
}

/** Saves the file at `url` (a /d/ link: the server hands it over as an
    attachment, so the page stays where it is). */
export function startDownload(url) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
}

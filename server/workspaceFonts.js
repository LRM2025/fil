/* A workspace's own fonts (src/data/workspaceFonts.js, src/backend/
   workspaceFonts.js): the `workspaceFonts` studio action.

   list    { workspaceId }: the workspace's fonts, each with
           the address it loads from (/s/, as a site's files), and whether
           the caller may add fonts.
   add     { workspaceId, path }: keeps a font file the studio uploaded to
           the workspace's site-files folder (<workspace>/<id>/<name>.<ext>),
           read from its own bytes (family,
           style, weights, italic), refused when it isn't a font, is too
           big, is restricted from being shared or is one of Apple's own,
           or is one of Fil's Google Fonts; a face the workspace has
           already is let go, answered { already: true }.
   remove  { workspaceId, family }: takes a family's fonts away, files too.

   `workspace_fonts` is the service role's alone: every check is here. */
import zlib from 'node:zlib';
import {
  FONT_MAX_BYTES,
  FONT_MAX_COUNT,
  FONT_PATH,
  readFontFile,
  shareProblem,
} from '../src/data/workspaceFonts.js';
import { fontCalled } from '../src/data/fonts.js';
import { accessIn, canEdit } from './canvasAccess.js';
import { take, uuid } from './jobs.js';

const fail = (message, status) => Object.assign(new Error(message), { status });
const missing = (e) =>
  ['42P01', 'PGRST205'].includes(e?.code) ||
  /could not find the table|does not exist/i.test(e?.message || '');
const COLUMNS =
  'id, family, style, weight_min, weight_max, italic, format, storage_path, size_bytes, created_by, created_at';
const UNPACK = {
  inflate: (d) => zlib.inflateSync(d),
  unbrotli: (d) => zlib.brotliDecompressSync(d),
};

/** Row `r` as the studio shows it, its file at `origin`'s /s/. */
const shown = (r, origin, me) => ({
  id: r.id,
  family: r.family,
  style: r.style,
  weight_min: r.weight_min,
  weight_max: r.weight_max,
  italic: r.italic,
  format: r.format,
  size: r.size_bytes,
  file: r.storage_path.split('/').pop(),
  url: `${origin}/s/${r.storage_path}`,
  mine: r.created_by === me,
});

/** The `workspaceFonts` studio action (see above). `admin` is the service
    role, `db` the caller's own client; `origin` makes the addresses. */
export async function workspaceFontsRequest(
  admin,
  db,
  user,
  body,
  { origin } = {},
) {
  const { op, workspaceId } = body || {};
  if (!['list', 'add', 'remove'].includes(op))
    throw fail('Unknown request.', 400);
  if (!uuid(workspaceId)) throw fail('Invalid workspace.', 400);
  const access = await accessIn(db, admin, user, workspaceId);
  if (!access.role) throw fail('You need to be in this workspace.', 403);
  const editor = canEdit(access.role);
  const owner = access.role === 'owner';

  if (op === 'list') {
    const { data, error } = await admin
      .from('workspace_fonts')
      .select(COLUMNS)
      .eq('workspace_id', workspaceId)
      .order('family')
      .order('weight_min')
      .order('italic');
    if (error) {
      if (missing(error)) return { fonts: [], canAdd: false, ready: false };
      throw error;
    }
    return {
      fonts: (data || []).map((r) => shown(r, origin, user.id)),
      canAdd: editor,
      owner,
      max: FONT_MAX_COUNT,
      ready: true,
    };
  }

  if (op === 'add') {
    const path = String(body.path || '');
    if (!editor) throw fail('Editor access is required to add fonts.', 403);
    const at = FONT_PATH.exec(path);
    if (!at || at[1] !== workspaceId) throw fail('Invalid file.', 400);
    const id = at[2];
    const drop = () =>
      admin.storage
        .from('site-files')
        .remove([path])
        .catch(() => {});
    const refuse = async (message, status = 400) => {
      await drop();
      throw fail(message, status);
    };
    const count = await admin
      .from('workspace_fonts')
      .select('id', { count: 'exact', head: true })
      .eq('workspace_id', workspaceId);
    if (count.error) {
      if (missing(count.error))
        return refuse('Workspace fonts aren’t set up yet.', 503);
      throw count.error;
    }
    if (count.count >= FONT_MAX_COUNT)
      return refuse(
        `This workspace has ${FONT_MAX_COUNT} font files: remove a font to add another.`,
        409,
      );
    const got = await admin.storage.from('site-files').download(path);
    if (got.error || !got.data)
      throw fail('The font didn’t arrive. Try again.', 400);
    const bytes = new Uint8Array(await got.data.arrayBuffer());
    if (bytes.length > FONT_MAX_BYTES)
      return refuse(`That font is over ${FONT_MAX_BYTES / 1024 / 1024} MB.`);
    let info;
    try {
      info = readFontFile(bytes, UNPACK);
    } catch (e) {
      return refuse(
        e.plain ? e.message : 'That file isn’t a font Fil can read.',
      );
    }
    const why = shareProblem(info);
    if (why) return refuse(why);
    const font = fontCalled(info.family);
    if (!font) return refuse('That font’s name has characters Fil can’t use.');
    if (!font.local)
      return refuse(
        `${font.name} is one of Fil’s Google Fonts already: pick it in the font picker.`,
        409,
      );
    const same = take(
      await admin
        .from('workspace_fonts')
        .select('id')
        .eq('workspace_id', workspaceId)
        .eq('family', font.name)
        .eq('weight_min', info.weights[0])
        .eq('weight_max', info.weights[1])
        .eq('italic', info.italic)
        .limit(1),
    );
    // A face it has already (a family added again): nothing new, and fine.
    if (same?.length) {
      await drop();
      return { already: true, family: font.name };
    }
    const { data, error } = await admin
      .from('workspace_fonts')
      .insert({
        id,
        workspace_id: workspaceId,
        family: font.name,
        style: info.style,
        weight_min: info.weights[0],
        weight_max: info.weights[1],
        italic: info.italic,
        format: info.format,
        storage_path: path,
        size_bytes: bytes.length,
        created_by: user.id,
      })
      .select(COLUMNS)
      .single();
    if (error) {
      await drop();
      if (error.code === '23505')
        throw fail('That font is in this workspace already.', 409);
      throw error;
    }
    return { font: shown(data, origin, user.id) };
  }

  // remove
  const family = fontCalled(body.family)?.name;
  if (!family) throw fail('Invalid font.', 400);
  if (!editor) throw fail('Editor access is required to remove fonts.', 403);
  // The family by its name in any case (a workspace has 300 files at most).
  const rows = (
    take(
      await admin
        .from('workspace_fonts')
        .select('id, family, storage_path, created_by')
        .eq('workspace_id', workspaceId),
    ) || []
  ).filter((r) => r.family.toLowerCase() === family.toLowerCase());
  const mine = rows.filter((r) => owner || r.created_by === user.id);
  if (rows.length && !mine.length)
    throw fail('You can’t remove this font.', 403);
  if (mine.length) {
    take(
      await admin
        .from('workspace_fonts')
        .delete()
        .in(
          'id',
          mine.map((r) => r.id),
        ),
    );
    await admin.storage
      .from('site-files')
      .remove(mine.map((r) => r.storage_path))
      .catch(() => {});
  }
  return { removed: mine.length, kept: rows.length - mine.length };
}

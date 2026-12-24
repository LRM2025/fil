import { useSyncExternalStore } from 'react';
import {
  FONT_TYPE,
  facesCss,
  fontFileProblem,
  fontPath,
} from '../data/workspaceFonts.js';

/* The fonts of the workspace whose canvas is open (server/
   workspaceFonts.js): loaded as one of its canvases opens, as @font-face rules
   in a <style> in the studio's head (Present's window copies it too), so its
   decks, videos and pictures draw them on any computer; and adding fonts
   (files, or a family from this Mac) and taking them away. The server's reached
   through supabase.js once it's needed, so the loader (fontLoader.js) and tests
   can read the fonts without it. */
const server = () => import('./supabase.js');

let state = {
  workspace: null,
  fonts: [],
  canAdd: false,
  owner: false,
  ready: false,
};
const subs = new Set();
const put = (o) => {
  state = { ...state, ...o };
  faces();
  for (const f of subs) f();
};
const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
// The rules, in a style of their own.
function faces() {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('fil-workspace-fonts');
  if (!el) {
    el = document.createElement('style');
    el.id = 'fil-workspace-fonts';
    document.head.appendChild(el);
  }
  const css = facesCss(state.fonts);
  if (el.textContent !== css) el.textContent = css;
}

/** Loads workspace `workspace`'s fonts. */
export async function loadWorkspaceFonts(workspace) {
  if (!workspace) return;
  if (state.workspace !== workspace)
    put({ workspace, fonts: [], canAdd: false, owner: false, ready: false });
  try {
    const { api } = await server();
    const out = await api('workspaceFonts', {
      op: 'list',
      workspaceId: workspace,
    });
    if (state.workspace === workspace)
      put({
        fonts: out.fonts || [],
        canAdd: !!out.canAdd,
        owner: !!out.owner,
        ready: !!out.ready,
      });
  } catch {
    /* none this time: the picker has Fil's own */
  }
}
/** The open workspace's fonts as they stand. */
export const useWorkspaceFonts = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
/** The open workspace's font families, by name. */
export const workspaceFamilies = () => [
  ...new Set(state.fonts.map((f) => f.family)),
];
const familyOf = (name) => {
  const n = String(name || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase();
  return state.fonts.filter((f) => f.family.toLowerCase() === n);
};
/** Font `name`'s faces among the open workspace's ({ family, weight_min,
    weight_max, italic, format, url }): 3D text reads their files. */
export const workspaceFaces = (name) => familyOf(name);
/** Whether `name` is one of the open workspace's fonts. */
export const isWorkspaceFont = (name) => familyOf(name).length > 0;
/** Font `name`'s @font-face rules, for a page that uses it: { name, faces }. */
export const workspaceFace = (name) => {
  const rows = familyOf(name);
  return rows.length ? { name: rows[0].family, faces: facesCss(rows) } : null;
};

/** Adds font files `files` to the open workspace; resolves to the families
    added and, in words, what wasn't. */
export async function addFontFiles(files) {
  const { api, supabase } = await server();
  const w = state.workspace;
  const added = new Set(),
    problems = [];
  for (const file of files) {
    const why = fontFileProblem(file);
    if (why) {
      problems.push(why);
      continue;
    }
    const ext = /\.([a-z0-9]+)$/i.exec(file.name)[1].toLowerCase();
    const path = fontPath(w, crypto.randomUUID(), file.name);
    const up = await supabase.storage.from('site-files').upload(path, file, {
      contentType: FONT_TYPE[ext],
      cacheControl: '31536000',
    });
    if (up.error) {
      problems.push(
        /row-level|unauthorized|403/i.test(up.error.message || '')
          ? `${file.name} couldn’t be uploaded: only the workspace’s owner and editors can add fonts, while its storage has room.`
          : `${file.name} couldn’t be uploaded. Try again.`,
      );
      continue;
    }
    try {
      const out = await api('workspaceFonts', {
        op: 'add',
        workspaceId: w,
        path,
      });
      added.add(out.font?.family || out.family);
    } catch (e) {
      problems.push(e.message);
    }
  }
  if (added.size) await loadWorkspaceFonts(w);
  return { added: [...added].filter(Boolean), problems };
}

/** Adds family `family` from this computer (each of its files, once) to
    the open workspace, as addFontFiles. */
export async function addLocalFamily(family) {
  const faces = (await window.queryLocalFonts()).filter(
    (f) => f.family === family,
  );
  const files = [],
    seen = new Set();
  for (const f of faces) {
    const blob = await f.blob();
    const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    const sig = String.fromCharCode(...head);
    if (sig === 'ttcf')
      return {
        added: [],
        problems: [
          `${family} comes as a font collection (.ttc), which browsers can’t load, so it can’t be added.`,
        ],
      };
    // A variable font's styles are one file.
    const key =
      blob.size +
      ':' +
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()),
        ).slice(0, 8),
      ).join('.');
    if (seen.has(key)) continue;
    seen.add(key);
    files.push(
      new File(
        [blob],
        `${f.postscriptName || family}.${sig === 'OTTO' ? 'otf' : 'ttf'}`,
      ),
    );
  }
  if (!files.length)
    return {
      added: [],
      problems: [`${family} couldn’t be read from this computer.`],
    };
  return addFontFiles(files);
}

/** Downloads the open workspace's font files of families `families` as
    one ZIP, `name`.zip, a folder a family, to install (PowerPoint and
    Keynote draw a font only when it's installed). */
export async function downloadFonts(families, name = 'Fonts') {
  const { zipFolder, saveBlob } = await import('./driveZip.js');
  const want = new Set(families.map((f) => String(f).toLowerCase()));
  const rows = state.fonts.filter((f) => want.has(f.family.toLowerCase()));
  if (!rows.length) return;
  const files = rows.map((f) => ({
    id: f.id,
    path: `${f.family}/${f.file || `${f.style}.${f.format}`}`,
    size: f.size,
  }));
  const { blob } = await zipFolder(files, '', {
    links: new Map(rows.map((f) => [f.id, f.url])),
    top: name,
  });
  saveBlob(blob, `${name}.zip`);
}

/** Takes family `family` away from the open workspace. */
export async function removeFamily(family) {
  const { api } = await server();
  const out = await api('workspaceFonts', {
    op: 'remove',
    workspaceId: state.workspace,
    family,
  });
  await loadWorkspaceFonts(state.workspace);
  return out;
}

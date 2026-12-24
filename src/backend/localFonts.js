import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { SYSTEM_FONTS, fontCalled } from '../data/fonts.js';
import { isWorkspaceFont, useWorkspaceFonts } from './workspaceFonts.js';

/* Fonts on this computer: the ones Chrome (and Edge, Arc…) lists
   (queryLocalFonts), for the font picker's On this Mac group; and whether a
   font a file names can be drawn here at all, for the missing-font note.
   Safari and Firefox can't list them, but can still tell a font that isn't
   here. */

const supported = () =>
  typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function';
/** Whether this computer is a Mac (the picker says "On this Mac"). */
export const onMac = () =>
  typeof navigator !== 'undefined' &&
  /mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');

// unsupported · idle (not looked yet) · prompt (the browser asks first) ·
// reading · granted · denied · failed; `families` once read.
let state = { status: supported() ? 'idle' : 'unsupported', families: null };
const subs = new Set();
const put = (o) => {
  state = { ...state, ...o };
  for (const f of subs) f();
};
const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** This computer's fonts, by family: from a click while the browser hasn't
    been allowed yet (it asks then), at once after. */
export async function readLocalFonts() {
  if (!supported()) return null;
  if (state.families) return state.families;
  put({ status: 'reading' });
  try {
    const faces = await window.queryLocalFonts();
    // Refused, it answers no fonts. Mac's hidden system fonts start with a
    // dot; emoji fonts set no words.
    const families = [...new Set(faces.map((f) => f.family))]
      .filter((n) => n && !n.startsWith('.') && !/emoji/i.test(n))
      .sort((a, b) => a.localeCompare(b));
    here.clear();
    put(
      families.length ? { status: 'granted', families } : { status: 'denied' },
    );
    return families.length ? families : null;
  } catch (e) {
    put({
      status:
        e?.name === 'NotAllowedError'
          ? 'denied'
          : e?.name === 'SecurityError'
            ? 'prompt'
            : 'failed',
    });
    return null;
  }
}

// Whether the browser lets Fil see them, looked at once: allowed, they're read
// at once.
let looked = false;
async function look() {
  if (looked || state.status !== 'idle') return;
  looked = true;
  let p = 'prompt';
  try {
    p = (await navigator.permissions.query({ name: 'local-fonts' })).state;
  } catch {
    /* no such permission to ask about */
  }
  if (p === 'granted') readLocalFonts();
  else put({ status: p === 'denied' ? 'denied' : 'prompt' });
}
/** This computer's fonts as they stand: { status, families }. */
export function useLocalFonts() {
  useEffect(() => void look(), []);
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

/* A font installed here draws words at other widths than the generic one
   it falls back to: measured against all three, it's here when any
   differs. */
const here = new Map();
let ctx = null;
const SAMPLE = 'mmmmmmmmmmlli1WwQ@#&Øé';
/** Whether font `name` can be drawn on this computer: one on Fil's list
    (from Google Fonts), the workspace's own (workspaceFonts.js), the
    system's, one the file brings itself (`served`, a page's own
    @font-face) or one installed here. */
export function fontHere(name, served) {
  const f = fontCalled(name);
  if (!f?.local || isWorkspaceFont(f.name)) return true;
  const key = f.name.toLowerCase();
  if (SYSTEM_FONTS.some((s) => s.name.toLowerCase() === key)) return true;
  if (served?.some((s) => String(s).toLowerCase() === key)) return true;
  if (state.families?.some((s) => s.toLowerCase() === key)) return true;
  if (here.has(key)) return here.get(key);
  if (typeof document === 'undefined') return true;
  ctx ||= document.createElement('canvas').getContext('2d');
  let yes = false;
  for (const base of ['monospace', 'serif', 'sans-serif']) {
    ctx.font = `72px ${base}`;
    const a = ctx.measureText(SAMPLE).width;
    ctx.font = `72px "${f.name}", ${base}`;
    if (ctx.measureText(SAMPLE).width !== a) {
      yes = true;
      break;
    }
  }
  here.set(key, yes);
  return yes;
}
/** The fonts among `names` this computer can't draw (see fontHere). */
export function useMissingFonts(names, served) {
  const { families } = useLocalFonts();
  const { fonts: ours } = useWorkspaceFonts();
  const key = [...new Set((names || []).filter(Boolean))].join('|');
  const brought = (served || []).join('|');
  return useMemo(
    () =>
      key
        ? key
            .split('|')
            .filter((n) => !fontHere(n, brought ? brought.split('|') : null))
        : [],
    [key, brought, families, ours],
  );
}

import { useEffect, useSyncExternalStore } from 'react';
import { SKILL_UPLOAD_MAX, skillPath } from '../data/workspaceSkills.js';

/* A workspace's skills as the studio keeps them (server/workspaceSkills.js):
   read once per workspace and shared by Settings › Agents and every chat, so
   a skill added in one shows in the other at once. */
const server = () => import('./supabase.js');

const EMPTY = {
  workspace: null,
  skills: [],
  canAdd: false,
  owner: false,
  ready: false,
  loaded: false,
  error: '',
};
let state = EMPTY;
const subs = new Set();
const put = (o) => {
  state = { ...state, ...o };
  for (const f of subs) f();
};
const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
const ask = async (body) => (await server()).api('skills', body);

/** Reads workspace `workspace`'s skills (again). */
export async function loadSkills(workspace) {
  if (!workspace) return;
  if (state.workspace !== workspace) put({ ...EMPTY, workspace });
  try {
    const out = await ask({ op: 'list', workspaceId: workspace });
    if (state.workspace === workspace)
      put({
        skills: out.skills || [],
        canAdd: !!out.canAdd,
        owner: !!out.owner,
        ready: out.ready !== false,
        loaded: true,
        error: '',
      });
  } catch (e) {
    if (state.workspace === workspace)
      put({ loaded: true, error: e.message || 'Skills couldn’t be read.' });
  }
}
/** Workspace `workspace`'s skills as they stand, read when it changes. */
export function useSkills(workspace) {
  useEffect(() => {
    if (workspace && (state.workspace !== workspace || !state.loaded))
      loadSkills(workspace);
  }, [workspace]);
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
  return s.workspace === workspace ? s : { ...EMPTY, workspace };
}
const keep = (skill) => {
  const rest = state.skills.filter(
    (s) => s.id !== skill.id && s.name !== skill.name,
  );
  put({
    skills: [...rest, skill].sort((a, b) => a.name.localeCompare(b.name)),
  });
};
/** What `what` ({ from } or an upload, with `pick`) would install: { skill }
    or { choose }. */
export const previewSkill = (workspace, what) =>
  ask({ op: 'preview', workspaceId: workspace, ...what });
/** Installs `what` in `workspace`: { skill, updated }. */
export async function installSkill(workspace, what) {
  const out = await ask({ op: 'install', workspaceId: workspace, ...what });
  if (out.skill && state.workspace === workspace) keep(out.skill);
  return out;
}
export async function toggleSkill(workspace, id, on) {
  const before = state.skills;
  put({ skills: before.map((s) => (s.id === id ? { ...s, enabled: on } : s)) });
  try {
    const out = await ask({ op: 'toggle', workspaceId: workspace, id, on });
    if (state.workspace === workspace) keep(out.skill);
  } catch (e) {
    if (state.workspace === workspace) put({ skills: before });
    throw e;
  }
}
export async function removeSkill(workspace, id) {
  await ask({ op: 'remove', workspaceId: workspace, id });
  if (state.workspace === workspace)
    put({ skills: state.skills.filter((s) => s.id !== id) });
}
/** A skill's file, as text: { path, text, cut } or { binary }. */
export const readSkillFile = (workspace, id, path) =>
  ask({ op: 'read', workspaceId: workspace, id, path });

function base64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const tooBig = () =>
  new Error(
    `Uploads can be up to ${SKILL_UPLOAD_MAX / 1048576} MB. Add a larger skill from its GitHub folder instead.`,
  );
/** Picked or dropped files as the server takes them: a ZIP ({ zip }), a
    SKILL.md alone, or a folder's files by their paths in it ({ files }),
    leaving out what a skill doesn't keep (dotfiles, packages). */
export async function uploadOf(files) {
  const list = [...files];
  if (list.length === 1 && /\.zip$/i.test(list[0].name)) {
    if (list[0].size > SKILL_UPLOAD_MAX) throw tooBig();
    return { zip: base64(await list[0].arrayBuffer()), name: list[0].name };
  }
  if (
    list.length === 1 &&
    /\.md$/i.test(list[0].name) &&
    !list[0].webkitRelativePath
  )
    return {
      files: [{ path: 'SKILL.md', data: base64(await list[0].arrayBuffer()) }],
      name: list[0].name,
    };
  const kept = list.filter((f) => skillPath(f.webkitRelativePath || f.name));
  if (!kept.length)
    throw new Error(
      'Pick a skill’s folder (with its SKILL.md), its ZIP, or a SKILL.md.',
    );
  if (kept.reduce((n, f) => n + f.size, 0) > SKILL_UPLOAD_MAX) throw tooBig();
  const top = (kept[0].webkitRelativePath || '').split('/')[0];
  return {
    files: await Promise.all(
      kept.map(async (f) => ({
        path: f.webkitRelativePath || f.name,
        data: base64(await f.arrayBuffer()),
      })),
    ),
    name: top || kept[0].name,
  };
}

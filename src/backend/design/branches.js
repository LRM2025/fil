/* Branches of a page in the Design tab: another line of versions to try
   something on, while the page and what's downloaded stay on the main line. A
   branch is a name on the page's node, with the version it began from and the
   one it's at, so it needs nothing new on the server; each of its saves is a
   version as any other. Pure. */

export const BRANCH_NAME_MAX = 40;
export const BRANCHES_MOST = 20;

const clean = (name) =>
  String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, BRANCH_NAME_MAX);

/** A name for a new branch: `name`, unlike those in `list`. */
export function branchName(list, name) {
  const want = clean(name) || 'Branch';
  const taken = new Set((list || []).map((b) => b.name.toLowerCase()));
  if (!taken.has(want.toLowerCase())) return want;
  for (let n = 2; ; n++) {
    const tail = ` ${n}`;
    const next = want.slice(0, BRANCH_NAME_MAX - tail.length) + tail;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

/** `list` with a new branch from version `from`. */
export function withBranch(
  list,
  { id, name, from, by = null, at = new Date().toISOString() },
) {
  const all = list || [];
  if (all.length >= BRANCHES_MOST) return all;
  return [
    ...all,
    { id, name: branchName(all, name), base: from, head: from, by, at },
  ];
}

/** `list` with branch `id` at version `head`. */
export const movedBranch = (list, id, head) =>
  (list || []).map((b) => (b.id === id ? { ...b, head } : b));

/** `list` without branch `id`. */
export const withoutBranch = (list, id) =>
  (list || []).filter((b) => b.id !== id);

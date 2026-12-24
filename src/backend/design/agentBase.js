/* Each page's conversation with the Design agent, kept in this browser by
   the page's canvas node: the version of the page it began from, which a
   run sent Claude whole and Claude keeps in its cache for an hour. Each
   message after that names that version (`base`), and the server sends
   Claude what changed since instead of the page again (server/code.js
   pageBase). It begins again from the page as it is when the model or
   effort changes, when the hour is nearly up, and when the last run read
   the page whole (it changed too much since, or that run tried again). */

const KEY = 'fil.agent.base';
// Pages kept, the most recently used.
const MAX = 40;
// A little under Claude's hour, counted from a run's start.
export const BASE_FOR = 55 * 60 * 1000;

let all = null;
const read = () => {
  if (all) return all;
  try {
    all = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}') || {};
  } catch {
    all = {};
  }
  return all;
};
const write = () => {
  const keys = Object.keys(all);
  if (keys.length > MAX)
    keys
      .sort((a, b) => (all[a].at || 0) - (all[b].at || 0))
      .slice(0, keys.length - MAX)
      .forEach((k) => delete all[k]);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all));
  } catch {
    /* private window, or full: this session only */
  }
};

/** The version node `key`'s conversation began from, for a run on `model`
    at `effort`; null to begin one (the page goes whole). `jobOf(id)` is
    the last run's row: when its usage says it didn't read its base, the
    page it sent whole is the one Claude has now. */
export function baseFor(
  key,
  { model, effort, jobOf = () => null, now = Date.now() },
) {
  const t = key && read()[key];
  if (
    !t ||
    t.model !== model ||
    t.effort !== (effort || null) ||
    now - t.at > BASE_FOR
  )
    return null;
  if (!t.last) return t.base || null;
  return jobOf(t.last.job)?.usage?.page_base > 0 ? t.base : t.last.page;
}

/** Run `job` on node `key` sent page version `page`, naming `base` (null
    when it began a conversation, which then begins from `page`). */
export function keepBase(
  key,
  { model, effort, base, job, page, now = Date.now() },
) {
  if (!key || !page) return;
  read()[key] = {
    base: base || page,
    model,
    effort: effort || null,
    at: now,
    last: { job, page },
  };
  write();
}

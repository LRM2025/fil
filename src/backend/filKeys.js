import { api } from './supabase.js';

/* Your providers' API keys, as Settings › API keys works with them
   (KeySettings.jsx). A key goes one way, to Fil's own server on this
   computer (server/keys.js), and never comes back: the page only ever has
   each provider's state, with the key's last four characters. */

const ask = (op, more) => api('keys', { op, ...more });
// What Fil can make changed: the studio asks again (Workspace.jsx).
const told = (r) => {
  dispatchEvent(new CustomEvent('fil:keys'));
  return r;
};

/** Every provider's state: [{ id, set, from: 'settings' | 'env' | null,
    last4, testedAt, ok, testable }]. */
export const readKeys = () => ask('list').then((r) => r.keys);
/** Keeps `key` for provider `id`, in place of the one it had. */
export const saveKey = (id, key) =>
  ask('save', { id, key }).then((r) => told(r).keys);
/** Forgets provider `id`'s key. */
export const removeKey = (id) =>
  ask('remove', { id }).then((r) => told(r).keys);
/** Asks the provider whether its key works, which costs nothing:
    { keys, test: { ok: true | false | null, says } }. */
export const testKey = (id) => ask('test', { id });
/** Opens Settings on the keys (Workspace.jsx). */
export const openKeys = () =>
  dispatchEvent(new CustomEvent('fil:settings', { detail: 'keys' }));

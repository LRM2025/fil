/* The links in a chat's messages that lead back into Fil. */

/** The in-app address (its hash) of `href` when it's a link to Fil itself
    (`origin`): opened in place rather than in a new tab.
    null for any other link. */
export function ownHash(href, origin = '') {
  let u;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  return u.origin === origin &&
    (u.pathname === '/' || u.pathname === '') &&
    u.hash.length > 1
    ? u.hash
    : null;
}

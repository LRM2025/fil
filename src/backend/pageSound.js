/** How a player loads `url` so its sound can be heard (its crossOrigin):
    Fil's own files (/f/ links, which allow it) as CORS requests, anything
    else as it is (a site that doesn't allow it wouldn't load at all). */
export function corsFor(url) {
  try {
    const u = new URL(url, location.href);
    return u.origin === location.origin && u.pathname.startsWith('/f/')
      ? 'anonymous'
      : undefined;
  } catch {
    return undefined;
  }
}

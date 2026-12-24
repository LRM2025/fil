/* After Fil is updated and built again, a tab still open asks for files of
   the build before when it first draws a part that loads on demand (the
   video editor). That part then fails to draw, and says Fil has a new
   version in its place, with Reload (ui.jsx's Boundary). */

// What Chrome, Firefox and Safari say when a part's file can't be fetched,
// and what Vite says when its stylesheet can't be.
const STALE =
  /dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

/** Whether `error` is a part of an older build failing to load. */
export const isStaleBuild = (error) =>
  STALE.test(String(error?.message ?? error ?? ''));

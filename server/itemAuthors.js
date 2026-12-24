/* Whom the server's change to a canvas node is for: an agent working for
   someone names them, created_by on a node it adds and edited_by with
   edited_at on one it changes, so the node and its Version history say whose
   agent it was. */

/** Runs `write(named)` (a supabase query), the person named. */
export const withAuthor = (write) => write(true);

/** What a new node's row carries for person `user` (an id). */
export const madeFor = (user, named = true) =>
  named && user ? { created_by: user } : {};
/** What a changed node's row carries for person `user`. */
export const editedFor = (user, named = true) =>
  named && user ? { edited_by: user, edited_at: new Date().toISOString() } : {};

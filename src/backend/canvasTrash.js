/* Deleting a canvas: it goes to the Trash, where it can be restored or deleted
   forever. The studio shows Delete by this rule, the server checks it, and the
   database checks it again (private.canvas_deleter). */
export const canDeleteCanvas = (role, canvas, userId) =>
  role === 'owner' ||
  (role === 'editor' && !!userId && canvas?.created_by === userId);

/** Whether `canvas` is in the Trash. */
export const inTrash = (canvas) => !!canvas?.deleted_at;

/* Whether role `role` in a workspace may change what's in it. */
export const canEditRole = (role) => role === 'owner' || role === 'editor';

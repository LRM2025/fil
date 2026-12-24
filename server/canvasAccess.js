/* Whether someone may work in a workspace: by their role in it. */
import { take } from './jobs.js';

export const canEdit = (role) => role === 'owner' || role === 'editor';

/** The role `user` has in workspace `workspaceId`: `{ role }`, null without
    access. `db` reads memberships, as the caller (their own token) or the
    service role. */
export async function accessIn(db, admin, user, workspaceId) {
  const member = take(
    await db
      .from('memberships')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', user.id)
      .maybeSingle(),
  );
  return { role: member?.role || null };
}

import { versionWhen } from './DesignHistory.jsx';

/* Restore this version, from any Design tab editor (a page, an app, a
   design system or site data) or the View tab's versions: a file of a site
   goes back with the whole site, its design system, data and every page as
   they were while that version was current (WorkspaceCanvas restoreSite,
   design/siteMoment.js). The files open again on their restored versions,
   and Undo in its toast puts the site back as it was before. */

/** "Home, About and Orbit data"; "Home, About and 3 more files". */
const listed = (names) =>
  names.length > 3
    ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more files`
    : names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** Version `row` of file `key` (its node) restored with its site, saying
    so, with Undo: back to `undo`, the version that was current (else read
    from `history` for `current`, the file as it is). Null when the caller
    restores it on its own (not part of a site, or no studio to do it);
    { failed: true } when it couldn't be (said already); else { keys,
    asset, … } (the files restored, by node; the file's new version). */
export async function restoreWithSite({
  studio,
  key,
  row,
  title,
  toast,
  undo = null,
  history = null,
  current = null,
  undoing = false,
}) {
  if (!studio?.restoreSite || !key) return null;
  if (!undo && history?.load && current?.id)
    undo =
      (await Promise.resolve(history.load(current)).catch(() => null))?.find(
        (r) => r.assetId === current.id,
      ) || null;
  const when = versionWhen(row.at);
  const name = title || 'this file';
  const r = await studio.restoreSite(key, row, {
    note: `Restored from ${when}`,
    withNote: `Restored with ${name} from ${when}`,
  });
  if (!r) return { failed: true };
  if (!r.site) return null;
  const others = r.names || [];
  // Undo: the site as it was, restored the same way (nothing is lost
  // either way: each is a version in the history).
  const back =
    !undoing && undo && r.keys.length && undo.assetId !== row.assetId
      ? {
          label: 'Undo',
          run: () =>
            restoreWithSite({
              studio,
              key,
              row: undo,
              title,
              toast,
              undoing: true,
            }).catch((e) =>
              toast(
                e?.message ||
                  'That couldn’t be undone. Restore it from the history.',
                { bad: true },
              ),
            ),
        }
      : null;
  toast(
    undoing
      ? others.length
        ? 'Undone: the site is back as it was.'
        : `Undone: ${name} is back as it was.`
      : !r.keys.length
        ? `The site is already as it was on ${when}.`
        : others.length
          ? `Restored the site to ${when}: ${listed(others)} went back with ${name}.`
          : `Restored ${name} to ${when}. The rest of the site was already as it was then.`,
    back ? { action: back } : {},
  );
  return r;
}

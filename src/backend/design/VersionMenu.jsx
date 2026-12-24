import { useEffect, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import {
  describeVersion,
  versionWhen,
  versionTime,
  groupVersions,
} from './DesignHistory.jsx';
import { stretchTime } from './versions.js';

/* The full view's versions, in its top bar: a file with earlier versions
   (its Version history, DesignHistory.jsx) shows them in a menu; one
   picked shows in place of it, with Restore (saved as a new version) and
   a way back to the current one. `restore(head, row)` saves; without it
   (a design system or data, whose pages follow it), `open` takes the file
   to Design, where it's restored with them. */
/** A version's note in its menu row: one line, at most 56 characters. */
const short = (s) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t.length > 56 ? t.slice(0, 55) + '…' : t;
};

/** When each of a stretch's saves was made, by its job: to the second
    when two of them share a minute. */
const savesTimes = (saves) => {
  const t = saves.map((x) => versionTime(x.at));
  const exact = new Set(t).size < t.length;
  return new Map(
    saves.map((x, i) => [
      x.jobId,
      exact
        ? new Date(x.at).toLocaleTimeString([], {
            hour: 'numeric',
            minute: '2-digit',
            second: '2-digit',
          })
        : t[i],
    ]),
  );
};

export default function VersionMenu({ cur, show, history, restore, open }) {
  const { openMenu, toast } = useUI();
  // The file as it is now, and its versions, newest first.
  const [head, setHead] = useState(cur);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  // Another file shown (the strip moved on): its own versions.
  useEffect(() => {
    if (!rows || rows.some((r) => r.assetId === cur.id)) return;
    setHead(cur);
    // Only a file outside the list starts again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur.id]);
  useEffect(() => {
    let on = true;
    setRows(null);
    Promise.resolve(history.load(head))
      .then((r) => on && setRows(r || []))
      .catch(() => on && setRows([]));
    return () => {
      on = false;
    };
    // The file's versions, read again for another file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [head.id]);
  if (!rows || rows.length < 2) return null;
  const row = rows.find((r) => r.assetId === cur.id);
  const now = cur.id === head.id;
  const pick = async (id) => {
    if (id === cur.id) return;
    if (id === head.id) return show(head);
    try {
      const a = await history.assetOf(id);
      if (!a?.url) throw new Error('That version isn’t available any more.');
      show(a);
    } catch (e) {
      toast(e?.message || 'That version couldn’t be opened.', { bad: true });
    }
  };
  const menu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: `${rows.length} versions` },
        // Its important times and events: a stretch of saves as one, each
        // of them beside it (its newest opened from the row itself).
        ...groupVersions(rows).map((r) => {
          const d = describeVersion(r);
          const many = r.saves?.length > 1;
          const times = many ? savesTimes(r.saves) : null;
          return {
            label: d.title,
            // When, and what it was (its note or prompt), as the history says.
            sub: `${many ? `${new Date(r.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${stretchTime(r.saves, versionTime)} · ${r.saves.length} ${r.fold === 'edit' ? 'saves' : 'updates'}` : versionWhen(r.at)}${r.assetId === head.id ? ' · Current' : ''}${d.detail ? ` · ${short(d.detail)}` : ''}`,
            v: r.assetId,
            icon: d.icon,
            on: many
              ? r.saves.some((x) => x.assetId === cur.id)
              : r.assetId === cur.id,
            ...(many && {
              items: [
                {
                  h: `${r.saves.length} ${r.fold === 'edit' ? 'saves' : 'updates'}`,
                },
                ...r.saves.map((x) => ({
                  label: `${r.fold === 'edit' ? 'Saved' : 'Updated'} ${times.get(x.jobId)}`,
                  sub:
                    [
                      x.assetId === head.id && 'Current',
                      x.note && short(x.note),
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined,
                  v: x.assetId,
                  icon: 'dot',
                  on: x.assetId === cur.id,
                })),
              ],
            }),
          };
        }),
      ],
      pick,
    );
  const back = async () => {
    if (!row || busy) return;
    if (!restore) return open?.(head);
    setBusy(true);
    try {
      // (With the version that was current, for Undo.)
      const out = await restore(
        head,
        row,
        rows.find((r) => r.assetId === head.id) || null,
      );
      if (out?.asset) {
        const next = { ...out.asset, url: out.asset.url || cur.url };
        setHead(next);
        show(next);
        if (!out.told)
          toast(`Restored the version from ${versionWhen(row.at)}`, {
            quiet: true,
          });
      } else if (out?.told) show(head);
    } catch (e) {
      toast(e?.message || 'That version couldn’t be restored. Try again.', {
        bad: true,
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="lv-vers">
      <button
        type="button"
        className={'btn btn-sm lv-vers-b' + (now ? '' : ' on')}
        aria-haspopup="menu"
        data-tip="Versions of this file"
        onClick={menu}
      >
        <Icon name="history" />
        <span>
          {now
            ? `${rows.length} versions`
            : row
              ? versionWhen(row.at)
              : 'An earlier version'}
        </span>
        <Icon name="chev-d" className="i lv-vers-i" />
      </button>
      {!now && (
        <>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy}
            data-tip={
              restore
                ? 'Saved as a new version: nothing is lost'
                : 'Restored in Design, with the pages it feeds'
            }
            onClick={back}
          >
            {busy ? <span className="spin" /> : null}
            {restore ? 'Restore' : 'Restore in Design'}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Back to the current version"
            data-tip="Back to the current version"
            onClick={() => show(head)}
          >
            <Icon name="x" />
          </button>
        </>
      )}
    </span>
  );
}

import { Icon, useUI } from '../ui.jsx';

/** A detail page's entry, chosen above its frame on the stage as Framer
    picks a CMS page's item: the entry shown, a menu of them all (each with
    its page's address) and arrows to step through them. `info` is
    detailInfo's; `onPick(key)` shows another. */
export default function EntryPager({ info, style, onPick }) {
  const { openMenu } = useUI();
  if (!info) return null;
  const { entries, index, path } = info;
  const n = entries.length;
  const cur = entries[index] || null;
  // Its own clicks: the stage under it doesn't select, pan or deselect.
  const stop = (e) => e.stopPropagation();
  const go = (by) => n > 1 && onPick(entries[(index + by + n) % n].key);
  return (
    <div
      className="dz-entry-pager"
      style={style}
      role="group"
      aria-label={`The entry of ${path} this page shows`}
      onPointerDown={stop}
      onMouseDown={stop}
      onClick={stop}
      onDoubleClick={stop}
      onContextMenu={stop}
      onWheel={stop}
    >
      <Icon name="database" />
      <span className="dz-ep-c">{path}</span>
      <Icon name="chev-r" className="i dz-ep-sep" />
      {cur ? (
        <>
          <button
            type="button"
            className="dz-ep-name"
            data-tip={`This entry’s page: ${path}/${cur.key}.html`}
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                [
                  { h: `Show an entry of ${path}` },
                  ...entries.map((x, i) => ({
                    label: x.name,
                    v: x.key,
                    sub: `${path}/${x.key}.html`,
                    on: i === index,
                  })),
                ],
                (k) => k && onPick(k),
              )
            }
          >
            <b>{cur.name}</b>
            <Icon name="chev-d" />
          </button>
          <span className="dz-ep-n">
            {index + 1} of {n}
          </span>
          <button
            type="button"
            className="dz-ep-b"
            aria-label="Previous entry"
            data-tip="Previous entry"
            disabled={n < 2}
            onClick={() => go(-1)}
          >
            <Icon name="chev-l" />
          </button>
          <button
            type="button"
            className="dz-ep-b"
            aria-label="Next entry"
            data-tip="Next entry"
            disabled={n < 2}
            onClick={() => go(1)}
          >
            <Icon name="chev-r" />
          </button>
        </>
      ) : (
        <span className="dz-ep-n">No entries yet</span>
      )}
    </div>
  );
}

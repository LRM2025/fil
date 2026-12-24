/* Insert › From Fil (DesignLayers.jsx InsertPanel): the canvas's motion
   scenes, to put one on the page (media.js). It plays its own page, as it
   is now. */
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Popover } from './designFields.jsx';

/** The canvas's scenes of `kind` (`load(kind)`: a promise of them), each
    put on the page with onPick(scene). */
export function ScenePicker({ anchor, kind, load, onPick, onClose }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  // (Read once per kind: the editor gives a new `load` each render.)
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    let on = true;
    loader.current(kind).then(
      (l) => on && setList(l),
      () => on && setList([]),
    );
    return () => {
      on = false;
    };
  }, [kind]);
  const pick = async (s) => {
    if (busy) return;
    setBusy(s.key);
    const ok = await onPick(s);
    setBusy(null);
    if (ok !== false) onClose();
  };
  return (
    <Popover
      anchor={anchor}
      title="Motion scenes"
      onClose={onClose}
      width={300}
    >
      {list && !list.length && (
        <p className="fz-varnote dz-scenes-none">
          No motion scenes on this canvas yet. Make one with a Code node set to
          Motion.
        </p>
      )}
      {list?.length > 0 && (
        <div className="dz-scenes">
          {list.map((s) => (
            <div key={s.key} className="dz-scene">
              <button
                type="button"
                className="dz-scene-pick"
                disabled={!!busy}
                aria-label={`Add ${s.name} to the page`}
                onClick={() => pick(s)}
              >
                <span
                  className="dz-scene-thumb"
                  style={
                    s.thumb
                      ? { backgroundImage: `url("${s.thumb}")` }
                      : undefined
                  }
                >
                  {!s.thumb && <Icon name="clapper" />}
                </span>
                <span className="dz-scene-t">
                  <b>{s.name}</b>
                  <small>{busy === s.key ? 'Adding…' : 'Motion scene'}</small>
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
      {list?.length > 0 && (
        <p className="fz-varnote dz-scenes-note">
          A motion scene plays on the page, round and round, as it is now. Add
          it again after you change it.
        </p>
      )}
    </Popover>
  );
}

import { useEffect, useRef, useState } from 'react';
import { coverKey, coverOf } from './movieCover.js';

const NONE = new Map();

/** A video edit's cover on its node: its first frame, drawn from its
    files (movieCover.js); its first scene's picture until it's drawn, or
    when it can't be. `assets` are the files showing at 0 s (asset id →
    asset). */
export function MovieCover({ edit, assets = NONE, first }) {
  const cv = useRef(null);
  const [drawn, setDrawn] = useState(false);
  const key = edit ? coverKey(edit) : '';
  useEffect(() => {
    if (!edit) return;
    let on = true;
    coverOf(edit, assets)
      .then((src) => {
        const c = cv.current;
        if (!on || !src || !c) return;
        c.width = src.width;
        c.height = src.height;
        c.getContext('2d').drawImage(src, 0, 0);
        setDrawn(true);
      })
      .catch(() => {});
    return () => {
      on = false;
    };
    // Again when what shows at 0 s changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <span className="lv-movie-cover">
      {!drawn && first && (
        <img
          src={first.thumb || first.url}
          alt=""
          draggable="false"
          decoding="async"
        />
      )}
      <canvas ref={cv} hidden={!drawn} />
    </span>
  );
}

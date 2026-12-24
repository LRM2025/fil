import { useEffect, useState } from 'react';
import { partOf } from './edit.js';

/* Export's word on see-through videos this browser would export on black
   (ExportMenu.jsx; media.js exportsOnBlack, codecs.js readsSeeThrough):
   read again only when what's exported changes (the edit, or what's marked
   In to Out), and kept as it was when it says the same. In to Out is a new
   edit each time it's worked out, so it's worked out here, not handed in. */

const same = (a, b) =>
  a.length === b.length &&
  a.every((c, i) => c.id === b[i].id && c.name === b[i].name);

/** The clips (one a file) of edit `whole` that would come out on black,
    exported whole or, with `only`, from `part[0]` to `part[1]`. */
export function useExportsOnBlack(store, whole, part, only) {
  const [dark, setDark] = useState([]);
  const from = only && part ? part[0] : null,
    to = only && part ? part[1] : null;
  useEffect(() => {
    let on = true;
    const edit = from != null ? partOf(whole, from, to) : whole;
    store
      ?.exportsOnBlack?.(edit)
      .then((list) => on && setDark((was) => (same(was, list) ? was : list)))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [store, whole, from, to]);
  return dark;
}

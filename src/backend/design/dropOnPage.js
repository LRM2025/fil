/* Things dragged onto a page in the Design tab: files from the computer, and
   what's in Insert and Assets. What files can do there, by what's known of
   them while they're still being dragged (their types) and once dropped. */

/** The most files one drop puts on a page. */
export const DROP_MOST = 10;

/** Files of `types` (the browser's, while they're dragged): what one of them
    replaces under the pointer. A picture a picture, a video a video; several
    files only ever add. */
export function replacesFor(types) {
  if (types.length !== 1) return [];
  if (/^image\//.test(types[0])) return ['img'];
  if (/^video\//.test(types[0])) return ['video'];
  return [];
}

/** Of what was dropped, what can go on a page, and what's left out of it. */
export function dropFilesOf(files) {
  const list = [...(files || [])];
  const usable = list.filter((f) => /^(image|video)\//.test(f.type || ''));
  return {
    files: usable.slice(0, DROP_MOST),
    left: list.length - Math.min(usable.length, DROP_MOST),
  };
}

/** Whether a drag holds files from the computer. */
export const holdsFiles = (dt) => [...(dt?.types || [])].includes('Files');

/** The label following the pointer while something's dragged. */
export function dragGhost({ label, thumb }) {
  const g = document.createElement('div');
  g.className = 'dz-drag-ghost';
  if (thumb) {
    const i = document.createElement('img');
    i.src = thumb;
    i.alt = '';
    g.appendChild(i);
  }
  const t = document.createElement('span');
  t.textContent = label;
  g.appendChild(t);
  document.body.appendChild(g);
  return g;
}

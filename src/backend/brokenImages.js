/* A picture that won't load (its file replaced, its link run out, the network
   gone) would show the browser's torn-picture mark and a border wherever it's
   sized by CSS, even with an empty alt. Marked here instead, it shows nothing
   (workspace.css), so whatever is behind it, a card's dot grid or a
   placeholder, stays. A new link that loads clears the mark. Load and error
   don't bubble, so they're caught on the way down. */
export const GONE = 'data-gone';

const isImage = (el) => el?.tagName === 'IMG';

/** Watches `doc`'s pictures; returns the function that stops. */
export function hideBrokenImages(doc = document) {
  const error = (e) => {
    if (isImage(e.target)) e.target.setAttribute(GONE, '');
  };
  const load = (e) => {
    if (isImage(e.target)) e.target.removeAttribute(GONE);
  };
  doc.addEventListener('error', error, true);
  doc.addEventListener('load', load, true);
  return () => {
    doc.removeEventListener('error', error, true);
    doc.removeEventListener('load', load, true);
  };
}

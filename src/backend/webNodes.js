/* A web page brought onto the canvas is a Clone: a copy of the page's HTML
   kept in Fil, to open in Design and change. Nothing that happens to it
   reaches the site. */

/** Whether document content `c` is a Clone's. */
export const isCloneDoc = (c) => !!c?.url;

/** A site's name for its address: "apple.com". */
export const siteName = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return String(url || '');
  }
};

/** The foot's words for a Clone of `url`. */
export const cloneNote = (url) => `Copy of ${siteName(url)}`;

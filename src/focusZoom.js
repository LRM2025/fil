/* iOS Safari zooms the whole page in when a field with words under 16 px takes
   focus, and leaves it there: the page's sides stay cut off until it's pinched
   back. A maximum scale stops that, and iOS lets people pinch to zoom anyway.
   Elsewhere a maximum scale takes pinch zoom away, so it's for iOS alone. */

/** Whether `nav` is an iPhone or an iPad (which says it's a Mac, with a touch screen). */
export const isIOS = (nav) =>
  /iPhone|iPad|iPod/.test(nav.userAgent) ||
  (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);

export function stopFocusZoom(doc = document, nav = navigator) {
  const meta = doc.querySelector('meta[name="viewport"]');
  if (meta && isIOS(nav) && !/maximum-scale/.test(meta.content))
    meta.content += ',maximum-scale=1';
}

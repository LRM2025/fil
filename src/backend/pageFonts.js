/* A page's fonts from another site's stylesheet, for drawing its picture
   (pageThumbs.js). modern-screenshot embeds only the @font-face rules it can
   read, and a stylesheet from another site (a Google Fonts <link>) can't be
   read from the page's sandboxed frame, so the picture showed its fallback
   fonts, whose other widths wrap lines elsewhere (a title drawn over the
   line below it). */

/** Reads the @font-face rules of `doc`'s stylesheets it can't read itself
    into a sheet of its own that doesn't apply (media "not all"), where
    modern-screenshot finds them, their links made whole. Runs in the
    page's frame, from its source (pageThumbs.js SHOT), so it's whole in
    itself. */
export async function outsideFonts(doc = document, get = fetch) {
  await Promise.all(
    Array.from(doc.styleSheets).map(async (sheet) => {
      try {
        sheet.cssRules;
        return;
      } catch {
        // Another site's: read below.
      }
      if (!sheet.href) return;
      try {
        const r = await get(sheet.href);
        const faces = r.ok && (await r.text()).match(/@font-face\s*{[^}]*}/g);
        if (!faces) return;
        const style = doc.createElement('style');
        style.media = 'not all';
        style.textContent = faces
          .join('\n')
          .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => {
            try {
              return 'url("' + new URL(u, sheet.href).href + '")';
            } catch {
              return m;
            }
          });
        doc.head.appendChild(style);
      } catch {
        // Unreadable: drawn in its fallbacks, as before.
      }
    }),
  );
}

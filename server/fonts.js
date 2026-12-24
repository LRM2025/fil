import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/* The fonts an SVG's text is drawn in when it's made a picture (svgPng in
   server/jobs.js: library tiles, agents' previews, what models are shown).
   A server or container may have no fonts, and every letter would come out
   as an empty box; this points fontconfig, which sharp's librsvg finds
   fonts through, at Inter in server/fonts/ (fonts.conf there maps every
   family to it). Fontconfig reads these the first time it draws text, so
   loading this before then is enough. On macOS, text is drawn through
   CoreText and this changes nothing. */

const here = (path) => {
  try {
    return fileURLToPath(new URL(path, import.meta.url));
  } catch {
    return null;
  }
};

/** server/fonts, beside this file, or under the folder Fil runs in. */
export const FONTS_DIR =
  [here('./fonts/'), join(process.cwd(), 'server/fonts')].find(
    (dir) => dir && existsSync(join(dir, 'fonts.conf')),
  ) || null;

// A fontconfig the environment names already wins.
if (FONTS_DIR && !process.env.FONTCONFIG_FILE) {
  process.env.FONTCONFIG_PATH = FONTS_DIR;
  process.env.FONTCONFIG_FILE = join(FONTS_DIR, 'fonts.conf');
}

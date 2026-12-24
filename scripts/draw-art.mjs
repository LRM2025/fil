/* Draws the built-in pictures: `node scripts/draw-art.mjs` for all of them,
   or name the ones to draw. Each is an SVG built in code (scripts/art) and
   written to public/art/<name>.webp. Same code, same picture, every time. */

import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';
import { W, H, BLEED, picture } from './art/kit.mjs';
import { pictures as keyboard } from './art/keyboard.mjs';
import { pictures as places } from './art/places.mjs';
import { pictures as things } from './art/things.mjs';
import { pictures as paper } from './art/paper.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'art');
const ART = { ...keyboard, ...places, ...things, ...paper };
const QUALITY = 82;

const render = (svg) => sharp(Buffer.from(svg), { unlimited: true });

/** What a lens does to the finished drawing: softness out of focus, a
    bloom round bright things, darker corners, grain. */
async function throughLens(pic) {
  const png = await render(pic.svg()).removeAlpha().png({ compressionLevel: 1 }).toBuffer();
  const image = `<image x="${-BLEED}" y="${-BLEED}" width="${W + 2 * BLEED}" height="${H + 2 * BLEED}" href="data:image/png;base64,${png.toString('base64')}"/>`;
  const out = picture().put(image);
  const { bloom, tilt = [], grain = 0, vignette } = pic.lens(out);
  for (const [soft, where] of tilt) out.put(`<g ${out.mask(where)}><g ${out.soften(soft)}>${image}</g></g>`);
  if (bloom) out.put(`<g style="mix-blend-mode:screen" opacity="${bloom[1]}"><g ${out.filter(`<feColorMatrix values="1.6 0 0 0 -.42 0 1.6 0 0 -.42 0 0 1.6 0 -.42 0 0 0 1 0"/><feGaussianBlur stdDeviation="${bloom[0]}"/>`)}>${image}</g></g>`);
  if (vignette) out.vignette(...vignette);
  if (grain) out.grain(grain);
  return out.svg();
}

/** A picture's pixels. One with a `half` has another drawing right of a
    line; `after` puts the last strokes over both. */
async function draw(pic) {
  if (pic.half) {
    const right = await render(pic.half.from.svg()).extract({ left: pic.half.x + BLEED, top: 0, width: W + BLEED - pic.half.x, height: H + 2 * BLEED }).png().toBuffer();
    const top = picture('none');
    pic.after(top);
    return sharp(await render(pic.svg()).composite([{ input: right, left: pic.half.x + BLEED, top: 0 }, { input: Buffer.from(top.svg()), left: 0, top: 0 }]).png().toBuffer());
  }
  return render(pic.lens ? await throughLens(pic) : pic.svg());
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ART);
await mkdir(OUT, { recursive: true });
let total = 0;
for (const name of names) {
  if (!ART[name]) {
    console.error(`No picture called ${name}. There are: ${Object.keys(ART).join(', ')}`);
    process.exitCode = 1;
    continue;
  }
  const file = await (await draw(ART[name]()))
    .extract({ left: BLEED, top: BLEED, width: W, height: H })
    .removeAlpha()
    .webp({ quality: QUALITY, effort: 5 })
    .toBuffer();
  await writeFile(path.join(OUT, `${name}.webp`), file);
  total += file.length;
  console.log(`${name.padEnd(18)} ${(file.length / 1024).toFixed(0).padStart(5)} KB`);
}
console.log(`${names.length} pictures, ${(total / 1024 / 1024).toFixed(2)} MB`);

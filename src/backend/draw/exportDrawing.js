/* A drawing saved as a picture: SVG as marks.js draws it, or PNG at twice
   its size, in the theme it's seen in, on its paper; and the picture a run
   it's wired into is sent (light, on white), as the server draws it too. */
import { drawingSvg, pictureSvg, pictureSize, fileName } from './marks.js';

const theme = () =>
  document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
const PAPER = { light: '#ffffff', dark: '#17181b' };

function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** SVG markup `svg` as a `width` × `height` PNG. */
async function pngOf(svg, width, height) {
  const img = new Image();
  img.decoding = 'async';
  img.src = svgUrl(svg);
  await img.decode();
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d').drawImage(img, 0, 0, width, height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('The drawing couldn’t be drawn as a picture.');
  return blob;
}
/** SVG markup as an address an <img> shows. */
export const svgUrl = (svg) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

/** Downloads drawing `list` ({ id, z, d }) on its w × h board as `kind`
    ('png' or 'svg'). */
export async function downloadDrawing({ name, w, h, list, kind = 'png' }) {
  const t = theme();
  const svg = drawingSvg(list, { w, h, theme: t, bg: PAPER[t] });
  if (kind === 'svg')
    return save(
      new Blob([svg], { type: 'image/svg+xml' }),
      fileName(name, 'svg'),
    );
  save(
    await pngOf(svg, Math.round(w * 2), Math.round(h * 2)),
    fileName(name, 'png'),
  );
}

/** Drawing `list` on its w × h board as the PNG file a run is sent,
    named after its node. */
export async function drawingPicture({ name, w, h, list }) {
  const [pw, ph] = pictureSize(w, h);
  const blob = await pngOf(pictureSvg(list, { w, h }), pw, ph);
  return new File([blob], fileName(name, 'png'), { type: 'image/png' });
}
export { fileName };

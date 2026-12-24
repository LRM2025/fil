import manifest from '../../../plugins/figma/manifest.json?raw';
import code from '../../../plugins/figma/code.js?raw';
import ui from '../../../plugins/figma/ui.html?raw';
import { zipFiles } from '../designSystem.js';
import { copyText } from '../copyText.js';
import { framerHTML, figmaCopy } from './layerCopy.js';
import { clickWrite, copyType } from './clickWrite.js';

/* A page or an app on the clipboard as layers, for Figma or Framer (the
   Design tab's Export › Copy for Figma and Copy for Framer), and Fil's
   plugin for Figma (plugins/figma) as a zip to download: its files, and
   how to put it in Figma, made from the plugin's own files, so it's always
   the one in this build. */

const README = `Fil for Figma

Brings a page from Fil into Figma as layers you can edit: frames with auto
layout, text with its fonts, pictures and drawings.

Put it in Figma (once, in Figma's desktop app):
1. Unzip this folder somewhere it can stay.
2. In Figma, open a design file, then the main menu › Plugins ›
   Development › Import plugin from manifest…
3. Pick manifest.json in this folder.

Use it:
1. In Fil, open the page in Design and pick Export › Copy for Figma.
2. In Figma, open Plugins › Development › Fil.
3. Press ⌘V (Ctrl+V on Windows) in its window. The page comes in as one
   frame, selected, in the middle of the view.

https://github.com/MengTo/fil
`;

/** The plugin's folder as a zip: { 'Fil for Figma/…': text }. */
export function figmaPluginZip() {
  return zipFiles({
    'Fil for Figma/manifest.json': manifest,
    'Fil for Figma/code.js': code,
    'Fil for Figma/ui.html': ui,
    'Fil for Figma/README.txt': README,
  });
}

/** Downloads the plugin's zip. */
export function downloadFigmaPlugin() {
  const url = URL.createObjectURL(
    new Blob([figmaPluginZip()], { type: 'application/zip' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Fil for Figma.zip';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** What a copy for `to` writes, from the layers `made` will give: { L, text }. */
export const layersCopy = (to, made) =>
  made.then((L) => ({
    L,
    text: to === 'framer' ? framerHTML(L) : figmaCopy(L),
  }));

/** Copy for Figma or Framer (`to`): the layers `made` will give
    (pageLayers.js, as a promise) on the clipboard, as Fil's Figma plugin
    (JSON) or Framer's canvas (its HTML) pastes them, then said so with
    `toast`. The clipboard is asked at once, with the layers to come:
    Safari lets a click write to it, not a moment after. Where the click
    came before this code did, the Design tab asked it already (`early`:
    { out, wrote }, clickWrite.js with layersCopy's text). */
export function copyLayers(to, made, toast, early = null) {
  const framer = to === 'framer';
  const out = early?.out || layersCopy(to, made);
  const wrote = early
    ? early.wrote
    : clickWrite(
        copyType(to),
        out.then((o) => o.text),
      );
  (async () => {
    try {
      const o = await out;
      let ok = wrote
        ? await wrote.then(
            () => true,
            () => false,
          )
        : false;
      if (!ok && !framer) ok = await copyText(o.text);
      if (!ok && framer) {
        // (As a copy does, where the clipboard can't be written to.)
        const put = (e) => {
          e.clipboardData.setData('text/html', o.text);
          e.preventDefault();
        };
        document.addEventListener('copy', put, { once: true });
        try {
          ok = document.execCommand('copy');
        } catch {
          ok = false;
        }
        document.removeEventListener('copy', put);
      }
      if (!ok) throw new Error('It couldn’t be copied. Try again.');
      const more = o.L.partial
        ? ` Its first ${o.L.layers.toLocaleString('en-US')} layers came: it has more than a copy holds.`
        : '';
      if (framer)
        toast(
          `Copied ${o.L.title} for Framer. Paste it on a Framer page: it comes in as layers.${more}`,
        );
      else
        toast(
          `Copied ${o.L.title} for Figma. In Figma, open Fil’s plugin and paste.${more}`,
          { action: { label: 'Get the plugin', run: downloadFigmaPlugin } },
        );
    } catch (err) {
      toast(err?.message || 'It couldn’t be copied.', { bad: true });
    }
  })();
}

import sharp from 'sharp';
import { pageOutline, liveParts } from './pageOutline.js';
import { PAGE_THUMB } from './models.js';
import { PAGE_PICTURE } from '../src/backend/pastedPage.js';

/* A page pasted from the web, as a Code node's run reads it: not its HTML
   (a site builder's, megabytes of it for a Framer site: KYMA's is 2.4 MB,
   1.2 MB of it still after every cleanup, and 28 KB of it words) but what
   it shows. An outline of its parts in order, with their headings, words
   and pictures (each picture's address on its site), its fonts and
   colours, and pictures of it as it looks, top to bottom, from the
   picture of all of it a studio tab drew beside it (pageThumbs.js
   drawWholePage), or its first screen's when there's none. The model makes
   a page of its own from them (code.js pageText). A Design-tab agent edit
   still edits the page itself. */

// What a run reads of one: the review's outline, longer, with its words
// whole and its pictures' addresses.
const OUTLINE = { max: 24000, lineMax: 600, links: true };
// The picture is cut into strips this tall (in its pixels: 2,560 of the
// page's at the half size it's drawn at), laid side by side, at most this
// many to a picture, so a long page comes in a few pictures a model reads
// whole rather than in long ones it shrinks.
const STRIP = 1280;
const ACROSS = 4;
const GAP = 24;

/** The picture beside page `path`: { body, whole }, all of the page or
    its first screen, or null. */
async function pictureOf(admin, path) {
  const bucket = admin.storage.from('library');
  for (const [suffix, whole] of [
    [PAGE_PICTURE, true],
    [PAGE_THUMB, false],
  ]) {
    const { data } = await bucket.download(path + suffix);
    if (data) return { body: Buffer.from(await data.arrayBuffer()), whole };
  }
  return null;
}

/** JPEG `body` as a data: address (one a model reads like a link). */
const dataUrl = (body) => `data:image/jpeg;base64,${body.toString('base64')}`;

/** Picture `body` of a whole page, `height` px tall, in at most `most`
    pictures of strips laid side by side, top to bottom, left to right:
    { images, shown } where `shown` is how much of the page they show (1
    for all of it). */
export async function stripSheets(body, most) {
  const { width, height } = await sharp(body).metadata();
  const strips = Math.ceil(height / STRIP);
  const sheets = Math.min(most, Math.ceil(strips / ACROSS));
  if (!(sheets > 0) || !width) return { images: [], shown: 0 };
  const count = Math.min(strips, sheets * ACROSS);
  const per = Math.ceil(count / sheets);
  const images = [];
  for (let first = 0; first < count; first += per) {
    const list = [];
    for (let i = first; i < Math.min(count, first + per); i++) {
      const top = i * STRIP;
      list.push(
        await sharp(body)
          .extract({
            left: 0,
            top,
            width,
            height: Math.min(STRIP, height - top),
          })
          .toBuffer(),
      );
    }
    const tall = Math.min(STRIP, height - first * STRIP);
    images.push(
      dataUrl(
        await sharp({
          create: {
            width: list.length * width + (list.length - 1) * GAP,
            height: tall,
            channels: 3,
            background: '#7a7a7a',
          },
        })
          .composite(
            list.map((input, k) => ({
              input,
              left: k * (width + GAP),
              top: 0,
            })),
          )
          .jpeg({ quality: 80 })
          .toBuffer(),
      ),
    );
  }
  return { images, shown: Math.min(1, (count * STRIP) / height) };
}

/** What `text`'s scripts drew live ({ live }: liveParts), to make live
    again; {} when nothing. */
const liveOf = (text) => {
  const live = liveParts(text);
  return live.length ? { live } : {};
};
/** Pasted page `row` (its `text`, pasted from `url`) as a run reads it: its
    code entry ({ name, mime, text: its outline, rebuild }) and the
    pictures of it, at most `room` of them, which go after the run's own. */
export async function pastedRef(admin, row, text, url, room) {
  const picture =
    room > 0
      ? await pictureOf(admin, row.storage_path).catch(() => null)
      : null;
  let images = [],
    shows = 'none',
    shown = 0;
  if (picture?.whole) {
    ({ images, shown } = await stripSheets(picture.body, room).catch(() => ({
      images: [],
      shown: 0,
    })));
    if (images.length) shows = shown < 1 ? 'top' : 'whole';
  } else if (picture) {
    images = [dataUrl(picture.body)];
    shows = 'first';
  }
  return {
    code: {
      name: row.name,
      mime: row.mime_type,
      text: pageOutline(text, { mime: row.mime_type, ...OUTLINE }),
      rebuild: {
        url,
        pictures: images.length,
        shows,
        shown: Math.round(shown * 100),
        ...liveOf(text),
      },
    },
    images,
  };
}

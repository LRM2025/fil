/* The video editor's sound reader (sound.js), in a worker of its own so
   decoding never waits on the editor's main thread (media.js). Each
   message { id, op, … } is answered { id, out } or { id, error, unreadable }. */

import * as mb from 'mediabunny';
import { soundReader, Unreadable } from './sound.js';

const handle = soundReader(mb);
self.onmessage = async ({ data }) => {
  try {
    const [out, transfer = []] = await handle(data);
    self.postMessage({ id: data.id, out }, transfer);
  } catch (e) {
    self.postMessage({
      id: data.id,
      error: e?.message || 'It couldn’t be read.',
      unreadable: e instanceof Unreadable,
    });
  }
};

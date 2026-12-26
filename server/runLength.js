/* What a run billed by the second checks before it sends a file to anyone.

   Its price goes by the file's real length (realLength.js), read from a few
   places in it while you wait. Here, in the background, the file is read to
   its end, and one that runs longer than its price pays for isn't sent. */

import { measured } from './realLength.js';

// (`priced`: it's about the file itself, not whoever was to read it.)
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status, priced: true });
const SAVE = 'Save it as a new MP4, MP3, WAV or M4A and use that one.';

/** What to do about a file whose length can't be told. */
export const untold = () =>
  fail(`This file’s length can’t be checked, so it can’t be priced. ${SAVE}`);
/** How long the stored file at `path` runs, in seconds, read to its end;
    throws when it can't be told. */
export async function secondsFor(admin, path) {
  const m = await measured(admin, path, { sound: true, whole: true });
  if (!m?.seconds) throw untold();
  return m.seconds;
}

/** Whether `seconds` costs no more than the `held` cents a run holds, by
    `centsOf(seconds)`. A little over is let go: a very long file is priced
    by what it says of itself, which can be a moment out. */
export const covered = (held, centsOf, seconds) =>
  !Number.isFinite(held) || centsOf(Math.max(0, seconds * 0.98 - 1)) <= held;

/** Why a run stops when its file runs longer than its price pays for. */
export const tooLong = () =>
  fail(
    `This file runs longer than it says, so it was priced too low and wasn’t sent. ${SAVE}`,
    409,
  );

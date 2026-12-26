/* What a run that failed cost. Most cost nothing: the provider made nothing.
   Some were paid for all the same: an answer cut off or declined, a video
   heard before the rest went wrong. Those end here with what they used, so
   Usage adds up to what your providers bill and an agent key's daily limit
   counts it. */

import { updateJob } from './jobs.js';

/** Failure `e`, with the `usd` its answer cost all the same. */
export const paidFor = (e, usd) =>
  Object.assign(e, { usd: (e.usd || 0) + (usd || 0) });

/** Ends background run `id`, which failed for `why` after `usd` was spent on
    it. `usage` is what's kept with the run besides. Never throws. */
export async function endFailed(admin, id, { why, usd = 0, usage = null }) {
  const cost = Number.isFinite(usd) && usd > 0 ? usd : 0;
  const kept = cost ? { ...usage, usd: cost } : usage;
  await updateJob(
    admin,
    id,
    {
      status: 'failed',
      error:
        String(why || '')
          .trim()
          .slice(0, 400) || 'It didn’t work. Try again.',
      ...(kept ? { usage: kept } : {}),
    },
    { spent: cost * 100 },
  ).catch((e) => console.warn('Could not end a failed run', id, e?.message));
}

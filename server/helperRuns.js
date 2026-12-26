import { AsyncLocalStorage } from 'node:async_hooks';
import { tokenUsd } from './models.js';

/* Helper calls: Claude's small jobs (a plan, a rewrite, alt text, a canvas's
   name) and the picture one of them draws. They make no generation job, so
   what each cost on your key is kept here (public.helper_costs), for Usage
   in Settings. Keeping it never gets in the way of the answer. */

let store = null; // { db, owner }

/** Where the costs go, once Fil is open (server/local/app.js). */
export const connectCosts = (at) => (store = at);

const counting = new AsyncLocalStorage();
/** Runs `run`, then tells `told` what the helper calls in it cost, in USD,
    whether or not it threw. */
export async function countHelp(run, told) {
  const sum = { usd: 0 };
  try {
    return await counting.run(sum, run);
  } finally {
    await told(sum.usd);
  }
}

/** Keeps what helper `task` cost: `usage` of Claude `model`, or `usd`. */
export async function helperCost(
  task,
  { model = null, usage = null, usd = null } = {},
) {
  const cost =
    usd ??
    tokenUsd(model, {
      input: usage?.input_tokens,
      output: usage?.output_tokens,
      cached: usage?.cache_read_input_tokens,
      cacheWrite: usage?.cache_creation_input_tokens,
    });
  if (!(cost > 0)) return;
  const sum = counting.getStore();
  if (sum) sum.usd += cost;
  if (!store) return;
  try {
    await store.db.query(
      'insert into public.helper_costs(task, model, actor_id, usd) values($1, $2, $3, $4)',
      [task, model, store.owner, cost],
    );
  } catch (e) {
    console.warn('A helper’s cost wasn’t kept:', e?.message);
  }
}

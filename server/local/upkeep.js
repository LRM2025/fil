import { adminClient } from '../jobs.js';
import { chatInline, syncPending } from '../studio.js';
import { carryChats } from '../chatCarry.js';

/* What Fil looks after between requests: runs whose provider is still
   working are asked about, so they finish with no tab open;
   and a chat's task whose step has settled takes its next one. */

const EVERY = 30_000;

export function startUpkeep() {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await syncPending(adminClient());
      await carryChats(adminClient(), { startChat: chatInline });
    } catch (e) {
      console.error('Checking on runs failed:', e.message);
    } finally {
      busy = false;
    }
  }, EVERY);
  timer.unref();
  return () => clearInterval(timer);
}

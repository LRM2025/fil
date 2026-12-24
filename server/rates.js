/* The day's exchange rates for calculators (src/backend/calc.js): the
   European Central Bank's reference rates against the euro, set once
   each working day. Cached for six hours; the last rates read stand in
   while the ECB can't be reached. */

import { evaluate, isCalcDoc, readEcbRates } from '../src/backend/calc.js';

const ECB = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
let kept = { rates: null, at: 0 };
/** { base: 'EUR', date, rates: { USD, JPY, … } }, or null. */
export async function dayRates() {
  if (kept.rates && Date.now() - kept.at < 6 * 3600e3) return kept.rates;
  try {
    const response = await fetch(ECB, { signal: AbortSignal.timeout(5000) });
    const rates = response.ok ? readEcbRates(await response.text()) : null;
    if (rates) kept = { rates, at: Date.now() };
  } catch {
    /* the last rates read, if any */
  }
  return kept.rates;
}

/** The day's rates when one of canvas nodes `nodes` is a calculator that
    changes money from one currency to another, else null (nothing asked
    of the ECB). */
export const ratesFor = (nodes) =>
  nodes.some(
    (n) =>
      n.kind === 'doc' && isCalcDoc(n.c) && evaluate(n.c.text || '').needsRates,
  )
    ? dayRates()
    : Promise.resolve(null);

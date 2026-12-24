/* What runs cost, in the words people read. Every price in Fil is an
   estimate in US cents, worked out from the provider's own price list
   (server/models.js): the provider bills it to the key's account. */

/** `cents` as dollars: "$0.40", "$12", "$0.005" for part of a cent. */
export function money(cents) {
  const n = Number(cents) || 0;
  if (n > 0 && n < 1) return `$${(n / 100).toFixed(3)}`;
  const d = n / 100;
  return `$${d.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(d) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** A price from `min` to `max` cents: "$0.10 to $0.40", or the one. */
export const moneyRange = (min, max) =>
  min >= max ? money(max) : `${money(min)} to ${money(max)}`;

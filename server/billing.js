import { serverSecret } from './secret.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

// Canonical inputs bind a price to one exact request.
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .filter((k) => value[k] !== undefined)
            .map((k) => [k, canonical(value[k])]),
        )
      : value;
export function generationFingerprint(body, userId) {
  const { action, quote, maxCents, ...input } = body;
  return createHash('sha256')
    .update(JSON.stringify(canonical({ ...input, userId })))
    .digest('hex');
}
const sign = (value) =>
  createHmac('sha256', serverSecret()).update(value).digest('base64url');
export function makeQuote(fingerprint, maximum, now = Date.now()) {
  const payload = Buffer.from(
    JSON.stringify({ fingerprint, maximum, expires: now + 5 * 60_000 }),
  ).toString('base64url');
  return {
    maximum,
    token: payload + '.' + sign(payload),
    expires: now + 5 * 60_000,
  };
}
export function checkQuote(token, fingerprint, maximum, now = Date.now()) {
  try {
    const [payload, mac, ...extra] = String(token).split('.');
    const expected = Buffer.from(sign(payload));
    const actual = Buffer.from(mac || '');
    if (
      extra.length ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      return false;
    const q = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return (
      q.fingerprint === fingerprint && q.maximum === maximum && q.expires > now
    );
  } catch {
    return false;
  }
}

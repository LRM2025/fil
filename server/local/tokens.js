import { createHmac, timingSafeEqual } from 'node:crypto';
import { serverSecret } from '../secret.js';

/* Signed tokens (HS256 JWTs) for the session in the browser and for links to
   stored files. Each use has its own key, so one never passes for another. */

const b64 = (v) =>
  Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString(
    'base64url',
  );
const HEADER = b64({ alg: 'HS256', typ: 'JWT' });
const mac = (use, text) =>
  createHmac(
    'sha256',
    createHmac('sha256', serverSecret())
      .update('fil-token:' + use)
      .digest(),
  )
    .update(text)
    .digest('base64url');

/** A token for `use` saying `claims`, good for `seconds`. */
export function signToken(use, claims, seconds) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${HEADER}.${b64({ ...claims, iat: now, exp: now + seconds })}`;
  return `${body}.${mac(use, body)}`;
}

/** What a token for `use` says, or null: not ours, changed or expired. */
export function readToken(use, token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== HEADER) return null;
  const want = Buffer.from(mac(use, `${parts[0]}.${parts[1]}`));
  const got = Buffer.from(parts[2]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const claims = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8'),
    );
    return Number.isInteger(claims.exp) && claims.exp > Date.now() / 1000
      ? claims
      : null;
  } catch {
    return null;
  }
}

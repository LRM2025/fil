/* The server's own secret: file links, quotes and other tokens Fil signs for
   itself are keyed from it. It is made on this computer the first time Fil
   starts (server/local/home.js) and never leaves the server. Without one
   nothing may be signed, so asking for it before then stops the request. */
let secret = null;

export function setServerSecret(value) {
  if (typeof value !== 'string' || value.length < 32)
    throw new Error('Fil’s server secret is missing or too short.');
  secret = value;
}

export function serverSecret() {
  if (!secret) throw new Error('Fil’s server secret isn’t set.');
  return secret;
}

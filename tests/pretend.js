import { pretend } from './providers.js';

/* Loaded before Fil (`npm run pretend`): the world outside answers from
   providers.js. Requests to this computer go through as they are. */
const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const host = new URL(input?.url || input).hostname;
  return host === '127.0.0.1' || host === 'localhost'
    ? real(input, init)
    : pretend(input, init);
};
console.log('Providers are pretend: nothing is sent out or spent.');

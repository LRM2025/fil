import { hasKey } from './keys.js';
import { KEY_PROVIDERS } from '../src/data/providerKeys.js';

/* Which AI providers this Fil has a key for. Keys never leave the server
   (server/keys.js); the studio, agents and chats read only these flags. */

/** Every provider, and whether its key is here. */
export const providers = () =>
  Object.fromEntries(KEY_PROVIDERS.map((p) => [p.id, hasKey(p.id)]));

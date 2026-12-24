import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Where Fil keeps everything on this computer: the database, the files and
   the secrets it signs and seals with. One folder (`.fil` beside the code,
   or FIL_DATA), readable by its owner alone. Copy it to back Fil up; delete
   it to start again. */

const read = (path) =>
  existsSync(path) ? readFileSync(path, 'utf8').trim() : null;
/** A file only its owner may read, written once. */
function keep(path, make) {
  const had = read(path);
  if (had) {
    // A copy or an older umask may have opened it up.
    chmodSync(path, 0o600);
    return had;
  }
  const value = make();
  writeFileSync(path, value + '\n', { mode: 0o600, flag: 'wx' });
  return value;
}

const OWN = fileURLToPath(new URL('../../.fil', import.meta.url));

export function openHome(dir = process.env.FIL_DATA || OWN) {
  const home = resolve(dir);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  chmodSync(home, 0o700);
  const at = (...p) => join(home, ...p);
  for (const d of ['files', 'uploads', 'thumbs'])
    mkdirSync(at(d), { recursive: true, mode: 0o700 });
  const secret = () => randomBytes(32).toString('hex');
  return {
    dir: home,
    at,
    // What sessions, links and quotes are signed with.
    secret: keep(at('server.key'), secret),
    // What provider keys are sealed with. A file of its own, so a copy of
    // the database alone doesn't open them.
    vault: keep(at('vault.key'), secret),
  };
}

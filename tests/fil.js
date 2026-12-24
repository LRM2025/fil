import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';

/* Fil opened for a test: on a data folder of its own, with the world outside
   answered by `world` (a fetch), and asked as its own page asks. Nothing here
   uses the network, or reads the keys in your .env.local. */

const ORIGIN = 'http://127.0.0.1:4799';

/** Opens Fil. Returns:
    `fil` (server/local/app.js), its folder `dir`, the `workspace` and the
    page's `token`; `ask(path, body, { auth })`, `studio(body)` and
    `keys(op, more)` for its answers ({ status, text, data }); `said`, every
    answer so far; `lines`, everything logged; and `close({ keep })`, which
    leaves the folder with `keep`. */
export async function openTestFil(world) {
  const said = [];
  const lines = [];
  const had = {};
  const real = globalThis.fetch;
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) {
    had[m] = console[m];
    console[m] = (...args) =>
      lines.push(
        args
          .map((a) =>
            typeof a === 'string' ? a : a?.stack || JSON.stringify(a),
          )
          .join(' '),
      );
  }
  globalThis.fetch = world;
  const dir = await mkdtemp(join(tmpdir(), 'fil-test-'));
  const { openFil } = await import('../server/local/app.js');
  const fil = await openFil({ origin: ORIGIN, dir, env: null });
  const t = {
    fil,
    dir,
    said,
    lines,
    origin: ORIGIN,
    token: null,
    workspace: null,
  };

  t.ask = (path, body, { auth = t.token } = {}) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    const req = Object.assign(Readable.from([Buffer.from(text)]), {
      method: 'POST',
      url: path,
      headers: {
        host: new URL(ORIGIN).host,
        origin: ORIGIN,
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(text)),
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
    });
    return new Promise((resolve, reject) => {
      const parts = [];
      const res = new Writable({
        write(part, _, done) {
          parts.push(Buffer.from(part));
          done();
        },
      });
      res.writeHead = (status, headers) => {
        Object.assign(res, {
          statusCode: status,
          headersSent: true,
          sent: headers,
        });
        return res;
      };
      res.on('error', reject);
      res.on('finish', () => {
        const words = Buffer.concat(parts).toString('utf8');
        said.push(words);
        let data = null;
        try {
          data = JSON.parse(words);
        } catch {
          /* not JSON */
        }
        resolve({ status: res.statusCode, text: words, data });
      });
      fil
        .handle(req, res, () => reject(new Error('Not answered: ' + path)))
        .catch(reject);
    });
  };
  t.studio = (body) => t.ask('/api/studio', body);
  t.keys = (op, more = {}) => t.studio({ action: 'keys', op, ...more });
  t.close = async ({ keep = false } = {}) => {
    await fil.close();
    globalThis.fetch = real;
    Object.assign(console, had);
    if (!keep) await rm(dir, { recursive: true, force: true });
  };

  t.token = (
    await t.ask('/auth/v1/local', {}, { auth: null })
  ).data.access_token;
  said.length = 0; // (the session's own token)
  t.workspace = (
    await fil.db.query(
      'select workspace_id from public.memberships where user_id = $1',
      [fil.owner],
    )
  ).rows[0].workspace_id;
  return t;
}

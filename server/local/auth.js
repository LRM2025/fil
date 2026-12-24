import { asRole } from './database.js';
import { json, readBody } from './reply.js';
import { readToken, signToken } from './tokens.js';

/* Who is asking. This copy of Fil has one person, so there is nothing to
   sign in with: the app asks for a session when it opens, and only a page
   served by this same address is given one (app.js checks where it came
   from). */

const HOUR = 3600;
const MONTH = 30 * 24 * HOUR;

export function authApi(db, owner) {
  async function user(id) {
    const { rows } = await db.query(
      'select id, email, email_confirmed_at, raw_user_meta_data, created_at, last_sign_in_at from auth.users where id = $1',
      [id],
    );
    const u = rows[0];
    return u
      ? {
          id: u.id,
          aud: 'authenticated',
          role: 'authenticated',
          email: u.email,
          email_confirmed_at: u.email_confirmed_at,
          confirmed_at: u.email_confirmed_at,
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at,
          app_metadata: { provider: 'local', providers: ['local'] },
          user_metadata: u.raw_user_meta_data || {},
          identities: [],
          is_anonymous: false,
        }
      : null;
  }
  const session = async (id) => ({
    access_token: signToken(
      'session',
      { sub: id, role: 'authenticated', aud: 'authenticated' },
      HOUR,
    ),
    refresh_token: signToken('refresh', { sub: id }, MONTH),
    token_type: 'bearer',
    expires_in: HOUR,
    expires_at: Math.floor(Date.now() / 1000) + HOUR,
    user: await user(id),
  });
  const no = () =>
    json({ code: 'bad_jwt', message: 'invalid JWT', msg: 'invalid JWT' }, 401);

  /** A request under /auth/v1/. `own`: it came from Fil's own page. */
  return async function auth(request, url, who, { own }) {
    const path = url.pathname.slice('/auth/v1/'.length);
    if (path === 'settings')
      return json({ external: {}, disable_signup: true });
    if (path === 'local' && request.method === 'POST')
      return own
        ? json(await session(owner))
        : json({ message: 'Open Fil at its own address.' }, 403);
    if (path === 'token' && request.method === 'POST') {
      const body = JSON.parse(
        (await readBody(request, 20000))?.toString('utf8') || '{}',
      );
      const claims =
        own &&
        url.searchParams.get('grant_type') === 'refresh_token' &&
        readToken('refresh', body.refresh_token);
      if (!claims || claims.sub !== owner)
        return json(
          {
            code: 'refresh_token_not_found',
            message: 'Invalid Refresh Token: Refresh Token Not Found',
          },
          400,
        );
      return json(await session(owner));
    }
    if (path === 'logout') return new Response(null, { status: 204 });
    if (path === 'user') {
      const token = request.headers
        .get('authorization')
        ?.match(/^Bearer (.+)$/)?.[1];
      const claims = readToken('session', token);
      const u = claims && (await user(claims.sub));
      if (!u) return no();
      if (request.method === 'PUT') {
        const { data } = JSON.parse(
          (await readBody(request, 200000))?.toString('utf8') || '{}',
        );
        if (data && typeof data === 'object')
          await asRole(db, 'service', (tx) =>
            tx.query(
              "update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}') || $2::jsonb where id = $1",
              [u.id, JSON.stringify(data)],
            ),
          );
        return json(await user(u.id));
      }
      return json(u);
    }
    if (
      path.startsWith('admin/users/') &&
      request.method === 'GET' &&
      who === 'service'
    ) {
      const id = path.slice('admin/users/'.length);
      const u = /^[0-9a-f-]{36}$/i.test(id) ? await user(id) : null;
      return u
        ? json(u)
        : json({ code: 'user_not_found', message: 'User not found' }, 404);
    }
    return json({ message: 'Not found' }, 404);
  };
}

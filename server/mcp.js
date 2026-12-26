import { adminClient } from './jobs.js';
import {
  answer,
  rpcError,
  clientLabel,
  clientOf,
  sessionFor,
} from './mcpProtocol.js';
import { isAgentKey, keyFor, settleHolds } from './agentKeys.js';
import { TOOLS, INSTRUCTIONS, receiveUpload } from './mcpTools.js';
import {
  discovery,
  register,
  authorize,
  token,
  originOf,
  resourceMetadataUrl,
} from './mcpAuth.js';

/* Fil's MCP server, at /mcp on this computer's Fil (server/local/app.js).
   Claude Code, Codex, Cursor and other agents connect with only its
   address: Fil opens in the browser, where the person approves them
   (server/mcpAuth.js), or they send an agent key made under Agents. Either
   way they work on the person's own canvases (server/mcpTools.js), within
   the key's daily limit. */

const json = (data, status = 200, headers = {}) =>
  new Response(data == null ? null : JSON.stringify(data), {
    status,
    headers: {
      ...(data == null ? {} : { 'Content-Type': 'application/json' }),
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
// A whole page (2 MB at most, write_file) as JSON, with room for its
// escapes.
const MAX_BODY = 4.5 * 1024 * 1024;

/** Whose Bearer token it is: an agent key, or the studio's own access token
    (as the studio API takes). Null when neither is valid. */
async function authenticate(admin, header) {
  const token = header?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
  if (!token) return null;
  if (isAgentKey(token)) {
    const key = await keyFor(admin, token);
    if (!key) return null;
    const { data, error } = await admin.auth.admin.getUserById(key.user_id);
    return error || !data?.user ? null : { user: data.user, key };
  }
  const { data, error } = await admin.auth.getUser(token);
  return error || !data?.user ? null : { user: data.user, key: null };
}

/** `admin` stands in for the database client in tests. */
export async function handleMcp(request, { startCode, admin: given } = {}) {
  const url = new URL(request.url);
  // Connecting without a key (server/mcpAuth.js): discovery, registration,
  // the browser's approval and the token.
  if (request.method === 'OPTIONS')
    return json(null, 204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':
        'Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version',
    });
  if (url.pathname.startsWith('/.well-known/'))
    return discovery(request) || json({ error: 'not_found' }, 404);
  if (url.pathname === '/oauth/register' && request.method === 'POST')
    return register(request);
  if (url.pathname === '/oauth/authorize' && request.method === 'GET')
    return authorize(request);
  if (url.pathname === '/oauth/token' && request.method === 'POST')
    return token(request, given || adminClient());
  if (url.pathname.startsWith('/oauth/'))
    return json({ error: 'not_found' }, 404);
  // Files from the agent's computer, sent to the address upload_file gave.
  if (url.pathname.startsWith('/mcp/upload/'))
    return receiveUpload(request, given || adminClient());
  if (request.method === 'GET' || request.method === 'HEAD')
    return json(null, 405, { Allow: 'POST, DELETE' });
  // A session holds nothing here, so ending one is always fine.
  if (request.method === 'DELETE') return json(null, 204);
  if (request.method !== 'POST')
    return json(null, 405, { Allow: 'POST, DELETE' });
  const admin = given || adminClient();
  const header = request.headers.get('authorization');
  const auth = await authenticate(admin, header);
  // No token, or one that's revoked: the client asks to connect, the way the
  // discovery document says (MCP authorization, RFC 9728).
  if (!auth)
    return json(
      rpcError(
        null,
        -32001,
        'Not connected to Fil: connect again from your app, which opens Fil in the browser to approve it. Or send an agent key from Agents in Fil as “Authorization: Bearer fct_…”.',
      ),
      401,
      {
        'WWW-Authenticate': `Bearer realm="fil", resource_metadata="${resourceMetadataUrl(originOf(request))}"${header ? ', error="invalid_token"' : ''}`,
        'Access-Control-Expose-Headers': 'WWW-Authenticate',
      },
    );
  const raw = await request.text();
  if (raw.length > MAX_BODY)
    return json(rpcError(null, -32600, 'Request too large.'), 413);
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    return json(rpcError(null, -32700, 'Parse error'), 400);
  }
  const session = request.headers.get('mcp-session-id');
  const origin = url.origin;
  const one = async (m) => {
    const client =
      m?.method === 'initialize'
        ? clientLabel(m.params?.clientInfo?.name)
        : clientOf(session);
    const ctx = {
      admin,
      user: auth.user,
      key: auth.key,
      client,
      origin,
      startCode,
      holds: [],
    };
    try {
      return await answer(m, {
        tools: TOOLS,
        instructions: INSTRUCTIONS,
        session,
        context: async () => ctx,
      });
    } finally {
      // What the call held of its key's daily limit and didn't spend.
      await settleHolds(admin, ctx);
    }
  };
  // Batches came with protocol 2025-03-26; later ones send one message.
  if (Array.isArray(message)) {
    if (!message.length)
      return json(rpcError(null, -32600, 'Invalid Request'), 400);
    const out = (await Promise.all(message.map(one))).filter(Boolean);
    return out.length ? json(out) : json(null, 202);
  }
  const out = await one(message);
  if (out === null) return json(null, 202);
  return json(
    out,
    200,
    message.method === 'initialize' && out.result
      ? { 'Mcp-Session-Id': sessionFor(message.params?.clientInfo) }
      : {},
  );
}

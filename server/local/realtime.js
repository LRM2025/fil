import { WebSocketServer } from 'ws';
import { asRole } from './database.js';
import { readToken } from './tokens.js';

/* Live updates between this server and the open tabs: rows as they change,
   messages between tabs, and who is where. The messages are the ones
   supabase-js's realtime client speaks (Phoenix channels, version 2). */

const OPS = {
  eq: (a, b) => a === b,
  neq: (a, b) => a !== b,
  in: (a, b) =>
    b
      .replace(/^\(|\)$/g, '')
      .split(',')
      .includes(a),
};
/** Whether `row` passes a subscription's `column=op.value`. */
function passes(row, filter) {
  if (!filter) return true;
  const m = /^([a-z_]+)=(eq|neq|in)\.(.*)$/.exec(filter);
  // A deleted row brings only its keys: one it doesn't have can't be judged.
  return !m || !(m[1] in row) || OPS[m[2]](String(row[m[1]]), m[3]);
}
const text = new TextDecoder();
/** A tab's broadcast, sent as bytes: { join_ref, ref, topic, payload }. */
function readBinary(b) {
  if (b[0] !== 3) return null;
  let at = 7;
  const next = (n) => text.decode(b.subarray(at, (at += n)));
  const [join_ref, ref, topic, event] = [
    next(b[1]),
    next(b[2]),
    next(b[3]),
    next(b[4]),
  ];
  next(b[5]);
  return {
    join_ref,
    ref,
    topic,
    event: 'broadcast',
    payload: {
      type: 'broadcast',
      event,
      payload: b[6] === 1 ? JSON.parse(text.decode(b.subarray(at))) : null,
    },
  };
}

export async function realtime(db) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 4 * 1024 * 1024,
  });
  const channels = new Set(); // { socket, topic, joinRef, who, key, self, changes, presence }
  let refs = 0;
  const types = new Map();
  const typesOf = async (table) => {
    if (!types.has(table))
      types.set(
        table,
        (
          await db.query(
            "select column_name as name, udt_name as type from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position",
            [table],
          )
        ).rows,
      );
    return types.get(table);
  };
  const send = (ch, event, payload, ref = null) => {
    if (ch.socket.readyState === 1)
      ch.socket.send(
        JSON.stringify([ch.joinRef, ref, ch.topic, event, payload]),
      );
  };
  const reply = (ch, ref, response = {}, status = 'ok') =>
    send(ch, 'phx_reply', { status, response }, ref);
  const others = (ch, self = false) =>
    [...channels].filter((c) => c.topic === ch.topic && (self || c !== ch));

  // --- rows as they change
  const ident = (c) => '"' + c.replace(/"/g, '') + '"';
  async function changed({ t: table, op, k }) {
    const heard = [...channels].flatMap((ch) =>
      ch.changes
        .filter((c) => c.table === table && (c.event === '*' || c.event === op))
        .map((c) => ({ ch, c })),
    );
    if (!heard.length) return;
    const cols = await typesOf(table);
    // Each listener's row, read as that person: the access rules decide.
    const rows = new Map();
    const rowFor = (who) => {
      if (!rows.has(who)) {
        const keys = Object.keys(k);
        rows.set(
          who,
          asRole(
            db,
            who,
            async (tx) =>
              (
                await tx.query(
                  `select to_jsonb(x) as r from public.${ident(table)} x where ${keys.map((c, i) => `${ident(c)}::text is not distinct from $${i + 1}`).join(' and ')} limit 1`,
                  keys.map((c) => (k[c] == null ? null : String(k[c]))),
                )
              ).rows[0]?.r || null,
          ),
        );
      }
      return rows.get(who);
    };
    for (const { ch, c } of heard) {
      const record = op === 'DELETE' ? k : await rowFor(ch.who);
      if (!record || !passes(record, c.filter)) continue;
      send(ch, 'postgres_changes', {
        ids: [c.id],
        data: {
          schema: 'public',
          table,
          type: op,
          commit_timestamp: new Date().toISOString(),
          columns: cols,
          ...(op === 'DELETE'
            ? { old_record: record }
            : {
                record,
                ...(op === 'UPDATE' ? { old_record: { id: record.id } } : {}),
              }),
          errors: null,
        },
      });
    }
  }
  // One at a time and in order.
  let going = Promise.resolve();
  const unlisten = await db.listen('fil_changes', (payload) => {
    going = going
      .then(() => changed(JSON.parse(payload)))
      .catch((e) => console.error('A live update failed:', e.message));
  });

  // --- who is where
  const present = (topic) => {
    const out = {};
    for (const c of channels)
      if (c.topic === topic && c.presence)
        (out[c.key] ??= { metas: [] }).metas.push(c.presence);
    return out;
  };
  const diff = (ch, joins, leaves) => {
    for (const c of others(ch, true))
      send(c, 'presence_diff', { joins, leaves });
  };
  const track = (ch, payload) => {
    const was = ch.presence;
    ch.presence = { ...payload, phx_ref: String(++refs) };
    diff(
      ch,
      { [ch.key]: { metas: [ch.presence] } },
      was ? { [ch.key]: { metas: [was] } } : {},
    );
  };
  const untrack = (ch) => {
    const was = ch.presence;
    ch.presence = null;
    if (was) diff(ch, {}, { [ch.key]: { metas: [was] } });
  };
  const leave = (ch) => {
    untrack(ch);
    channels.delete(ch);
  };

  function join(socket, { join_ref, ref, topic, payload }) {
    const claims = readToken('session', payload?.access_token);
    const config = payload?.config || {};
    const ch = {
      socket,
      topic,
      joinRef: join_ref,
      who: claims?.sub,
      key: String(config.presence?.key || '') || 'tab-' + ++refs,
      self: !!config.broadcast?.self,
      ack: !!config.broadcast?.ack,
      presence: null,
      changes: (config.postgres_changes || []).slice(0, 100).map((c) => ({
        id: ++refs,
        event: c.event,
        schema: c.schema,
        table: c.table,
        filter: c.filter,
      })),
    };
    if (!claims) return reply(ch, ref, { reason: 'Unauthorized' }, 'error');
    for (const old of channels)
      if (old.socket === socket && old.topic === topic) leave(old);
    channels.add(ch);
    reply(ch, ref, {
      postgres_changes: ch.changes.map(
        ({ id, event, schema, table, filter }) => ({
          id,
          event,
          schema,
          table,
          ...(filter ? { filter } : {}),
        }),
      ),
    });
    send(ch, 'presence_state', present(topic));
  }

  function heard(socket, m) {
    if (m.topic === 'phoenix') {
      if (m.event === 'heartbeat')
        socket.send(
          JSON.stringify([
            null,
            m.ref,
            'phoenix',
            'phx_reply',
            { status: 'ok', response: {} },
          ]),
        );
      return;
    }
    if (m.event === 'phx_join') return join(socket, m);
    const ch = [...channels].find(
      (c) => c.socket === socket && c.topic === m.topic,
    );
    if (!ch) return;
    if (m.event === 'phx_leave') {
      leave(ch);
      reply(ch, m.ref);
      send(ch, 'phx_close', {});
    } else if (m.event === 'access_token') {
      const claims = readToken('session', m.payload?.access_token);
      if (claims) ch.who = claims.sub;
    } else if (m.event === 'broadcast') {
      for (const c of others(ch, ch.self)) send(c, 'broadcast', m.payload);
      if (ch.ack) reply(ch, m.ref);
    } else if (m.event === 'presence') {
      if (m.payload?.event === 'track') track(ch, m.payload.payload || {});
      else if (m.payload?.event === 'untrack') untrack(ch);
      reply(ch, m.ref);
    }
  }

  wss.on('connection', (socket) => {
    socket.on('error', () => {});
    socket.on('message', (data, binary) => {
      try {
        const m = binary
          ? readBinary(new Uint8Array(data))
          : JSON.parse(data.toString('utf8'));
        if (m)
          heard(
            socket,
            Array.isArray(m)
              ? {
                  join_ref: m[0],
                  ref: m[1],
                  topic: String(m[2]),
                  event: m[3],
                  payload: m[4],
                }
              : m,
          );
      } catch {
        /* not one of ours */
      }
    });
    socket.on('close', () => {
      for (const ch of channels) if (ch.socket === socket) leave(ch);
    });
  });
  return {
    connect: (request, socket, head) =>
      wss.handleUpgrade(request, socket, head, (ws) =>
        wss.emit('connection', ws),
      ),
    async close() {
      await unlisten();
      for (const c of wss.clients) c.terminate();
      wss.close();
      await going;
    },
  };
}

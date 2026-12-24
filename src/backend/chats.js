import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase as db, unwrap } from './supabase.js';
import { ownChannel } from './ownChannel.js';
import { everyWhileShown } from './whileShown.js';
import { stillReading } from './chatAnswers.js';

/* A canvas's chats and a chat's messages as the studio reads them: loaded
   once, then kept live (with a slower reload to catch anything missed). The server writes both (server/chat.js); a reply
   streams into its row, so its updates arrive about once a second while
   Claude writes. */

const newest = (a, b) => (a.updated_at < b.updated_at ? 1 : -1);
const oldest = (a, b) =>
  a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
/** Whether reply `m` is still on its way. */
export const replying = (m) =>
  m?.role === 'assistant' && ['thinking', 'writing'].includes(m.status);

/** Canvas `canvasId`'s chats, newest first. `put` and `drop` apply a change made here at once. */
export function useChats(canvasId) {
  const [chats, setChats] = useState(null);
  const load = useCallback(async () => {
    const { data, error } = await db
      .from('canvas_chats')
      .select('*')
      .eq('canvas_id', canvasId)
      .order('updated_at', { ascending: false });
    if (error) throw error;
    setChats(data);
  }, [canvasId]);
  const put = useCallback(
    (row) =>
      setChats((list) =>
        [
          { ...list?.find((c) => c.id === row.id), ...row },
          ...(list || []).filter((c) => c.id !== row.id),
        ].sort(newest),
      ),
    [],
  );
  const drop = useCallback(
    (id) => setChats((list) => (list || []).filter((c) => c.id !== id)),
    [],
  );
  useEffect(() => {
    setChats(null);
    load().catch(() => setChats((c) => c || []));
    const ch = ownChannel(db, 'chats:' + canvasId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'canvas_chats',
          filter: `canvas_id=eq.${canvasId}`,
        },
        (p) => (p.new?.id ? put(p.new) : load().catch(() => {})),
      )
      .subscribe();
    // Deletions carry no canvas to filter on; the reload brings them.
    const stop = everyWhileShown(() => load().catch(() => {}), 30000);
    return () => {
      db.removeChannel(ch);
      stop();
    };
  }, [canvasId, load, put]);
  return { chats: chats || [], loading: chats === null, put, drop };
}

/** Chat `chatId`'s messages, oldest first. A new chat (no row yet) has
    none until its first message is sent; `merge` adds or updates rows,
    such as a message shown before the server has it (`pending`). */
export function useMessages(chatId) {
  const [messages, setMessages] = useState([]);
  // The chat whose messages were read last (or failed to be): `loading`
  // holds until it's this one, the render a new chat opens on too.
  const [read, setRead] = useState(null);
  const merge = useCallback(
    (rows) =>
      setMessages((list) => {
        const m = new Map(list.map((x) => [x.id, x]));
        // An update may leave out large columns it didn't change.
        for (const r of rows) m.set(r.id, { ...m.get(r.id), ...r });
        return [...m.values()].sort(oldest);
      }),
    [],
  );
  const remove = useCallback(
    (id) => setMessages((list) => list.filter((x) => x.id !== id)),
    [],
  );
  // The chat shown now. A read for one shown before can answer after this
  // one's (a new chat's, from before the canvas's chats arrived), and is
  // dropped rather than emptying this chat.
  const shown = useRef(chatId);
  const load = useCallback(async () => {
    if (!chatId) return;
    const data = unwrap(
      await db
        .from('canvas_chat_messages')
        .select('*')
        .eq('chat_id', chatId)
        .order('created_at'),
    );
    if (shown.current !== chatId) return;
    setMessages((list) => {
      const have = new Set(data.map((r) => r.id));
      // Messages still on their way to the server stay.
      return [...data, ...list.filter((x) => x.pending && !have.has(x.id))]
        .map((r) => ({ ...list.find((x) => x.id === r.id), ...r }))
        .sort(oldest);
    });
    setRead(chatId);
  }, [chatId]);
  useEffect(() => {
    shown.current = chatId;
    setMessages([]);
    if (!chatId) return;
    load().catch(() => shown.current === chatId && setRead(chatId));
    const ch = ownChannel(db, 'chat:' + chatId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'canvas_chat_messages',
          filter: `chat_id=eq.${chatId}`,
        },
        (p) => p.new?.id && merge([{ ...p.new, pending: false }]),
      )
      .subscribe();
    const stop = everyWhileShown(() => load().catch(() => {}), 30000);
    return () => {
      db.removeChannel(ch);
      stop();
    };
  }, [chatId, load, merge]);
  // While a reply is on its way, look again often in case live updates lag.
  const live = messages.some(replying);
  useEffect(() => {
    if (!live) return;
    return everyWhileShown(() => load().catch(() => {}), 2500);
  }, [live, load]);
  return { messages, loading: stillReading(chatId, read), merge, remove };
}

/** Every chat in workspace `workspaceId`, newest first, for Chat home. */
export function useWorkspaceChats(workspaceId) {
  const [chats, setChats] = useState(null);
  const load = useCallback(async () => {
    if (!workspaceId) return;
    const { data, error } = await db
      .from('canvas_chats')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('updated_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    setChats(data);
  }, [workspaceId]);
  useEffect(() => {
    setChats(null);
    if (!workspaceId) return;
    load().catch(() => setChats((c) => c || []));
    const ch = ownChannel(db, 'chats-ws:' + workspaceId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'canvas_chats',
          filter: `workspace_id=eq.${workspaceId}`,
        },
        () => load().catch(() => {}),
      )
      .subscribe();
    const stop = everyWhileShown(() => load().catch(() => {}), 30000);
    return () => {
      db.removeChannel(ch);
      stop();
    };
  }, [workspaceId, load]);
  return { chats: chats || [], loading: chats === null };
}

/** The newest messages (up to 40) of each chat in `list`, by chat id, for
    Chat home's cards: read once, and again when a chat changes. */
export function useChatThreads(list) {
  const [threads, setThreads] = useState({});
  const asked = useRef(new Map());
  const key = list.map((c) => c.id + '@' + c.updated_at).join(',');
  useEffect(() => {
    for (const part of key ? key.split(',') : []) {
      const [id, at] = part.split('@');
      if (asked.current.get(id) === at) continue;
      asked.current.set(id, at);
      db.from('canvas_chat_messages')
        .select('id,role,status,text,made,author_id,created_at')
        .eq('chat_id', id)
        .order('created_at', { ascending: false })
        .limit(40)
        .then(({ data }) => {
          if (data) setThreads((t) => ({ ...t, [id]: data }));
        });
    }
  }, [key]);
  return threads;
}

// The most runs one read asks for, so its address stays short.
const RUNS_AT_ONCE = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Runs `ids` (generation_jobs) as a chat or the inspector shows them, by
    id: those the workspace has (`live`, by id) as they are now, the rest
    read once, with only what a run's time and cost need. */
export function useRuns(ids, live) {
  const [read, setRead] = useState(() => new Map());
  const asked = useRef(new Set());
  const key = ids
    .filter((id) => UUID.test(id) && !live.has(id) && !asked.current.has(id))
    .join(',');
  useEffect(() => {
    if (!key) return;
    const want = key.split(',');
    for (const id of want) asked.current.add(id);
    for (let k = 0; k < want.length; k += RUNS_AT_ONCE) {
      const part = want.slice(k, k + RUNS_AT_ONCE);
      db.from('generation_jobs')
        .select('id,status,credits,usage,created_at,updated_at')
        .in('id', part)
        .then(({ data, error }) => {
          // Asked again on a later render.
          if (error) return part.forEach((id) => asked.current.delete(id));
          setRead((m) => new Map([...m, ...data.map((j) => [j.id, j])]));
        });
    }
  }, [key]);
  return useCallback(
    (id) => live.get(id) || read.get(id) || null,
    [live, read],
  );
}

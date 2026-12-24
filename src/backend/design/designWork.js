import { useCallback, useRef, useState } from 'react';
import { useMessages } from '../chats.js';
import { workTurns, workGoing } from './workTurns.js';

export {
  takeChange,
  changeTaken,
  forgetChange,
  saidText,
  changeOf,
  workGoing,
} from './workTurns.js';

/* Design's agent working with Fil's tools (server/designChat.js): a message
   Design's planner says needs more than the page (the canvas around it,
   the web, skills, several steps) goes to the canvas's chat, in a chat of
   the page's node's own (`agentChat`, as the 3D and Slides editors keep
   theirs), with the page it's about. Its reply works with every tool the
   canvas's chat has, shown in Design's thread as it works (AgentWork.jsx),
   and may end with the page's change (`plan.design.change`), which Design
   makes as its own edit, a step of the same task. `host` is the canvas's
   (WorkspaceCanvas.jsx model3dAgentFor for the page's node). */

/** Design's turns with Fil's tools for the page `host` opens (null where they
    can't run: no Claude): its chat's messages, and `send`. */
export function useDesignWork(host) {
  // A new chat has its id before its first message makes it.
  const [fresh] = useState(() => crypto.randomUUID());
  const [opened, setOpened] = useState(false);
  const chatId = host?.chat || fresh;
  // Read once there's a chat to read (kept on the node), or one just begun.
  const { messages, merge, remove } = useMessages(
    host && (host.chat || opened) ? chatId : null,
  );
  const live = useRef(host);
  live.current = host;
  /** Sends `text` about the page (`design`: designChat.js designInput's,
      its node added here), with the pictures attached to it (`uploads`,
      their ids); `auto`, the most its paid runs may start unasked
      (approvals.js, as the canvas's chat sends it): { messageId, replyId }
      once it's on its way. Throws why it couldn't be sent. */
  const send = useCallback(
    async (text, { design = {}, uploads = [], auto = 0 } = {}) => {
      const a = live.current;
      if (!a) throw new Error('Claude can’t work with Fil’s tools here.');
      if (a.why) throw new Error(a.why);
      const short = a.blocked?.(a.price);
      if (short) throw new Error(short);
      const id = crypto.randomUUID();
      const body = { node: a.node, ...design };
      setOpened(true);
      merge([
        {
          id,
          chat_id: chatId,
          role: 'user',
          author_id: a.user?.id,
          text,
          attachments: uploads.map((asset) => ({ asset })),
          made: { design: body },
          created_at: new Date().toISOString(),
          pending: true,
        },
      ]);
      try {
        // Kept on the node from the first message, so the thread comes back.
        if (!a.chat) a.keep(chatId);
        const out = await a.send({
          chatId,
          messageId: id,
          text,
          uploads,
          mentions: [],
          design: body,
          ...(auto > 0 ? { auto: Math.min(1000, Math.floor(auto)) } : {}),
        });
        if (out?.messages)
          merge(out.messages.map((r) => ({ ...r, pending: false })));
        return {
          messageId: id,
          replyId:
            out?.messages?.find((r) => r.role === 'assistant')?.id || null,
        };
      } catch (e) {
        remove(id);
        throw e;
      }
    },
    [chatId, merge, remove],
  );
  const turns = workTurns(messages);
  return {
    on: !!host,
    host,
    chatId,
    messages,
    merge,
    turns,
    // A reply still at work (one silent for minutes has stopped).
    busy: messages.some((m) => workGoing(m)),
    send,
    /** The reply to message `id`, once there is one. */
    replyTo: (id) => turns.find((t) => t.ask.id === id)?.reply || null,
  };
}

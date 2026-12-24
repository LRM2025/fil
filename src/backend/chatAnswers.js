/* What the canvas chat brings into view as a chat opens (ChatPanel's
   `seen`, useMessages in chats.js): an answer it places on the canvas as
   it's placed, and none of the answers a chat holds already. On a canvas
   with pages bringing one into view goes to its page, so an old answer
   counted as new took a reload in the video editor to the latest answer's
   page, out of the editor: the panel opens on a new chat, then on the
   latest once the canvas's chats arrive. */

/** Whether chat `chatId`'s messages are still on their way, the chat last
    read (or tried) being `read`: until it's this one, what's held is
    nothing yet, or the chat shown before's for a moment as another opens. */
export const stillReading = (chatId, read) => !!chatId && read !== chatId;

/** The answers chat `chat` has placed on the canvas since it opened, to
    bring into view: [seen, fresh]. `seen` ({ chat, ids }) is what was
    there before, taken once its `messages` are read (`reading` false); the
    answers there already when a chat opens stay where they are. */
export function newAnswers(seen, chat, messages, reading) {
  if (reading) return [seen, []];
  const placed = messages.map((m) => m.made?.answer).filter(Boolean);
  if (seen?.chat !== chat) return [{ chat, ids: new Set(placed) }, []];
  const fresh = placed.filter((a) => !seen.ids.has(a));
  return [
    fresh.length ? { chat, ids: new Set([...seen.ids, ...fresh]) } : seen,
    fresh,
  ];
}

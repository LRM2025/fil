/* What the teleprompter (Prompter.jsx) needs from the studio around it, set
   by whoever has it, so every recorder reaches it without passing it
   down: following your voice (Workspace.jsx: the 'prompter' action,
   server/prompter.js; null without an ElevenLabs key), and the Markdown
   documents on the open canvas a script can be read from
   (WorkspaceCanvas.jsx). */
import { useSyncExternalStore } from 'react';

let api = null;
let docs = [];
const subs = new Set();
const tell = () => subs.forEach((f) => f());

/** Sets how a session following your voice is started and ended (`fn(op,
    payload, opts)`), or none; returns the undo. */
export function setPrompterApi(fn) {
  api = fn;
  tell();
  return () => {
    if (api === fn) {
      api = null;
      tell();
    }
  };
}
export const usePrompterApi = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => api,
  );

/** The open canvas's Markdown documents ([{ id, name, text }]), as they
    change. */
export function setPrompterDocs(list) {
  const same =
    list.length === docs.length &&
    list.every(
      (d, i) =>
        d.id === docs[i].id &&
        d.name === docs[i].name &&
        d.text === docs[i].text,
    );
  if (same) return;
  docs = list;
  tell();
}
export const usePrompterDocs = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => docs,
  );

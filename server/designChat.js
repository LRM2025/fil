import { uuid } from './jobs.js';
import { AGENT_MODELS, AGENT_EFFORTS } from './deckChat.js';
import { currentModel } from './models.js';

/* Design's agent working with Fil's tools (src/backend/design/DesignEditor.jsx):
   the canvas's chat (server/chat.js), asked from inside Design, as the
   Slides, 3D and video editors' agents are. Design reads each message
   first (server/agentMedia.js): most are a change to the page, made as its
   edit at once. One that needs more than the page (the canvas's other
   nodes, the web, pictures or videos for the canvas, a skill to find,
   several steps) Design sends here, `design` saying which page is open
   (its node), the layer selected and the conversation in Design so far. Claude works on it with every tool the canvas's chat
   has, and changes the page itself the one way Design can make it: with
   page_change, a request in words Design's page agent makes as its edit
   once the reply arrives (priced and asked there, or started within what
   the person allowed). Same model and history as the canvas's chat. */

// What a message brings of the page: the layer selected (its text as the
// agent reads it), the conversation in Design so far, and the change it
// asked for.
export const MAX_DESIGN_LAYER = 2500;
export const MAX_DESIGN_SAID = 6000;
export const MAX_PAGE_CHANGE = 4000;

const clip = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const short = (v, n) => v == null || (typeof v === 'string' && v.length <= n);

/** The `design` a chat message sent from Design brings, checked:
    `{ node, layer, said, model, effort }`; undefined without one,
    null when it's wrong. */
export function designInput(v) {
  if (v === undefined) return undefined;
  if (!v || typeof v !== 'object' || Array.isArray(v) || !uuid(v.node))
    return null;
  if (!short(v.layer, MAX_DESIGN_LAYER) || !short(v.said, MAX_DESIGN_SAID))
    return null;
  if (
    !(v.model == null || AGENT_MODELS.includes(currentModel(v.model))) ||
    !(v.effort == null || AGENT_EFFORTS.includes(v.effort))
  )
    return null;
  const layer = String(v.layer || '').trim();
  const said = String(v.said || '').trim();
  return {
    node: v.node,
    ...(layer ? { layer } : {}),
    ...(said ? { said } : {}),
    ...(v.model ? { model: currentModel(v.model) } : {}),
    ...(v.effort ? { effort: v.effort } : {}),
  };
}

/** How Claude works from Design, after the canvas chat's brief: page node
    `n` (its canvas number `k`), the layer selected and the
    conversation in Design so far. */
export function designEditorText({ n, k, layer = '', said = '' }) {
  const name = String(n?.name || 'Page').replace(/"/g, "'");
  return [
    `<design_editor page="#${k}" name="${name}"${n?.id ? ` id="${n.id}"` : ''}>`,
    `They have this page open in Design, Fil's page editor, and see your reply beside it. Design sent you this message because it needs more than an edit of the page: work on it with your tools (the canvas and its other nodes, the web, skills, pictures and videos for the canvas, notes), as many steps as it takes.`,
    `- To see the page, read its file with read_file on node #${k}${n?.id ? ` (id ${n.id})` : ''}: what you read is what they have open (Design saved it before sending).`,
    "- To change this page, write the change in page_change: one request, in words, for Design's page agent, which edits the page's code as soon as your reply arrives (a new version they can undo; the pictures or videos it needs are made with it; its price asked in Design first). It sees the page and the conversation in Design, never your tools' results: put in every fact, word, number, name, link and picture address it needs from what you found, and say where on the page each goes. One request for everything that changes on the page, empty when nothing does.",
    `- Never change this page with write_file, update_node or another tool: Design has it open, and its edit is how the page changes. A picture for the page is made by its edit (say what it shows in page_change), not with generate, unless they asked for it on the canvas too.`,
    '- In reply, say in a sentence or two what you did and found; when page_change asks for something, say what Design changes on the page next.',
    layer
      ? `The layer selected (what "this" and "it" mean):\n${layer}`
      : 'No layer is selected: the message is about the page as a whole.',
    said ? `The conversation in Design so far, oldest first:\n${said}` : '',
    '</design_editor>',
  ]
    .filter(Boolean)
    .join('\n');
}

/** A reply's page_change as Design makes it: { change } (a request for its
    page agent), or null when the page doesn't change. */
export function designOfReply(raw) {
  const change = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_PAGE_CHANGE);
  return change ? { change } : null;
}

/** The line a reply's page change leaves in the chat's history. */
export function designPast(m) {
  const e = m.plan?.design;
  if (!e?.change) return '';
  return `\n\n[Asked Design to change the page: ${clip(e.change, 600)}]`;
}

/* A page split into HTML components (a review's parts) is built on one design
   system, made first from what feeds the node and the words the components
   share: every component waits for it, reads it as its system (server/code.js
   systemText) and is kept to its tokens once it's made (inSystem there), so
   components made apart look like one product. */

/** Whether a split makes its design system first, unless it's turned off
    on the review. */
export const SYSTEM_FIRST = true;

/** About how much a design system adds to each component's input, for its
    price before it's made: real ones for a page's sections came to 60 to
    77 KB. */
export const SYSTEM_BYTES = 64 * 1024;

/** The prompt of the design system the components named `names` (in their
    page's order) are built on, then `shared`, the brief every one of them
    is made with. */
export function splitSystemPrompt(names, shared = '') {
  const list = names.map((x) => String(x || '').trim()).filter(Boolean);
  const lead = `Make the design system for a set of HTML components made from the attached page, one for each of its sections: ${list.join(', ')}. Each is made apart from the others, on this design system, so it's what makes them one product: one palette, type scale, spacing scale, radii and shadows as tokens, and as components only the small parts those sections share and repeat (buttons, links, labels and badges, cards, form fields), four to eight of them with every state they have, never the sections themselves, which are made from it afterwards. Take the scales and those parts from the page, in the brand the brief below sets: it's written for one of the components, so take from it the brand (its name, palette, typefaces and voice) and what it keeps of the page.`;
  return [lead, String(shared || '').trim()].filter(Boolean).join('\n\n');
}

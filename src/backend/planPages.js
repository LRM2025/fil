/* The pages a plan made in the chat builds on, when there are more than a
   planned page reads. Attached nodes are wired into the plan's Prompt node, and
   every node it plans reads them all, but a page is made from at most two
   others (a code model's `codes`, server/models.js). Three styles to follow
   would leave every page of the plan unable to run, and its card with nothing
   to make.

   With more pages than that, each planned page is wired the pages its
   prompt names instead (as listed on the canvas, "in the style of “Letter
   construction”"), an edit the page it changes first, one that names none
   the pages sharing a word with its prompt ("glass macro" for "Glass
   carousel"), and one sharing none the first it reads. Everything else
   attached still goes through the Prompt node. WorkspaceCanvas.jsx prices
   the card's rows (chatRows) and wires the nodes (applyChat, applyPlan) by
   it. */

/** The name `n` goes by on the canvas, and its first part ("Letter
    construction" of "Letter construction · 8/10"), lower case, as a
    prompt may name it. */
const namesOf = (n) => {
  const full = String(n?.name || n?.c?.name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const short = full.split(/\s+[·|–—-]\s+/)[0].trim();
  return [...new Set([full, short])].filter((s) => s.length >= 3);
};

const lower = (t) =>
  String(t || '')
    .replace(/\s+/g, ' ')
    .toLowerCase();

/** Whether `prompt` names node `n`. */
export const names = (prompt, n) => {
  const p = lower(prompt);
  return namesOf(n).some((s) => p.includes(s));
};

/** How many words of `n`'s name (of four letters or more) `prompt` has,
    for a prompt that names it loosely ("glass macro" for "Glass
    carousel"). */
const shares = (prompt, n) => {
  const words = new Set(lower(prompt).match(/[\p{L}\p{N}]+/gu) || []);
  const own = new Set(
    namesOf(n)
      .at(-1)
      ?.match(/[\p{L}\p{N}]{4,}/gu) || [],
  );
  return [...own].filter((w) => words.has(w)).length;
};

/** How plan `plan`'s `attached` nodes reach what it plans, when its pages
    are more than a planned node reads: `shared`, the ids wired into its
    Prompt node, and `own[k][j]`, the page ids wired straight into node j
    of option k. `isPage(n)` says whether a node's file is a page, and
    `most(pn)` how many pages planned node `pn` reads (0 for one that reads
    none). Null when every node can read them all, as before. */
export function planPages(plan, attached = [], { isPage, most }) {
  const pages = attached.filter((n) => n && isPage(n));
  const options = plan?.options || [];
  const reads = options.map((o) => o.nodes.map((pn) => most(pn) || 0));
  if (!pages.length || reads.flat().every((m) => m === 0 || m >= pages.length))
    return null;
  const own = options.map((o, k) =>
    o.nodes.map((pn, j) => {
      const m = reads[k][j];
      if (!m) return [];
      const edit = pages.find((n) => n.id === pn.editOf);
      const rest = pages.filter((n) => n !== edit);
      let named = rest.filter((n) => names(pn.prompt, n));
      // Naming none, the pages sharing the most words with its prompt, and
      // a new page sharing none the first it can.
      if (!named.length) {
        const score = new Map(rest.map((n) => [n, shares(pn.prompt, n)]));
        named = rest
          .filter((n) => score.get(n) > 0)
          .sort((a, b) => score.get(b) - score.get(a));
      }
      const list = [...(edit ? [edit] : []), ...named];
      return (list.length ? list : pages).slice(0, m).map((n) => n.id);
    }),
  );
  const page = new Set(pages.map((n) => n.id));
  return {
    shared: attached.filter((n) => n && !page.has(n.id)).map((n) => n.id),
    own,
  };
}

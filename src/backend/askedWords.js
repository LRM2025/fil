/* What the person asked, when Sonnet's review (server/review.js) rewrote it
   into a node's prompt. The review can't see a page it's asked to change,
   so its rewrite can drop or reverse what they asked for ("keep all text
   and images" for "change the images"). A page's model reads their own
   words beside the rewrite (agentTexts in server/code.js), and they win. */
import { MAX_ASKED } from '../../server/models.js';

/** The person's own words a review rewrote into node content `c`'s prompt,
    while its prompt is still that rewrite: what they typed, and any answer
    they gave the review's question; '' otherwise. */
export function askedOf(c) {
  const d = c?.decided;
  if (
    d?.by !== 'review' ||
    !d.prompt ||
    d.prompt !== c.prompt ||
    !c.asked?.trim()
  )
    return '';
  const answered = d.direction
    ? `\n\nAsked “${d.question}”, they answered: ${d.direction}`
    : '';
  return (c.asked.trim() + answered).slice(0, MAX_ASKED);
}

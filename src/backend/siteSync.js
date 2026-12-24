import { syncData } from './design/dataBind.js';
import { syncPage } from './design/components.js';
import { currentLinks } from './siteFinish.js';
import { isReactText, withReactData } from './reactApp.js';
import { withLoadMore } from './detailPages.js';

/* A site's page kept in step with what it's built from, wherever that
   changed (the canvas, the Design tab, an agent through the MCP): its
   design system's tokens and components, its data, and its links to
   itself marked as the current page. A React app's data is its data
   block (reactApp.js). Needs a DOM (the browser's, or the
   server's from server/siteDom.js). */

/** `text` brought up to `system` ({ text, node, feeding }: its design system,
    that system's node and the nodes linked into the page, syncPage's), `plain`
    (its data, plainOf) and `slug` (its own
    address, "" for the home page). `path`, its whole address on the site (blog,
    docs/intro), gives a paged list's pager its pages' addresses
    (blog/page/2.html) and its Load more what it needs. The same text when
    nothing changed. */
export function pageInStep(
  text,
  { system = null, plain = null, slug = null, path = null } = {},
) {
  let out = String(text || '');
  if (system?.text)
    out = syncPage(out, system.text, system.node, system.feeding);
  // A React app: its data is its data block, its links its own routes.
  const react = isReactText(out);
  if (plain && Object.keys(plain).length)
    out = react
      ? withReactData(out, plain)
      : syncData(out, plain, { here: path });
  if (path != null && !react) out = withLoadMore(out);
  if (slug != null && !react) out = currentLinks(out, slug);
  return out;
}

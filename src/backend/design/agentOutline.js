/* What the Design tab's agent reads of a page or an app to answer a
   question about it (server/agentMedia.js): its sections and words in
   order, its pictures by their alt text, its links and buttons, short. */

const SKIP =
  /^(script|style|template|noscript|svg|canvas|iframe|object|embed|head|meta|link)$/;
const one = (s) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/** Page `doc`'s outline (a document): its title and description, then a
    line for each section, heading, piece of text, picture, link and
    button, as it reads from top to bottom, up to `max` characters. It runs
    inside a React app's frame too, stringified (reactFrame.js): nothing in
    it may use anything outside it. */
export function pageOutline(doc, max = 8000) {
  const SKIP =
    /^(script|style|template|noscript|svg|canvas|iframe|object|embed|head|meta|link)$/;
  const SECTION = /^(header|nav|main|section|article|aside|footer|form)$/;
  // What holds blocks of its own, so it's read inside rather than as one line.
  const BLOCKS =
    'h1,h2,h3,h4,h5,h6,p,li,img,video,pre,blockquote,section,article,header,footer,nav,ul,ol,table,figure,button,a,div,form';
  const one = (s) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  const lines = [];
  let size = 0;
  const push = (s, cut = 300) => {
    const t = one(s);
    if (!t || size > max) return;
    const line = t.length > cut ? t.slice(0, cut - 1) + '…' : t;
    lines.push(line);
    size += line.length + 1;
  };
  if (!doc?.body) return '';
  if (one(doc.title)) push(`Title: ${doc.title}`);
  const desc = doc
    .querySelector('meta[name="description"]')
    ?.getAttribute('content');
  if (desc) push(`Description: ${desc}`);
  const walk = (el) => {
    for (const k of el.children) {
      if (size > max) return;
      const tag = k.localName;
      if (
        SKIP.test(tag) ||
        k.hasAttribute('hidden') ||
        k.getAttribute('aria-hidden') === 'true'
      )
        continue;
      if (/^h[1-6]$/.test(tag)) push(`${tag.toUpperCase()}: ${k.textContent}`);
      else if (tag === 'img')
        push(`Picture: ${k.getAttribute('alt') || 'no alt text'}`);
      else if (tag === 'video')
        push(
          `Video${k.getAttribute('aria-label') ? `: ${k.getAttribute('aria-label')}` : ''}`,
        );
      else if (tag === 'pre') push(`Code: ${k.textContent}`, 200);
      else if ((tag === 'a' || tag === 'button') && !k.querySelector(BLOCKS)) {
        const href = tag === 'a' ? k.getAttribute('href') : '';
        push(
          `${tag === 'a' ? 'Link' : 'Button'}: ${k.textContent || k.getAttribute('aria-label') || ''}${href && !/^(#|javascript:)/.test(href) ? ` → ${href}` : ''}`,
        );
      } else if (SECTION.test(tag)) {
        push(
          `[${tag}${k.getAttribute('data-name') ? ` · ${k.getAttribute('data-name')}` : k.id ? ` · ${k.id}` : ''}]`,
        );
        walk(k);
      } else if (k.querySelector(BLOCKS)) walk(k);
      else push(k.textContent);
    }
  };
  walk(doc.body);
  return lines.join('\n').slice(0, max);
}

/** A React app's outline from its file `text`: its modules, the words its
    code shows and its data, up to `max` characters. */
export function appOutline(text, max = 8000) {
  const s = String(text || '');
  const title = one(/<title>([^<]*)<\/title>/i.exec(s)?.[1]);
  const mods = [...s.matchAll(/data-fil-module="([^"]+)"/g)].map((m) => m[1]);
  const data =
    /<script\b[^>]*\bdata-fil-data\b[^>]*>([\s\S]*?)<\/script>/i
      .exec(s)?.[1]
      ?.trim() || '';
  // Words between tags in its JSX, as it shows them.
  const words = [];
  for (const m of s.matchAll(
    /data-fil-module="[^"]+\.(?:jsx|tsx)"[^>]*>([\s\S]*?)<\/script>/g,
  ))
    for (const w of m[1].matchAll(/>\s*([^<>{}\n][^<>{}]{2,})\s*</g)) {
      const t = one(w[1]);
      if (t && !/^[\s\W\d]+$/.test(t) && !words.includes(t)) words.push(t);
    }
  return [
    title && `Title: ${title}`,
    mods.length && `Modules: ${mods.join(', ')}`,
    words.length && `Words in its code:\n${words.slice(0, 120).join('\n')}`,
    data && `Its data:\n${data}`,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, max);
}

/** Whether `prompt` reads as a question rather than a request, for when
    the agent couldn't read it first: it ends with a question mark and
    doesn't ask for something ("can you…", "what if…"). */
export const asksQuestion = (prompt) => {
  const s = one(prompt).toLowerCase();
  return (
    /\?$/.test(s) &&
    !/^(can|could|would|will|please|pls|what if|how about|why not|maybe|let'?s)\b/.test(
      s,
    )
  );
};

// Words that name no page of their own ("the home page", "a section to the
// page", "a landing page" for the site itself).
const NOT_A_NAME =
  /^(?:a|an|the|this|that|these|those|my|our|your|its|same|whole|entire|current|existing|main|home|landing|web|new|one|another|other|next|page|pages|to|on|in|of|for|from|with|and|or|it)$/i;
const WORD = String.raw`[\p{L}\p{N}][\p{L}\p{N}'’&-]*`;
const NAME = String.raw`((?:${WORD}\s+){0,2}${WORD})`;
// "create a contact page", "let's make the philosophy page for…"
const NAMED_PAGE = new RegExp(
  String.raw`\b(?:create|make|add|build|design|set up|start)\s+(?:(?:a|an|the|another|one more)\s+)?(?:new\s+)?${NAME}\s+page(?=$|[\s,.;:!?—–-]*$|\s*[,:;—–]|\s+(?:for|about|with|that|which|where|to|on|like|and|explaining|showing|listing)\b)`,
  'iu',
);
// "create another page for the team", "add a page called Pricing"
const PAGE_FOR = new RegExp(
  String.raw`\b(?:create|make|add|build|start)\s+(?:a\s+new|another|a|one more)\s+page\s+(?:for|about|called|named|on)\s+(?:(?:a|an|the|our|my|your)\s+)?${NAME.replace('{0,2}', '{0,2}?')}(?:\s+page)?(?=$|\s*[,.;:!?]|\s+(?:and|with|that|where|which)\b)`,
  'iu',
);
/** The name of the new page `prompt` asks for in so many words ("Create a
    contact page", "let's create the philosophy page", "add another page
    for the team"), title-cased, or '': for when the agent couldn't read it
    first. A change to this page names none ("add a section to the page",
    "make the home page darker"). */
export function askedPage(prompt) {
  const s = one(prompt);
  if (/\b(?:don'?t|do not|never|instead of|rather than|without)\b/i.test(s))
    return '';
  for (const re of [NAMED_PAGE, PAGE_FOR]) {
    const words = re.exec(s)?.[1].split(/\s+/) || [];
    if (words.length && !words.some((w) => NOT_A_NAME.test(w)))
      return words
        .map((w) =>
          w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1) : w,
        )
        .join(' ');
  }
  return '';
}

// What isn't a part of a page of its own.
const NOT_PART = /^(script|style|template|noscript|link|meta|base)$/;
/** The parts of a page too long for the agent to read whole, top to
    bottom, each { el, label: "its name — its first words" }: down through
    the wrappers to where the page splits into parts, and into its main
    part (a Framer page's sections are inside "Main"). The agent's plan
    says which one a change is about (server/pageExcerpt.js). */
export function pageParts(doc, most = 40) {
  const kids = (el) =>
    [...(el?.children || [])].filter((k) => !NOT_PART.test(k.localName));
  const shows = (el) =>
    !!one(el.textContent) || !!el.querySelector('img,video,svg,picture,canvas');
  // How much it says (not its scripts' and styles' text).
  const said = (el) => {
    let n = 0;
    const walker = el.ownerDocument.createTreeWalker(el, 4);
    for (let t = walker.nextNode(); t; t = walker.nextNode())
      if (!SKIP.test(t.parentElement?.localName || '')) n += one(t.data).length;
    return n;
  };
  let top = doc?.body;
  while (top && kids(top).length === 1) top = kids(top)[0];
  let parts = top ? kids(top).filter(shows) : [];
  const total = (top && said(top)) || 1;
  // The main part, or a wrapper holding most of the page (not a section
  // of it), is read by its own parts.
  const inside = (p) => {
    while (kids(p).length === 1) p = kids(p)[0];
    return p;
  };
  for (let round = 0; round < 8; round++) {
    const main = parts.find(
      (p) =>
        kids(inside(p)).length > 1 &&
        (p.localName === 'main' ||
          /^main$/i.test(p.getAttribute('data-framer-name') || p.id || '') ||
          (!/^(section|header|footer|nav|article|aside|form)$/.test(
            p.localName,
          ) &&
            said(p) > total * 0.6)),
    );
    if (!main) break;
    const at = parts.indexOf(main);
    parts = [
      ...parts.slice(0, at),
      ...kids(inside(main)).filter(shows),
      ...parts.slice(at + 1),
    ];
  }
  // Its words, a space between each piece of text (textContent runs them
  // together), the first few.
  // (A word drawn a letter at a time, as Framer animates them, is one word.)
  const words = (el) => {
    let out = '',
      last = 0;
    const walker = el.ownerDocument.createTreeWalker(el, 4);
    for (
      let n = walker.nextNode();
      n && out.length < 160;
      n = walker.nextNode()
    ) {
      if (SKIP.test(n.parentElement?.localName || '')) continue;
      const t = one(n.data);
      if (!t) {
        if (out && !out.endsWith(' ')) out += ' ';
        continue;
      }
      out +=
        out && !out.endsWith(' ') && !(t.length === 1 && last === 1)
          ? ' ' + t
          : t;
      last = t.length;
    }
    return out.trim();
  };
  return parts.slice(0, most).map((el) => {
    const name =
      el.getAttribute('data-framer-name') ||
      el.getAttribute('aria-label') ||
      el.id ||
      one(el.querySelector('h1,h2,h3')?.textContent).slice(0, 60) ||
      el.localName;
    return {
      el,
      label:
        `${el.localName} · ${name} — ${words(el).slice(0, 120) || 'pictures'}`.slice(
          0,
          200,
        ),
    };
  });
}
/** Element `el` of a page as the agent's run finds it in the file
    (server/models.js validPart): its place, the indexes of its elements
    from <html> down, and its tag, id, class and Framer layer name; null
    when it's the page itself or too deep to name. */
export function partOf(el) {
  const root = el?.ownerDocument?.documentElement;
  if (!el || el === root || el.localName === 'body') return null;
  const path = [];
  for (let e = el; e && e !== root; e = e.parentElement)
    path.unshift([...e.parentElement.children].indexOf(e));
  if (path.length > 64) return null;
  const at = (k) => el.getAttribute(k);
  return {
    path,
    tag: el.localName,
    ...(at('id') && at('id').length <= 400 ? { id: at('id') } : {}),
    ...(at('class') && at('class').length <= 400 ? { cls: at('class') } : {}),
    ...(at('data-framer-name') && at('data-framer-name').length <= 400
      ? { name: at('data-framer-name') }
      : {}),
  };
}

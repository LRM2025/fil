/* Quick words in the Design tab: what a selected text can be rewritten as, and
   what comes back kept to what it was. Claude writes them
   (server/quickWords.js), a small helper call. Pure, and the server's too. */

export const WAYS = {
  shorter: {
    label: 'Shorter',
    ask: 'Make it shorter: about half as long if it can lose that much, still saying what it says.',
  },
  clearer: {
    label: 'Clearer',
    ask: 'Make it clearer: simpler words in a plainer order, meaning the same.',
  },
  longer: {
    label: 'Longer',
    ask: 'Say a little more: about half as long again, only from what’s here and around it, inventing no facts.',
  },
  friendly: {
    label: 'Friendlier',
    ask: 'Make it warmer and friendlier, meaning the same.',
  },
  formal: {
    label: 'More formal',
    ask: 'Make it more formal and professional, meaning the same.',
  },
  bold: {
    label: 'More confident',
    ask: 'Make it more direct and confident, without hedging, meaning the same.',
  },
  fix: {
    label: 'Fix spelling and grammar',
    ask: 'Only fix its spelling, grammar and punctuation. Change nothing else.',
  },
};

/** The menu of ways, for openMenu. */
export const wordsMenu = () => [
  { h: 'Rewrite' },
  ...['shorter', 'clearer', 'longer'].map((v) => ({ label: WAYS[v].label, v })),
  { sep: true },
  ...['friendly', 'formal', 'bold'].map((v) => ({ label: WAYS[v].label, v })),
  { sep: true },
  { label: WAYS.fix.label, v: 'fix' },
];

/** `out` with only the tags `source` has, written as it writes them: what's
    rewritten can't bring in a link, a script or an attribute of its own. */
export function keptMarkup(source, out) {
  const opens = new Set(String(source).match(/<[a-z][^>]*>/gi) || []);
  const open = {};
  return String(out).replace(/<\/?[a-z][^>]*>/gi, (t) => {
    const name = /^<\/?([a-z0-9-]+)/i.exec(t)?.[1]?.toLowerCase();
    if (t[1] !== '/') {
      if (!opens.has(t)) return '';
      open[name] = (open[name] || 0) + 1;
      return t;
    }
    if (!open[name]) return '';
    open[name]--;
    return t;
  });
}

/** What's sent for an element's words: its text as it reads, or when it has
    inline elements, its HTML (without the editor's ids). */
export function wordsSource(html, text) {
  const clean = String(html ?? '').replace(/\s+data-fil-id="[^"]*"/g, '');
  return /<[a-z]/i.test(clean)
    ? { html: clean }
    : { text: String(text ?? '').trim() };
}

/** Claude's words as the page takes them, quotes it added taken off. */
export function cleanWords(raw, was = '') {
  let out = String(raw ?? '').trim();
  const pair = /^(["“‘'])([\s\S]*)(["”’'])$/.exec(out);
  if (pair && !/^["“‘']/.test(String(was).trim())) out = pair[2].trim();
  return out;
}

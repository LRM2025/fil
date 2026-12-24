/* What Claude offered in a social post's full view (postEditor.jsx, from
   server/postSuggest.js), kept while Fil is open: picking an item again
   shows them at once. Its edits for an item's words, by platform, place,
   title and words (editsKey); the hashtags offered for an item, by its
   post (`file`: the node it's on, else the file it opened on), platform
   and id (tagsKey), kept as its words change, less the ones added. Every
   post's items are p1, p2… (posts.js uniqueIds), so by platform and id alone
   one post's hashtags would show on the next opened in the same tab. */

export const EDITS = new Map();
export const TAGS = new Map();
// The asks under way, by editsKey.
const ASKED = new Map();

/** `v` kept in `map` at `key`, the newest of 60. */
export const keep = (map, key, v) => {
  map.delete(key);
  map.set(key, v);
  if (map.size > 60) map.delete(map.keys().next().value);
};

export const editsKey = (platform, index, title, text) =>
  `${platform}\n${index}\n${title}\n${text}`;
export const tagsKey = (file, platform, id) =>
  `${file || ''}\n${platform}\n${id}`;

const newId = (p) => p + Math.random().toString(36).slice(2, 8);

/** Claude asked (`ask()`, its answer { options, tags }) once for an
    item's words (`key`, an editsKey), however often it's picked
    meanwhile, its edits kept for those words; its hashtags kept for
    `tags` (a tagsKey) unless some are there already. Resolves once
    they're kept. */
export function askFor(key, tags, ask) {
  if (!ASKED.has(key))
    ASKED.set(
      key,
      Promise.resolve()
        .then(ask)
        .then(
          (out) => {
            keep(EDITS, key, {
              options: (out?.options || []).map((o) => ({
                ...o,
                id: newId('s'),
              })),
            });
            return out;
          },
          (e) => {
            keep(EDITS, key, {
              error:
                e?.message || 'Claude’s suggestions didn’t come. Try again.',
            });
            return null;
          },
        )
        .finally(() => ASKED.delete(key)),
    );
  // Each post's own: two posts with the same words share an ask, not
  // where its hashtags are kept.
  return ASKED.get(key).then((out) => {
    if (Array.isArray(out?.tags) && !TAGS.get(tags)?.length)
      keep(TAGS, tags, out.tags);
  });
}

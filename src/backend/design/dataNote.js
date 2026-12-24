/* What a save of site data changed, in words, as its version's note in the
   history ("Edited Features › Intake › Text", "Added the Pricing
   collection"): the first change, and how many more. `before` and `after`
   are the data as read (siteData.js readData). */

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** An entry of list `c` by its name (or title, or slug), else its place. */
const entryOf = (c, it, i) =>
  c.list
    ? String(it?.name ?? it?.title ?? it?.slug ?? `Entry ${i + 1}`)
        .replace(/\s+/g, ' ')
        .slice(0, 40)
    : null;
const entries = (n) => (n === 1 ? 'an entry' : `${n} entries`);

export function dataNote(before, after) {
  const said = [];
  const was = new Map((before?.collections || []).map((c) => [c.key, c]));
  const now = new Map((after?.collections || []).map((c) => [c.key, c]));
  for (const c of now.values())
    if (!was.has(c.key)) said.push(`Added the ${c.name} collection`);
  for (const c of was.values())
    if (!now.has(c.key)) said.push(`Deleted the ${c.name} collection`);
  for (const c of now.values()) {
    const b = was.get(c.key);
    if (!b) continue;
    const bf = b.fields.map((f) => f.key),
      af = c.fields.map((f) => f.key);
    let gone = bf.filter((k) => !af.includes(k)),
      added = af.filter((k) => !bf.includes(k));
    // A field in the same place under another name was renamed.
    const renamed = gone
      .filter((k) => added.includes(af[bf.indexOf(k)]))
      .map((k) => [k, af[bf.indexOf(k)]]);
    if (!renamed.length && gone.length === 1 && added.length === 1)
      renamed.push([gone[0], added[0]]);
    for (const [a, z] of renamed) said.push(`Renamed ${c.name} › ${a} to ${z}`);
    gone = gone.filter((k) => !renamed.some(([a]) => a === k));
    added = added.filter((k) => !renamed.some(([, z]) => z === k));
    for (const k of added) said.push(`Added the field ${c.name} › ${k}`);
    for (const k of gone) said.push(`Deleted the field ${c.name} › ${k}`);
    if (renamed.length) continue;
    for (const f of c.fields) {
      const o = b.fields.find((x) => x.key === f.key);
      if (o && o.type !== f.type)
        said.push(`Made ${c.name} › ${f.key} ${f.type}`);
    }
    // (Its entries' values follow a field renamed or gone: not edits.)
    if (gone.length || added.length) continue;
    const n = c.items.length - b.items.length;
    if (n > 0) said.push(`Added ${entries(n)} to ${c.name}`);
    else if (n < 0) said.push(`Deleted ${entries(-n)} from ${c.name}`);
    else {
      const changed = c.items
        .map((it, i) => [it, i])
        .filter(([it, i]) => !same(it, b.items[i]));
      if (!changed.length) continue;
      const sorted = (list) =>
        list
          .map((x) => JSON.stringify(x))
          .sort()
          .join('\n');
      if (sorted(c.items) === sorted(b.items)) {
        said.push(`Moved entries in ${c.name}`);
        continue;
      }
      for (const [it, i] of changed) {
        const old = b.items[i] || {};
        const keys = [
          ...new Set([...Object.keys(it), ...Object.keys(old)]),
        ].filter((k) => !same(it[k], old[k]));
        const f = c.fields.find((x) => x.key === keys[0]);
        said.push(
          `Edited ${[c.name, entryOf(c, it, i), f?.name || keys[0]].filter(Boolean).join(' › ')}`,
        );
      }
    }
  }
  if (!said.length) return 'Edited';
  const more = said.length - 1;
  return (
    more ? `${said[0]} and ${more} more change${more > 1 ? 's' : ''}` : said[0]
  ).slice(0, 120);
}

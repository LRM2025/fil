import test from 'node:test';
import assert from 'node:assert/strict';
import { readData } from '../../src/backend/siteData.js';
import { dataNote } from '../../src/backend/design/dataNote.js';

const base = {
  site: { name: 'Orbit', cta: 'Start building' },
  features: [
    { name: 'Intake', text: 'Routed.' },
    { name: 'Planning', text: 'In step.' },
  ],
};
const read = (o) => readData(JSON.stringify(o), 'json', 'Orbit data');
const with_ = (fn) => {
  const o = structuredClone(base);
  fn(o);
  return read(o);
};

test('a value edited says where', () => {
  assert.equal(
    dataNote(
      read(base),
      with_((o) => (o.site.cta = 'Get started')),
    ),
    'Edited Site › Cta',
  );
  assert.equal(
    dataNote(
      read(base),
      with_((o) => (o.features[1].text = 'Always in step.')),
    ),
    'Edited Features › Planning › Text',
  );
});

test('entries added, deleted and moved', () => {
  assert.equal(
    dataNote(
      read(base),
      with_((o) => o.features.push({ name: 'Shipping', text: 'Out.' })),
    ),
    'Added an entry to Features',
  );
  assert.equal(
    dataNote(
      read(base),
      with_((o) => o.features.pop()),
    ),
    'Deleted an entry from Features',
  );
  assert.equal(
    dataNote(
      read(base),
      with_((o) => o.features.reverse()),
    ),
    'Moved entries in Features',
  );
});

test('collections and fields', () => {
  assert.equal(
    dataNote(
      read(base),
      with_((o) => (o.pricing = [{ plan: 'Pro' }])),
    ),
    'Added the Pricing collection',
  );
  assert.equal(
    dataNote(
      read(base),
      with_(
        (o) =>
          (o.features = o.features.map(({ text, ...x }) => ({
            ...x,
            body: text,
          }))),
      ),
    ),
    'Renamed Features › text to body',
  );
  assert.equal(
    dataNote(
      read(base),
      with_((o) => (o.features = o.features.map((x) => ({ ...x, price: 3 })))),
    ),
    'Added the field Features › price',
  );
  assert.equal(
    dataNote(
      read(base),
      with_(
        (o) =>
          (o.features = o.features.map(({ name, text }) => ({
            title: name,
            summary: text,
          }))),
      ),
    ),
    'Renamed Features › name to title and 1 more change',
  );
});

test('several changes say how many more, and nothing changed still says something', () => {
  assert.equal(
    dataNote(
      read(base),
      with_((o) => {
        o.site.cta = 'Go';
        o.features[0].text = 'All routed.';
      }),
    ),
    'Edited Site › Cta and 1 more change',
  );
  assert.equal(dataNote(read(base), read(base)), 'Edited');
  assert.equal(
    dataNote(null, read(base)),
    'Added the Site collection and 1 more change',
  );
});

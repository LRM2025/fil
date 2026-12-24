import test from 'node:test';
import assert from 'node:assert/strict';

import {
  withRun,
  shownRuns,
  jobsOf,
  olderVersions,
  docPageIs,
  pageOn,
  fileOn,
  savesFrom,
  headOn,
  saveOver,
  newestOnNode,
  isOnNode,
  MAX_RUNS,
} from '../../src/backend/nodeRuns.js';

const has = (done) => (j) => done.includes(j);

test('a new version takes its file’s place once it has its own', () => {
  let c = { format: 'website', ...withRun({}, 'r1') };
  c = { ...c, ...withRun(c, 'r2') };
  assert.deepEqual(shownRuns(c, has(['r1', 'r2'])), ['r2', 'r1']);
  c = { ...c, ...withRun(c, 's1', 'r1') };
  assert.deepEqual(c.jobs, ['r1', 'r2', 's1']);
  assert.equal(c.jobId, 's1');
  assert.deepEqual(shownRuns(c, has(['r1', 'r2'])), ['s1', 'r2', 'r1']);
  assert.deepEqual(shownRuns(c, has(['r1', 'r2', 's1'])), ['s1', 'r2']);
  c = { ...c, ...withRun(c, 'a1', 's1') };
  assert.deepEqual(shownRuns(c, has(['r1', 'r2', 's1'])), ['a1', 's1', 'r2']);
  c = { ...c, ...withRun(c, 's2', 's1') };
  assert.deepEqual(shownRuns(c, has(['r1', 'r2', 's1', 's2'])), [
    's2',
    'a1',
    'r2',
  ]);
  assert.deepEqual(withRun(c, 'x', 'elsewhere').replaced, c.replaced);
  const v = withRun(c, ['i1', 'i2']);
  assert.deepEqual(v.jobs.slice(-2), ['i1', 'i2']);
  assert.equal(v.jobId, 'i2');
});

test('a site’s parts show the file as it is now', () => {
  for (const format of ['site', 'react', 'system', 'data']) {
    const c = { format, jobs: ['r1', 's1', 's2', 'a1'] };
    assert.deepEqual(shownRuns(c, has(['r1', 's1', 's2'])), ['s2']);
    assert.deepEqual(shownRuns({ format }, has([])), []);
  }
  assert.deepEqual(jobsOf({ jobId: 'j' }), ['j']);
});

test('replaced runs are kept apart from the ones shown, both capped', () => {
  let c = { format: 'website' };
  for (let i = 0; i < 30; i++) c = { ...c, ...withRun(c, `r${i}`) };
  assert.equal(c.jobs.length, MAX_RUNS);
  assert.equal(c.jobs[0], 'r6');
  let from = 'r29';
  for (let i = 0; i < 60; i++) {
    c = { ...c, ...withRun(c, `s${i}`, from) };
    from = `s${i}`;
  }
  assert.ok(c.jobs.includes('r6') && c.jobs.includes('s59'));
  assert.ok(c.jobs.length <= MAX_RUNS + 16);
  assert.ok(
    Object.entries(c.replaced).every(
      ([k, v]) => c.jobs.includes(k) && c.jobs.includes(v),
    ),
  );
  assert.ok(JSON.stringify(c).length < 4000, JSON.stringify(c).length);
  let d = { format: 'website', ...withRun({}, 'r0') };
  d = { ...d, ...withRun(d, 's0', 'r0') };
  for (let i = 0; i < 30; i++) d = { ...d, ...withRun(d, `n${i}`) };
  assert.ok(
    !d.jobs.includes('s0') && !d.jobs.includes('r0') && !('r0' in d.replaced),
  );
  let e = { format: 'site' };
  for (let i = 0; i < 40; i++)
    e = { ...e, ...withRun(e, `v${i}`, i ? `v${i - 1}` : null) };
  assert.equal(e.jobs.length, 12);
  assert.deepEqual(e.replaced, {});
  const done = c.jobs;
  assert.deepEqual(shownRuns(c, has(done)).slice(0, 2), ['s59', 'r28']);
});

test('the Library lists each file as it is now', () => {
  const file = (id, job, n = 0) => ({
    id,
    storage_path: `w/${job}/output-${n}`,
  });
  const assets = [
    file('page1', 'r1'),
    file('page2', 'd1'),
    file('page3', 'd2'),
    file('system', 'c1'),
    file('img1', 'i1'),
    file('img2', 'i1', 1),
    file('img3', 'i2'),
    file('img1-prep', 'i3'),
    file('fork', 'f1'),
    file('kept', 'k1'),
  ];
  assets[7].storage_path = 'w/i3/prepared-0';
  const lineage = [
    { id: 'd1', source_asset: 'page1', provider_request_id: 'design:d1' },
    { id: 'd2', source_asset: 'page2', provider_request_id: 'sync:d2' },
    { id: 'c1', source_asset: 'page3', provider_request_id: 'create:c1' },
    { id: 'a1', source_asset: 'kept', provider_request_id: null },
  ];
  assert.deepEqual([...olderVersions(assets, lineage)].sort(), [
    'page1',
    'page2',
  ]);
  const nodes = [
    { format: 'site', jobs: ['r1', 'f1', 'd1', 'd2'], jobId: 'd2' },
    { format: 'image', jobs: ['i1', 'i2'], replaced: { i1: 'i2' } },
    { format: 'image', jobs: ['i3'], replaced: { i3: 'gone' } },
  ];
  assert.deepEqual([...olderVersions(assets, lineage, nodes)].sort(), [
    'fork',
    'img1',
    'img2',
    'page1',
    'page2',
  ]);
  assert.deepEqual([...olderVersions(assets, [], nodes.slice(0, 1))].sort(), [
    'fork',
    'page1',
    'page2',
  ]);
});

test('a web page or HTML document is the node of its page, and takes its new versions', () => {
  const web = {
    type: 'doc',
    name: 'Linear',
    url: 'https://linear.app',
    live: true,
    pageId: 'p0',
    text: 'Linear…',
  };
  assert.equal(docPageIs(web, { id: 'p0' }), true);
  assert.equal(docPageIs(web, { id: 'p1' }), false);
  assert.equal(
    docPageIs({ type: 'asset', assetId: 'p0', pageId: 'p0' }, { id: 'p0' }),
    false,
  );
  assert.equal(
    docPageIs({ type: 'doc', name: 'Notes.md', text: 'x' }, { id: undefined }),
    false,
  );
  assert.equal(docPageIs(web, null), false);
  assert.deepEqual(pageOn(web, { id: 'p1' }), { pageId: 'p1', live: false });
  assert.deepEqual(pageOn({ type: 'doc', pageId: 'h0' }, { id: 'h1' }), {
    pageId: 'h1',
  });
  assert.equal(
    docPageIs({ ...web, ...pageOn(web, { id: 'p1' }) }, { id: 'p1' }),
    true,
  );
});

test('a file node is found from the versions before the one it shows', () => {
  const from = { p1: 'p0', p2: 'p1' };
  const madeFrom = (id) => from[id] || null;
  const node = { type: 'asset', assetId: 'p2', name: 'Launch post' };
  assert.equal(savesFrom(fileOn(node), 'p1', madeFrom), 1);
  assert.equal(savesFrom(fileOn(node), 'p0', madeFrom), 2);
  assert.equal(savesFrom(fileOn(node), 'p2', madeFrom), 0);
  assert.equal(savesFrom('p0', 'p2', madeFrom), -1);
  assert.equal(savesFrom(fileOn(node), 'system', madeFrom), -1);
  assert.equal(fileOn({ type: 'doc', pageId: 'h1', text: '' }), 'h1');
  assert.equal(fileOn({ type: 'doc', name: 'Notes.md', text: 'x' }), null);
  assert.equal(fileOn({ type: 'code', jobId: 'r1' }), null);
  assert.equal(
    savesFrom(fileOn({ type: 'code', jobId: 'r1' }), 'p0', madeFrom),
    -1,
  );
  assert.equal(
    savesFrom('a', 'z', (id) => ({ a: 'b', b: 'a' })[id]),
    -1,
  );
});

test('Slides keep their versions in one line past the runs their node keeps', () => {
  let c = {
    type: 'code',
    format: 'deck',
    ...withRun({ format: 'deck' }, 'r1'),
  };
  for (let n = 2; n <= 13; n++) c = { ...c, ...withRun(c, 'r' + n) };
  assert.equal(jobsOf(c).includes('r1'), false);
  const madeFrom = (id) =>
    /^a(\d+)$/.test(id) && +id.slice(1) > 1 ? 'a' + (+id.slice(1) - 1) : null;
  const now = { id: 'a13' };
  assert.equal(headOn(c, now), 'a13');
  assert.equal(savesFrom(headOn(c, now), 'a1', madeFrom), 12);
  assert.equal(headOn({ type: 'asset', assetId: 'p2' }, now), 'p2');
  assert.equal(headOn({ type: 'code', format: 'website' }, now), null);
  assert.equal(saveOver({ id: 'a1' }, now, madeFrom), now);
  assert.equal(saveOver({ id: 'a9' }, now, madeFrom), now);
  const same = { id: 'a13' };
  assert.equal(saveOver(same, now, madeFrom), same);
  const other = { id: 'x1' };
  assert.equal(saveOver(other, now, madeFrom), other);
  assert.equal(saveOver({ id: 'a13' }, { id: 'a5' }, madeFrom).id, 'a13');
  assert.equal(saveOver(other, null, madeFrom), other);
});

test('an open page goes on from its newest version, saved elsewhere since', () => {
  let c = {
    type: 'code',
    format: 'component',
    ...withRun({ format: 'component' }, 'r1'),
  };
  c = { ...c, ...withRun(c, 'r2', 'r1') };
  c = { ...c, ...withRun(c, 'r3', 'r2'), pick: null };
  const files = { r1: { id: 'a1' }, r2: { id: 'a2' }, r3: { id: 'a3' } };
  const from = { a2: 'a1', a3: 'a2' };
  const look = {
    assetOf: (id) => Object.values(files).find((a) => a.id === id) || null,
    fileOf: (j) => files[j] || null,
    jobOf: (a) => Object.keys(files).find((j) => files[j].id === a.id) || null,
    madeFrom: (id) => from[id] || null,
  };
  assert.equal(newestOnNode(c, files.r1, look).id, 'a3');
  assert.equal(newestOnNode(c, files.r2, look).id, 'a3');
  assert.equal(newestOnNode(c, files.r3, look).id, 'a3');
  const c4 = { ...c, ...withRun(c, 'r4') };
  files.r4 = { id: 'a4' };
  assert.equal(newestOnNode(c4, files.r3, look).id, 'a3');
  assert.equal(
    newestOnNode(c, files.r1, {
      ...look,
      fileOf: (j) => (j === 'r3' ? null : files[j]),
    }).id,
    'a1',
  );
  assert.equal(
    newestOnNode(c, files.r1, {
      ...look,
      fileOf: (j) => (j === 'r3' ? { id: 'a3', archived: true } : files[j]),
    }).id,
    'a1',
  );
  const site = {
    type: 'code',
    format: 'site',
    ...withRun({ format: 'site' }, 'r1'),
  };
  assert.equal(
    newestOnNode(site, files.r1, { ...look, head: { id: 'a3' } }).id,
    'a3',
  );
  assert.equal(
    newestOnNode(site, files.r1, { ...look, head: { id: 'x9' } }).id,
    'a1',
  );
  assert.equal(
    newestOnNode({ type: 'doc', pageId: 'a3' }, files.r1, look).id,
    'a3',
  );
  assert.equal(
    newestOnNode({ type: 'asset', assetId: 'a2' }, files.r3, look).id,
    'a3',
  );
  assert.equal(newestOnNode(null, files.r1, look), files.r1);
  assert.equal(newestOnNode(c, null, look), null);
});

test('a file is on a node that shows it or a version saved on from it, not on a copy gone its own way', () => {
  const jobs = { a0: 'r0', a1: 'r1', a2: 'r2' };
  const from = { a1: 'a0', a2: 'a0' };
  const look = { jobOf: (a) => jobs[a.id], madeFrom: (id) => from[id] || null };
  const original = {
    type: 'code',
    format: 'site',
    jobs: ['r0', 'r1'],
    jobId: 'r1',
  };
  const copy = {
    type: 'code',
    format: 'site',
    jobs: ['r0', 'r2'],
    jobId: 'r2',
  };
  assert.equal(isOnNode(original, { id: 'a1' }, look), true);
  assert.equal(isOnNode(copy, { id: 'a1' }, look), false);
  assert.equal(isOnNode(copy, { id: 'a2' }, look), true);
  assert.equal(isOnNode(original, { id: 'a0' }, look), true);
  assert.equal(isOnNode(copy, { id: 'a0' }, look), true);
  for (const shows of [
    (id) => ({ type: 'asset', assetId: id }),
    (id) => ({ type: 'doc', pageId: id }),
  ]) {
    assert.equal(isOnNode(shows('a1'), { id: 'a1' }, look), true);
    assert.equal(isOnNode(shows('a1'), { id: 'a0' }, look), true);
    assert.equal(isOnNode(shows('a2'), { id: 'a1' }, look), false);
    assert.equal(isOnNode(shows('a0'), { id: 'a1' }, look), false);
  }
  assert.equal(isOnNode(null, { id: 'a0' }, look), false);
  assert.equal(isOnNode(original, null, look), false);
});

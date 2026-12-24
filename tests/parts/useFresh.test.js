import { test } from 'node:test';
import assert from 'node:assert/strict';

import v8 from 'node:v8';
import vm from 'node:vm';
import { freshHooks } from '../../src/backend/useFresh.js';

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

function hooks() {
  let slots = [],
    i = 0;
  const same = (a, b) =>
    a && b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  const h = {
    useRef: (v) => ((slots[i] ??= { current: v }), slots[i++]),
    useMemo(make, deps) {
      const s = slots[i];
      if (s && same(s.deps, deps)) return (i++, s.value);
      const value = make();
      slots[i++] = { value, deps };
      return value;
    },
  };
  h.useCallback = (fn, deps) => h.useMemo(() => fn, deps);
  return { h, render: (component, props) => ((i = 0), component(props)) };
}

async function kept(useCb, h, render, renders = 40) {
  const alive = [];
  let last;
  for (let n = 1; n <= renders; n++) {
    last = render(
      ({ a, b }) => {
        const rows = new Array(2000).fill(n);
        alive.push(new WeakRef(rows));
        const outputOf = useCb(() => a + rows.length, [a]);
        const withAttached = useCb(() => b + rows.length, [b]);
        return {
          outputOf,
          withAttached,
          onClick: () => outputOf() + withAttached(),
        };
      },
      { a: Math.ceil(n / 2), b: Math.floor(n / 2) },
    );
  }
  await new Promise((r) => setTimeout(r, 0));
  gc();
  assert.equal(
    last.onClick(),
    Math.ceil(renders / 2) + Math.floor(renders / 2) + 4000,
  );
  return alive.filter((w) => w.deref()).length;
}

test('useCallback with deps changing in turn keeps every render; useFresh keeps none of the old ones', async () => {
  const r1 = hooks();
  const leaked = await kept(r1.h.useCallback, r1.h, r1.render);
  assert.ok(leaked >= 30, `useCallback kept ${leaked} of 40 renders`);
  const r2 = hooks();
  const { useFresh } = freshHooks(r2.h);
  const held = await kept(useFresh, r2.h, r2.render);
  assert.ok(held <= 2, `useFresh kept ${held} of 40 renders`);
});

test('useFresh is the same function until its deps change, and calls the newest render', () => {
  const { h, render } = hooks();
  const { useFresh } = freshHooks(h);
  const seen = [];
  const C = ({ a, b }) => useFresh(() => a + b, [a]);
  const f1 = render(C, { a: 1, b: 1 });
  seen.push(f1());
  const f2 = render(C, { a: 1, b: 5 });
  assert.equal(f2, f1);
  seen.push(f2());
  const f3 = render(C, { a: 2, b: 5 });
  assert.notEqual(f3, f1);
  seen.push(f3(), f1());
  assert.deepEqual(seen, [2, 6, 7, 7]);
});

test('useFreshCalls keeps an object of calls the same until its deps change, its functions calling the newest render', async () => {
  const { h, render } = hooks();
  const { useFreshCalls } = freshHooks(h);
  const alive = [];
  const me = { name: 'Ava' };
  const C = ({ k, x }) => {
    const rows = new Array(2000).fill(x);
    alive.push(new WeakRef(rows));
    return useFreshCalls(
      () => ({
        k,
        me,
        size: () => rows.length + x,
        person: (id) => `${id}:${x}`,
        save: k > 1 ? () => k : null,
      }),
      [k],
    );
  };
  const o1 = render(C, { k: 1, x: 1 });
  assert.equal(o1.save, null);
  const o2 = render(C, { k: 1, x: 2 });
  assert.equal(o2, o1);
  assert.equal(o1.person('p'), 'p:2');
  assert.equal(o1.size(), 2002);
  assert.equal(o1.me, me);
  let last;
  for (let n = 3; n < 40; n++)
    last = render(C, { k: 2 + (n % 3 === 0 ? 1 : 0), x: n });
  assert.equal(last.save(), last.k);
  await new Promise((r) => setTimeout(r, 0));
  gc();
  assert.ok(alive.filter((w) => w.deref()).length <= 2);
});

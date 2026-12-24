/* What the Design tab does with components and variables, for the editor
   it's made for (DesignEditor passes its document, commit and the rest
   each render):
   - components: a main's variants (added, renamed, deleted) and
     properties; an instance's variant, its properties' values, its own
     changes reset one at a time, and pushed to its main
   - variables: a system's or a page's added, renamed, deleted, described
     and given a dark value, with what uses them following (a renamed one's
     uses take its new name, a deleted one's its value), as one undo step
   The rules are components.js's and pageTokens.js's; this is the glue. */
import { byId, stamp, ID } from './designDoc.js';
import {
  COMPONENT,
  MAIN,
  OVERRIDE,
  PART,
  PROP,
  VARIANT,
  PROP_KINDS,
  mainsOf,
  overridesOf,
  ownChanges,
  pickable,
  propKinds,
  propNow,
  propsOf,
  propsOn,
  propValue,
  pushedMarkup,
  resetOverrideOps,
  variantOf,
} from './components.js';
import {
  STATES,
  addRename,
  componentsOf,
  stateOf,
  variantName,
  withComponent,
} from '../designSystem.js';
import {
  addVarToCss,
  dropVarDecl,
  moveVars,
  renameVarDecl,
  typedVarName,
  uniqueVar,
  varUses,
} from './pageTokens.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/* ---------- components ---------- */

/** A main's roots in its cell: the main itself, then its variants. */
export const rootsOf = (cell) =>
  [...(cell?.children || [])].filter((e) => e.hasAttribute(COMPONENT));
/** The root (main or variant) of the main `el` is in, in a system. */
export function mainRootOf(el) {
  const cell = el?.closest?.(`[${MAIN}]`);
  if (!cell) return null;
  return rootsOf(cell).find((r) => r.contains(el)) || rootsOf(cell)[0] || null;
}
// Where `el` is in `root`, as child indexes.
const pathIn = (root, el) => {
  const out = [];
  for (let a = el; a && a !== root; a = a.parentElement)
    out.unshift([...a.parentElement.children].indexOf(a));
  return out;
};
const follow = (root, path) =>
  path.reduce((at, i) => at?.children[i] || null, root);
// The kind of own change a property's value is.
const PROP_OVERRIDE = {
  text: 'text',
  image: 'src',
  link: 'src',
  visible: 'hidden',
};
// The element a picture property changes.
const imgOf = (el) => (el.localName === 'img' ? el : el.querySelector('img'));

export function componentTools(ctx) {
  const d = () => ctx.doc.current;
  const toast = ctx.toast;
  const commit = (ops, o) => ops.length > 0 && ctx.commit(ops, o);

  /* ----- an instance ----- */
  /** Instance `inst` as variant `name` (null: the main itself), its own
      changes kept. */
  function setVariant(inst, name) {
    const m = ctx.mainFor(inst);
    if (!m) return;
    const as = (el) => {
      const from = el.cloneNode(true);
      if (name) from.setAttribute(VARIANT, name);
      else from.removeAttribute(VARIANT);
      return from;
    };
    if (ctx.remake(inst, m, as(inst)))
      toast(name ? `Shows ${name} now.` : `Shows ${m.name} as it is now.`, {
        quiet: true,
      });
  }
  /** A property's value on an instance, as one of its own changes. */
  function setProp(p, value) {
    const id = p.el.getAttribute(ID);
    if (!id) return;
    if (p.kind === 'text') return commit([{ t: 'html', id, h: esc(value) }]);
    if (p.kind === 'image') {
      const img = imgOf(p.el);
      return (
        img &&
        commit([{ t: 'attr', id: img.getAttribute(ID), n: 'src', v: value }])
      );
    }
    if (p.kind === 'link')
      return commit([{ t: 'attr', id, n: 'href', v: value || null }]);
    if (p.kind === 'visible')
      return commit([{ t: 'attr', id, n: 'hidden', v: value ? null : '' }]);
  }
  /** Layer `el` of instance `inst` back to its main for `kinds` of its own
      changes (text, src, hidden, style:<property>…), as one step. */
  function resetOwn(inst, el, kinds) {
    const m = ctx.mainFor(inst);
    if (!m || !el?.getAttribute(ID)) return;
    const ops = [];
    for (const k of kinds)
      ops.push(
        ...resetOverrideOps(d().doc, inst, el, m, k).filter(
          (o) => o.n !== OVERRIDE,
        ),
      );
    const left = [...overridesOf(el)].filter((k) => !kinds.includes(k));
    ops.push({
      t: 'attr',
      id: el.getAttribute(ID),
      n: OVERRIDE,
      v: left.length ? left.join(' ') : null,
    });
    commit(ops, { force: true });
  }
  /** The instance's own changes into its main (the variant it shows), in
      the design system, saved; every instance follows, this one with
      nothing of its own left. */
  async function pushToMain(inst, { quiet = false } = {}) {
    const s = ctx.sys;
    const m = ctx.mainFor(inst);
    if (!m || !s?.asset || !s.text || !ctx.system?.save)
      return toast('Open this page from its canvas to change its components.', {
        bad: true,
      });
    if (ctx.studio?.dirty?.has(s.node))
      return toast(
        `Save or discard your changes to ${s.name} first: the change goes in it.`,
        { bad: true },
      );
    await ctx.flushEdit?.();
    const raw = componentsOf(s.text).find((c) => c.key === m.key);
    const r = raw && pushedMarkup(d().doc, inst, raw);
    if (!r?.count)
      return quiet
        ? undefined
        : toast('This instance has no changes of its own to push.', {
            quiet: true,
          });
    const next = r.variant
      ? {
          ...raw,
          variants: raw.variants.map((v) =>
            v.name === r.variant ? { ...v, markup: r.markup } : v,
          ),
        }
      : { ...raw, markup: r.markup };
    const text = withComponent(s.text, next);
    let saved;
    try {
      saved = await ctx.system.save(
        s.asset,
        text,
        `Changes pushed to ${m.name}`.slice(0, 120),
      );
    } catch (e) {
      return toast(e?.message || 'The component couldn’t be saved.', {
        bad: true,
      });
    }
    ctx.studio?.refresh?.([s.node]);
    ctx.setSysTick?.((n) => n + 1);
    // This one: what it had of its own is its main's now.
    const m2 = mainsOf(text).find((x) => x.key === m.key);
    const clean = inst.cloneNode(true);
    for (const e of [clean, ...clean.querySelectorAll(`[${OVERRIDE}]`)])
      e.removeAttribute(OVERRIDE);
    if (m2) ctx.remake(inst, m2, clean);
    let others = 0;
    if (saved?.asset && ctx.system.updatePages)
      try {
        const res = await ctx.system.updatePages(
          saved.asset,
          text,
          new Set([
            ...(ctx.studio?.dirty || []),
            ...(ctx.studio?.current ? [ctx.studio.current] : []),
          ]),
        );
        ctx.studio?.refresh?.(res.keys);
        others = res.updated || 0;
      } catch {
        /* the pages update when they're next opened */
      }
    if (!quiet)
      toast(
        `Pushed to ${m.name}${r.variant ? ` (${r.variant})` : ''}: its instances here${others ? ` and on ${others === 1 ? '1 other page' : `${others} other pages`}` : ''} show it now.`,
        { quiet: true },
      );
  }
  /** What the inspector shows for an instance: its variant and those it
      can pick, its properties with their values, and the selected layer's
      own changes. */
  function instanceInfo(inst, el) {
    const m = ctx.mainFor(inst);
    const props = propsOf(inst).map((p) => {
      const at = p.kind === 'image' ? imgOf(p.el) || p.el : p.el;
      return {
        ...p,
        value: propNow(p),
        own: overridesOf(at).has(PROP_OVERRIDE[p.kind]),
      };
    });
    const own = el ? ownChanges(el) : { kinds: new Set(), props: new Set() };
    // Its states (components.js stateCss), and whether this use is disabled.
    const states = STATES.filter((s) =>
      m?.variants?.some((v) => stateOf(v.name) === s.key),
    );
    const off =
      inst.getAttribute('aria-disabled') === 'true' ||
      inst.hasAttribute('disabled');
    return {
      variant: m ? variantOf(inst, m) : null,
      variants: m ? pickable(m).map((v) => v.name) : [],
      hover: states.some((s) => s.key === 'hover'),
      states: states.map((s) => s.name),
      disabled: off,
      onDisabled: states.some((s) => s.key === 'disabled')
        ? (on) =>
            commit([
              {
                t: 'attr',
                id: inst.getAttribute(ID),
                n: 'aria-disabled',
                v: on ? 'true' : null,
              },
              ...(/^(button|input|select|textarea|fieldset)$/.test(
                inst.localName,
              )
                ? [
                    {
                      t: 'attr',
                      id: inst.getAttribute(ID),
                      n: 'disabled',
                      v: on ? '' : null,
                    },
                  ]
                : []),
            ])
        : null,
      props,
      own: { kinds: [...own.kinds], props: [...own.props] },
      onVariant: (name) => setVariant(inst, name),
      onProp: (i, v) => props[i] && setProp(props[i], v),
      onResetProp: (i) => {
        const p = props[i];
        if (!p) return;
        resetOwn(inst, p.kind === 'image' ? imgOf(p.el) || p.el : p.el, [
          PROP_OVERRIDE[p.kind],
        ]);
      },
      onResetOwn: el ? (kinds) => resetOwn(inst, el, kinds) : null,
      onPush: m && ctx.sys?.asset ? () => pushToMain(inst) : null,
      onEditHere:
        m && ctx.sys?.asset && ctx.editMainHere
          ? () => ctx.editMainHere(inst, m)
          : null,
    };
  }

  /* ----- a main, in its system ----- */
  /** A variant of the main `root` is in, a copy of `root`, named `name`
      (or Variant 2…), selected. */
  function addVariant(root, name) {
    const dd = d();
    const cell = root?.closest(`[${MAIN}]`);
    const cellId = cell?.getAttribute(ID);
    if (!cellId) return null;
    const roots = rootsOf(cell);
    const taken = new Set(
      roots.map((r) => (r.getAttribute(VARIANT) || 'Default').toLowerCase()),
    );
    const base = variantName(name) || 'Variant';
    let n = base,
      i = 2;
    while (taken.has(n.toLowerCase()) || /^default$/i.test(n))
      n = `${base} ${i++}`;
    const copy = root.cloneNode(true);
    for (const e of [copy, ...copy.querySelectorAll('*')])
      e.removeAttribute(ID);
    copy.setAttribute(VARIANT, n);
    const ops = [];
    if (!cell.querySelector(':scope > [data-fil-label]'))
      ops.push({
        t: 'insert',
        parent: cellId,
        before: roots[0]?.getAttribute(ID) || null,
        h: stamp(dd, '<small data-fil-label>Default</small>'),
      });
    ops.push({
      t: 'insert',
      parent: cellId,
      before: null,
      h: stamp(dd, `<small data-fil-label>${esc(n)}</small>`),
    });
    const h = stamp(dd, copy.outerHTML);
    const id = /data-fil-id="([^"]+)"/.exec(h)?.[1];
    ops.push({ t: 'insert', parent: cellId, before: null, h });
    if (!ctx.commit(ops, { force: true })) return null;
    ctx.setSel([id]);
    ctx.post({ type: 'reveal', id, whole: true });
    const state = stateOf(n);
    toast(
      state === 'hover'
        ? 'Added its hover state: change how it looks here, and every instance shows that while the pointer is over it.'
        : state === 'pressed'
          ? 'Added its pressed state: change how it looks here, and every instance shows that while it’s pressed.'
          : state === 'focus'
            ? 'Added its focus state: change how it looks here, and every instance shows that when it’s reached with Tab.'
            : state === 'disabled'
              ? 'Added its disabled state: change how it looks here, then tick Disabled on an instance to show it.'
              : `Added the ${n} variant: style it here, then pick it for an instance in the inspector.`,
      { quiet: true },
    );
    return id;
  }
  const labelOf = (root) =>
    root.previousElementSibling?.hasAttribute('data-fil-label')
      ? root.previousElementSibling
      : null;
  function renameVariant(root, name) {
    const n = variantName(name);
    const cell = root?.closest(`[${MAIN}]`);
    if (!n || !cell || !root.hasAttribute(VARIANT)) return false;
    if (
      /^default$/i.test(n) ||
      rootsOf(cell).some(
        (r) =>
          r !== root &&
          (r.getAttribute(VARIANT) || '').toLowerCase() === n.toLowerCase(),
      )
    )
      return (
        toast(`There’s a variant called ${n} already.`, { bad: true }),
        false
      );
    const label = labelOf(root);
    // Its old name is remembered, so instances showing it keep it.
    const was = root.getAttribute(VARIANT);
    const aka = [
      ...new Set(
        [was, ...(root.getAttribute('data-fil-aka') || '').split('|')]
          .map((x) => x?.trim())
          .filter((x) => x && x.toLowerCase() !== n.toLowerCase()),
      ),
    ].join('|');
    return ctx.commit(
      [
        { t: 'attr', id: root.getAttribute(ID), n: VARIANT, v: n },
        {
          t: 'attr',
          id: root.getAttribute(ID),
          n: 'data-fil-aka',
          v: aka || null,
        },
        ...(label?.getAttribute(ID)
          ? [{ t: 'html', id: label.getAttribute(ID), h: esc(n) }]
          : []),
      ],
      { force: true },
    );
  }
  /** Ops removing variant `root` and its name; the Default label goes with
      the last one. */
  function variantRemoval(root) {
    const cell = root.closest(`[${MAIN}]`);
    const ops = [];
    const label = labelOf(root);
    if (label?.getAttribute(ID))
      ops.push({ t: 'remove', id: label.getAttribute(ID), ws: true });
    ops.push({ t: 'remove', id: root.getAttribute(ID), ws: true });
    if (rootsOf(cell).filter((r) => r.hasAttribute(VARIANT)).length === 1)
      for (const l of cell.querySelectorAll(':scope > [data-fil-label]'))
        if (l !== label && l.getAttribute(ID))
          ops.push({ t: 'remove', id: l.getAttribute(ID), ws: true });
    return ops;
  }
  function deleteVariant(root) {
    if (!root?.hasAttribute(VARIANT)) return;
    const main = rootsOf(root.closest(`[${MAIN}]`))[0];
    const name = root.getAttribute(VARIANT);
    if (ctx.commit(variantRemoval(root), { force: true })) {
      if (main) ctx.setSel([main.getAttribute(ID)]);
      toast(`Deleted ${name}: its instances show the main as it is.`, {
        quiet: true,
      });
    }
  }
  /** Layer `el` of a main a property `kind` called `name` (none: no longer
      one), in the main and each of its variants, a part in each so every
      instance keeps its own value of it. */
  function setMainProp(el, kind, name) {
    const root = mainRootOf(el);
    const cell = root?.closest(`[${MAIN}]`);
    if (!cell) return false;
    const roots = rootsOf(cell);
    const path = pathIn(root, el);
    const used = roots
      .flatMap((r) => [r, ...r.querySelectorAll(`[${PART}]`)])
      .map(
        (e) => Number(/^p(\d+)$/.exec(e.getAttribute(PART) || '')?.[1]) || 0,
      );
    const part = el.getAttribute(PART) || `p${Math.max(0, ...used) + 1}`;
    const ops = [];
    for (const r of roots) {
      const twin = follow(r, path);
      const id = twin?.getAttribute(ID);
      if (!id) continue;
      const list = propsOn(twin).filter((p) => p.kind !== kind);
      if (name) list.push({ kind, name });
      ops.push({ t: 'attr', id, n: PROP, v: propValue(list) });
      if (name && !twin.hasAttribute(PART))
        ops.push({ t: 'attr', id, n: PART, v: part });
    }
    return commit(ops, { force: true });
  }
  /** What the inspector shows for a main (or a layer of one) in its
      system: its variants, its properties and what the selected layer can
      be a property of. */
  function mainInfo(el) {
    const root = mainRootOf(el);
    const cell = root?.closest(`[${MAIN}]`);
    if (!cell) return null;
    const roots = rootsOf(cell);
    const props = propsOf(root).map((p) => ({
      kind: p.kind,
      name: p.name,
      id: p.el.getAttribute(ID),
      layer:
        p.el === root
          ? 'Its root'
          : p.el.getAttribute('data-name') || p.el.localName,
    }));
    const names = new Set(props.map((p) => p.name.toLowerCase()));
    const fresh = (base) => {
      let n = base,
        i = 2;
      while (names.has(n.toLowerCase())) n = `${base} ${i++}`;
      return n;
    };
    const defaults = {
      text: /^h[1-6]$/.test(el.localName) ? 'Title' : 'Text',
      image: 'Image',
      link: 'Link',
      visible: `Show ${(el.getAttribute('data-name') || (el === root ? 'it' : el.localName)).toLowerCase()}`,
    };
    return {
      variant: root.getAttribute(VARIANT) || null,
      variants: roots.map((r) => ({
        id: r.getAttribute(ID),
        name: r.getAttribute(VARIANT) || 'Default',
        on: r === root,
        state: stateOf(r.getAttribute(VARIANT)),
      })),
      props,
      layer: {
        kinds: propKinds(el).map((k) => ({
          kind: k,
          label: PROP_KINDS[k],
          name: fresh(defaults[k]),
        })),
        props: propsOn(el),
      },
      onSelect: (id) => {
        ctx.setSel([id]);
        ctx.post({ type: 'reveal', id, whole: true });
      },
      onAddVariant: (name) => addVariant(root, name),
      onDuplicateVariant: (id) => {
        const r = byId(d(), id);
        if (r) addVariant(r, `${r.getAttribute(VARIANT) || 'Default'} copy`);
      },
      // The states it hasn't got yet, each added as a copy of the main.
      addStates: STATES.filter(
        (s) => !roots.some((r) => stateOf(r.getAttribute(VARIANT)) === s.key),
      ),
      onAddState: (key) => {
        const s = STATES.find((x) => x.key === key);
        if (s) addVariant(roots[0], s.name);
      },
      onRenameVariant: (id, name) => renameVariant(byId(d(), id), name),
      onDeleteVariant: (id) => deleteVariant(byId(d(), id)),
      onSetProp: (kind, name) => setMainProp(el, kind, name),
      onRemoveProp: (id, kind) => {
        const at = byId(d(), id);
        if (at) setMainProp(at, kind, '');
      },
      onRenameProp: (id, kind, name) => {
        const at = byId(d(), id);
        if (at && name.trim()) setMainProp(at, kind, name);
      },
    };
  }
  return { instanceInfo, mainInfo, variantRemoval, pushToMain };
}

/* ---------- variables ---------- */

/** The groups a variable can be added to: the name it starts with, its
    first value and its type. */
export const TOKEN_GROUPS = {
  color: {
    prefix: '--color',
    value: '#8a8a8a',
    type: 'color',
    label: 'Colour',
  },
  font: {
    prefix: '--font',
    value: 'system-ui, sans-serif',
    type: 'fontFamily',
    label: 'Font',
  },
  space: {
    prefix: '--space',
    value: '16px',
    type: 'dimension',
    label: 'Spacing',
  },
  radius: {
    prefix: '--radius',
    value: '8px',
    type: 'dimension',
    label: 'Radius',
  },
  shadow: {
    prefix: '--shadow',
    value: '0 4px 12px rgba(0, 0, 0, 0.12)',
    type: 'shadow',
    label: 'Shadow',
  },
  other: {
    prefix: '--size',
    value: '16px',
    type: 'dimension',
    label: 'Variable',
  },
};
const STYLE_PARTS = [
  'family',
  'size',
  'weight',
  'line-height',
  'letter-spacing',
];

export function tokenTools(ctx) {
  const d = () => ctx.doc.current;
  const toast = ctx.toast;
  const block = () => ctx.tokensEl();
  // The variables there are to change: the tokens block's, else those the
  // page's own stylesheets declare.
  const list = () => (block() ? ctx.docTokens : ctx.pageTokens);
  const names = () => list().map((t) => t.name);
  const ownSheets = () =>
    ctx.ownStyles(d()).filter((el) => !el.hasAttribute('data-fil-tokens'));

  // Ops restyling every stylesheet (not the tokens block) with `fn` and
  // every inline style with `moves`.
  function restyleOps(fn, moves) {
    const dd = d();
    const ops = [];
    for (const el of dd.doc.querySelectorAll('style')) {
      if (el.hasAttribute('data-fil-tokens')) continue;
      const design = el.hasAttribute('data-fil-design');
      const id = el.getAttribute(ID);
      if (!id && !design) continue;
      const was = el.textContent;
      const next = fn(was, el);
      if (next === was) continue;
      ops.push(design ? { t: 'sheet', css: next } : { t: 'html', id, h: next });
    }
    if (Object.keys(moves).length)
      for (const el of dd.doc.querySelectorAll('[style]')) {
        // (A system's style guide is written again from its tokens.)
        if (el.closest('section[data-fil-gen]')) continue;
        const id = el.getAttribute(ID);
        const was = el.getAttribute('style');
        const next = id && moveVars(was, moves);
        if (id && next !== was)
          ops.push({ t: 'attr', id, n: 'style', v: next });
      }
    return ops;
  }
  // In a system: its renames, so the pages that use an old name follow.
  function renameMetaOps(rename, remove) {
    const dd = d();
    const el = dd.doc.querySelector('meta[name="fil-renamed"]');
    let map = new Map();
    for (const pair of String(el?.getAttribute('content') || '').split(/\s+/)) {
      const [a, b] = pair.split('=');
      if (a && b) map.set(a, b);
    }
    // (A variable just added, named for the first time, was never a page's.)
    for (const [a, b] of rename)
      if (!/-new(-\d+)?$/.test(a)) map = addRename(map, a, b);
    for (const n of remove)
      for (const [x, y] of [...map]) if (y === n || x === n) map.delete(x);
    const content = [...map]
      .slice(-100)
      .map(([a, b]) => `${a}=${b}`)
      .join(' ');
    if (el?.getAttribute(ID))
      return content
        ? content === el.getAttribute('content')
          ? []
          : [{ t: 'attr', id: el.getAttribute(ID), n: 'content', v: content }]
        : [{ t: 'remove', id: el.getAttribute(ID) }];
    const head = dd.doc.head;
    if (!content || !head?.getAttribute(ID)) return [];
    const after = dd.doc.querySelector('meta[name="fil-system"]');
    return [
      {
        t: 'insert',
        parent: head.getAttribute(ID),
        before: after?.nextElementSibling?.getAttribute(ID) || null,
        h: stamp(dd, `<meta name="fil-renamed" content="${content}">`),
      },
    ];
  }

  /** Variables added (`add`: tokens), renamed (`rename`: [old, new]),
      deleted (`remove`: names, their uses keeping their value) and given a
      description or dark value (`set`: name → {description, dark}), as one
      step. A page's changes to its system's variables go into the system
      when it's saved. */
  function edit({ add = [], rename = [], remove = [], set = {} }, o = {}) {
    const dd = d();
    if (!dd) return false;
    const el = block();
    const moves = {};
    const cur = list();
    for (const [a, b] of rename) moves[a] = { to: b };
    for (const n of remove) {
      const t = cur.find((x) => x.name === n);
      if (t) moves[n] = { value: t.value };
    }
    let ok;
    if (el) {
      let next = cur.map((t) => {
        const r = rename.find(([a]) => a === t.name);
        return r ? { ...t, name: r[1] } : t;
      });
      next = next.filter((t) => !remove.includes(t.name));
      next.push(...add);
      next = next.map((t) => ({
        ...t,
        ...(set[t.name] || {}),
        // A variable whose value is another's follows it.
        value: moveVars(t.value, moves),
        ...(t.dark ? { dark: moveVars(t.dark, moves) } : {}),
      }));
      const extra = restyleOps((css) => moveVars(css, moves), moves);
      if (ctx.isSystem) extra.push(...renameMetaOps(rename, remove));
      ok = ctx.writeTokens(next, {
        extra,
        node: el.getAttribute('data-system') || undefined,
        merge: o.merge,
      });
      // A page's copy of its system's variables: the system takes these on
      // save (DesignEditor pushVars).
      if (ok && !ctx.isSystem && el.getAttribute('data-system')) {
        const edited = ctx.editedVars.current,
          gone = ctx.goneVars.current;
        for (const t of add) edited.add(t.name);
        for (const n of Object.keys(set)) edited.add(n);
        for (const [a, b] of rename) {
          edited.delete(a);
          edited.add(b);
          // What led to `a` leads to `b`.
          for (const [x, y] of gone) if (y === a) gone.set(x, b);
          if (!gone.has(a)) gone.set(a, b);
        }
        for (const n of remove) {
          edited.delete(n);
          for (const [x, y] of gone) if (y === n) gone.set(x, null);
          gone.set(n, null);
        }
      }
    } else {
      // The page's own: where its stylesheets declare them.
      if (Object.keys(set).length) return false;
      const sheets = ownSheets();
      const target =
        [...sheets]
          .reverse()
          .find((s) => /:root|html\s*\{/.test(s.textContent)) ||
        sheets[0] ||
        null;
      const own = new Set(sheets);
      const ops = restyleOps((css, s) => {
        let out = css;
        if (own.has(s)) {
          for (const [a, b] of rename) out = renameVarDecl(out, a, b);
          for (const n of remove) out = dropVarDecl(out, n);
        }
        out = moveVars(out, moves);
        if (s === target)
          for (const t of add) out = addVarToCss(out, t.name, t.value) ?? out;
        return out;
      }, moves);
      if (!target && add.length && dd.doc.head?.getAttribute(ID))
        ops.push({
          t: 'insert',
          parent: dd.doc.head.getAttribute(ID),
          before:
            dd.doc.querySelector('style[data-fil-design]')?.getAttribute(ID) ||
            null,
          h: stamp(
            dd,
            `<style>\n${add.reduce((css, t) => addVarToCss(css, t.name, t.value) ?? css, '')}</style>`,
          ),
        });
      ok = ops.length > 0 && ctx.commit(ops, { force: true });
    }
    if (ok) setTimeout(ctx.loadPageInfo, 80);
    return ok;
  }

  /** How many places use `names` in this file. */
  function uses(names) {
    const dd = d();
    if (!dd) return 0;
    let n = 0;
    for (const el of dd.doc.querySelectorAll('style'))
      if (!el.hasAttribute('data-fil-tokens'))
        for (const x of names) n += varUses(el.textContent, x);
    for (const el of dd.doc.querySelectorAll('[style]'))
      if (!el.closest('section[data-fil-gen]'))
        for (const x of names) n += varUses(el.getAttribute('style'), x);
    for (const t of list())
      if (!names.includes(t.name))
        for (const x of names) n += varUses(t.value, x);
    return n;
  }
  /** A new variable in `group` (TOKEN_GROUPS), named --color-new… for the
      person to name; its name, or null. */
  function add(group, o = {}) {
    const g = TOKEN_GROUPS[group] || TOKEN_GROUPS.other;
    const name = o.name || uniqueVar(`${g.prefix}-new`, names());
    if (names().includes(name))
      return (
        toast(`There’s a ${name.replace(/^--/, '')} already.`, { bad: true }),
        null
      );
    return edit({ add: [{ name, value: o.value || g.value, type: g.type }] })
      ? name
      : null;
  }
  /** `name` renamed to what's typed (in its group, so "Highlight" in
      Colours is color-highlight); the new name, or null. */
  function rename(name, typed) {
    const prefix =
      (/^--(color|colour|font|space|spacing|radius|shadow|text|size)(?=-)/.exec(
        name,
      ) || [])[0] || '';
    const to = typedVarName(typed, prefix);
    if (!to || to === name)
      return to === name
        ? name
        : (toast('A variable’s name is letters, numbers and dashes.', {
            bad: true,
          }),
          null);
    if (names().includes(to))
      return (
        toast(`There’s a ${to.replace(/^--/, '')} already.`, { bad: true }),
        null
      );
    return edit({ rename: [[name, to]] }) ? to : null;
  }
  function remove(list) {
    return edit({ remove: list });
  }
  // Text styles: their five variables at once.
  const styleNames = (s) =>
    names().filter(
      (n) =>
        n.startsWith(`--text-${s}-`) &&
        STYLE_PARTS.includes(n.slice(`--text-${s}-`.length)),
    );
  function addStyle() {
    const taken = new Set(names());
    let s = 'new',
      i = 2;
    while (STYLE_PARTS.some((p) => taken.has(`--text-${s}-${p}`)))
      s = `new-${i++}`;
    const like = list().filter((t) => /^--text-body-/.test(t.name));
    const value = (p) =>
      like.find((t) => t.name === `--text-body-${p}`)?.value ||
      {
        family: 'inherit',
        size: '16px',
        weight: '400',
        'line-height': '1.5',
        'letter-spacing': '0',
      }[p];
    const ok = edit({
      add: STYLE_PARTS.map((p) => ({
        name: `--text-${s}-${p}`,
        value: value(p),
        type:
          p === 'family'
            ? 'fontFamily'
            : p === 'weight'
              ? 'fontWeight'
              : p === 'line-height'
                ? 'number'
                : 'dimension',
      })),
    });
    return ok ? s : null;
  }
  function renameStyle(s, typed) {
    const to = String(typed || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    if (!to || to === s) return to === s ? s : null;
    if (STYLE_PARTS.some((p) => names().includes(`--text-${to}-${p}`)))
      return (
        toast(`There’s a ${to} text style already.`, { bad: true }),
        null
      );
    return edit({
      rename: styleNames(s).map((n) => [
        n,
        n.replace(`--text-${s}-`, `--text-${to}-`),
      ]),
    })
      ? to
      : null;
  }
  const removeStyle = (s) => edit({ remove: styleNames(s) });
  return {
    can:
      !!d() &&
      ctx.kind === 'html' &&
      (!!block() || ctx.pageTokens.length > 0 || !ctx.isSystem),
    meta: !!block(),
    add,
    rename,
    remove,
    uses,
    describe: (name, text) =>
      edit({ set: { [name]: { description: String(text || '').trim() } } }),
    dark: (name, value, o) =>
      edit({ set: { [name]: { dark: value || '' } } }, o),
    addStyle,
    renameStyle,
    removeStyle,
    styleNames,
    edit,
    darkOf: (name) => list().find((t) => t.name === name)?.dark || '',
    // Ops moving this file's uses of variables (pageTokens.js tokenMoves).
    moveOps: (moves) => restyleOps((css) => moveVars(css, moves), moves),
  };
}

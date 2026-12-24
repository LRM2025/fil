/* The Design tab's changes to a document, shared by the studio and the
   page's frame. The studio applies each change to its own copy of the file
   (designDoc.js), and the frame's bridge (bridge.js) applies the same change
   to the live page, so the two stay in step without the page reloading.

   Elements are found by a data-fil-id the studio stamps on every element of
   the file before showing it; saving strips the ids again. Each change
   returns the change that undoes it, worked out from the document before the
   change, so undo is the same machinery run backwards.

   designOps is self-contained: bridge.js sends its source text into the
   frame, so nothing in it may refer to anything outside it. */
export function designOps() {
  const ID = 'data-fil-id';
  const byId = (doc, id) =>
    id ? doc.querySelector('[' + ID + '="' + id + '"]') : null;
  const idOf = (el) => (el && el.getAttribute ? el.getAttribute(ID) : null);
  // The whitespace before an element, which moves and returns with it so
  // spaces between inline elements and the file's indenting stay put.
  const wsBefore = (el) => {
    const p = el.previousSibling;
    return p && p.nodeType === 3 && /^\s*$/.test(p.data) ? p : null;
  };
  // The element after `el` that the studio knows, to insert before.
  const nextKnown = (el) => {
    let n = el.nextElementSibling;
    while (n && !idOf(n)) n = n.nextElementSibling;
    return n;
  };
  // Markup parsed where it goes, so SVG stays SVG and rows stay in tables.
  const parseIn = (parent, html) => {
    const box = parent.cloneNode(false);
    box.innerHTML = html;
    return [...box.childNodes];
  };
  function put(doc, parent, nodes, beforeId, ws) {
    const before = byId(doc, beforeId);
    const at = before && before.parentNode === parent ? before : null;
    if (ws) parent.insertBefore(doc.createTextNode(ws), at);
    for (const n of nodes) parent.insertBefore(n, at);
  }
  function sheetOf(doc) {
    return doc.querySelector('style[data-fil-design]');
  }

  /** Applies `op` to `doc`; returns the op that undoes it, or null when the
      element isn't there or nothing changed. */
  function apply(doc, op) {
    if (op.t === 'style') {
      const el = byId(doc, op.id);
      if (!el || !el.style) return null;
      const old = el.style.getPropertyValue(op.p);
      const imp = el.style.getPropertyPriority(op.p) === 'important';
      if (op.v == null || op.v === '') el.style.removeProperty(op.p);
      else el.style.setProperty(op.p, op.v, op.imp ? 'important' : '');
      if (el.getAttribute('style') === '') el.removeAttribute('style');
      // Nothing changed: nothing to undo.
      if (
        el.style.getPropertyValue(op.p) === old &&
        (el.style.getPropertyPriority(op.p) === 'important') === imp
      )
        return null;
      return { t: 'style', id: op.id, p: op.p, v: old, imp };
    }
    if (op.t === 'attr') {
      const el = byId(doc, op.id);
      if (!el) return null;
      const old = el.getAttribute(op.n);
      if (old === (op.v ?? null)) return null;
      if (op.v == null) el.removeAttribute(op.n);
      else el.setAttribute(op.n, op.v);
      return { t: 'attr', id: op.id, n: op.n, v: old };
    }
    if (op.t === 'html') {
      const el = byId(doc, op.id);
      if (!el) return null;
      const old = el.innerHTML;
      el.innerHTML = op.h;
      return { t: 'html', id: op.id, h: old };
    }
    if (op.t === 'insert') {
      const parent = byId(doc, op.parent);
      if (!parent) return null;
      const nodes = parseIn(parent, op.h);
      const el = nodes.find((n) => n.nodeType === 1);
      put(doc, parent, nodes, op.before, op.ws);
      return { t: 'remove', id: idOf(el), ws: !!op.ws };
    }
    if (op.t === 'remove') {
      const el = byId(doc, op.id);
      if (!el || !el.parentNode) return null;
      const parent = el.parentNode;
      const ws = wsBefore(el);
      const inv = {
        t: 'insert',
        parent: idOf(parent),
        before: idOf(nextKnown(el)),
        h: el.outerHTML,
        ws: op.ws && ws ? ws.data : '',
      };
      if (op.ws && ws) ws.remove();
      el.remove();
      return inv;
    }
    if (op.t === 'move') {
      const el = byId(doc, op.id),
        parent = byId(doc, op.parent);
      if (!el || !parent || el === parent || el.contains(parent)) return null;
      const inv = {
        t: 'move',
        id: op.id,
        parent: idOf(el.parentNode),
        before: idOf(nextKnown(el)),
      };
      const ws = wsBefore(el);
      const before = byId(doc, op.before);
      const at = before && before.parentNode === parent ? before : null;
      if (ws) parent.insertBefore(ws, at);
      parent.insertBefore(el, at);
      return inv;
    }
    if (op.t === 'replace') {
      const el = byId(doc, op.id);
      if (!el || !el.parentNode) return null;
      const next = parseIn(el.parentNode, op.h).find((n) => n.nodeType === 1);
      if (!next) return null;
      el.replaceWith(next);
      return { t: 'replace', id: idOf(next), h: el.outerHTML };
    }
    if (op.t === 'sheet') {
      let st = sheetOf(doc);
      const old = st ? st.textContent : '';
      if (old === (op.css || '') && !!st === !!op.css) return null;
      if (op.css) {
        if (!st) {
          st = doc.createElement('style');
          st.setAttribute('data-fil-design', '');
          (doc.head || doc.documentElement).appendChild(st);
        }
        st.textContent = op.css;
      } else if (st) st.remove();
      return { t: 'sheet', css: old };
    }
    return null;
  }
  return { ID, byId, idOf, apply };
}

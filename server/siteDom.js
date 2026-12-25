import {
  Attr,
  Comment,
  DOMParser as LinkedomParser,
  HTMLTitleElement,
} from 'linkedom';

/* The page tools the studio runs in the browser (design/dataBind.js,
   design/components.js, siteFinish.js, siteSync.js) need a DOM: on the
   server, linkedom's, so an agent changing a site through the MCP keeps
   its pages in step there and then, as the canvas would. */

// What goes in a page's <head> when it doesn't say where its head ends.
const HEAD_TAG =
  /^\s*(<!--[\s\S]*?-->|<(meta|link|base)\b[^>]*>|<(title|style|script|noscript|template)\b[^>]*>[\s\S]*?<\/\3\s*>)/i;

/** `html` with the <html>, <head> and <body> a browser would give it:
    linkedom takes a page as written, so one that leaves them out (HTML
    allows it) would be read as something else. The same text when it has
    all three. */
export function wholeDocument(html) {
  const s = String(html ?? '');
  if (/<html[\s>]/i.test(s) && /<head[\s>]/i.test(s) && /<body[\s>]/i.test(s))
    return s;
  const doctype = /^\s*<!doctype[^>]*>/i.exec(s)?.[0] || '';
  let rest = s.slice(doctype.length);
  const htmlAttrs = /<html\b([^>]*)>/i.exec(rest)?.[1] || '';
  rest = rest.replace(/<\/?html\b[^>]*>/gi, '');
  let head = '';
  const headM = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(rest);
  if (headM) {
    head = rest.slice(0, headM.index) + headM[1];
    rest = rest.slice(headM.index + headM[0].length);
  }
  const bodyM = /<body\b([^>]*)>/i.exec(rest);
  let bodyAttrs = '';
  if (bodyM) {
    head += rest.slice(0, bodyM.index);
    bodyAttrs = bodyM[1];
    rest = rest
      .slice(bodyM.index + bodyM[0].length)
      .replace(/<\/body\s*>\s*$/i, '');
  } else if (!headM) {
    // Its head is what comes first and belongs there.
    for (let m; (m = HEAD_TAG.exec(rest)); ) {
      head += m[0];
      rest = rest.slice(m[0].length);
    }
  }
  return `${doctype || '<!doctype html>'}\n<html${htmlAttrs}><head>${head}</head><body${bodyAttrs}>${rest.replace(/<\/body\s*>/gi, '')}</body></html>`;
}

/** linkedom's DOMParser, reading a page as a browser would. */
class ServerDOMParser extends LinkedomParser {
  parseFromString(text, type) {
    return super.parseFromString(
      type === 'text/html' ? wholeDocument(text) : text,
      type,
    );
  }
}

/* What linkedom writes, as a browser would read it back. As it comes, it
   writes some text without coding it again, so words someone types into a
   site's data (a client, a synced sheet, a translation) could end the
   element they're in and run as a page's own code:
   - a title's or textarea's text ("</title><script>…");
   - an attribute's "&": a link's address "javascript&colon;…" passes a
     check on its value, then reads back as javascript:;
   - a comment holding "--!>" or "-->", which ends it for a browser.
   Only what a browser would read otherwise is coded, so the rest of a page
   stays as it was written. */
// (In an attribute, "&copy=2" is as written: a name followed by = or a
// letter isn't a character there.)
const AMP_ATTR = /&(?=#|[a-zA-Z][a-zA-Z0-9]*(?![a-zA-Z0-9=]))/g;
const AMP_TEXT = /&(?=[#a-zA-Z])/g;
const attrText = Attr.prototype.toString;
// (An XML document, an SVG file, is written right already.)
const pages = new WeakMap();
const isPage = (doc) => {
  if (!doc) return true;
  if (!pages.has(doc)) {
    const amp = doc.createAttribute('x');
    amp.value = '&';
    pages.set(doc, attrText.call(amp) === 'x="&"');
  }
  return pages.get(doc);
};
Attr.prototype.toString = function () {
  const v = this.value;
  if (!v || !/&|<\//.test(v) || !isPage(this.ownerDocument))
    return attrText.call(this);
  return `${this.name}="${v.replace(AMP_ATTR, '&amp;').replace(/<\//g, '&lt;/').replace(/"/g, '&quot;')}"`;
};
const textElement = Object.getPrototypeOf(HTMLTitleElement.prototype);
const elementText = Object.getPrototypeOf(textElement).toString;
textElement.toString = function () {
  const tag = this.localName.toLowerCase();
  const t = String(this.textContent ?? '');
  const held =
    tag === 'title'
      ? t.replace(AMP_TEXT, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      : tag === 'textarea'
        ? t.replace(/<(?=\/textarea)/gi, '&lt;')
        : // (The same to CSS, and in a script's words and JSON.)
          t.replace(new RegExp(`<(?=/${tag})`, 'gi'), '<\\');
  const own = elementText.call(this.cloneNode());
  const at = own.lastIndexOf('></') + 1;
  return own.slice(0, at) + held + own.slice(at);
};
const commentText = Comment.prototype.toString;
Comment.prototype.toString = function () {
  const d = String(this.data ?? '');
  return /--!?>|^-?>/.test(d)
    ? `<!--${d.replace(/--(!?)>/g, '--$1 >').replace(/^(-?)>/, ' $1>')}-->`
    : commentText.call(this);
};

/** Makes DOMParser there for those tools (once). Only DOMParser: code
    that asks whether there's a document (to know it's in a browser) still
    finds none. */
export function withDom() {
  if (typeof globalThis.DOMParser === 'undefined')
    globalThis.DOMParser = ServerDOMParser;
}

/** Whether two pages are the same document, however each was written out
    (the browser's and linkedom's differ in whitespace around <head> and
    in the order of attributes added). */
export function sameHtml(a, b) {
  if (a === b) return true;
  withDom();
  const canon = (t) => {
    const doc = new DOMParser().parseFromString(
      String(t).replace(/(<\/html\s*>)\s+$/i, '$1'),
      'text/html',
    );
    for (const el of doc.querySelectorAll('*')) {
      const attrs = [...el.attributes]
        .map((x) => [x.name, x.value])
        .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
      for (const [n] of attrs) el.removeAttribute(n);
      for (const [n, v] of attrs) el.setAttribute(n, v);
    }
    return doc.documentElement.outerHTML.replace(/>\s+</g, '><').trim();
  };
  return canon(a) === canon(b);
}

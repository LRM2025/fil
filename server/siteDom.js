import { DOMParser as LinkedomParser } from 'linkedom';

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

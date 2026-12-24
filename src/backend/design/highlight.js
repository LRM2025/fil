/* Syntax colours for the code editor (CodeArea.jsx): a small tokenizer for
   JavaScript with JSX, TypeScript, CSS and JSON, enough to colour a React
   app's modules as they're typed. It never fails: whatever it doesn't
   recognise stays plain text, and its tokens always add up to the source.
   Pure: it runs without a browser. */

/** The language of a module, by its file's name. */
export function langOf(path) {
  const ext = /\.(\w+)$/.exec(String(path || ''))?.[1]?.toLowerCase();
  if (ext === 'css') return 'css';
  if (ext === 'json') return 'json';
  if (ext === 'ts' || ext === 'mts' || ext === 'cts') return 'ts';
  if (ext === 'tsx') return 'tsx';
  if (ext === 'js' || ext === 'jsx' || ext === 'mjs' || ext === 'cjs')
    return 'jsx';
  return 'text';
}

const KEYWORDS = new Set(
  (
    'break case catch class const continue debugger default delete do else ' +
    'export extends finally for function if import in instanceof let new ' +
    'return super switch this throw try typeof var void while with yield ' +
    'async await of from as static'
  ).split(' '),
);
const TS_KEYWORDS = new Set(
  (
    'interface type enum declare readonly private protected public abstract ' +
    'namespace module implements keyof satisfies infer is'
  ).split(' '),
);
const TS_TYPES = new Set(
  'string number boolean any unknown never object symbol bigint'.split(' '),
);
const ATOMS = new Set([
  'true',
  'false',
  'null',
  'undefined',
  'NaN',
  'Infinity',
]);
// Keywords after which a value follows (so `/` is division, `<` less than).
const VALUE_KEYWORDS = new Set(['this', 'super']);

const re = (s) => new RegExp(s, 'y');
const WS = re('\\s+');
const LINE_COMMENT = re('//[^\\n]*');
const BLOCK_COMMENT = re('/\\*[\\s\\S]*?(?:\\*/|$)');
// Quoted strings end at their quote or the line's end, so one left open
// while typing colours a line, not the rest of the file.
const SQ = re("'(?:[^'\\\\\\n]|\\\\[\\s\\S])*'?");
const DQ = re('"(?:[^"\\\\\\n]|\\\\[\\s\\S])*"?');
const NUMBER = re(
  '(?:0[xX][\\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\\d[\\d_]*\\.?[\\d_]*|\\.\\d[\\d_]*)(?:[eE][+-]?\\d+)?)n?',
);
const IDENT = re('[A-Za-z_$\\u00a0-\\uffff][\\w$\\u00a0-\\uffff]*');
const CALL = re('\\s*\\(');
const REGEX = re(
  '/(?![*/])(?:[^\\\\/\\n[]|\\\\.|\\[(?:[^\\]\\\\\\n]|\\\\.)*\\])+/[a-z]*',
);
const TEMPLATE_TEXT = re('(?:[^`\\\\$]|\\\\[\\s\\S]|\\$(?!\\{))+');
// A JSX tag starts here: `<div`, `<Card.Body`, `<>`, but not a TypeScript
// generic such as `<T,>` or `<T extends X>`.
const JSX_START = re('<(?:[A-Za-z_$][\\w$.:-]*(?=[\\s/>{])|>)');
const GENERIC = re('<[A-Za-z_$][\\w$]*\\s*(?:,|extends\\b)');
const TAG_NAME = re('[A-Za-z_$][\\w$.:-]*');
const ATTR_NAME = re('[A-Za-z_$][\\w$:.-]*');
const ATTR_DQ = re('"[^"\\n]*"?');
const ATTR_SQ = re("'[^'\\n]*'?");
const JSX_TEXT = re('[^<{]+');

/** Tokens of JavaScript, JSX or TypeScript, as [kind, text, kind, text, …]
    (kind '' is plain). Modes nest on a stack: code, a template literal,
    inside a JSX tag, and a JSX element's children. */
function tokenizeJs(src, lang) {
  const jsx = lang !== 'ts';
  const ts = lang !== 'jsx';
  const out = [];
  const push = (kind, text) => {
    if (!text) return;
    const n = out.length;
    if (n && out[n - 2] === kind) out[n - 1] += text;
    else out.push(kind, text);
  };
  // What came last in code: a value ('v', so `/` divides and `<` compares),
  // a `.` ('.', so a property follows) or anything else ('').
  let prev = '';
  const stack = [{ m: 'js', depth: 0 }];
  const len = src.length;
  let i = 0;
  const take = (rx) => {
    rx.lastIndex = i;
    const m = rx.exec(src);
    return m ? m[0] : null;
  };
  // A JSX element or embedded expression just closed: back in code, it
  // was a value.
  const popped = () => {
    if (stack[stack.length - 1].m === 'js') prev = 'v';
  };
  while (i < len) {
    const top = stack[stack.length - 1];
    const c = src[i];
    let t;
    if (top.m === 'tpl') {
      if (c === '`') {
        push('str', c);
        i++;
        stack.pop();
        prev = 'v';
      } else if (c === '$' && src[i + 1] === '{') {
        push('punct', '${');
        i += 2;
        stack.push({ m: 'js', depth: 0 });
        prev = '';
      } else {
        t = take(TEMPLATE_TEXT) || c;
        push('str', t);
        i += t.length;
      }
      continue;
    }
    if (top.m === 'kids') {
      if (c === '{') {
        push('punct', c);
        i++;
        stack.push({ m: 'js', depth: 0 });
        prev = '';
      } else if (c === '<' && /[A-Za-z_$/>]/.test(src[i + 1] || '')) {
        const close = src[i + 1] === '/';
        push('punct', close ? '</' : '<');
        i += close ? 2 : 1;
        stack.push({ m: 'tag', close, named: false });
      } else {
        // Text, and a `<` that starts no tag (a slip while typing).
        t = take(JSX_TEXT) || c;
        push('', t);
        i += t.length;
      }
      continue;
    }
    if (top.m === 'tag') {
      if ((t = take(WS))) push('', t);
      else if (c === '/' && src[i + 1] === '>') {
        t = '/>';
        push('punct', t);
        stack.pop();
        popped();
      } else if (c === '>') {
        t = c;
        push('punct', t);
        stack.pop();
        // A closing tag ends its element; an opening one starts its children.
        if (top.close) {
          if (stack[stack.length - 1].m === 'kids') stack.pop();
          popped();
        } else stack.push({ m: 'kids' });
      } else if (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*'))
        push(
          'com',
          (t = take(src[i + 1] === '/' ? LINE_COMMENT : BLOCK_COMMENT)),
        );
      else if (c === '{') {
        t = c;
        push('punct', t);
        stack.push({ m: 'js', depth: 0 });
        prev = '';
      } else if (!top.named && (t = take(TAG_NAME))) {
        top.named = true;
        push(/^[A-Z]|\./.test(t) ? 'type' : 'tag', t);
      } else if ((t = take(ATTR_NAME))) push('attr', t);
      else if (
        (t = c === '"' ? take(ATTR_DQ) : c === "'" ? take(ATTR_SQ) : null)
      )
        push('str', t);
      else push(c === '=' ? 'punct' : '', (t = c));
      i += t.length;
      continue;
    }
    // Code.
    if ((t = take(WS))) push('', t);
    else if (c === '/' && src[i + 1] === '/')
      push('com', (t = take(LINE_COMMENT)));
    else if (c === '/' && src[i + 1] === '*')
      push('com', (t = take(BLOCK_COMMENT)));
    else if (c === "'" || c === '"') {
      push('str', (t = take(c === "'" ? SQ : DQ)));
      prev = 'v';
    } else if (c === '`') {
      push('str', (t = c));
      stack.push({ m: 'tpl' });
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1] || ''))) {
      push('num', (t = take(NUMBER) || c));
      prev = 'v';
    } else if ((t = take(IDENT))) {
      const after = i + t.length;
      CALL.lastIndex = after;
      const call = CALL.test(src);
      let kind = '';
      if (prev === '.') kind = call ? 'fn' : '';
      else if (KEYWORDS.has(t) || (ts && TS_KEYWORDS.has(t))) kind = 'kw';
      else if (ATOMS.has(t)) kind = 'num';
      else if (ts && TS_TYPES.has(t)) kind = 'type';
      else if (call) kind = 'fn';
      else if (/^[A-Z]/.test(t)) kind = 'type';
      push(kind, t);
      prev = kind === 'kw' && !VALUE_KEYWORDS.has(t) ? '' : 'v';
    } else if (
      c === '<' &&
      jsx &&
      prev !== 'v' &&
      take(JSX_START) &&
      !take(GENERIC)
    ) {
      push('punct', (t = c));
      stack.push({ m: 'tag', close: false, named: false });
    } else if (c === '/' && prev !== 'v' && (t = take(REGEX))) {
      push('re', t);
      prev = 'v';
    } else if (c === '{') {
      push('punct', (t = c));
      top.depth++;
      prev = '';
    } else if (c === '}') {
      push('punct', (t = c));
      // The end of a `${…}` or a JSX `{…}`: back to what held it.
      if (top.depth === 0 && stack.length > 1) {
        stack.pop();
        popped();
      } else {
        top.depth = Math.max(0, top.depth - 1);
        prev = 'v';
      }
    } else {
      t =
        src.startsWith('...', i) ||
        src.startsWith('?.', i) ||
        src.startsWith('=>', i)
          ? src.slice(i, i + (src[i] === '.' ? 3 : 2))
          : c;
      push(/[\w\s -￿]/.test(c) ? '' : 'punct', t);
      prev = t === ')' || t === ']' ? 'v' : t === '.' || t === '?.' ? '.' : '';
    }
    i += t.length;
  }
  return out;
}

const CSS_IDENT = re('-?-?[A-Za-z_\\u00a0-\\uffff][\\w\\u00a0-\\uffff-]*');
const CSS_NUMBER = re(
  '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?(?:%|[A-Za-z]+)?',
);
const CSS_HEX = re('#[\\da-fA-F]{3,8}(?![\\w-])');
const CSS_SELECTOR = re('[.#][\\w\\u00a0-\\uffff-]+');
const CSS_PSEUDO = re('::?[\\w-]+');
const CSS_AT = re('@[\\w-]+');
const CSS_URL = re('[^)\\n]*');
const CSS_IMPORTANT = re('!\\s*important\\b');
// What ends a statement, past strings and comments: a `{` makes it a rule,
// a `;` or `}` a declaration.
const CSS_END =
  /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|[{;}]/g;

/** Tokens of a stylesheet: selectors, at-rules, properties and values,
    nested rules too. */
function tokenizeCss(src) {
  const out = [];
  const push = (kind, text) => {
    if (!text) return;
    const n = out.length;
    if (n && out[n - 2] === kind) out[n - 1] += text;
    else out.push(kind, text);
  };
  const len = src.length;
  let i = 0;
  let depth = 0;
  // 'start' of a statement, a selector ('sel'), an at-rule's prelude
  // ('at'), a property ('prop') or its value ('val').
  let state = 'start';
  let brackets = 0;
  const take = (rx) => {
    rx.lastIndex = i;
    const m = rx.exec(src);
    return m ? m[0] : null;
  };
  const endOf = () => {
    CSS_END.lastIndex = i;
    for (let m; (m = CSS_END.exec(src)); )
      if ('{;}'.includes(m[0])) return m[0];
    return '';
  };
  while (i < len) {
    const c = src[i];
    let t;
    if ((t = take(WS))) push('', t);
    else if (c === '/' && src[i + 1] === '*')
      push('com', (t = take(BLOCK_COMMENT)));
    else if (c === '"' || c === "'")
      push('str', (t = take(c === '"' ? DQ : SQ)));
    else if (c === '{') {
      push('punct', (t = c));
      depth++;
      state = 'start';
    } else if (c === '}') {
      push('punct', (t = c));
      depth = Math.max(0, depth - 1);
      state = 'start';
    } else if (c === ';') {
      push('punct', (t = c));
      state = 'start';
    } else {
      if (state === 'start')
        state =
          c === '@' ? 'at' : depth === 0 || endOf() === '{' ? 'sel' : 'prop';
      if (state === 'sel') {
        if (c === '[') brackets++;
        else if (c === ']') brackets = Math.max(0, brackets - 1);
        if (brackets && (t = take(CSS_IDENT))) push('attr', t);
        else if ((t = take(CSS_SELECTOR))) push('sel', t);
        else if ((t = take(CSS_PSEUDO))) push('kw', t);
        else if ((t = take(CSS_NUMBER))) push('num', t);
        else if ((t = take(CSS_IDENT))) push('tag', t);
        else push(c === '*' ? 'tag' : 'punct', (t = c));
      } else if (state === 'prop') {
        if ((t = take(CSS_IDENT))) push(t.startsWith('--') ? 'var' : 'prop', t);
        else {
          push('punct', (t = c));
          if (c === ':') state = 'val';
        }
      } else if ((t = take(CSS_AT))) push('kw', t);
      else if ((t = take(CSS_HEX))) push('num', t);
      else if ((t = take(CSS_IMPORTANT))) push('kw', t);
      else if (
        (c === '-' || c === '+' || c === '.' || /\d/.test(c)) &&
        (t = take(CSS_NUMBER))
      )
        push('num', t);
      else if ((t = take(CSS_IDENT))) {
        if (src[i + t.length] === '(') {
          push('fn', t);
          // url(…) without quotes: the address is a string.
          if (/^url$/i.test(t) && !/['"]/.test(src[i + t.length + 1] || '')) {
            push('punct', '(');
            i += t.length + 1;
            push('str', (t = take(CSS_URL)));
          }
        } else if (t.startsWith('--')) push('var', t);
        else {
          // An at-rule's feature, `(max-width: …)`, reads as a property.
          const feature =
            state === 'at' &&
            /^\s*:/.test(src.slice(i + t.length, i + t.length + 8));
          push(feature ? 'prop' : 'val', t);
        }
      } else push('punct', (t = c));
    }
    i += t.length;
  }
  return out;
}

const JSON_KEY = re('\\s*:');
const JSON_NUMBER = re('-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?');
const JSON_WORD = re('[A-Za-z_$][\\w$]*');

/** Tokens of JSON: keys, strings, numbers, true, false and null. */
function tokenizeJson(src) {
  const out = [];
  const push = (kind, text) => {
    if (!text) return;
    const n = out.length;
    if (n && out[n - 2] === kind) out[n - 1] += text;
    else out.push(kind, text);
  };
  const len = src.length;
  let i = 0;
  const take = (rx) => {
    rx.lastIndex = i;
    const m = rx.exec(src);
    return m ? m[0] : null;
  };
  while (i < len) {
    const c = src[i];
    let t;
    if ((t = take(WS))) push('', t);
    else if (c === '"') {
      t = take(DQ);
      JSON_KEY.lastIndex = i + t.length;
      push(JSON_KEY.test(src) ? 'prop' : 'str', t);
    } else if (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*'))
      push(
        'com',
        (t = take(src[i + 1] === '/' ? LINE_COMMENT : BLOCK_COMMENT)),
      );
    else if ((c === '-' || /\d/.test(c)) && (t = take(JSON_NUMBER)))
      push('num', t);
    else if ((t = take(JSON_WORD))) push(ATOMS.has(t) ? 'num' : '', t);
    else push(/[{}[\],:]/.test(c) ? 'punct' : '', (t = c));
    i += t.length;
  }
  return out;
}

/** The source as [kind, text, kind, text, …]: every character in order, in
    tokens of a kind (com, str, num, kw, fn, type, tag, attr, prop, var, sel,
    val, re, punct, or '' for plain). */
export function tokenize(src, lang) {
  const s = String(src ?? '');
  if (lang === 'css') return tokenizeCss(s);
  if (lang === 'json') return tokenizeJson(s);
  if (lang === 'jsx' || lang === 'tsx' || lang === 'ts')
    return tokenizeJs(s, lang);
  return s ? ['', s] : [];
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const escape = (s) => s.replace(/[&<>]/g, (c) => ESC[c]);

// The last few modules coloured, so switching between files is instant.
const memo = new Map();
const MEMO_SIZE = 12;

/** The source as HTML, one string per line (split at '\n', so as many as
    the editor's line numbers): `<span class="hl-kind">` around each token,
    every `&`, `<` and `>` escaped. */
export function highlightLines(src, lang) {
  const s = String(src ?? '');
  const key = lang + '\0' + s;
  const hit = memo.get(key);
  if (hit) return hit;
  const tokens = tokenize(s, lang);
  const lines = [];
  let line = '';
  for (let k = 0; k < tokens.length; k += 2) {
    const kind = tokens[k];
    const parts = tokens[k + 1].split('\n');
    for (let j = 0; j < parts.length; j++) {
      if (j) {
        lines.push(line);
        line = '';
      }
      if (parts[j])
        line += kind
          ? `<span class="hl-${kind}">${escape(parts[j])}</span>`
          : escape(parts[j]);
    }
  }
  lines.push(line);
  memo.set(key, lines);
  if (memo.size > MEMO_SIZE) memo.delete(memo.keys().next().value);
  return lines;
}

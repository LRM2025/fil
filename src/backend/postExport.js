/* A post exported from its full view (postView.jsx): the whole of it, every
   post of a thread with every word shown, as a picture (PNG), one HTML file
   that opens anywhere (its styles and pictures inside it), or a PDF of that
   picture on a page its size. Drawn from a copy of the post laid out off
   screen (postView.jsx's ExportCopy). */

// A rule for a post.
const POST =
  /\.lv-(?:post|px|pt|pl|pi|pfold|pbox|phone|tt|ys|yt|yp)(?![\w])|\.lv-(?:post|px|pt|pl|pi|pfold|pbox|phone|tt|ys|yt|yp)-/;

/** The page's CSS for drawing a post: the rules whose selectors draw one,
    with the @media blocks holding any. */
export function postStyles(
  sheets = typeof document !== 'undefined' ? document.styleSheets : [],
) {
  const out = [];
  const walk = (rules, into) => {
    for (const r of rules) {
      if (r.selectorText) {
        if (POST.test(r.selectorText)) into.push(r.cssText);
      } else if (r.media && r.cssRules) {
        const inner = [];
        walk(r.cssRules, inner);
        if (inner.length)
          into.push(`@media ${r.media.mediaText}{${inner.join('')}}`);
      } else if (r.type === 7 /* keyframes */) into.push(r.cssText);
    }
  };
  for (const s of sheets) {
    let rules;
    try {
      rules = s.cssRules;
    } catch {
      continue;
    }
    if (rules) walk(rules, out);
  }
  return out.join('\n');
}

/** Blob `b` as a data: address. */
const dataUrl = (b) =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

/** Video `v`'s frame as it shows, as a picture's address (else its poster's). */
function frameOf(v) {
  try {
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    if (!c.width || !c.height) return v.poster || '';
    c.getContext('2d').drawImage(v, 0, 0);
    return c.toDataURL('image/jpeg', 0.9);
  } catch {
    return v.poster || '';
  }
}

/** One HTML file showing the post in `node` (its laid out copy): its
    markup, the post styles, and its pictures (a video as its frame)
    inside it. `net` and `look` are the platform and light or dark. */
export async function postHtml(node, { title, net, look, width }) {
  const copy = node.cloneNode(true);
  const live = [...node.querySelectorAll('img, video')];
  const copies = [...copy.querySelectorAll('img, video')];
  await Promise.all(
    copies.map(async (el, i) => {
      if (el.tagName === 'VIDEO') {
        const img = document.createElement('img');
        img.src = frameOf(live[i]);
        img.alt = '';
        el.replaceWith(img);
        return;
      }
      if (!el.src || el.src.startsWith('data:')) return;
      try {
        const r = await fetch(el.src, { mode: 'cors' });
        if (r.ok) el.src = await dataUrl(await r.blob());
      } catch {
        /* a picture that can't be read stays a link */
      }
      el.removeAttribute('srcset');
      el.removeAttribute('loading');
    }),
  );
  for (const el of copy.querySelectorAll(
    '[data-k],[data-ed],[data-media],[draggable]',
  )) {
    el.removeAttribute('data-ed');
    el.removeAttribute('data-media');
    el.removeAttribute('draggable');
  }
  const esc = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
<style>
html,body{margin:0}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif}*,*::before,*::after{box-sizing:border-box}
${postStyles()}
.lv-post.lv-post-file{position:static;min-height:100vh;overflow:visible}.lv-post-file .lv-post-page{overflow:visible;display:flex;flex-direction:column;align-items:center;padding:24px 16px 48px}
</style>
</head>
<body>
<div class="lv-post live lv-post-file" data-net="${esc(net)}" data-look="${esc(look)}"><div class="lv-post-page"><div class="lv-post-col" style="width:min(${width}px,100%)">${copy.innerHTML}</div></div></div>
</body>
</html>
`;
}

/** A PDF of one page `w` × `h` points showing JPEG `jpeg` (its bytes,
    `px` × `py` pixels) over all of it. */
export function pdfOfJpeg(jpeg, px, py, w, h) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let size = 0;
  const put = (x) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    size += b.length;
  };
  const obj = (n, body) => {
    offsets[n] = size;
    put(`${n} 0 obj\n`);
    for (const b of [].concat(body)) put(b);
    put('\nendobj\n');
  };
  const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
  );
  obj(4, [
    `<< /Type /XObject /Subtype /Image /Width ${px} /Height ${py} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    jpeg,
    '\nendstream',
  ]);
  obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = size;
  put(
    `xref\n0 6\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((o) => String(o).padStart(10, '0') + ' 00000 n \n')
      .join(
        '',
      )}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  const out = new Uint8Array(size);
  let at = 0;
  for (const b of parts) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

/** `blob` saved as `name`. */
export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** The post in `node` drawn as a picture: a canvas at `scale` times its
    size, on `bg`. */
export async function shootPost(node, { scale = 2, bg }) {
  const { domToCanvas } = await import('modern-screenshot');
  return domToCanvas(node, {
    scale,
    backgroundColor: bg,
    fetch: { requestInit: { mode: 'cors' } },
  });
}

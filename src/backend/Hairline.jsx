import { useEffect, useRef } from 'react';
import kernel from '../vendor/hairline/kernel.js?raw';

/* Hairline figures (github.com/lucasmarkes/hairline): isometric line
   drawings that answer the pointer. The kernel and each figure are kept in
   the skill's own format, unedited, so they're evaluated here: the kernel
   once, giving HL; a figure with HL and a `hairline` that hands back its
   definition { name, means, range, mount }. */
let HL = null;
const engine = () => (HL ||= new Function(`${kernel}\nreturn HL;`)());
const figures = new Map();
function figure(src) {
  if (!figures.has(src)) {
    let def = null;
    new Function('HL', 'hairline', src)(engine(), (d) => (def = d));
    figures.set(src, def);
  }
  return figures.get(src);
}

/** One figure, mounted at its default strength, with its read-out in the
    corner. `crop` trims the 400 × 320 frame's empty top and bottom, as
    [top, height] in viewBox units; the pointer still maps to the whole
    frame, which the kernel measures. */
export function Hairline({ src, crop = [0, 320], className = '' }) {
  const stage = useRef(null),
    read = useRef(null);
  useEffect(() => {
    const def = figure(src),
      H = engine(),
      el = stage.current;
    H.inject(document);
    el.setAttribute('data-hairline', def.name);
    el.setAttribute('aria-label', def.means);
    const svg = H.mk(
      'svg',
      { viewBox: '0 0 400 320', 'aria-hidden': 'true' },
      el,
    );
    const handle = def.mount(
      { stage: el, svg, read: read.current },
      def.range[1],
    );
    if (!read.current.textContent) read.current.textContent = 'rest';
    return () => {
      handle.destroy();
      svg.remove();
    };
  }, [src]);
  const [top, height] = crop;
  return (
    <div
      className={'lv-hl ' + className}
      style={{ aspectRatio: `400 / ${height}` }}
    >
      <div
        ref={stage}
        className="lv-hl-stage"
        role="img"
        style={{ marginTop: `${(-top / 400) * 100}%` }}
      />
      <span ref={read} className="lv-hl-read" aria-hidden="true" />
    </div>
  );
}

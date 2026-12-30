import { useEffect, useState } from 'react';
export function useEditRoute() {
  const read = () =>
    !!window.webkit?.messageHandlers?.filChat &&
    localStorage.getItem('fil.editRoute') !== 'api';
  const [sub, set] = useState(read);
  useEffect(() => {
    const update = () => set(read());
    window.addEventListener('fil:route', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('fil:route', update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return [
    sub,
    (v) => {
      localStorage.setItem('fil.editRoute', v ? 'subscription' : 'api');
      window.dispatchEvent(new Event('fil:route'));
    },
  ];
}

// Identify visible filled paths under the marks, in paint order. Never send SVG markup.
export function vectorEdit(source, mask, marked) {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml'),
    root = doc.documentElement;
  const paths = Array.from(root.children),
    box = root.viewBox?.baseVal;
  if (
    root.localName !== 'svg' ||
    !box?.width ||
    !box.height ||
    !paths.length ||
    paths.length > 512 ||
    paths.some(
      (p) =>
        p.localName !== 'path' ||
        p.hasAttribute('transform') ||
        p.hasAttribute('style') ||
        !/^#[0-9a-f]{6}$/i.test(p.getAttribute('fill')),
    )
  )
    throw Error('This SVG needs the Design editor.');
  let selected = paths.map((_, i) => i);
  if (marked) {
    const size = 512,
      layer = document.createElement('canvas');
    layer.width = layer.height = size;
    const ctx = layer.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(mask, 0, 0, size, size);
    const marks = ctx.getImageData(0, 0, size, size).data;
    ctx.clearRect(0, 0, size, size);
    ctx.scale(size / box.width, size / box.height);
    ctx.translate(-box.x, -box.y);
    paths.forEach((p, i) => {
      ctx.fillStyle = '#' + (i + 1).toString(16).padStart(6, '0');
      ctx.fill(
        new Path2D(p.getAttribute('d')),
        p.getAttribute('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero',
      );
    });
    const ids = ctx.getImageData(0, 0, size, size).data,
      counts = new Map();
    for (let i = 0; i < ids.length; i += 4)
      if (marks[i + 3] > 100 && ids[i + 3] === 255) {
        const id = ids[i + 1] * 256 + ids[i + 2] - 1;
        counts.set(id, (counts.get(id) || 0) + 1);
      }
    const min = Math.max(2, ...counts.values()) * 0.05;
    selected = selected.filter((i) => counts.get(i) >= min);
    if (!selected.length) throw Error('Mark a filled shape first.');
  }
  const palette = Object.fromEntries(
    selected.map((i) => [i, paths[i].getAttribute('fill')]),
  );
  return {
    palette,
    apply(changes) {
      let n = 0;
      for (const [i, fill] of Object.entries(changes)) {
        if (
          !Object.hasOwn(palette, i) ||
          typeof fill !== 'string' ||
          !/^#[0-9a-f]{6}$/i.test(fill)
        )
          throw Error('Invalid color change.');
        if (palette[i].toUpperCase() !== fill.toUpperCase()) {
          paths[i].setAttribute('fill', fill);
          n++;
        }
      }
      if (!n) throw Error('No colors changed.');
      return new XMLSerializer().serializeToString(root);
    },
  };
}

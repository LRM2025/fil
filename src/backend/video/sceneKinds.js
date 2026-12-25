/** The kinds of element a scene asks about, as Fil's own script in it names
    them (sceneRuntime.js 'keys'): a tag, and an SVG one's stroke and fill.
    The scene's page can answer in that script's place, so anything else is
    left out: a handler in here would run as the person who opened it. */
export const askedKinds = (keys) =>
  Object.entries(keys && typeof keys === 'object' ? keys : {})
    .slice(0, 3000)
    .filter(
      ([, k]) =>
        typeof k?.tag === 'string' && /^[a-z][a-z0-9-]{0,40}$/i.test(k.tag),
    )
    .map(([key, k]) => [
      key,
      {
        tag: k.tag,
        svg: k.svg === true,
        attrs: (Array.isArray(k.attrs) ? k.attrs : [])
          .filter((a) => a?.[0] === 'stroke' || a?.[0] === 'fill')
          .map((a) => [a[0], String(a[1])]),
        pseudo: ['::before', '::after'].includes(k.pseudo) ? k.pseudo : null,
      },
    ]);

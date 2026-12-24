/* A page still fading in when its picture is drawn (pageThumbs.js): its
   loading screen going, its 3D scene's canvas coming up. Drawn 3 s after it
   loaded, whatever it's doing then, a 3D page shows its loading screen or a
   scene not yet faded in: its fades have hardly begun, a busy scene drawing
   few frames, and a fade moves on only with the frames drawn. A frame in a
   window out of sight draws none at all: what it would draw is left for
   another time. */

/** Resolves once `doc` has no fade left that ends within `most` ms (a CSS
    transition or animation that runs once, on the page's own clock: not
    one that repeats forever, nor one that follows the scroll), and then a
    few frames more, so a scene is drawn as it's left; after `most` ms at
    the latest. To false when it drew hardly any frames meanwhile (its
    window out of sight), so its picture would show it mid-fade. Runs in
    the page's frame, from its source (pageThumbs.js SHOT), so it's whole
    in itself. */
export async function settled(
  most,
  doc = document,
  frame = requestAnimationFrame,
  clock = performance,
) {
  if (!doc.getAnimations) return true;
  const until = clock.now() + most;
  const fading = () => {
    const left = until - clock.now();
    return doc.getAnimations().some((a) => {
      if (a.playState !== 'running' || a.timeline !== doc.timeline || !a.effect)
        return false;
      const end = a.effect.getComputedTiming().endTime;
      return end !== Infinity && end - (a.currentTime || 0) <= left;
    });
  };
  // Nothing on its way: drawn as it is, at once.
  if (!fading()) return true;
  let drawn = 0;
  // A frame, or a quarter second when the page draws none.
  const tick = () =>
    new Promise((done) => {
      frame(() => {
        drawn++;
        done();
      });
      setTimeout(done, 250);
    });
  for (let calm = 0; calm < 3 && clock.now() < until; ) {
    await tick();
    calm = fading() ? 0 : calm + 1;
  }
  return drawn >= 3;
}

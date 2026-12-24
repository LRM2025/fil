/* model-viewer, the <model-viewer> web component, and three.js with it, load
   on their own: once the page has shown and is idle (main.jsx), or as soon
   as a model is about to show, whichever is first. A <model-viewer> put on
   the page before then waits as an unknown element and becomes a viewer,
   with its listeners, when the component loads. */
let loading = null;

/** Loads the component, once; resolves when <model-viewer> works. */
export function loadModelViewer() {
  if (!loading) {
    // Large models are shown meshopt-compressed (server/optimize.js); the
    // app serves the decoder model-viewer loads for them (vite.config.js).
    self.ModelViewerElement = {
      ...self.ModelViewerElement,
      meshoptDecoderLocation: `${import.meta.env.BASE_URL}meshopt_decoder.js`,
    };
    loading = import('@google/model-viewer');
  }
  return loading;
}

/** Loads the component `after` ms from now, when the page is next idle. */
export function loadModelViewerSoon(after = 3000) {
  setTimeout(() => {
    if (typeof requestIdleCallback === 'function')
      requestIdleCallback(() => loadModelViewer(), { timeout: 2000 });
    else loadModelViewer();
  }, after);
}

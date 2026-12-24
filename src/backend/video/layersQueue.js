import { useEffect, useRef, useState } from 'react';
import { clipOf } from './edit.js';
import { TAB } from './renderQueue.js';
import { workspaceFace } from '../workspaceFonts.js';

/* HTML scenes an agent asked to open as layers (ops.js's layers command,
   from an agent's edit_video or the chat) are kept on the video edit's
   node as `layers` ({ clips, at, by }); a studio with the canvas open
   opens them in the browser (sceneLayers.js), as the editor's Open as
   layers does, saves the edit and lets the request go, saying what it
   made (`layersDone`: { at, opened: [{ clip, layers, kept }], error }).
   A tab claims one first (`layers.claim`), saving against the node's
   version, so two tabs never open the same one; a claim left behind by a
   tab that closed is taken over after a while. */

const STALE = 3 * 60 * 1000;

/** What's kept on a node when `by` asks for scene clips `clips` opened as
    layers. */
export const layersAsk = (clips, by = 'chat') => ({
  clips: [...new Set(clips)].slice(0, 20),
  at: new Date().toISOString(),
  by,
});

/** Whether node content `c` asks for scenes opened that no one is
    opening. */
export const wantsLayers = (c, now = Date.now()) =>
  Array.isArray(c?.layers?.clips) &&
  c.layers.clips.length > 0 &&
  (!c.layers.claim || now - Date.parse(c.layers.claim.at) > STALE);

/** Edit `edit` with scene clips `ids` opened as layers, one after another
    (`open(edit, clip)`: sceneLayers.js's sceneAsLayers, read in the
    browser): { edit, opened: [{ clip, layers, kept }] } (a clip that
    isn't a scene, or has nothing to split, opened as none). */
export async function openAll(edit, ids, open, withLayers) {
  let e = edit;
  const opened = [];
  for (const id of ids) {
    const c = clipOf(e, id);
    if (!c?.html || !c.asset) {
      opened.push({
        clip: id,
        layers: 0,
        kept: 0,
        error: 'It isn’t an HTML scene.',
      });
      continue;
    }
    const got = await open(e, c);
    if (!got.layers.length) {
      opened.push({ clip: id, layers: 0, kept: got.kept });
      continue;
    }
    const res = withLayers(e, id, got);
    e = res.edit;
    opened.push({
      clip: id,
      layers: res.ids.length,
      kept: got.kept,
      group: res.group,
    });
  }
  return { edit: e, opened };
}

/** Runs the canvas's queue of scenes to open as layers: `movies` (video
    edit nodes), `editable`, `version(id)` (its row's), `save`,
    `editNow(id)` (its edit, its clips read), `keep(edit, then)` (it as
    its node keeps it), `url(assetId)` and `asset(assetId)` (to read its
    files). Returns the id being opened in this tab. */
export function useLayersQueue({
  movies,
  editable,
  version,
  save,
  editNow,
  keep,
  url,
  asset,
  toast,
}) {
  const [busy, setBusy] = useState(null);
  const [retry, setRetry] = useState(0);
  const going = useRef(false);
  const live = useRef({
    movies,
    version,
    save,
    editNow,
    keep,
    url,
    asset,
    toast,
  });
  live.current = { movies, version, save, editNow, keep, url, asset, toast };
  const next = editable ? movies.find((n) => wantsLayers(n.c)) : null;
  useEffect(() => {
    if (!next || going.current) return;
    going.current = true;
    const { id } = next;
    const asked = next.c.layers;
    (async () => {
      const L = live.current;
      const claim = await L.save(
        id,
        {
          layers: {
            ...asked,
            claim: { tab: TAB, at: new Date().toISOString() },
          },
        },
        { expected: L.version(id), quiet: true },
      );
      if (!claim) {
        going.current = false;
        setTimeout(() => setRetry((n) => n + 1), 3000);
        return;
      }
      setBusy(id);
      let st = null;
      const done = (patch) =>
        live.current.save(
          id,
          { layers: null, layersDone: { at: asked.at, ...patch } },
          { quiet: true },
        );
      try {
        const edit = await L.editNow(id);
        if (!edit) throw new Error('Its clips couldn’t be read.');
        const [{ sceneAsLayers, withLayers }, { MediaStore }] =
          await Promise.all([import('./sceneLayers.js'), import('./media.js')]);
        st = new MediaStore({
          url: (a) => live.current.url(a),
          asset: (a) => live.current.asset?.(a),
        });
        const { edit: made, opened } = await openAll(
          edit,
          asked.clips,
          (e, c) =>
            sceneAsLayers(st, e, c, { faces: (n) => workspaceFace(n)?.faces }),
          withLayers,
        );
        if (made === edit) await done({ opened });
        else
          await new Promise((ok) =>
            live.current.keep(made, (timeline) =>
              ok(
                live.current.save(
                  id,
                  {
                    timeline,
                    layers: null,
                    layersDone: { at: asked.at, opened },
                  },
                  { quiet: true },
                ),
              ),
            ),
          );
        const n = opened.reduce((s, o) => s + o.layers, 0);
        if (n)
          live.current.toast?.(
            `Opened ${opened.length === 1 ? 'a scene' : `${opened.length} scenes`} in “${next.name}” as ${n} layer${n === 1 ? '' : 's'}, as an agent asked.`,
            { quiet: true },
          );
      } catch (e) {
        await done({ error: e.message || 'It couldn’t be opened.' });
      } finally {
        st?.dispose?.();
        setBusy(null);
        going.current = false;
        // The next one starts now: `next` was already pointing at it, so
        // nothing else would run this again.
        setRetry((n) => n + 1);
      }
    })().catch(() => {
      going.current = false;
    });
  }, [next?.id, next?.c.layers?.at, retry]);
  return busy;
}

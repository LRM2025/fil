import {
  createContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { pageText } from './pageText.js';
import { readData, dataKind, plainOf } from './siteData.js';

/* A site's pages on the canvas, in step with their data as it's changed:
   a data node's tile reports what it shows (cells typed in, before they're
   saved) and the pages that data feeds show it at once, without waiting
   for a save or for their own new versions. By data node. */

const live = new Map();
const ticks = new Map();
const subs = new Set();
const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** Data node `node`'s data as its tile shows it now (null once it shows
    its saved file again). */
export function setLiveData(node, data) {
  if ((live.get(node) || null) === (data || null)) return;
  if (data) live.set(node, data);
  else live.delete(node);
  ticks.set(node, (ticks.get(node) || 0) + 1);
  for (const f of subs) f();
}

/** Data node `node`'s data as its tile shows it now, or null. */
export function useLiveData(node) {
  useSyncExternalStore(subscribe, () => ticks.get(node) || 0);
  return live.get(node) || null;
}

/** The data a page fed by `feeds` ([{ id: its data node, asset: the file
    it shows }], in order) reads, merged (plainOf): each node's live data,
    else its file. Null with no feeds, or until every file has been read
    once (and then what was read last, while a new version is read). */
export function useInStep(feeds) {
  const ids = feeds.map((f) => f.id).join(',');
  useSyncExternalStore(subscribe, () =>
    ids
      ? ids
          .split(',')
          .map((id) => ticks.get(id) || 0)
          .join(',')
      : '',
  );
  // Files read, by asset (false: it doesn't read as data).
  const [read, setRead] = useState(() => new Map());
  const files = feeds.map((f) => (f.asset?.url ? f.asset.id : '')).join(',');
  useEffect(() => {
    let on = true;
    for (const { asset: a } of feeds) {
      if (!a?.url || read.has(a.id)) continue;
      pageText(a).then(
        (t) => {
          let data = false;
          try {
            data = readData(t, dataKind(a.mime_type) || 'json', a.name);
          } catch {
            /* Not data after all: skipped, as the canvas skips it. */
          }
          if (on) setRead((m) => new Map(m).set(a.id, data));
        },
        () => {},
      );
    }
    return () => {
      on = false;
    };
    // The files, by id, once they have links.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files]);
  const last = useRef({ datas: [], plain: null });
  if (!feeds.length) return null;
  const datas = feeds.map(
    (f) => live.get(f.id) || (f.asset ? read.get(f.asset.id) : false),
  );
  if (datas.some((d) => d === undefined)) return last.current.plain;
  // The same data as before: the same object, so nothing reads it again.
  if (
    datas.length !== last.current.datas.length ||
    datas.some((d, i) => d !== last.current.datas[i])
  )
    last.current = { datas, plain: plainOf(...datas.filter(Boolean)) };
  return last.current.plain;
}

// Versions saved to keep pages in step with their data (and the data's own,
// typed in on the canvas): they already show, so they don't arrive with a
// flourish as a new result does.
const quiet = new Set();
/** Marks the version `assetId` as one that already shows. */
export const markQuiet = (assetId) => assetId && quiet.add(assetId);
/** Whether version `assetId` already showed before it was saved. */
export const quietVersion = (assetId) => quiet.has(assetId);

// Cells typed in that a tile hasn't saved yet (it saves a moment's worth
// at a time), saved at once when asked: the full view opening on a page
// they feed.
const flushes = new Set();
/** `fn` saves what's waiting; returns its removal. */
export function onFlush(fn) {
  flushes.add(fn);
  return () => flushes.delete(fn);
}
/** Saves every tile's cells typed in, now. */
export const flushLive = () => {
  for (const f of flushes) f();
};

/** The canvas, for the full view: `newest(asset)`, the version of a file
    its node shows now (one opened earlier follows it), and `feedsOf(asset)`,
    the site data a page reads ([{ id, asset }], useInStep). */
export const SiteSync = createContext(null);

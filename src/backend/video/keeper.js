import { keptKey, mergeEdits } from './edit.js';

/* What keeps a video edit on its node (VideoEditor.jsx): a save at a time,
   what the node holds as far as this tab knows and the version that is, and
   the save on its way, which may come back to it before its answer does (the
   database hands it back with its keys reordered) and isn't a change from
   elsewhere. A save says the version it's made from: if the node has moved on,
   it's refused and nothing is written, and what's there is taken in first.
   Edits here are packed (edit.js packEdit). */
export class Keeper {
  constructor(packed, version = null) {
    this.key = keptKey(packed);
    this.packed = packed;
    this.version = version;
    this.sent = [];
    this.busy = null;
    // A save was refused, and what's on the node isn't here yet.
    this.behind = false;
    // What of a change from elsewhere what's here last went over (edit.js
    // mergeEdits's `lost`), for whoever took it in to pass on.
    this.lost = [];
  }
  /** Whether packed edit `p` is what the node holds. */
  holds(p) {
    return keptKey(p) === this.key;
  }
  /** What's on the node can't be read, so it can't be taken in: the next save
      goes over it rather than this tab's work being stuck here. */
  letGo() {
    this.version = null;
    this.behind = false;
  }
  /** Whether a save is on its way. */
  get saving() {
    return !!this.busy;
  }
  /** Saves what `read()` gives (a packed edit, or a falsy reason it can't)
      with `send(packed, version)` (true or the node's new version once it's
      kept, 'moved' when the node has moved on from `version`), once the save
      on its way has landed: so what's saved is what's here by then, and saves
      land in the order they're made. Resolves to true when it's kept (or
      was), else to what `read` or `send` gave. */
  save(read, send) {
    if (this.busy) {
      const again = () => this.save(read, send);
      return this.busy.then(again, again);
    }
    const p = (async () => {
      const packed = await read();
      if (!packed || typeof packed !== 'object') return packed;
      const key = keptKey(packed);
      if (key === this.key) return true;
      const from = this.version;
      this.sent = [{ key, packed }];
      const ok = await send(packed, from);
      if (ok === 'moved') {
        // (Unless what moved it came in while this was on its way.)
        if (this.version === from) this.behind = true;
        return ok;
      }
      if (ok !== true && typeof ok !== 'number') return ok;
      // (Something newer may have come in on top of it meanwhile.)
      if (
        typeof ok !== 'number' ||
        this.version == null ||
        ok >= this.version
      ) {
        this.key = key;
        this.packed = packed;
        if (typeof ok === 'number') this.version = ok;
      }
      return true;
    })().finally(() => {
      this.sent = [];
      this.busy = null;
    });
    this.busy = p;
    return p;
  }
  /** Packed edit `theirs` is what the node holds now, at `version`, with
      nothing to take in. */
  adopt(theirs, version = null) {
    this.key = keptKey(theirs);
    this.packed = theirs;
    if (version != null) this.version = version;
    this.behind = false;
  }
  /** Packed edit `theirs`, as the node holds it now (at `version`, when
      known), taken in over `ours` (the edit here): null when there's nothing
      to take (what the node held, or the save on its way coming back), else
      the edit to show: `theirs` itself when nothing here changes it, or
      theirs with what's changed here since (edit.js mergeEdits). */
  takeIn(theirs, ours, version = null) {
    // (Older than what's here already.)
    if (version != null && this.version != null && version < this.version)
      return null;
    if (version != null) {
      if (version !== this.version) this.behind = false;
      this.version = version;
    }
    const key = keptKey(theirs);
    if (key === this.key || this.sent.some((x) => x.key === key)) return null;
    const base = this.packed;
    this.key = key;
    this.packed = theirs;
    // (Even with nothing changed here since: a clip as a save of this tab's
    // that hasn't landed yet had it is this tab's, not theirs.)
    this.lost = [];
    const merged = mergeEdits(
      base,
      ours,
      theirs,
      this.sent.map((x) => x.packed),
      { lost: this.lost },
    );
    return keptKey(merged) === key ? theirs : merged;
  }
}

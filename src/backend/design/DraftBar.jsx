import { useMemo, useRef, useState } from 'react';
import { draftLook } from './systemDraft.js';

/* A page or React app showing its design system's changes before they're
   saved (systemDraft.js): a quiet bar over it saying whose they are, with
   the system to open and a way to save it, which updates every page it
   feeds. */

/** What `system` ({node, text}: the design system a page or app uses, as
    saved) looks like with its changes not yet saved, from `drafts`
    (DesignStudio.jsx, by node): {css, fonts, …, name, save}, or null.
    While it isn't shown (`active` false) it stays as it was, so a hidden
    page or app isn't redrawn for every change. */
export function useDraftLook(
  drafts,
  system,
  { active = true, tokens = true } = {},
) {
  const d =
    system?.node && system.text ? drafts?.get(system.node) || null : null;
  const now = useMemo(
    () => {
      const look = d ? draftLook(system.text, d.text, { tokens }) : null;
      return look && { ...look, name: d.name, save: d.save };
    },
    // The texts stand for the draft; its save is the system editor's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d?.text, d?.name, system?.text, tokens],
  );
  const kept = useRef(now);
  if (active) kept.current = now;
  return kept.current;
}

export default function DraftBar({ look, onOpen, onSave }) {
  const [busy, setBusy] = useState(false);
  if (!look) return null;
  const name = /system$/i.test(look.name || '')
    ? look.name
    : `${look.name || 'its design'} system`;
  const stop = (e) => e.stopPropagation();
  return (
    <div
      className="dz-draft"
      role="status"
      onPointerDown={stop}
      onDoubleClick={stop}
      onContextMenu={stop}
    >
      <span className="dz-draft-dot" aria-hidden="true" />
      <span className="dz-draft-t">
        Showing unsaved changes to <b>{name}</b>
      </span>
      {onOpen && (
        <button type="button" className="btn btn-sm btn-plain" onClick={onOpen}>
          Open
        </button>
      )}
      <button
        type="button"
        className="btn btn-sm btn-primary dz-draft-save"
        disabled={busy}
        data-tip="Saves the system, and every page it feeds takes its changes"
        onClick={async () => {
          setBusy(true);
          try {
            await (onSave || look.save)?.();
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy && <span className="spin" />}
        Save system
      </button>
    </div>
  );
}

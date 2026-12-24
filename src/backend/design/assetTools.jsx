import { useState } from 'react';
import { Modal } from '../ui.jsx';

/* What the Design tab's Assets (DesignAssets.jsx) shares with the
   inspector: a design system's text styles, and deleting its variables.
   Apart, so the inspector has them without loading the Assets panel,
   which loads when it's first opened. */

/** Deleting variables, asked first when something uses them: their uses
    keep the value they had. Returns [the dialog, ask(names, label,
    value)]. `tokens` is the editor's (editorTools.js tokenTools). */
export function useVarDelete(tokens) {
  const [asking, setAsking] = useState(null);
  const ask = (names, label, value) => {
    if (!tokens) return;
    const uses = tokens.uses(names);
    if (!uses) return void tokens.remove(names);
    setAsking({ names, label, uses, value });
  };
  const node = asking && (
    <Modal
      title={`Delete ${asking.label}?`}
      onClose={() => setAsking(null)}
      footer={
        <>
          <button type="button" className="btn" onClick={() => setAsking(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              tokens.remove(asking.names);
              setAsking(null);
            }}
          >
            Delete
          </button>
        </>
      }
    >
      <p className="dz-var-del-note">
        {asking.uses === 1
          ? 'One place uses it'
          : `${asking.uses} places use it`}{' '}
        here. {asking.uses === 1 ? 'It keeps' : 'They keep'} its value
        {asking.value ? ` (${asking.value})` : ''} instead, and no longer{' '}
        {asking.uses === 1 ? 'changes' : 'change'} with a variable. The site’s
        other pages do the same as they update.
      </p>
    </Modal>
  );
  return [node, ask];
}

/** A text style's label: H1, Display, Body small. */
export const styleLabel = (n) =>
  /^h\d$/i.test(n)
    ? n.toUpperCase()
    : n.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** Text styles from tokens named --text-<style>-<part>. */
export function textStyles(tokens) {
  const by = new Map();
  for (const t of tokens) {
    const m =
      /^--text-(.+)-(family|size|weight|line-height|letter-spacing)$/.exec(
        t.name,
      );
    if (!m) continue;
    if (!by.has(m[1])) by.set(m[1], { name: m[1], parts: {} });
    by.get(m[1]).parts[m[2]] = t;
  }
  return [...by.values()];
}

import { useEffect, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Popover } from './designFields.jsx';
import { shortcutGroups } from './shortcutList.js';

/* Every key in Design, from ? or View › Keyboard shortcuts: beside the
   inspector, closed by Esc, ? again or a click elsewhere. `onGuide` opens
   Get started with Design again (a page's, DesignGuide.jsx), from its foot. */
export default function ShortcutList({ onClose, onGuide = null, ...file }) {
  // At the top right, under the bar; Popover keeps it off the inspector.
  const [anchor] = useState(() => ({
    top: 72,
    bottom: 72,
    left: innerWidth - 8,
    right: innerWidth - 8,
  }));
  useEffect(() => {
    const key = (e) => {
      if (
        e.key !== '?' ||
        e.target.closest?.('input,textarea,select,[contenteditable]')
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [onClose]);
  return (
    <Popover
      anchor={anchor}
      title="Keyboard shortcuts"
      onClose={onClose}
      width={Math.min(620, innerWidth - 16)}
      className="dz-keys-pop"
    >
      <div className="dz-keys">
        {shortcutGroups(file).map((g) => (
          <section key={g.title}>
            <h4>{g.title}</h4>
            <div className="kb-list">
              {g.rows.map(([label, ...keys]) => (
                <div key={label}>
                  <span>{label}</span>
                  <span className="kbs">
                    {keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      {onGuide && (
        <button type="button" className="dz-keys-guide" onClick={onGuide}>
          <Icon name="list-checks" />
          Get started with Design
        </button>
      )}
    </Popover>
  );
}

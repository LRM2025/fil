import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { useFollow } from './canvasNodes.jsx';
import { SECTION_ICONS } from '../data/sectionIcons.js';

/** Picks the icon before section `name`'s title: one of the presets, or a
    picture of your own, a logo (`onPicture` opens the library's picker,
    with an upload first). `icon` is the preset it shows, `logo` its
    picture's src. Opens below the icon (`anchor`, at `rect`) and follows it
    as the canvas moves; a press on the icon itself toggles it there. */
export function SectionIconPicker({
  name,
  icon,
  logo,
  rect,
  anchor,
  onIcon,
  onPicture,
  onClear,
  onClose,
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const w = el.offsetWidth,
      h = el.offsetHeight;
    const left = Math.max(8, Math.min(rect.left, innerWidth - w - 8));
    // Above the canvas's toolbar at the bottom.
    const below = innerHeight - rect.bottom - 80;
    setPos(
      below >= h || below >= rect.top
        ? { left, top: rect.bottom + 8 }
        : { left, top: Math.max(8, rect.top - h - 8) },
    );
  }, [rect]);
  useFollow(
    ref,
    anchor,
    rect,
    'left',
    pos && pos.top < rect.top ? 'top' : 'bottom',
  );
  useEffect(() => {
    const away = (e) =>
      !ref.current?.contains(e.target) &&
      !anchor?.contains?.(e.target) &&
      onClose();
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [anchor, onClose]);
  return (
    <div
      ref={ref}
      className="lv-pop cv-sicon-pop"
      role="dialog"
      aria-label={`Icon for ${name}`}
      style={pos || { visibility: 'hidden' }}
    >
      <div className="cv-sicon-h">
        <b>Icon</b>
        {(icon || logo) && (
          <button
            type="button"
            className="btn btn-sm btn-plain"
            onClick={onClear}
          >
            Remove
          </button>
        )}
      </div>
      <div className="cv-sicon-grid">
        {SECTION_ICONS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className="icon-btn"
            aria-label={label}
            aria-pressed={!logo && icon === k}
            data-tip={label}
            onClick={() => onIcon(k)}
          >
            <Icon name={k} />
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn btn-sm cv-sicon-pic"
        onClick={onPicture}
      >
        {logo ? (
          <img src={logo} alt="" draggable="false" />
        ) : (
          <Icon name="img-plus" />
        )}
        {logo ? 'Change picture' : 'Use a picture or logo'}
      </button>
    </div>
  );
}

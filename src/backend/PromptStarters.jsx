import { Icon, KCOL } from './ui.jsx';
import { art } from '../data/art.js';

/** Suggestion cards above the composer. Picking one fills the prompt box;
    nothing runs until the person presses Generate. */
export function SuggestionCards({ items, kind, onPick }) {
  return (
    <div className="lv-sugs" role="group" aria-label="Prompt suggestions">
      {items.map((s) => (
        <button
          key={s.title}
          type="button"
          className="lv-sug"
          title={s.prompt}
          // Keeps the prompt box focused, so the cards stay up.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(s.prompt)}
        >
          {s.img ? (
            <img src={art(s.img)} alt="" decoding="async" loading="lazy" />
          ) : (
            <span className="lv-sug-ic" style={{ '--kc': KCOL[kind] }}>
              <Icon name={s.icon} />
            </span>
          )}
          <span className="lv-sug-t">
            <b>{s.title}</b>
            <small>{s.prompt}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

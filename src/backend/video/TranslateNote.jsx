import { Icon } from '../ui.jsx';
import { languageOf } from '../videoTranslate.js';

/* What a translation into this edit left to say, at the top of the
   inspector (as missing fonts are): why its voice didn't come, and the
   lines kept as said. The run keeps it on the edit's node
   (server/videoTranslate.js), so it's there when the editor opens, however
   late; OK puts it away. */

/** The note `told` ({ lang, voice, missed }); `onSeen` puts it away. */
export default function TranslateNote({ told, onSeen }) {
  if (!told || !(told.voice || told.missed > 0)) return null;
  const lang = languageOf(told.lang);
  const kept =
    told.missed > 0
      ? `${told.missed} ${told.missed === 1 ? 'line is' : 'lines are'} kept as said.`
      : '';
  return (
    <section className="fz-missing ve-told" aria-label="Translate">
      <p className="fz-warn">
        <Icon name="warn" />
        {told.voice
          ? `No ${lang || 'dubbed'} voice`
          : `Some lines aren’t in ${lang || 'it'}`}
      </p>
      {told.voice ? (
        <p className="fz-note">
          {told.voice}. The {lang ? `${lang} ` : ''}captions are on it. {kept}
        </p>
      ) : (
        <p className="fz-note">{kept}</p>
      )}
      {onSeen && (
        <button
          type="button"
          className="btn btn-sm ve-told-ok"
          onClick={onSeen}
        >
          OK
        </button>
      )}
    </section>
  );
}

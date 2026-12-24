import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { ANN_W, CATEGORIES, categoryOf, leader } from './annotations.js';

/* Annotations on the canvas, as in Figma (annotations.js): cards over the
   nodes, each with a line to the node it's about; the inspector's list of
   them, and the settings of the one picked. */

/** The annotations in the canvas's world. `list`: { id, c, at (its card's
    place), node (its node's rect, or null), name (its node's name),
    draft }; `editing` is the one being written (zoom `k`). */
export function AnnotationLayer({
  list,
  picked,
  editing,
  editable,
  k,
  done,
  pickCategory,
}) {
  return (
    <div className="lv-anns">
      <svg className="lv-ann-lines" width="1" height="1" aria-hidden="true">
        {list
          .filter((a) => a.node)
          .map((a) => {
            const { from, to } = leader(a.at, a.node);
            return (
              <g
                key={a.id}
                style={{ '--ann': categoryOf(a.c.category).color || undefined }}
              >
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                <circle cx={to.x} cy={to.y} r={3.5 / Math.min(1, k)} />
              </g>
            );
          })}
      </svg>
      {list.map((a) => (
        <Card
          key={a.id}
          a={a}
          on={picked === a.id}
          editing={a.draft || editing === a.id}
          editable={editable}
          done={done}
          pickCategory={pickCategory}
        />
      ))}
    </div>
  );
}

function Card({ a, on, editing, editable, done, pickCategory }) {
  const cat = categoryOf(a.c.category);
  return (
    <div
      className={'lv-ann' + (on ? ' on' : '') + (a.draft ? ' lv-ann-new' : '')}
      data-ann={a.id}
      style={{
        left: a.at.x,
        top: a.at.y,
        width: ANN_W,
        '--ann': cat.color || undefined,
      }}
    >
      <div className="lv-ann-h">
        <button
          type="button"
          className="lv-ann-cat"
          disabled={!editable}
          aria-label={`Category: ${cat.label}`}
          data-tip={editable ? 'Category' : undefined}
          // Keeps the note being written in its field.
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => pickCategory(a.id, e.currentTarget)}
        >
          <i />
          {cat.label}
        </button>
        {a.name && <span className="lv-ann-on">{a.name}</span>}
      </div>
      {editing ? (
        <NoteField a={a} done={done} />
      ) : (
        <p className="lv-ann-t">
          {a.c.text || <span className="lv-ann-ph">Empty note</span>}
        </p>
      )}
    </div>
  );
}

function NoteField({ a, done }) {
  const [v, setV] = useState(a.c.text || '');
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  return (
    <textarea
      ref={ref}
      className="lv-ann-in"
      aria-label="Annotation"
      placeholder="What should people know about this?"
      value={v}
      maxLength={2000}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => done(a.id, v)}
      onKeyDown={(e) => {
        // ⌘↵ or Esc: done.
        if (
          e.key === 'Escape' ||
          (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
        ) {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.blur();
        }
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}

const CHOICES = [null, ...Object.keys(CATEGORIES)];

/** The picked annotation's settings in the inspector. */
export function AnnotationProps({
  a,
  nodeName,
  editable,
  setCategory,
  setText,
  detach,
  remove,
}) {
  const [text, setTextNow] = useState(a.c.text || '');
  useEffect(() => setTextNow(a.c.text || ''), [a.id, a.c.text]);
  return (
    <section className="ps">
      <div className="ps-h">
        Annotation
        <span>{categoryOf(a.c.category).label}</span>
      </div>
      <div className="ps-lab">Category</div>
      <div className="lv-ann-cats" role="group" aria-label="Category">
        {CHOICES.map((c) => {
          const cat = categoryOf(c);
          return (
            <button
              key={c || 'note'}
              type="button"
              className="opt"
              aria-pressed={(a.c.category || null) === c}
              disabled={!editable}
              style={{ '--ann': cat.color || undefined }}
              onClick={() => setCategory(a.id, c)}
            >
              <i />
              {cat.label}
            </button>
          );
        })}
      </div>
      <label className="ps-lab" htmlFor="lv-ann-text">
        Note
      </label>
      <textarea
        id="lv-ann-text"
        className="input lv-ann-text"
        value={text}
        maxLength={2000}
        disabled={!editable}
        onChange={(e) => setTextNow(e.target.value)}
        onBlur={() => text !== (a.c.text || '') && setText(a.id, text)}
      />
      <div className="ps-lab">About</div>
      <div className="lv-row lv-ann-about">
        <span>{nodeName || 'Nothing: it stands on its own'}</span>
        {nodeName && editable && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => detach(a.id)}
          >
            Detach
          </button>
        )}
      </div>
      {editable && (
        <button
          type="button"
          className="btn btn-sm lv-ann-del"
          onClick={() => remove(a.id)}
        >
          <Icon name="trash" />
          Delete annotation
        </button>
      )}
    </section>
  );
}

/** Every annotation, in the inspector with nothing selected: shown or
    hidden on the canvas (⇧N), each one a click away. */
export function AnnotationList({ list, shown, setShown, open }) {
  return (
    <section className="ps">
      <div className="ps-h">
        Annotations
        {list.length > 0 && (
          <button
            type="button"
            className="lv-ann-toggle"
            aria-pressed={!shown}
            data-tip={shown ? 'Hide annotations' : 'Show annotations'}
            data-key="⇧N"
            onClick={() => setShown(!shown)}
          >
            <Icon name={shown ? 'eye' : 'eye-off'} />
            {list.length}
          </button>
        )}
      </div>
      {list.length ? (
        <div className="io-list">
          {list.map((a) => (
            <button
              key={a.id}
              type="button"
              className="io lv-al"
              style={{ '--ann': categoryOf(a.c.category).color || undefined }}
              onClick={() => open(a.id)}
            >
              <i className="lv-al-dot" aria-hidden="true" />
              <span className="t">{a.c.text || 'Empty note'}</span>
              {a.name && <span className="s">{a.name}</span>}
            </button>
          ))}
        </div>
      ) : (
        <p className="ps-p">
          No annotations yet. Press ⇧T, then click a node to note something
          about it.
        </p>
      )}
    </section>
  );
}

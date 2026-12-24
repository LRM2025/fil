import { money } from '../../data/money.js';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Select } from '../design/designFields.jsx';
import * as E from './edit.js';
import { RECORD_WAYS } from './record.js';
import { PART_CHOICES } from './rerecord.js';
import { cleanCredits } from './recNode.js';
import { RecPop } from './RecSetup.jsx';

/* The video editor's Record menus : the canvas's ways to record, the same rows
   wherever the editor records, and the question asked first when a clip
   recorded again has no words read yet. */

/** The menu rows for `ways` (RECORD_WAYS' ways, all of them to start
    with), each picked as `prefix + way`. */
export const wayRows = (prefix, ways = RECORD_WAYS.map(([w]) => w)) =>
  RECORD_WAYS.filter(([w]) => ways.includes(w)).map(
    ([w, label, sub, icon]) => ({ v: prefix + w, label, sub, icon }),
  );

/** The way a placeholder (or take) of `rec` records again. */
export const waysFor = (rec) => [
  rec === 'screen' || rec === 'mic' ? rec : 'camera',
];

/** A point on the screen as an anchor a panel opens at. */
export const pointAt = ({ x, y }) => ({
  getBoundingClientRect: () => new DOMRect(x, y, 0, 0),
});

/** Its words read first, asked: what reading them costs (`quote()`
    resolving to the captions server's quote), the button with its price
    the confirmation (`go(quote)`). `name`: the clip's; `secs`: how long
    its files run. `title`, `label` (the button's) and `lead`: another
    question about reading words (Match the timing's). */
export function ReadWords({
  name,
  secs,
  quote,
  go,
  close,
  title = 'Read its words first',
  label = 'Read its words',
  lead = null,
}) {
  const [q, setQ] = useState(null);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let gone = false;
    quote().then(
      (got) => !gone && setQ(got),
      (err) =>
        !gone && setWhy(err?.message || 'Its words can’t be read right now.'),
    );
    return () => (gone = true);
  }, []);
  return (
    <div className="ve-export-b ve-cap-b ve-again-read">
      <b className="ve-export-h">{title}</b>
      <p className="ve-export-note ve-cap-lead">
        {lead ||
          `${name}’s words aren’t read yet. Once they are, the teleprompter shows them as they were said, and your take goes in on time.`}
      </p>
      <dl className="ve-export-kv">
        <dt>To read</dt>
        <dd>
          {q
            ? E.lengthLabel(Math.round(q.seconds))
            : E.lengthLabel(Math.round(secs))}
        </dd>
      </dl>
      {why ? (
        <p className="ve-export-note ve-cap-why">{why}</p>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!q}
          onClick={() => {
            close();
            go(q);
          }}
        >
          <Icon name="captions" />
          {q ? `${label} · ${money(q.credits)}` : `${label} · pricing…`}
        </button>
      )}
    </div>
  );
}

// (As lipSync.js LEAST, without loading it.)
const LIPS_LEAST = 20;

/** What goes in with a take, each ticked or not with its price , in this order:
    `next` ({ on, set }), a part at a time: on to the next part once it's in;
    Studio Sound (`clean`: { on, set, label }), its sound cleaned, when the
    recorder doesn't ask it elsewhere; Eye contact (`eyes`: { on, set,
    credits(secs) }), its eyes turned to the lens once it's in
    (EyeContactSection.jsx fixEyes); a `trim` ({ on, set }) for a take much
    longer than the original's; a `whole` ({ on, set }) for one whose end its
    part would cut off; and, under More, Match the timing (`match`: { on, set,
    credits(secs) }), its words read and each sentence put where the original's
    started (rerecord.js matchPlan), and Match the lips (`lips`: { on, set }),
    for a take long enough to measure (lipSync.js). All of them at once is fine:
    Use take's price is what they add up to (rerecord.js takeCredits). */
export function TakeAdds({
  took,
  match,
  clean,
  eyes,
  lips,
  trim,
  whole,
  next,
  disabled,
}) {
  if (!match && !clean && !eyes && !lips && !trim && !whole && !next)
    return null;
  const tick = (label, x, credits, off = false) => (
    <span className={'rn-clean-voice ve-rec-add' + (x.on ? ' on' : '')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={!!x.on}
        className={'fz-check' + (x.on ? ' on' : '')}
        disabled={disabled || off}
        onClick={() => x.set(!x.on)}
      >
        <span className="fz-box">{x.on && <Icon name="check" />}</span>
        {label}
      </button>
      {credits > 0 && <span className="rn-clean-price">{money(credits)}</span>}
    </span>
  );
  return (
    <span className="ve-rec-adds">
      {next && tick('Go to next part', next, 0)}
      {clean && tick(clean.label || 'Studio Sound', clean, cleanCredits(took))}
      {eyes && tick('Eye contact', eyes, eyes.credits(took))}
      {trim && tick('Trim where the original ends', trim, 0)}
      {whole && tick('Keep the whole take', whole, 0)}
      {(match || lips) && (
        <TakeMore
          on={!!match?.on || (!!lips?.on && took >= LIPS_LEAST)}
          disabled={disabled}
        >
          {match && tick('Match the timing', match, match.credits(took))}
          {lips &&
            tick(
              took >= LIPS_LEAST
                ? 'Match the lips'
                : `Match the lips (${LIPS_LEAST} s or more)`,
              took >= LIPS_LEAST ? lips : { ...lips, on: false },
              0,
              took < LIPS_LEAST,
            )}
        </TakeMore>
      )}
    </span>
  );
}

/** A take's More (⋯): what's ticked less often (`children`), in a panel
    over it; a dot on it while something in it is ticked (`on`). */
function TakeMore({ on, disabled, children }) {
  const [at, setAt] = useState(null);
  const btn = useRef(null);
  useEffect(() => {
    if (disabled) setAt(null);
  }, [disabled]);
  return (
    <span className="ve-rec-more">
      <button
        ref={btn}
        type="button"
        className={'icon-btn' + (at ? ' on' : '') + (on ? ' has' : '')}
        aria-label="More"
        data-tip="More"
        aria-haspopup="dialog"
        aria-expanded={!!at}
        disabled={disabled}
        onClick={() => setAt(at ? null : btn.current.getBoundingClientRect())}
      >
        <Icon name="dots" />
      </button>
      {at && (
        <RecPop
          at={at}
          title="More"
          own=".ve-rec-more"
          onClose={() => setAt(null)}
        >
          {children}
        </RecPop>
      )}
    </span>
  );
}
/** Use take (↵): `credits` (cents), what's ticked adds up to, on it (the
    confirmation), none when it's free; `saving`, `pct`: it going up. */
export function UseTake({ credits = 0, saving, pct, onUse }) {
  return (
    <button
      type="button"
      className="btn btn-sm btn-primary ve-rec-use"
      disabled={saving}
      onClick={onUse}
    >
      {saving ? (
        <>
          <span className="spin" />
          {pct == null
            ? 'Saving…'
            : pct >= 1
              ? 'Adding…'
              : `Saving ${Math.floor(pct * 100)}%`}
        </>
      ) : (
        <>
          <Icon name="check" />
          Use take
          {credits > 0 && (
            <span className="rn-clean-cost">{money(credits)}</span>
          )}
          <kbd>↵</kbd>
        </>
      )}
    </button>
  );
}

// How long parts are, as said: "Parts of 15 s", "A sentence each".
const EVERY = {
  auto: 'Auto: by chapter and scene',
  sentence: 'A sentence each',
  line: 'A line each, at its pauses',
};
const everyLabel = (v) =>
  EVERY[v] || (v ? `Parts of ${v} s` : 'One part, the whole stretch');
// Parts shown as a strip from this many on (fewer: the stepper says it).
const STRIP_FROM = 8;
// A time in a stretch: "0:29".
const at = (s) => {
  const r = Math.max(0, Math.round(s));
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
};
/** A recorder's parts (a long stretch recorded again a part at a time,
    rerecord.js partsOf, or the cameras on a lane, laneCameras): how many
    have a take, a way on to the next one without, and each part with its
    stretch and its takes, the one being recorded lit and kept in view,
    picked to record it (`go(id)`); how long parts are (`every`,
    `setEvery(secs)`, cutting again the parts not recorded yet: `canSplit`;
    on a lane, Auto cuts its cameras again, `choices` what's offered); and
    the part's takes, the one in the video lit, another
    picked to put in (`use(id, asset)`). Many parts (a whole video's) scroll
    in a few rows, so the camera keeps its room. `parts`: { lane, list: [{
    id, k, n, name, from, to, done, takes: [{ asset, len, used }], on }],
    every, choices?, canSplit, setEvery, go, use }. */
export function PartsBar({ parts, disabled }) {
  const { list, every, canSplit, setEvery, go, use } = parts;
  const cur = list.find((p) => p.on) || list[0];
  const done = list.filter((p) => p.done).length;
  // The next part without a take, after this one (or before it).
  const at0 = list.indexOf(cur);
  const next = [...list.slice(at0 + 1), ...list.slice(0, at0)].find(
    (p) => !p.done,
  );
  // Every part as a list to pick from, folded away to start with.
  const [all, setAll] = useState(false);
  // (The part being recorded scrolled into view, in the list alone.)
  const box = useRef(null);
  useEffect(() => {
    const b = box.current,
      el = b?.querySelector('[aria-pressed="true"]');
    if (!el) return;
    const top = el.offsetTop - b.offsetTop,
      bottom = top + el.offsetHeight;
    if (top < b.scrollTop) b.scrollTop = top - 4;
    else if (bottom > b.scrollTop + b.clientHeight)
      b.scrollTop = bottom - b.clientHeight + 4;
  }, [cur?.id, list.length, all]);
  const many = list.length > 1;
  return (
    <div className="ve-rec-parts">
      <div className="ve-rec-parts-row">
        {many && (
          <span className="ve-rec-done" role="status">
            <b>
              {done === list.length
                ? `All ${list.length} parts recorded`
                : `${done} of ${list.length} recorded`}
            </b>
            <i style={{ '--p': done / list.length }} aria-hidden="true" />
          </span>
        )}
        {many && (
          <span className="ve-rec-step">
            <button
              type="button"
              className="icon-btn"
              aria-label="Part before"
              data-tip="Part before"
              data-key="←"
              disabled={disabled || at0 <= 0}
              onClick={() => go(list[at0 - 1].id)}
            >
              <Icon name="chev-l" />
            </button>
            <b>Part {cur.k}</b>
            <small>
              {at(cur.from)}–{at(cur.to)}
            </small>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next part"
              data-tip="Next part"
              data-key="→"
              disabled={disabled || at0 >= list.length - 1}
              onClick={() => go(list[at0 + 1].id)}
            >
              <Icon name="chev-r" />
            </button>
          </span>
        )}
        {cur?.takes.length > 0 && (
          <span
            className="ve-rec-takes"
            role="group"
            aria-label={`Part ${cur.k}’s takes`}
          >
            {cur.takes.map((t, i) => (
              <button
                key={t.asset}
                type="button"
                className={t.used ? 'on' : undefined}
                aria-pressed={t.used}
                disabled={disabled}
                onClick={() => !t.used && use(cur.id, t.asset)}
              >
                {t.used && <Icon name="star" />}
                Take {i + 1}
                <small>
                  {t.len > 0 ? E.lengthLabel(Math.round(t.len * 10) / 10) : ''}
                </small>
              </button>
            ))}
          </span>
        )}
        {many && next && cur?.done && (
          <button
            type="button"
            className="ve-rec-next"
            disabled={disabled}
            onClick={() => go(next.id)}
          >
            Next to record: Part {next.k}
            <Icon name="chev-r" />
          </button>
        )}
        <span className="sp" />
        {setEvery && (
          <Select
            col={null}
            tip={canSplit ? 'Parts of' : 'Parts of: every part’s recorded'}
            icon="scissors"
            value={every}
            display={
              every === 'auto'
                ? 'Auto'
                : every === 'line'
                  ? 'A line each'
                  : every
                    ? everyLabel(every)
                    : 'One part'
            }
            options={(parts.choices || PART_CHOICES).map((v) => ({
              v,
              label: everyLabel(v),
            }))}
            onChange={(v) => canSplit && v !== every && setEvery(v)}
            className="ve-rec-sel ve-rec-every"
            dim={disabled || !canSplit}
          />
        )}
        {many && (
          <button
            type="button"
            className={'icon-btn' + (all ? ' on' : '')}
            aria-label="All parts"
            data-tip="All parts"
            aria-pressed={all}
            onClick={() => setAll(!all)}
          >
            <Icon name="grid4" />
          </button>
        )}
      </div>
      {list.length >= STRIP_FROM && (
        <div className="ve-rec-strip" role="group" aria-label="Parts">
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              className={(p.done ? 'is-done' : '') + (p.on ? ' on' : '')}
              aria-label={`Part ${p.k}`}
              data-tip={p.name ? `Part ${p.k} · ${p.name}` : `Part ${p.k}`}
              disabled={disabled}
              onClick={() => !p.on && go(p.id)}
            />
          ))}
        </div>
      )}
      {many && all && (
        <div className="ve-rec-part-list" ref={box}>
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              className={
                've-rec-part' + (p.on ? ' on' : '') + (p.done ? ' is-done' : '')
              }
              aria-pressed={p.on}
              disabled={disabled}
              onClick={() => !p.on && go(p.id)}
            >
              <b>
                Part {p.k}
                {p.done && <Icon name="check" />}
              </b>
              <small>
                {at(p.from)}–{at(p.to)}
                {p.name ? ` · ${p.name}` : ''}
                {p.takes.length > 1 ? ` · ${p.takes.length} takes` : ''}
              </small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

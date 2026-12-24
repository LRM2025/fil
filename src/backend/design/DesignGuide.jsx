import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Icon } from '../ui.jsx';
import { supabase as db } from '../supabase.js';
import {
  STEPS,
  guideState,
  guideTouched,
  newerGuide,
  withDone,
  allDone,
  nextStep,
  reopened,
  guideCorner,
} from './guide.js';

/* Get started with Design: a small card in a corner of the stage the first
   time a person opens a page here, with what to try first, each step with a
   Show me that does it. A step ticks however it's done (the editor says so
   where the thing happens: guideDid). It's put away for good once every step
   is done or it's closed, and comes back from Help in the main menu or the
   list of keys (?). Kept in the workspace's database (person_guides), so it's
   the same in every browser, with a copy on this one so it shows at once; the
   copy changed last wins (guide.js newerGuide). */

const KEY = (user) => `fil.design.guide.${user || 'anyone'}`;
const HEARD = 'fil-design-guide';
const GUIDE = 'design';
// How long the card waits for a person's account, the first time it's
// read on a visit, before showing anyway.
const WAIT = 1500;

const read = (user) => {
  try {
    return guideState(localStorage.getItem(KEY(user)));
  } catch {
    return guideState(null);
  }
};
// For this visit, when the browser keeps nothing (a private window).
const here = new Map();
function hold(user, state) {
  here.set(user, state);
  try {
    localStorage.setItem(KEY(user), JSON.stringify(state));
  } catch {
    // (Kept in `here` until the tab closes.)
  }
  dispatchEvent(new CustomEvent(HEARD, { detail: user }));
}
const now = (user) => here.get(user) || read(user);

/* The database's copy: read once a visit, written on every change. Off once it
   can't be read, when this browser's copy is all there is. */
const pulls = new Map();
const known = new Set();
let off = false;
function push(user, state) {
  if (!user || off) return;
  db.from('person_guides')
    .upsert(
      {
        user_id: user,
        guide: GUIDE,
        state,
        updated_at: new Date(state.at || Date.now()).toISOString(),
      },
      { onConflict: 'user_id,guide' },
    )
    .then(
      () => {},
      () => {},
    );
}
async function pull(user) {
  if (!user || off) return;
  try {
    const { data, error } = await db
      .from('person_guides')
      .select('state')
      .eq('user_id', user)
      .eq('guide', GUIDE)
      .maybeSingle();
    if (error) throw error;
    const theirs = data ? guideState(data.state) : null;
    const mine = now(user);
    const take = newerGuide(mine, theirs);
    if (take !== mine && JSON.stringify(take) !== JSON.stringify(mine))
      hold(user, take);
    // What this browser has that the database hasn't is saved there.
    else if (
      take === mine &&
      guideTouched(mine) &&
      (!theirs || mine.at > theirs.at)
    )
      push(user, mine.at ? mine : { ...mine, at: Date.now() });
  } catch {
    off = true;
  }
}
/** `user`'s copy read (once a visit), settled. */
const pulled = (user) => {
  if (!pulls.has(user))
    pulls.set(
      user,
      pull(user).finally(() => known.add(user)),
    );
  return pulls.get(user);
};
/** `state` kept for `user`, here and on their account, stamped now. */
function keep(user, state) {
  const at = { ...state, at: Date.now() };
  hold(user, at);
  push(user, at);
}

/** Step `id` done by `user`, however it was done. */
export function guideDid(user, id) {
  const s = now(user);
  const next = withDone(s, id);
  if (next !== s) keep(user, next);
}

/** The guide shown again for `user` (Help, the list of keys). */
export function guideReopen(user) {
  keep(user, reopened(now(user)));
}

/** `user`'s guide as it is, kept in step with every editor open and with
    their account: { state, ready (whether it may show: the account has
    answered, or kept it waiting too long), did(id), close(), small(on),
    reopen() }. */
export function useGuide(user) {
  const [state, setState] = useState(() => now(user));
  const [ready, setReady] = useState(() => !user || off || known.has(user));
  useEffect(() => {
    setState(now(user));
    const heard = (e) =>
      (e.detail == null || e.detail === user) && setState(now(user));
    const stored = (e) =>
      e.key === KEY(user) && (here.delete(user), setState(read(user)));
    addEventListener(HEARD, heard);
    addEventListener('storage', stored);
    let on = true;
    const t = setTimeout(() => on && setReady(true), WAIT);
    pulled(user).then(() => on && setReady(true));
    return () => {
      on = false;
      clearTimeout(t);
      removeEventListener(HEARD, heard);
      removeEventListener('storage', stored);
    };
  }, [user]);
  const did = useCallback((id) => guideDid(user, id), [user]);
  const close = useCallback(
    () => keep(user, { ...now(user), closed: true }),
    [user],
  );
  const small = useCallback(
    (on) => keep(user, { ...now(user), small: !!on }),
    [user],
  );
  const reopen = useCallback(() => guideReopen(user), [user]);
  return { state, ready, did, close, small, reopen };
}

const stop = (e) => e.stopPropagation();

/** The card, over the stage (`size`, its width and height) in the first
    corner clear of `avoid` (the selection and the bars by it, in stage
    pixels; the floating bar and the top bars it measures itself). `pointed`
    is the step whose Show me was pressed, said in its own words (`said`)
    until it's done. */
export default function DesignGuide({
  guide,
  size,
  avoid = [],
  onShow,
  onClosed,
  pointed = null,
}) {
  const { state } = guide;
  const ref = useRef(null);
  const [at, setAt] = useState(null);
  const finished = allDone(state);
  // Every step done: it says so a moment, then it's put away for good.
  useEffect(() => {
    if (!finished || state.closed) return;
    const t = setTimeout(guide.close, 2600);
    return () => clearTimeout(t);
  }, [finished, state.closed, guide.close]);
  const avoidKey = JSON.stringify(
    avoid.map((r) => r && [r.left, r.top, r.width, r.height].map(Math.round)),
  );
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const stageEl = el.offsetParent;
      const sr = stageEl?.getBoundingClientRect();
      // What else floats on the stage: the selection's bar and the bars
      // along its top (a look being tried, a system's changes, a branch).
      const own = sr
        ? [
            ...stageEl.querySelectorAll(
              '.dz-fbar, .dz-draft, .dz-vbar, .dz-entry-pager',
            ),
          ].map((x) => {
            const r = x.getBoundingClientRect();
            return {
              left: r.left - sr.left,
              top: r.top - sr.top,
              width: r.width,
              height: r.height,
            };
          })
        : [];
      const spot = guideCorner(
        size,
        [el.offsetWidth, el.offsetHeight],
        [...avoid, ...own],
      );
      setAt((p) => (p?.left === spot?.left && p?.top === spot?.top ? p : spot));
    };
    place();
    // Again once what it keeps clear of has been measured and placed.
    const f = requestAnimationFrame(place);
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(f);
      ro.disconnect();
    };
    // (`avoid` by its numbers: a new array each render.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avoidKey, size[0], size[1], state.small, state.done.length, pointed?.id]);
  const next = nextStep(state);
  const count = state.done.length;
  return (
    <section
      ref={ref}
      className={
        'dz-starter' + (state.small ? ' is-small' : '') + (at ? '' : ' is-away')
      }
      style={at ? { left: at.left, top: at.top } : { left: 0, top: 0 }}
      aria-label="Get started with Design"
      inert={at ? undefined : true}
      onPointerDown={stop}
      onDoubleClick={stop}
      onContextMenu={stop}
      onWheel={stop}
    >
      <header className="dz-starter-h">
        <button
          type="button"
          className="dz-starter-title"
          aria-expanded={!state.small}
          onClick={() => guide.small(!state.small)}
        >
          <b>{finished ? 'You’re all set' : 'Get started with Design'}</b>
          <small>
            {count} of {STEPS.length}
          </small>
        </button>
        <button
          type="button"
          className="fz-ib"
          aria-label={state.small ? 'Show the steps' : 'Hide the steps'}
          onClick={() => guide.small(!state.small)}
        >
          <Icon name={state.small ? 'chev-u' : 'chev-d'} />
        </button>
        <button
          type="button"
          className="fz-ib"
          aria-label="Close"
          onClick={() => {
            guide.close();
            onClosed?.();
          }}
        >
          <Icon name="x" />
        </button>
      </header>
      {!state.small && (
        <ol className="dz-starter-steps">
          {STEPS.map((s) => {
            const done = state.done.includes(s.id);
            const isNext =
              !done &&
              (pointed?.id === s.id || (!pointed && next?.id === s.id));
            return (
              <li
                key={s.id}
                className={done ? 'is-done' : isNext ? 'is-next' : undefined}
              >
                <span className="dz-starter-box" aria-hidden="true" />
                <span className="dz-starter-t">
                  <span>
                    {done && <span className="vh">Done: </span>}
                    {s.label}
                  </span>
                  {isNext && (
                    <small>
                      {pointed?.id === s.id && pointed.said
                        ? pointed.said
                        : s.hint}
                    </small>
                  )}
                </span>
                {!done && (
                  <button
                    type="button"
                    className="dz-starter-go"
                    aria-label={`Show me: ${s.label}`}
                    onClick={() => onShow(s.id)}
                  >
                    Show me
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

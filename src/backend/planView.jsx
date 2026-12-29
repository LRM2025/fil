import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { PlanBridge } from './planBridge.js';
import { Icon, useUI } from './ui.jsx';
import { keepText, pageText } from './pageText.js';
import * as P from './plans.js';

/* A calendar, a task list or a Kanban board (plans.js) shown as what it
   is: on a canvas tile at a glance, a box ticked or a card moved there
   and then; in the full view to work in, a month beside its agenda, a
   checklist or board, or a board's columns, its items edited, dragged,
   added, or changed by its agent. Each partner has its colour; today, and
   whatever's overdue, as of the day it's looked at. A change is saved as
   a new version of the file, a moment's changes at once, and shown at
   once; an item's source opens its node. */

// What the canvas lets a calendar, task list, post or Slides do (planBridge.js).
export { PlanBridge };

/** Today where it's seen, moving on at midnight. */
function useToday() {
  const [today, setToday] = useState(P.dayKey);
  useEffect(() => {
    const now = new Date();
    const next = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      5,
    );
    const t = setTimeout(() => setToday(P.dayKey()), next - now);
    return () => clearTimeout(t);
  }, [today]);
  return today;
}

/** The plan in `asset`, read: { plan, id } or { error }. */
function usePlanFile(asset, kind) {
  const [state, setState] = useState(null);
  const { id, url } = asset;
  useEffect(() => {
    let on = true;
    setState((s) => (s?.id === id ? s : null));
    if (!url) return;
    pageText({ id, url })
      .then((t) => on && setState({ plan: P.readPlan(t, kind), id }))
      .catch(
        (e) =>
          on &&
          setState({
            error: e?.plain ? e.message : 'This file couldn’t be read.',
            id,
          }),
      );
    return () => {
      on = false;
    };
    // The file, by its id, once it has a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!url, kind]);
  return state;
}

// Ticks made a moment apart are one version: saved once none has come
// for QUIET, and never later than MAX_WAIT after the first.
const QUIET = 900;
const MAX_WAIT = 8000;
/** Changes to a calendar or task list, shown at once and saved as new
    versions. Each change is a function of the plan that sets what it
    changes (a task's status), so it applies as well to a version made
    elsewhere meanwhile. Returns [the plan as shown, change(fn, note),
    saving]. `ready`: `fresh` is the version the canvas shows now (not
    the one before it, shown while it loads). */
function useChanges(asset, fresh, ready, bridge, toast, node = null) {
  // Waiting to be saved; sent but not yet what the canvas shows (`at`, the
  // version shown when they were sent).
  const [waiting, setWaiting] = useState([]);
  const [sent, setSent] = useState({ at: null, list: [] });
  const [saving, setSaving] = useState(false);
  const live = useRef({});
  live.current = { asset, fresh, bridge, waiting, node };
  const first = useRef(0);
  const timer = useRef(0);
  // The canvas shows another version now, read: what was sent is in it.
  // (Until then it's shown on what's there; each change sets what it
  // changes, so showing it again changes nothing.)
  useEffect(() => {
    if (sent.list.length && asset.id !== sent.at && ready)
      setSent({ at: null, list: [] });
  }, [asset.id, sent, ready]);
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const {
      asset: a,
      fresh: base,
      bridge: b,
      waiting: list,
      node: on,
    } = live.current;
    if (!list.length || !base || !b?.save) return;
    setWaiting((w) => w.filter((x) => !list.includes(x)));
    setSent((s) => ({
      at: a.id,
      list: [...(s.at === a.id ? s.list : []), ...list],
    }));
    const next = list.reduce((p, x) => x.fn(p), base);
    // A note may be a function of the plan as saved (an event named as
    // it's called now, not as it was a keystroke ago); an event added
    // takes in its edits.
    let notes = [
      ...new Set(
        list.map((x) => (typeof x.note === 'function' ? x.note(next) : x.note)),
      ),
    ];
    const added = new Set(
      notes.filter((n) => n.startsWith('Added “')).map((n) => n.slice(6)),
    );
    notes = notes.filter(
      (n) => !(n.startsWith('Edited “') && added.has(n.slice(7))),
    );
    const note = (
      notes.length === 1
        ? notes[0]
        : `${notes.length} changes: ${notes.join('; ')}`
    ).slice(0, 120);
    setSaving(true);
    let out = null;
    const text = P.writePlan(next);
    try {
      // (On the node it's shown on: a pasted copy's own.)
      out = await b.save(a, text, note, on ? { node: on } : undefined);
    } catch {
      out = null;
    }
    // The new version reads at once, without fetching what was just sent.
    if (out?.id) keepText(out.id, text);
    setSaving(false);
    if (!out) {
      setSent({ at: null, list: [] });
      toast('That change couldn’t be saved. Try again.', { bad: true });
    }
  }, [toast]);
  const later = () => {
    clearTimeout(timer.current);
    const wait = Math.max(
      0,
      Math.min(QUIET, first.current + MAX_WAIT - Date.now()),
    );
    timer.current = setTimeout(flush, wait);
  };
  const change = (fn, note, now = false) => {
    if (!live.current.waiting.length) first.current = Date.now();
    const next = [...live.current.waiting, { fn, note }];
    live.current.waiting = next;
    setWaiting(next);
    if (now) Promise.resolve().then(flush);
    else later();
  };
  // Put away or gone: what's waiting is saved now.
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      flush();
    };
  }, [flush]);
  const shown = useMemo(() => {
    if (!fresh) return null;
    const list = [...sent.list, ...waiting];
    return list.length ? list.reduce((p, x) => x.fn(p), fresh) : fresh;
  }, [fresh, sent, waiting]);
  return [shown, change, saving || waiting.length > 0];
}

/** Stops a control inside a canvas tile from moving or opening the node. */
const own = {
  onPointerDown: (e) => e.stopPropagation(),
  onDoubleClick: (e) => e.stopPropagation(),
};
const fmtDay = (day, today) => {
  if (!day) return '';
  if (day.length === 7)
    return P.monthName(day).replace(/ \d{4}$/, (y) =>
      day.slice(0, 4) === today.slice(0, 4) ? '' : y,
    );
  if (day === today) return 'Today';
  if (day === P.addDays(today, 1)) return 'Tomorrow';
  if (day === P.addDays(today, -1)) return 'Yesterday';
  const d = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
};
/** "Oct 15". */
const shortDay = (day) =>
  new Date(
    +day.slice(0, 4),
    +day.slice(5, 7) - 1,
    +day.slice(8, 10),
  ).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const weekday = (day) =>
  new Date(
    +day.slice(0, 4),
    +day.slice(5, 7) - 1,
    +day.slice(8, 10),
  ).toLocaleDateString(undefined, { weekday: 'short' });
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Each partner's colour and name, for `items`. */
function usePartners(items, own) {
  return useMemo(() => {
    const names = P.partnerNames(items);
    const colors = P.partnerColors([...names.values()], own);
    return { color: (p) => colors.get(P.partnerKey(p)) || null, names };
  }, [items, own]);
}

/** The node an item came from, opening it: its name, or the source as
    written once that node's gone. */
function Source({ source, bridge, compact = false }) {
  if (!source) return null;
  const n = bridge?.node(source);
  if (!n)
    return compact ? null : (
      <span className="lv-plan-src gone">{clip(source, 40)}</span>
    );
  return (
    <button
      type="button"
      className={'lv-plan-src' + (compact ? ' compact' : '')}
      data-tip={`Show ${n.name}`}
      aria-label={`Show ${n.name}`}
      {...own}
      onClick={(e) => {
        e.stopPropagation();
        bridge.open(n.id);
      }}
    >
      <Icon name="arrow-r" />
      {!compact && <span className="lv-ellipsis">{n.name}</span>}
    </button>
  );
}

/** A partner's dot (and name); on a tile, where only its dot shows, its
    name on hover (`tip`). */
const Partner = ({ name, color, dot = false, tip = false }) =>
  name ? (
    <span
      className="lv-plan-who"
      style={{ '--pc': color || 'var(--fg-3)' }}
      data-tip={tip ? name : undefined}
    >
      <i />
      {!dot && <span className="lv-ellipsis">{name}</span>}
    </span>
  ) : null;

/** A calendar or a task list Code node made (plans.js), from its `asset`;
    `interactive` in the full view. `still`: only a picture, often inside a
    button of its own (the full view's strip, the Library), so nothing in
    it is a button, as nothing is where there's no canvas (a chat). */
export function PlanView({
  asset,
  kind,
  interactive = false,
  still = false,
  node = null,
}) {
  const state = usePlanFile(asset, kind);
  const canvas = useContext(PlanBridge);
  const fixed = still || (!canvas && !interactive);
  const bridge = still ? null : canvas;
  const { toast, openMenu } = useUI();
  const today = useToday();
  const fresh = state?.plan && state.id === asset.id ? state.plan : null;
  // The last plan read, shown while its new version loads, as long as it's
  // the same kind (the inspector moving from a board to a task list keeps
  // this view, and a board has no tasks).
  const last = useRef(null);
  if (fresh) last.current = { plan: fresh, kind };
  const [plan, change, saving] = useChanges(
    asset,
    fresh || (last.current?.kind === kind ? last.current.plan : null),
    !!fresh,
    bridge,
    toast,
    node,
  );
  if (!plan)
    return (
      <div className={'lv-plan' + (interactive ? ' live' : '')}>
        <span className={'lv-ph' + (state?.error ? ' lv-data-err' : '')}>
          {state?.error ? (
            <>
              <Icon name="warn" />
              {state.error}
            </>
          ) : (
            <span className="spin" />
          )}
        </span>
      </div>
    );
  const props = {
    plan,
    change,
    saving,
    today,
    bridge,
    asset,
    interactive,
    fixed,
    openMenu,
    toast,
  };
  return kind === 'calendar' ? (
    <CalendarView {...props} />
  ) : kind === 'kanban' ? (
    <KanbanView {...props} />
  ) : (
    <TasksView {...props} />
  );
}

/* ---------- task lists ---------- */

// A tile's line (a task, or a lane's name) is LINE px high, and its
// header, padding and "+ N more" take CHROME px (workspace.css .lv-plan).
const LINE = 26;
const CHROME = 79;
/** How many lines fit in the element the returned ref is on, as its size
    changes (a tile in the inspector is smaller than on the canvas). */
function useLines(on) {
  const ref = useRef(null);
  const [lines, setLines] = useState(9);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const fit = () =>
      el.clientHeight &&
      setLines(Math.max(3, Math.floor((el.clientHeight - CHROME) / LINE)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [on]);
  return [ref, lines];
}

const NEXT_STATUS = { todo: 'done', waiting: 'done', done: 'todo' };
const setStatus = (id, status) => (p) => ({
  ...p,
  tasks: p.tasks.map((t) => (t.id === id ? { ...t, status } : t)),
});
/** What a task's new status is called in its version's note. */
const statusNote = (status, title) =>
  `${status === 'waiting' ? 'Waiting on them' : status === 'done' ? 'Ticked' : 'To do'}: “${clip(title, 60)}”`;

/** A task list's lanes (P.lanes, `by` due or partner; `open`, the full
    view's empty ones too), with a task ticked here kept where it was,
    ticked, while the list is open, so it doesn't jump away from under the
    pointer. Returns { groups, tick, setTo, unhold }: `setTo(t, status,
    note, stay)` changes a task's status (`stay`: ticked in place, it's
    held there), `unhold(id)` lets one go to its own lane. */
function useTaskLanes(plan, today, by, change, open = false) {
  // Each held task's status before (by id).
  const [held, setHeld] = useState(() => new Map());
  const groups = useMemo(() => {
    if (!held.size) return P.lanes(plan, today, by, open);
    const real = new Map(plan.tasks.map((t) => [t.id, t]));
    const placed = {
      ...plan,
      tasks: plan.tasks.map((t) =>
        t.status === 'done' && held.has(t.id)
          ? { ...t, status: held.get(t.id) }
          : t,
      ),
    };
    return P.lanes(placed, today, by, open).map((g) => ({
      ...g,
      tasks: g.tasks.map((t) => real.get(t.id)),
    }));
  }, [plan, today, by, held, open]);
  const unhold = (id) =>
    setHeld((h) => {
      if (!h.has(id)) return h;
      const next = new Map(h);
      next.delete(id);
      return next;
    });
  const setTo = (t, to, note, stay = false) => {
    if (stay && to === 'done') setHeld((h) => new Map(h).set(t.id, t.status));
    else unhold(t.id);
    change(setStatus(t.id, to), note);
  };
  const tick = (t) => {
    const to = NEXT_STATUS[t.status];
    setTo(
      t,
      to,
      `${to === 'done' ? 'Ticked' : 'Unticked'} “${clip(t.title, 60)}”`,
      true,
    );
  };
  return { groups, tick, setTo, unhold };
}

function TasksView(props) {
  return props.interactive ? (
    <TasksFull {...props} />
  ) : (
    <TasksTile {...props} />
  );
}

/** A task list on its canvas tile: as many lanes and tasks as fit, each
    ticked there and then. */
function TasksTile({ plan, change, saving, today, bridge, asset, fixed }) {
  const [by, setBy] = useState(
    plan.view?.group === 'partner' ? 'partner' : 'due',
  );
  const { color } = usePartners(plan.tasks, plan.partners);
  const { groups, tick } = useTaskLanes(plan, today, by, change);
  const editable = !!bridge?.save;
  // As many lanes and tasks as fit in its lines (a lane's name takes
  // one), a lane only with a task under it; the rest wait for the full
  // view.
  const [ref, lines] = useLines(true);
  let room = lines;
  const shownGroups = [];
  for (const g of groups) {
    if ((by === 'due' && g.key === 'done') || room < 2) break;
    const list = g.tasks.slice(0, room - 1);
    room -= list.length + 1;
    shownGroups.push({ ...g, list });
  }
  const hidden =
    plan.tasks.length -
    shownGroups.reduce((n, g) => n + g.list.length, 0) -
    (groups.find((g) => g.key === 'done' && by === 'due')?.tasks.length || 0);
  const row = (t) => {
    const lane = P.taskLane(t, today);
    return (
      <li
        key={t.id}
        className={
          'lv-task' +
          (t.status === 'done' ? ' done' : '') +
          (lane === 'overdue' ? ' late' : '')
        }
      >
        {fixed ? (
          <span
            className={
              'lv-task-box' + (t.status === 'waiting' ? ' waiting' : '')
            }
            aria-checked={t.status === 'done'}
            role="checkbox"
            aria-label={t.title}
          >
            {t.status === 'done' && <Icon name="check" />}
          </span>
        ) : (
          <button
            type="button"
            role="checkbox"
            aria-checked={t.status === 'done'}
            aria-label={t.title}
            className={
              'lv-task-box' + (t.status === 'waiting' ? ' waiting' : '')
            }
            disabled={!editable}
            data-tip={
              editable ? (t.status === 'done' ? 'Untick' : 'Tick') : undefined
            }
            {...own}
            onClick={(e) => {
              e.stopPropagation();
              tick(t);
            }}
          >
            {t.status === 'done' && <Icon name="check" />}
          </button>
        )}
        <span className="lv-task-main">
          <span className="lv-task-t">{t.title}</span>
          <span className="lv-task-meta">
            {by === 'due' && (
              <Partner name={t.partner} color={color(t.partner)} tip />
            )}
            {t.due && (
              <span
                className={
                  'lv-plan-due' +
                  (lane === 'overdue'
                    ? ' late'
                    : lane === 'today'
                      ? ' now'
                      : '')
                }
              >
                {fmtDay(t.due, today)}
              </span>
            )}
            {by === 'partner' && t.status === 'waiting' && (
              <span className="lv-plan-tag">Waiting on them</span>
            )}
          </span>
        </span>
        {!fixed && <Source source={t.source} bridge={bridge} compact />}
      </li>
    );
  };
  return (
    <div ref={ref} className="lv-plan lv-tasks">
      <div className="lv-plan-h">
        <Icon name="list-checks" />
        <b className="lv-ellipsis">{plan.title}</b>
        <small className="lv-ellipsis">
          {P.planSummary(plan, 'tasks', today)}
        </small>
        {saving && <span className="spin" aria-label="Saving" />}
        {!fixed && (
          <button
            type="button"
            className="lv-plan-by"
            data-tip={by === 'due' ? 'Group by partner' : 'Group by due date'}
            {...own}
            onClick={(e) => {
              e.stopPropagation();
              setBy(by === 'due' ? 'partner' : 'due');
            }}
          >
            {by === 'due' ? 'By due' : 'By partner'}
          </button>
        )}
      </div>
      {!plan.tasks.length ? (
        <span className="lv-ph lv-plan-empty">No tasks yet</span>
      ) : (
        <div className="lv-plan-b">
          {shownGroups.map((g) => (
            <section
              key={g.key}
              className={'lv-lane' + (g.key === 'waiting' ? ' waiting' : '')}
              style={g.partner ? { '--pc': color(g.label) } : undefined}
            >
              <div
                className={'lv-lane-h' + (g.key === 'overdue' ? ' late' : '')}
              >
                {g.partner && (
                  <Partner name={g.label} color={color(g.label)} dot />
                )}
                <b>{g.label}</b>
                <small>{g.tasks.length}</small>
              </div>
              {g.list.length > 0 && <ul>{g.list.map(row)}</ul>}
            </section>
          ))}
          {hidden > 0 && fixed && (
            <span className="lv-data-more lv-plan-more">+ {hidden} more</span>
          )}
          {hidden > 0 && !fixed && (
            <button
              type="button"
              className="lv-data-more lv-plan-more"
              {...own}
              onClick={(e) => {
                e.stopPropagation();
                bridge?.full?.(asset);
              }}
            >
              + {hidden} more
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** What a change to one task's fields (`p`) is called in its version's
    note, naming the task as it's called when saved. */
const taskNoteOf = (id, p) => (plan) => {
  const name = plan.tasks.find((t) => t.id === id)?.title || 'a task';
  const k = Object.keys(p);
  if (k.length === 1 && k[0] === 'status') return statusNote(p.status, name);
  return `Edited “${clip(name, 60)}”`;
};
/** Where a task dropped in lane `g` goes, in words: the lane, and the day
    it's given ("This week · Oct 18"). */
const dropWords = (g, patch, today) => {
  const day = patch?.due ? fmtDay(patch.due, today) : '';
  return day && day !== g.label ? `${g.label} · ${day}` : g.label;
};

/** A task list in the full view, to work in: its lanes, as a checklist or
    a board, beside a side panel (the list at a glance, or a task open to
    edit or being added) with the agent at its foot. A task is dragged to
    another lane (Done, Waiting on them, a day it's due, a group, a
    partner); New task, or Add task under a lane, adds one, kept once it
    has a title. Each change shows at once and is saved as a new version,
    as a tick is; the agent's come with Undo. */
function TasksFull({
  plan,
  change,
  saving,
  today,
  bridge,
  asset,
  openMenu,
  toast,
}) {
  const [by, setBy] = useState(
    plan.view?.group === 'partner' ? 'partner' : 'due',
  );
  const [board, setBoard] = useState(plan.view?.layout === 'board');
  const [openDone, setOpenDone] = useState(false);
  const { color, names } = usePartners(plan.tasks, plan.partners);
  const editable = !!bridge?.save;
  const docs = editable && bridge.docs ? bridge.docs(asset) : [];
  // Where there's something to drop in or add to, the lanes for it are
  // there even empty.
  const { groups, tick, setTo, unhold } = useTaskLanes(
    plan,
    today,
    by,
    change,
    editable,
  );
  // What the side shows: the list at a glance ({ v: 'none' }), a task open
  // ({ v: 'task', id }) or one being added ({ v: 'new', draft }); those
  // two with `key`, kept from the one to the other so its title keeps the
  // keys.
  const [side, setSide] = useState({ v: 'none' });
  // A task being dragged: { id, x, y, title, color, over: { key, words } }.
  const [drag, setDrag] = useState(null);
  // The tasks the agent just changed, lit for a moment.
  const [lit, setLit] = useState(null);
  const tasks = plan.tasks;
  const draft = side.v === 'new' ? side.draft : null;
  const open =
    side.v === 'task' ? tasks.find((t) => t.id === side.id) || null : null;
  const pane = useRef(null);
  const list = useRef(null);
  // A drag under way, and one just ended (the click after it isn't one).
  const dragging = useRef(false);
  const dragged = useRef(false);
  const live = useRef(null);
  live.current = { plan, side, groups, by };
  // An open task that's gone (deleted, here or elsewhere): the side shows
  // the list again.
  useEffect(() => {
    if (side.v === 'task' && !open) setSide({ v: 'none' });
  }, [side, open]);
  useEffect(() => {
    if (pane.current) pane.current.scrollTop = 0;
  }, [side.v, side.key]);
  // What the agent changed, lit, the first of it brought into view.
  useEffect(() => {
    if (!lit) return;
    const first = list.current?.querySelector(`.lv-lit`);
    first?.scrollIntoView?.({ block: 'nearest' });
    const t = setTimeout(() => setLit(null), 2400);
    return () => clearTimeout(t);
  }, [lit]);
  const openTask = (id) =>
    setSide((s) =>
      s.v === 'task' && s.id === id ? s : { v: 'task', id, key: id },
    );
  const newTask = (fields = {}) => {
    if (!editable) return;
    setSide({
      v: 'new',
      draft: { title: '', status: 'todo', ...fields },
      key: 'new-' + Date.now(),
    });
  };
  // A lane's own fields, for a task added under it (Add task).
  const fieldsOf = (g) =>
    Object.fromEntries(
      Object.entries(
        P.taskDrop({ id: '', title: 'x', status: 'todo' }, g, today, by) || {},
      ).filter(([, v]) => v !== undefined),
    );
  const patch = (t, p) =>
    'status' in p && Object.keys(p).length === 1
      ? setTo(t, p.status, statusNote(p.status, t.title), p.status === 'done')
      : change(P.patchTask(t.id, p), taskNoteOf(t.id, p));
  // A new task's fields, kept here till it has a title. It's added (its
  // id made from that title) once the title's typed, when it's left or
  // a moment after the last key, or as soon as another field is set; then
  // it stays open to go on editing.
  const draftTimer = useRef(0);
  const addDraft = () => {
    clearTimeout(draftTimer.current);
    const s = live.current.side;
    const task =
      s.v === 'new' &&
      String(s.draft.title || '').trim() &&
      P.readTask(s.draft);
    if (!task) return;
    const id = P.newTaskId(live.current.plan.tasks, task.title);
    change(
      (pl) => P.applyTaskChanges(pl, [{ op: 'add', id, task }]).plan,
      (pl) =>
        `Added “${clip(pl.tasks.find((t) => t.id === id)?.title || task.title, 60)}”`,
    );
    const next = { v: 'task', id, key: s.key };
    live.current.side = next;
    setSide(next);
  };
  const patchDraft = (p) => {
    const s = live.current.side;
    // Added a moment ago (its title left), before it's drawn as added.
    if (s.v === 'task')
      return change(P.patchTask(s.id, p), taskNoteOf(s.id, p));
    if (s.v !== 'new') return;
    const next = { ...s, draft: { ...s.draft, ...p } };
    live.current.side = next;
    setSide(next);
    clearTimeout(draftTimer.current);
    if (!String(next.draft.title || '').trim()) return;
    if (Object.keys(p).join() === 'title')
      draftTimer.current = setTimeout(addDraft, 1200);
    else addDraft();
  };
  useEffect(() => () => clearTimeout(draftTimer.current), []);
  const remove = (t) => {
    const ops = [{ op: 'remove', id: t.id }];
    const { applied } = P.applyTaskChanges(live.current.plan, ops);
    if (!applied.length) return;
    change(
      (pl) => P.applyTaskChanges(pl, ops).plan,
      `Deleted “${clip(t.title, 60)}”`,
      true,
    );
    setSide((s) => (s.v === 'task' && s.id === t.id ? { v: 'none' } : s));
    toast(`Deleted “${clip(t.title, 40)}”`, {
      action: {
        label: 'Undo',
        run: () =>
          change(
            (pl) => P.applyTaskChanges(pl, P.undoChanges(applied)).plan,
            `Brought back “${clip(t.title, 60)}”`,
            true,
          ),
      },
    });
  };
  // What dropping task `t` in lane `key` does: { g, p }, the lane and
  // its patch (none for a task ticked here, held where it was, going to
  // Done), or null where it means nothing, as the lane it's shown in.
  const target = (t, key) => {
    const { groups: gs, by: b } = live.current;
    const g = gs.find((x) => x.key === key);
    if (!g || g.tasks.some((x) => x.id === t.id)) return null;
    const p = P.taskDrop(t, g, today, b);
    return p || (key === 'done' && t.status === 'done') ? { g, p } : null;
  };
  const drop = (id, key) => {
    const t = live.current.plan.tasks.find((x) => x.id === id);
    const to = t && target(t, key);
    if (!to) return;
    unhold(id);
    const { g, p } = to;
    if (!p) return;
    const note =
      'status' in p && Object.keys(p).length === 1
        ? statusNote(p.status, t.title)
        : `Moved “${clip(t.title, 60)}” to ${g.label}`;
    change(P.patchTask(id, p), note);
  };
  /** Task `t` picked up by a pointer going down on it: dragged once it's
      moved a few pixels, dropped in the lane it's let go over. Held near
      an edge of the lanes, they scroll. Escape, or letting go where it
      means nothing, puts it back. */
  const startDrag = (pe, t) => {
    if (
      !editable ||
      pe.button !== 0 ||
      pe.target.closest('button, a, input, textarea')
    )
      return;
    const el = pe.currentTarget;
    const x0 = pe.clientX,
      y0 = pe.clientY;
    let on = false,
      over = null,
      px = x0,
      py = y0,
      raf = 0;
    const show = () =>
      setDrag({
        id: t.id,
        x: px,
        y: py,
        over,
        title: t.title,
        color: color(t.partner),
      });
    // Near an edge of the lanes (within EDGE px, or past it), they scroll
    // that way, faster the nearer.
    const EDGE = 56;
    const roll = () => {
      raf = 0;
      const box = list.current;
      if (!on || !box) return;
      const r = box.getBoundingClientRect();
      const by = (p, lo, hi) =>
        p < lo + EDGE
          ? -Math.min(EDGE, lo + EDGE - p)
          : p > hi - EDGE
            ? Math.min(EDGE, p - hi + EDGE)
            : 0;
      const dx = py >= r.top && py <= r.bottom ? by(px, r.left, r.right) : 0;
      const dy = px >= r.left && px <= r.right ? by(py, r.top, r.bottom) : 0;
      if (!dx && !dy) return;
      const was = [box.scrollLeft, box.scrollTop];
      box.scrollBy(Math.round(dx / 3), Math.round(dy / 3));
      if (box.scrollLeft === was[0] && box.scrollTop === was[1]) return;
      over = laneAt(px, py);
      show();
      raf = requestAnimationFrame(roll);
    };
    // The lane under the pointer, where dropping `t` means something.
    const laneAt = (x, y) => {
      const key = document
        .elementFromPoint(x, y)
        ?.closest('.lv-tasks.live .lv-lane[data-lane]')?.dataset.lane;
      const to = key && target(t, key);
      return to ? { key, words: dropWords(to.g, to.p, today) } : null;
    };
    const end = (to) => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', stop, true);
      window.removeEventListener('keydown', esc, true);
      el.removeEventListener('lostpointercapture', stop);
      cancelAnimationFrame(raf);
      if (!on) return;
      on = false;
      dragging.current = false;
      document.documentElement.classList.remove('lv-cal-grabbing');
      setDrag(null);
      setTimeout(() => (dragged.current = false));
      if (to) drop(t.id, to.key);
    };
    const stop = () => end(null);
    const move = (m) => {
      if (m.pointerId !== pe.pointerId) return;
      // Let go where it wasn't heard: dropped where it was.
      if (!(m.buttons & 1)) return end(on ? over : null);
      if (!on) {
        if (Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
        on = true;
        dragging.current = true;
        dragged.current = true;
        document.documentElement.classList.add('lv-cal-grabbing');
        // What the press began selecting of the row's words.
        window.getSelection()?.removeAllRanges();
      }
      px = m.clientX;
      py = m.clientY;
      over = laneAt(px, py);
      show();
      if (!raf) raf = requestAnimationFrame(roll);
    };
    const up = (u) =>
      u.pointerId === pe.pointerId &&
      end(on ? laneAt(u.clientX, u.clientY) : null);
    const esc = (k) => {
      if (k.key !== 'Escape' || !on) return;
      k.preventDefault();
      k.stopPropagation();
      stop();
    };
    try {
      el.setPointerCapture(pe.pointerId);
    } catch {
      // The pointer's gone already.
    }
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', stop, true);
    window.addEventListener('keydown', esc, true);
    el.addEventListener('lostpointercapture', stop);
  };
  // Escape closes the task open before the full view closes; Delete
  // deletes it. Not while typing, or with a menu open.
  const acts = useRef(null);
  acts.current = { remove };
  useEffect(() => {
    const key = (k) => {
      if (k.defaultPrevented || dragging.current) return;
      if (
        k.target.closest?.(
          'input, textarea, select, [contenteditable="true"]',
        ) ||
        document.querySelector('.menu.on')
      )
        return;
      const { side: s, plan: p } = live.current;
      if (k.key === 'Escape' && s.v !== 'none') setSide({ v: 'none' });
      else if (
        (k.key === 'Delete' || k.key === 'Backspace') &&
        editable &&
        s.v === 'task' &&
        p.tasks.some((t) => t.id === s.id)
      )
        acts.current.remove(p.tasks.find((t) => t.id === s.id));
      else return;
      k.preventDefault();
      k.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [editable]);
  // What the agent changed, lit; Done opened when it ticked something.
  const agentDid = (applied) => {
    setLit(new Set(applied.map((c) => c.id)));
    if (applied.some((c) => c.task?.status === 'done')) setOpenDone(true);
  };
  const statusMenu = (el, t) =>
    openMenu(
      el,
      [
        { h: 'Status' },
        { label: 'To do', v: 'todo', icon: 'square', on: t.status === 'todo' },
        {
          label: 'Waiting on them',
          v: 'waiting',
          icon: 'clock',
          on: t.status === 'waiting',
        },
        { label: 'Done', v: 'done', icon: 'check', on: t.status === 'done' },
      ],
      (v) => v !== t.status && setTo(t, v, statusNote(v, t.title)),
    );
  const pull = () => {
    const r = P.pullChecklists(plan, docs, today);
    if (!r.added && !r.ticked)
      return toast(
        `Nothing new in ${docs.length === 1 ? docs[0].name : `the ${docs.length} documents`}.`,
        { quiet: true },
      );
    change(
      (p) => P.pullChecklists(p, docs, today).plan,
      `Pulled from ${docs.length === 1 ? docs[0].name : `${docs.length} documents`}`,
      true,
    );
    toast(
      [
        r.added && `Added ${r.added === 1 ? '1 task' : `${r.added} tasks`}`,
        r.ticked && `ticked ${r.ticked}`,
      ]
        .filter(Boolean)
        .join(', ') + '.',
      { quiet: true },
    );
  };
  // The lane a new task will be in, where it's shown dashed.
  const draftLane = draft
    ? P.laneOf(P.readTask({ ...draft, title: 'x' }), today, by)
    : null;
  const row = (t) => {
    const lane = P.taskLane(t, today);
    return (
      <li
        key={t.id}
        data-task={t.id}
        tabIndex={0}
        className={
          'lv-task' +
          (t.status === 'done' ? ' done' : '') +
          (lane === 'overdue' ? ' late' : '') +
          (open?.id === t.id ? ' on' : '') +
          (lit?.has(t.id) ? ' lv-lit' : '') +
          (drag?.id === t.id ? ' lifted' : '')
        }
        style={{ '--pc': color(t.partner) || 'var(--fg-3)' }}
        // A row opens its task, and is dragged to another lane.
        onPointerDown={editable ? (p) => startDrag(p, t) : undefined}
        onClick={(x) =>
          !dragged.current && !x.target.closest('button') && openTask(t.id)
        }
        onKeyDown={(x) =>
          x.key === 'Enter' && x.target === x.currentTarget && openTask(t.id)
        }
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={t.status === 'done'}
          aria-label={t.title}
          className={'lv-task-box' + (t.status === 'waiting' ? ' waiting' : '')}
          disabled={!editable}
          data-tip={
            editable ? (t.status === 'done' ? 'Untick' : 'Tick') : undefined
          }
          onClick={() => tick(t)}
        >
          {t.status === 'done' && <Icon name="check" />}
        </button>
        <span className="lv-task-main">
          <span className="lv-task-t">{t.title}</span>
          <span className="lv-task-meta">
            {by === 'due' && (
              <Partner name={t.partner} color={color(t.partner)} />
            )}
            {t.due && (
              <span
                className={
                  'lv-plan-due' +
                  (lane === 'overdue'
                    ? ' late'
                    : lane === 'today'
                      ? ' now'
                      : '')
                }
              >
                {lane === 'overdue'
                  ? `Overdue · ${fmtDay(t.due, today)}`
                  : fmtDay(t.due, today)}
              </span>
            )}
            {by === 'partner' && t.status === 'waiting' && (
              <span className="lv-plan-tag">Waiting on them</span>
            )}
            {t.notes && <span className="lv-task-notes">{t.notes}</span>}
          </span>
        </span>
        <Source source={t.source} bridge={bridge} compact={board} />
        {editable && (
          <button
            type="button"
            className="icon-btn lv-task-more"
            aria-label="Status"
            data-tip="Status"
            onClick={(e) => statusMenu(e.currentTarget, t)}
          >
            <Icon name="dots" />
          </button>
        )}
      </li>
    );
  };
  const lane = (g) => {
    const closed = by === 'due' && g.key === 'done' && !openDone;
    const shown = closed ? [] : g.tasks;
    const here = draftLane === g.key;
    return (
      <section
        key={g.key}
        data-lane={g.key}
        className={
          'lv-lane' +
          (g.key === 'waiting' ? ' waiting' : '') +
          (drag?.over?.key === g.key ? ' lv-drop' : '')
        }
        style={g.partner ? { '--pc': color(g.label) } : undefined}
      >
        <div className={'lv-lane-h' + (g.key === 'overdue' ? ' late' : '')}>
          {g.partner && <Partner name={g.label} color={color(g.label)} dot />}
          <b>{g.label}</b>
          <small>{g.tasks.length}</small>
          {by === 'due' && g.key === 'done' && g.tasks.length > 0 && (
            <button
              type="button"
              className="lv-lane-open"
              onClick={() => setOpenDone(!openDone)}
            >
              {openDone ? 'Hide' : 'Show'}
            </button>
          )}
        </div>
        {(shown.length > 0 || here) && (
          <ul>
            {shown.map((t) => row(t))}
            {here && (
              <li className="lv-task draft">
                <span className="lv-task-box" />
                <span className="lv-task-main">
                  <span className="lv-task-t">
                    {draft.title.trim() || 'New task'}
                  </span>
                </span>
              </li>
            )}
          </ul>
        )}
        {editable && g.key !== 'done' && g.key !== 'overdue' && (
          <button
            type="button"
            className="lv-cal-addrow lv-tk-add"
            onClick={() => newTask(fieldsOf(g))}
          >
            <Icon name="plus" />
            Add task
          </button>
        )}
      </section>
    );
  };
  // The side: a task open (or being added), or the list at a glance.
  const groupNames = [
    ...new Set([
      ...(plan.groups || []),
      ...tasks.map((t) => t.group).filter(Boolean),
    ]),
  ];
  const body =
    open || draft ? (
      <TaskEditor
        key={side.key}
        task={open || draft}
        isNew={!open}
        editable={editable}
        today={today}
        where={
          open
            ? groups.find((g) => g.tasks.some((t) => t.id === open.id))?.label
            : 'New task'
        }
        partners={[...names.values()]}
        groups={groupNames}
        color={color}
        bridge={bridge}
        onClose={() => setSide({ v: 'none' })}
        onPatch={(p) => (open ? patch(open, p) : patchDraft(p))}
        onTitled={open ? undefined : addDraft}
        onDelete={() => open && remove(open)}
      />
    ) : (
      <TasksGlance
        plan={plan}
        today={today}
        color={color}
        editable={editable}
      />
    );
  return (
    <div className={'lv-plan lv-tasks live' + (board ? ' lv-tasks-board' : '')}>
      <div className="lv-plan-h">
        <Icon name="list-checks" />
        <b className="lv-ellipsis">{plan.title}</b>
        <small className="lv-ellipsis">
          {P.planSummary(plan, 'tasks', today)}
        </small>
        {saving && <span className="spin" aria-label="Saving" />}
        <span className="lv-plan-tools">
          {editable && (
            <button
              type="button"
              className="btn lv-cal-new"
              onClick={() => newTask()}
            >
              <Icon name="plus" />
              New task
            </button>
          )}
          {editable && docs.length > 0 && (
            <button
              type="button"
              className="btn lv-plan-pull"
              data-tip={`Adds the checklists in ${docs.map((d) => d.name).join(', ')}, and ticks what's ticked there (free)`}
              onClick={pull}
            >
              <Icon name="rotate-cw" />
              Pull follow-ups
            </button>
          )}
          <span className="seg" role="tablist" aria-label="Group by">
            {[
              ['due', 'Due'],
              ['partner', 'Partner'],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={by === v}
                aria-pressed={by === v}
                onClick={() => setBy(v)}
              >
                {l}
              </button>
            ))}
          </span>
          <span className="seg" role="tablist" aria-label="Layout">
            <button
              type="button"
              role="tab"
              aria-selected={!board}
              aria-pressed={!board}
              data-tip="List"
              aria-label="List"
              onClick={() => setBoard(false)}
            >
              <Icon name="list" />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={board}
              aria-pressed={board}
              data-tip="Board"
              aria-label="Board"
              onClick={() => setBoard(true)}
            >
              <Icon name="kanban" />
            </button>
          </span>
        </span>
      </div>
      <div className={'lv-tk-split' + (open || draft ? ' open' : '')}>
        {!tasks.length && !editable ? (
          <span className="lv-ph lv-plan-empty">No tasks yet</span>
        ) : (
          <div className="lv-plan-b" ref={list}>
            {groups.map(lane)}
          </div>
        )}
        <div className="lv-cal-side">
          <div className="lv-cal-agenda" ref={pane}>
            {body}
          </div>
          {bridge?.planEdit && (
            <PlanAgent
              kind="tasks"
              plan={plan}
              asset={asset}
              bridge={bridge}
              today={today}
              change={change}
              onDid={agentDid}
            />
          )}
        </div>
      </div>
      {drag &&
        createPortal(
          <div
            className="lv-cal-ghost"
            style={{
              left: drag.x,
              top: drag.y,
              '--pc': drag.color || 'var(--fg-3)',
            }}
            aria-hidden="true"
          >
            <i />
            <span className="lv-ellipsis">{drag.title}</span>
            {drag.over && <small>{drag.over.words}</small>}
          </div>,
          document.body,
        )}
    </div>
  );
}

/** The side of a task list's full view with no task open: how it stands,
    and each partner's open tasks. */
function TasksGlance({ plan, today, color, editable }) {
  const list = plan.tasks;
  const count = (s) => list.filter((t) => t.status === s).length;
  const late = list.filter((t) => P.taskLane(t, today) === 'overdue').length;
  const done = count('done');
  // Each partner's open tasks, most first.
  const who = [...P.partnerNames(list)]
    .map(([k, name]) => {
      const mine = list.filter(
        (t) => P.partnerKey(t.partner) === k && t.status !== 'done',
      );
      return {
        name,
        open: mine.length,
        late: mine.filter((t) => P.taskLane(t, today) === 'overdue').length,
      };
    })
    .filter((p) => p.open)
    .sort((a, b) => b.open - a.open || (a.name < b.name ? -1 : 1));
  return (
    <div className="lv-tk-glance">
      <div className="lv-cal-dayt">
        <b>{count('todo')} to do</b>
        <small>
          {[
            late && `${late} overdue`,
            count('waiting') && `${count('waiting')} waiting on them`,
            done && `${done} done`,
          ]
            .filter(Boolean)
            .join(' · ') || 'Nothing else'}
        </small>
      </div>
      {list.length > 0 && (
        <div
          className="lv-tk-bar"
          role="progressbar"
          aria-label="Done"
          aria-valuemin={0}
          aria-valuemax={list.length}
          aria-valuenow={done}
        >
          <i style={{ width: `${(done / list.length) * 100}%` }} />
        </div>
      )}
      {who.length > 0 && (
        <section className="lv-tk-who">
          <div className="lv-lane-h">
            <b>Open, by partner</b>
          </div>
          <ul>
            {who.map((p) => (
              <li key={p.name}>
                <Partner name={p.name} color={color(p.name)} />
                {p.late > 0 && (
                  <span className="lv-plan-due late">{p.late} overdue</span>
                )}
                <small>{p.open}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="lv-tk-hint">
        {editable
          ? 'Click a task to change it here, or drag it to another lane.'
          : 'Click a task to see it here.'}
      </p>
    </div>
  );
}

/** A task in the side of a task list's full view: its title, status, due
    date (a day or a month), partner, group, notes and where it came from,
    each changed where it is (`onPatch`) and saved as the list's changes
    are; only shown where the list is read only. `isNew`: one being added, kept
    once it has a title. `where`: the lane it's in. */
function TaskEditor({
  task,
  isNew,
  editable,
  today,
  where,
  partners,
  groups,
  color,
  bridge,
  onClose,
  onPatch,
  onTitled,
  onDelete,
}) {
  const list = useId();
  const glist = useId();
  const month = task.due?.length === 7;
  const ro = !editable;
  const field = (label, body) => (
    <>
      <span className="lv-cal-fl">{label}</span>
      <div className="lv-cal-fv">{body}</div>
    </>
  );
  const clear = (label, p) =>
    editable && (
      <button
        type="button"
        className="icon-btn lv-cal-x"
        aria-label={label}
        data-tip={label}
        onClick={() => onPatch(p)}
      >
        <Icon name="x" />
      </button>
    );
  return (
    <div
      className="lv-cal-ed"
      style={{ '--pc': color(task.partner) || 'var(--fg-3)' }}
    >
      <div className="lv-cal-sh">
        <span className={'lv-tk-where' + (where === 'Overdue' ? ' late' : '')}>
          {where}
        </span>
        <span className="sp" />
        {editable && !isNew && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Delete task"
            data-tip="Delete task"
            data-key="⌫"
            onClick={onDelete}
          >
            <Icon name="trash" />
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label="Close"
          data-tip="Close"
          data-key="Esc"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
      <EdText
        className="lv-cal-edt"
        multiline
        autoFocus={isNew}
        value={task.title}
        label="Title"
        placeholder={isNew ? 'New task' : 'Title'}
        readOnly={ro}
        // A task keeps a title: emptied, it waits for the new one.
        commit={(v) =>
          isNew ? onPatch({ title: v }) : v.trim() && onPatch({ title: v })
        }
        onEnter={(el) => el.blur()}
        // A new task is added once its title's left.
        onLeave={onTitled}
      />
      {isNew && (
        <small className="lv-cal-hint">
          Type what to do, then ↵ to add it.
        </small>
      )}
      <div className="lv-cal-fs">
        {field(
          'Status',
          <span className="seg lv-cal-seg" role="group" aria-label="Status">
            {[
              ['todo', 'To do'],
              ['waiting', 'Waiting on them'],
              ['done', 'Done'],
            ].map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={task.status === v}
                disabled={ro}
                onClick={() => v !== task.status && onPatch({ status: v })}
              >
                {l}
              </button>
            ))}
          </span>,
        )}
        {field(
          'Due',
          <>
            {editable && (
              <span
                className="seg lv-cal-seg"
                role="group"
                aria-label="A day or a month"
              >
                <button
                  type="button"
                  aria-pressed={!month}
                  onClick={() => month && onPatch({ due: `${task.due}-01` })}
                >
                  Day
                </button>
                <button
                  type="button"
                  aria-pressed={month}
                  onClick={() =>
                    !month && onPatch({ due: (task.due || today).slice(0, 7) })
                  }
                >
                  Month
                </button>
              </span>
            )}
            <input
              type={month ? 'month' : 'date'}
              className="lv-cal-in"
              aria-label={month ? 'Due month' : 'Due day'}
              value={task.due || ''}
              disabled={ro}
              onChange={(x) => onPatch({ due: x.target.value || undefined })}
            />
            {task.due && clear('No due date', { due: undefined })}
          </>,
        )}
        {field(
          'Partner',
          <span className="lv-cal-partner">
            <i />
            <EdText
              className="lv-cal-in"
              value={task.partner || ''}
              label="Partner"
              placeholder={ro ? 'None' : 'Brand, client or project'}
              readOnly={ro}
              list={list}
              commit={(v) => onPatch({ partner: v })}
              onEnter={(el) => el.blur()}
            />
            <datalist id={list}>
              {partners.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </span>,
        )}
        {field(
          'Group',
          <>
            <EdText
              className="lv-cal-in lv-tk-group"
              value={task.group || ''}
              label="Group"
              placeholder={ro ? 'None' : 'Where it goes with no due date'}
              readOnly={ro}
              list={glist}
              commit={(v) => onPatch({ group: v })}
              onEnter={(el) => el.blur()}
            />
            <datalist id={glist}>
              {groups.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </>,
        )}
        {field(
          'Notes',
          <EdText
            className="lv-cal-in lv-cal-notes"
            multiline
            value={task.notes || ''}
            label="Notes"
            placeholder={ro ? 'None' : 'What to know'}
            readOnly={ro}
            commit={(v) => onPatch({ notes: v })}
          />,
        )}
        {task.source &&
          field('From', <Source source={task.source} bridge={bridge} />)}
      </div>
    </div>
  );
}

/* ---------- Kanban boards ---------- */

// The card a tile's click opens in the full view, by its board's file.
const opening = { asset: null, card: null };
// A tile's "+ N more" under a column's cards is this high (workspace.css
// .lv-kb-more), and a column at least this wide.
const MORE_H = 22;
const TILE_COL_W = 76;

function KanbanView(props) {
  return props.interactive ? (
    <KanbanFull {...props} />
  ) : (
    <KanbanTile {...props} />
  );
}

/** What moving card `id` to `column` (before `before`) is called in its
    version's note. */
const moveNote = (plan, id, column) => {
  const c = plan.cards.find((x) => x.id === id);
  const to = plan.columns.find((x) => x.id === column);
  if (!c || !to) return 'Moved a card';
  return c.column === column
    ? `Moved “${clip(c.title, 60)}” in ${to.name}`
    : `Moved “${clip(c.title, 60)}” to ${to.name}`;
};
/** Moves card `id` to `column` before `before` as a change, unless it's
    there already. */
const moveTo = (plan, change, id, column, before) => {
  const was = P.cardPlace(plan, id);
  if (!was || (was.column === column && was.before === before) || before === id)
    return;
  change(P.moveCard(id, column, before), moveNote(plan, id, column));
};

/** Cards picked up and dropped on board `root` (its element): a card a
    pointer goes down on is dragged once it's moved a few pixels, its
    place left open where it would land (`drag.at`, { column, before }),
    and let go there, `onDrop(id, column, before)`. Under the pointer, the
    card as it shows (at the canvas's zoom). Held near an edge of what
    `scrollers()` gives (the full view's board, a column's cards), they
    scroll. Escape, or letting go outside a column, puts it back; let go
    where it was pressed, it's a tap (`onTap(card)`: the click goes to the
    board, which holds the pointer). Returns { drag, start(pointerEvent,
    card, color), dragged }: `dragged` is true for the click that ends a
    drag or a tap. */
function useCardDrag({ root, editable, onDrop, onTap, scrollers }) {
  const [drag, setDrag] = useState(null);
  const dragged = useRef(false);
  const live = useRef(null);
  live.current = { onDrop, onTap, scrollers };
  const start = (pe, card, color) => {
    if (
      !editable ||
      pe.button !== 0 ||
      pe.target.closest('button, a, input, textarea')
    )
      return;
    // On a tile, not the node's own drag.
    pe.stopPropagation();
    const el = pe.currentTarget;
    // The pointer's held by the board, not the card: the card moves in
    // the page as its place opens elsewhere (React moves it, not the gap),
    // which would let the pointer go.
    const host = root.current || el;
    const r = el.getBoundingClientRect();
    const scale = el.offsetWidth ? r.width / el.offsetWidth : 1;
    const x0 = pe.clientX,
      y0 = pe.clientY;
    const base = {
      id: card.id,
      title: card.title,
      card,
      color,
      w: el.offsetWidth,
      h: el.offsetHeight,
      scale,
      ox: (x0 - r.left) / scale,
      oy: (y0 - r.top) / scale,
    };
    let on = false,
      at = null,
      px = x0,
      py = y0,
      raf = 0;
    const show = () => setDrag({ ...base, x: px, y: py, at });
    // Where letting go at (x, y) puts it: the column under the pointer, and
    // the card it goes before (the first hidden one when it's past those
    // shown on a tile).
    const placeAt = (x, y) => {
      const col = document.elementFromPoint(x, y)?.closest('[data-kb-col]');
      if (!col || col.closest('.lv-kanban') !== root.current) return null;
      const list = col.querySelector('[data-kb-list]');
      let before = list?.dataset.kbNext || null;
      for (const c of col.querySelectorAll('[data-kb-card]')) {
        if (c.dataset.kbCard === card.id) continue;
        const b = c.getBoundingClientRect();
        if (y < b.top + b.height / 2) {
          before = c.dataset.kbCard;
          break;
        }
      }
      return { column: col.dataset.kbCol, before };
    };
    const EDGE = 48;
    const roll = () => {
      raf = 0;
      if (!on) return;
      let moved = false;
      for (const box of live.current.scrollers?.() || []) {
        if (!box) continue;
        const b = box.getBoundingClientRect();
        if (px < b.left || px > b.right || py < b.top || py > b.bottom)
          continue;
        const by = (p, lo, hi) =>
          p < lo + EDGE
            ? -Math.min(EDGE, lo + EDGE - p)
            : p > hi - EDGE
              ? Math.min(EDGE, p - hi + EDGE)
              : 0;
        const was = [box.scrollLeft, box.scrollTop];
        box.scrollBy(
          Math.round(by(px, b.left, b.right) / 3),
          Math.round(by(py, b.top, b.bottom) / 3),
        );
        if (box.scrollLeft !== was[0] || box.scrollTop !== was[1]) moved = true;
      }
      if (!moved) return;
      at = placeAt(px, py);
      show();
      raf = requestAnimationFrame(roll);
    };
    const end = (drop) => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', stop, true);
      window.removeEventListener('keydown', esc, true);
      host.removeEventListener('lostpointercapture', stop);
      cancelAnimationFrame(raf);
      if (!on) return;
      on = false;
      document.documentElement.classList.remove('lv-cal-grabbing');
      setDrag(null);
      setTimeout(() => (dragged.current = false));
      if (drop) live.current.onDrop(card.id, drop.column, drop.before);
    };
    const stop = () => end(null);
    const move = (m) => {
      if (m.pointerId !== pe.pointerId) return;
      // Let go where it wasn't heard: dropped where it was.
      if (!(m.buttons & 1)) return end(on ? at : null);
      if (!on) {
        if (Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
        on = true;
        dragged.current = true;
        document.documentElement.classList.add('lv-cal-grabbing');
        window.getSelection()?.removeAllRanges();
      }
      px = m.clientX;
      py = m.clientY;
      at = placeAt(px, py);
      show();
      if (!raf) raf = requestAnimationFrame(roll);
    };
    const up = (u) => {
      if (u.pointerId !== pe.pointerId) return;
      if (on) return end(placeAt(u.clientX, u.clientY));
      end(null);
      dragged.current = true;
      setTimeout(() => (dragged.current = false));
      live.current.onTap?.(card);
    };
    const esc = (k) => {
      if (k.key !== 'Escape' || !on) return;
      k.preventDefault();
      k.stopPropagation();
      stop();
    };
    try {
      host.setPointerCapture(pe.pointerId);
    } catch {
      // The pointer's gone already.
    }
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', stop, true);
    window.addEventListener('keydown', esc, true);
    host.addEventListener('lostpointercapture', stop);
  };
  return { drag, start, dragged };
}

/** What a card shows: its title, its partner and when it's due. */
function CardBody({ c, late, today, color, full = false, bridge = null }) {
  return (
    <>
      <span className="lv-kb-t">{c.title}</span>
      {(c.partner || c.due || (full && (c.notes || c.source))) && (
        <span className="lv-kb-meta">
          <Partner name={c.partner} color={color(c.partner)} />
          {c.due && (
            <span
              className={
                'lv-plan-due' + (late ? ' late' : c.due === today ? ' now' : '')
              }
            >
              {late && full
                ? `Overdue · ${fmtDay(c.due, today)}`
                : fmtDay(c.due, today)}
            </span>
          )}
          {full && c.notes && (
            <Icon name="pilcrow" className="lv-kb-has" aria-label="Has notes" />
          )}
          {full && <Source source={c.source} bridge={bridge} compact />}
        </span>
      )}
    </>
  );
}

/** The card being dragged, under the pointer, as it shows where it was
    picked up (at the canvas's zoom on a tile). */
function CardGhost({ drag, plan, today, full }) {
  return createPortal(
    <div
      className={'lv-kb-card lv-kb-ghost' + (full ? ' full' : '')}
      style={{
        left: drag.x - drag.ox,
        top: drag.y - drag.oy,
        width: drag.w,
        '--pc': drag.color || 'var(--line-3)',
        transform: `scale(${drag.scale}) rotate(-2deg)`,
        transformOrigin: `${drag.ox}px ${drag.oy}px`,
      }}
      aria-hidden="true"
    >
      <CardBody
        c={drag.card}
        late={P.cardLate(plan, drag.card, today)}
        today={today}
        color={() => drag.color}
        full={full}
      />
    </div>,
    document.body,
  );
}

/** Whether Escape was pressed in the field `ref` is on (a ref, true from
    then): heard before anything else, as the full view takes Escape in a
    field to leave it, so what's typed isn't kept. */
function useEscape(ref) {
  const hit = useRef(false);
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape' && ref.current && e.target === ref.current)
        hit.current = true;
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [ref]);
  return hit;
}

/** A card's title typed in at the foot of a column, added on ↵ (the box
    stays for the next one); Escape, or leaving it empty, closes it. */
function CardDraft({
  onAdd,
  onClose,
  placeholder = 'Card title',
  full = false,
}) {
  const [text, setText] = useState('');
  const ref = useRef(null);
  const dropped = useEscape(ref);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }, [text]);
  const add = () => {
    const t = text.trim();
    if (!t) return false;
    onAdd(t);
    setText('');
    return true;
  };
  return (
    <div className={'lv-kb-draft' + (full ? ' full' : '')} {...own}>
      <textarea
        ref={ref}
        rows={1}
        autoFocus
        value={text}
        maxLength={400}
        aria-label="New card"
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (!dropped.current) add();
          onClose();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            add();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setText('');
            onClose();
          }
        }}
      />
      {full && <small>↵ to add, Esc to close</small>}
    </div>
  );
}

/** A column's cards as drawn while one's dragged: `list` (the dragged one
    kept, hidden, as the pointer is held on it), with the place it would
    land open (`at`, its column and the card it goes before) as a gap as
    tall as it. */
function cardRows(list, colId, drag, row) {
  const gap =
    drag?.at?.column === colId ? (
      <li
        key="~gap"
        className="lv-kb-gap"
        style={{ height: drag.h }}
        aria-hidden="true"
      />
    ) : null;
  const out = [];
  let placed = !gap;
  for (const c of list) {
    if (!placed && c.id === drag.at.before) {
      out.push(gap);
      placed = true;
    }
    out.push(row(c));
  }
  if (!placed) out.push(gap);
  return out;
}

/** A card added to column `col` with `title`, as a change: its id made
    from its title. Returns the id. */
const addCardTo = (plan, change, col, title, fields) => {
  const id = P.newCardId(plan.cards, title);
  change(P.addCard(id, col.id, title, fields), `Added “${clip(title, 60)}”`);
  return id;
};

/** A Kanban board on its canvas tile: its columns side by side, as many
    cards in each as fit, each dragged to another column or another place
    in its own there and then; a card's click opens it in the full view,
    and a column's + adds one. */
function KanbanTile({ plan, change, saving, today, bridge, asset, fixed }) {
  const { color } = usePartners(plan.cards, plan.partners);
  const editable = !!bridge?.save && !fixed;
  const root = useRef(null);
  const [adding, setAdding] = useState(null);
  const live = useRef(plan);
  live.current = plan;
  const { drag, start, dragged } = useCardDrag({
    root,
    editable,
    onDrop: (id, column, before) =>
      moveTo(live.current, change, id, column, before),
    onTap: (c) => open(c, true),
  });
  // Its size, as it changes (a tile in the inspector is smaller).
  const [size, setSize] = useState('');
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize(`${el.clientWidth}x${el.clientHeight}`),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = +size.split('x')[0] || 0;
  // The columns that fit, at least TILE_COL_W wide; the rest wait for the
  // full view.
  const fits = width
    ? Math.max(1, Math.floor((width - 12) / (TILE_COL_W + 6)))
    : plan.columns.length;
  const cols =
    plan.columns.length > fits
      ? plan.columns.slice(0, Math.max(1, fits - 1))
      : plan.columns;
  const more = plan.columns.length - cols.length;
  // As many cards in each column as fit: all drawn, measured, then the
  // ones that don't fit left out for "+ N more".
  const sig = [
    size,
    adding,
    drag && `${drag.id}>${drag.at?.column}:${drag.at?.before}`,
    ...plan.cards.map(
      (c) =>
        `${c.id}:${c.column}:${c.title.length}:${c.partner || ''}:${c.due || ''}`,
    ),
  ].join('|');
  const [fit, setFit] = useState(null);
  const counts = fit?.sig === sig ? fit.counts : null;
  useLayoutEffect(() => {
    if (fit?.sig === sig || !root.current) return;
    const out = {};
    for (const ul of root.current.querySelectorAll('[data-kb-list]')) {
      // Not the card being dragged, hidden where it was.
      const items = [...ul.children].filter((li) =>
        li.matches('[data-kb-card]:not(.lifted), .lv-kb-gap'),
      );
      const room = ul.clientHeight;
      // Cut short only when its cards run past it (not by a rounded pixel).
      if (!items.length || ul.scrollHeight <= room + 1) continue;
      let k = 0;
      for (const li of items) {
        if (li.offsetTop + li.offsetHeight > room - MORE_H) break;
        if (li.dataset.kbCard) k++;
      }
      out[ul.dataset.kbList] = k;
    }
    setFit({ sig, counts: out });
  });
  const open = (c, tap = false) => {
    if ((!tap && dragged.current) || !bridge?.full) return;
    opening.asset = asset.id;
    opening.card = c.id;
    bridge.full(asset);
  };
  const card = (c) => {
    const late = P.cardLate(plan, c, today);
    return (
      <li
        key={c.id}
        data-kb-card={c.id}
        className={
          'lv-kb-card' +
          (late ? ' late' : '') +
          (drag?.id === c.id ? ' lifted' : '')
        }
        style={{ '--pc': color(c.partner) || 'var(--line-3)' }}
        onPointerDown={
          editable ? (p) => start(p, c, color(c.partner)) : undefined
        }
        onDoubleClick={fixed ? undefined : (e) => e.stopPropagation()}
        onClick={fixed ? undefined : (e) => (e.stopPropagation(), open(c))}
      >
        <CardBody c={c} late={late} today={today} color={color} />
      </li>
    );
  };
  return (
    <div ref={root} className="lv-plan lv-kanban">
      <div className="lv-plan-h">
        <Icon name="kanban" />
        <b className="lv-ellipsis">{plan.title}</b>
        <small className="lv-ellipsis">
          {P.planSummary(plan, 'kanban', today)}
        </small>
        {saving && <span className="spin" aria-label="Saving" />}
      </div>
      <div className="lv-kb-cols">
        {cols.map((col) => {
          const list = P.cardsIn(plan, col.id);
          const shown = list.filter((c) => c.id !== drag?.id);
          const k = counts?.[col.id] ?? shown.length;
          const visible = shown.slice(0, k);
          const hidden = shown.length - visible.length;
          const keep = new Set([...visible.map((c) => c.id), drag?.id]);
          return (
            <section
              key={col.id}
              data-kb-col={col.id}
              className={'lv-kb-col' + (col.done ? ' done' : '')}
            >
              <div className="lv-kb-ch">
                <b className="lv-ellipsis">{col.name}</b>
                <small>{list.length}</small>
                {editable && (
                  <button
                    type="button"
                    className="icon-btn lv-kb-plus"
                    aria-label={`Add a card to ${col.name}`}
                    data-tip="Add card"
                    {...own}
                    onClick={(e) => (e.stopPropagation(), setAdding(col.id))}
                  >
                    <Icon name="plus" />
                  </button>
                )}
              </div>
              <ul
                data-kb-list={col.id}
                data-kb-next={hidden > 0 ? shown[visible.length].id : undefined}
              >
                {/* An empty column says how to fill it (its + shows only on hover). */}
                {editable &&
                  !list.length &&
                  adding !== col.id &&
                  drag?.at?.column !== col.id && (
                    <li className="lv-kb-empty">
                      <button
                        type="button"
                        {...own}
                        onClick={(e) => (
                          e.stopPropagation(),
                          setAdding(col.id)
                        )}
                      >
                        <Icon name="plus" />
                        Add card
                      </button>
                    </li>
                  )}
                {cardRows(
                  list.filter((c) => keep.has(c.id)),
                  col.id,
                  drag && drag.at?.before && !keep.has(drag.at.before)
                    ? { ...drag, at: { ...drag.at, before: null } }
                    : drag,
                  card,
                )}
              </ul>
              {hidden > 0 &&
                (fixed ? (
                  <span className="lv-kb-more">+ {hidden} more</span>
                ) : (
                  <button
                    type="button"
                    className="lv-kb-more"
                    {...own}
                    onClick={(e) => (
                      e.stopPropagation(),
                      bridge?.full?.(asset)
                    )}
                  >
                    + {hidden} more
                  </button>
                ))}
              {adding === col.id && (
                <CardDraft
                  onAdd={(t) => addCardTo(live.current, change, col, t)}
                  onClose={() => setAdding(null)}
                />
              )}
            </section>
          );
        })}
        {more > 0 &&
          (fixed ? (
            <span className="lv-kb-rest">+{more}</span>
          ) : (
            <button
              type="button"
              className="lv-kb-rest"
              data-tip={`${more} more ${more === 1 ? 'column' : 'columns'}`}
              {...own}
              onClick={(e) => (e.stopPropagation(), bridge?.full?.(asset))}
            >
              +{more}
            </button>
          ))}
      </div>
      {drag && <CardGhost drag={drag} plan={plan} today={today} />}
    </div>
  );
}

/** A Kanban board in the full view, to work in: its columns of cards
    beside a side panel (the board at a glance, or a card open to edit)
    with the agent at its foot. A card is dragged to another column or
    another place in its own; Add card at a column's foot adds one there,
    Add column another column, and a column's menu renames, moves, marks
    or deletes it. Each change shows at once and is saved as a new
    version; the agent's come with Undo. */
function KanbanFull({
  plan,
  change,
  saving,
  today,
  bridge,
  asset,
  openMenu,
  toast,
}) {
  const { color, names } = usePartners(plan.cards, plan.partners);
  const editable = !!bridge?.save;
  // What the side shows: the board at a glance, or a card open ({ v:
  // 'card', id }), the one a tile's click asked for at first.
  const [side, setSide] = useState(() => {
    const want = opening.asset === asset.id ? opening.card : null;
    opening.asset = opening.card = null;
    return want ? { v: 'card', id: want } : { v: 'none' };
  });
  const [adding, setAdding] = useState(null);
  const [newCol, setNewCol] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [naming, setNaming] = useState(false);
  const [lit, setLit] = useState(null);
  const root = useRef(null);
  const board = useRef(null);
  const pane = useRef(null);
  const live = useRef(null);
  live.current = { plan, side };
  const open =
    side.v === 'card' ? plan.cards.find((c) => c.id === side.id) || null : null;
  const { drag, start, dragged } = useCardDrag({
    root,
    editable,
    onDrop: (id, column, before) =>
      moveTo(live.current.plan, change, id, column, before),
    onTap: (c) => setSide({ v: 'card', id: c.id }),
    scrollers: () => [
      board.current,
      ...(board.current
        ? board.current.querySelectorAll('[data-kb-list]')
        : []),
    ],
  });
  // An open card that's gone (deleted, here or elsewhere): the side shows
  // the board again.
  useEffect(() => {
    if (side.v === 'card' && !open) setSide({ v: 'none' });
  }, [side, open]);
  useEffect(() => {
    if (pane.current) pane.current.scrollTop = 0;
  }, [side.v, side.id]);
  // The card opened from its tile, brought into view.
  useEffect(() => {
    if (side.v === 'card')
      root.current
        ?.querySelector(`[data-kb-card="${CSS.escape(side.id)}"]`)
        ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What the agent changed, lit, the first of it brought into view.
  useEffect(() => {
    if (!lit) return;
    root.current
      ?.querySelector('.lv-kb-card.lv-lit')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const t = setTimeout(() => setLit(null), 2400);
    return () => clearTimeout(t);
  }, [lit]);
  const remove = (c) => {
    const ops = [{ op: 'remove', id: c.id }];
    const { applied } = P.applyCardChanges(live.current.plan, ops);
    if (!applied.length) return;
    change(
      (pl) => P.applyCardChanges(pl, ops).plan,
      `Deleted “${clip(c.title, 60)}”`,
      true,
    );
    setSide((s) => (s.v === 'card' && s.id === c.id ? { v: 'none' } : s));
    toast(`Deleted “${clip(c.title, 40)}”`, {
      action: {
        label: 'Undo',
        run: () =>
          change(
            (pl) => P.applyCardChanges(pl, P.undoChanges(applied)).plan,
            `Brought back “${clip(c.title, 60)}”`,
            true,
          ),
      },
    });
  };
  // A card given another column goes to its end, as a drag drops it.
  const patch = (c, p) =>
    change(
      'column' in p && p.column !== c.column
        ? (pl) => P.moveCard(c.id, p.column)(P.patchCard(c.id, p)(pl))
        : P.patchCard(c.id, p),
      (pl) => {
        const name = pl.cards.find((x) => x.id === c.id)?.title || c.title;
        return 'column' in p && Object.keys(p).length === 1
          ? moveNote(
              {
                ...pl,
                cards: pl.cards.map((x) =>
                  x.id === c.id ? { ...x, column: c.column } : x,
                ),
              },
              c.id,
              p.column,
            )
          : `Edited “${clip(name, 60)}”`;
      },
    );
  // A column's changes.
  const addColumn = (name) => {
    const id = P.newColumnId(live.current.plan.columns, name);
    change(P.addColumn(id, name), `Added the column “${clip(name, 40)}”`);
  };
  const dropColumn = (col) => {
    const r = P.removeColumn(live.current.plan, col.id);
    if (!r) return toast('A board keeps one column at least.', { quiet: true });
    const n = P.cardsIn(live.current.plan, col.id).length;
    change(
      r.fn,
      `Deleted the column “${clip(col.name, 40)}”${n ? ` and its ${n === 1 ? 'card' : `${n} cards`}` : ''}`,
      true,
    );
    toast(
      `Deleted ${col.name}${n ? ` and its ${n === 1 ? 'card' : `${n} cards`}` : ''}`,
      {
        action: {
          label: 'Undo',
          run: () =>
            change(
              r.undo,
              `Brought back the column “${clip(col.name, 40)}”`,
              true,
            ),
        },
      },
    );
  };
  const columnMenu = (el, col, i) =>
    openMenu(
      el,
      [
        { h: col.name },
        { v: 'rename', label: 'Rename', icon: 'pencil' },
        { v: 'left', label: 'Move left', icon: 'chev-l', disabled: i === 0 },
        {
          v: 'right',
          label: 'Move right',
          icon: 'chev-r',
          disabled: i === plan.columns.length - 1,
        },
        {
          v: 'done',
          label: 'Finished cards go here',
          sub: 'Nothing in it is overdue',
          icon: 'check',
          on: !!col.done,
        },
        { sep: 1 },
        {
          v: 'delete',
          label: 'Delete column',
          icon: 'trash',
          disabled: plan.columns.length < 2,
        },
      ],
      (v) => {
        if (v === 'rename') setRenaming(col.id);
        if (v === 'left' || v === 'right')
          change(
            P.shiftColumn(col.id, v === 'left' ? -1 : 1),
            `Moved the column “${clip(col.name, 40)}” ${v}`,
          );
        if (v === 'done')
          change(
            P.markDone(col.id, !col.done),
            col.done
              ? `“${clip(col.name, 40)}” isn’t where finished cards go`
              : `Finished cards go to “${clip(col.name, 40)}”`,
          );
        if (v === 'delete') dropColumn(col);
      },
    );
  // Escape closes the card open before the full view closes; Delete
  // deletes it. Not while typing, or with a menu open.
  const acts = useRef(null);
  acts.current = { remove };
  useEffect(() => {
    const key = (k) => {
      if (
        k.defaultPrevented ||
        document.documentElement.classList.contains('lv-cal-grabbing')
      )
        return;
      if (
        k.target.closest?.(
          'input, textarea, select, [contenteditable="true"]',
        ) ||
        document.querySelector('.menu.on')
      )
        return;
      const { side: s, plan: p } = live.current;
      const c = s.v === 'card' && p.cards.find((x) => x.id === s.id);
      if (k.key === 'Escape' && s.v !== 'none') setSide({ v: 'none' });
      else if ((k.key === 'Delete' || k.key === 'Backspace') && editable && c)
        acts.current.remove(c);
      else return;
      k.preventDefault();
      k.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [editable]);
  const card = (c) => {
    const late = P.cardLate(plan, c, today);
    return (
      <li
        key={c.id}
        data-kb-card={c.id}
        tabIndex={0}
        className={
          'lv-kb-card full' +
          (late ? ' late' : '') +
          (open?.id === c.id ? ' on' : '') +
          (lit?.has(c.id) ? ' lv-lit' : '') +
          (drag?.id === c.id ? ' lifted' : '')
        }
        style={{ '--pc': color(c.partner) || 'var(--line-3)' }}
        onPointerDown={
          editable ? (p) => start(p, c, color(c.partner)) : undefined
        }
        onClick={(x) =>
          !dragged.current &&
          !x.target.closest('button') &&
          setSide({ v: 'card', id: c.id })
        }
        onKeyDown={(x) =>
          x.key === 'Enter' &&
          x.target === x.currentTarget &&
          setSide({ v: 'card', id: c.id })
        }
      >
        <CardBody
          c={c}
          late={late}
          today={today}
          color={color}
          full
          bridge={bridge}
        />
      </li>
    );
  };
  const body = open ? (
    <CardEditor
      key={open.id}
      card={open}
      plan={plan}
      editable={editable}
      today={today}
      partners={[...names.values()]}
      color={color}
      bridge={bridge}
      onClose={() => setSide({ v: 'none' })}
      onPatch={(p) => patch(open, p)}
      onDelete={() => remove(open)}
    />
  ) : (
    <KanbanGlance plan={plan} today={today} color={color} editable={editable} />
  );
  return (
    <div ref={root} className="lv-plan lv-kanban live">
      <div className="lv-plan-h">
        <Icon name="kanban" />
        {/* The board's name, double-clicked to rename it. */}
        {naming ? (
          <ColumnName
            value={plan.title}
            label="Board name"
            onDone={(name) => {
              setNaming(false);
              const to = name.slice(0, 120);
              if (to && to !== plan.title)
                change(
                  (pl) => ({ ...pl, title: to }),
                  `Renamed the board to “${clip(to, 40)}”`,
                );
            }}
          />
        ) : (
          <b
            className="lv-ellipsis"
            onDoubleClick={() => editable && setNaming(true)}
          >
            {plan.title}
          </b>
        )}
        <small className="lv-ellipsis">
          {P.planSummary(plan, 'kanban', today)}
        </small>
        {saving && <span className="spin" aria-label="Saving" />}
        {editable && (
          <span className="lv-plan-tools">
            <button
              type="button"
              className="btn lv-cal-new"
              onClick={() => setAdding(plan.columns[0]?.id || null)}
            >
              <Icon name="plus" />
              New card
            </button>
          </span>
        )}
      </div>
      <div className={'lv-tk-split lv-kb-split' + (open ? ' open' : '')}>
        <div className="lv-plan-b lv-kb-board" ref={board}>
          {plan.columns.map((col, i) => {
            const list = P.cardsIn(plan, col.id);
            return (
              <section
                key={col.id}
                data-kb-col={col.id}
                className={
                  'lv-kb-col' +
                  (col.done ? ' done' : '') +
                  (drag?.at?.column === col.id ? ' lv-drop' : '')
                }
              >
                <div className="lv-kb-ch">
                  {renaming === col.id ? (
                    <ColumnName
                      value={col.name}
                      onDone={(name) => {
                        setRenaming(null);
                        if (name && name !== col.name)
                          change(
                            P.renameColumn(col.id, name),
                            `Renamed the column “${clip(col.name, 40)}” to “${clip(name, 40)}”`,
                          );
                      }}
                    />
                  ) : (
                    <b
                      className="lv-ellipsis"
                      onDoubleClick={() => editable && setRenaming(col.id)}
                    >
                      {col.name}
                    </b>
                  )}
                  <small>{list.length}</small>
                  {col.done && (
                    <Icon
                      name="check"
                      className="lv-kb-fin"
                      aria-label="Finished cards go here"
                    />
                  )}
                  {editable && (
                    <button
                      type="button"
                      className="icon-btn lv-kb-colmore"
                      aria-label={`${col.name} options`}
                      data-tip="Column"
                      onClick={(e) => columnMenu(e.currentTarget, col, i)}
                    >
                      <Icon name="dots" />
                    </button>
                  )}
                </div>
                <ul data-kb-list={col.id}>
                  {cardRows(list, col.id, drag, card)}
                </ul>
                {editable &&
                  (adding === col.id ? (
                    <CardDraft
                      full
                      onAdd={(t) =>
                        addCardTo(live.current.plan, change, col, t)
                      }
                      onClose={() => setAdding(null)}
                    />
                  ) : (
                    <button
                      type="button"
                      className="lv-cal-addrow lv-kb-add"
                      onClick={() => setAdding(col.id)}
                    >
                      <Icon name="plus" />
                      Add card
                    </button>
                  ))}
              </section>
            );
          })}
          {editable &&
            (newCol ? (
              <div className="lv-kb-col lv-kb-newcol">
                <ColumnName
                  value=""
                  placeholder="Column name"
                  onDone={(name, again) => {
                    if (name) addColumn(name);
                    if (!again) setNewCol(false);
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                className="lv-kb-addcol"
                onClick={() => setNewCol(true)}
              >
                <Icon name="plus" />
                Add column
              </button>
            ))}
        </div>
        <div className="lv-cal-side">
          <div className="lv-cal-agenda" ref={pane}>
            {body}
          </div>
          {bridge?.planEdit && (
            <PlanAgent
              kind="kanban"
              plan={plan}
              asset={asset}
              bridge={bridge}
              today={today}
              change={change}
              onDid={(applied) =>
                setLit(
                  new Set(
                    applied.filter((c) => c.op !== 'columns').map((c) => c.id),
                  ),
                )
              }
            />
          )}
        </div>
      </div>
      {drag && <CardGhost drag={drag} plan={plan} today={today} full />}
    </div>
  );
}

/** A column's name (or the board's, `label`) being typed: kept on ↵ or
    leaving it, dropped on Escape. `onDone(name, again)`: `again` when ↵
    asks for another. */
function ColumnName({
  value,
  placeholder = 'Name',
  label = 'Column name',
  onDone,
}) {
  const [text, setText] = useState(value);
  const done = useRef(false);
  const ref = useRef(null);
  const dropped = useEscape(ref);
  const finish = (again = false) => {
    if (done.current) return;
    // Escape: the full view leaves the field before its keys reach it.
    if (dropped.current) {
      done.current = true;
      return onDone('', false);
    }
    const name = text.trim();
    if (again && name) {
      onDone(name, true);
      setText('');
      return;
    }
    done.current = true;
    onDone(name, false);
  };
  return (
    <input
      ref={ref}
      className="lv-kb-name"
      autoFocus
      value={text}
      maxLength={60}
      aria-label={label}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          finish(!value);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          done.current = true;
          onDone('', false);
        }
      }}
    />
  );
}

/** The side of a board's full view with no card open: how many cards
    each column holds, what's overdue, and each partner's open cards. */
function KanbanGlance({ plan, today, color, editable }) {
  const list = plan.cards;
  const late = list.filter((c) => P.cardLate(plan, c, today)).length;
  const fin = P.doneColumn(plan);
  const most = Math.max(
    1,
    ...plan.columns.map((col) => P.cardsIn(plan, col.id).length),
  );
  const who = [...P.partnerNames(list)]
    .map(([k, name]) => ({
      name,
      open: list.filter(
        (c) => P.partnerKey(c.partner) === k && c.column !== fin?.id,
      ).length,
    }))
    .filter((p) => p.open)
    .sort((a, b) => b.open - a.open || (a.name < b.name ? -1 : 1));
  return (
    <div className="lv-tk-glance">
      <div className="lv-cal-dayt">
        <b>{list.length === 1 ? '1 card' : `${list.length} cards`}</b>
        <small>
          {[
            late && `${late} overdue`,
            fin && `${P.cardsIn(plan, fin.id).length} in ${fin.name}`,
          ]
            .filter(Boolean)
            .join(' · ') || `${plan.columns.length} columns`}
        </small>
      </div>
      <section className="lv-kb-counts">
        <div className="lv-lane-h">
          <b>By column</b>
        </div>
        <ul>
          {plan.columns.map((col) => {
            const n = P.cardsIn(plan, col.id).length;
            return (
              <li key={col.id}>
                <span className="lv-ellipsis">{col.name}</span>
                <i
                  className={col.done ? 'done' : ''}
                  style={{ width: `${(n / most) * 100}%` }}
                />
                <small>{n}</small>
              </li>
            );
          })}
        </ul>
      </section>
      {who.length > 0 && (
        <section className="lv-tk-who">
          <div className="lv-lane-h">
            <b>Open, by partner</b>
          </div>
          <ul>
            {who.map((p) => (
              <li key={p.name}>
                <Partner name={p.name} color={color(p.name)} />
                <small>{p.open}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="lv-tk-hint">
        {editable
          ? 'Drag a card to another column, or up and down its own. Click one to change it here.'
          : 'Click a card to see it here.'}
      </p>
    </div>
  );
}

/** A card in the side of a board's full view: its title, column, due
    date, partner, notes and where it came from, each changed where it is
    (`onPatch`) and saved as the board's changes are; only shown where the board
    is read only. */
function CardEditor({
  card,
  plan,
  editable,
  today,
  partners,
  color,
  bridge,
  onClose,
  onPatch,
  onDelete,
}) {
  const list = useId();
  const ro = !editable;
  const col = plan.columns.find((c) => c.id === card.column);
  const late = P.cardLate(plan, card, today);
  const field = (label, body) => (
    <>
      <span className="lv-cal-fl">{label}</span>
      <div className="lv-cal-fv">{body}</div>
    </>
  );
  return (
    <div
      className="lv-cal-ed"
      style={{ '--pc': color(card.partner) || 'var(--fg-3)' }}
    >
      <div className="lv-cal-sh">
        <span className={'lv-tk-where' + (late ? ' late' : '')}>
          {late ? `${col?.name} · Overdue` : col?.name}
        </span>
        <span className="sp" />
        {editable && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Delete card"
            data-tip="Delete card"
            data-key="⌫"
            onClick={onDelete}
          >
            <Icon name="trash" />
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label="Close"
          data-tip="Close"
          data-key="Esc"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
      <EdText
        className="lv-cal-edt"
        multiline
        value={card.title}
        label="Title"
        placeholder="Title"
        readOnly={ro}
        commit={(v) => v.trim() && onPatch({ title: v })}
        onEnter={(el) => el.blur()}
      />
      <div className="lv-cal-fs">
        {field(
          'Column',
          <span
            className="seg lv-cal-seg lv-kb-seg"
            role="group"
            aria-label="Column"
          >
            {plan.columns.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={card.column === c.id}
                disabled={ro}
                onClick={() =>
                  c.id !== card.column && onPatch({ column: c.id })
                }
              >
                {c.name}
              </button>
            ))}
          </span>,
        )}
        {field(
          'Due',
          <>
            <input
              type="date"
              className="lv-cal-in"
              aria-label="Due day"
              value={card.due?.length === 10 ? card.due : ''}
              disabled={ro}
              onChange={(x) => onPatch({ due: x.target.value || undefined })}
            />
            {card.due && editable && (
              <button
                type="button"
                className="icon-btn lv-cal-x"
                aria-label="No due date"
                data-tip="No due date"
                onClick={() => onPatch({ due: undefined })}
              >
                <Icon name="x" />
              </button>
            )}
          </>,
        )}
        {field(
          'Partner',
          <span className="lv-cal-partner">
            <i />
            <EdText
              className="lv-cal-in"
              value={card.partner || ''}
              label="Partner"
              placeholder={ro ? 'None' : 'Brand, client or project'}
              readOnly={ro}
              list={list}
              commit={(v) => onPatch({ partner: v })}
              onEnter={(el) => el.blur()}
            />
            <datalist id={list}>
              {partners.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </span>,
        )}
        {field(
          'Notes',
          <EdText
            className="lv-cal-in lv-cal-notes"
            multiline
            value={card.notes || ''}
            label="Notes"
            placeholder={ro ? 'None' : 'What to know'}
            readOnly={ro}
            commit={(v) => onPatch({ notes: v })}
          />,
        )}
        {card.source &&
          field('From', <Source source={card.source} bridge={bridge} />)}
      </div>
    </div>
  );
}

/* ---------- calendars ---------- */

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
/** The days of `ym`'s month as six weeks, Monday first. */
function monthGrid(ym) {
  const first = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1);
  const start = P.addDays(P.dayKey(first), -((first.getDay() + 6) % 7));
  const weeks = [];
  for (let w = 0; w < 6; w++)
    weeks.push(
      Array.from({ length: 7 }, (_, d) => P.addDays(start, w * 7 + d)),
    );
  // A sixth week wholly in the next month isn't shown.
  return weeks[5][0].slice(0, 7) !== ym ? weeks.slice(0, 5) : weeks;
}
const shiftMonth = (ym, n) => {
  const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1);
  return P.dayKey(d).slice(0, 7);
};

/** A day as a Date where it's seen. */
const asDay = (day) =>
  new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) || 1);
/** "Friday, October 16" (with its year when it isn't this one). */
const longDay = (day, today) =>
  asDay(day).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
// The events a day shows on the full view's month before "+ N more".
const DAY_CHIPS = 3;
/** The time zone where it's seen ("Asia/Singapore"), for the agent. */
const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};
const firstUp = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A month's head: its name and, unless it's only a picture, the months
    either side (with Today, and what `children` add, in the full view). */
function MonthHead({
  month,
  setMonth,
  today,
  full = false,
  fixed = false,
  children,
}) {
  return (
    <div className="lv-cal-mh">
      <b>{P.monthName(month)}</b>
      {!fixed && (
        <span className="lv-cal-nav">
          {children}
          <button
            type="button"
            className="icon-btn"
            aria-label="Previous month"
            data-tip="Previous month"
            {...own}
            onClick={(e) => (
              e.stopPropagation(),
              setMonth(shiftMonth(month, -1))
            )}
          >
            <Icon name="chev-l" />
          </button>
          {full && (
            <button
              type="button"
              className="btn lv-cal-today"
              disabled={month === today.slice(0, 7)}
              onClick={() => setMonth(today.slice(0, 7))}
            >
              Today
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            aria-label="Next month"
            data-tip="Next month"
            {...own}
            onClick={(e) => (
              e.stopPropagation(),
              setMonth(shiftMonth(month, 1))
            )}
          >
            <Icon name="chev-r" />
          </button>
        </span>
      )}
    </div>
  );
}

function CalendarView(props) {
  return props.interactive ? (
    <CalendarFull {...props} />
  ) : (
    <CalendarTile {...props} />
  );
}

/** A calendar on its canvas tile: the month, a dot a day for each event,
    and what's next. */
function CalendarTile({ plan, saving, today, bridge, fixed }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const { color } = usePartners(plan.events, plan.partners);
  const events = plan.events;
  const sections = useMemo(() => P.agenda(events, today), [events, today]);
  const next = sections
    .filter(
      (x) =>
        ['!overdue', '#today', '#week'].includes(x.key) || /^\d/.test(x.key),
    )
    .flatMap((x) => x.events);
  return (
    <div className="lv-plan lv-cal">
      <div className="lv-plan-h">
        <Icon name="calendar" />
        <b className="lv-ellipsis">{plan.title}</b>
        <small className="lv-ellipsis">
          {P.planSummary(plan, 'calendar', today)}
        </small>
        {saving && <span className="spin" aria-label="Saving" />}
      </div>
      <div className="lv-cal-m">
        <MonthHead
          month={month}
          setMonth={setMonth}
          today={today}
          fixed={fixed}
        />
        <div className="lv-cal-g" role="grid" aria-label={P.monthName(month)}>
          {WEEKDAYS.map((w, i) => (
            <span key={'w' + i} className="lv-cal-w">
              {w}
            </span>
          ))}
          {monthGrid(month)
            .flat()
            .map((d, k) => {
              const on = P.eventsOn(events, d);
              const lateHere = on.some(
                (e) => P.eventState(e, today) === 'overdue',
              );
              return (
                <div
                  key={k}
                  className={
                    'lv-cal-d' +
                    (d.slice(0, 7) !== month ? ' out' : '') +
                    (d === today ? ' today' : '') +
                    (d < today ? ' past' : '') +
                    (lateHere ? ' late' : '') +
                    (on.length ? ' has' : '')
                  }
                  aria-label={`${fmtDay(d, today)}${on.length ? `: ${on.map((e) => e.title).join(', ')}` : ''}`}
                >
                  <span className="lv-cal-n">{+d.slice(8, 10)}</span>
                  {on.length > 0 && (
                    <span className="lv-cal-dots">
                      {on.slice(0, 3).map((e) => (
                        <i
                          key={e.id}
                          style={{ '--pc': color(e.partner) || 'var(--fg-3)' }}
                          className={P.eventState(e, today) || ''}
                        />
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
        </div>
      </div>
      <ul className="lv-cal-next">
        {next.slice(0, 3).map((e) => (
          <li
            key={e.id}
            className={P.eventState(e, today) || ''}
            style={{ '--pc': color(e.partner) || 'var(--fg-3)' }}
          >
            <span className="lv-plan-due">
              {P.eventState(e, today) === 'overdue'
                ? 'Overdue'
                : fmtDay(e.date, today)}
            </span>
            <i />
            <span className="lv-ellipsis">
              {e.partner ? `${e.partner} · ${e.title}` : e.title}
            </span>
            {!fixed && <Source source={e.source} bridge={bridge} compact />}
          </li>
        ))}
        {!next.length && <li className="lv-cal-none">Nothing coming up</li>}
      </ul>
    </div>
  );
}

/** What a change to one event's fields (`p`) is called in its version's
    note, naming the event as it's called when saved. */
const noteOf = (id, p) => (plan) => {
  const name = clip(
    plan.events.find((e) => e.id === id)?.title || 'an event',
    60,
  );
  const k = Object.keys(p);
  if (p.date && k.every((x) => x === 'date' || x === 'end'))
    return `Moved “${name}” to ${p.date.length === 7 ? P.monthName(p.date) : shortDay(p.date)}`;
  if (k.length === 1 && k[0] === 'done')
    return `${p.done ? 'Done' : 'Not done'}: “${name}”`;
  return `Edited “${name}”`;
};

/** A calendar in the full view, to work in: the month beside a side
    panel (the agenda, a day picked on the month, or an event open to edit
    or being added) with the agent at its foot. An event is dragged to
    another day; a day double-clicked, or New event, adds one, kept once it
    has a title. Each change shows at once and is saved as a new version,
    as a tick is; the agent's come with Undo. */
function CalendarFull({
  plan,
  change,
  saving,
  today,
  bridge,
  asset,
  openMenu,
  toast,
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  // What the side shows: { v: 'agenda' }, a day ({ v: 'day', day }), an
  // event open ({ v: 'event', id }) or one being added ({ v: 'new',
  // draft }); those two with `from`, what Back goes to, and `key`, kept
  // from the one to the other so its title keeps the keys.
  const [side, setSide] = useState({ v: 'agenda' });
  // An event being dragged: { id, x, y, over (the day under it) }.
  const [drag, setDrag] = useState(null);
  // The events the agent just changed, lit for a moment.
  const [lit, setLit] = useState(null);
  const { color, names } = usePartners(plan.events, plan.partners);
  const editable = !!bridge?.save;
  const events = plan.events;
  const sections = useMemo(() => P.agenda(events, today), [events, today]);
  const draft = side.v === 'new' ? side.draft : null;
  const open =
    side.v === 'event' ? events.find((e) => e.id === side.id) || null : null;
  // The day picked on the month, also while one of its events is open.
  const dayOn =
    side.v === 'day' ? side.day : side.from?.v === 'day' ? side.from.day : null;
  const pane = useRef(null);
  // A drag under way, and one just ended (the click after it isn't one).
  const dragging = useRef(false);
  const dragged = useRef(false);
  const live = useRef(null);
  live.current = { plan, side };
  // An open event that's gone (deleted, here or elsewhere): back to where
  // it was opened from.
  useEffect(() => {
    if (side.v === 'event' && !open) setSide(side.from || { v: 'agenda' });
  }, [side, open]);
  // Each view of the side starts at its top.
  useEffect(() => {
    if (pane.current) pane.current.scrollTop = 0;
  }, [side.v, side.day, side.key]);
  useEffect(() => {
    if (!lit) return;
    const t = setTimeout(() => setLit(null), 2400);
    return () => clearTimeout(t);
  }, [lit]);
  const back = (s) =>
    s.v === 'event' || s.v === 'new' ? s.from || { v: 'agenda' } : s;
  const showDay = (d) => setSide({ v: 'day', day: d });
  // A day either side, the month following it.
  const stepDay = (n) => {
    const d = P.addDays(side.day, n);
    showDay(d);
    if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7));
  };
  // An event opened from a day of the month goes back to that day.
  const openEvent = (id, from = null) =>
    setSide((s) =>
      s.v === 'event' && s.id === id
        ? s
        : { v: 'event', id, from: from || back(s), key: id },
    );
  const newEvent = (date) => {
    if (!editable) return;
    setSide((s) => ({
      v: 'new',
      draft: { title: '', type: 'other', ...(date ? { date } : {}) },
      from: back(s),
      key: 'new-' + Date.now(),
    }));
  };
  const patch = (e, p) => change(P.patchEvent(e.id, p), noteOf(e.id, p));
  // A new event's fields, kept here till it has a title. It's added (its
  // id made from that title) once the title's typed, when it's left or
  // a moment after the last key, or as soon as another field is set; then
  // it stays open to go on editing.
  const draftTimer = useRef(0);
  const addDraft = () => {
    clearTimeout(draftTimer.current);
    const s = live.current.side;
    const ev =
      s.v === 'new' &&
      String(s.draft.title || '').trim() &&
      P.readEvent(s.draft);
    if (!ev) return;
    const id = P.newEventId(live.current.plan.events, ev.title);
    change(
      (pl) => P.applyEventChanges(pl, [{ op: 'add', id, event: ev }]).plan,
      (pl) =>
        `Added “${clip(pl.events.find((e) => e.id === id)?.title || ev.title, 60)}”`,
    );
    const next = { v: 'event', id, from: s.from, key: s.key };
    live.current.side = next;
    setSide(next);
  };
  const patchDraft = (p) => {
    const s = live.current.side;
    // Added a moment ago (its title left), before it's drawn as added.
    if (s.v === 'event') return change(P.patchEvent(s.id, p), noteOf(s.id, p));
    if (s.v !== 'new') return;
    const next = { ...s, draft: { ...s.draft, ...p } };
    live.current.side = next;
    setSide(next);
    clearTimeout(draftTimer.current);
    if (!String(next.draft.title || '').trim()) return;
    if (Object.keys(p).join() === 'title')
      draftTimer.current = setTimeout(addDraft, 1200);
    else addDraft();
  };
  useEffect(() => () => clearTimeout(draftTimer.current), []);
  const remove = (e) => {
    const ops = [{ op: 'remove', id: e.id }];
    const { applied } = P.applyEventChanges(live.current.plan, ops);
    if (!applied.length) return;
    change(
      (pl) => P.applyEventChanges(pl, ops).plan,
      `Deleted “${clip(e.title, 60)}”`,
      true,
    );
    setSide((s) =>
      s.v === 'event' && s.id === e.id ? s.from || { v: 'agenda' } : s,
    );
    toast(`Deleted “${clip(e.title, 40)}”`, {
      action: {
        label: 'Undo',
        run: () =>
          change(
            (pl) => P.applyEventChanges(pl, P.undoChanges(applied)).plan,
            `Brought back “${clip(e.title, 60)}”`,
            true,
          ),
      },
    });
  };
  const mark = (e) => patch(e, { done: !e.done || undefined });
  // Dropped on day `to`, picked up on `from` (null: from a list).
  const drop = (e, to, from) => {
    const moved = P.moveEvent(e, to, from);
    if (moved.date !== e.date || moved.end !== e.end)
      patch(e, { date: moved.date, end: moved.end });
  };
  /** Event `e` picked up (on day `from`, or from a list) by a pointer
      going down on it: dragged once it's moved a few pixels, dropped on
      the day it's let go over. Escape, or letting go off the month, puts
      it back. */
  const startDrag = (pe, e, from) => {
    if (
      !editable ||
      pe.button !== 0 ||
      pe.target.closest('.lv-task-box, .lv-plan-src')
    )
      return;
    const el = pe.currentTarget;
    const x0 = pe.clientX,
      y0 = pe.clientY;
    let on = false,
      over = null;
    const dayAt = (x, y) =>
      document.elementFromPoint(x, y)?.closest('.lv-cal-d[data-day]')?.dataset
        .day || null;
    const end = (to) => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', stop, true);
      window.removeEventListener('keydown', esc, true);
      el.removeEventListener('lostpointercapture', stop);
      if (!on) return;
      dragging.current = false;
      document.documentElement.classList.remove('lv-cal-grabbing');
      setDrag(null);
      setTimeout(() => (dragged.current = false));
      if (to) drop(e, to, from);
    };
    const stop = () => end(null);
    const move = (m) => {
      if (m.pointerId !== pe.pointerId) return;
      // Let go where it wasn't heard: dropped where it was.
      if (!(m.buttons & 1)) return end(on ? over : null);
      if (!on) {
        if (Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
        on = true;
        dragging.current = true;
        dragged.current = true;
        document.documentElement.classList.add('lv-cal-grabbing');
      }
      over = dayAt(m.clientX, m.clientY);
      setDrag({
        id: e.id,
        x: m.clientX,
        y: m.clientY,
        over,
        title: e.title,
        color: color(e.partner),
      });
    };
    const up = (u) =>
      u.pointerId === pe.pointerId &&
      end(on ? dayAt(u.clientX, u.clientY) : null);
    const esc = (k) => {
      if (k.key !== 'Escape' || !on) return;
      k.preventDefault();
      k.stopPropagation();
      stop();
    };
    try {
      el.setPointerCapture(pe.pointerId);
    } catch {
      // The pointer's gone already.
    }
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', stop, true);
    window.addEventListener('keydown', esc, true);
    el.addEventListener('lostpointercapture', stop);
  };
  // Escape steps the side back (an event to its day, a day to the agenda)
  // before the full view closes; Delete deletes the event open. Not while
  // typing, or with a menu open.
  const acts = useRef(null);
  acts.current = { remove };
  useEffect(() => {
    const key = (k) => {
      if (k.defaultPrevented || dragging.current) return;
      if (
        k.target.closest?.(
          'input, textarea, select, [contenteditable="true"]',
        ) ||
        document.querySelector('.menu.on')
      )
        return;
      const { side: s, plan: p } = live.current;
      if (k.key === 'Escape' && s.v !== 'agenda')
        setSide(s.v === 'day' ? { v: 'agenda' } : s.from || { v: 'agenda' });
      else if (
        (k.key === 'Delete' || k.key === 'Backspace') &&
        editable &&
        s.v === 'event' &&
        p.events.some((e) => e.id === s.id)
      )
        acts.current.remove(p.events.find((e) => e.id === s.id));
      else return;
      k.preventDefault();
      k.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [editable]);
  // What the agent changed, lit, and its month shown when none is here.
  const agentDid = (applied) => {
    setLit(new Set(applied.map((c) => c.id)));
    const days = applied.map((c) => c.event?.date).filter(Boolean);
    if (days.length && !days.some((d) => d.slice(0, 7) === month))
      setMonth(days[0].slice(0, 7));
  };
  const chip = (e, d) => (
    <button
      key={e.id}
      type="button"
      className={
        'lv-cal-ev ' +
        (P.eventState(e, today) || '') +
        (open?.id === e.id ? ' on' : '') +
        (lit?.has(e.id) ? ' lv-lit' : '') +
        (drag?.id === e.id ? ' lifted' : '') +
        (editable ? ' grab' : '')
      }
      style={{ '--pc': color(e.partner) || 'var(--fg-3)' }}
      data-tip={[e.partner, P.EVENT_LABEL[e.type], e.time, e.title]
        .filter(Boolean)
        .join(' · ')}
      onPointerDown={editable ? (p) => startDrag(p, e, d) : undefined}
      onClick={() =>
        !dragged.current && openEvent(e.id, d && { v: 'day', day: d })
      }
    >
      <i />
      <span className="lv-ellipsis">{e.title}</span>
    </button>
  );
  const day = (d, k) => {
    const on = P.eventsOn(events, d);
    const lateHere = on.some((e) => P.eventState(e, today) === 'overdue');
    const more = on.length - DAY_CHIPS;
    return (
      <div
        key={k}
        data-day={d}
        role="gridcell"
        aria-selected={dayOn === d}
        className={
          'lv-cal-d' +
          (d.slice(0, 7) !== month ? ' out' : '') +
          (d === today ? ' today' : '') +
          (d < today ? ' past' : '') +
          (lateHere ? ' late' : '') +
          (on.length ? ' has' : '') +
          (dayOn === d ? ' sel' : '') +
          (drag?.over === d ? ' lv-drop' : '')
        }
        // A click on the day shows what's on it; a double-click adds an
        // event there.
        onClick={(x) => !x.target.closest('button') && showDay(d)}
        onDoubleClick={
          editable
            ? (x) => !x.target.closest('button') && newEvent(d)
            : undefined
        }
      >
        <button
          type="button"
          className="lv-cal-n"
          aria-label={longDay(d, today)}
          onClick={() => showDay(d)}
        >
          {+d.slice(8, 10)}
        </button>
        <span className="lv-cal-evs">
          {on
            .slice(0, more > 0 ? DAY_CHIPS - 1 : DAY_CHIPS)
            .map((e) => chip(e, d))}
          {draft?.date === d && (
            <span className="lv-cal-ev draft">
              <i />
              <span className="lv-ellipsis">
                {draft.title.trim() || 'New event'}
              </span>
            </span>
          )}
          {more > 0 && (
            <button
              type="button"
              className="lv-cal-more"
              onClick={() => showDay(d)}
            >
              {more + 1} more
            </button>
          )}
        </span>
      </div>
    );
  };
  const monthOnly = events.filter(
    (e) =>
      e.date &&
      e.date.length === 7 &&
      e.date <= month &&
      P.spanOf(e.date, e.end)[1] >= month + '-01',
  );
  const grid = (
    <div className="lv-cal-m">
      <MonthHead month={month} setMonth={setMonth} today={today} full>
        {editable && (
          <button
            type="button"
            className="btn lv-cal-new"
            data-tip="Or double-click a day"
            onClick={() =>
              newEvent(
                dayOn || (month === today.slice(0, 7) ? today : month + '-01'),
              )
            }
          >
            <Icon name="plus" />
            New event
          </button>
        )}
      </MonthHead>
      {monthOnly.length > 0 && (
        <div className="lv-cal-also">
          <small>In {P.monthName(month).replace(/ \d{4}$/, '')}</small>
          {monthOnly.map((e) => chip(e, null))}
        </div>
      )}
      <div className="lv-cal-g" role="grid" aria-label={P.monthName(month)}>
        {WEEKDAYS.map((w, i) => (
          <span key={'w' + i} className="lv-cal-w">
            {w}
          </span>
        ))}
        {monthGrid(month)
          .flat()
          .map((d, i) => day(d, i))}
      </div>
    </div>
  );
  // An event in the agenda, or (`inDay`) in a day's list, where it's
  // told by its time rather than its day.
  const evRow = (e, inDay = false) => {
    const s = P.eventState(e, today);
    return (
      <li
        key={e.id}
        data-ev={e.id}
        tabIndex={0}
        aria-label={`${e.title}${e.date ? `, ${e.date.length === 7 ? P.monthName(e.date) : fmtDay(e.date, today)}` : ''}`}
        className={
          'lv-ev ' +
          (s || 'undated') +
          (open?.id === e.id ? ' on' : '') +
          (lit?.has(e.id) ? ' lv-lit' : '') +
          (drag?.id === e.id ? ' lifted' : '')
        }
        style={{ '--pc': color(e.partner) || 'var(--fg-3)' }}
        // A row opens its event, and is dragged onto a day of the month.
        onPointerDown={editable ? (p) => startDrag(p, e, null) : undefined}
        onClick={(x) =>
          !dragged.current && !x.target.closest('button') && openEvent(e.id)
        }
        onKeyDown={(x) =>
          x.key === 'Enter' && x.target === x.currentTarget && openEvent(e.id)
        }
      >
        <span className="lv-ev-when">
          {inDay ? (
            e.time ? (
              <b>{e.time}</b>
            ) : (
              <small>{e.end ? 'Ongoing' : 'All day'}</small>
            )
          ) : e.date ? (
            e.date.length === 7 ? (
              <b>{P.monthName(e.date).slice(0, 3)}</b>
            ) : (
              <>
                <small>{weekday(e.date)}</small>
                <b>{shortDay(e.date)}</b>
              </>
            )
          ) : (
            <small>—</small>
          )}
        </span>
        <span className="lv-ev-main">
          <span className="lv-ev-t">{e.title}</span>
          <span className="lv-task-meta">
            <Partner name={e.partner} color={color(e.partner)} />
            <span className={'lv-plan-tag t-' + e.type}>
              {P.EVENT_LABEL[e.type]}
            </span>
            {e.time && !inDay && <span className="lv-plan-due">{e.time}</span>}
            {e.end && (
              <span className="lv-plan-due">to {fmtDay(e.end, today)}</span>
            )}
            {s === 'overdue' && (
              <span className="lv-plan-due late">Overdue</span>
            )}
            {s === 'now' && !inDay && (
              <span className="lv-plan-due now">Today</span>
            )}
          </span>
          {e.notes && <span className="lv-task-notes">{e.notes}</span>}
        </span>
        <Source source={e.source} bridge={bridge} />
        {editable && e.date && (
          <button
            type="button"
            role="checkbox"
            aria-checked={!!e.done}
            aria-label={`Done: ${e.title}`}
            data-tip={e.done ? 'Mark not done' : 'Mark done'}
            className="lv-task-box"
            onClick={() => mark(e)}
          >
            {e.done && <Icon name="check" />}
          </button>
        )}
      </li>
    );
  };
  // The side: an event open (or being added), a day, or the agenda.
  let body;
  if (open || draft) {
    const from = side.from;
    body = (
      <EventEditor
        key={side.key}
        ev={open || draft}
        isNew={!open}
        editable={editable}
        today={today}
        partners={[...names.values()]}
        color={color}
        bridge={bridge}
        openMenu={openMenu}
        backLabel={from?.v === 'day' ? shortDay(from.day) : 'Agenda'}
        onBack={() => setSide(from || { v: 'agenda' })}
        onPatch={(p) => (open ? patch(open, p) : patchDraft(p))}
        onTitled={open ? undefined : addDraft}
        onDelete={() => open && remove(open)}
      />
    );
  } else if (side.v === 'day') {
    // The day's events: those all day first, then by time.
    const on = P.eventsOn(events, side.day).sort((a, b) =>
      (a.time || '') < (b.time || '')
        ? -1
        : (a.time || '') > (b.time || '')
          ? 1
          : 0,
    );
    const near =
      side.day === today
        ? 'Today'
        : side.day === P.addDays(today, 1)
          ? 'Tomorrow'
          : side.day === P.addDays(today, -1)
            ? 'Yesterday'
            : '';
    body = (
      <div className="lv-cal-day">
        <div className="lv-cal-sh">
          <button
            type="button"
            className="lv-cal-back"
            onClick={() => setSide({ v: 'agenda' })}
          >
            <Icon name="chev-l" />
            Agenda
          </button>
          <span className="sp" />
          <button
            type="button"
            className="icon-btn"
            aria-label="Day before"
            data-tip="Day before"
            onClick={() => stepDay(-1)}
          >
            <Icon name="chev-l" />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Day after"
            data-tip="Day after"
            onClick={() => stepDay(1)}
          >
            <Icon name="chev-r" />
          </button>
        </div>
        <div className="lv-cal-dayt">
          <b>{longDay(side.day, today)}</b>
          <small>
            {[
              near,
              on.length
                ? `${on.length} ${on.length === 1 ? 'event' : 'events'}`
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        {on.length ? (
          <ul>{on.map((e) => evRow(e, true))}</ul>
        ) : (
          <p className="lv-cal-none">Nothing on this day.</p>
        )}
        {editable && (
          <button
            type="button"
            className="lv-cal-addrow"
            onClick={() => newEvent(side.day)}
          >
            <Icon name="plus" />
            Add an event
          </button>
        )}
      </div>
    );
  } else
    body = (
      <>
        {sections.map((x) => (
          <section
            key={x.key}
            className={'lv-lane' + (x.key === '!overdue' ? ' late' : '')}
          >
            <div
              className={'lv-lane-h' + (x.key === '!overdue' ? ' late' : '')}
            >
              <b>{x.label}</b>
              <small>{x.events.length}</small>
            </div>
            <ul>{x.events.map((e) => evRow(e))}</ul>
          </section>
        ))}
        {!events.length && (
          <div className="lv-cal-blank">
            <span>No events yet</span>
            {editable && (
              <button
                type="button"
                className="btn"
                onClick={() => newEvent(today)}
              >
                <Icon name="plus" />
                New event
              </button>
            )}
          </div>
        )}
      </>
    );
  return (
    <div className="lv-plan lv-cal live">
      <div className="lv-plan-h">
        <Icon name="calendar" />
        <b className="lv-ellipsis">{plan.title}</b>
        <small className="lv-ellipsis">
          {P.planSummary(plan, 'calendar', today)}
        </small>
        {saving && <span className="spin" aria-label="Saving" />}
      </div>
      <div className="lv-cal-split">
        {grid}
        <div className="lv-cal-side">
          <div className="lv-cal-agenda" ref={pane}>
            {body}
          </div>
          {bridge?.planEdit && (
            <PlanAgent
              kind="calendar"
              plan={plan}
              asset={asset}
              bridge={bridge}
              today={today}
              change={change}
              onDid={agentDid}
            />
          )}
        </div>
      </div>
      {drag &&
        createPortal(
          <div
            className="lv-cal-ghost"
            style={{
              left: drag.x,
              top: drag.y,
              '--pc': drag.color || 'var(--fg-3)',
            }}
            aria-hidden="true"
          >
            <i />
            <span className="lv-ellipsis">{drag.title}</span>
            {drag.over && <small>{fmtDay(drag.over, today)}</small>}
          </div>,
          document.body,
        )}
    </div>
  );
}

/** A field of an event's editor: its words kept here while it's typed in
    (so a title being cleared to retype isn't saved empty), each change
    passed to `commit`; a text area grows with what's in it. */
function EdText({
  value,
  commit,
  multiline = false,
  className,
  placeholder,
  label,
  readOnly,
  list,
  autoFocus,
  onEnter,
  onLeave,
}) {
  const [text, setText] = useState(null);
  const ref = useRef(null);
  const shown = text ?? value ?? '';
  useLayoutEffect(() => {
    const el = ref.current;
    if (!multiline || !el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }, [shown, multiline]);
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <Tag
      ref={ref}
      className={className}
      rows={multiline ? 1 : undefined}
      value={shown}
      placeholder={placeholder}
      aria-label={label}
      readOnly={readOnly}
      list={list}
      // A new event's title takes the keys at once.
      autoFocus={autoFocus}
      spellCheck={multiline}
      onFocus={() => setText(value ?? '')}
      onBlur={() => {
        setText(null);
        onLeave?.();
      }}
      onChange={(e) => {
        setText(e.target.value);
        commit(e.target.value);
      }}
      onKeyDown={(e) => {
        if (
          e.key === 'Enter' &&
          !e.shiftKey &&
          onEnter &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          onEnter(e.currentTarget);
        }
      }}
    />
  );
}

/** An event in the side of a calendar's full view: its title, when (a day
    or a month, an end and a time), partner, type, notes and done, each
    changed where it is (`onPatch`) and saved as the calendar's changes are;
    only shown where the calendar is read only. `isNew`: one being added, kept
    once it has a title. */
function EventEditor({
  ev,
  isNew,
  editable,
  today,
  partners,
  color,
  bridge,
  openMenu,
  backLabel,
  onBack,
  onPatch,
  onTitled,
  onDelete,
}) {
  const list = useId();
  const month = ev.date?.length === 7;
  const ro = !editable;
  const field = (label, body) => (
    <>
      <span className="lv-cal-fl">{label}</span>
      <div className="lv-cal-fv">{body}</div>
    </>
  );
  const clear = (label, p) =>
    editable && (
      <button
        type="button"
        className="icon-btn lv-cal-x"
        aria-label={label}
        data-tip={label}
        onClick={() => onPatch(p)}
      >
        <Icon name="x" />
      </button>
    );
  return (
    <div
      className="lv-cal-ed"
      style={{ '--pc': color(ev.partner) || 'var(--fg-3)' }}
    >
      <div className="lv-cal-sh">
        <button type="button" className="lv-cal-back" onClick={onBack}>
          <Icon name="chev-l" />
          {backLabel}
        </button>
        <span className="sp" />
        {editable && !isNew && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Delete event"
            data-tip="Delete event"
            data-key="⌫"
            onClick={onDelete}
          >
            <Icon name="trash" />
          </button>
        )}
      </div>
      <EdText
        className="lv-cal-edt"
        multiline
        autoFocus={isNew}
        value={ev.title}
        label="Title"
        placeholder={isNew ? 'New event' : 'Title'}
        readOnly={ro}
        // An event keeps a title: emptied, it waits for the new one.
        commit={(v) =>
          isNew ? onPatch({ title: v }) : v.trim() && onPatch({ title: v })
        }
        onEnter={(el) => el.blur()}
        // A new event is added once its title's left.
        onLeave={onTitled}
      />
      {isNew && (
        <small className="lv-cal-hint">
          Type a title, then ↵ to add it
          {ev.date ? ` on ${fmtDay(ev.date, today)}` : ''}.
        </small>
      )}
      <div className="lv-cal-fs">
        {field(
          'Date',
          <>
            {editable && (
              <span
                className="seg lv-cal-seg"
                role="group"
                aria-label="A day or a month"
              >
                <button
                  type="button"
                  aria-pressed={!month}
                  onClick={() => month && onPatch({ date: `${ev.date}-01` })}
                >
                  Day
                </button>
                <button
                  type="button"
                  aria-pressed={month}
                  onClick={() =>
                    !month &&
                    onPatch({
                      date: (ev.date || today).slice(0, 7),
                      end: undefined,
                      time: undefined,
                    })
                  }
                >
                  Month
                </button>
              </span>
            )}
            <input
              type={month ? 'month' : 'date'}
              className="lv-cal-in"
              aria-label={month ? 'Month' : 'Day'}
              value={ev.date || ''}
              disabled={ro}
              onChange={(x) =>
                onPatch(
                  x.target.value
                    ? { date: x.target.value }
                    : { date: undefined, end: undefined },
                )
              }
            />
            {ev.date && clear('No date', { date: undefined, end: undefined })}
          </>,
        )}
        {ev.date &&
          !month &&
          field(
            'Ends',
            ev.end ? (
              <>
                <input
                  type="date"
                  className="lv-cal-in"
                  aria-label="Last day"
                  min={P.addDays(ev.date, 1)}
                  value={ev.end}
                  disabled={ro}
                  onChange={(x) =>
                    onPatch({ end: x.target.value || undefined })
                  }
                />
                {clear('One day only', { end: undefined })}
              </>
            ) : editable ? (
              <button
                type="button"
                className="lv-cal-addf"
                onClick={() => onPatch({ end: P.addDays(ev.date, 1) })}
              >
                <Icon name="plus" />
                Last day
              </button>
            ) : (
              <span className="lv-cal-nil">Same day</span>
            ),
          )}
        {ev.date &&
          !month &&
          field(
            'Time',
            <>
              <input
                type="time"
                className="lv-cal-in"
                aria-label="Time"
                value={ev.time || ''}
                disabled={ro}
                onChange={(x) => onPatch({ time: x.target.value || undefined })}
              />
              {ev.time && clear('No time', { time: undefined })}
            </>,
          )}
        {field(
          'Partner',
          <span className="lv-cal-partner">
            <i />
            <EdText
              className="lv-cal-in"
              value={ev.partner || ''}
              label="Partner"
              placeholder={ro ? 'None' : 'Brand, client or project'}
              readOnly={ro}
              list={list}
              commit={(v) => onPatch({ partner: v })}
              onEnter={(el) => el.blur()}
            />
            <datalist id={list}>
              {partners.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </span>,
        )}
        {field(
          'Type',
          <button
            type="button"
            className={'lv-cal-type lv-plan-tag t-' + ev.type}
            disabled={ro}
            aria-label={`Type: ${P.EVENT_LABEL[ev.type]}`}
            onClick={(x) =>
              openMenu(
                x.currentTarget,
                P.EVENT_TYPES.map((t) => ({
                  label: P.EVENT_LABEL[t],
                  v: t,
                  on: t === ev.type,
                })),
                (v) => v !== ev.type && onPatch({ type: v }),
              )
            }
          >
            {P.EVENT_LABEL[ev.type]}
            {editable && <Icon name="chev-d" />}
          </button>,
        )}
        {field(
          'Notes',
          <EdText
            className="lv-cal-in lv-cal-notes"
            multiline
            value={ev.notes || ''}
            label="Notes"
            placeholder={ro ? 'None' : 'What to know'}
            readOnly={ro}
            commit={(v) => onPatch({ notes: v })}
          />,
        )}
        {ev.date &&
          !isNew &&
          field(
            'Done',
            <button
              type="button"
              role="checkbox"
              aria-checked={!!ev.done}
              aria-label="Done"
              className="lv-task-box"
              disabled={ro}
              onClick={() => onPatch({ done: !ev.done || undefined })}
            >
              {ev.done && <Icon name="check" />}
            </button>,
          )}
        {ev.source &&
          field('From', <Source source={ev.source} bridge={bridge} />)}
      </div>
    </div>
  );
}

// What a calendar's agent and a task list's are called, and how their
// changes are made.
const AGENT = {
  calendar: {
    what: 'this calendar',
    asks: 'Ask the agent to add, move or fix events…',
    busy: 'Changing the calendar…',
    did: 'changed events',
    apply: P.applyEventChanges,
  },
  tasks: {
    what: 'this list',
    asks: 'Ask the agent to add, tick or fix tasks…',
    busy: 'Changing the list…',
    did: 'changed tasks',
    apply: P.applyTaskChanges,
  },
  kanban: {
    what: 'this board',
    asks: 'Ask the agent to add, move or sort cards…',
    busy: 'Changing the board…',
    did: 'changed cards',
    apply: P.applyCardChanges,
  },
};

/** A calendar's or (`kind`) task list's agent, at the foot of its full
    view's side: what to add or fix, said in words, which Claude makes into
    changes (server/planEdit.js) reading the plan and the documents feeding
    its node. They're made at once as one version, lit where they are, with
    Undo. */
function PlanAgent({ kind, plan, asset, bridge, today, change, onDid }) {
  const { what, asks, busy: busyText, did, apply } = AGENT[kind];
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  // What the last answer did: { text, n, undo } or { text, none } or { text, bad }.
  const [said, setSaid] = useState(null);
  const live = useRef(plan);
  live.current = plan;
  // The documents wired into its node, read again when the canvas changes.
  const docs = useMemo(
    () => (bridge.docs ? bridge.docs(asset) : []),
    [bridge, asset],
  );
  const send = async () => {
    const instruction = ask.trim();
    if (!instruction || busy) return;
    setBusy(true);
    setSaid(null);
    try {
      const out = await bridge.planEdit(asset, {
        kind,
        text: P.writePlan(live.current),
        instruction,
        today,
        zone: timeZone(),
        docs: P.agentDocs(docs),
      });
      const changes = Array.isArray(out?.changes) ? out.changes : [];
      const summary = firstUp(String(out?.summary || '').trim());
      setAsk('');
      // Against the calendar as it is now: what's been changed meanwhile stays.
      const { applied } = apply(live.current, changes);
      if (!applied.length)
        return setSaid({ text: summary || 'Nothing to change.', none: true });
      change(
        (p) => apply(p, changes).plan,
        clip(`Agent: ${summary || did}`, 120),
        true,
      );
      setSaid({
        text: summary || 'Done.',
        n: applied.length,
        undo: P.undoChanges(applied),
      });
      onDid(applied);
    } catch (e) {
      setSaid({
        text: e?.message || 'That didn’t work. Try again.',
        bad: true,
      });
    } finally {
      setBusy(false);
    }
  };
  const undo = () => {
    const ops = said.undo;
    change((p) => apply(p, ops).plan, 'Undid the agent’s change', true);
    setSaid(null);
  };
  const reads = docs.length
    ? docs.length === 1
      ? `${what} and ${docs[0].name}`
      : `${what} and ${docs.length} documents`
    : what;
  return (
    <div className="lv-cal-ask">
      {(busy || said) && (
        <div
          className={'lv-cal-said' + (said?.bad ? ' bad' : '')}
          role={said?.bad ? 'alert' : 'status'}
        >
          {busy ? (
            <span className="spin" />
          ) : (
            <Icon name={said.bad ? 'warn' : said.none ? 'info' : 'check'} />
          )}
          <span className="lv-cal-said-t">
            {busy ? busyText : said.text}
            {!busy && said.n > 1 && <small> · {said.n} changes</small>}
          </span>
          {!busy && said.undo && (
            <button type="button" className="lv-cal-undo" onClick={undo}>
              Undo
            </button>
          )}
          {!busy && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Dismiss"
              onClick={() => setSaid(null)}
            >
              <Icon name="x" />
            </button>
          )}
        </div>
      )}
      <div className="lv-cal-askbox">
        <textarea
          rows={2}
          value={ask}
          maxLength={2000}
          aria-label="Ask the agent"
          placeholder={asks}
          readOnly={busy}
          onChange={(e) => setAsk(e.target.value)}
          onKeyDown={(e) => {
            // ↵ sends, ⇧↵ starts a new line.
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="lv-cal-askbar">
          <small
            className="lv-ellipsis"
            data-tip={`Claude Opus 5.6 reads ${reads}`}
          >
            Reads {reads}
          </small>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!ask.trim() || busy}
            data-tip="↵"
            onClick={send}
          >
            {busy ? <span className="spin" /> : <Icon name="arrow-u" />}
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

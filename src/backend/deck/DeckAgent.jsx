import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Icon, ago, useUI } from '../ui.jsx';
import {
  EffortBars,
  ModelLogo,
  effortRows,
  effortWordOf,
  plusItems,
  plusPick,
  useSlash,
} from '../composerBits.jsx';
import { useSkills, loadSkills } from '../skills.js';
import { ApprovalChip } from '../Approvals.jsx';
import { Markdown } from '../markdown.jsx';
import { LOGO } from '../../data/icons.js';
import { useMessages, useRuns, replying } from '../chats.js';
import { fmtCost } from '../media.jsx';
import {
  useAgentQueue,
  enterAction,
  steerNext,
  STEER_KEY,
} from '../agentQueue.js';
import { QueuedList } from '../AgentQueue.jsx';
import { useAgentTask, replySpent } from '../agentTask.js';
import TaskBar from '../ChatTask.jsx';
import { agentModel, agentModelMenu, agentModelName } from '../agentModels.js';
import '../design/design.css';
import '../design/agentTab.css';
import { AgentWork, askerOf } from '../AgentWork.jsx';

/* The Slides editor's Agent tab: the canvas's chat (server/chat.js), asked
   from inside the editor, as the 3D editor's is (model3d/Model3dAgent.jsx).
   Each deck's node has a chat of its own (`agentChat` on it), so the same
   thread is in the canvas's Chat tab, with the same Claude and
   history. A message brings the deck as it is and a picture of the slide
   shown, plus pictures and nodes attached as the canvas's chat takes them
   (server/deckChat.js), and what it's about, as Design's selected layer
   or page: the slide shown (or what's picked on it), or the whole deck,
   the chip over the box switching between them. Claude answers with changes the editor makes as
   soon as the reply arrives, as one step to undo (deckEdits.js); then,
   while checks are on, it's shown the slides it changed to check, and
   fixes what's off or takes the next step of the request, each a reply
   like any other and a step of the request's task (agentTask.js), until a
   check changes nothing or the task's budget or steps run out (Settings
   › Agents), with Stop and Continue above the box. The editor holds the agent (useDeckAgent), so a reply that
   lands while another tab shows is still made. It says what each reply
   cost and took, and before sending, the most a reply holds on the Claude
   and effort picked. Before a thread starts, Sonnet
   looks at the deck and suggests what to ask (deckIdeas). */

// As server/deckChat.js and server/chat.js take them (checks without a
// task, in an earlier studio).
export const MAX_CHECKS = 2;
const MAX_TEXT = 4000;
const MAX_UPLOADS = 8;
const MAX_MENTIONS = 8;
const CHECK_KEY = 'fil.deck.checks';
const MODEL_KEY = 'fil.deck.agentModel';
const EFFORT_KEY = 'fil.deck.agentEffort';
// The Claude a message may pick (server/deckChat.js AGENT_MODELS), the
// first the chat's own, and how much it thinks.
export const MODELS = [
  ['claude-sonnet-5-6', 'Sonnet 5.6', 'Quick and able, for most changes'],
  ['claude-opus-5-6', 'Opus 5.6', 'Most capable, for rewrites and whole decks'],
];
export const EFFORTS = [
  ['low', 'Quick', 'Small, exact changes'],
  ['medium', 'Balanced', 'A few connected changes'],
  ['high', 'Thorough', 'Bigger rewrites, more care'],
];
const nameOfModel = (id) => agentModelName(id, MODELS);
const read = (k, d) => {
  try {
    return localStorage.getItem(k) || d;
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* kept for this visit */
  }
};
const readCheck = () => read(CHECK_KEY, 'on') !== 'off';
// Ideas for each deck's node, kept for the visit: { list, seen }.
const IDEAS = new Map();

/** The agent for the editor: `a` the canvas's side (WorkspaceCanvas.jsx
    deckAgentFor), `snapshot(check, { slides, at, scope })` the deck and
    pictures of its slides put where the message can bring them ({ folder,
    slide, picked, scope }; `at` a slide to send in place of the one shown,
    `scope` what the request is about in place of the chip's), `look()` the deck as Sonnet reads it for ideas ({ name,
    outline, theme, slide, image }), `make(edit, reply, prevStep)` a
    reply's changes made ({ count, notes, step, touched }). */
export function useDeckAgent({
  a,
  snapshot,
  look,
  make,
  toast,
  paused = false,
}) {
  // A new chat has its id before its first message makes it.
  const [fresh] = useState(() => crypto.randomUUID());
  const chatId = a?.chat || fresh;
  const { messages, loading, merge, remove } = useMessages(a ? chatId : null);
  const [sending, setSending] = useState(false);
  const [checks, setChecks] = useState(readCheck);
  const [picked, setModelId] = useState(() => read(MODEL_KEY, MODELS[0][0]));
  const model = agentModel(picked, MODELS);
  const [effort, setEffortId] = useState(() =>
    EFFORTS.some(([e]) => e === read(EFFORT_KEY)) ? read(EFFORT_KEY) : 'medium',
  );
  // The most a reply can cost on the Claude picked.
  const price = a ? (a.prices?.[model] ?? a.price) : 0;
  // Messages sent from this editor ({ check }): their replies are made here.
  const sent = useRef(new Map());
  // Replies made here, by id: { making, count, notes, step, touched }.
  const recs = useRef(new Map());
  const [, setTick] = useState(0);
  const tick = () => setTick((n) => n + 1);
  const live = useRef({});
  live.current = {
    a,
    snapshot,
    look,
    make,
    toast,
    checks,
    model,
    effort,
    price,
  };
  // Sonnet's ideas of what to ask: { list, seen, busy, error }.
  const [ideas, setIdeas] = useState(
    () => IDEAS.get(a?.node) || { list: [], seen: [] },
  );
  const asking = useRef(false);
  /** Ideas for the deck as it is, once a visit, or `more` of them. */
  const loadIdeas = useCallback(async (more = false) => {
    const { a, look } = live.current;
    if (!a?.ideas || a.why || asking.current) return;
    const had = IDEAS.get(a.node);
    if (had && !more) return setIdeas(had);
    asking.current = true;
    setIdeas((s) => ({ ...s, busy: true, error: '' }));
    try {
      const seen = more ? had?.seen || [] : [];
      const out = await a.ideas({ ...(await look()), previous: seen });
      const got = { list: out.ideas, seen: [...seen, ...out.ideas].slice(-20) };
      IDEAS.set(a.node, got);
      setIdeas(got);
    } catch (e) {
      setIdeas((s) => ({
        ...s,
        busy: false,
        error: e.message || 'Claude couldn’t read the deck just now.',
      }));
    } finally {
      asking.current = false;
    }
  }, []);
  const waiting = messages.some(replying);

  /** Sends `words`; a check (`check`, the slides it's about) is a step
      the task takes on its own (`task`, what it tells the server), and a
      message of the person's starts the task or joins the one going,
      while checks are on. `at` and `scope`: the slide it's about and
      whether it's that slide's or the whole deck's, when not the one shown
      and the chip's (a comment handed over). */
  const send = useCallback(
    async (
      words,
      {
        uploads = [],
        mentions = [],
        check = 0,
        slides = [],
        task = null,
        at = null,
        scope = null,
      } = {},
    ) => {
      const { a, snapshot, toast, model, effort, checks } = live.current;
      const text = String(words || '').trim();
      if (!a || !text) return false;
      if (a.why) return (toast(a.why, { bad: true }), false);
      const id = crypto.randomUUID();
      const step = task
        ? { info: task, undo: () => {} }
        : !check && checks
          ? live.current.begin({ id, words: text })
          : null;
      sent.current.set(id, { check });
      setSending(true);
      const attachments = [
        ...uploads.map((u) => ({ asset: u.id })),
        ...mentions.map((node) => ({ node })),
      ];
      try {
        const view = await snapshot(check, { slides, at, scope });
        const deck = {
          node: a.node,
          folder: view.folder,
          ...(view.slide ? { slide: view.slide } : {}),
          // The slides its pictures show, whole for Claude in a long deck.
          ...(view.slides?.length > 1 ? { slides: view.slides } : {}),
          picked: view.picked,
          ...(view.scope && !check ? { scope: view.scope } : {}),
          ...(check ? { check } : {}),
          model,
          effort,
        };
        merge([
          {
            id,
            chat_id: chatId,
            role: 'user',
            author_id: a.user?.id,
            text,
            attachments,
            made: { deck, ...(step ? { task: step.info } : {}) },
            created_at: new Date().toISOString(),
            pending: true,
          },
        ]);
        // Kept on the node from the first message, so the thread comes back.
        if (!a.chat) a.keep(chatId);
        const out = await a.send({
          chatId,
          messageId: id,
          text,
          uploads: uploads.map((u) => u.id),
          mentions,
          deck,
          ...(step ? { task: step.info } : {}),
        });
        if (out.messages)
          merge(out.messages.map((r) => ({ ...r, pending: false })));
        return true;
      } catch (e) {
        remove(id);
        sent.current.delete(id);
        step?.undo();
        toast(e.message || 'The message couldn’t be sent.', {
          bad: true,
          provider: e.provider,
        });
        return false;
      } finally {
        setSending(false);
      }
    },
    [chatId, merge, remove],
  );

  // Replies to messages sent from here, made as they arrive; then, while
  // checks are on, the task shows Claude the slides it changed (below).
  useEffect(() => {
    for (const m of messages) {
      if (
        m.role !== 'assistant' ||
        m.status !== 'done' ||
        recs.current.has(m.id)
      )
        continue;
      const ask = messages.findLast(
        (x) => x.role === 'user' && x.created_at < m.created_at,
      );
      const mine = ask && sent.current.get(ask.id);
      if (!mine) continue;
      // The change this request made last, which a reply may take back.
      const prev = [
        ...messages.filter(
          (x) => x.created_at < m.created_at && recs.current.get(x.id)?.step,
        ),
      ].pop();
      const prevStep =
        mine.check && prev ? recs.current.get(prev.id).step : null;
      const { a, make } = live.current;
      const e = m.plan?.deck;
      let rec = {
        making: false,
        count: 0,
        notes: [],
        step: null,
        touched: [],
        check: mine.check || 0,
      };
      // Made once, whatever happens while it's made.
      recs.current.set(m.id, rec);
      if (e && e.to === a?.node) {
        const got = make(e, m, prevStep);
        rec = {
          ...rec,
          count: got.count,
          notes: got.notes || [],
          step: got.step || null,
          touched: got.touched || [],
        };
      }
      recs.current.set(m.id, rec);
      tick();
    }
  }, [messages, send]);

  // The request's task (agentTask.js): each reply that changed slides is
  // a step, then a check of them is the next, until a check changes
  // nothing, two in a row don't work, or its budget or steps run out.
  const replies = messages.filter((m) => m.role === 'assistant');
  const replyRun = useRuns(
    replies.map((m) => m.id),
    a?.jobs || NO_JOBS,
  );
  const taskMessages = (t) => {
    const k = t ? messages.findIndex((m) => m.id === t.id) : -1;
    return k < 0 ? [] : messages.slice(k);
  };
  /** Where task `t`'s newest step is (agentTask.js stepOf). */
  const stepOf = (t) => {
    const last = taskMessages(t).at(-1);
    if (!last || last.role === 'user') return null;
    if (replying(last)) return { id: last.id, reply: 'writing' };
    if (last.status === 'failed') return { id: last.id, reply: 'failed' };
    const ask = messages.findLast(
      (x) => x.role === 'user' && x.created_at < last.created_at,
    );
    const mine = !!ask && sent.current.has(ask.id);
    const rec = recs.current.get(last.id);
    // (Written, and about to be made here.)
    if (mine && !rec) return { id: last.id, reply: 'writing' };
    // One made before this visit changed what it said it would.
    const changed = rec ? rec.count > 0 : !!last.plan?.deck;
    const failed = !!rec && !rec.count && rec.notes.length > 0;
    return {
      id: last.id,
      own: mine,
      reply: 'done',
      more: changed || failed,
      started: changed || failed,
      running: false,
      waiting: '',
      failed,
    };
  };
  const spentOf = (t) =>
    taskMessages(t).reduce(
      (n, m) =>
        m.role === 'assistant' ? n + replySpent(m, replyRun(m.id), price) : n,
      0,
    );
  const task = useAgentTask({
    key: a?.node ? 'deck:' + a.node : null,
    user: a?.user,
    stepOf,
    spentOf,
    hold: price,
    busy: sending || paused,
    steered: steerNext(a?.node ? 'deck:' + a.node : null),
    // A check of the slides the last step changed.
    carry: (next, info, s) => {
      const rec = recs.current.get(s.id);
      return send(
        [
          'Check your change.',
          rec?.notes.length
            ? `These couldn’t be made: ${rec.notes.join(' ')}`
            : '',
        ]
          .filter(Boolean)
          .join(' '),
        {
          check: (rec?.check || 0) + 1,
          slides: rec?.touched || [],
          task: info,
        },
      );
    },
  });
  live.current.begin = task.begin;

  /** Writes failed reply `m` again. */
  async function retry(m) {
    const { a, toast } = live.current;
    const ask = messages.findLast(
      (x) => x.role === 'user' && x.created_at < m.created_at,
    );
    try {
      const out = await a.retry(m.id);
      // Its new reply is made here too.
      if (ask && !sent.current.has(ask.id))
        sent.current.set(ask.id, { check: ask.made?.deck?.check || 0 });
      if (out.replaced) remove(out.replaced);
      if (out.message) merge([out.message]);
    } catch (e) {
      toast(e.message, { bad: true });
    }
  }
  // Messages typed while it works (agentQueue.js): each sent once a
  // request and its checks are done; one steered goes as soon as the
  // reply under way is written and made, in place of its next check.
  const qKey = useRef(null);
  qKey.current = a?.node ? 'deck:' + a.node : null;
  const lastReply = messages.findLast((m) => m.role === 'assistant');
  const lastAsk =
    lastReply &&
    messages.findLast(
      (x) => x.role === 'user' && x.created_at < lastReply.created_at,
    );
  // (A reply here, written, that isn't made yet: it's about to be.)
  const unmade =
    !!lastReply &&
    lastReply.status === 'done' &&
    !recs.current.has(lastReply.id) &&
    !!lastAsk &&
    sent.current.has(lastAsk.id);
  // (A message queued waits while the task goes on; one steered goes at
  // its next step.)
  const between = !!a && !a.why && !paused && !sending && !waiting && !unmade;
  const queue = useAgentQueue({
    key: qKey.current,
    free: between && task.task?.state !== 'running',
    open: between,
    send: (x) =>
      send(x.text, {
        uploads: x.with?.uploads || [],
        mentions: x.with?.mentions || [],
      }),
  });
  const setCheck = (on) => {
    setChecks(on);
    write(CHECK_KEY, on ? 'on' : 'off');
  };
  const setModel = (v) => {
    setModelId(v);
    write(MODEL_KEY, v);
  };
  const setEffort = (v) => {
    setEffortId(v);
    write(EFFORT_KEY, v);
  };
  return {
    on: !!a,
    chatId,
    messages,
    merge,
    loading,
    sending,
    waiting,
    send,
    retry,
    recs: recs.current,
    tick,
    checks,
    setCheck,
    model,
    setModel,
    effort,
    setEffort,
    price,
    ideas,
    loadIdeas,
    queue,
    task,
    replyRun,
  };
}

/** Claude's mark, beside its replies (as the canvas's chat has it). */
function ClaudeMark() {
  return (
    <span className="m3ag-mark" aria-hidden="true">
      <svg className="i" viewBox="0 0 24 24" fill="currentColor">
        <path d={LOGO.claude} />
      </svg>
    </span>
  );
}

const GONE = ['failed', 'canceled', 'cancelled', 'unknown'];
/** What reply `m` cost, from its run (which shares its id): the most it
    holds while it's written, then what it used once it settles
    ({ text, charge, settling }). Null before the run is read. */
function replyCost(m, job, now) {
  if (!job) return null;
  const charge = job.credits ?? 0;
  // One that failed after Claude worked on it cost what that used.
  if (GONE.includes(job.status) || m.status === 'failed')
    return ['failed', 'completed'].includes(job.status) && charge
      ? { text: fmtCost(charge), charge }
      : { text: 'Not charged', charge: 0 };
  if (job.status !== 'completed')
    return {
      text: charge ? `Up to ${fmtCost(charge)}` : 'Working…',
      settling: true,
    };
  const usd = job.usage?.usd;
  const due = usd == null ? null : Math.ceil(usd * 100 - 1e-6);
  if (due != null && due < charge)
    return now - (Date.parse(job.updated_at || job.created_at) || now) < 90000
      ? { text: 'Settling…', charge, settling: true }
      : { text: `Up to ${fmtCost(charge)}`, charge };
  return { text: fmtCost(charge), charge };
}
/** 6.8 → "6.8 s", 42 → "42 s", 72 → "1 m 12 s". */
function runTime(secs) {
  if (secs < 9.95) return secs.toFixed(1) + ' s';
  const t = Math.round(secs);
  return t < 60
    ? `${t} s`
    : `${Math.floor(t / 60)} m` + (t % 60 ? ` ${t % 60} s` : '');
}
/** How long reply `m` took: from its run's start to its last word. */
const tookOf = (m, job) =>
  m.status === 'done' && job?.created_at
    ? Math.max(
        0,
        (Date.parse(m.updated_at) - Date.parse(job.created_at)) / 1000,
      )
    : null;

const NO_JOBS = new Map();

/** The tab: `agent` (useDeckAgent), `a` the canvas's side, `picked` what's
    picked (names), `onUnpick`; `on` what a request is about ({ slide: the
    slide shown, from 1; whole: the whole deck }), switched by `onWhole`;
    a reply's change taken back with `onUndo` while `canUndo` (nothing
    changed since). */
export default function DeckAgent({
  agent,
  a,
  picked,
  onUnpick,
  on,
  onWhole,
  locked,
  canUndo,
  onUndo,
}) {
  const { openMenu, toast } = useUI();
  const [text, setText] = useState('');
  const [uploads, setUploads] = useState([]);
  const [mentions, setMentions] = useState([]);
  const [adding, setAdding] = useState(false);
  const [over, setOver] = useState(false);
  const field = useRef(null);
  const skillList = useSkills(a?.workspaceId).skills || [];
  // The "/" menu, as the canvas chat's ("/model" and "/effort" open those
  // chips' menus).
  const modelChip = useRef(null);
  const effortChip = useRef(null);
  const slash = useSlash({
    field,
    text,
    setText,
    skills: skillList,
    can: ['model', 'effort'],
    onAct: (act) => (act === 'model' ? modelChip : effortChip).current?.click(),
  });
  const thread = useRef(null);
  const list = useRef(null);
  const stick = useRef(true);
  const moved = useRef(0);
  const fileInput = useRef(null);
  const byHand = () => (moved.current = Date.now());
  const { messages, loading } = agent;
  // The thread follows a reply as it's written, unless you've scrolled up.
  const follow = useCallback(() => {
    const el = thread.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, []);
  useLayoutEffect(follow, [messages, follow]);
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(follow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [follow, messages.length > 0]);
  const can = !!a && !a.why && !locked;
  const busy = agent.sending || agent.waiting;
  // Before a thread starts, Sonnet's ideas for the deck.
  const { ideas, loadIdeas } = agent;
  const empty = !loading && !messages.length;
  useEffect(() => {
    if (can && empty) loadIdeas();
  }, [can, empty, loadIdeas]);

  async function addFiles(files) {
    const pics = [...files].filter((f) => /^image\//.test(f.type));
    if (!pics.length)
      return toast('Attach pictures: the agent can put them on slides.', {
        quiet: true,
      });
    const room = MAX_UPLOADS - uploads.length;
    if (!room) return;
    setAdding(true);
    try {
      const added = await a.upload(pics.slice(0, room));
      if (added.length)
        setUploads((u) => [...u, ...added].slice(0, MAX_UPLOADS));
    } finally {
      setAdding(false);
    }
  }
  const mention = (id) =>
    setMentions((m) =>
      m.includes(id)
        ? m.filter((x) => x !== id)
        : [...m, id].slice(0, MAX_MENTIONS),
    );
  // While it works (a reply, its checks), what's typed is queued above
  // the box, or steered (⌘↵).
  const { queue } = agent;
  const working = queue.working;
  const send = async (words = text, how = 'send') => {
    const was = { text: words, uploads, mentions };
    if (how !== 'send' && can && String(words).trim()) {
      queue.add(
        was.text,
        { uploads: was.uploads, mentions: was.mentions },
        { steer: how === 'steer' },
      );
      setText('');
      setUploads([]);
      setMentions([]);
      stick.current = true;
      return;
    }
    if (!String(words).trim() || busy || !can) return;
    setText('');
    setUploads([]);
    setMentions([]);
    stick.current = true;
    // (Sent on Claude after the plan refused it: out of the box.)
    const onSent = () => (
      setText((t) => (t === was.text ? '' : t)),
      setUploads((u) => (u === was.uploads ? [] : u)),
      setMentions((m) => (m === was.mentions ? [] : m))
    );
    if (
      !(await agent.send(was.text, {
        uploads: was.uploads,
        mentions: was.mentions,
        onSent,
      }))
    ) {
      setText((t) => t || was.text);
      setUploads((u) => (u.length ? u : was.uploads));
      setMentions((m) => (m.length ? m : was.mentions));
    }
  };
  const people = new Set(
    messages.filter((m) => m.role === 'user').map((m) => m.author_id),
  );
  const fileOf = (id) => a?.file(id);
  /** The model a reply's request picked. */
  const modelOfReply = (m) =>
    m.made?.model ||
    messages.findLast((x) => x.role === 'user' && x.created_at < m.created_at)
      ?.made?.deck?.model;
  // Each reply's run (it shares the reply's id), for what it cost.
  const replies = messages.filter((m) => m.role === 'assistant');
  const { replyRun } = agent;
  const now = Date.now();
  const [, setNow] = useState(0);
  const settling = replies.some(
    (m) => replyCost(m, replyRun(m.id), now)?.settling,
  );
  useEffect(() => {
    if (!settling) return;
    const t = setTimeout(() => setNow((n) => n + 1), 5000);
    return () => clearTimeout(t);
  });
  // A request with its checks: what it came to, under its last reply.
  const totals = new Map();
  {
    let group = null;
    const close = () => {
      const last = group?.replies.at(-1);
      if (!last || group.replies.length < 2 || group.replies.some(replying))
        return;
      const costs = group.replies.map((r) => replyCost(r, replyRun(r.id), now));
      if (costs.some((c) => !c || c.settling)) return;
      totals.set(last.id, {
        n: group.replies.length,
        credits: costs.reduce((t, c) => t + (c.charge || 0), 0),
        secs: Math.max(
          0,
          (Date.parse(last.updated_at) - Date.parse(group.at)) / 1000,
        ),
      });
    };
    for (const m of messages) {
      if (m.role === 'user' && !m.made?.deck?.check) {
        close();
        group = { at: m.created_at, replies: [] };
      } else if (m.role === 'assistant') group?.replies.push(m);
    }
    close();
  }
  const price = agent.price;
  return (
    <div
      className="dz-agent m3ag dk-agent"
      onDragOver={(e) => {
        if (!can || ![...(e.dataTransfer?.types || [])].includes('Files'))
          return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) =>
        !e.currentTarget.contains(e.relatedTarget) && setOver(false)
      }
      onDrop={(e) => {
        if (!can || !e.dataTransfer?.files?.length) return;
        e.preventDefault();
        setOver(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      <div
        className="dz-thread"
        ref={thread}
        aria-live="polite"
        onWheel={byHand}
        onTouchMove={byHand}
        onKeyDown={byHand}
        onPointerDown={byHand}
        onScroll={(e) => {
          const t = e.currentTarget;
          const near = t.scrollHeight - t.scrollTop - t.clientHeight < 80;
          if (near || Date.now() - moved.current < 800) stick.current = near;
        }}
      >
        {loading && !messages.length ? (
          <span className="spin dz-thread-spin" aria-label="Loading" />
        ) : !messages.length ? (
          <div className="dz-agent-empty">
            <Icon name="wand" />
            <b>
              {on.whole
                ? 'Ask the agent to change these slides'
                : `Ask the agent to change slide ${on.slide}`}
            </b>
            <p>
              It works on the slide you’re on, or what you pick there; switch to
              Whole deck under the box for changes across slides. It rewrites
              words, adds, reorders and removes slides, changes layouts and
              styles, makes tables and charts, writes speaker notes and changes
              the theme, as one step you can undo. Then it looks at the slides
              it changed and fixes what’s off. Attach pictures to put on slides,
              or mention nodes from the canvas.
            </p>
            {can && (
              <div className="m3ag-ideas" aria-busy={ideas.busy || undefined}>
                <div className="m3ag-ideas-h">
                  <ClaudeMark />
                  <b>
                    {ideas.busy
                      ? 'Claude Sonnet 5.6 is reading the deck…'
                      : 'Ideas from Claude Sonnet 5.6'}
                  </b>
                  {(ideas.list.length > 0 || ideas.error) && (
                    <button
                      type="button"
                      className="fz-ideas-more"
                      disabled={ideas.busy}
                      onClick={() => loadIdeas(true)}
                    >
                      <Icon name="shuffle" />
                      {ideas.error && !ideas.list.length ? 'Try again' : 'More'}
                    </button>
                  )}
                </div>
                {ideas.busy || (!ideas.list.length && !ideas.error) ? (
                  [0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className="dz-sugg m3ag-idea-wait"
                      aria-hidden="true"
                    />
                  ))
                ) : ideas.error && !ideas.list.length ? (
                  <p className="m3ag-ideas-note">{ideas.error}</p>
                ) : (
                  ideas.list.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={'dz-sugg' + (s === text ? ' on' : '')}
                      onClick={() => {
                        setText(s);
                        field.current?.focus();
                      }}
                    >
                      {s}
                    </button>
                  ))
                )}
                {ideas.error && ideas.list.length > 0 && (
                  <p className="m3ag-ideas-note">{ideas.error}</p>
                )}
                {!ideas.busy && ideas.list.length > 0 && (
                  <p className="m3ag-ideas-note">
                    Suggested for this deck. Click one to put it in the box.
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="m3ag-list" ref={list}>
            {messages.map((m) => {
              if (m.role === 'user') {
                const check = m.made?.deck?.check;
                const step = m.made?.task?.carry ? m.made.task.step : 0;
                if (check)
                  return (
                    <p key={m.id} className="m3ag-line m3ag-check">
                      <Icon name="eye" />
                      {step
                        ? `Step ${step} · looking at the slides it changed`
                        : `Looking at the slides it changed${MAX_CHECKS > 1 ? ` (${check} of ${MAX_CHECKS})` : ''}`}
                    </p>
                  );
                const files = (m.attachments || []).filter((x) => x.asset);
                const nodes = (m.attachments || []).filter((x) => x.node);
                return (
                  <div key={m.id} className="dz-turn m3ag-turn">
                    {people.size > 1 && (
                      <small className="m3ag-by">
                        {m.author_id === a?.user?.id
                          ? 'You'
                          : a?.nameOf?.(m.author_id) || 'Someone'}
                      </small>
                    )}
                    {(files.length > 0 || nodes.length > 0) && (
                      <span className="m3ag-sent">
                        {files.map((x) => {
                          const f = fileOf(x.asset);
                          return f && (f.thumb || f.url) ? (
                            <img
                              key={x.asset}
                              src={f.thumb || f.url}
                              alt={f.name || ''}
                            />
                          ) : (
                            <Icon key={x.asset} name="image" />
                          );
                        })}
                        {nodes.map((x) => (
                          <span key={x.node} className="chip">
                            @{a?.nodeName(x.node) || 'a node'}
                          </span>
                        ))}
                      </span>
                    )}
                    <p className="dz-ask">{m.text}</p>
                    {m.pending && <small className="m3ag-by">Sending…</small>}
                  </div>
                );
              }
              const rec = agent.recs.get(m.id);
              return (
                <div key={m.id} className="m3ag-reply">
                  <div className="m3ag-h">
                    <ClaudeMark plan={false} />
                    <b>{'Claude'}</b>
                    {!replying(m) && (
                      <time>
                        {ago(m.updated_at) === 'now'
                          ? 'just now'
                          : ago(m.updated_at)}
                      </time>
                    )}
                  </div>
                  {m.text || m.plan?.deck?.summary ? (
                    <div
                      className={
                        'lv-chat-md m3ag-md' +
                        (m.status === 'writing' ? ' typing' : '')
                      }
                    >
                      <Markdown
                        text={m.text || m.plan.deck.summary}
                        link={a?.link}
                      />
                    </div>
                  ) : replying(m) ? (
                    <p className="m3ag-line">
                      <span className="spin" />
                      {m.status === 'writing'
                        ? 'Working on it…'
                        : 'Reading the deck…'}
                    </p>
                  ) : null}
                  {/* Its work with Fil's tools, as in the canvas's chat (AgentWork.jsx). */}
                  <AgentWork
                    m={m}
                    user={a?.user}
                    chatId={agent.chatId}
                    mine={
                      !!a?.user && askerOf(agent.messages, m) === a?.user.id
                    }
                    editable={can}
                    source={() => a?.source}
                    onRan={(row) => agent.merge([row])}
                  />
                  {m.status === 'failed' && (
                    <div className="m3ag-line is-bad" role="alert">
                      <Icon name="warn" />
                      <span>
                        {m.error || 'The reply couldn’t be finished.'}
                      </span>
                      {can && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => agent.retry(m)}
                        >
                          Try again
                        </button>
                      )}
                    </div>
                  )}
                  {rec && rec.count > 0 && (
                    <p className="m3ag-did">
                      <Icon name="check" />
                      {`${rec.count} change${rec.count === 1 ? '' : 's'}`}
                      {canUndo(rec.step) && (
                        <button
                          type="button"
                          className="m3ag-undo"
                          onClick={() => onUndo(rec.step)}
                        >
                          Undo
                        </button>
                      )}
                    </p>
                  )}
                  {rec && rec.notes.length > 0 && (
                    <ul className="m3ag-notes">
                      {rec.notes.slice(0, 4).map((n, i) => (
                        <li key={i}>
                          <Icon name="warn" />
                          {n}
                        </li>
                      ))}
                    </ul>
                  )}
                  {(() => {
                    const job = replyRun(m.id);
                    const cost = replyCost(m, job, now);
                    const secs = tookOf(m, job);
                    const total = totals.get(m.id);
                    if (!cost && !total) return null;
                    return (
                      <>
                        {cost && (
                          <p className="m3ag-spent">
                            <span>{nameOfModel(modelOfReply(m))}</span>
                            {secs != null && (
                              <span data-tip="Time it took">
                                <Icon name="clock" />
                                {runTime(secs)}
                              </span>
                            )}
                            <span
                              className={
                                cost.settling ? 'is-settling' : undefined
                              }
                              data-tip="What Claude read and wrote: the changes themselves are free"
                            >
                              {cost.text}
                            </span>
                          </p>
                        )}
                        {total && (
                          <p className="m3ag-total">{`In all · ${total.n} replies with its checks · ${fmtCost(total.credits)} · ${runTime(total.secs)}`}</p>
                        )}
                      </>
                    );
                  })()}
                  {m.status === 'done' && m.plan?.options?.length > 0 && (
                    <div className="dz-did">
                      <Icon name="spark" />
                      <span>
                        New nodes to make
                        <small>Confirm them in the canvas’s chat.</small>
                      </span>
                      {a?.openChat && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => a.openChat(agent.chatId)}
                        >
                          Open chat
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {can ? (
        <form
          className="dz-composer m3ag-box"
          onSubmit={(e) => {
            e.preventDefault();
            send(text, working ? 'queue' : 'send');
          }}
        >
          {/* The task it's working through, then what's queued while it
              works, first to go on top. */}
          {agent.task.task && (
            <TaskBar
              className="is-agent"
              task={agent.task.task}
              spent={agent.task.spent}
              onStop={agent.task.stop}
              onContinue={agent.task.resume}
              onClose={agent.task.close}
            />
          )}
          <QueuedList
            q={queue}
            onEdit={(x) => {
              setText((t) =>
                (t.trim() ? `${x.text}\n\n${t}` : x.text).slice(0, MAX_TEXT),
              );
              setUploads((u) =>
                [
                  ...u,
                  ...(x.with?.uploads || []).filter(
                    (y) => !u.some((z) => z.id === y.id),
                  ),
                ].slice(0, MAX_UPLOADS),
              );
              setMentions((m) =>
                [
                  ...m,
                  ...(x.with?.mentions || []).filter((y) => !m.includes(y)),
                ].slice(0, MAX_MENTIONS),
              );
              requestAnimationFrame(() => field.current?.focus());
            }}
          />
          <div
            className={'dz-cbox' + (over ? ' is-over' : '')}
            onClick={(e) =>
              e.target === e.currentTarget && field.current?.focus()
            }
          >
            <div className="m3ag-att">
              {/* What it's about: the slide shown, or the whole deck. */}
              <span
                className="dk-ag-on"
                role="group"
                aria-label="What it changes"
              >
                <button
                  type="button"
                  className={!on.whole ? 'on' : ''}
                  aria-pressed={!on.whole}
                  onClick={() => onWhole(false)}
                >
                  <Icon name="square" />
                  Slide {on.slide}
                </button>
                <button
                  type="button"
                  className={on.whole ? 'on' : ''}
                  aria-pressed={on.whole}
                  onClick={() => onWhole(true)}
                >
                  <Icon name="slides" />
                  Whole deck
                </button>
              </span>
              {picked.length > 0 && !on.whole && (
                <span
                  className="dz-focus m3ag-ctx"
                  data-tip="“This” means what’s picked"
                >
                  <Icon name="pointer" />
                  <span className="lv-ellipsis">
                    {picked.length > 2
                      ? `${picked.slice(0, 2).join(', ')} +${picked.length - 2}`
                      : picked.join(', ')}
                  </span>
                  <button
                    type="button"
                    aria-label="Let go of what’s picked"
                    onClick={onUnpick}
                  >
                    <Icon name="x" />
                  </button>
                </span>
              )}
              {uploads.map((u) => {
                const f = fileOf(u.id) || u;
                return (
                  <span key={u.id} className="m3ag-file" data-tip={f.name}>
                    {f.thumb || f.url ? (
                      <img src={f.thumb || f.url} alt="" />
                    ) : (
                      <Icon name="image" />
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${f.name || 'this picture'}`}
                      onClick={() =>
                        setUploads((list) => list.filter((x) => x.id !== u.id))
                      }
                    >
                      <Icon name="x" />
                    </button>
                  </span>
                );
              })}
              {adding && (
                <span className="m3ag-file">
                  <span className="spin" />
                </span>
              )}
              {mentions.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="chip m3ag-tag"
                  aria-label={`Stop mentioning ${a.nodeName(id)}`}
                  onClick={() => mention(id)}
                >
                  @{a.nodeName(id) || 'a node'}
                  <Icon name="x" />
                </button>
              ))}
            </div>
            <textarea
              ref={field}
              rows={3}
              value={text}
              maxLength={MAX_TEXT}
              placeholder={
                working
                  ? `While it works: ↵ queues, ${STEER_KEY} steers`
                  : on.whole
                    ? 'What should change in these slides?'
                    : picked.length
                      ? `What should change in ${picked.length === 1 ? 'it' : 'them'}?`
                      : `What should change on slide ${on.slide}?`
              }
              aria-label="Ask the agent"
              onChange={(e) => {
                setText(e.target.value);
                slash.look(e.target);
              }}
              onSelect={(e) => slash.look(e.target)}
              onBlur={slash.close}
              onPaste={(e) => {
                const files = [...(e.clipboardData?.files || [])];
                if (files.length) {
                  e.preventDefault();
                  addFiles(files);
                }
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (slash.keyDown(e)) return;
                // Esc leaves the box: the keys go back to the editor.
                if (e.key === 'Escape') e.currentTarget.blur();
                // ↵ sends (while it works, queues; ⌘↵ steers), ⇧↵ starts a new line.
                const how = enterAction(e, working);
                if (how) {
                  e.preventDefault();
                  send(text, how);
                }
              }}
            />
            {slash.menu}
            <div className="dz-cbar">
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  addFiles(e.target.files || []);
                  e.target.value = '';
                }}
              />
              {/* The +, as the canvas chat's: pictures, a node to mention, a skill
                  or a request's start. */}
              <button
                type="button"
                className="dz-pick dz-attach"
                aria-label="Add pictures, mentions and skills"
                aria-haspopup="menu"
                data-tip="Add"
                onClick={(e) => (
                  loadSkills(a?.workspaceId),
                  openMenu(
                    e.currentTarget,
                    plusItems({
                      files: {
                        label: 'Add pictures',
                        disabled: uploads.length >= MAX_UPLOADS,
                      },
                      mentions: a.mentionItems(mentions),
                      skills: skillList,
                    }),
                    plusPick({
                      files: () => fileInput.current?.click(),
                      mention,
                      text,
                      setText,
                      field,
                    }),
                  )
                )}
              >
                <Icon name="plus" />
              </button>
              {/* Ask first or Auto in this thread, as the chat's box has it. */}
              {agent.chatId && (
                <ApprovalChip user={a?.user} chatId={agent.chatId} bare />
              )}
              <button
                ref={modelChip}
                type="button"
                className="chip dz-model"
                aria-haspopup="menu"
                data-tip={nameOfModel(agent.model)}
                onClick={(e) =>
                  openMenu(
                    e.currentTarget,
                    agentModelMenu(MODELS, {
                      current: agent.model,
                      price: (v) => a.prices?.[v] && fmtCost(a.prices[v]),
                    }),
                    agent.setModel,
                  )
                }
              >
                <ModelLogo />
                <span>{nameOfModel(agent.model)}</span>
              </button>
              <button
                ref={effortChip}
                type="button"
                className="chip"
                aria-haspopup="menu"
                aria-label={`Effort: ${effortWordOf(EFFORTS, agent.effort)}`}
                data-tip={effortWordOf(EFFORTS, agent.effort)}
                onClick={(e) =>
                  openMenu(
                    e.currentTarget,
                    effortRows(EFFORTS, agent.effort),
                    agent.setEffort,
                  )
                }
              >
                <EffortBars v={agent.effort} />
              </button>
              <span className="sp" />
              {/* The most a reply can cost, by Send, as the canvas chat has it. */}
              {price > 0 && (
                <small
                  className="node-cost lv-price lv-chat-price dz-price"
                  data-tip="Billed to your Anthropic account for what Claude reads and writes, usually a few cents. Each check is a reply. The changes it makes are free."
                >
                  ≤{fmtCost(price)}
                </small>
              )}
              {working ? (
                <button
                  type="submit"
                  className="btn btn-primary dz-send"
                  aria-label="Queue"
                  disabled={!text.trim()}
                  aria-busy={(busy && !text.trim()) || undefined}
                  data-tip="Queue"
                  data-key="↵"
                >
                  {busy && !text.trim() ? (
                    <span className="spin" />
                  ) : (
                    <Icon name="arrow-u" />
                  )}
                </button>
              ) : (
                <button
                  type="submit"
                  className="btn btn-primary dz-send"
                  aria-label="Send"
                  disabled={!text.trim() || busy}
                  aria-busy={busy || undefined}
                  data-tip={
                    busy
                      ? 'Claude is replying'
                      : price
                        ? `Send · Enter · up to ${fmtCost(price)}`
                        : 'Send · Enter'
                  }
                >
                  {busy ? <span className="spin" /> : <Icon name="arrow-u" />}
                </button>
              )}
            </div>
          </div>
          <div className="dz-cost-row">
            <label className="dz-auto is-foot">
              <input
                type="checkbox"
                checked={agent.checks}
                onChange={(e) => agent.setCheck(e.target.checked)}
              />
              Checks its work
            </label>
          </div>
        </form>
      ) : (
        <p className="m3ag-why">
          {a?.why ||
            (locked
              ? 'Back to the current version to ask the agent.'
              : 'The agent isn’t available here.')}
        </p>
      )}
    </div>
  );
}

import { money } from '../../data/money.js';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Icon, ago, useUI, lazyPart } from '../ui.jsx';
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
import { Markdown } from '../markdown.jsx';
import { MakerMark, modelItems, fmtCost } from '../media.jsx';
import { LOGO } from '../../data/icons.js';
import { useMessages, useRuns, replying } from '../chats.js';
import { useLastModels, saveLastModels } from '../lastModels.js';
import * as E from './edit.js';
import {
  askFrom,
  applyReply,
  followReply,
  followRun,
  madeHere,
  runsText,
  startersFor,
} from './agent.js';
import { KIND_WORD, mediumOf, runFor, usualModel } from './makeRun.js';
import { useCapQuote } from './CaptionServices.jsx';
import {
  useAgentQueue,
  enterAction,
  steerNext,
  STEER_KEY,
} from '../agentQueue.js';
import { QueuedList } from '../AgentQueue.jsx';
import { decide, inLoop, loopApproval } from '../approvals.js';
import {
  useApproval,
  ApprovalChip,
  RememberBox,
  AutoTag,
  allowChat,
} from '../Approvals.jsx';
import { useAgentTask, replySpent } from '../agentTask.js';
import TaskBar from '../ChatTask.jsx';
import { agentModel, agentModelMenu, agentModelName } from '../agentModels.js';
import { AgentWork, askerOf } from '../AgentWork.jsx';
// A reply's capture of the screen, loaded with the first.
const CaptureCard = lazyPart(() => import('../CaptureCard.jsx'));

/* The video editor's Agent tab, beside its Inspector: the canvas's chat
   (server/chat.js), asked from inside the editor. Each video edit has a
   chat of its own on its canvas (its id kept on the node as `agentChat`),
   so the same thread is in the canvas's Chat tab too, with the same
   Claude and history. A message brings the editor's view
   (server/videoAgent.js): Claude reads every clip, the captions word by
   word, the playhead and what's picked, and answers with a video edit,
   made here as soon as it arrives as one step to undo (agent.js), shown
   in the thread with Undo. Captions cost money, so their price is asked
   in the thread first, and so are new pictures, videos and motion design a
   reply asks for its clips (one Make for all, each with its model and
   price), which then run as the inspector's Generate runs them and go in
   their clips' places once made, their progress shown in the thread. The
   editor (VideoEditor.jsx) holds the agent (useVideoAgent), so a reply
   that lands while the Inspector is shown is still made. A reply that
   records the screen or takes a screenshot (CaptureCard.jsx) asks for
   Start in the thread, and what it takes goes into the video at the
   playhead (the editor's ops.capture). A request is a task (agentTask.js):
   when Claude says there's more to it, once its edit is made and what it
   asked for is made, the tab shows Claude the edit again and it takes the
   next step, until it's done or the task's budget or steps run out
   (Settings › Agents), with Stop and Continue above the box. */

const NO_JOBS = new Map();

const MAX_TEXT = 4000;
// The Claude a message may pick (server/videoAgent.js AGENT_MODELS), the
// canvas chat's own.
const MODELS = [['claude-sonnet-5-5', 'Sonnet 5.5', 'The canvas chat’s own']];
const MODEL_KEY = 'fil.video.agentModel';
// How much a reply thinks (server/videoAgent.js AGENT_EFFORTS): Balanced to
// start, as a request may touch every scene.
export const EFFORTS = [
  ['low', 'Quick', 'Small, exact changes'],
  ['medium', 'Balanced', 'A few connected changes'],
  ['high', 'Thorough', 'Bigger edits across the video, more care'],
];
const EFFORT_KEY = 'fil.video.agentEffort';
const readEffort = () => {
  try {
    const v = localStorage.getItem(EFFORT_KEY);
    return EFFORTS.some(([e]) => e === v) ? v : 'medium';
  } catch {
    return 'medium';
  }
};
const readModel = () => {
  try {
    return localStorage.getItem(MODEL_KEY) || MODELS[0][0];
  } catch {
    return MODELS[0][0];
  }
};

/** The agent for the editor: `host.agent` is the canvas's side
    (WorkspaceCanvas.jsx videoHost); `editRef`, `hist`, `selRef`, `clock`,
    `change`, `step` and `flush` the editor's; `shown` whether the Agent
    tab is (a reply made while it isn't says so, with Undo, or with `show`
    to see what it asks to make). */
export function useVideoAgent({
  host,
  editRef,
  hist,
  selRef,
  clock,
  change,
  step,
  flush,
  ops,
  toast,
  shown = true,
  show = () => {},
}) {
  const a = host.agent || null;
  // A new chat has its id before its first message makes it.
  const [fresh] = useState(() => crypto.randomUUID());
  const chatId = a?.chat || fresh;
  const { messages, loading, merge, remove } = useMessages(a ? chatId : null);
  const [sending, setSending] = useState(false);
  const [picked, setPicked] = useState(readModel);
  const model = agentModel(picked, MODELS);
  // The most a reply can cost.
  const price = a?.price || 0;
  const setModel = (v) => {
    setPicked(v);
    try {
      localStorage.setItem(MODEL_KEY, v);
    } catch {
      /* kept for this visit */
    }
  };
  const [effort, setEffortId] = useState(readEffort);
  const setEffort = (v) => {
    setEffortId(v);
    try {
      localStorage.setItem(EFFORT_KEY, v);
    } catch {
      /* kept for this visit */
    }
  };
  // Messages sent from this editor: their replies are made here.
  const sent = useRef(new Set());
  // Replies made here, by id: { before, after, done, missed, captions,
  // runs, ask }.
  const recs = useRef(new Map());
  const [, setTick] = useState(0);
  const aRef = useRef(a);
  aRef.current = a;
  const live = useRef({ shown, step, toast, show, making: host.making || [] });
  live.current = { shown, step, toast, show, making: host.making || [] };

  /** Reply `m`'s video edit made in the edit as it is now, one step. */
  const make = useCallback(
    (m) => {
      const ag = aRef.current;
      const v = m.plan?.video;
      if (!ag || !v || recs.current.has(m.id)) return;
      const before = editRef.current;
      let r;
      try {
        r = applyReply(before, v, { item: ag.item, items: ag.items });
      } catch (e) {
        r = {
          edit: before,
          done: 0,
          missed: [{ op: 'edit', error: e.message || 'It couldn’t be made.' }],
          captions: null,
        };
      }
      const rec = {
        before: null,
        after: null,
        done: r.done,
        missed: r.missed,
        captions: r.captions,
        runs: r.runs?.length ? r.runs.map((x) => ({ ...x })) : null,
        tighten: r.tighten,
        ask: null,
      };
      if (r.edit !== before) {
        change(r.edit);
        rec.before = before;
        rec.after = editRef.current;
      }
      // Made while the Inspector shows: said, with Undo, or with the way to
      // what it asks to make (nothing's made until that's answered).
      const { shown: seen, step: back, toast: say, show: open } = live.current;
      // Pauses or filler words: listed in Tighten, to check before they go.
      if (rec.tighten) ops.openTighten(rec.tighten);
      // Scenes opened as layers, one after another.
      if (r.layers?.length && ops.openLayers)
        (async () => {
          for (const id of r.layers) await ops.openLayers(id);
        })();
      if (!seen && rec.runs)
        say(
          `The agent ${rec.before ? 'changed the video and ' : ''}asks to make ${runsText(rec.runs)}: its price is in the Agent tab.`,
          { quiet: true, action: { label: 'Show', run: open } },
        );
      // Its Undo takes back this change only: changed since, it says so.
      else if (!seen && rec.before)
        say(`The agent changed the video${v.summary ? `: ${v.summary}` : ''}`, {
          quiet: true,
          action: {
            label: 'Undo',
            run: () =>
              !hist ||
              followReply(rec, editRef.current, hist.current) === 'undo'
                ? back(true)
                : say(
                    'The video has changed since the agent’s edit, so it isn’t undone on its own. ⌘Z steps back.',
                    { quiet: true },
                  ),
          },
        });
      recs.current.set(m.id, rec);
      // Marked on the node, so the canvas's chat says it's done.
      ag.made(m.id);
      if (v.export)
        flush().then(
          (ok) => ok && ag.exportNow(v.export === true ? 'mp4' : v.export),
        );
      setTick((n) => n + 1);
    },
    [change, editRef, flush, ops],
  );
  // A reply to a message sent here, once it's written: made at once,
  // before it's drawn (else its card shows Apply for a frame).
  useLayoutEffect(() => {
    if (!a) return;
    for (const m of messages) {
      if (
        m.role !== 'assistant' ||
        m.status !== 'done' ||
        !m.plan?.video ||
        recs.current.has(m.id)
      )
        continue;
      if (madeHere(m, a) || (m.plan.video.to && m.plan.video.to !== a.node))
        continue;
      const ask = messages.findLast(
        (x) => x.role === 'user' && x.created_at < m.created_at,
      );
      if (ask && sent.current.has(ask.id)) make(m);
    }
  }, [messages, a, make]);

  // The runs replies asked for, followed as they're made, the Agent tab
  // shown or not (its node, how it ended).
  const runSig = (host.making || [])
    .map((m) => `${m.job}:${m.status}:${m.asset ? 1 : 0}`)
    .join('|');
  useEffect(() => {
    for (const rec of recs.current.values())
      for (const r of rec.runs || [])
        if (r.job) followRun(r, live.current.making, editRef.current);
  }, [runSig, editRef]);

  const waiting = messages.some(replying);
  /** Sends `words`: a message of the person's starts the task or joins
      the one going; one the task sends on its own carries `task` (what it
      tells the server). */
  async function send(words, { task: carried = null } = {}) {
    const text = String(words || '').trim();
    if (!a || !text || sending) return false;
    if (a.why) return (toast(a.why, { bad: true }), false);
    if (waiting)
      return (
        toast('The agent is still replying. Send this once it’s done.', {
          quiet: true,
        }),
        false
      );
    const id = crypto.randomUUID();
    const video = {
      node: a.node,
      ...askFrom(editRef.current, selRef.current, clock.get()),
      effort,
    };
    const step = carried
      ? { info: carried, undo: () => {} }
      : task.begin({ id, words: text });
    sent.current.add(id);
    setSending(true);
    merge([
      {
        id,
        chat_id: chatId,
        role: 'user',
        author_id: a.user?.id,
        text,
        attachments: [],
        made: { video, task: step.info },
        created_at: new Date().toISOString(),
        pending: true,
      },
    ]);
    try {
      // Kept on the node from the first message, so the thread comes back.
      if (!a.chat) a.keep(chatId);
      // The server reads the edit as it's shown here.
      await flush();
      const out = await a.send({
        chatId,
        messageId: id,
        text,
        video,
        task: step.info,
      });
      if (out.messages)
        merge(out.messages.map((r) => ({ ...r, pending: false })));
      return true;
    } catch (e) {
      remove(id);
      sent.current.delete(id);
      step.undo();
      toast(e.message || 'The message couldn’t be sent.', {
        bad: true,
        provider: e.provider,
      });
      return false;
    } finally {
      setSending(false);
    }
  }
  /** Writes failed reply `m` again. */
  async function retry(m) {
    const ask = messages.findLast(
      (x) => x.role === 'user' && x.created_at < m.created_at,
    );
    try {
      const out = await a.retry(m.id);
      // Its new reply is made here too.
      if (ask) sent.current.add(ask.id);
      if (out.replaced) remove(out.replaced);
      if (out.message) merge([out.message]);
    } catch (e) {
      toast(e.message, { bad: true });
    }
  }
  // The request's task (agentTask.js): a reply's edit, made here, and
  // what it asked to make (pictures and videos for its clips, captions, a
  // capture) are a step; once they're made and Claude said there's more,
  // it's shown the edit again for the next. What asks first holds it.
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
    const p = last.plan || {};
    const v =
      p.video && (!p.video.to || p.video.to === a?.node) ? p.video : null;
    const rec = recs.current.get(last.id);
    // (Written, and about to be made here.)
    if (mine && v && !rec) return { id: last.id, reply: 'writing' };
    const s = {
      id: last.id,
      own: mine,
      reply: 'done',
      more: !!p.more,
      started: false,
      running: false,
      waiting: '',
      failed: false,
    };
    let tried = 0,
      bad = 0;
    // Its edit (one made before this visit, as it said).
    if (rec ? rec.before || rec.missed.length : v) {
      tried++;
      if (rec && !rec.before) bad++;
    }
    // New pictures and videos for its clips: asked first, then made.
    if (rec?.runs) {
      if (!rec.ask) s.waiting ||= 'run';
      else if (rec.ask === 'yes')
        for (const r of rec.runs) {
          const st = followRun(r, live.current.making, editRef.current);
          tried++;
          if (st === 'bad' || st === 'no') bad++;
          else if (!['in', 'away'].includes(st)) s.running = true;
        }
    }
    if (rec?.captions) {
      if (!rec.captions.answered) s.waiting ||= 'captions';
      else if (rec.captions.answered === 'yes') tried++;
    }
    // Cuts to check in Tighten, when Claude goes on after them.
    if (rec?.tighten && s.more) s.waiting ||= 'tighten';
    // A capture, started by the person.
    if (p.capture) {
      if (editRef.current.clips.some((c) => c.captured === last.id)) tried++;
      else s.waiting ||= 'capture';
    }
    s.started = tried > 0;
    s.failed = tried > 0 && bad === tried;
    return s;
  };
  const spentOf = (t) =>
    taskMessages(t).reduce((n, m) => {
      if (m.role !== 'assistant') return n;
      const rec = recs.current.get(m.id);
      const runs =
        rec?.ask === 'yes'
          ? rec.runs.reduce(
              (k, r) => k + (r.job && r.state !== 'bad' ? r.cost || 0 : 0),
              0,
            )
          : 0;
      const caps =
        rec?.captions?.answered === 'yes' ? rec.captions.cost || 0 : 0;
      return n + replySpent(m, replyRun(m.id), price) + runs + caps;
    }, 0);
  const task = useAgentTask({
    key: a?.node ? 'video:' + a.node : null,
    user: a?.user,
    stepOf,
    spentOf,
    hold: price,
    busy: sending,
    steered: steerNext(a?.node ? 'video:' + a.node : null),
    // The edit as it is now, shown again: what the last step couldn't do.
    carry: (next, info, s) => {
      const rec = recs.current.get(s.id);
      const missed = rec?.missed?.length
        ? ` These changes couldn’t be made: ${rec.missed.map((x) => x.error).join('; ')}`
        : '';
      return send(`Carry on.${missed}`, { task: info });
    },
  });
  // Messages typed while it replies (agentQueue.js): each sent once it's
  // done and its task isn't going on; one steered goes first, the moment
  // the reply is written, as the task's next step.
  const between = !!a && !a.why && !sending && !waiting;
  const queue = useAgentQueue({
    key: a?.node ? 'video:' + a.node : null,
    free: between && task.task?.state !== 'running',
    open: between,
    send: (x) => send(x.text),
  });
  return {
    on: !!a,
    chatId,
    messages,
    merge,
    loading,
    sending,
    waiting,
    send,
    queue,
    task,
    retry,
    model,
    setModel,
    effort,
    setEffort,
    price,
    make,
    recs: recs.current,
    tick: () => setTick((n) => n + 1),
    ops,
  };
}

/** Claude's mark, beside its replies (as the canvas's chat has it). */
function ClaudeMark() {
  return (
    <span className="ve-ag-mark" aria-hidden="true">
      <svg className="i" viewBox="0 0 24 24" fill="currentColor">
        <path d={LOGO.claude} />
      </svg>
    </span>
  );
}

/** Captions a reply asked for: their price, asked here before they're
    made (ops.capQuote, capStart in VideoEditor.jsx). */
function CaptionsAsk({
  rec,
  ops,
  can,
  onDone,
  user,
  chatId,
  left = Infinity,
  loop = false,
}) {
  const want = rec.captions;
  const [starting, setStarting] = useState(false);
  const [keep, setKeep] = useState(true);
  // Priced again before the price runs out, and after a start it refused.
  const { quote, why, again } = useCapQuote(ops, want.only, {
    on: can && !want.answered,
    service: want.service,
  });
  // Answered once the run has started (or one was on its way already): a
  // start that fails leaves the question, its toast saying why.
  const answer = async (yes) => {
    if (starting) return;
    if (yes) {
      setStarting(true);
      const ok = await ops.capStart(want.only, quote, want.service);
      setStarting(false);
      if (ok === false) again();
      if (!ok) return;
    }
    want.answered = yes ? 'yes' : 'no';
    // (What they hold, for the task's spend.)
    if (yes) want.cost = quote?.credits || 0;
    onDone();
  };
  // Once paid runs are on auto in this chat (approvals.js), within the
  // most a run may hold and what its task has left, they start as soon as
  // they're priced, once.
  // (In a loop, its budget is the OK: approvals.js loopApproval.)
  const a = loopApproval(useApproval(user, chatId), loop);
  const d = decide(a, quote?.credits, left);
  useEffect(() => {
    if (!quote || !can || why || want.answered || want.weighed) return;
    want.weighed = true;
    if (!d.auto) return;
    want.auto = true;
    answer(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote]);
  if (want.answered)
    return (
      <p className="ve-ag-line">
        <Icon name={want.answered === 'yes' ? 'check' : 'minus'} />
        {want.answered === 'yes'
          ? 'Captions on their way: they show on the timeline once made.'
          : 'Captions not made.'}
        {want.answered === 'yes' && want.auto && <AutoTag />}
      </p>
    );
  return (
    <div
      className="dz-approve ve-ag-ask"
      role="group"
      aria-label="Make captions"
    >
      <div className="dz-approve-h">
        <Icon name="captions" />
        <b>Make captions?</b>
      </div>
      <p>
        {!can
          ? 'Captions need generation on for this account.'
          : why ||
            (quote
              ? `From what’s said in ${quote.sounds} ${quote.sounds === 1 ? 'sound' : 'sounds'}, timed to each word.`
              : 'Pricing them…')}
      </p>
      {can && !why && (
        <div className="dz-approve-row">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!quote || starting}
            onClick={() => {
              if (keep && a.mode === 'ask') allowChat(user, chatId);
              answer(true);
            }}
          >
            <Icon name="captions" />
            {starting
              ? 'Starting…'
              : quote
                ? `Make captions · ${money(quote.credits)}`
                : 'Make captions'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={starting}
            onClick={() => answer(false)}
          >
            Not now
          </button>
        </div>
      )}
      {can && !why && quote && (
        <RememberBox
          a={a}
          why={d.why}
          left={left}
          keep={keep}
          setKeep={setKeep}
        />
      )}
    </div>
  );
}

/** Pauses or filler words a reply asked to remove: listed in the editor's
    Tighten (TightenPanel.jsx), to check before they're cut. */
function TightenAsk({ want, ops }) {
  const pauses = want.op === 'pauses';
  return (
    <div
      className="dz-approve ve-ag-ask"
      role="group"
      aria-label={pauses ? 'Remove pauses' : 'Remove filler words'}
    >
      <div className="dz-approve-h">
        <Icon name="scissors" />
        <b>{pauses ? 'Remove pauses?' : 'Remove filler words?'}</b>
      </div>
      <p>
        {pauses
          ? 'Each pause is listed in Tighten, measured from the sound, to check before it’s cut.'
          : 'Each filler word is listed in Tighten, with what’s said around it, to check before it’s cut.'}
      </p>
      <div className="dz-approve-row">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={() => ops.openTighten(want)}
        >
          <Icon name="scissors" />
          Check the cuts
        </button>
      </div>
    </div>
  );
}

const RUN_ICON = { image: 'image', video: 'film', motion: 'code' };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** New pictures, videos and motion design a reply asked for its clips
    (agent.js runsOf): each with its model (another can be picked) and
    price, asked here with one Make for all, as the inspector's Generate
    asks with its button. Made, each runs on the canvas as Generate's do
    (VideoEditor's media.make) and goes in its clip's place once it's
    done; the thread follows each to there (agent.js followRun). */
function RunsAsk({
  rec,
  media,
  making,
  edit,
  nameOf,
  onDone,
  user,
  chatId,
  left = Infinity,
  loop = false,
}) {
  const { openMenu } = useUI();
  const last = useLastModels();
  // (In a loop, its budget is the OK: approvals.js loopApproval.)
  const a = loopApproval(useApproval(user, chatId), loop);
  const [keep, setKeep] = useState(true);
  const make = media?.make || null;
  const runs = rec.runs;
  const rows = runs.map((r) => {
    const c = E.clipOf(edit, r.clip);
    const list = make?.[r.kind]?.models || [];
    const model =
      list.find((m) => m.id === r.model) || usualModel(r.kind, list, last);
    const p =
      c && model
        ? runFor({
            c,
            kind: r.kind,
            model,
            text: r.prompt,
            frame: make.frame,
            shape: make.shape,
            from: r.from,
          })
        : null;
    return { r, c, list, model, p };
  });
  const ready = rows.filter((x) => x.p);
  const total = ready.reduce((n, x) => n + x.p.cost, 0);
  const why = !make
    ? 'Generating is off here.'
    : !ready.length
      ? rows[0].c
        ? `No ${KIND_WORD[rows[0].r.kind]} model is set up here yet.`
        : 'Its clip isn’t in this video any more.'
      : ready.map((x) => make.whyNot(x.model, total)).find(Boolean) || '';
  const pick = (x, id) => {
    x.r.model = id;
    // The model used last for this medium, everywhere (lastModels.js).
    saveLastModels({ [mediumOf(x.r.kind)]: id });
    onDone();
  };
  const go = () => {
    rec.ask = 'yes';
    for (const x of rows) {
      const r = x.r;
      if (!x.p) {
        Object.assign(r, {
          state: 'bad',
          error: x.c
            ? `No ${KIND_WORD[r.kind]} model is set up here`
            : 'Its clip isn’t in this video any more',
        });
        continue;
      }
      Object.assign(r, {
        state: 'starting',
        model: x.model.id,
        modelName: x.model.name,
        cost: x.p.cost,
        was: nameOf(x.c),
      });
      make
        .run({
          clip: x.c,
          kind: r.kind,
          model: x.model,
          settings: x.p.settings,
          references: x.p.references,
          prompt: x.p.prompt,
          words: x.p.words,
          cost: x.p.cost,
          from: x.p.references.length ? x.c.node || null : null,
          // Its own name when Claude gave one (a stand-in clip takes it).
          name: `${r.name || nameOf(x.c)} · ${r.kind === 'motion' ? 'motion' : KIND_WORD[r.kind]}`,
          // The thread says it's on its way.
          quiet: true,
        })
        .then((job) => {
          if (job) r.job = job;
          else if (r.state === 'starting') r.state = 'no';
          onDone();
        });
    }
    onDone();
  };
  // Once paid runs are on auto in this chat (approvals.js), within the
  // most a run may hold and what its task has left, they start the first
  // time they're shown, once; asked, they wait for Make.
  const d = decide(a, total, left);
  useEffect(() => {
    if (rec.ask || rec.weighed) return;
    rec.weighed = true;
    if (why || !ready.length || !d.auto) return;
    rec.auto = true;
    go();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (rec.ask === 'no')
    return (
      <p className="ve-ag-line">
        <Icon name="minus" />
        {runs.length > 1
          ? 'None of them made.'
          : `The new ${KIND_WORD[runs[0].kind]} wasn’t made.`}
      </p>
    );
  if (rec.ask === 'yes')
    return (
      <RunsMade
        rec={rec}
        media={media}
        making={making}
        edit={edit}
        nameOf={nameOf}
      />
    );
  const one = ready.length === 1 ? KIND_WORD[ready[0].r.kind] : null;
  return (
    <div
      className="dz-approve ve-ag-ask"
      role="group"
      aria-label={`Make ${runsText(runs)}`}
    >
      <div className="dz-approve-h">
        <Icon name="wand" />
        <b>Make {runsText(runs)}?</b>
      </div>
      <p>
        {runs.length > 1 ? 'Each goes' : 'It goes'} in its clip’s place once
        it’s made, keeping the clip’s place, length and look, and shows on the
        canvas wired into this edit.
      </p>
      <ul className="dz-plan ve-ag-plan" aria-label="What it makes">
        {rows.map((x) => (
          <li key={x.r.clip}>
            <Icon name={RUN_ICON[x.r.kind]} />
            <span className="dz-plan-t">
              <b className="lv-ellipsis">
                {cap(KIND_WORD[x.r.kind])} for{' '}
                {x.c ? nameOf(x.c) : 'a clip that’s gone'}
              </b>
              {x.model && (
                <span className="ve-ag-run-m">
                  <button
                    type="button"
                    className="ve-ag-model"
                    aria-label={`Model: ${x.model.name}`}
                    data-tip="Model"
                    onClick={(e) =>
                      openMenu(
                        e.currentTarget,
                        modelItems(x.list, x.model.id),
                        (id) => pick(x, id),
                      )
                    }
                  >
                    <MakerMark endpoint={x.model.endpoint} />
                    <span className="lv-ellipsis">{x.model.name}</span>
                    <Icon name="chev-d" />
                  </button>
                  {x.p && <small>{runFacts(x)}</small>}
                </span>
              )}
              <button
                type="button"
                className={
                  'dz-plan-p ve-ag-prompt' + (x.r.open ? ' is-open' : '')
                }
                aria-expanded={!!x.r.open}
                aria-label="What it’s asked"
                onClick={() => {
                  x.r.open = !x.r.open;
                  onDone();
                }}
              >
                {x.r.prompt ||
                  'What happens is the model’s choice, from the picture.'}
              </button>
            </span>
            <span className="dz-plan-c">
              {x.p ? `${money(x.p.cost)}` : '—'}
            </span>
          </li>
        ))}
      </ul>
      {why ? (
        <p className="ve-ag-line is-bad">
          <Icon name="warn" />
          <span>{why}</span>
        </p>
      ) : (
        <p className="dz-approve-cost">
          Up to <b>{money(total)}</b>
          {ready.length > 1 ? ' in all' : ''}; what isn’t used comes back.
        </p>
      )}
      <div className="dz-approve-row">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!ready.length || !!why}
          onClick={() => {
            if (keep && a.mode === 'ask') allowChat(user, chatId);
            go();
          }}
        >
          <Icon name="wand" />
          {one ? `Make ${one}` : 'Make them'} · {money(total)}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            rec.ask = 'no';
            onDone();
          }}
        >
          Not now
        </button>
      </div>
      {!why && ready.length > 0 && (
        <RememberBox
          a={a}
          why={d.why}
          left={left}
          keep={keep}
          setKeep={setKeep}
        />
      )}
    </div>
  );
}
/** A run's shape, length and start, as it'll be made. */
function runFacts({ r, c, p }) {
  return [
    p.ar,
    p.dur ? `${p.dur} s` : r.kind === 'motion' ? E.lengthLabel(c.dur) : null,
    p.from
      ? r.kind === 'video'
        ? 'from the picture there'
        : 'redrawn from it'
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The runs a reply asked for, once agreed: each as it's made, its
    picture once it's in its clip, or why it wasn't made. */
function RunsMade({ rec, media, making, edit, nameOf }) {
  const total = rec.runs.reduce((n, r) => n + (r.cost || 0), 0);
  return (
    <>
      <ul className="dz-made ve-ag-made" aria-label="Being made">
        {rec.runs.map((r) => {
          const st = followRun(r, making, edit);
          const c = E.clipOf(edit, r.clip);
          const name = c ? nameOf(c) : r.was || 'its clip';
          const bad = st === 'bad' || st === 'no';
          const done = st === 'in' || st === 'away';
          const thumb = st === 'in' && c ? media?.file(c).thumb : null;
          const said = {
            asked: 'Starting…',
            starting: 'Starting…',
            making: `${r.modelName || 'The model'} is making it`,
            going: 'Made · going in…',
            // A stand-in takes the new one's name.
            in:
              !r.was || r.was === name
                ? `In ${name}`
                : `In its place, as ${name}`,
            away: 'Made · on the canvas',
            bad: r.error,
            no: 'Not started',
          }[st];
          return (
            <li
              key={r.clip}
              className={
                'dz-made-i ' + (bad ? 'is-bad' : done ? 'is-done' : 'is-work')
              }
            >
              <span className="dz-made-th" aria-hidden="true">
                {thumb ? (
                  <img src={thumb} alt="" />
                ) : (
                  <Icon name={RUN_ICON[r.kind]} />
                )}
              </span>
              <span className="dz-made-t">
                <b className="lv-ellipsis">
                  {cap(KIND_WORD[r.kind])} for {r.was || name}
                </b>
                <small>{said}</small>
              </span>
              <span className="dz-made-s" aria-hidden="true">
                {bad ? (
                  <Icon name={st === 'no' ? 'minus' : 'warn'} />
                ) : done ? (
                  <Icon name="check" />
                ) : (
                  <span className="dz-run-spin" />
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {total > 0 && (
        <small className="dz-approved">
          <Icon name="check" />
          Up to {money(total)} {rec.auto ? 'auto-approved' : 'approved'}
        </small>
      )}
    </>
  );
}

/** What a reply's video edit did in this edit, with Undo (or Redo) while
    it's the newest step; or, for one made elsewhere or not yet, Apply. */
function Did({ m, agent, host, edit, hist, step, can, media, nameOf }) {
  const v = m.plan.video;
  const rec = agent.recs.get(m.id);
  const a = host.agent;
  if (!rec) {
    // Another edit's, or made already (in another tab, the canvas chat).
    const other = v.to && v.to !== a.node;
    const made = madeHere(m, a);
    return (
      <div className="dz-did">
        <Icon name={made ? 'check' : 'clapper'} />
        <span>
          {other
            ? 'For another video edit'
            : made
              ? 'Made in this video'
              : 'Not made in this video yet'}
          {v.summary && <small>{v.summary}</small>}
        </span>
        {!other && !made && can && (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => agent.make(m)}
          >
            Apply
          </button>
        )}
      </div>
    );
  }
  const state = followReply(rec, edit, hist);
  const n = rec.done;
  return (
    <>
      {(rec.before || (!rec.missed.length && !rec.runs && !rec.tighten)) && (
        <div
          className={
            'dz-did ve-ag-did' + (state === 'redo' ? ' is-undone' : '')
          }
        >
          <Icon name={state === 'redo' ? 'undo' : 'check'} />
          <span>
            {state === 'redo'
              ? 'Undone'
              : rec.before
                ? `Changed the video${n > 1 ? ` · ${n} changes` : ''}`
                : 'Nothing to change'}
            {v.summary && <small>{v.summary}</small>}
          </span>
          {state === 'undo' && (
            <button
              type="button"
              className="btn btn-sm"
              data-tip="⌘Z"
              onClick={() => step(true)}
            >
              Undo
            </button>
          )}
          {state === 'redo' && (
            <button
              type="button"
              className="btn btn-sm"
              data-tip="⇧⌘Z"
              onClick={() => step(false)}
            >
              Redo
            </button>
          )}
        </div>
      )}
      {rec.missed.length > 0 && (
        <p className="ve-ag-line is-bad">
          <Icon name="warn" />
          <span>
            {rec.missed.length === 1
              ? 'One change couldn’t be made'
              : `${rec.missed.length} changes couldn’t be made`}
            : {rec.missed[0].error}
          </span>
        </p>
      )}
      {rec.captions && (
        <CaptionsAsk
          rec={rec}
          ops={agent.ops}
          can={!!host.captions?.can}
          onDone={agent.tick}
          user={a?.user}
          chatId={agent.chatId}
          left={agent.task.left}
          loop={inLoop(agent.task.task)}
        />
      )}
      {rec.tighten && <TightenAsk want={rec.tighten} ops={agent.ops} />}
      {rec.runs && (
        <RunsAsk
          rec={rec}
          media={media}
          making={host.making || []}
          edit={edit}
          nameOf={nameOf}
          onDone={agent.tick}
          user={a?.user}
          chatId={agent.chatId}
          left={agent.task.left}
          loop={inLoop(agent.task.task)}
        />
      )}
    </>
  );
}

/** The playhead's time, as it plays. */
function AtNow({ clock, fps }) {
  const [, setNow] = useState(0);
  useEffect(() => clock.sub(() => setNow((n) => n + 1)), [clock]);
  return `At ${E.timecode(clock.get(), fps)}`;
}

/** The Agent tab: the thread, and a box to ask in, saying what "this"
    means (the clips picked, else the playhead). */
export default function AgentTab({
  agent,
  host,
  edit,
  hist,
  step,
  sel,
  clock,
  nameOf,
  onPick,
  media,
}) {
  const a = host.agent;
  const { openMenu } = useUI();
  const [text, setText] = useState('');
  const skillList = useSkills(a?.workspaceId).skills || [];
  const thread = useRef(null);
  const list = useRef(null);
  const field = useRef(null);
  // The "/" menu, as the canvas chat's ("/model" and "/effort" open those
  // chips' menus).
  const modelChip = useRef(null);
  const effortChip = useRef(null);
  const slash = useSlash({
    field,
    text,
    setText: (v) => setText(v.slice(0, MAX_TEXT)),
    skills: skillList,
    can: ['model', 'effort'],
    onAct: (act) => (act === 'model' ? modelChip : effortChip).current?.click(),
  });
  const stick = useRef(true);
  // When a person last scrolled the thread themselves (a resize scrolls it
  // too, which shouldn't let go of the bottom).
  const moved = useRef(0);
  const byHand = () => (moved.current = Date.now());
  const { messages, loading } = agent;
  // The thread follows a reply as it's written and its cards as they grow
  // (a price arriving), unless you've scrolled up.
  const follow = useCallback(() => {
    const el = thread.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, []);
  useLayoutEffect(follow, [messages, edit, follow]);
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(follow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [follow, messages.length > 0]);
  const can = !a?.why;
  /** Where reply `m`'s capture of the screen is in the video, or null. */
  const capturedIn = (m) => {
    const c = edit.clips.find((x) => x.captured === m.id);
    return c
      ? {
          label: `In the video as “${c.name || 'Screen recording'}”`,
          show: () => onPick([c.id]),
        }
      : null;
  };
  // While it replies, what's typed is queued above the box, or steered (⌘↵).
  const { queue } = agent;
  const working = queue.working;
  const send = async (words = text, how = 'send') => {
    const was = words;
    if (how !== 'send') {
      if (!String(was).trim()) return;
      queue.add(was, null, { steer: how === 'steer' });
      setText('');
      stick.current = true;
      return;
    }
    setText('');
    stick.current = true;
    // (Sent on Claude after the plan refused it: out of the box.)
    if (
      !(await agent.send(was, {
        onSent: () => setText((t) => (t === was ? '' : t)),
      }))
    )
      setText((t) => t || was);
  };
  const picked = sel.filter((id) => E.clipOf(edit, id));
  const what =
    picked.length === 1
      ? nameOf(E.clipOf(edit, picked[0])) || 'The clip picked'
      : picked.length > 1
        ? `${picked.length} clips`
        : sel.includes('cap') || sel.some((id) => id.startsWith('cap:'))
          ? 'The captions'
          : null;
  const starters = startersFor(edit, nameOf);
  const people = new Set(
    messages.filter((m) => m.role === 'user').map((m) => m.author_id),
  );
  return (
    <div className="dz-agent ve-ag">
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
            <b>Ask the agent to edit this video</b>
            <p>
              It reads every clip, the captions word by word, the playhead and
              what’s picked, and makes the change here as one step you can undo.
              It can have new pictures and videos made for clips too, asking
              first with their price.
            </p>
            {can &&
              starters.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="dz-sugg"
                  onClick={() => {
                    setText(s);
                    field.current?.focus();
                  }}
                >
                  {s}
                </button>
              ))}
          </div>
        ) : (
          <div className="ve-ag-list" ref={list}>
            {messages.map((m) =>
              m.role === 'user' && m.made?.task?.carry ? (
                // A step the task took on its own: a line, not words.
                <div
                  key={m.id}
                  className="lv-chat-carry ve-ag-carry"
                  role="separator"
                >
                  <span>
                    <Icon name="steps" />
                    Step {m.made.task.step} · carrying on by itself
                  </span>
                </div>
              ) : m.role === 'user' ? (
                <div key={m.id} className="dz-turn ve-ag-turn">
                  {people.size > 1 && (
                    <small className="ve-ag-by">
                      {m.author_id === a.user?.id
                        ? 'You'
                        : a.nameOf?.(m.author_id) || 'Someone'}
                    </small>
                  )}
                  <p className="dz-ask">{m.text}</p>
                  {m.pending && <small className="ve-ag-by">Sending…</small>}
                </div>
              ) : (
                <div key={m.id} className="ve-ag-reply">
                  <div className="ve-ag-h">
                    <ClaudeMark />
                    <b>Claude</b>
                    {!replying(m) && (
                      <time>
                        {ago(m.updated_at) === 'now'
                          ? 'just now'
                          : ago(m.updated_at)}
                      </time>
                    )}
                  </div>
                  {m.text ? (
                    <div
                      className={
                        'lv-chat-md ve-ag-md' +
                        (m.status === 'writing' ? ' typing' : '')
                      }
                    >
                      <Markdown text={m.text} link={a.link} />
                    </div>
                  ) : replying(m) ? (
                    <p className="ve-ag-line">
                      <span className="spin" />
                      {m.status === 'writing'
                        ? 'Editing…'
                        : 'Reading the video…'}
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
                    onRan={(row) => agent.merge([row])}
                  />
                  {m.status === 'failed' && (
                    <div className="ve-ag-line is-bad" role="alert">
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
                  {m.status === 'done' && m.plan?.video && (
                    <Did
                      m={m}
                      agent={agent}
                      host={host}
                      edit={edit}
                      hist={hist}
                      step={step}
                      can={can}
                      media={media}
                      nameOf={nameOf}
                    />
                  )}
                  {m.status === 'done' && m.plan?.capture && (
                    <Suspense fallback={null}>
                      <CaptureCard
                        m={m}
                        editable={can && !!host.upload}
                        where="video"
                        keep={(got) => agent.ops.capture(got)}
                        done={capturedIn(m)}
                      />
                    </Suspense>
                  )}
                  {m.status === 'done' && m.plan?.options?.length > 0 && (
                    <div className="dz-did">
                      <Icon name="spark" />
                      <span>
                        New nodes to make
                        <small>
                          Confirm them in the canvas’s chat, then add them here.
                        </small>
                      </span>
                      {a.openChat && (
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
              ),
            )}
          </div>
        )}
      </div>
      {can ? (
        <form
          className="dz-composer ve-ag-box"
          onSubmit={(e) => {
            e.preventDefault();
            send(text, working ? 'queue' : 'send');
          }}
        >
          {/* The task it's working through, then what's queued while it
              replies, first to go on top. */}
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
              requestAnimationFrame(() => field.current?.focus());
            }}
          />
          <span
            className="dz-focus ve-ag-ctx"
            data-tip={
              what ? '“This” means what’s picked' : '“Here” means the playhead'
            }
          >
            <Icon name={what ? 'pointer' : 'clock'} />
            <span>{what || <AtNow clock={clock} fps={edit.fps} />}</span>
            {what && (
              <button
                type="button"
                aria-label="Let go of what’s picked"
                onClick={() => onPick([])}
              >
                <Icon name="x" />
              </button>
            )}
          </span>
          <textarea
            ref={field}
            rows={3}
            value={text}
            maxLength={MAX_TEXT}
            placeholder={
              working
                ? `While it works: ↵ queues, ${STEER_KEY} steers`
                : what
                  ? `What should change in ${picked.length === 1 ? 'it' : 'them'}?`
                  : 'What should change in this video?'
            }
            aria-label="Ask the agent"
            onChange={(e) => {
              setText(e.target.value);
              slash.look(e.target);
            }}
            onSelect={(e) => slash.look(e.target)}
            onBlur={slash.close}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (slash.keyDown(e)) return;
              // Esc leaves the box: the keys go back to the editor.
              if (e.key === 'Escape') e.currentTarget.blur();
              // ↵ sends (while it replies, queues; ⌘↵ steers), ⇧↵ starts a new line.
              const how = enterAction(e, working);
              if (how) {
                e.preventDefault();
                send(text, how);
              }
            }}
          />
          {slash.menu}
          <div className="dz-cbar">
            {/* The +, as the canvas chat's: a skill or a request's start. */}
            <button
              type="button"
              className="dz-pick dz-attach"
              aria-label="Add skills and more"
              aria-haspopup="menu"
              data-tip="Add"
              onClick={(e) => (
                loadSkills(a?.workspaceId),
                openMenu(
                  e.currentTarget,
                  plusItems({ skills: skillList }),
                  plusPick({
                    text,
                    setText: (v) => setText(v.slice(0, MAX_TEXT)),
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
              data-tip={agentModelName(agent.model, MODELS)}
              onClick={(e) =>
                openMenu(
                  e.currentTarget,
                  agentModelMenu(MODELS, {
                    current: agent.model,
                    price: () => a.price && fmtCost(a.price),
                  }),
                  agent.setModel,
                )
              }
            >
              <ModelLogo />
              <span>{agentModelName(agent.model, MODELS)}</span>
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
            {a.price > 0 && (
              <small
                className="node-cost lv-price lv-chat-price dz-price"
                data-tip={`Claude Sonnet 5.5, billed to your Anthropic account for what it reads and writes, at most ${fmtCost(a.price)} a reply`}
              >
                ≤{fmtCost(a.price)}
              </small>
            )}
            {working ? (
              <button
                type="submit"
                className="btn btn-primary dz-send"
                aria-label="Queue"
                disabled={!text.trim()}
                data-tip="Queue"
                data-key="↵"
              >
                {text.trim() ? (
                  <Icon name="arrow-u" />
                ) : (
                  <span className="spin" />
                )}
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-primary dz-send"
                aria-label="Send"
                disabled={!text.trim() || agent.sending || agent.waiting}
                data-tip="Send · Enter"
              >
                {agent.sending || agent.waiting ? (
                  <span className="spin" />
                ) : (
                  <Icon name="arrow-u" />
                )}
              </button>
            )}
          </div>
        </form>
      ) : (
        <p className="ve-ag-why">{a?.why}</p>
      )}
    </div>
  );
}

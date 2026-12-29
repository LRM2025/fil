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
import { Markdown } from '../markdown.jsx';
import { LOGO } from '../../data/icons.js';
import { useMessages, useRuns, replying } from '../chats.js';
import { fmtCost } from '../media.jsx';
import { REPAINT_STYLES, RUN_ICONS, runDetail } from './runs.js';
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
import { useAgentTask, replySpent, stepInfo } from '../agentTask.js';
import { GOING, newTask } from '../chatTask.js';
import TaskBar from '../ChatTask.jsx';
import { TAB } from '../video/renderQueue.js';
import {
  RUN_RENEW,
  RUN_STEPS,
  claimed,
  madeOn,
  replyLeft,
  runGoing,
  runQueued,
  sayTabGone,
  tabGone,
} from './agentRuns.js';
import {
  SCENE_DEFAULT,
  SCENE_EXAMPLES,
  SCENE_LABELS,
  SCENE_SECONDS,
  scenePromptText,
} from './scenePrompt.js';
import { agentModel, agentModelMenu, agentModelName } from '../agentModels.js';
import '../design/design.css';
import '../design/agentTab.css';
import { AgentWork, askerOf } from '../AgentWork.jsx';

/* The 3D editor's Agent tab: the canvas's chat (server/chat.js), asked from
   inside the editor, as the video editor's is (video/AgentTab.jsx). Each
   model's node has a chat of its own (`agentChat` on it), so the same
   thread is in the canvas's Chat tab, with the same Claude and
   history. A message brings the scene as the editor summarizes it and a
   picture of the view, plus pictures and nodes attached as the canvas's
   chat takes them (server/model3dChat.js). Claude answers with changes:
   free ones and code the editor runs (proc.js) are made as soon as the
   reply arrives, as one step to undo; paid Tripo and Meshy runs wait as
   cards with their prices. Then the editor shows Claude the result to
   check, from two angles, once the runs it started are done too, and
   Claude fixes what's off or takes the next step of the request, each a
   reply like any other and a step of the request's task (agentTask.js),
   until a check changes nothing or the task's budget or steps run out
   (Settings › Agents), with Stop and Continue above the box. The editor
   holds the agent (useModel3dAgent), so a reply that lands while another
   tab shows is still made, and so is one that lands after the editor is
   closed: the canvas keeps the editor going behind it until the request is
   done and saved (`a.behind`; WorkspaceCanvas.jsx). What a request is up to
   is kept on the node (agentRuns.js), so a reply a closed tab left is made
   when this person next opens the model, once, by one tab, and a request
   asked for from the canvas or by an agent is taken up by a tab of theirs.
   As Design's agent does, it says what each
   reply cost and took, what a request came to with its checks, and before
   sending, the most a reply can cost on the Claude and effort picked.
   Before a thread starts, Sonnet looks at the model and
   suggests what to ask (server/model3d.js model3dIdeas). */

// As server/model3dChat.js and server/chat.js take them (checks without a
// task, in an earlier studio).
export const MAX_CHECKS = 3;
const MAX_TEXT = 4000;
const MAX_UPLOADS = 8;
const MAX_MENTIONS = 8;
const CHECK_KEY = 'fil.model3d.checks';
const MODEL_KEY = 'fil.model3d.agentModel';
const EFFORT_KEY = 'fil.model3d.agentEffort';
// The Claude a message may pick (server/model3dChat.js AGENT_MODELS), the
// first the chat's own, and how much it thinks.
export const MODELS = [
  ['claude-sonnet-5-6', 'Sonnet 5.6', 'Quick and able, for most changes'],
  ['claude-opus-5-6', 'Opus 5.6', 'Most capable, for harder builds and fixes'],
];
export const EFFORTS = [
  ['low', 'Quick', 'Small, exact changes'],
  ['medium', 'Balanced', 'A few connected changes'],
  ['high', 'Thorough', 'Bigger builds, more care'],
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
// A tab that closes says so, so its runs needn't wait for its claim to lapse.
if (typeof window !== 'undefined')
  window.addEventListener('pagehide', () => sayTabGone(TAB));
const textClip = (v, max) =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
// Ideas for each model's node, kept for the visit: { list, seen }.
const IDEAS = new Map();

/** The agent for the editor: `a` the canvas's side (WorkspaceCanvas.jsx
    model3dAgentFor), `snapshot(check)` the scene and views put where the
    message can bring them ({ folder, picked }), `look()` the model as
    Sonnet reads it for ideas ({ name, scene, image }), `make(edit, reply)`
    a reply's changes made ({ step, notes }); `paused` while an earlier
    version is shown (what's queued waits); `runOf(key)` a paid run started
    from a reply's card, as the editor has it ({ status, error }). */
export function useModel3dAgent({
  a,
  snapshot,
  look,
  make,
  toast,
  paused = false,
  runOf = () => null,
}) {
  // A new chat has its id before its first message makes it.
  const [fresh] = useState(() => crypto.randomUUID());
  const chatId = a?.chat || fresh;
  const { messages, loading, merge, remove } = useMessages(a ? chatId : null);
  const [sending, setSending] = useState(false);
  // This person's run on the node (agentRuns.js), this tab's when it holds
  // the claim, and one asked for from the canvas or by an agent, which it
  // works on by itself, on its own Claude, within its price.
  const me = a?.user?.id || null;
  const run = a?.run || null;
  const hereRun = run && runGoing(run) && run.claim?.tab === TAB ? run : null;
  const job = hereRun && runQueued(hereRun) ? hereRun : null;
  const made = madeOn({ agentMade: a?.made });
  const [checks, setChecks] = useState(readCheck);
  const [picked, setModelId] = useState(() => read(MODEL_KEY, MODELS[0][0]));
  const model = job?.model || agentModel(picked, MODELS);
  const [effortPicked, setEffortId] = useState(() =>
    EFFORTS.some(([e]) => e === read(EFFORT_KEY)) ? read(EFFORT_KEY) : 'medium',
  );
  const effort = job?.effort || effortPicked;
  // The most a reply can cost on the Claude picked.
  const price = a ? (a.prices?.[model] ?? a.price) : 0;
  // Messages sent from this editor ({ check }): their replies are made here.
  const sent = useRef(new Map());
  // Replies made here, by id: { making, count, notes, step, offers }.
  const recs = useRef(new Map());
  const [, setTick] = useState(0);
  const tick = () => setTick((n) => n + 1);
  const live = useRef({});
  live.current = {
    ...live.current,
    a,
    snapshot,
    look,
    make,
    toast,
    checks: checks || !!job,
    model,
    effort,
    price,
    run,
    job,
  };
  // Replies made here and not saved yet: they go in with the version they're
  // in (ModelEditor.jsx save), so the two can't part.
  const unsaved = useRef(new Set());
  // Why a message of a run couldn't go.
  const lastError = useRef('');
  /** The run a message belongs to: the one this tab is on, or a new one. */
  const runFor = (words) => {
    const { a, run: now } = live.current;
    if (now && runGoing(now) && now.claim?.tab === TAB) return now.id;
    const fresh = claimed(
      {
        id: crypto.randomUUID(),
        how: 'editor',
        by: a.user?.id,
        at: new Date().toISOString(),
        words: textClip(words, 500),
        state: 'running',
      },
      TAB,
    );
    live.current.run = fresh;
    a.putRun?.(fresh);
    return fresh.id;
  };
  // A tab on a run says so now and then, till it's over.
  useEffect(() => {
    if (!hereRun?.id || !a?.putRun) return;
    const t = setInterval(() => {
      const { a, run: now } = live.current;
      if (now?.id === hereRun.id && now.claim?.tab === TAB && runGoing(now))
        a.putRun(claimed(now, TAB), { renew: true });
    }, RUN_RENEW);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hereRun?.id]);
  // Sonnet's ideas of what to ask: { list, seen, busy, error }.
  const [ideas, setIdeas] = useState(
    () => IDEAS.get(a?.node) || { list: [], seen: [] },
  );
  const asking = useRef(false);
  /** Ideas for the model as it is, once a visit, or `more` of them. */
  const loadIdeas = useCallback(async (more = false) => {
    const { a, look } = live.current;
    // (Out of sight, there's nobody to read them.)
    if (!a?.ideas || a.why || a.behind || asking.current) return;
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
        error: e.message || 'Claude couldn’t look at the model just now.',
      }));
    } finally {
      asking.current = false;
    }
  }, []);
  const waiting = messages.some(replying);

  /** Sends `words`; a check (`check`, a motion it's about) is a step the
      task takes on its own (`task`, what it tells the server), and a
      message of the person's starts the task or joins the one going,
      while checks are on. */
  const send = useCallback(
    async (
      words,
      {
        uploads = [],
        mentions = [],
        check = 0,
        motion = null,
        task = null,
        mark = null,
      } = {},
    ) => {
      const { a, snapshot, toast, model, effort, checks, job } = live.current;
      const text = String(words || '').trim();
      if (!a || !text) return false;
      lastError.current = '';
      if (a.why)
        return (
          (lastError.current = a.why),
          !job && toast(a.why, { bad: true }),
          false
        );
      const id = crypto.randomUUID();
      const step = task
        ? { info: task, undo: () => {} }
        : !check && job
          ? live.current.startJob({ id, words: text })
          : !check && checks
            ? live.current.begin({ id, words: text })
            : null;
      const runId = a.putRun ? runFor(text) : null;
      sent.current.set(id, { check });
      setSending(true);
      const attachments = [
        ...uploads.map((u) => ({ asset: u.id })),
        ...mentions.map((node) => ({ node })),
      ];
      try {
        // (A comment handed over: its pin, numbered, in the picture.)
        const view = await snapshot(check, { motion, mark });
        const model3d = {
          node: a.node,
          folder: view.folder,
          picked: view.picked,
          ...(check ? { check } : {}),
          ...(view.motion ? { motion: view.motion } : {}),
          model,
          effort,
          ...(runId ? { run: runId } : {}),
        };
        merge([
          {
            id,
            chat_id: chatId,
            role: 'user',
            author_id: a.user?.id,
            text,
            attachments,
            made: { model3d, ...(step ? { task: step.info } : {}) },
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
          model3d,
          ...(step ? { task: step.info } : {}),
        });
        if (out.messages)
          merge(out.messages.map((r) => ({ ...r, pending: false })));
        return true;
      } catch (e) {
        remove(id);
        sent.current.delete(id);
        step?.undo();
        lastError.current = e.message || 'The message couldn’t be sent.';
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
  // checks are on, the task shows Claude the result (below). So is one a
  // closed tab left, once this tab holds its run (never one in the file
  // already, nor while another tab is on it); it goes on no further by
  // itself, as more would spend. One at a time, in order.
  const makes = useRef(Promise.resolve());
  const taking = useRef(false);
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
      let mine = ask && sent.current.get(ask.id);
      if (!mine) {
        // (Once the model's open: it's made on it.)
        if (
          loading ||
          paused ||
          !a?.putRun ||
          !replyLeft(m, ask, {
            me,
            run,
            made,
            sent: sent.current,
            tab: TAB,
            gone: tabGone,
          })
        )
          continue;
        if (run.claim?.tab !== TAB) {
          if (!taking.current) {
            taking.current = true;
            Promise.resolve(
              a.putRun(claimed(run, TAB), { guard: true }),
            ).finally(() => {
              taking.current = false;
              tick();
            });
          }
          continue;
        }
        mine = { check: ask.made?.model3d?.check || 0, left: true };
      }
      // The change this request made last, which a reply may take back.
      const prev = [
        ...messages.filter(
          (x) => x.created_at < m.created_at && recs.current.get(x.id)?.step,
        ),
      ].pop();
      const prevStep =
        mine.check && prev ? recs.current.get(prev.id).step : null;
      recs.current.set(m.id, {
        making: true,
        count: 0,
        notes: [],
        offers: [],
        check: mine.check || 0,
        left: !!mine.left,
      });
      const makeIt = async () => {
        const { a, make } = live.current;
        const e = m.plan?.model3d;
        let rec = {
          making: false,
          count: 0,
          notes: [],
          step: null,
          offers: [],
          check: mine.check || 0,
          left: !!mine.left,
        };
        if (e && e.to === a?.node) {
          try {
            // The pictures sent with the ask (else the last ones they sent), for a concept.
            const sentWith = (x) =>
              (x?.attachments || []).filter((y) => y.asset).map((y) => y.asset);
            const pictures = sentWith(ask).length
              ? sentWith(ask)
              : sentWith(
                  messages.findLast(
                    (x) =>
                      x.role === 'user' &&
                      x.created_at < m.created_at &&
                      sentWith(x).length,
                  ),
                );
            const got = await make(e, m, prevStep, ask?.text, pictures);
            rec = {
              ...rec,
              count: got.step?.count || 0,
              review: !!got.review,
              notes: got.notes || [],
              facts: got.facts || [],
              clips: got.clips || [],
              step: got.stepId || null,
              offers: (e.runs || []).map((o) => ({
                ...o,
                key: null,
                skipped: false,
              })),
            };
            // In the file with the next save; with nothing to save, now.
            if (rec.count) unsaved.current.add(m.id);
            else a.noteMade?.([m.id]);
          } catch (err) {
            // Said, and the request goes on: it never waits on a change that broke.
            console.warn('Fil: a reply’s changes couldn’t be made.', err);
            rec = {
              ...rec,
              notes: [err?.message || 'Its changes couldn’t be made.'],
            };
          }
        }
        recs.current.set(m.id, rec);
        tick();
      };
      makes.current = makes.current.then(makeIt, makeIt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    messages,
    send,
    loading,
    paused,
    run?.id,
    run?.claim?.tab,
    run?.state,
    a?.made?.length,
  ]);

  // The request's task (agentTask.js): each reply that changed the model,
  // or started a paid run from its card, is a step; once its changes are
  // made and its runs done, a check of the result is the next, until a
  // check changes nothing, two in a row don't work, or its budget or steps run
  // out. A paid run's card not started holds it.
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
    const s = {
      id: last.id,
      own: mine,
      reply: 'done',
      started: false,
      running: !!rec?.making,
      waiting: '',
      failed: false,
    };
    if (rec?.making) return s;
    // One made before this visit changed what it said it would.
    // (A review or a check asked for, with nothing changed, is looked at too.)
    const changed = rec
      ? rec.count > 0 || !!rec.review
      : !!last.plan?.model3d?.steps?.length;
    let tried = changed ? 1 : 0,
      bad = rec && !rec.count && rec.notes.length ? 1 : 0;
    if (bad) tried = 1;
    for (const o of rec?.offers || []) {
      if (o.skipped) continue;
      if (!o.key) {
        s.waiting ||= 'run';
        continue;
      }
      // (One just started may not be in the editor's list yet.)
      const r = runOf(o.key);
      if (r) o.seen = true;
      tried++;
      if (r ? !['done', 'failed'].includes(r.status) : !o.seen)
        s.running = true;
      else if (r?.status === 'failed') bad++;
    }
    s.started = tried > 0;
    s.more = s.started;
    s.failed = tried > 0 && bad === tried;
    return s;
  };
  const spentOf = (t) =>
    taskMessages(t).reduce((n, m) => {
      if (m.role !== 'assistant') return n;
      const runs = (recs.current.get(m.id)?.offers || []).reduce(
        (k, o) =>
          k + (o.key && runOf(o.key)?.status !== 'failed' ? o.cost || 0 : 0),
        0,
      );
      return n + replySpent(m, replyRun(m.id), price) + runs;
    }, 0);
  const task = useAgentTask({
    key: a?.node ? '3d:' + a.node : null,
    user: a?.user,
    stepOf,
    spentOf,
    hold: price,
    busy: sending || paused,
    steered: steerNext(a?.node ? '3d:' + a.node : null),
    // A check of the result: what the last step did, and its runs.
    carry: (next, info, s) => {
      const rec = recs.current.get(s.id);
      const ran = (rec?.offers || [])
        .filter((o) => o.key)
        .map((o) => ({ o, r: runOf(o.key) }));
      return send(
        [
          'Check your change.',
          rec?.facts?.length ? `What it did: ${rec.facts.join('; ')}.` : '',
          rec?.notes.length
            ? `These couldn’t be made: ${rec.notes.join('; ')}`
            : '',
          ...ran.map(({ o, r }) =>
            r?.status === 'failed'
              ? `The ${o.kind} run didn’t work: ${r.error || 'it failed'}.`
              : `The ${o.kind} run is done.`,
          ),
        ]
          .filter(Boolean)
          .join(' '),
        // A new motion is checked by its frames.
        {
          check: (rec?.check || 0) + 1,
          motion: rec?.clips?.[0] || null,
          task: info,
        },
      );
    },
  });
  live.current.begin = task.begin;
  /** The first message of a run asked for from the canvas or by an agent:
      a task of its own, with its price and steps. */
  live.current.startJob = ({ id, words }) => {
    const t = newTask({
      id,
      chat: '3d:' + a.node,
      by: me,
      words,
      budget: live.current.job.most,
      steps: live.current.job.steps || RUN_STEPS,
    });
    task.start(t);
    return { task: t, info: stepInfo(t, 0), undo: () => {} };
  };
  // Such a run starts here once the model's open. One taken up again (its
  // tab closed) goes on from where its messages got to, its replies that
  // are in the file left alone and the others made, within what it has left.
  const jobBegun = useRef(null);
  useEffect(() => {
    if (!job || loading || paused || jobBegun.current === job.id) return;
    jobBegun.current = job.id;
    const asks = messages.filter(
      (x) => x.role === 'user' && x.made?.model3d?.run === job.id,
    );
    if (!asks.length) {
      send(job.words, { mentions: job.refs || [] }).then(async (ok) => {
        if (ok !== false) return;
        // Told as any run's end is: behind the canvas, it goes too.
        const out = await live.current.endRun?.({
          state: 'failed',
          error: lastError.current || 'The agent couldn’t be asked.',
        });
        live.current.a?.ended?.(out);
      });
      return;
    }
    for (const x of asks)
      sent.current.set(x.id, { check: x.made.model3d.check || 0 });
    for (const m of messages)
      if (m.role === 'assistant' && made.has(m.id) && !recs.current.has(m.id))
        recs.current.set(m.id, {
          making: false,
          count: m.plan?.model3d?.steps?.length || 0,
          notes: [],
          facts: [],
          clips: [],
          step: null,
          offers: [],
          check: 0,
        });
    task.start({
      ...newTask({
        id: asks[0].id,
        chat: '3d:' + a.node,
        by: me,
        words: job.words,
        budget: job.most,
        steps: job.steps || RUN_STEPS,
      }),
      step: asks.length,
    });
    tick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id, loading, paused]);
  // Paid runs a reply proposed and nobody's answered: their cards come back
  // with the thread (they never start on their own while it's out of sight).
  useEffect(() => {
    let added = false;
    for (const id of run?.offers || []) {
      const e =
        !recs.current.has(id) &&
        messages.find((m) => m.id === id)?.plan?.model3d;
      if (!e) continue;
      recs.current.set(id, {
        making: false,
        count: 0,
        notes: [],
        facts: [],
        clips: [],
        step: null,
        check: 0,
        offers: (e.runs || []).map((o) => ({
          ...o,
          key: null,
          skipped: false,
          weighed: true,
        })),
      });
      added = true;
    }
    if (added) tick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.offers?.length, messages.length]);
  // Stop, from the tile or an agent: no step after this one starts.
  useEffect(() => {
    if (hereRun?.stop && GOING.includes(task.now()?.state)) task.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!hereRun?.stop]);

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
        sent.current.set(ask.id, { check: ask.made?.model3d?.check || 0 });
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
  qKey.current = a?.node ? '3d:' + a.node : null;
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
  const makingNow = [...recs.current.values()].some((r) => r.making);
  const between =
    !!a && !a.why && !paused && !sending && !waiting && !unmade && !makingNow;
  // Whether this person's request is still going here: a message on its way,
  // its reply being written or made, or its task on to its next step.
  const writingMine = messages.some((m) => {
    if (!replying(m)) return false;
    const ask = messages.findLast(
      (x) => x.role === 'user' && x.created_at < m.created_at,
    );
    return !!ask && sent.current.has(ask.id);
  });
  const working =
    sending ||
    makingNow ||
    unmade ||
    writingMine ||
    task.task?.state === 'running' ||
    (!!job && jobBegun.current !== job.id);
  /** The run this tab is on is over: what it came to, kept on the node. A
      reply's unsaved changes went with `saved`. */
  const endRun = async ({
    state,
    error = '',
    file = null,
    saved = true,
  } = {}) => {
    const { a, run: now } = live.current;
    if (!now || now.claim?.tab !== TAB || !runGoing(now)) return null;
    const asks = messages.filter(
      (x) => x.role === 'user' && x.made?.model3d?.run === now.id,
    );
    const first = asks[0] ? messages.indexOf(asks[0]) : -1;
    const replies =
      first < 0
        ? []
        : messages.slice(first).filter((m) => m.role === 'assistant');
    const last = replies.at(-1);
    const count = replies.reduce(
      (n, m) => n + (recs.current.get(m.id)?.count || 0),
      0,
    );
    const spent = replies.reduce(
      (n, m) => n + replySpent(m, replyRun(m.id), 0),
      0,
    );
    const t = task.now();
    const why =
      t && t.id === asks[0]?.id && !GOING.includes(t.state) ? t.state : '';
    const offers = replies
      .filter((m) =>
        recs.current.get(m.id)?.offers?.some((o) => !o.key && !o.skipped),
      )
      .map((m) => m.id);
    let end =
      state ||
      (now.stop || why === 'stopped'
        ? 'stopped'
        : last?.status === 'failed' || why === 'failed'
          ? 'failed'
          : 'done');
    let trouble =
      error ||
      (end === 'failed' ? last?.error || 'The agent couldn’t finish.' : '');
    if (!saved)
      ((end = 'failed'), (trouble ||= 'Its changes couldn’t be saved.'));
    // A step that has nothing to show for it says why, rather than wait.
    const said = textClip(last?.text || last?.plan?.model3d?.summary, 600);
    if (end === 'done' && !count && !offers.length && now.how !== 'editor')
      ((end = 'failed'),
        (trouble = said
          ? `It changed nothing: ${said}`
          : 'It changed nothing.'));
    const out = {
      ...now,
      state: end,
      claim: null,
      ended: new Date().toISOString(),
      file,
      said,
      count,
      spent,
      ...(why && why !== 'done' ? { why } : {}),
      ...(offers.length ? { offers } : {}),
      ...(trouble ? { error: trouble } : {}),
    };
    live.current.run = out;
    if (saved && unsaved.current.size) {
      a.noteMade?.([...unsaved.current]);
      unsaved.current.clear();
    }
    await a.putRun?.(out);
    return out;
  };
  live.current.endRun = endRun;
  // (A message queued waits while the task goes on; one steered goes at
  // its next step.)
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
  /** A paid run's card answered: the node stops saying it waits. */
  const offerAnswered = (id) => {
    const { a, run: now } = live.current;
    if (now?.offers?.includes(id))
      a.putRun?.({ ...now, offers: now.offers.filter((x) => x !== id) });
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
    behind: !!a?.behind,
    // This tab's run going on, and over with nothing left to do here.
    working,
    runOver: !!hereRun && !working && !loading,
    endRun,
    offerAnswered,
    // The replies to go in with the next version, and that they went.
    madeForSave: () => [...unsaved.current],
    madeSaved: (ids) => ids.forEach((id) => unsaved.current.delete(id)),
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
  // What it will settle to, from what Claude used.
  const usd = job.usage?.usd;
  const due = usd == null ? null : Math.ceil(usd * 100 - 1e-6);
  if (due != null && due < charge)
    return now - (Date.parse(job.updated_at || job.created_at) || now) < 90000
      ? { text: 'Settling…', charge, settling: true }
      : { text: `Up to ${fmtCost(charge)}`, charge };
  return { text: fmtCost(charge), charge };
}
/** 6.8 → "6.8 s", 42 → "42 s", 72 → "1 m 12 s", as the canvas's chat
    writes a run's time. */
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

/** A Tripo or Meshy run a reply proposed, with its price: Run or Skip.
    Once paid runs are on auto in this chat (approvals.js), one within the
    most a run may hold and what its task has left (`left`) starts the
    first time it's shown, once, and says so; one that asks has "Don't ask
    again in this chat" under it. */
function Offer({
  o,
  user,
  chatId,
  left = Infinity,
  loop = false,
  behind = false,
  onAnswered,
  runOf,
  offerRun,
  skipOffer,
  priceOf,
  whyNotRun,
  RunButton,
  runWords,
  RUNS,
  tick,
}) {
  // (In a loop, its budget is the OK: approvals.js loopApproval.)
  const a = loopApproval(useApproval(user, chatId), loop);
  const [keep, setKeep] = useState(true);
  const spec = RUNS[o.kind];
  const r = o.key && runOf(o.key);
  const price = priceOf(o.kind, o.actions, o);
  const why = whyNotRun(o.kind, price);
  const d = decide(a, price, left);
  const run = () => {
    const key = offerRun(o);
    // (Its price, for what the task has spent.)
    if (key) Object.assign(o, { key, cost: price });
    onAnswered?.();
    tick();
  };
  // Weighed once, when it's first shown: a card that asked waits for Run.
  // Behind the canvas it isn't shown, and nothing paid starts by itself.
  useEffect(() => {
    if (behind || o.key || o.skipped || o.weighed) return;
    o.weighed = true;
    if (!d.auto || why) return;
    o.auto = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [behind]);
  return (
    <div className="m3-offer">
      <b>
        <Icon name={RUN_ICONS[o.kind] || (spec.meshy ? 'steps' : 'wand')} />
        {o.kind === 'animate'
          ? 'Add motions'
          : o.to === 'gear'
            ? 'Gear up'
            : spec.label}
        {o.to === 'gear'
          ? ''
          : spec.style
            ? ` in ${REPAINT_STYLES[o.to] || 'a style'}`
            : o.part ||
                spec.meshy ||
                ['create', 'brush', 'creature', 'fbx'].includes(o.kind)
              ? ''
              : ' · whole model'}
        {o.auto && <AutoTag />}
      </b>
      {runDetail(o) && <p>{runDetail(o)}</p>}
      {o.prompt && <p>{o.to === 'gear' ? `Wears ${o.prompt}` : o.prompt}</p>}
      {o.hold?.length > 0 && (
        <p>
          {o.hold
            .map(
              (h) =>
                `${h.hand === 'left' ? 'Left' : 'Right'} hand: ${h.prompt}`,
            )
            .join(' · ')}
        </p>
      )}
      {o.names?.length > 0 && <p>{o.names.join(', ')}</p>}
      {r ? (
        <p className={'m3-ostate is-' + r.status}>
          {r.status === 'failed' ? (
            <Icon name="warn" />
          ) : r.status === 'done' ? (
            <Icon name="check" />
          ) : (
            <span className="spin" />
          )}
          {r.status === 'failed' ? r.error : runWords(r)}
        </p>
      ) : o.skipped ? (
        <p className="m3-ostate">Skipped</p>
      ) : (
        <>
          <div className="m3-acts">
            <RunButton
              kind={o.kind}
              {...(o.to === 'gear' ? { label: 'Gear up' } : {})}
              credits={price}
              why={why}
              busy={false}
              onRun={() => {
                if (keep && a.mode === 'ask') allowChat(user, chatId);
                run();
              }}
            />
            <button
              type="button"
              className="btn btn-sm btn-plain"
              onClick={() => {
                o.skipped = true;
                onAnswered?.();
                tick();
                skipOffer?.(o);
              }}
            >
              Skip
            </button>
          </div>
          {!why && (
            <RememberBox
              a={a}
              why={d.why}
              left={left}
              keep={keep}
              setKeep={setKeep}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The tab: `agent` (useModel3dAgent), `a` the canvas's side, `picked`
    the parts picked (names) and `onUnpick`; the paid proposals' cards use
    the editor's `runOf`, `offerRun`, `skipOffer`, `priceOf`, `whyNotRun`,
    `RunButton` and `runWords`. */
export default function Model3dAgent({
  agent,
  a,
  picked,
  onUnpick,
  locked,
  lockedWhy,
  canUndo,
  onUndo,
  runOf,
  offerRun,
  skipOffer,
  priceOf,
  whyNotRun,
  RunButton,
  runWords,
  RUNS,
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
  // Before a thread starts, Sonnet's ideas for the model, once it's open.
  const { ideas, loadIdeas } = agent;
  const empty = !loading && !messages.length;
  useEffect(() => {
    if (can && empty) loadIdeas();
  }, [can, empty, loadIdeas]);

  async function addFiles(files) {
    const pics = [...files].filter((f) => /^image\//.test(f.type));
    if (!pics.length)
      return toast('Attach pictures: the agent looks at them.', {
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
  // While it works (a reply, the changes it makes, its checks), what's
  // typed is queued above the box, or steered (⌘↵).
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
      ?.made?.model3d?.model;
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
      if (m.role === 'user' && !m.made?.model3d?.check) {
        close();
        group = { at: m.created_at, replies: [] };
      } else if (m.role === 'assistant') group?.replies.push(m);
    }
    close();
  }
  const price = agent.price;
  return (
    <div
      className="dz-agent m3ag"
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
            <b>Ask the agent to change this model</b>
            <p>
              It sees the view and every part, then builds, reshapes, repaints,
              cuts out parts and animates by writing code, free, as one step you
              can undo. Then it looks at the result and fixes what’s off. Attach
              pictures for reference, or mention nodes from the canvas. When
              code can’t do it well, it proposes a Tripo or Meshy run with its
              price.
            </p>
            {can && (
              <div className="m3ag-ideas" aria-busy={ideas.busy || undefined}>
                <div className="m3ag-ideas-h">
                  <ClaudeMark />
                  <b>
                    {ideas.busy
                      ? 'Claude Sonnet 5.6 is looking at the model…'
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
                    Suggested for this model. Click one to put it in the box.
                  </p>
                )}
              </div>
            )}
            {can && (
              <ScenePrompt
                text={text}
                onPick={(s) => {
                  setText(s);
                  field.current?.focus();
                }}
              />
            )}
          </div>
        ) : (
          <div className="m3ag-list" ref={list}>
            {messages.map((m) => {
              if (m.role === 'user') {
                const check = m.made?.model3d?.check;
                const step = m.made?.task?.carry ? m.made.task.step : 0;
                if (check)
                  return (
                    <p key={m.id} className="m3ag-line m3ag-check">
                      <Icon name="eye" />
                      {step
                        ? `Step ${step} · looking at the result`
                        : `Looking at the result${MAX_CHECKS > 1 ? ` (${check} of ${MAX_CHECKS})` : ''}`}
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
                  {m.text || m.plan?.model3d?.summary ? (
                    <div
                      className={
                        'lv-chat-md m3ag-md' +
                        (m.status === 'writing' ? ' typing' : '')
                      }
                    >
                      <Markdown
                        text={m.text || m.plan.model3d.summary}
                        link={a?.link}
                      />
                    </div>
                  ) : replying(m) ? (
                    <p className="m3ag-line">
                      <span className="spin" />
                      {m.status === 'writing'
                        ? 'Working on it…'
                        : 'Looking at the model…'}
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
                  {rec?.making && (
                    <p className="m3ag-line">
                      <span className="spin" />
                      Making the changes…
                    </p>
                  )}
                  {rec?.left && !rec.making && rec.count > 0 && (
                    <p className="m3ag-line">
                      <Icon name="clock" />
                      Written while this was closed, and made now
                    </p>
                  )}
                  {rec && !rec.making && rec.count > 0 && (
                    <p className="m3-did">
                      <Icon name="check" />
                      {`${rec.count} change${rec.count === 1 ? '' : 's'}`}
                      {canUndo(rec.step) && (
                        <button
                          type="button"
                          className="m3-link"
                          onClick={() => onUndo(rec.step)}
                        >
                          Undo
                        </button>
                      )}
                    </p>
                  )}
                  {rec && !rec.making && rec.notes.length > 0 && (
                    <ul className="m3ag-notes">
                      {rec.notes.slice(0, 4).map((n, i) => (
                        <li key={i}>
                          <Icon name="warn" />
                          {n}
                        </li>
                      ))}
                    </ul>
                  )}
                  {rec?.offers?.map((o, i) =>
                    RUNS[o.kind] ? (
                      <Offer
                        key={i}
                        o={o}
                        user={a?.user}
                        chatId={agent.chatId}
                        left={agent.task.left}
                        loop={inLoop(agent.task.task)}
                        behind={agent.behind}
                        onAnswered={() => agent.offerAnswered(m.id)}
                        runOf={runOf}
                        offerRun={offerRun}
                        skipOffer={skipOffer}
                        priceOf={priceOf}
                        whyNotRun={whyNotRun}
                        RunButton={RunButton}
                        runWords={runWords}
                        RUNS={RUNS}
                        tick={agent.tick}
                      />
                    ) : null,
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
                              data-tip="What Claude read and wrote: changes it made by code are free"
                            >
                              {cost.text}
                            </span>
                          </p>
                        )}
                        {total && (
                          <p className="m3ag-total">
                            {`In all · ${total.n} replies with its checks · ${fmtCost(total.credits)} · ${runTime(total.secs)}`}
                          </p>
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
            {(picked.length > 0 ||
              uploads.length > 0 ||
              mentions.length > 0 ||
              adding) && (
              <div className="m3ag-att">
                {picked.length > 0 && (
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
                          setUploads((list) =>
                            list.filter((x) => x.id !== u.id),
                          )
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
            )}
            <textarea
              ref={field}
              rows={3}
              value={text}
              maxLength={MAX_TEXT}
              placeholder={
                working
                  ? `While it works: ↵ queues, ${STEER_KEY} steers`
                  : picked.length
                    ? `What should change in ${picked.length === 1 ? 'it' : 'them'}?`
                    : 'What should change in this model?'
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
                  data-tip="Billed to your Anthropic account for what Claude reads and writes, usually a few cents. Each check is a reply. Changes it makes by code are free; a Tripo or Meshy run shows its price and waits for you."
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
              ? lockedWhy || 'Back to the current version to ask the agent.'
              : 'The agent isn’t available here.')}
        </p>
      )}
    </div>
  );
}

/** Set a scene for a video (scenePrompt.js): a ready scene, or one written
    from a few picks, put in the box to send. The agent builds it low poly
    (buildings, people walking, a background, a camera move) and renders
    the guide a video model follows. */
function ScenePrompt({ text, onPick }) {
  const [open, setOpen] = useState(false);
  const [c, setC] = useState(SCENE_DEFAULT);
  const pick = (k, label) => (
    <label className="m3ag-scene-f">
      <span>{label}</span>
      <select
        className="input"
        value={c[k]}
        onChange={(e) =>
          setC((x) => ({
            ...x,
            [k]: k === 'seconds' ? +e.target.value : e.target.value,
          }))
        }
      >
        {k === 'seconds'
          ? SCENE_SECONDS.map((v) => (
              <option key={v} value={v}>
                {v} s
              </option>
            ))
          : Object.entries(SCENE_LABELS[k]).map(([v, words]) => (
              <option key={v} value={v}>
                {words}
              </option>
            ))}
      </select>
    </label>
  );
  return (
    <div className="m3ag-ideas m3ag-scene">
      <div className="m3ag-ideas-h">
        <Icon name="film" />
        <b>Set a scene for a video</b>
        <button
          type="button"
          className="fz-ideas-more"
          aria-expanded={open}
          onClick={() => setOpen((x) => !x)}
        >
          <Icon name="sliders" />
          {open ? 'Examples' : 'Your own'}
        </button>
      </div>
      {open ? (
        <div className="m3ag-scene-form">
          {pick('place', 'Where')}
          {pick('time', 'When')}
          {pick('people', 'Who')}
          {c.people !== 'none' && pick('doing', 'Doing')}
          {pick('traffic', 'Traffic')}
          {pick('move', 'Camera')}
          {pick('seconds', 'Length')}
          {pick('frame', 'Frame')}
          <button
            type="button"
            className="btn btn-sm m3ag-scene-go"
            onClick={() => onPick(scenePromptText(c))}
          >
            Put it in the box
          </button>
        </div>
      ) : (
        SCENE_EXAMPLES.map((s) => (
          <button
            key={s}
            type="button"
            className={'dz-sugg' + (s === text ? ' on' : '')}
            onClick={() => onPick(s)}
          >
            {s.replace(/ Build it as .*$/, '')}
          </button>
        ))
      )}
      <p className="m3ag-ideas-note">
        A low-poly set with buildings, people walking and a background, a camera
        move, and the guide a video model follows. Free to build.
      </p>
    </div>
  );
}

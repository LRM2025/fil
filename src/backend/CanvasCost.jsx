import { useEffect, useMemo, useState } from 'react';
import { Icon, KCOL, KICON } from './ui.jsx';
import { supabase as db, allRows } from './supabase.js';
import { fmtCost } from './media.jsx';
import { costBreakdown, countOf } from './canvasCost.js';
import { jobsOf } from './nodeRuns.js';

/* What a canvas has cost, in the inspector with nothing selected, above
   the shortcuts: every paid run made on it, by what it made and the model
   that made it, how many, what each cost, and the total. */

const COLS = 'id,medium,model,status,credits,canvas_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The most runs one read asks for by id, so its address stays short.
const AT_ONCE = 100;
// Each canvas's runs as last read: shown again at once, then read anew.
const kept = new Map();

const chunks = (ids) =>
  Array.from({ length: Math.ceil(ids.length / AT_ONCE) }, (_, k) =>
    ids.slice(k * AT_ONCE, (k + 1) * AT_ONCE),
  );

/** Canvas `canvasId`'s runs: those made on it (generation_jobs.canvas_id),
    and those its nodes list (`nodeKey`, their ids joined) from before runs
    said where they were made, unless made on another canvas (a node pasted
    from there). With the ids of the chat replies among them. Read again when `key`
    changes (a run on it finishes); null until first read, { failed } when
    it couldn't be. */
function useCanvasRuns(canvasId, nodeKey, key) {
  const [read, setRead] = useState(() => kept.get(canvasId) || null);
  useEffect(() => {
    setRead(kept.get(canvasId) || null);
    let on = true;
    (async () => {
      const own = await allRows((from, to) =>
        db
          .from('generation_jobs')
          .select(COLS)
          .eq('canvas_id', canvasId)
          .order('id')
          .range(from, to),
      );
      if (own.error) throw own.error;
      const rows = own.data;
      const have = new Set(rows.map((r) => r.id));
      const ids = nodeKey
        ? nodeKey.split(',').filter((id) => !have.has(id))
        : [];
      for (const part of chunks(ids)) {
        const { data, error } = await db
          .from('generation_jobs')
          .select(COLS)
          .in('id', part);
        if (error) throw error;
        rows.push(
          ...data.filter((r) => !r.canvas_id || r.canvas_id === canvasId),
        );
      }
      // A chat reply is kept as a code run sharing its message's id.
      const chat = new Set();
      const code = rows
        .filter((r) => r.medium === 'code' && r.credits > 0)
        .map((r) => r.id);
      for (const part of chunks(code)) {
        const { data, error } = await db
          .from('canvas_chat_messages')
          .select('id')
          .in('id', part);
        if (error) throw error;
        for (const m of data) chat.add(m.id);
      }
      const got = { rows, chat };
      kept.set(canvasId, got);
      if (on) setRead(got);
    })().catch(() => on && setRead((r) => r || { failed: true }));
    return () => {
      on = false;
    };
  }, [canvasId, nodeKey, key]);
  return read;
}

/** The Cost section. `jobs` are the workspace's newest runs, kept live;
    `nodes` the canvas's; `outputs` the files each run made, by run. */
export function CostSec({ canvasId, jobs, nodes, outputs }) {
  // The runs the nodes list, the same list while it doesn't change.
  const nodeKey = useMemo(
    () =>
      [...new Set(nodes.flatMap((n) => jobsOf(n.c)))]
        .filter((id) => UUID.test(id))
        .sort()
        .join(','),
    [nodes],
  );
  // Runs on this canvas, their state kept live: it shows at once, and one
  // finishing reads the whole list again.
  const live = useMemo(() => {
    const known = new Set(nodeKey.split(','));
    return jobs.filter(
      (j) => j.canvas_id === canvasId || (!j.canvas_id && known.has(j.id)),
    );
  }, [jobs, nodeKey, canvasId]);
  const done = live
    .filter((j) => ['completed', 'failed'].includes(j.status))
    .map((j) => j.id + ':' + j.credits)
    .sort()
    .join(',');
  const read = useCanvasRuns(canvasId, nodeKey, done);
  const sum = useMemo(() => {
    if (!read || read.failed) return null;
    const rows = new Map(read.rows.map((r) => [r.id, r]));
    for (const j of live) rows.set(j.id, j);
    return costBreakdown([...rows.values()], {
      chat: read.chat,
      made: (id) => outputs.get(id)?.length,
    });
  }, [read, live, outputs]);
  const each = (g) => {
    const [lo, hi] = [g.min, g.max].map((x) => (x < 1 ? '<1' : fmtCost(x)));
    return lo === hi ? lo : `${lo}\u2060–\u2060${hi}`;
  };
  return (
    <section className="ps lv-costs">
      <div className="ps-h">
        Cost
        {sum?.running > 0 && <span>{sum.running} running</span>}
      </div>
      {read?.failed ? (
        <p className="ps-p">Couldn’t add up what this canvas cost just now.</p>
      ) : !sum ? (
        <span className="lv-costs-wait">
          <span className="spin" />
        </span>
      ) : sum.groups.length ? (
        <>
          <ul className="lv-cost-list">
            {sum.groups.map((g) => (
              <li key={g.key}>
                <span
                  className="lv-cost-ic"
                  style={{
                    color: g.kind === 'chat' ? 'var(--fg-3)' : KCOL[g.kind],
                  }}
                >
                  <Icon
                    name={
                      g.kind === 'chat' ? 'comment' : KICON[g.kind] || 'spark'
                    }
                  />
                </span>
                <span className="t">
                  {g.kind === 'chat' ? 'Chat' : g.model}
                  <small>
                    {countOf(g.kind, g.count)}
                    {g.count > 1 && ` · ${each(g)} each`}
                  </small>
                </span>
                <span className="n">{fmtCost(g.credits)}</span>
              </li>
            ))}
          </ul>
          <div className="lv-cost-total">
            <span>Total</span>
            <b>{fmtCost(sum.credits)}</b>
          </div>
        </>
      ) : (
        <p className="ps-p">
          {sum.running
            ? 'What’s being made adds up here once it’s done.'
            : 'Nothing generated here yet. What each run costs adds up here.'}
        </p>
      )}
    </section>
  );
}

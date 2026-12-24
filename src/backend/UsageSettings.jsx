import { useEffect, useMemo, useState } from 'react';
import { api } from './supabase.js';
import { MakerMark, modelLabel } from './media.jsx';
import { money } from '../data/money.js';

/* Settings › Usage: what your runs cost at their providers, as Fil worked
   it out from each one's public prices (server/usage.js): today, the days
   shown, a bar a day, and each model with its share. */

const SPANS = [7, 30, 90];
const KINDS = {
  image: 'Images',
  video: 'Video',
  '3d': '3D',
  code: 'Chat, pages and code',
  audio: 'Audio',
  helper: 'Planning, reviews and small jobs',
};
const dayOf = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayWords = (day) =>
  new Date(`${day}T12:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

export default function UsageSettings({ Group }) {
  const [span, setSpan] = useState(30);
  // { span, rows: [{ day, kind, model, runs, cents }] }, or { error }.
  const [got, setGot] = useState(null);
  const [at, setAt] = useState(null);
  useEffect(() => {
    let on = true;
    api('usage', {
      days: span,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }).then(
      (r) => on && setGot({ span, rows: r.rows }),
      (e) => on && setGot({ error: e.message }),
    );
    return () => {
      on = false;
    };
  }, [span]);
  const u = useMemo(() => {
    if (!got?.rows) return null;
    const days = Array.from({ length: got.span }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (got.span - 1 - i));
      return dayOf(d);
    });
    const perDay = new Map(days.map((d) => [d, 0]));
    const models = new Map();
    let total = 0;
    let runs = 0;
    for (const r of got.rows) {
      // Work done on this computer (a crop, an export) costs nothing.
      if (/^edit\//.test(r.model)) continue;
      total += r.cents;
      runs += r.runs;
      if (perDay.has(r.day)) perDay.set(r.day, perDay.get(r.day) + r.cents);
      const key = `${r.kind} ${modelLabel(r.model)}`;
      const m = models.get(key) || {
        key,
        kind: r.kind,
        model: r.model,
        runs: 0,
        cents: 0,
      };
      m.runs += r.runs;
      m.cents += r.cents;
      models.set(key, m);
    }
    const bars = days.map((day) => ({ day, cents: perDay.get(day) }));
    return {
      total,
      runs,
      bars,
      today: bars.at(-1).cents,
      most: Math.max(...bars.map((b) => b.cents), 1),
      models: [...models.values()].sort((a, b) => b.cents - a.cents),
    };
  }, [got]);
  if (got?.error)
    return (
      <p className="lv-setx-note" role="alert">
        {got.error}
      </p>
    );
  const shown = at != null ? u?.bars[at] : null;
  return (
    <>
      <p className="lv-setx-note">
        <span>
          Worked out from each provider’s public prices. Your provider’s own
          bill is the one that counts.
        </span>
      </p>
      <section className="lv-setx-group" aria-label="Spending">
        <div className="lv-use-h">
          <h4>Spending</h4>
          <div className="seg lv-use-seg" role="group" aria-label="Days shown">
            {SPANS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={span === n}
                onClick={() => setSpan(n)}
              >
                {n} days
              </button>
            ))}
          </div>
        </div>
        {u && (
          <div
            className={'lv-use-body' + (got.span !== span ? ' lv-use-dim' : '')}
          >
            <div className="lv-use-stats">
              <div>
                <small>Today</small>
                <b>{money(u.today)}</b>
              </div>
              <div>
                <small>Last {got.span} days</small>
                <b>{money(u.total)}</b>
              </div>
              <div>
                <small>Runs</small>
                <b>{u.runs.toLocaleString()}</b>
              </div>
              <div>
                <small>A day, on average</small>
                <b>{money(u.total / got.span)}</b>
              </div>
            </div>
            <div className="lv-use-chart">
              <p className="lv-use-read">
                {shown ? (
                  <>
                    <b>{dayWords(shown.day)}</b> {money(shown.cents)}
                  </>
                ) : (
                  'Each day'
                )}
              </p>
              <div
                className="lv-use-bars"
                style={{ '--n': u.bars.length }}
                role="img"
                aria-label={`Spending on each of the last ${got.span} days, ${money(u.total)} in all`}
                onPointerLeave={() => setAt(null)}
              >
                {u.bars.map((b, i) => (
                  <span
                    key={b.day}
                    className={'lv-use-bar' + (at === i ? ' on' : '')}
                    onPointerEnter={() => setAt(i)}
                  >
                    <i
                      style={{
                        height: b.cents
                          ? `max(2px, ${(b.cents / u.most) * 100}%)`
                          : 0,
                      }}
                    />
                  </span>
                ))}
              </div>
              <div className="lv-use-axis" aria-hidden="true">
                <span>{dayWords(u.bars[0].day)}</span>
                <span>Today</span>
              </div>
            </div>
          </div>
        )}
      </section>
      {u?.models.length > 0 && (
        <Group title="By model">
          <div className="lv-use-list">
            {u.models.map((m) => (
              <div key={m.key} className="lv-use-line">
                <span className="lv-use-ic" aria-hidden="true">
                  <MakerMark endpoint={m.model} />
                </span>
                <span className="lv-use-name">
                  <b>{modelLabel(m.model)}</b>
                  <small>{KINDS[m.kind] || m.kind}</small>
                </span>
                <span className="lv-use-share" aria-hidden="true">
                  <i
                    style={{ width: `${(m.cents / (u.total || 1)) * 100}%` }}
                  />
                </span>
                <span className="lv-use-num">
                  <b>{money(m.cents)}</b>
                  <small>
                    {m.runs === 1 ? '1 run' : `${m.runs.toLocaleString()} runs`}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </Group>
      )}
    </>
  );
}

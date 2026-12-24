import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Modal, ago, ClientLogo, useUI } from './ui.jsx';
import { api } from './supabase.js';
import { everyWhileShown } from './whileShown.js';
import { useAuth } from './authContext.js';
import { TOOL_SPECS } from '../../server/mcpCatalog.js';
import { canvasHash } from './canvasLinks.js';
import { money } from '../data/money.js';

/* #agents: Claude Code, Codex and other agents working in Fil over MCP
   (server/mcp.js): the server's address, how to add it to each client,
   every tool it offers, the agent keys with their daily caps, and what
   agents did. */

const SAY =
  'Make a canvas called “Northwind launch”. Add a prompt for a 16:9 hero image of a brutalist concrete tower vanishing into fog at dawn and generate it with Ideogram, then animate it into a 5-second video with a slow push-in. Tell me the price first.';

/** What the Codex app's composer is filled with: the terminal setup,
    for Codex to run. The app never sends it on its own. Adding the server
    starts its sign-in , so login is the fallback. */
const codexSetup = (url) =>
  [
    'Connect Fil to Codex so you can work on my Fil canvases.',
    `1. Run \`codex mcp add fil --url ${url}\`. It opens Fil in my browser and waits while I allow it, so give it a few minutes.`,
    '2. Run `codex mcp list`. If fil says Not logged in, run `codex mcp login fil` and wait for me again.',
    '3. Once fil is signed in, tell me to start a new thread so its tools load.',
    `If the codex command isn’t there, add \`[mcp_servers.fil]\` with \`url = "${url}"\` to ~/.codex/config.toml instead, and I’ll sign in when Codex asks.`,
  ].join('\n');

/** How each client adds the server: with only its address, signing in
    through the browser (server/mcpAuth.js), or, given a `key`, with that.
    `install` is the client's own one-click link, filled with the address
    and nothing secret, so it's offered only without a key. The address is
    this computer's, so only apps running on it can connect. */
export function clientSetups(url, key) {
  if (!key)
    return [
      {
        id: 'claude-code',
        name: 'Claude Code',
        logo: 'claude',
        file: 'Terminal',
        code: `claude mcp add --transport http --scope user fil ${url}`,
        after:
          'Start Claude Code, run /mcp, pick fil and sign in: Fil opens in your browser to allow it.',
      },
      {
        id: 'codex',
        name: 'Codex',
        logo: 'openai',
        install: {
          label: 'Open in Codex',
          href: `codex://threads/new?prompt=${encodeURIComponent(codexSetup(url))}`,
          note: 'The Codex app opens with the setup written out. Send it and approve the commands; Fil opens in your browser to allow Codex.',
        },
        file: 'Terminal',
        code: `codex mcp add fil --url ${url}`,
        after:
          'It opens Fil in your browser to allow Codex (if it doesn’t, run codex mcp login fil). Then codex mcp list shows fil, signed in.',
      },
      {
        id: 'cursor',
        name: 'Cursor',
        logo: 'cursor',
        install: {
          label: 'Add to Cursor',
          href: `cursor://anysphere.cursor-deeplink/mcp/install?name=fil&config=${encodeURIComponent(btoa(JSON.stringify({ url })))}`,
          note: 'Cursor opens its MCP settings to install fil. Install it, press Connect beside it and allow it in your browser.',
        },
        file: '~/.cursor/mcp.json',
        code: `{\n  "mcpServers": {\n    "fil": { "url": "${url}" }\n  }\n}`,
        after:
          'Open Cursor Settings › MCP and press Connect beside fil, then allow it in the browser.',
      },
      {
        id: 'vscode',
        name: 'VS Code',
        logo: 'vscode',
        install: {
          label: 'Add to VS Code',
          href: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: 'fil', type: 'http', url }))}`,
          note: 'VS Code asks to install fil. Install it and sign in to Fil when it asks; then Copilot’s agent mode can use it.',
        },
        file: '.vscode/mcp.json',
        code: `{\n  "servers": {\n    "fil": { "type": "http", "url": "${url}" }\n  }\n}`,
        after:
          'Start fil from MCP: List Servers. VS Code asks you to sign in to Fil in the browser; then Copilot’s agent mode can use it.',
      },
      {
        id: 'other',
        name: 'Any client',
        logo: null,
        file: 'Streamable HTTP',
        code: `URL      ${url}\nSign-in  OAuth, found from the URL`,
        after:
          'Any MCP client that speaks Streamable HTTP and OAuth connects the same way. For scripts and CI, make a key under Keys and limits and send it as a Bearer token.',
      },
    ];
  return [
    {
      id: 'claude-code',
      name: 'Claude Code',
      logo: 'claude',
      file: 'Terminal',
      code: `claude mcp add --transport http fil ${url} \\\n  --scope user --header "Authorization: Bearer ${key}"`,
      after:
        'Start Claude Code and run /mcp: fil shows as connected, with its tools. Then ask in plain words.',
    },
    {
      id: 'codex',
      name: 'Codex',
      logo: 'openai',
      file: 'Terminal',
      code: `export FIL_API_KEY=${key}\ncodex mcp add fil --url ${url} \\\n  --bearer-token-env-var FIL_API_KEY`,
      after:
        'Keep FIL_API_KEY in your shell profile so Codex finds it. codex mcp list shows the server; then ask in plain words.',
    },
    {
      id: 'cursor',
      name: 'Cursor',
      logo: 'cursor',
      file: '~/.cursor/mcp.json',
      code: `{\n  "mcpServers": {\n    "fil": {\n      "url": "${url}",\n      "headers": { "Authorization": "Bearer ${key}" }\n    }\n  }\n}`,
      after: 'Open Cursor Settings › MCP: fil turns green once it connects.',
    },
    {
      id: 'vscode',
      name: 'VS Code',
      logo: 'vscode',
      file: '.vscode/mcp.json',
      code: `{\n  "servers": {\n    "fil": {\n      "type": "http",\n      "url": "${url}",\n      "headers": { "Authorization": "Bearer ${key}" }\n    }\n  }\n}`,
      after:
        'Run MCP: List Servers from the Command Palette and start fil. Copilot’s agent mode can then use it.',
    },
    {
      id: 'other',
      name: 'Any client',
      logo: null,
      file: 'Streamable HTTP',
      code: `URL     ${url}\nHeader  Authorization: Bearer ${key}`,
      after:
        'Any MCP client that speaks Streamable HTTP and can send a header works the same way.',
    },
  ];
}

function Code({ label, code, toast }) {
  return (
    <div className="code">
      <div className="cap">
        <span>{label}</span>
        <button
          type="button"
          className="icon-btn copy"
          aria-label="Copy"
          data-tip="Copy"
          onClick={() =>
            navigator.clipboard
              ?.writeText(code.replace(/\\\n\s*/g, ''))
              .then(() => toast('Copied', { quiet: true }))
          }
        >
          <Icon name="copy" />
        </button>
      </div>
      <pre>{code}</pre>
    </div>
  );
}

/** A daily cap in words: “No cap”, “$5.00 a day”. */
const capOf = (k) =>
  k.daily_credits ? `${money(k.daily_credits)} a day` : 'No cap';
/** A cap typed in dollars, in cents, or null for none. */
const centsOf = (text) =>
  Math.round(Number(String(text || '').replace(/[^\d.]/g, '')) * 100) || null;

/** Quick picks in a cap's dialog, as on the page that connects an app
    (ConnectAgent.jsx), in dollars. */
const CAP_PICKS = [
  ['2', '$2'],
  ['5', '$5'],
  ['20', '$20'],
  ['', 'No cap'],
];

// The keys as last read in this tab, by whom, shown at once when the page
// opens again while they're read once more.
let lastRead = { user: null, data: null };

export default function AgentsPane({ toast, fail }) {
  const { ask, openMenu } = useUI();
  const url = `${location.origin}/mcp`;
  const [tab, setTab] = useState('connect');
  const [client, setClient] = useState('claude-code');
  const steps = useRef(null);
  const { user } = useAuth();
  const [data, setData] = useState(() =>
    lastRead.user === user?.id ? lastRead.data : null,
  );
  const [missing, setMissing] = useState('');
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  // The key or app whose daily cap is being changed, and the cap typed.
  const [capping, setCapping] = useState(null);
  const [capText, setCapText] = useState('');
  const load = useCallback(
    () =>
      api('agentKeys')
        .then((d) => {
          lastRead = { user: user?.id, data: d };
          setData(d);
          setMissing('');
        })
        .catch((e) => setMissing(e.message)),
    [user?.id],
  );
  useEffect(() => {
    load();
    return everyWhileShown(load, 30000);
  }, [load]);
  const keys = data?.keys || [];
  const live = keys.filter((k) => !k.revoked_at);
  const activity = data?.activity || [];
  const calls = live.reduce((n, k) => n + k.calls_today, 0);
  const spent = live.reduce((n, k) => n + k.spent_today, 0);
  const clients = [...new Set(activity.map((a) => a.client))];
  // Placeholders in the counts until the keys are read, rather than zeros.
  const counting = !data && !missing && (
    <i className="lv-sk" style={{ width: 64 }} />
  );
  const setups = clientSetups(url, made?.key);
  const setup = setups.find((c) => c.id === client) || setups[0];

  async function create(form) {
    setBusy(true);
    try {
      const out = await api('createAgentKey', {
        name: String(form.get('name') || '').trim(),
        dailyCredits: centsOf(form.get('cap')),
      });
      setMade(out);
      setMaking(false);
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  // Connect an agent: pick the app, then its steps, without a key, in view.
  function pickApp(anchor) {
    openMenu(
      anchor,
      clientSetups(url).map((c) => ({
        label: c.name,
        sub: clients.includes(c.name) ? 'Connected' : undefined,
        icon: <ClientLogo client={c.name} />,
        on: tab === 'connect' && client === c.id,
        v: c.id,
      })),
      (id) => {
        setMade(null);
        setClient(id);
        setTab('connect');
        requestAnimationFrame(() =>
          steps.current?.scrollIntoView({
            block: 'nearest',
            behavior: 'smooth',
          }),
        );
      },
    );
  }
  function editCap(k) {
    setCapText(k.daily_credits ? String(k.daily_credits / 100) : '');
    setCapping(k);
  }
  async function saveCap() {
    const k = capping;
    const cap = centsOf(capText);
    setBusy(true);
    try {
      setData(
        await api('setAgentKeyCap', {
          id: k.id,
          dailyCredits: cap,
        }),
      );
      setCapping(null);
      toast(
        cap
          ? `“${k.name}” can spend ${money(cap)} a day`
          : `“${k.name}” has no daily cap`,
        { quiet: true },
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(k) {
    const app = k.source === 'connect';
    if (
      !(await ask(
        app
          ? {
              title: `Disconnect “${k.name}”?`,
              text: 'It stops working at once; connect it again any time.',
              confirm: 'Disconnect',
              danger: true,
            }
          : {
              title: `Revoke “${k.name}”?`,
              text: 'Agents using this key stop working at once.',
              confirm: 'Revoke',
              danger: true,
            },
      ))
    )
      return;
    try {
      setData(await api('revokeAgentKey', { id: k.id }));
      if (made?.row?.id === k.id) setMade(null);
      toast(`${app ? 'Disconnected' : 'Revoked'} “${k.name}”`, {
        quiet: true,
      });
    } catch (e) {
      fail(e);
    }
  }

  return (
    <section className="pane on" data-pane="agents">
      <div className="agents">
        <div className="ag-head">
          <div>
            <h1>Agents</h1>
            <p>
              Let Claude Code, Codex, Cursor and other agents on this computer
              work on your canvases, using the API keys you’ve added without
              seeing them. What they make shows up live on the canvas and in the
              library, marked with the agent that made it.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              aria-haspopup="menu"
              onClick={(e) => pickApp(e.currentTarget)}
            >
              <Icon name="plus" />
              Connect an agent
            </button>
          </div>
        </div>
        <div className="stat-row">
          <div className="stat">
            <span className="l">
              <span className={'dot ' + (missing ? 'warn' : 'ok')} />
              MCP server
            </span>
            <span className="v mono lv-ellipsis" style={{ fontSize: 13 }}>
              {url.replace(/^https?:\/\//, '')}
            </span>
          </div>
          <div className="stat">
            <span className="l">Connected agents</span>
            <span className="v">
              {counting ? (
                counting
              ) : (
                <>
                  {clients.length}{' '}
                  <small>{clients.join(', ') || 'None yet'}</small>
                </>
              )}
            </span>
          </div>
          <div className="stat">
            <span className="l">Agent changes today</span>
            <span className="v num">
              {counting || (
                <>
                  {calls.toLocaleString()}{' '}
                  <small>
                    {live.length} {live.length === 1 ? 'key' : 'keys'}
                  </small>
                </>
              )}
            </span>
          </div>
          <div className="stat">
            <span className="l">Agent spend today</span>
            <span className="v num">{counting || <>{money(spent)}</>}</span>
          </div>
        </div>
        {missing && (
          <p className="note">
            <Icon name="warn" />
            <span>{missing}</span>
          </p>
        )}
        <div className="tabs" role="tablist">
          {[
            ['connect', 'Connect'],
            ['tools', 'MCP tools'],
            ['keys', 'Keys and limits'],
            ['activity', 'Activity'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={'tabp' + (tab === 'connect' ? ' on' : '')}>
          <div className="connect" ref={steps}>
            <div className="clients-list" role="tablist">
              {setups.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={client === c.id}
                  onClick={() => setClient(c.id)}
                >
                  <ClientLogo client={c.name} />
                  {c.name}
                  <span className="st">
                    {clients.includes(c.name) && (
                      <>
                        <span
                          className="dot ok"
                          style={{ width: 6, height: 6 }}
                        />
                        <span className="st-t">Connected</span>
                      </>
                    )}
                  </span>
                </button>
              ))}
            </div>
            <div className="steps">
              <div className="step">
                <span>1</span>
                <div style={{ minWidth: 0 }}>
                  <h3>Add the server</h3>
                  {made && (
                    <p>
                      With your new key “{made.row.name}” filled in.{' '}
                      <button
                        type="button"
                        className="btn btn-sm btn-plain"
                        onClick={() => setMade(null)}
                      >
                        Connect without a key
                      </button>
                    </p>
                  )}
                  {setup.install && (
                    <>
                      <a className="btn btn-primary" href={setup.install.href}>
                        <ClientLogo client={setup.name} />
                        {setup.install.label}
                      </a>
                      <p style={{ marginTop: 10 }}>{setup.install.note}</p>
                      <p className="lv-or">Or add it yourself</p>
                    </>
                  )}
                  <Code label={setup.file} code={setup.code} toast={toast} />
                  <p style={{ marginTop: 10 }}>{setup.after}</p>
                </div>
              </div>
              <div className="step">
                <span>2</span>
                <div>
                  <h3>{made ? 'That’s it' : 'Allow it in your browser'}</h3>
                  <p>
                    {made
                      ? 'The key works on every canvas, up to its daily cap.'
                      : 'The app opens Fil to ask for access. Check it’s the app you just set up, pick a daily cap and allow it. It works on every canvas; disconnect it any time under Keys and limits.'}
                  </p>
                </div>
              </div>
              <div className="step">
                <span>3</span>
                <div>
                  <h3>Ask for something</h3>
                  <div className="say">“{SAY}”</div>
                  <p style={{ marginTop: 10 }}>
                    The agent builds it on the canvas as it goes: prompts,
                    generation nodes and their links, every run, and a log of
                    what it did. Paid runs say their price first.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className={'tabp' + (tab === 'tools' ? ' on' : '')}>
          <p style={{ fontSize: 13.5, color: 'var(--fg-3)', maxWidth: '46em' }}>
            The server speaks Streamable HTTP. Reading and building canvases
            costs nothing; <span className="mono">generate</span>,{' '}
            <span className="mono">edit_image</span> and{' '}
            <span className="mono">turn_into_skill</span> use your API keys,
            never for more than the <span className="mono">max_cents</span>{' '}
            they’re given. Runs return at once;{' '}
            <span className="mono">check_node</span> waits for the result.
          </p>
          <div className="tool-cards">
            {TOOL_SPECS.map((t) => (
              <ToolCard key={t.name} t={t} />
            ))}
          </div>
        </div>
        <div className={'tabp' + (tab === 'keys' ? ' on' : '')}>
          <div className="limits">
            <div className="limit">
              <h3>Daily caps</h3>
              <p>
                Every app you connect, and every key, has its own cap on what it
                spends in 24 hours; change one any time from its row below. A
                run that would go over stops with a clear message; you keep
                working.
              </p>
            </div>
            <div className="limit">
              <h3>
                Keys for scripts{' '}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setMaking(true)}
                  disabled={!!missing && !data}
                >
                  <Icon name="plus" />
                  New key
                </button>
              </h3>
              <p>
                Apps sign in through the browser. For scripts, CI and clients
                that can’t, make a key and send it as a Bearer token.
              </p>
            </div>
          </div>
          <div className="tscroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Access</th>
                  <th>Daily cap</th>
                  <th>Today</th>
                  <th>Last used</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr
                    key={k.id}
                    style={k.revoked_at ? { opacity: 0.45 } : null}
                  >
                    <td>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          color: 'var(--fg)',
                        }}
                      >
                        <span className="who">
                          <ClientLogo client={k.client || k.name} />
                        </span>
                        {k.name}
                      </span>
                    </td>
                    <td>
                      {k.source === 'connect' ? (
                        <span className="tag">Connected</span>
                      ) : (
                        <span className="mono">fct_••••{k.hint}</span>
                      )}
                    </td>
                    <td className="num">
                      {k.revoked_at ? (
                        capOf(k)
                      ) : (
                        <button
                          type="button"
                          className="lv-ag-cap"
                          aria-label={`Change the daily cap of “${k.name}”, ${capOf(k)}`}
                          onClick={() => editCap(k)}
                        >
                          {capOf(k)}
                          <Icon name="pencil" />
                        </button>
                      )}
                    </td>
                    <td className="num">
                      {money(k.spent_today)} · {k.calls_today}{' '}
                      {k.calls_today === 1 ? 'call' : 'calls'}
                    </td>
                    <td>{k.last_used_at ? ago(k.last_used_at) : 'never'}</td>
                    <td>
                      {k.revoked_at ? (
                        k.source === 'connect' ? (
                          'Disconnected'
                        ) : (
                          'Revoked'
                        )
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-plain"
                          onClick={() => revoke(k)}
                        >
                          {k.source === 'connect' ? 'Disconnect' : 'Revoke'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!keys.length && (
                  <tr>
                    <td colSpan={6} style={{ color: 'var(--fg-3)' }}>
                      {data
                        ? 'Nothing connected yet. Add Fil to Claude Code, Codex or Cursor under Connect.'
                        : 'Loading…'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className={'tabp' + (tab === 'activity' ? ' on' : '')}>
          <div className="tscroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Tool</th>
                  <th>What it did</th>
                  <th>Cost</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {activity.map((a, i) => (
                  <tr key={i}>
                    <td>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          color: 'var(--fg)',
                        }}
                      >
                        <span className="who">
                          <ClientLogo client={a.client} />
                        </span>
                        {a.client}
                        {a.key && <span className="tag">{a.key}</span>}
                      </span>
                    </td>
                    <td>
                      <span className="mono">{a.tool}</span>
                    </td>
                    <td className="wrap">
                      {a.canvas_id ? (
                        <a href={canvasHash(a.canvas_id)}>{a.summary}</a>
                      ) : (
                        a.summary
                      )}
                    </td>
                    <td className="num">
                      {a.credits ? money(a.credits) : '—'}
                    </td>
                    <td>{ago(a.created_at)}</td>
                  </tr>
                ))}
                {!activity.length && (
                  <tr>
                    <td colSpan={5} style={{ color: 'var(--fg-3)' }}>
                      {data
                        ? 'Nothing yet. What agents do shows here, and on the canvases they work on.'
                        : 'Loading…'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      {making && (
        <Modal
          title="New agent key"
          onClose={() => setMaking(false)}
          onSubmit={create}
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setMaking(false)}
              >
                Cancel
              </button>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                Create key
              </button>
            </>
          }
        >
          <div className="field">
            <label htmlFor="keyName">Name</label>
            <input
              className="input"
              id="keyName"
              name="name"
              required
              maxLength={60}
              defaultValue={setup.id === 'other' ? '' : setup.name}
              placeholder="Claude Code · laptop"
            />
          </div>
          <div className="field">
            <label htmlFor="keyCap">Daily cap in dollars</label>
            <input
              className="input num"
              id="keyCap"
              name="cap"
              inputMode="decimal"
              defaultValue="5"
              placeholder="No cap"
            />
          </div>
          <p className="lv-note">
            The key works on every canvas. Leave the cap empty for none.
          </p>
        </Modal>
      )}
      {capping && (
        <Modal
          title="Daily cap"
          onClose={() => setCapping(null)}
          onSubmit={saveCap}
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setCapping(null)}
              >
                Cancel
              </button>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                Save
              </button>
            </>
          }
        >
          <p className="lv-note">
            What “{capping.name}” may spend in 24 hours. It applies from its
            next run; a run that would go over stops with a clear message.
          </p>
          <div className="field">
            <label htmlFor="capCredits">Dollars a day</label>
            <input
              className="input num"
              id="capCredits"
              inputMode="decimal"
              value={capText}
              onChange={(e) => setCapText(e.target.value)}
              placeholder="No cap"
            />
            <div className="seg lv-ag-picks">
              {CAP_PICKS.map(([v, label]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={capText.replace(/[^\d.]/g, '') === v}
                  onClick={() => setCapText(v)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {(() => {
            const cap = centsOf(capText);
            const spent = capping.spent_today;
            return cap > 0 && spent >= cap ? (
              <p className="lv-note">
                It has spent {money(spent)} in the last 24 hours, so its paid
                runs stop until some of that is a day old. Everything else keeps
                working.
              </p>
            ) : null;
          })()}
        </Modal>
      )}
      {made && !made.closed && (
        <Modal
          title="Key created"
          wide
          onClose={() => {
            setMade((m) => ({ ...m, closed: true }));
            setTab('connect');
          }}
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  navigator.clipboard
                    ?.writeText(made.key)
                    .then(() => toast('Key copied', { quiet: true }))
                }
              >
                <Icon name="copy" />
                Copy key
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setMade((m) => ({ ...m, closed: true }));
                  setTab('connect');
                }}
              >
                Done
              </button>
            </>
          }
        >
          <p className="note">
            <Icon name="warn" />
            <span>
              Copy it now. For safety it’s shown once, then only its last four
              characters.
            </span>
          </p>
          <div className="keybox">{made.key}</div>
          <Code
            label={`${setup.name} · ${setup.file}`}
            code={setup.code}
            toast={toast}
          />
        </Modal>
      )}
    </section>
  );
}

function ToolCard({ t }) {
  const props = Object.keys(t.inputSchema.properties || {});
  const need = new Set(t.inputSchema.required || []);
  // The tools that run models (PAID in server/mcpCatalog.js).
  const paid = t.annotations?.idempotentHint === false;
  return (
    <div className="tcard">
      <div className="tcard-h">
        <b>{t.name}</b>
        {paid && (
          <span className="tag">
            <span className="dot c1" />
            uses your keys
          </span>
        )}
      </div>
      <p>{t.description}</p>
      {props.length > 0 && (
        <div className="params">
          {props.map((p) => (
            <code key={p} className={need.has(p) ? 'req' : ''}>
              {p}
              {need.has(p) ? '' : '?'}
            </code>
          ))}
        </div>
      )}
    </div>
  );
}

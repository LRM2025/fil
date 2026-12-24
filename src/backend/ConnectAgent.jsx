import { useEffect, useState } from 'react';
import { api } from './supabase.js';
import { Icon, BrandMark, ClientLogo, useLook } from './ui.jsx';
import BrandGradients from '../components/BrandGradients.jsx';

/* #connect/<request>: an app (Claude Code, Codex, Cursor…) given only Fil's
   /mcp address asks to work here, the standard MCP way (server/mcpAuth.js
   sends the browser here). You see who's asking and what it can do, pick a
   daily cap, and allow it; Fil sends the app a one-time code and the app
   gets its own agent key. */

const ROUTE = /^#connect\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;
/** The request in a #connect hash, or null. */
export const connectRoute = (hash = '') => ROUTE.exec(hash)?.[1] || null;

const CAPS = [
  [200, '$2 a day'],
  [500, '$5 a day'],
  [2000, '$20 a day'],
  ['', 'No daily cap'],
];

export default function ConnectAgent({ request }) {
  useLook();
  const [ask, setAsk] = useState(null);
  const [error, setError] = useState('');
  const [cap, setCap] = useState('500');
  const [state, setState] = useState('ask'); // ask · busy · sent · denied
  // Allow waits a moment after the question shows, so a click or a key
  // already on its way (another site's double click) can't answer it.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ask) return;
    const t = setTimeout(() => setReady(true), 1000);
    return () => clearTimeout(t);
  }, [ask]);
  useEffect(() => {
    let alive = true;
    api('agentRequest', { request })
      .then((a) => alive && setAsk(a))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [request]);
  async function allow() {
    setState('busy');
    setError('');
    try {
      const { redirect } = await api('approveAgent', {
        request,
        dailyCredits: cap ? Number(cap) : null,
      });
      setState('sent');
      location.replace(redirect);
    } catch (e) {
      setError(e.message);
      setState('ask');
    }
  }
  function deny() {
    setState('denied');
    if (ask?.deny) location.replace(ask.deny);
  }
  const app = ask?.client || 'An app';
  return (
    <div className="login lv-connect">
      <BrandGradients />
      <a className="btn btn-plain login-back" href="#studio">
        <Icon name="arrow-l" />
        Fil
      </a>
      <div className="login-in">
        <div className="lv-connect-marks" aria-hidden="true">
          <BrandMark />
          <Icon name="arrow-r" />
          <span className="lv-connect-app">
            <ClientLogo client={app} />
          </span>
        </div>
        {state === 'sent' ? (
          <>
            <h1>{app} is connected</h1>
            <p className="lv-auth-msg" role="status">
              Go back to {app}: it can work in Fil now. You can close this tab.
            </p>
          </>
        ) : state === 'denied' ? (
          <>
            <h1>Not connected</h1>
            <p className="lv-auth-msg" role="status">
              {app} wasn’t given access. You can close this tab.
            </p>
          </>
        ) : (
          <>
            <h1>Connect {app} to Fil</h1>
            {error && !ask ? (
              <p className="lv-auth-msg bad" role="alert">
                {error}
              </p>
            ) : (
              <>
                <p className="lv-connect-who">
                  {!ask || ask.local ? (
                    `${app} will work in Fil on this computer.`
                  ) : (
                    <>
                      It says it’s {app}, and asks from <b>{ask.returns}</b>.
                      Allow it only if you know that address.
                    </>
                  )}
                </p>
                <ul className="lv-connect-list">
                  <li>
                    <Icon name="canvas" />
                    Read and build your canvases: prompts, files, skills and the
                    links between them
                  </li>
                  <li>
                    <Icon name="bolt" />
                    Generate with your API keys, without seeing them. It gets
                    the price first and never spends more than it’s allowed
                  </li>
                  <li>
                    <Icon name="history" />
                    Everything it does shows on the canvas, tagged {app}
                  </li>
                </ul>
                <label className="lv-connect-cap" htmlFor="connectCap">
                  <span>Daily cap</span>
                  <select
                    id="connectCap"
                    className="input"
                    value={cap}
                    onChange={(e) => setCap(e.target.value)}
                  >
                    {CAPS.map(([v, l]) => (
                      <option key={l} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!ready || state === 'busy'}
                  onClick={allow}
                >
                  {state === 'busy' ? <span className="spin" /> : 'Allow'}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={!ask || state === 'busy'}
                  onClick={deny}
                >
                  Cancel
                </button>
                {error && (
                  <p className="lv-auth-msg bad" role="alert">
                    {error}
                  </p>
                )}
              </>
            )}
            <p className="fine">
              {ask
                ? `After you allow, Fil sends you back to ${ask.returns}. `
                : ''}
              {ask?.local
                ? `If that page says it can’t be reached, ${app} is running elsewhere: copy its whole address and paste it into ${app}. `
                : ''}
              See what it does, or disconnect it, under{' '}
              <a href="#agents">Agents</a>.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

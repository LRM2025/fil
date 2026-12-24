import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon } from './ui.jsx';
import { keptText, pageText } from './pageText.js';
import { PlanBridge } from './planView.jsx';
import { useLive } from './liveBudget.js';
import {
  nodeDoc,
  readContract,
  keepable,
  keptOutput,
  STATE_MAX,
  OUT_MAX,
  NODE_H,
  H_MIN,
  H_MAX,
  THEME_VARS,
} from './customNode.js';

/* A Custom node's page (customNode.js) run on its canvas tile and in its
   full view, and the canvas it talks to. The canvas (PlanBridge's
   `custom(id, asset)`) gives the node, the nodes wired into it and how to
   save on it; the page's changes to what it keeps and what it gives are
   saved on the node a moment's worth at a time, and what changes on the
   canvas (the node saved in another tab or by an agent, a node wired in, the
   theme) goes to the page as it happens. On a tile the page takes the pointer
   only once its node is selected, so the canvas still drags and selects it.
   Elsewhere (the Library, a chat), the page runs on its own, keeping
   nothing. */

// Where the files it's given come from: the studio's own links, and the
// Storage they lead to.
const HOSTS = (() => {
  const out = [];
  try {
    out.push(location.origin);
  } catch {}
  try {
    out.push(new URL(import.meta.env.VITE_SUPABASE_URL).origin);
  } catch {}
  return out;
})();
// Changes a moment apart are saved once.
const QUIET = 500;
// How long after its node is selected the page takes the pointer.
const ARM = 400;
const NO_INPUTS = [];

/** The studio's colours as a page is given them: { mode, vars }, read
    again when the theme changes. */
function useStudioTheme() {
  const read = () => {
    const root = document.documentElement;
    const cs = getComputedStyle(root);
    const vars = {};
    for (const k of THEME_VARS) {
      const v = cs.getPropertyValue('--' + k).trim();
      if (v) vars[k] = v;
    }
    return { mode: root.dataset.theme === 'light' ? 'light' : 'dark', vars };
  };
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    const again = () =>
      setTheme((t) => {
        const next = read();
        return JSON.stringify(next) === JSON.stringify(t) ? t : next;
      });
    const watch = new MutationObserver(again);
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => watch.disconnect();
  }, []);
  return theme;
}

/** Custom node page `asset`: on node `node`'s tile (its id), taking the
    pointer while `active`; `interactive` in the full view; `still` only
    its name, where nothing runs. A preview (Plugins › Nodes) gives the page
    itself as `html`, and the state and wired nodes it runs with as
    `sample`: it can be tried, and keeps nothing. */
export function CustomNodeView({
  asset,
  node: nodeId = null,
  active = false,
  interactive = false,
  still = false,
  html = null,
  sample = null,
}) {
  const canvas = useContext(PlanBridge);
  const on =
    canvas && !still && !sample ? canvas.custom?.(nodeId, asset) || null : null;
  const [text, setText] = useState(() => html ?? keptText(asset.id) ?? null);
  useEffect(() => {
    let live = true;
    if (html != null) return void setText(html);
    if (!asset.url) return;
    pageText(asset).then(
      (t) => live && setText(t),
      () => live && setText(''),
    );
    return () => {
      live = false;
    };
    // The file, by its id, once it has a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.id, !!asset.url, html]);
  const contract = useMemo(() => readContract(text), [text]);
  const [running, liveRef] = useLive('node', !interactive, false);
  // Names this frame's messages: a page loaded again is told again.
  const key = useMemo(
    () => 'fil' + Math.random().toString(36).slice(2),
    [asset.id, running],
  );
  const doc = useMemo(
    () => (text ? nodeDoc(text, { key, hosts: HOSTS }) : null),
    [text, key],
  );
  const theme = useStudioTheme();
  const frame = useRef(null);
  const [height, setHeight] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => setError(null), [doc]);
  const state = on ? (on.node.c.state ?? null) : (sample?.state ?? null);
  const inputs = on?.inputs || sample?.inputs || NO_INPUTS;
  // A preview is there to be tried.
  const editable = on ? !!on.editable : !!sample;
  // What the canvas holds now, for the page's messages.
  const now = useRef(null);
  now.current = { state, inputs, theme, editable, on, contract };
  // What the page was last given (or told the canvas), as JSON, and
  // whether it has said hello yet.
  const shown = useRef({});
  const ready = useRef(false);
  // Its changes not yet saved: { state, out }.
  const pending = useRef(null);
  const timer = useRef(0);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = 0;
    const p = pending.current;
    pending.current = null;
    const c = now.current.on?.node.c;
    if (!p || !c) return;
    // What the node holds already isn't saved again: every page open on the
    // canvas gives the same output when the state changes, and the first
    // to save it is enough.
    const change = Object.fromEntries(
      Object.entries(p).filter(
        ([k, v]) => JSON.stringify(v) !== JSON.stringify(c[k] ?? null),
      ),
    );
    if (Object.keys(change).length) now.current.on.save(change);
  }, []);
  useEffect(() => flush, [flush]);
  const post = useCallback(
    (m) =>
      frame.current?.contentWindow?.postMessage({ filNode: key, ...m }, '*'),
    [key],
  );
  const init = useCallback(() => {
    const c = now.current;
    shown.current = {
      state: JSON.stringify(c.state),
      inputs: JSON.stringify(c.inputs),
      theme: JSON.stringify(c.theme),
    };
    ready.current = true;
    post({
      type: 'init',
      state: c.state,
      inputs: c.inputs,
      theme: c.theme,
      editable: c.editable,
      node: c.on ? { id: c.on.node.id, name: c.on.node.name } : null,
      auto: c.contract.height === 'auto',
    });
  }, [post]);
  // Heard before the page's own scripts can run: its hello comes first.
  useLayoutEffect(() => {
    ready.current = false;
    const hear = (e) => {
      const w = frame.current?.contentWindow;
      const m = e.data;
      if (!w || e.source !== w || !m || m.filNode !== key) return;
      const c = now.current;
      if (m.type === 'hello') return init();
      if (m.type === 'size')
        return setHeight(
          Math.min(H_MAX, Math.max(H_MIN, Math.round(Number(m.value) || 0))) ||
            null,
        );
      if (m.type === 'error')
        return setError(
          String(m.value || 'Something went wrong.').slice(0, 200),
        );
      // Escape the page didn't use: the studio's, as if pressed there.
      if (m.type === 'escape') {
        frame.current?.blur();
        return void dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        );
      }
      if ((m.type !== 'state' && m.type !== 'output') || !c.editable || !c.on)
        return;
      const v =
        m.type === 'state' ? keepable(m.value, STATE_MAX) : keptOutput(m.value);
      if (v === undefined)
        return setError(
          m.type === 'state'
            ? `What it keeps came to over ${STATE_MAX.toLocaleString('en')} characters, so it wasn’t saved.`
            : `What it gives came to over ${OUT_MAX.toLocaleString('en')} characters, so it wasn’t passed on.`,
        );
      if (m.type === 'state') shown.current.state = JSON.stringify(v);
      pending.current = {
        ...pending.current,
        [m.type === 'state' ? 'state' : 'out']: v,
      };
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, QUIET);
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, [key, init, flush]);
  // What changed on the canvas, to the page: not its own change on its way
  // to being saved, which it shows already.
  useEffect(() => {
    if (!ready.current || (pending.current && 'state' in pending.current))
      return;
    const s = JSON.stringify(state);
    if (s === shown.current.state) return;
    shown.current.state = s;
    post({ type: 'state', value: state });
  }, [state, post]);
  useEffect(() => {
    if (!ready.current) return;
    const s = JSON.stringify(inputs);
    if (s === shown.current.inputs) return;
    shown.current.inputs = s;
    post({ type: 'inputs', value: inputs });
  }, [inputs, post]);
  useEffect(() => {
    if (!ready.current) return;
    const s = JSON.stringify(theme);
    if (s === shown.current.theme) return;
    shown.current.theme = s;
    post({ type: 'theme', value: theme });
  }, [theme, post]);
  // A moment after its node is selected, so the click that selected it and
  // a second one (a double-click opens the full view) stay the canvas's.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!active) return setArmed(false);
    const t = setTimeout(() => setArmed(true), ARM);
    return () => clearTimeout(t);
  }, [active]);
  const takes = interactive || armed;
  const name = contract.name || asset.name || 'Custom node';
  const tall =
    height ?? (typeof contract.height === 'number' ? contract.height : NODE_H);
  const runs = !!doc && !still && (interactive || running);
  return (
    <div
      ref={liveRef}
      className={
        'lv-custom' + (interactive ? ' live' : '') + (takes ? ' on' : '')
      }
      style={interactive ? undefined : { height: tall }}
    >
      {runs ? (
        <iframe
          ref={frame}
          key={key}
          title={name}
          // Forms work in the page (their submit handled in script) and
          // send nowhere: its policy's form-action is none.
          sandbox="allow-scripts allow-forms"
          referrerPolicy="no-referrer"
          srcDoc={doc}
          tabIndex={takes ? 0 : -1}
          onLoad={() => !ready.current && init()}
        />
      ) : (
        <span
          className={'lv-ph lv-custom-ph' + (text === '' ? ' lv-data-err' : '')}
        >
          {text == null && asset.url && !still ? (
            <span className="spin" />
          ) : (
            <>
              <Icon name={text === '' ? 'warn' : 'sliders'} />
              <span>
                {text === '' ? 'This node’s page couldn’t be read.' : name}
              </span>
            </>
          )}
        </span>
      )}
      {error && editable && (
        <span className="lv-custom-err" role="status">
          <Icon name="warn" />
          <span>{error}</span>
        </span>
      )}
    </div>
  );
}

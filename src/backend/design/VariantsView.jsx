import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { Elapsed } from '../media.jsx';
import { letter } from './agentModes.js';

/* Directions compared side by side (the agent's variations): each the
   page as one direction's edit made it, running (scripts, motion), at a
   desktop's width scaled to its column or at a phone's, with its name and
   what it does. Use this makes it the page (DesignEditor's pickDirection);
   Put away leaves the page as it was. Each is shown as soon as its run is
   done; until then it says how long it has taken. Over the Design view,
   as Play is: Esc or Back goes back to it. */

const WIDTH = { desktop: 1440, phone: 390 };
const FAILED = ['failed', 'nsfw', 'canceled', 'cancelled', 'unknown'];

/** One direction: its page once made, scaled to the column's width. */
function Direction({ d, i, st, device, pageOf, can, using, onUse }) {
  const box = useRef(null);
  const [size, setSize] = useState([0, 0]);
  const [html, setHtml] = useState(null);
  const [bad, setBad] = useState('');
  const ready = st?.status === 'completed' && !!st.asset;
  const failed = FAILED.includes(st?.status);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setSize([el.clientWidth, el.clientHeight]);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const asset = st?.asset?.id || null;
  useEffect(() => {
    if (!ready) return;
    let on = true;
    pageOf(st)
      .then((h) => on && setHtml(h))
      .catch(
        (e) => on && setBad(e?.message || 'This direction couldn’t be opened.'),
      );
    return () => {
      on = false;
    };
    // Once per page made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, asset]);
  const w = WIDTH[device];
  const s = size[0] ? Math.min(1, size[0] / w) : 0;
  return (
    <section
      className="dz-vary-col"
      aria-label={`Direction ${letter(i)}: ${d.name}`}
    >
      <header className="dz-vary-h">
        <span className="dz-vary-l">{letter(i)}</span>
        <span className="dz-vary-t">
          <b>{d.name}</b>
          <small title={d.brief}>{d.brief}</small>
        </span>
      </header>
      <div ref={box} className={'dz-vary-box is-' + device}>
        {html && s > 0 ? (
          <iframe
            title={`Direction ${letter(i)}: ${d.name}`}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={html}
            style={{ width: w, height: size[1] / s, transform: `scale(${s})` }}
          />
        ) : failed || bad ? (
          <span className="dz-vary-msg is-bad">
            <Icon name="warn" />
            {bad ||
              (st?.status === 'nsfw'
                ? 'Held back by the model’s safety check.'
                : st?.error || 'It couldn’t be made.')}
          </span>
        ) : (
          <span className="dz-vary-msg">
            <span className="dz-run-spin" aria-hidden="true" />
            {ready ? 'Opening…' : 'Making it'}
            {!ready && st?.job?.created_at && (
              <Elapsed since={st.job.created_at} />
            )}
          </span>
        )}
      </div>
      <footer className="dz-vary-f">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!html || !!can || !!using}
          onClick={onUse}
          data-tip={can || undefined}
        >
          {using ? 'Using it…' : 'Use this'}
        </button>
      </footer>
    </section>
  );
}

export default function VariantsView({
  v,
  status,
  pageOf,
  can = '',
  onUse,
  onPutAway,
  onClose,
}) {
  const [device, setDevice] = useState('desktop');
  const [using, setUsing] = useState(null);
  useEffect(() => {
    const key = (e) => {
      if (e.key !== 'Escape' || document.querySelector('.menu.on')) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [onClose]);
  const n = v.list.length;
  return (
    <div className="dz-vary" role="dialog" aria-label={`${n} directions`}>
      <div className="dz-play-bar">
        <div className="dz-play-l">
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            data-key="esc"
          >
            <Icon name="arrow-l" />
            Back
          </button>
          <span className="dz-vary-ask" title={v.prompt}>
            <b>{n} directions</b>
            <span>{v.prompt}</span>
          </span>
        </div>
        <div className="dz-play-c">
          <div className="seg" role="group" aria-label="Device">
            {[
              ['desktop', 'monitor', 'Desktop'],
              ['phone', 'smartphone', 'Phone'],
            ].map(([id, icon, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={device === id}
                aria-label={label}
                data-tip={label}
                onClick={() => setDevice(id)}
              >
                <Icon name={icon} />
              </button>
            ))}
          </div>
        </div>
        <div className="dz-play-r">
          {!v.picked && !v.closed && (
            <button type="button" className="btn btn-sm" onClick={onPutAway}>
              Put away
            </button>
          )}
        </div>
      </div>
      <div className="dz-vary-body" style={{ '--n': n }}>
        {v.list.map((d, i) => (
          <Direction
            key={d.jobId}
            d={d}
            i={i}
            st={status(d.jobId)}
            device={device}
            pageOf={pageOf}
            can={
              v.picked
                ? v.picked === d.jobId
                  ? 'Used'
                  : 'Another was used'
                : can
            }
            using={using === d.jobId}
            onUse={async () => {
              setUsing(d.jobId);
              try {
                await onUse(d.jobId);
              } finally {
                setUsing(null);
              }
            }}
          />
        ))}
      </div>
    </div>
  );
}

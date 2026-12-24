import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui.jsx';
import { createPlayer } from './play.js';

/* Play mode over the 3D editor (ModelEditor.jsx): the character walked
   around (play.js). The keys say themselves; on a touch screen a stick on
   the left, Jump and Run on the right, and a drag anywhere else looks
   around. Esc or Done goes back to editing. */

const STATE_WORDS = {
  idle: 'Idle',
  walk: 'Walking',
  run: 'Running',
  jump: 'Jumping',
};

export default function PlayView({
  source,
  clips,
  roles,
  name,
  fileSrc,
  onExit,
}) {
  const host = useRef(null);
  const player = useRef(null);
  const [state, setState] = useState('idle');
  const [failed, setFailed] = useState('');
  const [touch] = useState(
    () =>
      typeof matchMedia === 'function' &&
      matchMedia('(pointer: coarse)').matches,
  );
  useEffect(() => {
    let p;
    try {
      p = createPlayer(
        host.current,
        { source, clips, roles, fileSrc },
        { state: setState },
      );
      player.current = p;
      if (import.meta.env.DEV) window.__m3play = p;
    } catch (e) {
      setFailed(e?.message || 'This character couldn’t be played.');
    }
    const key = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onExit();
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      p?.dispose();
      player.current = null;
    };
    // The scene is copied once, as it was when Play began.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* The stick: its knob follows the thumb inside a circle. */
  const [knob, setKnob] = useState(null);
  const stickRef = useRef(null);
  const stickDown = (e) => {
    e.preventDefault();
    stickRef.current.setPointerCapture(e.pointerId);
    stickMove(e);
  };
  const stickMove = (e) => {
    if (
      !stickRef.current.hasPointerCapture?.(e.pointerId) &&
      e.type !== 'pointerdown'
    )
      return;
    const r = stickRef.current.getBoundingClientRect();
    const R = r.width / 2;
    let x = (e.clientX - (r.left + R)) / R;
    let y = (e.clientY - (r.top + R)) / R;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    setKnob({ x, y });
    player.current?.setStick(x, -y);
  };
  const stickUp = () => {
    setKnob(null);
    player.current?.setStick(0, 0);
  };
  return (
    <div className="m3-play" role="application" aria-label={`Playing ${name}`}>
      <div className="m3-play-host" ref={host} />
      <header className="m3-play-bar">
        <span className="m3-play-title">
          <Icon name="play" />
          <b className="lv-ellipsis">{name}</b>
          <small>{STATE_WORDS[state] || state}</small>
        </span>
        {!touch && (
          <span className="m3-play-keys" aria-label="Controls">
            <span>
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd> move
            </span>
            <span>
              <kbd>Shift</kbd> run
            </span>
            <span>
              <kbd>Space</kbd> jump
            </span>
            <span>drag to look · scroll to zoom</span>
          </span>
        )}
        <button
          type="button"
          className="btn btn-sm"
          onClick={onExit}
          data-key="esc"
        >
          Done
        </button>
      </header>
      {failed && <p className="m3-play-fail">{failed}</p>}
      {touch && (
        <>
          <div
            ref={stickRef}
            className="m3-stick"
            aria-label="Move"
            onPointerDown={stickDown}
            onPointerMove={stickMove}
            onPointerUp={stickUp}
            onPointerCancel={stickUp}
          >
            <i
              style={
                knob
                  ? {
                      transform: `translate(${knob.x * 34}px, ${knob.y * 34}px)`,
                    }
                  : undefined
              }
            />
          </div>
          <div className="m3-thumbs">
            <button
              type="button"
              className="m3-thumb"
              aria-label="Run"
              onPointerDown={() => player.current?.setRun(true)}
              onPointerUp={() => player.current?.setRun(false)}
              onPointerCancel={() => player.current?.setRun(false)}
            >
              Run
            </button>
            <button
              type="button"
              className="m3-thumb is-jump"
              aria-label="Jump"
              onPointerDown={() => player.current?.jump()}
            >
              <Icon name="arrow-u" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

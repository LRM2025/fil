import { useEffect, useState, useSyncExternalStore } from 'react';
import { Icon } from '../ui.jsx';
import { Section, Label } from '../design/designFields.jsx';
import { eyesMaking, hearEyes } from './EyeContactSection.jsx';
import { clipOpts } from './recNode.js';
import {
  fixGoing,
  fixQueued,
  inTurns,
  priced,
  whatCamerasNeed,
} from './cameraFixes.js';
import './recNode.css';
import './videoLook.css';
import { money } from '../../data/money.js';

/* The video's Cameras, in the inspector with nothing picked: how many of
   its camera takes still need Studio Sound and eye contact (where eye
   contact is had), and one button that gives them all what they need, its
   price on it as its confirmation. `media.cameras` (VideoEditor.jsx) goes
   through them: { run, start, stop }. Each take is priced once, a few at a
   time, by the same quotes its own buttons use. */

const nameList = (failed) =>
  failed.length > 1
    ? `${failed[0].name} and ${failed.length - 1} more`
    : failed[0].name;
const cameras = (n) => `${n} ${n === 1 ? 'camera' : 'cameras'}`;

export default function CamerasSection({ edit, media }) {
  const cams = media?.cameras;
  const canSound = !!media?.clean?.can;
  const canEyes = !!media?.eyes;
  const making = useSyncExternalStore(hearEyes, eyesMaking);
  const run = cams?.run || null;
  const running = !!run && !run.over;
  // An agent's fix_cameras (server/cameraFix.js): its takes land here as
  // they're made, and pressing Fix alongside it would only follow them.
  const agent = cams?.agent;
  const agentGoing = fixGoing(agent) && !agent.stop;
  const eyesBack = fixQueued(agent) ? agent.back : 0;
  // Takes that can't be priced, by quote, and why (this panel's: it may
  // only be the network).
  const [cant, setCant] = useState(() => new Map());
  const [, setTick] = useState(0);
  const now = new Set(making.split(' '));
  const need = whatCamerasNeed(edit, {
    model: (id) => media?.assetOf?.(id)?.model || '',
    making: (id) => now.has(id),
    canSound,
    canEyes,
  });
  const asks = [
    ...need.sound.map((t) => [
      's:' + t.asset,
      t.off
        ? () => ({ done: true })
        : () => media.clean.quote({ asset: t.asset }, clipOpts()),
    ]),
    ...need.eyes.map((t) => [
      'e:' + t.asset,
      () => media.eyes.run('quote', { fileId: t.asset }),
    ]),
  ];
  const key = asks.map(([k]) => k).join(' ');
  useEffect(() => {
    if (!key || running) return;
    let on = true;
    const left = asks.filter(([k]) => !priced.has(k));
    inTurns(left, 3, async ([k, ask]) => {
      if (!on) return;
      try {
        const q = await ask();
        priced.set(k, q.done ? 0 : q.credits);
      } catch (e) {
        if (on)
          setCant((was) =>
            new Map(was).set(k, e?.message || 'It couldn’t be priced.'),
          );
      }
      if (on) setTick((n) => n + 1);
    });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, running]);
  if (!cams || !need.takes || (!canSound && !canEyes)) return null;

  const can = (prefix) => (t) => !cant.has(prefix + t.asset);
  const sound = need.sound
    .filter(can('s:'))
    .map((t) => ({ ...t, credits: priced.get('s:' + t.asset) }));
  const eyes = need.eyes
    .filter(can('e:'))
    .map((t) => ({ ...t, credits: priced.get('e:' + t.asset) }));
  const ready = [...sound, ...eyes].every((t) => t.credits != null);
  const credits = [...sound, ...eyes].reduce(
    (sum, t) => sum + (t.credits || 0),
    0,
  );
  const fixes = new Set([...sound, ...eyes].map((t) => t.asset)).size;
  const both =
    canSound && canEyes
      ? 'Studio Sound and eye contact'
      : canEyes
        ? 'eye contact'
        : 'Studio Sound';
  const stillNeed = [
    sound.length
      ? `${sound.length} ${sound.length === 1 ? 'needs' : 'need'} Studio Sound`
      : '',
    eyes.length
      ? `${eyes.length} ${eyes.length === 1 ? 'needs' : 'need'} eye contact`
      : '',
    need.going
      ? `${need.going} on ${need.going === 1 ? 'its' : 'their'} way`
      : '',
  ].filter(Boolean);
  const failed = run?.over ? run.failed : [];
  return (
    <Section title="Cameras">
      <Label tone="ve-hint lv-vl-note">
        {running
          ? `Fixing them · ${run.done} of ${run.total} done. ${run.stopping ? 'Stopping: the ones on their way finish.' : run.eyes ? 'Keep Fil open: your own eyes go back in here.' : ''}`.trim()
          : agentGoing || eyesBack
            ? `An agent is fixing them. ${eyesBack ? `${eyesBack} ${eyesBack === 1 ? 'take is' : 'takes are'} getting your own eyes back here: keep Fil open.` : 'They land here as they’re made.'}`
            : stillNeed.length
              ? `${cameras(need.takes)}. ${stillNeed.join(', ')}.`
              : `${need.takes === 1 ? 'Your camera has' : `All ${need.takes} cameras have`} ${both}.`}
      </Label>
      {!running && fixes > 0 && failed.length > 0 && (
        <Label tone="ve-hint rn-clean-why">
          {nameList(failed)} didn’t work
          {failed[0].why ? `: ${failed[0].why}` : '.'}
        </Label>
      )}
      {!running && cant.size > 0 && (
        <Label tone="ve-hint rn-clean-why">
          {cameras(cant.size)} can’t be fixed: {[...cant.values()][0]}
        </Label>
      )}
      {running ? (
        <>
          <div
            className="lv-vl-bar"
            role="progressbar"
            aria-label="Fixing the cameras"
            aria-valuenow={
              run.total ? Math.round((run.done / run.total) * 100) : 0
            }
          >
            <i
              style={{
                width: `${run.total ? (run.done / run.total) * 100 : 0}%`,
              }}
            />
          </div>
          {!run.stopping && (
            <button
              type="button"
              className="btn btn-sm lv-vl-eyes"
              onClick={() => cams.stop()}
            >
              Stop
            </button>
          )}
        </>
      ) : (
        fixes > 0 &&
        !agentGoing &&
        !eyesBack && (
          <button
            type="button"
            className="btn btn-sm btn-primary rn-clean-go"
            disabled={!ready}
            onClick={() => cams.start({ sound, eyes })}
          >
            <Icon name="wand" />
            Fix {cameras(fixes)}
            {ready && (
              <span className="rn-clean-cost">
                {credits ? <>{money(credits)}</> : 'free'}
              </span>
            )}
          </button>
        )
      )}
    </Section>
  );
}

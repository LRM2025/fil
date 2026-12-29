import { useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { settingsFor, unavailable } from './media.jsx';
import { nearestRatio } from '../../server/models.js';
import * as T from './imageTools.js';
import {
  GoButton,
  RunChips,
  ToolFrame,
  followed,
  useFit,
  useKeys,
  useModel,
} from './ImageTools.jsx';

// The model Relight starts on: the one that keeps the most of the picture.
const RELIGHT_MODEL = 'gpt-image-2.6-sunburst';

/* Relight: the same picture under another light. A lamp is dragged over it,
   with a rough look at the light drawn right there for free, and the look
   and how strong it is are picked; a run makes the real thing. The words are
   in imageTools.js. */
export function RelightTool({
  asset,
  setup,
  active,
  rail,
  tabs,
  onClose,
  run = null,
}) {
  const stage = useRef(),
    frame = useRef(),
    dragging = useRef(false);
  const [nat, setNat] = useState(null);
  const [failed, setFailed] = useState(false);
  const [look, setLook] = useState(T.RELIGHT_LOOKS[0][0]);
  const [strength, setStrength] = useState('clear');
  const [lamp, setLamp] = useState([0.22, 0.2]);
  const [behind, setBehind] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [keepDetail, setKeepDetail] = useState(true);
  const first = setup.models.find(
    (m) => m.id === RELIGHT_MODEL && !unavailable(m, setup.capabilities),
  );
  const [model, setModel] = useModel(
    setup.models,
    first || setup.initialModel,
    false,
  );
  const [picked, setPicked] = useState({ ar: 'original' });
  const near = nat && model.ar ? nearestRatio(model.ar, nat[0], nat[1]) : null;
  const original = picked.ar === 'original';
  const settings = settingsFor(model, {
    ...picked,
    ar: original ? near || undefined : picked.ar,
  });
  const cost = setup.costOf(model, settings);
  const why = setup.whyNot(model, cost);
  const fitted = useFit(stage, nat);
  const waiting = run?.status === 'gen';
  const light = { look, strength, lamp, behind };
  // Only the light comes from the model, on a model that keeps the framing.
  const canKeep = model.provider === 'openai' && original;
  const keeping = canKeep && keepDetail;
  const shrink =
    original && !keeping
      ? T.shrinkWords(
          T.editShrinks(nat, {
            res: settings.res,
            openai: model.provider === 'openai',
          }),
        )
      : '';
  async function generate() {
    if (busy || waiting || why) return;
    setBusy(true);
    try {
      const ok = await setup.onSubmit({
        prompt: T.relightPrompt(light, text),
        model,
        settings,
        fit: model.provider === 'openai' ? original : undefined,
        original,
        asset,
        name: 'Relight',
        tool: 'relight',
        keepDetail: keeping,
        maxCents: cost,
      });
      if (!ok || followed(ok)) setBusy(false);
    } catch {
      setBusy(false);
    }
  }
  useKeys(active, onClose);
  const moveLamp = (e) => {
    const r = frame.current.getBoundingClientRect();
    setLamp([
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    ]);
  };
  const color = T.relightColor(look);
  const [x, y] = lamp;
  return (
    <ToolFrame
      asset={asset}
      label="Relight image"
      sub={`The light comes from ${T.lampWords(lamp, behind)}`}
      tabs={tabs}
      onClose={onClose}
      rail={rail}
      active={active}
      stage={stage}
      panel={
        <form
          className="lv-ed-compose lv-tool-panel"
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
        >
          <div className="lv-ed-row">
            <div className="seg lv-ed-shapes" role="group" aria-label="Light">
              {T.RELIGHT_LOOKS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={look === id}
                  onClick={() => setLook(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="seg" role="group" aria-label="How strong">
              {T.RELIGHT_STRENGTHS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={strength === id}
                  onClick={() => setStrength(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-plain"
              aria-pressed={behind}
              onClick={() => setBehind((v) => !v)}
            >
              From behind
            </button>
            {canKeep && (
              <button
                type="button"
                className="btn btn-sm btn-plain"
                aria-pressed={keepDetail}
                onClick={() => setKeepDetail((v) => !v)}
              >
                Keep every detail
              </button>
            )}
          </div>
          <label className="vh" htmlFor="lightPrompt">
            Anything else about the light
          </label>
          <textarea
            id="lightPrompt"
            rows={1}
            value={text}
            placeholder="Anything else about the light? (optional)"
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = e.target.scrollHeight + 'px';
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                generate();
              }
            }}
          />
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {why ||
                (run?.status === 'failed'
                  ? run.error
                  : `Drag the lamp to where the light comes from. ${keeping ? 'Only the light changes: faces, words and detail stay yours, at full size.' : shrink || 'This is a rough look; the run makes the real light.'}`)}
            </span>
            <RunChips
              models={setup.models}
              model={model}
              onModel={setModel}
              picked={picked}
              onPick={setPicked}
              settings={settings}
              capabilities={setup.capabilities}
              keys={['ar', 'res', 'quality', 'n']}
              heading="Relight with"
            />
            <GoButton
              busy={busy}
              waiting={waiting}
              disabled={!!why}
              cost={cost}
              least={setup.leastOf?.(model, settings)}
            />
          </div>
        </form>
      }
    >
      {failed ? (
        <p className="lv-ed-note">This image couldn’t be loaded.</p>
      ) : (
        !fitted && <span className="spin" aria-label="Loading the image" />
      )}
      <div
        className="lv-ed-canvas"
        hidden={!fitted}
        style={fitted ? { width: fitted[0], height: fitted[1] } : undefined}
      >
        <div
          ref={frame}
          className="lv-light-frame"
          onPointerDown={(e) => {
            if (e.button !== 0 || waiting) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragging.current = true;
            moveLamp(e);
          }}
          onPointerMove={(e) => dragging.current && moveLamp(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          <img
            src={asset.url}
            alt={asset.prompt || asset.name}
            draggable="false"
            onLoad={(e) =>
              setNat([e.target.naturalWidth, e.target.naturalHeight])
            }
            onError={() => setFailed(true)}
          />
          <span
            className="lv-light-glow"
            style={{
              background: `radial-gradient(circle at ${x * 100}% ${y * 100}%, ${color} 0%, transparent 62%)`,
              opacity: T.relightGlow(strength),
            }}
          />
          <span
            className="lv-light-shade"
            style={{
              background: `radial-gradient(circle at ${x * 100}% ${y * 100}%, transparent 30%, rgb(0 0 0 / ${T.relightGlow(strength)}) 100%)`,
            }}
          />
          <span
            className="lv-light-lamp"
            style={{ left: `${x * 100}%`, top: `${y * 100}%`, '--c': color }}
          >
            <Icon name="sun" />
          </span>
          {run && waiting && (
            <span className="lv-ed-making" role="status">
              <span className="spin" aria-hidden="true" />
              Making {run.name || 'the edit'}…
            </span>
          )}
        </div>
      </div>
    </ToolFrame>
  );
}

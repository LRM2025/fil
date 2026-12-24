import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { settingsFor } from './media.jsx';
import { nearestRatio } from '../../server/models.js';
import * as T from './imageTools.js';
import { promptOf } from './editPrompt.js';
import {
  GoButton,
  RunChips,
  ToolFrame,
  followed,
  useFit,
  useKeys,
  useModel,
} from './ImageTools.jsx';

/** A mask for `boxes` (in the pixels of a `nat` picture), clear where it
    changes, as Inpaint's: its edge fades outward so no line shows. */
async function maskOfBoxes(boxes, nat) {
  const c = document.createElement('canvas');
  [c.width, c.height] = nat;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  for (const b of boxes) ctx.fillRect(b.x, b.y, b.w, b.h);
  const px = ctx.getImageData(0, 0, c.width, c.height);
  T.softEdge(px.data, c.width, c.height, T.edgePx(nat));
  for (let i = 3; i < px.data.length; i += 4) px.data[i] = 255 - px.data[i];
  ctx.putImageData(px, 0, 0);
  const blob = await new Promise((done) => c.toBlob(done, 'image/png'));
  return new File([blob], 'mask.png', { type: 'image/png' });
}

/* Edit text: the words in a picture, read by Claude for free, each line with
   the box it sits in. Retype a line and a run changes only its box, in the
   same lettering. A box a model can't keep to is cut off at its edge, so one
   holding longer words is made wider first (imageTools.js textBox). */
export function TextTool({
  asset,
  setup,
  active,
  rail,
  tabs,
  onClose,
  run = null,
}) {
  const stage = useRef(),
    inputs = useRef({}),
    asked = useRef(false);
  const [nat, setNat] = useState(null);
  const [failed, setFailed] = useState(false);
  const [lines, setLines] = useState(null);
  const [error, setError] = useState(null);
  const [said, setSaid] = useState({});
  const [focus, setFocus] = useState(null);
  const [busy, setBusy] = useState(false);
  const models = setup.models.filter((m) => m.masks);
  const [model, setModel] = useModel(
    models,
    setup.initialModel?.masks ? setup.initialModel : models[0],
    false,
  );
  const [picked, setPicked] = useState({ ar: 'original' });
  const near = nat && model.ar ? nearestRatio(model.ar, nat[0], nat[1]) : null;
  const settings = settingsFor(model, { ...picked, ar: near || undefined });
  const cost = setup.costOf(model, settings);
  const why = setup.whyNot(model, cost);
  const fitted = useFit(stage, nat);
  const waiting = run?.status === 'gen';
  // Read the first time the tool shows, for free.
  useEffect(() => {
    if (!active || asked.current) return;
    asked.current = true;
    Promise.resolve(setup.readText(asset))
      .then((r) =>
        setLines((r?.lines || []).map((l, i) => ({ ...l, id: String(i) }))),
      )
      .catch((e) =>
        setError(e?.message || 'The words couldn’t be read. Try again.'),
      );
  }, [active]);
  const changed = (lines || []).filter(
    (l) => (said[l.id] ?? l.text).trim() !== l.text,
  );
  async function generate() {
    if (!changed.length || !nat || busy || waiting || why) return;
    setBusy(true);
    try {
      const boxes = changed.map((l) =>
        T.textBox(l, said[l.id] ?? l.text, nat, lines),
      );
      const zones = changed.map((l, i) => ({
        id: l.id,
        n: i + 1,
        box: boxes[i],
      }));
      const notes = Object.fromEntries(
        changed.map((l) => [
          l.id,
          T.textWords(l.text, (said[l.id] ?? l.text).trim()),
        ]),
      );
      const ok = await setup.onSubmit({
        prompt: promptOf(zones, notes, '', nat, true),
        mask: await maskOfBoxes(boxes, nat),
        model,
        settings,
        fit: true,
        original: true,
        asset,
        name: 'Edit text',
        tool: 'text',
        maxCents: cost,
      });
      if (!ok || followed(ok)) setBusy(false);
    } catch {
      setBusy(false);
    }
  }
  useKeys(active, onClose);
  const sub = error
    ? 'The words couldn’t be read'
    : !lines
      ? 'Reading the words…'
      : !lines.length
        ? 'No words found'
        : changed.length
          ? `${changed.length} ${changed.length === 1 ? 'line' : 'lines'} to change`
          : 'Retype any line to change it';
  return (
    <ToolFrame
      asset={asset}
      label="Edit text in an image"
      sub={sub}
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
          {lines?.length > 0 && (
            <ol className="lv-text-rows" aria-label="The words in the picture">
              {lines.map((l) => (
                <li key={l.id} data-on={focus === l.id || undefined}>
                  <label className="vh" htmlFor={`textLine${l.id}`}>
                    {l.text}
                  </label>
                  <input
                    id={`textLine${l.id}`}
                    ref={(el) => (inputs.current[l.id] = el)}
                    value={said[l.id] ?? l.text}
                    maxLength={300}
                    autoComplete="off"
                    onFocus={() => setFocus(l.id)}
                    onBlur={() => setFocus(null)}
                    onChange={(e) =>
                      setSaid((m) => ({ ...m, [l.id]: e.target.value }))
                    }
                  />
                  {(said[l.id] ?? l.text).trim() !== l.text && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Put the words back"
                      data-tip="Put back"
                      onClick={() => setSaid(({ [l.id]: _, ...rest }) => rest)}
                    >
                      <Icon name="undo" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          )}
          <div className="lv-ed-row">
            <span className="lv-ed-hint">
              {why ||
                error ||
                (run?.status === 'failed'
                  ? run.error
                  : !lines
                    ? 'Claude is reading the words in the picture.'
                    : !lines.length
                      ? 'Claude found no words here to change. To add some, use Inpaint.'
                      : `Only the lines you change are redrawn. Empty one to take it out.`)}
            </span>
            <RunChips
              models={models}
              model={model}
              onModel={setModel}
              picked={picked}
              onPick={setPicked}
              settings={settings}
              capabilities={setup.capabilities}
              keys={['res', 'quality', 'n']}
              heading="Edit with"
            />
            <GoButton
              busy={busy}
              waiting={waiting}
              disabled={!changed.length || !!why}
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
        <div className="lv-text-frame">
          <img
            src={asset.url}
            alt={asset.prompt || asset.name}
            draggable="false"
            onLoad={(e) =>
              setNat([e.target.naturalWidth, e.target.naturalHeight])
            }
            onError={() => setFailed(true)}
          />
          {(lines || []).map((l) => (
            <button
              key={l.id}
              type="button"
              className="lv-text-box"
              data-on={focus === l.id || undefined}
              data-changed={
                (said[l.id] ?? l.text).trim() !== l.text || undefined
              }
              aria-label={`Change ${l.text}`}
              style={{
                left: `${l.x * 100}%`,
                top: `${l.y * 100}%`,
                width: `${l.width * 100}%`,
                height: `${l.height * 100}%`,
              }}
              onClick={() => inputs.current[l.id]?.focus()}
            />
          ))}
          {!lines && !error && fitted && (
            <span className="lv-ed-making" role="status">
              <span className="spin" aria-hidden="true" />
              Reading the words…
            </span>
          )}
          {waiting && (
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

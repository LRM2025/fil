import { money } from '../../data/money.js';
import { useState } from 'react';
import { Icon } from '../ui.jsx';
import { MakerMark, modelItems } from '../media.jsx';
import { Popover, Label, Select, Seg, Check } from '../design/designFields.jsx';
import { useLastModels, saveLastModels } from '../lastModels.js';
import { MAKE_LABEL, MAKE_NOUN, takesPicture } from './deckMake.js';

/* A slide's Generate (Inspector.jsx's Picture section, the options bar):
   a picture, a video, a page (an animated scene in HTML) or a 3D model,
   made by the model picked from what it should show, in place of the
   thing picked or as a new one on the slide, as Design's Regenerate makes
   a page's picture. The price on its button is the confirmation; the run
   shows on the canvas beside the slides, and its result goes on the slide
   when it's done (DeckEditor.jsx). */

const ASSET = /^facet:asset\/([0-9a-f-]{36})$/;
const WORDS = {
  image: ['What it shows', 'A keyboard on a desk at night, lit by a lamp…'],
  video: ['What happens in it', 'A slow push in on the keys as one lights up…'],
  code: [
    'What it shows and does',
    'An animated chart of key presses counting up…',
  ],
  '3d': ['What it is', 'A mechanical keyboard with cream keycaps…'],
};

/** `el` the thing picked (a picture, video, page or 3D model), none for
    a new one; `makers` the canvas's (WorkspaceCanvas.jsx deckMakers);
    `onMake({ kind, model, prompt, fromPicture, into })` starts it, `into`
    the thing's id or null for a new one. */
export default function GeneratePop({ anchor, el, makers, onMake, onClose }) {
  const kinds = Object.keys(makers.kinds);
  const own = { image: 'image', video: 'video', page: 'code', model: '3d' }[
    el?.type
  ];
  const [kind, setKind] = useState(() =>
    kinds.includes(own) ? own : kinds[0],
  );
  const models = makers.kinds[kind] || [];
  const last = useLastModels();
  const [chosen, setChosen] = useState({});
  const model =
    models.find((m) => m.id === (chosen[kind] || last[kind])) || models[0];
  const [prompt, setPrompt] = useState(() => el?.alt || '');
  // The picture there now, when it's a library file: a model can start from
  // it (a picture redrawn, a video from it, a 3D model of it).
  const ref =
    el?.type === 'image' ? ASSET.exec(el.src || '')?.[1] || null : null;
  const [fromPicture, setFromPicture] = useState(false);
  const starts = !!ref && fromPicture && kind !== 'code' && takesPicture(model);
  const [into, setInto] = useState(el ? 'replace' : 'new');
  const w = el?.w || 1100,
    h = el?.h || 619;
  const cost = model
    ? makers.costOf(kind, model, {
        w,
        h,
        ref,
        fromPicture: starts,
        prompt: prompt.trim(),
      })
    : 0;
  const why = model && makers.whyNot(model, cost);
  const noun = MAKE_NOUN[kind];
  const [words, ph] = WORDS[kind];
  const pick = (id) => {
    setChosen((c) => ({ ...c, [kind]: id }));
    // The model used last for this, everywhere (lastModels.js).
    saveLastModels({ [kind]: id });
  };
  return (
    <Popover anchor={anchor} title="Generate" onClose={onClose} width={300}>
      <div className="fz-popgrid">
        {kinds.length > 1 && (
          <Seg
            col="all"
            label="What to make"
            value={kind}
            options={kinds.map((k) => ({ v: k, label: MAKE_LABEL[k] }))}
            onChange={setKind}
          />
        )}
        <Label>{words}</Label>
        <textarea
          className="fz-area"
          rows={3}
          style={{ gridColumn: '1 / -1' }}
          aria-label={words}
          placeholder={ph}
          spellCheck={false}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <Label>Model</Label>
        <Select
          col="all"
          tip="Model"
          icon={model && <MakerMark endpoint={model.endpoint} />}
          options={modelItems(models, model?.id).map((x) => ({
            ...x,
            sub: models.find((m) => m.id === x.v)?.by,
          }))}
          value={model?.id}
          onChange={pick}
        />
        {ref && kind !== 'code' && (
          <Check
            label={
              kind === 'image'
                ? 'Start from the picture there now'
                : kind === 'video'
                  ? 'Start the video from the picture'
                  : 'Model the picture there now'
            }
            tip={
              takesPicture(model)
                ? undefined
                : `${model?.name} can’t start from a picture`
            }
            on={starts}
            onChange={(on) => takesPicture(model) && setFromPicture(on)}
          />
        )}
        {el && (
          <Seg
            col="all"
            label="Where it goes"
            value={into}
            options={[
              { v: 'replace', label: 'In its place' },
              { v: 'new', label: 'As new' },
            ]}
            onChange={setInto}
          />
        )}
      </div>
      <p className="fz-varnote">
        {`${model?.name || 'The model'} makes a ${noun} ${starts ? 'from the picture there now, as described' : 'from what you write'}. It goes ${el && into === 'replace' ? 'in its place' : 'on the slide'} when it’s done and shows on the canvas beside the slides, using up to ${money(cost)}.`}
      </p>
      <button
        type="button"
        className="btn btn-sm btn-primary fz-comp-wide"
        disabled={!prompt.trim() || !model || !!why}
        data-tip={why || undefined}
        onClick={() => {
          onMake({
            kind,
            model,
            prompt: prompt.trim(),
            fromPicture: starts,
            ref,
            into: el && into === 'replace' ? el.id : null,
          });
          onClose();
        }}
      >
        <Icon name="wand" />
        {`Make ${noun} · ${money(cost)}`}
      </button>
    </Popover>
  );
}

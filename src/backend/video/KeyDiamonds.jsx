import { keyAt } from './keys.js';

/* The keyframe diamonds beside the inspector's fields (VideoInspector.jsx,
   ShapeInspector.jsx), in the grid's third column: one for each property,
   filled when there's a keyframe at the playhead, ringed when it has
   keyframes elsewhere. A click adds one at the playhead, or takes that
   one off. */

export const KEY_LABEL = {
  x: 'X',
  y: 'Y',
  scale: 'size',
  rot: 'turn',
  opacity: 'opacity',
  blur: 'blur',
  vol: 'volume',
  speed: 'speed',
  color: 'colour',
  size: 'size',
  ls: 'letter spacing',
  w: 'width',
  h: 'height',
  fill: 'fill',
  stroke: 'line colour',
  sw: 'line width',
  rad: 'corners',
};

export default function KeyDiamonds({ c, props, lt, inside, ops }) {
  return (
    <span className="ve-keys" style={{ gridColumn: 3 }}>
      {props.map((p) => {
        // A crop's four are always keyed together.
        const q = p === 'crop' ? 'cropl' : p;
        const has = !!c.keys?.[q]?.length;
        const here = has && keyAt(c, q, lt);
        const name = KEY_LABEL[p] || p;
        const a = /^[aeiou]/i.test(name) ? 'an' : 'a';
        return (
          <button
            key={p}
            type="button"
            className={'ve-kd' + (here ? ' here' : has ? ' has' : '')}
            disabled={!inside}
            aria-label={
              here ? `Remove the ${name} keyframe` : `Add ${a} ${name} keyframe`
            }
            data-tip={
              here ? `Remove the ${name} keyframe` : `Keyframe ${name} here`
            }
            onClick={() => ops.toggleKey(c.id, p)}
          >
            <i />
          </button>
        );
      })}
    </span>
  );
}

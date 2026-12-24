import './moreArt.css';
import { Icon, KCOL, KICON } from '../ui.jsx';
import { Turntable, VaseWire } from '../emptyArt.jsx';
import { art } from '../../data/art.js';

/* Two more empty states drawn as the studio's own work: a media wall
   settling into the library, and canvases filed into a folder (Starred).
   All decorative (aria-hidden). Each enters once, then loops gently at most,
   and its resting state (what reduced motion shows) is the finished picture.
   Each is laid out on a fixed stage and scaled down to fit narrow panes.
   Styles: .lv-ma-* in moreArt.css. */

/* ---------- Library: a media wall settling in ---------- */

// Tiles in wall pixels: [kind, left, top, width, height, extra].
// Four columns; the fourth drops out in narrow panes, leaving the tile that
// takes your files in the middle.
const WALL = [
  ['image', 0, -36, 132, 176, 'vase'],
  ['page', 0, 150, 132, 112],
  ['drop', 142, 34, 132, 150],
  ['image', 142, 194, 132, 99, 'petals'],
  ['video', 284, -14, 132, 92, 'dunes'],
  ['3d', 284, 88, 132, 136],
  ['image', 426, -26, 132, 192, 'villa'],
  ['audio', 426, 176, 132, 72],
];
// The order they land in: the drop tile first, then outwards.
const LANDS = [2, 4, 0, 5, 1, 3, 6, 7];

const WAVE = [
  3, 5, 8, 6, 11, 15, 9, 13, 18, 12, 7, 10, 16, 21, 14, 9, 6, 11, 15, 10, 6, 4,
  7, 12, 9, 5, 3,
];

function Tile({ kind, i, col = '', style, children }) {
  return (
    <div
      className={'lv-ma-tile lv-ma-t-' + kind + col}
      style={{ ...style, '--i': i }}
    >
      {children}
    </div>
  );
}

/** The library with nothing in it yet: a wall of what will fill it (photos,
    a clip, a model, a page, a track) dropping into place around the tile
    that takes your files. A file is dragged onto it every few seconds. */
export function LibraryEmptyArt() {
  return (
    <div className="lv-ma lv-ma-lib" aria-hidden="true">
      <div className="lv-ma-fit">
        <div className="lv-ma-stage">
          <div className="lv-ma-wall">
            {WALL.map(([kind, x, y, w, h, key], i) => {
              const style = { left: x, top: y, width: w, height: h };
              const order = LANDS[i];
              const col = x > 400 ? ' lv-ma-c4' : '';
              if (kind === 'image')
                return (
                  <Tile key={i} kind={kind} i={order} col={col} style={style}>
                    <img src={art(key)} alt="" decoding="async" />
                  </Tile>
                );
              if (kind === 'video')
                return (
                  <Tile key={i} kind={kind} i={order} col={col} style={style}>
                    <img src={art(key)} alt="" decoding="async" />
                    <span className="lv-ma-playb">
                      <Icon name="play" />
                    </span>
                    <span className="lv-ma-tbadge">
                      <Icon name="film" />
                      0:08
                    </span>
                    <span className="lv-ma-scrub">
                      <i />
                    </span>
                  </Tile>
                );
              if (kind === '3d')
                return (
                  <Tile key={i} kind={kind} i={order} col={col} style={style}>
                    <Turntable>
                      <VaseWire />
                    </Turntable>
                    <span className="lv-ma-tbadge">
                      <Icon name="cube" />
                      GLB
                    </span>
                  </Tile>
                );
              if (kind === 'page')
                return (
                  <Tile key={i} kind={kind} i={order} col={col} style={style}>
                    <span className="lv-ma-mchrome">
                      <i />
                      <i />
                      <i />
                      <b />
                    </span>
                    <span className="lv-ma-mpage">
                      <span className="lv-ma-mh">
                        <b>Ship calmer</b>
                        <b>launches.</b>
                        <i />
                      </span>
                      <img src={art('ridges')} alt="" decoding="async" />
                      <span className="lv-ma-mcards">
                        <i />
                        <i />
                        <i />
                      </span>
                    </span>
                  </Tile>
                );
              if (kind === 'audio')
                return (
                  <Tile key={i} kind={kind} i={order} col={col} style={style}>
                    <span className="lv-ma-wave">
                      {WAVE.map((v, j) => (
                        <i key={j} style={{ height: v, '--j': j }} />
                      ))}
                    </span>
                    <span className="lv-ma-tbadge">
                      <Icon name="music" />
                      0:32
                    </span>
                  </Tile>
                );
              return (
                <Tile key={i} kind={kind} i={order} col={col} style={style}>
                  <span className="lv-ma-up">
                    <Icon name="upload" />
                  </span>
                  <b>Drop files here</b>
                  <span>Images, video, GLB</span>
                </Tile>
              );
            })}
          </div>
          <span className="lv-ma-drag">
            <span className="lv-ma-file">
              <img src={art('tree')} alt="" decoding="async" />
            </span>
            <svg className="lv-ma-ptr" viewBox="0 0 16 16">
              <path d="M3 2.5v10.2l2.9-2.6 1.9 4.2 1.9-.9-1.9-4.1 3.9-.3z" />
            </svg>
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Projects: canvases filed into a folder ---------- */

/** A canvas as a card: a prompt wired into a picture wired into what it
    became, on the canvas's dot grid. */
function CanvasCard({ shot, kind, out, className, style }) {
  return (
    <div className={'lv-ma-cv ' + className} style={style}>
      <svg viewBox="0 0 168 150">
        <path d="M54 46C61 46 61 38 68 38" style={{ stroke: KCOL.text }} />
        <path d="M126 46C131 46 131 56 136 56" style={{ stroke: KCOL[kind] }} />
      </svg>
      <span className="lv-ma-n lv-ma-n-p">
        <i style={{ background: KCOL.text }} />
        <b />
        <b />
        <b />
      </span>
      <span className="lv-ma-n lv-ma-n-i">
        <i style={{ background: KCOL[kind] }} />
        <img src={art(shot)} alt="" decoding="async" />
      </span>
      <span className="lv-ma-n lv-ma-n-o">
        <i style={{ background: KCOL[out] }} />
        <Icon name={KICON[out]} style={{ color: KCOL[out] }} />
      </span>
    </div>
  );
}

/** A folder filling up: two canvases and a file slide into it, its frosted
    front closes over them and its count ticks up as each lands. Starred
    names it with a star; the labels say what it holds. */
export function ProjectsEmptyArt({
  title = 'Spring campaign',
  summary = '2 canvases · 1 file',
  note = 'Updated just now',
  star = false,
}) {
  return (
    <div className="lv-ma lv-ma-proj" aria-hidden="true">
      <div className="lv-ma-fit">
        <div className="lv-ma-stage">
          <div className="lv-ma-folder">
            <div className="lv-ma-back">
              <span className={'lv-ma-ftab' + (star ? ' lv-ma-star' : '')}>
                {star ? <Icon name="star" /> : <i />}
                {title}
              </span>
            </div>
            <CanvasCard
              shot="petals"
              kind="image"
              out="3d"
              className="lv-ma-cv-a"
              style={{ '--i': 0 }}
            />
            <CanvasCard
              shot="villa"
              kind="image"
              out="video"
              className="lv-ma-cv-b"
              style={{ '--i': 1 }}
            />
            <div className="lv-ma-pfile" style={{ '--i': 2 }}>
              <img src={art('tree')} alt="" decoding="async" />
            </div>
            <div className="lv-ma-front">
              <span className="lv-ma-fname">
                <b>{summary}</b>
                <span>{note}</span>
              </span>
              <span className="lv-ma-count">
                <b>1</b>
                <b>2</b>
                <b>3</b>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

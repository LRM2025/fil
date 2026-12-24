import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { pageText } from '../media.jsx';
import { usePageLinks } from '../pageAssets.js';
import { guardLinks, usePreviewLinks } from '../previewLinks.js';
import { describeVersion, versionWhen } from './DesignHistory.jsx';
import { groupVersions } from './versions.js';

/* Two versions side by side, over the stage: the one being looked at and the
   current one, or any other picked from the history. Each is the file in its
   own sandboxed frame at the width being designed, scaled to fit, and they
   scroll together. `prepare` makes a file showable (a React app's runtime). */

// As design.css has .dz-cmp: its gap and sides, the room for the bar under
// the panes, and a pane's label.
const GAP = 12;
const UNDER = 64;
const LABEL = 30;
// In the frame: says how far down it is, and goes where the other says. A
// scroll it's told to do isn't said back.
const SYNC = `<script data-fil-compare>(function(){var told=false;function room(){return Math.max(1,document.documentElement.scrollHeight-innerHeight);}addEventListener('scroll',function(){if(told){told=false;return;}parent.postMessage({filCompare:scrollY/room()},'*');},{passive:true});addEventListener('message',function(e){if(e.source!==parent||!e.data||typeof e.data.filCompareTo!=='number')return;told=true;scrollTo(0,e.data.filCompareTo*room());});})();</script>`;

function Pane({
  asset,
  width,
  height,
  z,
  prepare,
  sandbox,
  frameRef,
  children,
}) {
  const [text, setText] = useState(null);
  const { id, url } = asset;
  const frame = useRef(null);
  usePreviewLinks(frame);
  useEffect(() => {
    let on = true;
    setText(null);
    pageText({ id, url }).then(
      (t) => on && setText(prepare ? prepare(t) : t),
      () => on && setText(''),
    );
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, url]);
  const { html, ready } = usePageLinks(text, asset.workspace_id);
  return (
    <div className="dz-cmp-pane">
      <div className="dz-cmp-label">{children}</div>
      <div className="dz-cmp-view">
        {text === '' ? (
          <p className="lv-ed-note dz-spin">This version couldn’t be read.</p>
        ) : html && ready ? (
          <iframe
            ref={(el) => {
              frame.current = el;
              frameRef(el);
            }}
            title={`Version of ${asset.name}`}
            sandbox={sandbox}
            referrerPolicy="no-referrer"
            srcDoc={guardLinks(html) + SYNC}
            style={{ width, height: height / z, transform: `scale(${z})` }}
          />
        ) : (
          <span className="spin dz-spin" aria-label="Opening the version" />
        )}
      </div>
    </div>
  );
}

export default function VersionCompare({
  view,
  current,
  history,
  width,
  prepare,
  sandbox = 'allow-scripts',
}) {
  const { openMenu, toast } = useUI();
  // What it's compared with: { row, asset }; null for the current version.
  const [other, setOther] = useState(null);
  const [size, setSize] = useState([0, 0]);
  const box = useRef(null);
  const frames = useRef([null, null]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize([el.clientWidth, el.clientHeight]);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  // They scroll together.
  useEffect(() => {
    const said = (e) => {
      const y = e.data?.filCompare;
      if (typeof y !== 'number' || !Number.isFinite(y)) return;
      const [a, b] = frames.current;
      const to =
        e.source === a?.contentWindow
          ? b
          : e.source === b?.contentWindow
            ? a
            : null;
      to?.contentWindow?.postMessage(
        { filCompareTo: Math.max(0, Math.min(1, y)) },
        '*',
      );
    };
    addEventListener('message', said);
    return () => removeEventListener('message', said);
  }, []);
  const colW = Math.max(0, (size[0] - GAP * 3) / 2);
  const z = width > 0 && colW > 0 ? Math.min(1, colW / width) : 1;
  const height = Math.max(0, size[1] - UNDER - GAP - LABEL);

  async function pickOther(anchor) {
    let rows = [];
    try {
      rows = groupVersions(await history.load(current));
    } catch {
      /* the current one's still there to pick */
    }
    openMenu(
      anchor,
      [
        { label: 'Current version', v: '', on: !other },
        { sep: true },
        ...rows
          .filter((r) => r.assetId && r.assetId !== current.id)
          .slice(0, 40)
          .map((r) => ({
            label: describeVersion(r).title,
            sub: versionWhen(r.at),
            v: r.assetId,
            on: other?.row.assetId === r.assetId,
          })),
      ],
      async (id) => {
        if (!id) return setOther(null);
        const row = rows.find((r) => r.assetId === id);
        try {
          const asset = await history.assetOf(id);
          if (!asset?.url)
            throw new Error('That version isn’t available any more.');
          setOther({ row, asset });
        } catch (e) {
          toast(e?.message || 'That version couldn’t be opened.', {
            bad: true,
          });
        }
      },
    );
  }
  const stop = (e) => e.stopPropagation();
  return (
    <div
      className="dz-cmp"
      ref={box}
      onPointerDown={stop}
      onDoubleClick={stop}
      onContextMenu={stop}
      onWheel={stop}
    >
      {size[0] > 0 && (
        <>
          <Pane
            key={view.asset.id}
            asset={view.asset}
            width={width}
            height={height}
            z={z}
            prepare={prepare}
            sandbox={sandbox}
            frameRef={(el) => (frames.current[0] = el)}
          >
            <b>{describeVersion(view.row).title}</b>
            <small>{versionWhen(view.row.at)}</small>
          </Pane>
          <Pane
            key={(other?.asset || current).id}
            asset={other?.asset || current}
            width={width}
            height={height}
            z={z}
            prepare={prepare}
            sandbox={sandbox}
            frameRef={(el) => (frames.current[1] = el)}
          >
            <button
              type="button"
              className="dz-cmp-pick"
              onClick={(e) => pickOther(e.currentTarget)}
            >
              <b>
                {other ? describeVersion(other.row).title : 'Current version'}
              </b>
              {other && <small>{versionWhen(other.row.at)}</small>}
              <Icon name="chev-d" />
            </button>
          </Pane>
        </>
      )}
    </div>
  );
}

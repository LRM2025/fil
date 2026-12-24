import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from './ui.jsx';
import { isUpscale } from './imageTools.js';
import { MAKE_MEDIA, feedOf } from './makeFrom.js';
import {
  KN,
  Tile,
  TileTools,
  makeItems,
  shapeOf,
  useImageTools,
  useShapes,
} from './media.jsx';
import CanvasCards, { useBoards, canvasesOf } from './CanvasCards.jsx';
import NodeTrash, { nodeName } from './NodeTrash.jsx';
import { fileIndex, nodeFiles, nodeWords } from './nodeTrash.js';
import { LibraryEmptyArt, ProjectsEmptyArt } from './empty/moreArt.jsx';

// Filters: where a file came from (added by someone, or made by a model),
// then its medium. Either can be on; All clears both.
const SOURCES = [
  ['ref', 'References'],
  ['gen', 'Generated'],
];
const KINDS = [
  ['image', 'Image'],
  ['video', 'Video'],
  ['audio', 'Audio'],
  ['3d', '3D'],
  ['code', 'Code'],
  ['pdf', 'PDF'],
  // A Drive's files (drive.js).
  ['file', 'Files'],
];
// Shapes of the tiles shown while the library loads: a typical mix of
// pictures, so the grid doesn't jump much when the real ones arrive.
const WAITING = [
  '4 / 5',
  '1',
  '16 / 9',
  '3 / 4',
  '4 / 3',
  '1',
  '2 / 3',
  '16 / 9',
  '4 / 5',
  '1',
  '3 / 4',
  '4 / 3',
  '1',
  '16 / 9',
  '4 / 5',
];
// Tiles show once their shapes are known: the first screenful together,
// the rest a page at a time as the library scrolls toward them.
const FIRST = 20,
  PAGE = 40;
const GAP = 8;

/** Tiles in columns, each placed in the shortest column so far, at its own
    shape (`shapeOf`, width / height). A tile never moves once placed: the
    ones after it only go below. As many columns as fit, like the placeholder
    grid's (.masonry). */
export function Columns({ items, render }) {
  const ref = useRef(null);
  const [count, setCount] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    const fit = () => {
      const narrow = window.matchMedia('(max-width: 720px)').matches;
      const [most, min] = narrow ? [2, 140] : [5, 220];
      setCount(
        Math.max(
          1,
          Math.min(most, Math.floor((el.clientWidth + GAP) / (min + GAP))),
        ),
      );
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const width = ref.current
    ? (ref.current.clientWidth - GAP * (count - 1)) / count
    : 220;
  // Nothing is placed until the width is known (before the first paint).
  const cols = Array.from({ length: count }, () => ({ h: 0, items: [] }));
  if (count)
    for (const it of items) {
      const col = cols.reduce((a, b) => (b.h < a.h ? b : a));
      col.items.push(it);
      col.h += width / shapeOf(it) + GAP;
    }
  return (
    <div ref={ref} className="lv-cols" style={{ '--cols': count || 1 }}>
      {cols.map((c, i) => (
        <div key={i} className="lv-col">
          {c.items.map(render)}
        </div>
      ))}
    </div>
  );
}

const SCOPES = [
  ['all', 'Everything'],
  ['starred', 'Starred'],
  ['trash', 'Trash'],
  // What comes with Fil, to start from and refer to.
];

export default function LibraryPane({
  assets,
  stars,
  editable,
  loading,
  scope,
  setScope,
  kind,
  setKind,
  source,
  setSource,
  search,
  setSearch,
  project,
  clearProject,
  canvases,
  binned = [],
  trash,
  // The Trash's nodes (nodeTrash.js): undefined while they load, null
  // before the Trash has nodes; and what can be done with them.
  nodes,
  nodeTrash,
  filing,
  snaps,
  saveSnapshot,
  openCanvas,
  canvasDrag,
  canvasDrop,
  canvasMenu,
  // A file's options, on right-clicking its tile (Workspace's).
  fileMenu,
  dropOn,
  swatch,
  pickFiles,
  dropFiles,
  full,
  star,
  restore,
  capabilities,
  generate,
  task,
  toast,
  switchFileVis,
  editOn,
  canvasIndex,
  older,
  versionsKnown,
  openInCanvas,
  makeFrom,
  erase,
}) {
  const { openMenu } = useUI();
  // Upscale and Remove background on a tile, as on the canvas, once
  // confirmed; on a project's page the result is filed there. The run opens
  // in the Image view, where it's made.
  const { upscaleMenu, cutoutMenu } = useImageTools({
    capabilities,
    generate,
    task,
    toast,
    show: () => (location.hash = 'image'),
  });
  const [dropping, setDropping] = useState(false);
  const q = search.trim().toLowerCase();
  // A project holds the files filed in it and everything on its canvases:
  // the files placed there and what was generated there.
  // `canvasIndex` (useCanvasFiles) says which canvases show each file.
  const ofProject = new Set(canvases.map((c) => c.id));
  // Every canvas is read first, for which files are older versions, so no
  // tile goes once shown.
  const indexed =
    versionsKnown &&
    (!project || canvases.every((c) => canvasIndex.ready.has(c.id)));
  const inProjectFiles = (a) =>
    a.project_id === project.id ||
    canvasesOf(canvasIndex, a).some((at) => ofProject.has(at.canvas));
  // In the Trash, a file that went with a node there shows on its card.
  const withNode = new Set(
    scope === 'trash' && nodes ? nodes.map((r) => r.id) : [],
  );
  // Each file as it is now: its older versions are in its version history.
  const pool = assets.filter(
    (a) =>
      !older.has(a.id) &&
      a.archived === (scope === 'trash') &&
      !(a.trashed_with && withNode.has(a.trashed_with)) &&
      (!project || inProjectFiles(a)) &&
      (scope !== 'starred' || stars.includes(a.id)),
  );
  const filtered = kind !== 'all' || source !== 'all';
  const list = pool.filter(
    (a) =>
      (kind === 'all' || a.kind === kind) &&
      // Generated files carry the model that made them; files people add
      // don't.
      (source === 'all' || (source === 'gen') === !!a.model) &&
      (!q || (a.name + ' ' + (a.prompt || '')).toLowerCase().includes(q)),
  );
  const showAll = () => {
    setKind('all');
    setSource('all');
  };
  // Tiles wait for their shapes, so none changes size once shown.
  const [upTo, setUpTo] = useState(PAGE);
  const ready = useShapes(list, upTo);
  const waiting =
    loading ||
    !indexed ||
    ready < Math.min(list.length, FIRST) ||
    (scope === 'trash' && nodes === undefined);
  const more = useRef(null);
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => e.isIntersecting && setUpTo((u) => u + PAGE),
      { rootMargin: '1200px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [waiting, ready]);
  // A project's page lists its canvases above its files, and takes canvases
  // dragged in from the sidebar; the Trash lists deleted canvases above
  // deleted files. Filters narrow either to files.
  const inProject = project && scope === 'all';
  const inBin = scope === 'trash';
  // The Trash's nodes: with a filter on, those with files it shows; a
  // search, by their names and words.
  const fits = (a) =>
    (kind === 'all' || a.kind === kind) &&
    (source === 'all' || (source === 'gen') === !!a.model);
  const index = useMemo(
    () => (inBin && filtered ? fileIndex(assets) : null),
    [inBin, filtered, assets],
  );
  const binNodes =
    inBin && nodes
      ? nodes.filter(
          (r) =>
            (!filtered || nodeFiles(r, index).some(fits)) &&
            (!q ||
              (nodeName(r.content) + ' ' + nodeWords(r.content))
                .toLowerCase()
                .includes(q)),
        )
      : [];
  const named = (c) => !q || c.name.toLowerCase().includes(q);
  const boards = filtered
    ? []
    : inProject
      ? canvases.filter(named)
      : inBin
        ? binned.filter(named)
        : [];
  // An empty project says it all in one empty state instead.
  const showBoards =
    boards.length > 0 ||
    (inProject && !filtered && filing && !q && list.length > 0);
  // Canvases without a snapshot yet show (and save) a live miniature.
  const minis = useBoards(
    snaps ? boards.filter((c) => !snaps.has(c.id)) : [],
    assets,
    editable && saveSnapshot,
  );
  const drop = project && scope !== 'trash' ? canvasDrop(project.id) : null;
  const scopeSeg = (
    <div className="seg" role="group" aria-label="Show">
      {SCOPES.map(([v, l]) => (
        <button
          key={v}
          type="button"
          aria-pressed={scope === v}
          onClick={() => setScope(v)}
        >
          {l}
        </button>
      ))}
    </div>
  );
  return (
    <section
      className={
        'pane on' +
        (dropping || (project && dropOn === project.id) ? ' lv-dropping' : '')
      }
      data-pane="library"
      onDragOver={(e) => {
        drop?.onDragOver(e);
        if (e.defaultPrevented) return;
        if (!editable || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        drop?.onDragLeave(e);
        if (!e.currentTarget.contains(e.relatedTarget)) setDropping(false);
      }}
      onDrop={(e) => {
        drop?.onDrop(e);
        if (e.defaultPrevented || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setDropping(false);
        dropFiles([...e.dataTransfer.files]);
      }}
    >
      <div className="lib">
        <div className="lib-bar">
          <div className="lib-search">
            <Icon name="search" />
            <label className="vh" htmlFor="libQ">
              Search library
            </label>
            <input
              className="input"
              id="libQ"
              placeholder="Search names and prompts"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="seg" role="group" aria-label="Filter">
            <button type="button" aria-pressed={!filtered} onClick={showAll}>
              All
            </button>
            {SOURCES.map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={source === v}
                onClick={() => setSource(source === v ? 'all' : v)}
              >
                {l}
              </button>
            ))}
            <span className="seg-sep" aria-hidden="true" />
            {KINDS.map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={kind === v}
                onClick={() => setKind(kind === v ? 'all' : v)}
              >
                <span className={'dot' + (KN[v] ? ` c${KN[v]}` : '')} />
                {l}
              </button>
            ))}
          </div>
          {scopeSeg}
          {project && (
            <button
              type="button"
              className="chip"
              onClick={clearProject}
              data-tip="Show every project"
            >
              <Icon name="folder" />
              {project.name}
              <Icon name="x" className="i chev" />
            </button>
          )}
          <span className="sp" />
          <span className="lib-count num">
            {waiting ? '' : `${list.length} of ${pool.length}`}
          </span>
          {editable && scope !== 'trash' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => pickFiles()}
            >
              <Icon name="upload" />
              Upload
            </button>
          )}
        </div>
        {showBoards && !loading && (
          <div className="lv-pcvs">
            <div className="sec-t">Canvases</div>
            <div className="lv-pcvs-grid">
              <CanvasCards
                canvases={boards}
                snaps={snaps}
                boards={minis}
                editable={editable}
                openCanvas={openCanvas}
                canvasDrag={canvasDrag}
                canvasMenu={canvasMenu}
                swatch={swatch}
                trash={inBin ? trash : undefined}
              />
              {!boards.length && inProject && (
                <p className="lv-pcvs-empty">
                  Drag canvases here from the sidebar to add them to{' '}
                  {project.name}.
                </p>
              )}
            </div>
            {(waiting || list.length > 0) && !binNodes.length && (
              <div className="sec-t">Files</div>
            )}
          </div>
        )}
        {binNodes.length > 0 && !waiting && (
          <div className="lv-pcvs">
            <div className="sec-t">Nodes</div>
            <div className="lv-pcvs-grid">
              <NodeTrash rows={binNodes} assets={assets} {...nodeTrash} />
            </div>
            {list.length > 0 && <div className="sec-t">Files</div>}
          </div>
        )}
        {waiting ? (
          // Tiles that pulse, in a ripple, until the library arrives.
          <div className="masonry">
            <span className="vh" role="status">
              Loading your library…
            </span>
            {WAITING.map((ratio, i) => (
              <div key={i} className="lv-mtile" aria-hidden="true">
                <div
                  className="tile lv-tile-wait"
                  style={{
                    aspectRatio: ratio,
                    animationDelay: `${(i % 5) * 0.14}s`,
                  }}
                />
              </div>
            ))}
          </div>
        ) : list.length ? (
          <>
            <Columns
              items={list.slice(0, ready)}
              render={(a) => (
                <div
                  className="lv-mtile"
                  key={a.id}
                  onContextMenu={
                    fileMenu && scope !== 'trash'
                      ? (e) => {
                          e.preventDefault();
                          fileMenu(e, a, list);
                        }
                      : undefined
                  }
                >
                  <Tile
                    asset={a}
                    ratio={shapeOf(a)}
                    // A file opens full size; in the Trash it's restored.
                    onClick={() =>
                      scope === 'trash' ? editable && restore(a) : full(a, list)
                    }
                  />
                  <TileTools
                    asset={a}
                    editable={editable && scope !== 'trash'}
                    vis={scope !== 'trash' ? undefined : null}
                    onVisibility={() => switchFileVis(a)}
                    // Remove background and Upscale ask first, at the
                    // button; the rest open where they're done.
                    onTool={(tool, el) =>
                      tool === 'cutout'
                        ? cutoutMenu(el, a, project?.id)
                        : isUpscale(tool)
                          ? upscaleMenu(el, a, project?.id, tool)
                          : editOn(a, tool)
                    }
                    onFull={() => full(a, list)}
                    // Turn to… opens the medium picked, attached to
                    // its prompt.
                    onMake={
                      makeFrom &&
                      scope !== 'trash' &&
                      MAKE_MEDIA.some((m) => feedOf(a, m))
                        ? (e) =>
                            openMenu(
                              e.currentTarget,
                              makeItems(a, false),
                              (m) => makeFrom(a, m),
                            )
                        : undefined
                    }
                    onCanvas={
                      scope !== 'trash' && canvasesOf(canvasIndex, a).length
                        ? () => openInCanvas(a)
                        : undefined
                    }
                    starred={stars.includes(a.id)}
                    onStar={
                      star && scope !== 'trash' ? () => star(a) : undefined
                    }
                  />
                  {scope === 'trash' && editable && (
                    <span className="lv-restore">
                      <Icon name="undo" />
                      Restore
                    </span>
                  )}
                  {scope === 'trash' && erase && (
                    <button
                      type="button"
                      className="lv-erase"
                      data-tip="Delete forever"
                      aria-label={`Delete ${a.name} forever`}
                      onClick={() => erase({ files: [a] })}
                    >
                      <Icon name="trash" />
                    </button>
                  )}
                  {scope === 'trash' && stars.includes(a.id) && (
                    <span className="lv-star" aria-label="Starred">
                      <Icon name="star" />
                    </span>
                  )}
                </div>
              )}
            />
            {ready < list.length && (
              <div ref={more} className="lv-cols-end" aria-hidden="true" />
            )}
          </>
        ) : binNodes.length ? null : boards.length && (inBin || !q) ? (
          <p className="lv-pcvs-empty">
            {inProject
              ? `No files in ${project.name} yet. Drop files here to add them.`
              : q
                ? 'No files match.'
                : 'No files in the Trash.'}
          </p>
        ) : (
          <div className="lv-empty">
            {/* An empty library shows what it will hold; a search, a filter,
                a project, Starred and Trash keep the small cards. */}
            {!q && !filtered && !inProject && scope === 'all' ? (
              <LibraryEmptyArt />
            ) : !q && !filtered && !inProject && scope === 'starred' ? (
              <ProjectsEmptyArt
                title="Starred"
                summary="3 starred"
                note="Kept close"
                star
              />
            ) : (
              <div className="lv-empty-art" aria-hidden="true">
                <span style={{ color: 'var(--c1)' }}>
                  <Icon name="image" />
                </span>
                <span style={{ color: 'var(--c2)' }}>
                  <Icon name="film" />
                </span>
                <span style={{ color: 'var(--c3)' }}>
                  <Icon name="cube" />
                </span>
              </div>
            )}
            <h2>
              {q
                ? `Nothing matches “${search.trim()}”.`
                : filtered
                  ? 'Nothing matches these filters.'
                  : inProject
                    ? `${project.name} is empty.`
                    : scope === 'trash'
                      ? 'Trash is empty.'
                      : scope === 'starred'
                        ? 'Nothing starred yet.'
                        : 'Good ideas start here.'}
            </h2>
            <p>
              {q
                ? 'Try another name or prompt.'
                : filtered
                  ? 'Try another filter.'
                  : inProject
                    ? filing
                      ? 'Drag canvases here from the sidebar, or upload images, video and GLB models.'
                      : 'Upload images, video and GLB models, or generate into this project.'
                    : scope === 'starred'
                      ? 'Star a file from its tile to keep it close.'
                      : scope === 'trash'
                        ? 'Canvases, nodes and files you delete can be restored from here.'
                        : 'Generate on the canvas, or upload images, video and GLB models.'}
            </p>
            {filtered && !q && (
              <div className="lv-row">
                <button type="button" className="btn" onClick={showAll}>
                  Show all files
                </button>
              </div>
            )}
            {!q && !filtered && scope === 'all' && editable && (
              <div className="lv-row">
                {!inProject && (
                  <a className="btn" href="#canvas">
                    <Icon name="canvas" />
                    Open the canvas
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => pickFiles()}
                >
                  <Icon name="upload" />
                  Upload files
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

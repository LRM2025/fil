import { canUpscale } from '../../server/models.js';
import { Icon, KCOL, KICON, KLABEL } from './ui.jsx';
import {
  KN,
  clock,
  downloadClick,
  downloadHref,
  canCutout,
  modelName,
  spentOf,
  took,
  useImageSize,
} from './media.jsx';
import { MAKE_MEDIA, feedHint, feedOf, showing } from './makeFrom.js';
import { FileRows } from './canvasNodes.jsx';
import { CopyPrompt, Prompt } from './PromptText.jsx';

/** A library file's details beside it in the full view, as the Create
    views showed them before the Library opened files full size: its prompt
    (or name), Turn to…, what can be done with it and its recipe. `job` is
    the run that made it; `acts` what this person can do (each one left out
    isn't shown): inCanvas gives the opener when it's on a canvas, onCanvas
    opens it on one either way, starred and star, make (file, medium, what's
    showing of it), reuse its prompt, edit its name and project,
    upscale and cutout (given the button, to anchor their menus), trash. */
export default function FileDetails({ asset: a, job, project, acts }) {
  const size = useImageSize(acts.upscale && a.kind === 'image' ? a : null);
  const open = acts.inCanvas?.(a);
  const starred = !!acts.starred?.(a);
  const spent = a.model ? spentOf(job) : null;
  const time = a.model ? took(job, a) : null;
  return (
    <>
      <div className="insp-h">
        <h3>
          <span className={'dot' + (KN[a.kind] ? ` c${KN[a.kind]}` : '')} />
          {KLABEL[a.kind] || 'File'} · {modelName(a)}
        </h3>
      </div>
      {/* A file without one is named in the bar above. */}
      {a.prompt && <Prompt text={a.prompt} />}
      {/* Turn to Image, Video, 3D or Code: that view opens with this file
          attached to its prompt (makeFrom.js). */}
      {acts.make && MAKE_MEDIA.some((m) => feedOf(a, m)) && (
        <div className="acts lv-turn" role="group" aria-label="Turn to">
          {MAKE_MEDIA.map((m) => (
            <button
              key={m}
              type="button"
              className="btn"
              // Still hovered, so its tip says why not.
              aria-disabled={!feedOf(a, m) || undefined}
              data-tip={feedHint(a, m, true)}
              // A picture is made of the frame or view showing.
              onClick={(e) => {
                if (!feedOf(a, m)) return;
                acts.make(a, m, showing(e.currentTarget.closest('.scrim')));
              }}
            >
              <Icon name={KICON[m]} style={{ color: KCOL[m] }} />
              Turn to {KLABEL[m]}
            </button>
          ))}
        </div>
      )}
      <div className="acts">
        {(open || acts.onCanvas) && (
          <button
            type="button"
            className="btn"
            data-tip={
              open ? 'Go to it on its canvas' : 'Opens it on a new canvas'
            }
            onClick={() => (open ? open() : acts.onCanvas(a))}
          >
            <Icon name="canvas" />
            Open in canvas
          </button>
        )}
        {acts.star && (
          <button
            type="button"
            className="btn"
            aria-pressed={starred}
            onClick={() => acts.star(a)}
          >
            <Icon
              name="star"
              style={
                starred ? { fill: 'var(--c1)', color: 'var(--c1)' } : undefined
              }
            />
            {starred ? 'Starred' : 'Star'}
          </button>
        )}
        {a.url && (
          <a
            className="btn"
            href={downloadHref(a)}
            onClick={downloadClick(a)}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="download" />
            Download
          </a>
        )}
        {acts.edit && (
          <button
            type="button"
            className="btn"
            data-tip="Rename it or move it to a project"
            onClick={() => acts.edit(a)}
          >
            <Icon name="compose" />
            Details
          </button>
        )}
        {acts.reuse &&
          a.prompt &&
          a.model &&
          ['image', 'video', '3d'].includes(a.kind) && (
            <button
              type="button"
              className="btn"
              data-tip={`Opens ${KLABEL[a.kind]} with this prompt`}
              onClick={() => acts.reuse(a, { files: [] })}
            >
              <Icon name="redo" />
              Reuse prompt
            </button>
          )}
        {a.prompt && <CopyPrompt text={a.prompt} />}
        {acts.upscale && size && canUpscale(...size) && (
          <button
            type="button"
            className="btn"
            data-tip={`Magnific · ${size[0] * 2} × ${size[1] * 2}`}
            aria-haspopup="menu"
            onClick={(e) => acts.upscale(e.currentTarget, a)}
          >
            <Icon name="upscale" />
            Upscale ×2
          </button>
        )}
        {acts.cutout && canCutout(a) && (
          <button
            type="button"
            className="btn"
            aria-haspopup="menu"
            aria-label="Remove background"
            data-tip="Removes the background, onto a transparent PNG"
            onClick={(e) => acts.cutout(e.currentTarget, a)}
          >
            <Icon name="cutout" />
            Remove BG
          </button>
        )}
        {acts.trash && (
          <button type="button" className="btn" onClick={() => acts.trash(a)}>
            <Icon name="trash" />
            Move to trash
          </button>
        )}
      </div>
      <p className="sec-t">Recipe</p>
      <dl className="kv">
        <dt>Model</dt>
        <dd>{a.model ? modelName(a) : 'Uploaded file'}</dd>
        {time != null && (
          <>
            <dt>Time</dt>
            <dd>{clock(time)}</dd>
          </>
        )}
        {spent && (
          <>
            <dt>Cost</dt>
            <dd className="lv-cost-dd">
              {spent.main}
              {spent.sub && <small>{spent.sub}</small>}
            </dd>
          </>
        )}
        <FileRows asset={a} />
        <dt>Project</dt>
        <dd>{project || '—'}</dd>
        <dt>{a.model ? 'Created' : 'Added'}</dt>
        <dd>
          {new Date(a.created_at).toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })}
        </dd>
      </dl>
    </>
  );
}

import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Modal, ago, useUI } from './ui.jsx';
import {
  installSkill,
  previewSkill,
  readSkillFile,
  removeSkill,
  toggleSkill,
  uploadOf,
  useSkills,
} from './skills.js';
import { sourceFrom, sourceLink } from '../data/workspaceSkills.js';
import { LOGO } from '../data/icons.js';

/* Settings › Skills: the skills Fil's agents know (server/
   workspaceSkills.js), each a card, turned on or off. A card opens its
   details: where it's from, its files, its SKILL.md. Add skill takes a
   GitHub folder, a link to a SKILL.md or a ZIP, or an uploaded folder or
   ZIP, and shows what's in it before it's installed. */

const kb = (n) =>
  n >= 1048576
    ? `${(n / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const when = (iso) => {
  const a = ago(iso);
  return a === 'now'
    ? 'just now'
    : a === 'yesterday'
      ? 'yesterday'
      : `${a} ago`;
};

/** A skill's tile: GitHub's mark for one from GitHub, else a book. */
function SkillLogo({ skill, big }) {
  return (
    <span className={'lv-plug-logo' + (big ? ' big' : '')}>
      {skill?.source?.kind === 'github' ? (
        <svg
          className="i"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d={LOGO.github} />
        </svg>
      ) : (
        <Icon name="book" />
      )}
    </span>
  );
}

export default function SkillSettings({ workspaceId }) {
  const { toast } = useUI();
  const fail = (e) =>
    toast(e.message || 'That didn’t work. Try again.', { bad: true });
  const s = useSkills(workspaceId);
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const installed = s.skills;
  const loading = !s.loaded;

  async function toggle(skill) {
    try {
      await toggleSkill(workspaceId, skill.id, !skill.enabled);
      toast(
        `${skill.name} is ${skill.enabled ? 'off' : 'on'} for Fil’s agents`,
        { quiet: true },
      );
    } catch (e) {
      fail(e);
    }
  }

  return (
    <div className="lv-plug-sec lv-skills">
      <div className="lv-plug-label-row">
        <p className="lv-plug-intro">
          A skill teaches Fil’s agents how you do something: a SKILL.md saying
          what it’s for, and the files it brings. The chat and the editors’
          agents see each skill’s name and description, and read the rest only
          when a request needs it.
        </p>
        {s.canAdd && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setAdding(true)}
          >
            <Icon name="plus" />
            Add skill
          </button>
        )}
      </div>
      {s.error && (
        <p className="note">
          <Icon name="warn" />
          <span>{s.error}</span>
        </p>
      )}
      <div className="lv-plugs">
        {loading
          ? [0, 1, 2].map((k) => (
              <div key={k} className="lv-plug lv-plug-wait" aria-hidden="true">
                <div className="lv-plug-h">
                  <span className="lv-plug-logo" />
                  <div className="lv-plug-t">
                    <i className="lv-sk lv-plug-line" />
                    <i className="lv-sk lv-plug-line" />
                  </div>
                </div>
              </div>
            ))
          : installed.map((k) => (
              <SkillCard
                key={k.id}
                skill={k}
                canAdd={s.canAdd}
                onOpen={() => setOpen(k.id)}
                onToggle={() => toggle(k)}
              />
            ))}
      </div>
      {s.loaded && !s.error && !installed.length && (
        <p className="lv-plug-empty">
          No skills yet. Add one from GitHub, a link or your computer.
        </p>
      )}
      {open && installed.find((k) => k.id === open) && (
        <SkillDetails
          skill={installed.find((k) => k.id === open)}
          workspaceId={workspaceId}
          canAdd={s.canAdd}
          toast={toast}
          fail={fail}
          onToggle={toggle}
          onClose={() => setOpen(null)}
        />
      )}
      {adding && (
        <AddSkill
          workspaceId={workspaceId}
          toast={toast}
          onClose={() => setAdding(false)}
          onAdded={(k) => setOpen(k.id)}
        />
      )}
    </div>
  );
}

function SkillCard({ skill, canAdd, onOpen, onToggle }) {
  return (
    <div
      className={'lv-plug' + (skill.enabled ? ' on' : '')}
      role="button"
      tabIndex={0}
      aria-label={`${skill.name}: details`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (
          e.target === e.currentTarget &&
          (e.key === 'Enter' || e.key === ' ')
        ) {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="lv-plug-h">
        <SkillLogo skill={skill} />
        <div className="lv-plug-t">
          <b className="lv-ellipsis">{skill.name}</b>
          <small>
            <span className={'dot ' + (skill.enabled ? 'ok' : '')} />
            {skill.enabled ? 'On' : 'Off'} · {skill.from}
          </small>
        </div>
        {canAdd && (
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={skill.enabled}
            aria-label={
              skill.enabled ? `Turn ${skill.name} off` : `Turn ${skill.name} on`
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          />
        )}
      </div>
      <p className="lv-skill-about">{skill.description}</p>
    </div>
  );
}

function SkillDetails({
  skill,
  workspaceId,
  canAdd,
  toast,
  fail,
  onToggle,
  onClose,
}) {
  const { ask } = useUI();
  const [text, setText] = useState(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState('');
  const link = sourceLink(skill.source);
  const from = sourceFrom(skill.source);

  async function read() {
    setReading(true);
    try {
      const out = await readSkillFile(workspaceId, skill.id, 'SKILL.md');
      setText(out.text ?? '');
    } catch (e) {
      fail(e);
    } finally {
      setReading(false);
    }
  }
  async function update() {
    setBusy('update');
    try {
      await installSkill(workspaceId, { from });
      setText(null);
      toast(`Updated ${skill.name}`, { quiet: true });
    } catch (e) {
      fail(e);
    } finally {
      setBusy('');
    }
  }
  async function remove() {
    if (
      !(await ask({
        title: `Remove ${skill.name}?`,
        text: 'Fil’s agents stop using it at once.',
        confirm: 'Remove',
        danger: true,
      }))
    )
      return;
    setBusy('remove');
    try {
      await removeSkill(workspaceId, skill.id);
      toast(`Removed ${skill.name}`, { quiet: true });
      onClose();
    } catch (e) {
      fail(e);
      setBusy('');
    }
  }

  return createPortal(
    <Modal
      title={skill.name}
      wide
      top
      onClose={onClose}
      footer={
        <>
          {canAdd && (
            <button
              type="button"
              className="btn lv-danger lv-skill-remove"
              disabled={!!busy}
              onClick={remove}
            >
              {busy === 'remove' ? 'Removing…' : 'Remove'}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
          {canAdd && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!busy}
              onClick={() => onToggle(skill)}
            >
              {skill.enabled ? 'Turn off' : 'Turn on'}
            </button>
          )}
        </>
      }
    >
      <div className="lv-plug-hero">
        <SkillLogo skill={skill} big />
        <p>{skill.description}</p>
      </div>
      <div className="lv-plug-part">
        <h3>Where it’s from</h3>
        <div className="lv-plug-rows">
          <div className="lv-plug-row">
            <div className="lv-plug-who">
              <b>{skill.from}</b>
              <small>
                {skill.updated_at && skill.updated_at !== skill.created_at
                  ? `Updated ${when(skill.updated_at)}`
                  : `Installed ${when(skill.created_at)}`}
                {' · '}
                {skill.enabled
                  ? 'On for Fil’s agents'
                  : 'Off: Fil’s agents don’t see it'}
              </small>
            </div>
            {link && (
              <a
                className="icon-btn"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open where it’s from"
                data-tip="Open"
              >
                <Icon name="external" />
              </a>
            )}
            {canAdd && from && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={!!busy}
                onClick={update}
              >
                {busy === 'update' ? 'Updating…' : 'Update'}
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="lv-plug-part">
        <h3>
          {plural(skill.files.length, 'file')} · {kb(skill.size)}
        </h3>
        <ul className="lv-skill-files">
          {skill.files.map((f) => (
            <li key={f.path}>
              <Icon
                name={
                  /\.md$/i.test(f.path)
                    ? 'file'
                    : /\.(png|jpe?g|gif|webp|svg)$/i.test(f.path)
                      ? 'image'
                      : 'code'
                }
              />
              <span className="lv-ellipsis">{f.path}</span>
              <small>{kb(f.size)}</small>
            </li>
          ))}
        </ul>
      </div>
      <div className="lv-plug-part">
        <h3>SKILL.md</h3>
        {text == null ? (
          <button
            type="button"
            className="btn btn-sm lv-skill-read"
            disabled={reading}
            onClick={read}
          >
            {reading ? 'Reading…' : 'Read it'}
          </button>
        ) : (
          <pre className="lv-skill-md">{text}</pre>
        )}
      </div>
    </Modal>,
    document.body,
  );
}

/** Add skill: a link looked at first, or an upload; then what it is, and
    Install. */
function AddSkill({ workspaceId, toast, onClose, onAdded }) {
  const [from, setFrom] = useState('');
  const [what, setWhat] = useState(null);
  const [seen, setSeen] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const [find, setFind] = useState('');
  const folder = useRef(null);
  const file = useRef(null);

  async function look(next, pick) {
    setBusy('look');
    setProblem('');
    try {
      const out = await previewSkill(workspaceId, {
        ...next,
        ...(pick != null ? { pick } : {}),
      });
      setWhat({ ...next, ...(pick != null ? { pick } : {}) });
      setSeen(out);
    } catch (e) {
      setProblem(e.message);
      setSeen(null);
    } finally {
      setBusy('');
    }
  }
  async function upload(files) {
    if (!files?.length) return;
    try {
      await look(await uploadOf(files));
    } catch (e) {
      setProblem(e.message);
    }
  }
  async function install(replace = false) {
    setBusy('install');
    setProblem('');
    try {
      const out = await installSkill(workspaceId, {
        ...what,
        ...(replace ? { replace: true } : {}),
      });
      toast(`${out.updated ? 'Updated' : 'Installed'} ${out.skill.name}`, {
        quiet: true,
      });
      onClose();
      onAdded(out.skill);
    } catch (e) {
      setProblem(e.message);
      if (/installed already/.test(e.message))
        setSeen((s) => (s?.skill ? { ...s, clash: true } : s));
    } finally {
      setBusy('');
    }
  }
  const skill = seen?.skill;

  return createPortal(
    <Modal
      title="Add a skill"
      wide
      top
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          {skill && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!busy}
              onClick={() =>
                install(
                  !!seen.clash ||
                    (skill.replaces && !skill.replaces.sameSource),
                )
              }
            >
              {busy === 'install'
                ? 'Installing…'
                : skill.replaces
                  ? skill.replaces.sameSource
                    ? 'Update'
                    : 'Replace'
                  : 'Install'}
            </button>
          )}
        </>
      }
    >
      <form
        className="lv-skill-from"
        onSubmit={(e) => {
          e.preventDefault();
          if (from.trim()) look({ from: from.trim() });
        }}
      >
        <div className="field">
          <label htmlFor="skillFrom">From a link</label>
          <div className="lv-skill-link">
            <input
              className="input"
              id="skillFrom"
              autoFocus
              placeholder="github.com/owner/repo/skill, or a SKILL.md or ZIP link"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
            <button
              type="submit"
              className="btn"
              disabled={!from.trim() || busy === 'look'}
            >
              {busy === 'look' ? 'Looking…' : 'Look'}
            </button>
          </div>
        </div>
      </form>
      <div
        className={'lv-skill-drop' + (over ? ' over' : '')}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          upload(e.dataTransfer.files);
        }}
      >
        <Icon name="upload" />
        <span>
          Or upload a skill: its folder, its ZIP or a SKILL.md, up to 4 MB.
        </span>
        <div className="lv-skill-pick">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => folder.current?.click()}
          >
            <Icon name="folder" />
            Folder
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => file.current?.click()}
          >
            <Icon name="archive" />
            ZIP or SKILL.md
          </button>
        </div>
        <input
          ref={folder}
          type="file"
          hidden
          webkitdirectory=""
          directory=""
          multiple
          onChange={(e) => upload(e.target.files)}
        />
        <input
          ref={file}
          type="file"
          hidden
          accept=".zip,.md,application/zip,text/markdown"
          onChange={(e) => upload(e.target.files)}
        />
      </div>
      {problem && (
        <p className="note">
          <Icon name="warn" />
          <span>{problem}</span>
        </p>
      )}
      {seen?.choose && (
        <div className="lv-plug-part">
          <h3>
            {plural(seen.choose.length, 'skill')} in {seen.from}: pick one
          </h3>
          {seen.choose.length > 8 && (
            <input
              className="input"
              placeholder="Find a skill"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              spellCheck={false}
            />
          )}
          <div className="lv-plug-rows lv-skill-choose">
            {seen.choose
              .filter(
                (c) =>
                  !find.trim() ||
                  `${c.name} ${c.description}`
                    .toLowerCase()
                    .includes(find.trim().toLowerCase()),
              )
              .map((c) => (
                <div key={c.path} className="lv-plug-row">
                  <div className="lv-plug-who">
                    <b>{c.name}</b>
                    <small className="lv-skill-clamp">
                      {c.description || c.path}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!!busy}
                    onClick={() => look({ ...what, pick: undefined }, c.path)}
                  >
                    Look
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}
      {skill && (
        <div className="lv-plug-part">
          <h3>What it adds</h3>
          <div className="lv-skill-seen">
            <div className="lv-plug-h">
              <SkillLogo skill={skill} />
              <div className="lv-plug-t">
                <b className="lv-ellipsis">{skill.name}</b>
                <small>
                  {skill.from} · {plural(skill.files.length, 'file')} ·{' '}
                  {kb(skill.size)}
                </small>
              </div>
            </div>
            <p className="lv-skill-about">{skill.description}</p>
            {skill.replaces && (
              <p className="lv-plug-hint">
                {skill.replaces.sameSource
                  ? 'It’s installed already: this brings it up to date.'
                  : `A skill called ${skill.name} is installed already, from somewhere else: this replaces it.`}
              </p>
            )}
            {skill.skipped > 0 && (
              <p className="lv-plug-hint">
                {plural(skill.skipped, 'file')} left out (hidden files and
                packages).
              </p>
            )}
            <p className="lv-plug-hint">
              Fil’s agents follow it when a request fits. Install only skills
              you trust.
            </p>
          </div>
        </div>
      )}
    </Modal>,
    document.body,
  );
}

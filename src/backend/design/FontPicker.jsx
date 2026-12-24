import { useEffect, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import { Popover, at } from './designFields.jsx';
import {
  FONTS,
  FONT_BY_NAME,
  SYSTEM_FONTS,
  FALLBACK,
  fontCalled,
} from '../../data/fonts.js';
import {
  fontHere,
  onMac,
  readLocalFonts,
  useLocalFonts,
} from '../localFonts.js';
import {
  addFontFiles,
  addLocalFamily,
  isWorkspaceFont,
  removeFamily,
  useWorkspaceFonts,
} from '../workspaceFonts.js';

/* The font picker, the same everywhere a font is chosen (Design, Slides,
   the video editor, pictures' text): a search, then the fonts in groups,
   each shown in its own face: the workspace's own (workspaceFonts.js), with
   Upload fonts…, and this computer's where the browser can list them
   (localFonts.js), each with Add to workspace; and the note on fonts this
   computer doesn't have. */

const GENERIC =
  /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-\w+)$/;
const PREVIEW = ' · preview';
const kindOf = (name) =>
  (SYSTEM_FONTS.find((f) => f.name === name) || fontCalled(name))?.kind;
/** Font `name` as the picker shows it: its whole face when it's loaded,
    else the picker's few letters of it (`first` puts those first). */
const face = (name, first = false) => {
  if (!name || GENERIC.test(name)) return name || undefined;
  const fb = FALLBACK[kindOf(name)] || 'sans-serif';
  return first
    ? `'${name}${PREVIEW}', '${name}', ${fb}`
    : `'${name}', '${name}${PREVIEW}', ${fb}`;
};

// The list's fonts in their faces, fetched once: Google Fonts' files of
// just the letters of their names, kept under names of their own ('Inter
// · preview'), since words the studio draws itself (a slide, a title)
// take the whole font by its real name.
let previewed = false;
function previewFonts() {
  if (previewed || typeof document === 'undefined') return;
  previewed = true;
  const chars = [...new Set(FONTS.map((f) => f.name).join(''))].join('');
  const href = `https://fonts.googleapis.com/css2?${FONTS.map((f) => 'family=' + f.name.replace(/ /g, '+')).join('&')}&text=${encodeURIComponent(chars)}&display=swap`;
  fetch(href)
    .then((r) => (r.ok ? r.text() : ''))
    .then((css) => {
      if (!css) return;
      const s = document.createElement('style');
      s.dataset.filFontPreview = '';
      s.textContent = css.replace(
        /font-family:\s*'([^']+)'/g,
        (_, n) => `font-family: '${n}${PREVIEW}'`,
      );
      document.head.append(s);
    })
    .catch(() => {});
}

/** What adding fonts came to, said in a toast. */
function report(toast, { added = [], problems = [] }) {
  if (added.length)
    toast(`Added ${added.join(', ')} for everyone in this workspace.`);
  if (problems.length)
    toast(
      problems[0] +
        (problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''),
      { bad: true },
    );
}

/** Adding family `family` from this computer to the workspace, asked first:
    pages that use it carry the font, so its licence must allow that. */
function AddFont({ family, onClose, onAdded }) {
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  return (
    <div
      className="fz-font-ok"
      role="group"
      aria-label={`Add ${family} to this workspace`}
    >
      <p>
        Add <b>{family}</b> for everyone in this workspace? Only add fonts your
        licence lets you share and use on the web.
      </p>
      <div className="fz-font-ok-b">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const out = await addLocalFamily(family).catch((e) => ({
              problems: [e.message],
            }));
            report(toast, out);
            if (out.added?.length) onAdded?.(out.added[0]);
            onClose();
          }}
        >
          {busy ? 'Adding…' : 'Add'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-plain"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Taking workspace font `family` away, asked first. */
function RemoveFont({ family, onClose }) {
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  return (
    <div
      className="fz-font-ok"
      role="group"
      aria-label={`Remove ${family} from this workspace`}
    >
      <p>
        Remove <b>{family}</b> for everyone in this workspace? Words set in it
        show in a similar font.
      </p>
      <div className="fz-font-ok-b">
        <button
          type="button"
          className="btn btn-sm btn-danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const out = await removeFamily(family);
              toast(
                out.kept
                  ? `Removed the ${family} files you added; the rest are someone else’s.`
                  : `Removed ${family}.`,
              );
            } catch (e) {
              toast(e.message, { bad: true });
            }
            onClose();
          }}
        >
          {busy ? 'Removing…' : 'Remove'}
        </button>
        <button
          type="button"
          className="btn btn-sm btn-plain"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Upload fonts…: font files from this computer, for the workspace. */
function UploadFonts() {
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  return (
    <label className={'fz-link fz-font-up' + (busy ? ' is-busy' : '')}>
      <Icon name="upload" />
      {busy ? 'Adding…' : 'Upload fonts…'}
      <input
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        multiple
        hidden
        disabled={busy}
        onChange={async (e) => {
          const files = [...(e.target.files || [])];
          e.target.value = '';
          if (!files.length) return;
          setBusy(true);
          report(toast, await addFontFiles(files));
          setBusy(false);
        }}
      />
    </label>
  );
}

/** The fonts to pick from: `roles` first (a theme's, { v, label, font }),
    then the file's own (`fonts`, under `ownTitle`), the workspace's own,
    Fil's Google Fonts (unless `web` is false: a React app loads its fonts
    in its code), this computer's (where the browser lists them, unless
    `local` is false) and the system's (unless `system` is false).
    `onPick(value, src)` takes a role's `v` or a font's name, and where it's
    from: 'role', 'own', 'team', 'web', 'local' or 'sys'. */
export function FontPopover({
  anchor,
  current,
  fonts,
  onPick,
  onClose,
  web = true,
  local = web,
  system = true,
  ownTitle = 'In this page',
  roles,
  rolesTitle = 'The theme’s',
}) {
  const [q, setQ] = useState('');
  // A family being added or removed: { op, family }.
  const [asking, setAsking] = useState(null);
  useEffect(() => void (web && previewFonts()), [web]);
  const mine = useLocalFonts();
  const ours = useWorkspaceFonts();
  const own = [...new Set(fonts || [])].filter((x) => x && !GENERIC.test(x));
  const ownSet = new Set(own.map((x) => x.toLowerCase()));
  const match = (n) => n.toLowerCase().includes(q.trim().toLowerCase());
  const here = onMac() ? 'On this Mac' : 'On this computer';
  const where = onMac() ? 'on this Mac' : 'on this computer';
  // The workspace's own: shown once it can have them (web: a React app
  // loads its fonts in its code).
  const team = web && ours.ready;
  const families = [...new Set(ours.fonts.map((f) => f.family))];
  const teamSet = new Set(families.map((x) => x.toLowerCase()));
  const teamItems = team
    ? families
        .filter((n) => !ownSet.has(n.toLowerCase()) && match(n))
        .map((n) => ({ v: n, src: 'team' }))
    : [];
  // This computer's fonts: listed once the browser lets Fil see them, else
  // a press to ask (the browser asks first) or why not.
  const localOn = local && mine.status !== 'unsupported';
  const localItems =
    localOn && mine.families
      ? mine.families
          .filter(
            (n) =>
              !FONT_BY_NAME[n.toLowerCase()] &&
              !ownSet.has(n.toLowerCase()) &&
              !teamSet.has(n.toLowerCase()) &&
              match(n),
          )
          .map((n) => ({ v: n, src: 'local' }))
      : [];
  const localNote = !localOn
    ? null
    : mine.status === 'reading'
      ? `Reading the fonts ${where}…`
      : mine.status === 'denied'
        ? `This browser keeps the fonts ${where} from Fil. To use them, allow Fonts for this site in its site settings.`
        : mine.status === 'failed'
          ? `The fonts ${where} couldn’t be read.`
          : mine.families
            ? ours.canAdd
              ? 'Only you see these until you add one to the workspace.'
              : 'Only you see these: anyone without one sees a similar font.'
            : null;
  const ask = localOn && (mine.status === 'prompt' || mine.status === 'idle');
  const groups = [
    {
      title: rolesTitle,
      items: (roles || [])
        .filter((r) => match(r.label))
        .map((r) => ({ v: r.v, label: r.label, font: r.font, src: 'role' })),
    },
    {
      title: ownTitle,
      items: own.filter(match).map((n) => ({ v: n, src: 'own' })),
    },
    {
      title: 'Workspace fonts',
      items: teamItems,
      note:
        team && !families.length && !q.trim()
          ? ours.canAdd
            ? 'Fonts uploaded here work on every canvas.'
            : 'None yet: the workspace’s owner and editors can add fonts.'
          : null,
      upload: team && ours.canAdd && !q.trim(),
    },
    {
      title: 'Google Fonts',
      items: web
        ? FONTS.filter(
            (f) => !ownSet.has(f.name.toLowerCase()) && match(f.name),
          ).map((f) => ({ v: f.name, src: 'web' }))
        : [],
    },
    {
      title: here,
      items: localItems,
      note:
        localNote && (localItems.length || !mine.families) ? localNote : null,
    },
    {
      title: 'System',
      items: system
        ? SYSTEM_FONTS.filter((f) => match(f.name)).map((f) => ({
            v: f.name,
            src: 'sys',
          }))
        : [],
    },
  ].filter((g) => g.items.length || g.note || g.upload);
  const first = groups.find((g) => g.items.length)?.items[0];
  // Beside a font: add one from this computer, or take one of the
  // workspace's away.
  const side = (it) =>
    !ours.canAdd || !ours.ready
      ? null
      : it.src === 'local'
        ? { op: 'add', icon: 'plus', tip: 'Add to workspace' }
        : null;
  return (
    <Popover anchor={anchor} title="Fonts" onClose={onClose} width={260}>
      <input
        className="fz-search"
        autoFocus
        placeholder="Search fonts"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          // Enter takes the first match.
          if (e.key === 'Enter' && q.trim() && first) {
            onPick(first.v, first.src);
            onClose();
          }
        }}
        aria-label="Search fonts"
      />
      {ask && (
        <button
          type="button"
          className="fz-link fz-local-ask"
          onClick={() => readLocalFonts()}
        >
          <Icon name="type" />
          Show the fonts {where}
        </button>
      )}
      <div className="fz-fonts">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="fz-pop-sub">{g.title}</div>
            {g.note && <p className="fz-note fz-fonts-note">{g.note}</p>}
            {g.items.map((it) => {
              if (asking && asking.family === it.v && asking.src === it.src)
                return asking.op === 'add' ? (
                  <AddFont
                    key={it.v}
                    family={it.v}
                    onClose={() => setAsking(null)}
                  />
                ) : (
                  <RemoveFont
                    key={it.v}
                    family={it.v}
                    onClose={() => setAsking(null)}
                  />
                );
              const act = side(it);
              const pick = (
                <button
                  key={it.v}
                  type="button"
                  className={'fz-font-i' + (it.v === current ? ' on' : '')}
                  style={{
                    fontFamily: face(it.font || it.v, it.src === 'web'),
                  }}
                  onClick={() => {
                    onPick(it.v, it.src);
                    onClose();
                  }}
                >
                  {it.label || it.v}
                  {it.v === current && <Icon name="check" />}
                </button>
              );
              if (!act) return pick;
              return (
                <div key={it.v} className="fz-font-row">
                  {pick}
                  <button
                    type="button"
                    className="fz-font-act"
                    aria-label={`${act.tip}: ${it.v}`}
                    data-tip={act.tip}
                    onClick={() =>
                      setAsking({ op: act.op, family: it.v, src: it.src })
                    }
                  >
                    <Icon name={act.icon} />
                  </button>
                </div>
              );
            })}
            {g.upload && <UploadFonts />}
          </div>
        ))}
        {!groups.some((g) => g.items.length) && q.trim() && (
          <p className="fz-note">No font called that.</p>
        )}
      </div>
    </Popover>
  );
}

/** Under a font from this computer that the workspace doesn't have: who sees
    it, and Add to workspace (asked first), where the browser can read the font;
    `onAdded(family)` once it's added (a page then takes its @font-face
    rules). */
export function FontOffer({ name, onAdded }) {
  const ours = useWorkspaceFonts();
  const mine = useLocalFonts();
  const [asking, setAsking] = useState(false);
  const f = name ? fontCalled(name) : null;
  if (!f?.local || isWorkspaceFont(f.name) || !fontHere(f.name)) return null;
  const listed = mine.families?.some(
    (x) => x.toLowerCase() === f.name.toLowerCase(),
  );
  const can =
    ours.ready &&
    ours.canAdd &&
    mine.status !== 'unsupported' &&
    listed !== false;
  if (asking)
    return (
      <AddFont
        family={
          mine.families?.find(
            (x) => x.toLowerCase() === f.name.toLowerCase(),
          ) || f.name
        }
        onAdded={onAdded}
        onClose={() => setAsking(false)}
      />
    );
  return (
    <p className="fz-note fz-font-offer">
      {onMac() ? 'From this Mac' : 'From this computer'}: anyone without it sees
      a similar font.
      {can && (
        <>
          {' '}
          <button
            type="button"
            className="fz-link fz-font-add"
            onClick={async () =>
              (mine.families || (await readLocalFonts())) && setAsking(true)
            }
          >
            Add to workspace
          </button>
        </>
      )}
    </p>
  );
}

/** A font in a field, shown in its own face (`font`, else `value`'s):
    a press opens the picker, which hands `onChange` what's picked. Under
    it, a word when this computer doesn't have the font. The other props
    go to FontPopover. */
export function FontField({
  value,
  display,
  font,
  onChange,
  col = 'all',
  tip = 'Font',
  icon,
  className = '',
  web = true,
  system = false,
  ...pick
}) {
  const [open, setOpen] = useState(null);
  useLocalFonts();
  useWorkspaceFonts();
  const name = font || value;
  const missing = !!name && !fontHere(name);
  return (
    <>
      <button
        type="button"
        className={
          'fz-field fz-select fz-font set' +
          (missing ? ' is-missing' : '') +
          (className ? ' ' + className : '')
        }
        style={at(col)}
        aria-label={tip}
        data-tip={tip}
        onClick={(e) => setOpen(e.currentTarget.getBoundingClientRect())}
      >
        {icon && (
          <span className="fz-pre" aria-hidden="true">
            {typeof icon === 'string' ? <Icon name={icon} /> : icon}
          </span>
        )}
        <span className="fz-sel" style={{ fontFamily: face(name) }}>
          {display ?? (value || '—')}
        </span>
        {missing && <Icon name="warn" className="i fz-miss-i" />}
        <Icon name="chev-d" className="i fz-sel-i" />
      </button>
      {missing && (
        <p className="fz-warn fz-font-miss" style={at('all')}>
          <Icon name="warn" />
          Not on this computer, so it shows in a similar font here.
        </p>
      )}
      {!missing && <FontOffer name={name} />}
      {open && (
        <FontPopover
          anchor={open}
          current={value}
          web={web}
          system={system}
          onClose={() => setOpen(null)}
          onPick={(v, src) => onChange(v, src)}
          {...pick}
        />
      )}
    </>
  );
}

/** The note on the fonts `names` that this computer doesn't have (see
    useMissingFonts): each with Replace…, which hands `onReplace(from, to)`
    the font picked for it, to set wherever it's used. */
export function MissingFonts({ names, onReplace }) {
  const [open, setOpen] = useState(null);
  if (!names?.length) return null;
  const one = names.length === 1;
  return (
    <section className="fz-missing" aria-label="Missing fonts">
      <p className="fz-warn">
        <Icon name="warn" />
        {one
          ? 'A font here isn’t on this computer'
          : `${names.length} fonts here aren’t on this computer`}
      </p>
      {names.map((n) => (
        <div key={n} className="fz-missing-r">
          <span style={{ fontFamily: face(n) }}>{n}</span>
          {onReplace && (
            <button
              type="button"
              className="fz-link"
              onClick={(e) =>
                setOpen({
                  at: e.currentTarget.getBoundingClientRect(),
                  from: n,
                })
              }
            >
              Replace…
            </button>
          )}
        </div>
      ))}
      <p className="fz-note">
        {one ? 'It shows' : 'They show'} in a similar font here. Anyone who has{' '}
        {one ? 'it' : 'them'} sees {one ? 'it' : 'them'} as{' '}
        {one ? 'it is' : 'they are'}.
      </p>
      {open && (
        <FontPopover
          anchor={open.at}
          current={null}
          system={false}
          onClose={() => setOpen(null)}
          onPick={(v) => onReplace(open.from, v)}
        />
      )}
    </section>
  );
}

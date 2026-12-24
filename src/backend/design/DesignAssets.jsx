import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, useUI } from '../ui.jsx';
import {
  groupOf,
  componentPage,
  componentsOf,
  fontLinks,
  tokensOf,
} from '../designSystem.js';
import { mainsOf } from './components.js';
import { PaintPopover, colorOf } from './designFields.jsx';
import { fontLink } from './DesignInspector.jsx';
import { useSystemFonts } from '../siteParts.jsx';
import { usePageLinks } from '../pageAssets.js';
import { styleLabel, textStyles, useVarDelete } from './assetTools.jsx';

/** A colour variable's group, from its name: color-surface-raised is in
    surface, when another is too. */
const colourGroup = (name, all) => {
  const rest = name.replace(/^--colou?rs?-/, '');
  const head = rest.split('-')[0];
  return rest.includes('-') &&
    all.filter(
      (n) =>
        n.replace(/^--colou?rs?-/, '').split('-')[0] === head &&
        n.replace(/^--colou?rs?-/, '').includes('-'),
    ).length > 1
    ? head
    : '';
};
// Where each group's new variable starts (editorTools.js TOKEN_GROUPS).
const ADD_TO = {
  Typography: 'font',
  Spacing: 'space',
  Radius: 'radius',
  Effects: 'shadow',
  Other: 'other',
};
const GROUP_TITLE = {
  Typography: 'Fonts',
  Spacing: 'Spacing',
  Radius: 'Radius',
  Effects: 'Shadows',
  Other: 'Other',
};

/* The Design tab's Assets, as Figma's: the design system the page uses, its
   colours and text styles to apply to the selection, its other tokens to
   change, and importing and exporting it. Changing a token changes the
   system (a new version when saved); a page linked to it takes the change
   when it's updated. Its components come first: click one to add an
   instance to the page, double-click to edit its main. */

/** Try a look (looks.js): the looks to try, each a small picture of itself. */
function TryLooks({ looks }) {
  const [open, setOpen] = useState(false);
  const fonts = open
    ? [
        ...new Set(
          looks.list.flatMap((l) => [fontLink(l.head), fontLink(l.body)]),
        ),
      ]
    : [];
  return (
    <div className="dz-try">
      <button
        type="button"
        className="dz-try-go"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="palette" />
        Try a look
        <Icon name={open ? 'chev-d' : 'chev-r'} />
      </button>
      {fonts.map((href) => (
        <link key={href} rel="stylesheet" href={href} />
      ))}
      {open && (
        <div className="dz-try-grid">
          {looks.list.map((l) => (
            <button
              key={l.id}
              type="button"
              className={'dz-try-t' + (looks.on === l.id ? ' on' : '')}
              aria-pressed={looks.on === l.id}
              style={{ background: l.palette.bg, color: l.palette.text }}
              onClick={() => looks.pick(l)}
            >
              <b style={{ fontFamily: `'${l.head}', ${l.headKind}` }}>Aa</b>
              <i style={{ background: l.palette.accent }} />
              <span style={{ fontFamily: `'${l.body}', sans-serif` }}>
                {l.name}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SystemAssets({
  system,
  isSystem,
  outdated,
  selected,
  vars,
  onApply,
  onApplyText,
  onSetToken,
  onImport,
  onExport,
  onCreate,
  onUpdate,
  onOpenSystem,
  pending,
  // A system feeding the page that hasn't been made ({name, missing:
  // 'unrun' | 'failed'}), and whether the page has its tokens yet.
  missing = null,
  adopted = true,
  // The system's main components, the page's instances whose main has
  // changed, and what a component's preview shows them with.
  components = [],
  stale = [],
  tokensForPreview = [],
  fontsForPreview = [],
  onInsertComponent,
  onDragItem = null,
  looks = null,
  onOpenMain,
  onUpdateComponents,
  onUpdatePages,
  onMakeVariables,
  canCreate = true,
  children,
  tokenApi = null,
  // The workspace's other design systems, as libraries for this site
  // (libraries.js, DesignEditor.jsx): { list (null while it's read),
  // using, files, changes, colours (those whose colours and type it took),
  // onUse(lib, on), onInsert(lib, main, place), onUpdate(lib, o),
  // onTokens(lib) }.
  libraries = null,
  // The workspace its pictures are in, for the previews to show them.
  workspaceId = null,
}) {
  const { openMenu } = useUI();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  // A variable being named or described in place, and groups folded.
  const [naming, setNaming] = useState(null);
  const [describing, setDescribing] = useState(null);
  const [folded, setFolded] = useState(() => new Set());
  const [darkOn, setDarkOn] = useState(false);
  const [delNode, askDelete] = useVarDelete(tokenApi);
  // Its fonts, so each shows in itself here.
  useSystemFonts(fontsForPreview);
  // A click on a component waits a moment, so a double-click (edit its
  // main) doesn't add it first.
  const clickWait = useRef(null);
  useEffect(() => () => clearTimeout(clickWait.current), []);
  const tokens = system?.tokens || [];
  const match = (s) =>
    !q.trim() || String(s).toLowerCase().includes(q.trim().toLowerCase());
  const groups = useMemo(() => {
    const out = {
      Colours: [],
      Typography: [],
      Spacing: [],
      Radius: [],
      Effects: [],
      Other: [],
    };
    for (const t of tokens)
      if (!/^--text-/.test(t.name)) out[groupOf(t)].push(t);
    return out;
  }, [tokens]);
  const texts = useMemo(() => textStyles(tokens), [tokens]);
  // A Dark column once a colour has a dark value (or it's asked for).
  const hasDark = tokens.some((t) => t.dark);
  const dark = !!tokenApi?.meta && (darkOn || hasDark);
  const fold = (g) =>
    setFolded((s) => {
      const n = new Set(s);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n;
    });
  // A variable just added: named in place.
  const startName = (n, kind) =>
    n && setTimeout(() => setNaming(kind === 'style' ? 'style:' + n : n), 60);
  if (system?.pending || (!system && pending))
    return (
      <div className="dz-assets">
        <div className="dz-assets-empty">
          <span className="spin" />
          <b>Making {system?.name || 'the design system'}</b>
          <p>
            It’s being made on the canvas from this page. Its colours, type and
            components show here when it’s done.
          </p>
        </div>
      </div>
    );
  if (!system && !canCreate)
    return (
      <div className="dz-assets">
        <div className="dz-assets-empty">
          <Icon name="palette" />
          <b>No design system</b>
          <p>Open this page from its canvas to give it a design system.</p>
        </div>
      </div>
    );
  if (!system)
    return (
      <div className="dz-assets">
        <div className="dz-assets-empty">
          <Icon name={missing ? 'warn' : 'palette'} />
          <b>
            {missing
              ? `${missing.name} isn’t made yet`
              : 'No design system yet'}
          </b>
          <p>
            {missing
              ? missing.missing === 'failed'
                ? 'Its run on the canvas didn’t finish. Run it again there, or make one here.'
                : 'It’s on the canvas, feeding this page, but hasn’t been run. Run it there, or make one here.'
              : 'A design system holds the colours, type and components your pages share. Make one from this page, import one, or have one made.'}
          </p>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onCreate('extract')}
          >
            Make one from this page
          </button>
          <button type="button" className="btn btn-sm" onClick={onImport}>
            <Icon name="upload" />
            Import…
          </button>
          <button
            type="button"
            className="btn btn-sm btn-plain"
            onClick={() => onCreate('ai')}
          >
            <Icon name="wand" />
            Make one with AI…
          </button>
          <small>
            Imports Fil zips, W3C Design Tokens and Tokens Studio JSON, and CSS
            variables.
          </small>
        </div>
      </div>
    );
  const name = (t) => t.name.replace(/^--/, '');
  // A colour's name without the group it's shown under.
  const short = (t) => name(t).replace(/^colou?rs?-/i, '') || name(t);
  const none =
    q.trim() &&
    !tokens.some((t) => match(t.name)) &&
    !texts.some((s) => match(s.name));
  return (
    <div className="dz-assets">
      <header className="dz-assets-h">
        <button
          type="button"
          className="dz-sys"
          onClick={onOpenSystem}
          disabled={isSystem || system.own || !onOpenSystem}
          data-tip={
            isSystem
              ? 'This is the design system'
              : system.own
                ? 'The variables this page declares'
                : 'Open the design system'
          }
        >
          <Icon name={system.own ? 'variable' : 'palette'} />
          <span>
            <b>{system.name}</b>
            <small>
              {isSystem
                ? 'Editing the system'
                : system.own
                  ? 'Its own variables'
                  : 'Design system'}
            </small>
          </span>
        </button>
        <button
          type="button"
          className="fz-ib"
          aria-label="Design system options"
          data-tip="Import and export"
          onClick={(e) =>
            openMenu(
              e.currentTarget,
              [
                ...(onUpdatePages
                  ? [
                      {
                        label: 'Save and update all pages',
                        sub: 'Every page this system feeds, as a new version',
                        v: 'pages',
                        icon: 'rotate-cw',
                      },
                      { sep: true },
                    ]
                  : []),
                ...(system.own && canCreate
                  ? [
                      {
                        label: 'Share as a design system…',
                        sub: 'Its own file on the canvas, for other pages too',
                        v: 'share',
                        icon: 'palette',
                      },
                    ]
                  : []),
                ...(onMakeVariables
                  ? [
                      {
                        label: 'Make variables',
                        sub: 'The page’s other colours and fonts',
                        v: 'make',
                        icon: 'variable',
                      },
                    ]
                  : []),
                ...(system.own ? [{ sep: true }] : []),
                {
                  label: system.own
                    ? 'Import a design system…'
                    : 'Import into this system…',
                  v: 'import',
                  icon: 'upload',
                },
                { sep: true },
                { h: 'Export' },
                {
                  label: 'Everything (.zip)',
                  sub: 'Tokens, components, style guide',
                  v: 'zip',
                  icon: 'download',
                },
                {
                  label: 'Design Tokens (.json)',
                  sub: 'W3C format, for other tools',
                  v: 'json',
                  icon: 'code',
                },
                { label: 'CSS variables (.css)', v: 'css', icon: 'code' },
                { label: 'Copy CSS variables', v: 'copy', icon: 'copy' },
              ],
              (v) =>
                v === 'pages'
                  ? onUpdatePages()
                  : v === 'share'
                    ? onCreate('extract')
                    : v === 'make'
                      ? onMakeVariables()
                      : v === 'import'
                        ? onImport()
                        : onExport(v),
            )
          }
        >
          <Icon name="dots" />
        </button>
      </header>
      {looks && <TryLooks looks={looks} />}
      {outdated && (
        <button type="button" className="dz-update" onClick={onUpdate}>
          <Icon name="rotate-cw" />
          <span>
            <b>{adopted ? 'Design system updated' : `Use ${system.name}`}</b>
            <small>
              {adopted
                ? 'Update this page’s tokens'
                : 'Bring its tokens into this page'}
            </small>
          </span>
        </button>
      )}
      {stale.some((s) => !s.gone) && (
        <button
          type="button"
          className="dz-update"
          onClick={onUpdateComponents}
        >
          <Icon name="rotate-cw" />
          <span>
            <b>Components updated</b>
            <small>
              {stale
                .filter((s) => !s.gone)
                .map((s) => s.name)
                .slice(0, 3)
                .join(', ')}
              {' · update '}
              {stale.filter((s) => !s.gone).reduce((n, s) => n + s.count, 0) ===
              1
                ? 'its instance'
                : 'their instances'}
            </small>
          </span>
        </button>
      )}
      {libraries && <LibraryUpdates libraries={libraries} />}
      {!tokens.length && !components.length && (
        <p className="dz-assets-note">
          {isSystem
            ? 'No tokens yet. Import some, or set colours in the Page panel.'
            : `${system.name} has no tokens yet. Open it to add colours and type.`}
        </p>
      )}
      <input
        className="fz-search dz-assets-q"
        placeholder="Search assets"
        value={q}
        aria-label="Search assets"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      {children}
      {none && !components.some((c) => match(c.name)) && (
        <p className="dz-assets-note">Nothing matches “{q.trim()}”.</p>
      )}
      {components.some((c) => match(c.name)) && (
        <section className="dz-asec">
          <h3>Components</h3>
          <div className="dz-comps">
            {components
              .filter((c) => match(c.name))
              .map((c) => (
                <div key={c.key} className="dz-comp">
                  <button
                    type="button"
                    className="dz-comp-b"
                    onPointerDown={(e) =>
                      onDragItem?.(
                        e,
                        { label: c.name },
                        (place) => place && onInsertComponent?.(c, place),
                      )
                    }
                    data-tip={
                      isSystem
                        ? `${c.name} · click to select its main`
                        : `${c.name} · click to add one, double-click to edit its main`
                    }
                    onClick={(e) => {
                      clearTimeout(clickWait.current);
                      if (e.detail > 1) return;
                      clickWait.current = setTimeout(
                        () => onInsertComponent?.(c),
                        260,
                      );
                    }}
                    onDoubleClick={() => {
                      clearTimeout(clickWait.current);
                      onOpenMain?.(c);
                    }}
                  >
                    <ComponentPreview
                      c={c}
                      tokens={tokensForPreview}
                      fonts={fontsForPreview}
                      workspaceId={workspaceId}
                    />
                    <span>
                      {/* (One brought in from a library is marked as its tiles are.) */}
                      <Icon name={c.from ? 'book' : 'component'} />
                      {c.name}
                      {c.variants?.length > 0 && (
                        <small className="dz-comp-n">
                          {c.variants.length + 1}
                        </small>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="dz-chip-m dz-comp-m"
                    aria-label={`${c.name} options`}
                    onClick={(e) =>
                      openMenu(
                        e.currentTarget,
                        [
                          ...(isSystem
                            ? []
                            : [
                                {
                                  label: 'Add to the page',
                                  v: 'add',
                                  icon: 'plus',
                                },
                              ]),
                          {
                            label: isSystem
                              ? 'Select its main'
                              : 'Edit main component',
                            v: 'main',
                            icon: 'component',
                          },
                        ],
                        (v) =>
                          v === 'add'
                            ? onInsertComponent?.(c)
                            : onOpenMain?.(c),
                      )
                    }
                  >
                    <Icon name="dots" />
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}
      {libraries && (
        <LibraryComponents
          libraries={libraries}
          match={match}
          isSystem={isSystem}
          onDragItem={onDragItem}
          workspaceId={workspaceId}
        />
      )}
      {libraries && (
        <LibraryList
          libraries={libraries}
          q={q}
          match={match}
          folded={folded.has('Libraries')}
          onFold={() => fold('Libraries')}
        />
      )}
      {(groups.Colours.some((t) => match(t.name)) ||
        (tokenApi && !q.trim())) && (
        <section
          className={'dz-asec' + (folded.has('Colours') ? ' is-folded' : '')}
        >
          <GroupHead
            title="Colours"
            count={groups.Colours.length}
            folded={folded.has('Colours')}
            onFold={() => fold('Colours')}
            onAdd={tokenApi ? () => startName(tokenApi.add('color')) : null}
            addTip="Add a colour"
            extra={
              tokenApi?.meta && (
                <button
                  type="button"
                  className={'dz-ghead-b' + (dark ? ' is-on' : '')}
                  aria-pressed={dark}
                  data-tip={
                    dark
                      ? 'Dark mode: each colour’s value when the screen is dark'
                      : 'Add dark mode: a value for each colour when the screen is dark'
                  }
                  onClick={() => setDarkOn(!darkOn || hasDark)}
                >
                  <Icon name="moon" />
                </button>
              )
            }
          />
          {!folded.has('Colours') && (
            <div className="dz-vtable">
              {dark && (
                <div className="dz-vrow is-head has-dark" aria-hidden="true">
                  <span>Name</span>
                  <span className="dz-vcol">Light</span>
                  <span className="dz-vcol">Dark</span>
                  <span />
                </div>
              )}
              {groups.Colours.filter((t) => match(t.name)).map((t, i, all) => {
                const g = colourGroup(
                  t.name,
                  groups.Colours.map((x) => x.name),
                );
                const prev = i
                  ? colourGroup(
                      all[i - 1].name,
                      groups.Colours.map((x) => x.name),
                    )
                  : null;
                return (
                  <div key={t.name}>
                    {g && g !== prev && <h4 className="dz-vsub">{g}</h4>}
                    <ColourRow
                      t={t}
                      label={
                        g
                          ? short(t).replace(new RegExp(`^${g}-`), '')
                          : short(t)
                      }
                      dark={dark}
                      selected={selected}
                      naming={naming === t.name}
                      describing={describing === t.name}
                      onApply={(as) => onApply(t, as)}
                      onEdit={(at, which) =>
                        setEditing({ token: t, at, dark: which === 'dark' })
                      }
                      onRename={(typed) => {
                        setNaming(null);
                        if (typed != null) tokenApi?.rename(t.name, typed);
                      }}
                      onDescribe={(text) => {
                        setDescribing(null);
                        if (text != null) tokenApi?.describe(t.name, text);
                      }}
                      canEdit={!!onSetToken}
                      onStartName={tokenApi ? () => setNaming(t.name) : null}
                      menu={(at) =>
                        openMenu(
                          at,
                          [
                            {
                              label: 'Apply as fill',
                              v: 'fill',
                              disabled: !selected,
                            },
                            {
                              label: 'Apply as text colour',
                              v: 'text',
                              disabled: !selected,
                            },
                            {
                              label: 'Apply as stroke',
                              v: 'stroke',
                              disabled: !selected,
                            },
                            { sep: true },
                            ...(onSetToken
                              ? [{ label: 'Change colour…', v: 'edit' }]
                              : [
                                  {
                                    label: 'Change it in the system',
                                    v: 'open',
                                    disabled: !onOpenSystem,
                                  },
                                ]),
                            ...(tokenApi?.meta
                              ? [
                                  {
                                    label: t.dark
                                      ? 'Change dark colour…'
                                      : 'Add a dark colour…',
                                    v: 'dark',
                                    icon: 'moon',
                                  },
                                ]
                              : []),
                            ...(tokenApi
                              ? [
                                  {
                                    label: 'Rename',
                                    v: 'rename',
                                    icon: 'pencil',
                                  },
                                  ...(tokenApi.meta
                                    ? [
                                        {
                                          label: t.description
                                            ? 'Edit description'
                                            : 'Add a description',
                                          v: 'describe',
                                        },
                                      ]
                                    : []),
                                ]
                              : []),
                            {
                              label: 'Copy variable',
                              v: 'copy',
                              sub: `var(${t.name})`,
                            },
                            ...(tokenApi
                              ? [
                                  { sep: true },
                                  {
                                    label: 'Delete',
                                    v: 'delete',
                                    icon: 'trash',
                                    danger: true,
                                  },
                                ]
                              : []),
                          ],
                          (v) => {
                            if (v === 'open') onOpenSystem?.();
                            else if (v === 'edit') setEditing({ token: t, at });
                            else if (v === 'dark') {
                              setDarkOn(true);
                              setEditing({ token: t, at, dark: true });
                            } else if (v === 'rename') setNaming(t.name);
                            else if (v === 'describe') setDescribing(t.name);
                            else if (v === 'delete')
                              askDelete([t.name], name(t), t.value);
                            else if (v === 'copy')
                              navigator.clipboard
                                ?.writeText(`var(${t.name})`)
                                .catch(() => {});
                            else onApply(t, v);
                          },
                        )
                      }
                    />
                  </div>
                );
              })}
              {!groups.Colours.length && (
                <p className="dz-assets-note">
                  No colours yet. Add one with +.
                </p>
              )}
            </div>
          )}
        </section>
      )}
      {(texts.some((s) => match(s.name)) || (tokenApi?.meta && !q.trim())) && (
        <section
          className={'dz-asec' + (folded.has('Text') ? ' is-folded' : '')}
        >
          <GroupHead
            title="Text styles"
            count={texts.length}
            folded={folded.has('Text')}
            onFold={() => fold('Text')}
            onAdd={
              tokenApi?.meta
                ? () => startName(tokenApi.addStyle(), 'style')
                : null
            }
            addTip="Add a text style"
          />
          {!folded.has('Text') &&
            texts
              .filter((s) => match(s.name))
              .map((s) => {
                const p = s.parts;
                const v = (k) => p[k] && `var(${p[k].name}, ${p[k].value})`;
                if (naming === 'style:' + s.name)
                  return (
                    <NameInput
                      key={s.name}
                      value={s.name}
                      label="Text style name"
                      onDone={(typed) => {
                        setNaming(null);
                        if (typed != null) tokenApi?.renameStyle(s.name, typed);
                      }}
                    />
                  );
                return (
                  <div key={s.name} className="dz-tstyle-w">
                    <button
                      type="button"
                      className="dz-tstyle"
                      disabled={!selected}
                      data-tip={
                        selected
                          ? `Apply ${styleLabel(s.name)}`
                          : 'Select a layer to apply it'
                      }
                      onClick={() => onApplyText(s)}
                    >
                      <span
                        className="dz-aa"
                        style={{
                          fontFamily: v('family'),
                          fontWeight: v('weight'),
                        }}
                      >
                        Aa
                      </span>
                      <span>
                        <b>{styleLabel(s.name)}</b>
                        <small>
                          {[
                            p.size?.value,
                            p['line-height']?.value,
                            p.weight?.value,
                          ]
                            .filter(Boolean)
                            .join(' / ')}
                        </small>
                      </span>
                    </button>
                    {tokenApi?.meta && (
                      <button
                        type="button"
                        className="dz-chip-m"
                        aria-label={`${styleLabel(s.name)} options`}
                        onClick={(e) =>
                          openMenu(
                            e.currentTarget,
                            [
                              {
                                label: 'Apply',
                                v: 'apply',
                                disabled: !selected,
                              },
                              { label: 'Rename', v: 'rename', icon: 'pencil' },
                              { sep: true },
                              {
                                label: 'Delete',
                                v: 'delete',
                                icon: 'trash',
                                danger: true,
                              },
                            ],
                            (k) =>
                              k === 'apply'
                                ? onApplyText(s)
                                : k === 'rename'
                                  ? setNaming('style:' + s.name)
                                  : askDelete(
                                      tokenApi.styleNames(s.name),
                                      `the ${styleLabel(s.name)} text style`,
                                      '',
                                    ),
                          )
                        }
                      >
                        <Icon name="dots" />
                      </button>
                    )}
                  </div>
                );
              })}
        </section>
      )}
      {['Typography', 'Spacing', 'Radius', 'Effects', 'Other'].map((g) =>
        groups[g].some((t) => match(t.name)) ||
        (tokenApi && !q.trim() && g !== 'Other') ? (
          <section
            key={g}
            className={'dz-asec' + (folded.has(g) ? ' is-folded' : '')}
          >
            <GroupHead
              title={GROUP_TITLE[g]}
              count={groups[g].length}
              folded={folded.has(g)}
              onFold={() => fold(g)}
              onAdd={tokenApi ? () => startName(tokenApi.add(ADD_TO[g])) : null}
              addTip={`Add ${g === 'Typography' ? 'a font' : g === 'Effects' ? 'a shadow' : g === 'Other' ? 'a variable' : `a ${g.toLowerCase()} value`}`}
            />
            {!folded.has(g) &&
              groups[g]
                .filter((t) => match(t.name))
                .map((t) => (
                  <TokenRow
                    key={t.name}
                    token={t}
                    naming={naming === t.name}
                    describing={describing === t.name}
                    onRename={(typed) => {
                      setNaming(null);
                      if (typed != null) tokenApi?.rename(t.name, typed);
                    }}
                    onDescribe={(text) => {
                      setDescribing(null);
                      if (text != null) tokenApi?.describe(t.name, text);
                    }}
                    onChange={
                      onSetToken ? (val) => onSetToken(t.name, val) : null
                    }
                    menu={
                      tokenApi
                        ? (at) =>
                            openMenu(
                              at,
                              [
                                {
                                  label: 'Rename',
                                  v: 'rename',
                                  icon: 'pencil',
                                },
                                ...(tokenApi.meta
                                  ? [
                                      {
                                        label: t.description
                                          ? 'Edit description'
                                          : 'Add a description',
                                        v: 'describe',
                                      },
                                    ]
                                  : []),
                                {
                                  label: 'Copy variable',
                                  v: 'copy',
                                  sub: `var(${t.name})`,
                                },
                                { sep: true },
                                {
                                  label: 'Delete',
                                  v: 'delete',
                                  icon: 'trash',
                                  danger: true,
                                },
                              ],
                              (v) =>
                                v === 'rename'
                                  ? setNaming(t.name)
                                  : v === 'describe'
                                    ? setDescribing(t.name)
                                    : v === 'copy'
                                      ? navigator.clipboard
                                          ?.writeText(`var(${t.name})`)
                                          .catch(() => {})
                                      : askDelete([t.name], name(t), t.value),
                            )
                        : null
                    }
                  />
                ))}
            {!folded.has(g) && !groups[g].length && (
              <p className="dz-assets-note">None yet. Add one with +.</p>
            )}
          </section>
        ) : null,
      )}
      {editing && (onSetToken || tokenApi) && (
        <PaintPopover
          anchor={editing.at}
          title={
            editing.dark ? `${name(editing.token)} · dark` : name(editing.token)
          }
          paint={{
            type: 'solid',
            color: editing.dark
              ? tokens.find((t) => t.name === editing.token.name)?.dark ||
                tokens.find((t) => t.name === editing.token.name)?.value ||
                editing.token.value
              : tokens.find((t) => t.name === editing.token.name)?.value ||
                editing.token.value,
          }}
          kinds={['solid']}
          vars={vars}
          onChange={(p, o) =>
            p?.type === 'solid' &&
            (editing.dark
              ? tokenApi?.dark(editing.token.name, p.color, {
                  merge: o?.merge && 'dark:' + editing.token.name,
                })
              : onSetToken?.(editing.token.name, p.color, o))
          }
          onClose={() => setEditing(null)}
        />
      )}
      {delNode}
    </div>
  );
}

/* Libraries (libraries.js, reactLibraries.js), as a site's Assets and a
   React app's show them: `libraries` is { list (null while it's read),
   using, files, changes, colours (those whose colours and type it took),
   here ('site' or 'app'), onUse(lib, on), onInsert(lib, main, place),
   onUpdate(lib, o), onTokens(lib) }. */

/** What the libraries in use have changed, each a button to take it. */
function LibraryUpdates({ libraries }) {
  const here = libraries.here || 'site';
  return [...libraries.changes]
    .filter(([, c]) => c.count > 0)
    .map(([node, c]) => {
      const lib = {
        node,
        name:
          libraries.list?.find((l) => l.node === node)?.name ||
          libraries.files?.get(node)?.name ||
          'A library',
      };
      const vars = c.tokens.changed.length + c.tokens.added.length;
      const mine = c.tokens.mine.length;
      const words = [
        ...c.mains.filter((m) => m.changed).map((m) => m.name),
        ...(vars ? [vars === 1 ? '1 variable' : `${vars} variables`] : []),
      ];
      return (
        <div key={node} className="dz-lib-up">
          <button
            type="button"
            className="dz-update"
            onClick={() => libraries.onUpdate(lib)}
          >
            <Icon name="rotate-cw" />
            <span>
              <b>
                {words.length
                  ? `${lib.name} updated`
                  : `${lib.name} changed what you changed`}
              </b>
              <small>
                {words.length
                  ? `${words.slice(0, 3).join(', ')}${words.length > 3 ? ` and ${words.length - 3} more` : ''} · update this ${here}`
                  : `${mine === 1 ? '1 value' : `${mine} values`} · keep yours`}
              </small>
            </span>
          </button>
          {mine > 0 && (
            <button
              type="button"
              className="dz-lib-also"
              onClick={() => libraries.onUpdate(lib, { replaceMine: true })}
            >
              {words.length
                ? `Update, and take theirs for ${mine === 1 ? 'the value' : `the ${mine} values`} changed here`
                : `Take theirs instead`}
            </button>
          )}
        </div>
      );
    });
}

/** The components of each library in use, to click or drag in. */
function LibraryComponents({
  libraries,
  match,
  isSystem = false,
  onDragItem = null,
  workspaceId = null,
}) {
  const files = libraries.files;
  const on = useMemo(
    () =>
      (libraries.list || []).filter((l) => libraries.using.includes(l.node)),
    [libraries.list, libraries.using],
  );
  // Each with what its previews show it with.
  const libs = useMemo(
    () =>
      on.map((lib) => {
        const text = files?.get(lib.node)?.text;
        return {
          lib,
          comps: text ? mainsOf(text) : null,
          tokens: text ? tokensOf(text) : [],
          fonts: text ? fontLinks(text) : [],
        };
      }),
    [on, files],
  );
  return libs.map(
    ({ lib, comps, tokens, fonts }) =>
      comps?.some((c) => match(c.name)) && (
        <section key={lib.node} className="dz-asec">
          <h3>From {lib.name}</h3>
          <div className="dz-comps">
            {comps
              .filter((c) => match(c.name))
              .map((c) => (
                <div key={c.key} className="dz-comp">
                  <button
                    type="button"
                    className="dz-comp-b"
                    onPointerDown={(e) =>
                      onDragItem?.(
                        e,
                        { label: c.name },
                        (place) => place && libraries.onInsert(lib, c, place),
                      )
                    }
                    data-tip={c.name}
                    aria-label={
                      isSystem
                        ? `Add ${c.name} from ${lib.name} to this system`
                        : `Add ${c.name} from ${lib.name} to the page`
                    }
                    onClick={() => libraries.onInsert(lib, c)}
                  >
                    <ComponentPreview
                      c={c}
                      tokens={tokens}
                      fonts={fonts}
                      workspaceId={workspaceId}
                    />
                    <span>
                      <Icon name="book" />
                      {c.name}
                    </span>
                  </button>
                </div>
              ))}
          </div>
        </section>
      ),
  );
}

/** The workspace's other design systems, each with its switch. */
function LibraryList({ libraries, q, match, folded, onFold }) {
  const here = libraries.here || 'site';
  if (q.trim() && !(libraries.list || []).some((l) => match(l.name)))
    return null;
  return (
    <section className={'dz-asec' + (folded ? ' is-folded' : '')}>
      <GroupHead
        title="Libraries"
        count={libraries.list?.length || 0}
        folded={folded}
        onFold={onFold}
      />
      {!folded && (
        <div className="dz-libs">
          {libraries.list === null ? (
            [0, 1].map((i) => (
              <div key={i} className="dz-lib" aria-hidden="true">
                <div className="dz-lib-row">
                  <span className="dz-lib-sw">
                    <span className="lv-sk" />
                  </span>
                  <span className="dz-lib-t">
                    <span className="lv-sk" />
                    <span className="lv-sk" style={{ width: '45%' }} />
                  </span>
                </div>
              </div>
            ))
          ) : !libraries.list.length ? (
            <p className="dz-assets-note">
              No other design systems in this workspace yet. Another site’s
              shows here, to use its components and colours in this {here}.
            </p>
          ) : (
            libraries.list
              .filter((l) => match(l.name))
              .map((l) => (
                <LibraryItem
                  key={l.node}
                  lib={l}
                  here={here}
                  file={libraries.files?.get(l.node)}
                  on={libraries.using.includes(l.node)}
                  changes={libraries.changes.get(l.node)}
                  colours={libraries.colours?.has(l.node)}
                  onUse={libraries.onUse}
                  onTokens={libraries.onTokens}
                />
              ))
          )}
        </div>
      )}
    </section>
  );
}

/** A React app's libraries (ReactEditor.jsx, reactLibraries.js): the
    components of those it uses, to click or drag onto the page, what
    they've changed, and the switch for each. */
function AppLibraries({ libraries, onDragItem, workspaceId }) {
  const [q, setQ] = useState('');
  const [folded, setFolded] = useState(false);
  const match = (s) =>
    !q.trim() || String(s).toLowerCase().includes(q.trim().toLowerCase());
  return (
    <div className="dz-assets">
      <LibraryUpdates libraries={libraries} />
      <input
        className="fz-search dz-assets-q"
        placeholder="Search libraries"
        value={q}
        aria-label="Search libraries"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <LibraryComponents
        libraries={libraries}
        match={match}
        onDragItem={onDragItem}
        workspaceId={workspaceId}
      />
      <LibraryList
        libraries={libraries}
        q={q}
        match={match}
        folded={folded}
        onFold={() => setFolded(!folded)}
      />
      <p className="dz-assets-note">
        A component you add from a library becomes one of this app’s, in
        src/components/, and its library offers an update here when it changes
        there.
      </p>
    </div>
  );
}

/** A library in Assets: its colours, its name, where it is and what it
    holds, and the switch that uses it in this site (or app); once it's on,
    its colours and type to use here too. */
function LibraryItem({
  lib,
  here = 'site',
  file,
  on,
  changes,
  colours,
  onUse,
  onTokens,
}) {
  const text = file?.text;
  const info = useMemo(() => {
    if (!text) return null;
    const swatches = tokensOf(text)
      .filter((t) => t.type === 'color' && !/^var\(/.test(t.value))
      .slice(0, 4);
    return {
      swatches,
      comps: componentsOf(text).length,
      tokens: tokensOf(text).length,
    };
  }, [text]);
  // (Its canvas, when it isn't named as the site is.)
  const where = lib.here
    ? 'This canvas'
    : lib.canvasName !== lib.name
      ? lib.canvasName
      : '';
  const holds = !info
    ? ''
    : info.comps
      ? info.comps === 1
        ? '1 component'
        : `${info.comps} components`
      : info.tokens
        ? 'Colours and type'
        : '';
  return (
    <div className={'dz-lib' + (on ? ' is-on' : '')}>
      <div className="dz-lib-row">
        <span className="dz-lib-sw" aria-hidden="true">
          {info ? (
            info.swatches.map((t) => (
              <i key={t.name} style={{ background: t.value }} />
            ))
          ) : file === undefined ? (
            <span className="lv-sk" />
          ) : null}
        </span>
        <span className="dz-lib-t">
          <b>{lib.name}</b>
          {changes?.count ? (
            <small className="is-new">
              {changes.count === 1 ? '1 update' : `${changes.count} updates`}
            </small>
          ) : (
            <small>{[where, holds].filter(Boolean).join(' · ')}</small>
          )}
        </span>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={on}
          aria-label={`Use ${lib.name} in this ${here}`}
          onClick={() => onUse(lib, !on)}
        />
      </div>
      {on && text && (
        <div className="dz-lib-acts">
          {colours ? (
            <span className="dz-lib-in">
              Its colours and type are in use here
            </span>
          ) : info?.tokens ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onTokens(lib)}
            >
              <Icon name="palette" />
              Use its colours and type
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}

// Where Assets come from: the page's design system, the files on its
// canvas, or the account's library.
const VIEWS = [
  ['system', 'System', 'The design system: its colours, type and components'],
  ['canvas', 'Canvas', 'The pictures and videos on this canvas'],
  [
    'library',
    'Library',
    'The pictures and videos in your library, from every canvas',
  ],
];
/** The Design tab's Assets: the design system's (DesignAssets above), or
    the pictures and videos on this canvas or in the library (`media`: {
    canvas, library, replacing, onPick(file, its tile) }), each browsed on
    its own. */
export default function DesignAssets({ media, ...props }) {
  const [view, setView] = useState('system');
  return (
    <>
      {media && (
        <div className="dz-subtabs" role="tablist" aria-label="Assets from">
          {VIEWS.map(([v, label, tip]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              data-tip={tip}
              onClick={() => setView(v)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {view === 'system' || !media ? (
        <SystemAssets {...props} />
      ) : (
        <MediaAssets
          key={view}
          list={media[view] || []}
          where={view}
          replacing={media.replacing}
          onPick={media.onPick}
          onDragItem={media.onDragItem}
          onPut={media.onPut}
        />
      )}
    </>
  );
}

/** A React app's Assets: the pictures and videos on this canvas or in the
    library, as a page's (its colours and type are its design system's,
    opened from Built from), and with `libraries` (AppLibraries) other
    sites' design systems under System, first when it uses one. */
export function MediaPanel({ media, libraries = null, workspaceId = null }) {
  const [view, setView] = useState(() =>
    libraries?.using.length || libraries?.taken?.length ? 'system' : 'canvas',
  );
  return (
    <>
      <div className="dz-subtabs" role="tablist" aria-label="Assets from">
        {VIEWS.filter(([v]) => v !== 'system' || libraries).map(
          ([v, label, tip]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              data-tip={
                v === 'system'
                  ? 'Components, colours and type from your other sites’ design systems'
                  : tip
              }
              onClick={() => setView(v)}
            >
              {label}
            </button>
          ),
        )}
      </div>
      {view === 'system' && libraries ? (
        <AppLibraries
          libraries={libraries}
          onDragItem={media.onDragItem}
          workspaceId={workspaceId}
        />
      ) : (
        <MediaAssets
          key={view}
          list={media[view === 'system' ? 'canvas' : view] || []}
          where={view === 'system' ? 'canvas' : view}
          replacing={media.replacing}
          onPick={media.onPick}
          onDragItem={media.onDragItem}
          onPut={media.onPut}
        />
      )}
    </>
  );
}

// Pictures a view lists at most (the newest), each loaded as it scrolls in.
const MAX_MEDIA = 300;
/** The pictures and videos on this canvas or in the library, newest
    first, to add to the page or put in the selected image's place; a
    video plays on its own, or behind a frame's content (DesignEditor.jsx
    pickVideo). */
function MediaAssets({
  list,
  where,
  replacing,
  onPick,
  onDragItem = null,
  onPut = null,
}) {
  const [q, setQ] = useState('');
  const images = useMemo(
    () =>
      list
        .filter(
          (a) =>
            (a.kind === 'image' || a.kind === 'video') &&
            !a.archived &&
            (a.thumb || a.png || a.url),
        )
        .sort((a, b) =>
          String(b.created_at || '').localeCompare(String(a.created_at || '')),
        ),
    [list],
  );
  const videos = images.filter((a) => a.kind === 'video').length;
  const shown = images
    .filter(
      (a) =>
        !q.trim() ||
        `${a.name || ''} ${a.prompt || ''}`
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .slice(0, MAX_MEDIA);
  return (
    <div className="dz-assets">
      <input
        className="fz-search dz-assets-q"
        placeholder={
          where === 'canvas' ? 'Search this canvas' : 'Search your library'
        }
        value={q}
        aria-label="Search pictures and videos"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      {!images.length ? (
        <div className="dz-assets-empty">
          <Icon name="image" />
          <b>
            {where === 'canvas'
              ? 'No pictures or videos on this canvas'
              : 'Your library has no pictures or videos yet'}
          </b>
          <p>
            {where === 'canvas'
              ? 'Images and videos made or added on this canvas show here, to use on the page.'
              : 'Images and videos you make or upload show here, from every canvas.'}
          </p>
        </div>
      ) : !shown.length ? (
        <p className="dz-assets-note">Nothing matches “{q.trim()}”.</p>
      ) : (
        <>
          <small className="dz-media-n">
            {[
              images.length - videos &&
                (images.length - videos === 1
                  ? '1 picture'
                  : `${images.length - videos} pictures`),
              videos && (videos === 1 ? '1 video' : `${videos} videos`),
            ]
              .filter(Boolean)
              .join(', ')}
            {shown.length === MAX_MEDIA && images.length > MAX_MEDIA
              ? ` · the newest ${MAX_MEDIA}, search for others`
              : ''}
            {' · '}
            {replacing
              ? 'click one to put it in the selected image'
              : 'click one to add it to the page, or drag it there'}
          </small>
          <div className="dz-media">
            {shown.map((a) => {
              const video = a.kind === 'video';
              const does = video
                ? 'Add to the page'
                : replacing
                  ? 'Put in the selected image'
                  : 'Add to the page';
              return (
                <button
                  key={a.id}
                  type="button"
                  className={video ? 'is-video' : undefined}
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={(e) =>
                    onDragItem?.(
                      e,
                      {
                        label: a.name || 'Picture',
                        thumb: a.thumb || a.png || (video ? null : a.url),
                        replace: [video ? 'video' : 'img'],
                      },
                      (place, over) => onPut?.(a, place, over),
                    )
                  }
                  data-tip={`${does} · ${a.prompt || a.name}`.slice(0, 160)}
                  aria-label={`${does}: ${a.name}`}
                  onClick={(e) => onPick(a, e.currentTarget)}
                >
                  {video && !a.thumb ? (
                    <video src={a.url} muted playsInline preload="metadata" />
                  ) : (
                    <img
                      src={a.thumb || a.png || a.url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                  {video && <Icon name="play" className="i dz-media-play" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** A group's header: its name and count, folding, and + to add to it. */
function GroupHead({ title, count, folded, onFold, onAdd, addTip, extra }) {
  return (
    <header className="dz-ghead">
      <button
        type="button"
        className="dz-ghead-t"
        aria-expanded={!folded}
        onClick={onFold}
      >
        <Icon name={folded ? 'chev-r' : 'chev-d'} />
        <h3>{title}</h3>
        {count > 0 && <small>{count}</small>}
      </button>
      {extra}
      {onAdd && (
        <button
          type="button"
          className="dz-ghead-b"
          aria-label={addTip}
          data-tip={addTip}
          onClick={onAdd}
        >
          <Icon name="plus" />
        </button>
      )}
    </header>
  );
}

/** A name or description typed in place: Enter or leaving keeps it (null
    for Esc). */
function NameInput({ value, label, onDone, className = '' }) {
  const done = useRef(false);
  const finish = (v) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      className={'dz-vname-in ' + className}
      autoFocus
      defaultValue={value}
      aria-label={label}
      spellCheck={false}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value);
        if (e.key === 'Escape') finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

/** A colour variable: its swatch (applied to the selection, or changed),
    its name and description, its dark value, and its options. */
function ColourRow({
  t,
  label,
  dark,
  selected,
  naming,
  describing,
  onApply,
  onEdit,
  onRename,
  onDescribe,
  onStartName,
  canEdit,
  menu,
}) {
  const at = (e) => e.currentTarget.closest('.dz-vrow').getBoundingClientRect();
  return (
    <div
      className={'dz-vrow' + (dark ? ' has-dark' : '')}
      onContextMenu={(e) => (
        e.preventDefault(),
        menu({ x: e.clientX, y: e.clientY })
      )}
    >
      <button
        type="button"
        className="dz-vsw"
        style={{ '--c': t.value }}
        aria-label={selected ? `Apply ${t.name}` : `Change ${t.name}`}
        data-tip={`${t.name} · ${t.value}${selected ? ' · click to apply' : canEdit ? ' · click to change' : ''}`}
        onClick={(e) => (selected ? onApply() : canEdit && onEdit(at(e)))}
      />
      {naming ? (
        <NameInput value={label} label="Colour name" onDone={onRename} />
      ) : describing ? (
        <NameInput
          value={t.description || ''}
          label="Description"
          className="is-desc"
          onDone={onDescribe}
        />
      ) : (
        <button
          type="button"
          className="dz-vname"
          onClick={(e) => (selected ? onApply() : canEdit && onEdit(at(e)))}
          onDoubleClick={onStartName || undefined}
          data-tip={t.description ? `${t.name} · ${t.description}` : t.name}
        >
          <span>{label}</span>
          {t.description && <small>{t.description}</small>}
        </button>
      )}
      {dark && (
        <>
          <span className="dz-vcol dz-vval">
            {(colorOf(t.value) ? '#' + hex6(t.value) : t.value).slice(0, 9)}
          </span>
          <button
            type="button"
            className={'dz-vsw is-dark' + (t.dark ? '' : ' is-same')}
            style={{ '--c': t.dark || t.value }}
            aria-label={`${t.name} in dark mode`}
            data-tip={
              t.dark
                ? `Dark: ${t.dark}`
                : 'Same as light · click to give it a dark value'
            }
            onClick={(e) => onEdit(at(e), 'dark')}
          />
        </>
      )}
      <button
        type="button"
        className="dz-chip-m"
        aria-label={`${t.name.replace(/^--/, '')} options`}
        onClick={(e) => menu(e.currentTarget.getBoundingClientRect())}
      >
        <Icon name="dots" />
      </button>
    </div>
  );
}
const hex6 = (v) => {
  const c = colorOf(v);
  if (!c) return v;
  const h = (n) => Math.round(n).toString(16).padStart(2, '0');
  return (h(c.r) + h(c.g) + h(c.b)).toUpperCase();
};

/** A token's name and value, the value typed in place, its name and
    description changed in place, and its options. */
function TokenRow({
  token,
  onChange,
  naming,
  describing,
  onRename,
  onDescribe,
  menu,
}) {
  if (naming)
    return (
      <NameInput
        value={token.name.replace(/^--/, '')}
        label="Variable name"
        onDone={onRename}
      />
    );
  if (describing)
    return (
      <NameInput
        value={token.description || ''}
        label="Description"
        className="is-desc"
        onDone={onDescribe}
      />
    );
  return (
    <div
      className={'dz-token-w' + (menu ? ' has-menu' : '')}
      onContextMenu={
        menu
          ? (e) => (e.preventDefault(), menu({ x: e.clientX, y: e.clientY }))
          : undefined
      }
    >
      <TokenValue token={token} onChange={onChange} />
      {menu && (
        <button
          type="button"
          className="dz-chip-m"
          aria-label={`${token.name.replace(/^--/, '')} options`}
          onClick={(e) => menu(e.currentTarget.getBoundingClientRect())}
        >
          <Icon name="dots" />
        </button>
      )}
    </div>
  );
}
function TokenValue({ token, onChange }) {
  const [text, setState] = useState(null);
  // What's typed, read once: Enter (then the blur it causes) commits once,
  // Esc commits nothing.
  const live = useRef(null);
  const setText = (t) => {
    live.current = t;
    setState(t);
  };
  const commit = () => {
    const t = live.current?.trim();
    setText(null);
    if (t && t !== token.value && onChange) onChange(t);
  };
  const colour = token.type === 'color' && colorOf(token.value);
  // A font stack, a shadow or anything long gets a line of its own, a
  // font set in itself.
  const font = token.type === 'fontFamily';
  const wide =
    font ||
    token.type === 'shadow' ||
    (!colour && String(token.value).length > 14);
  return (
    <label
      className={'dz-token' + (wide ? ' wide' : '')}
      data-tip={
        token.description ? `${token.name} · ${token.description}` : token.name
      }
    >
      <span>
        {token.name.replace(/^--/, '')}
        {token.description && <small>{token.description}</small>}
      </span>
      {colour && <i style={{ background: token.value }} />}
      <input
        style={font && text == null ? { fontFamily: token.value } : undefined}
        value={text ?? token.value}
        readOnly={!onChange}
        spellCheck={false}
        aria-label={token.name}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.target.blur();
          if (e.key === 'Escape') {
            setText(null);
            e.target.blur();
          }
        }}
      />
    </label>
  );
}

/** A component as it looks: its own page at a desktop width (so its
    media queries read it as one), without scripts, scaled to fit the tile
    and centred on it, its pictures shown from the workspace's library. */
const PREVIEW_W = 1280;
function ComponentPreview({ c, tokens, fonts, workspaceId = null }) {
  const page = useMemo(
    () => componentPage(c, tokens, fonts),
    [c, tokens, fonts],
  );
  const { html, ready } = usePageLinks(page, workspaceId);
  const box = useRef(null);
  const [fit, setFit] = useState(null);
  // Read once it's drawn: the frame is same-origin but runs no scripts.
  const measure = (e) => {
    const el = e.currentTarget.contentDocument?.body?.firstElementChild;
    const tile = box.current;
    if (!el || !tile) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const s = Math.min(
      1,
      (tile.clientWidth - 12) / r.width,
      (tile.clientHeight - 12) / r.height,
    );
    setFit({
      s,
      x: tile.clientWidth / 2 - (r.left + r.width / 2) * s,
      y: tile.clientHeight / 2 - (r.top + r.height / 2) * s,
    });
  };
  return (
    <span className="dz-comp-pv" ref={box} aria-hidden="true">
      <iframe
        title={c.name}
        // (Once its pictures have links: before, they'd only fail.)
        srcDoc={ready ? html : ''}
        sandbox="allow-same-origin"
        loading="lazy"
        tabIndex={-1}
        onLoad={measure}
        style={{
          width: PREVIEW_W,
          height: 800,
          transform: fit
            ? `translate(${fit.x}px, ${fit.y}px) scale(${fit.s})`
            : 'scale(0.1)',
          opacity: fit ? 1 : 0,
        }}
      />
    </span>
  );
}

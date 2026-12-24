import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, useUI } from '../ui.jsx';
import { pageText, editToolItems, fmtCost } from '../media.jsx';
import { isUpscale } from '../imageTools.js';
import { FullView } from '../ImageEditor.jsx';
import { isSvgAsset } from '../../../server/models.js';
import { SECTION_KINDS, sectionLook, appPricingSwitch } from './sections.js';
import { APP_BLOCKS } from './blocks.js';
import { htmlToJsx, sectionRules } from './htmlToJsx.js';
import { findInModule, replaceInElement, replaceInModule } from './findJsx.js';
import { searchOf } from './findText.js';
import FindPanel from './FindPanel.jsx';
import { resolveShader, shaderFallback, shaderScript } from '../shaders.js';
import { motionAttr, motionScript } from '../motion.js';
import MotionTimeline from './MotionTimeline.jsx';
import { rowsOfLayers } from './motionTimeline.js';
import {
  usePageLinks,
  downloadPage,
  withLinks,
  assetLinks,
  lastingLinks,
  knownLinks,
  pageAssetIds,
} from '../pageAssets.js';
import { swapPictures } from './layerCopy.js';
import { copyLayers, downloadFigmaPlugin } from './layerClipboard.js';
import { guardLinks } from '../previewLinks.js';
import {
  modulesOf,
  withModule,
  modulePath,
  withRuntime,
  bareApp,
  appPages,
  withAppPage,
  pageComponent,
  withImport,
  importPath,
  routePath,
  dataOf as dataOfApp,
  withReactData,
  viteProject,
} from '../reactApp.js';
import {
  STUDIO_FRAME,
  deadLinks,
  cleanLinks,
  cleanInfo,
  cleanPictures,
  specificity,
  cmpSpec,
} from './reactFrame.js';
import { menuCommands, runCommand } from './commands.js';
import {
  jsxElements,
  ownText,
  withText,
  classesOf,
  fixedClassesOf,
  withClass,
  styleChange,
  attrsOf,
  withAttr,
  propsOf,
  withProp,
  withPropField,
  declaredProps,
} from './jsxSource.js';
import { frameSteps, runAgainDoc } from './frameSteps.js';
import { findRule, setDeclAt } from './cssEdit.js';
import {
  BREAKPOINTS,
  BREAKPOINT_DEFAULTS,
  setBreakpointWidths,
  parseLen,
  stepLen,
  fmtNum,
} from './cssValues.js';
import { fontLink, familyOf } from './DesignInspector.jsx';
import { ImagePicker } from './ImagePicker.jsx';
import { pictureAlt } from './regen.js';
import { tokensOf } from '../designSystem.js';
import ReactInspector, { LONGHANDS } from './ReactInspector.jsx';
import ReactFloatBar from './ReactFloatBar.jsx';
import { useFloatBarOn } from './BarFrame.jsx';
import { pageInStep } from '../siteSync.js';
import { downloadApp } from '../appDownload.js';
import DesignPages from './DesignPages.jsx';
import DesignAgent from './DesignAgent.jsx';
import {
  useKept,
  useKeptMedia,
  keptThread,
  keepThread,
  agentTurn,
  stopRun,
  joinCtx,
  useApproval,
  withLooked,
} from './agentThread.js';
import { useAgentQueue, joinText } from '../agentQueue.js';
import { copyText } from '../copyText.js';
import { PROMPT_MAX } from './pagePrompt.js';
import { reactPrompt } from './reactPrompt.js';
import {
  appPictures,
  withShown,
  planPictures,
  pricedItems,
  makingText,
  makeAddress,
  lookOf,
} from './agentMedia.js';
import { readList } from '../agentReply.js';
import {
  useDesignWork,
  changeOf,
  takeChange,
  changeTaken,
  forgetChange,
  saidText,
} from './designWork.js';
import { approvalOf, designChat } from '../approvals.js';
import { useAuth } from '../authContext.js';
import { appOutline, asksQuestion } from './agentOutline.js';
import { withClear } from './clearPictures.js';
import { writeData, readData, setPath, getPath, plainOf } from '../siteData.js';
import { useAutosave, SaveState, pressing } from './autosave.jsx';
import { mergedApp, dataChanges } from './mergeApp.js';
import { withBranch, movedBranch, withoutBranch } from './branches.js';
import { keptText, keepText } from '../pageText.js';
import DesignHistory, {
  describeVersion,
  versionWhen,
} from './DesignHistory.jsx';
import VersionCompare from './VersionCompare.jsx';
import { restoreWithSite } from './siteRestore.js';
import { NameInput } from './DataEditor.jsx';
import { EditorTitle, SavesAsYouGo } from './DesignPages.jsx';
import { FilMenu } from './FilMenu.jsx';
import CodeArea from './CodeArea.jsx';
import PaneHandle, { usePanes } from './PaneHandle.jsx';
import DraftBar, { useDraftLook } from './DraftBar.jsx';
import { withLook } from './systemDraft.js';
import { lineOf, errorLine, fixRequest } from './appErrors.js';
import ReactCanvas, { frameId, routeOfFrame, onRoute } from './ReactCanvas.jsx';
import { withFit, FIT_MAX, FIT_MIN } from './frameFit.js';
import {
  exportName,
  appPicture,
  APP_DRAW,
  cropPicture,
  pictureAsPdf,
  savePicture,
  copyPicture,
  pageShots,
} from './exportPicture.js';
import { appLayerNames, layerOfNote, reviewFixPrompt } from './pageReview.js';
import ShortcutList from './ShortcutList.jsx';
import ReactLayers from './ReactLayers.jsx';
import {
  cleanLayers,
  findLayer,
  firstElement,
  definedAt,
} from './reactLayers.js';
import {
  jsxPlaces,
  indexAt,
  removeAt,
  duplicateAt,
  moveAt,
  insertAt,
  siblingOf,
  addSpot,
  canHold,
  placeOfSpot,
} from './jsxStructure.js';
import { InsertPanel } from './DesignLayers.jsx';
import { MediaPanel } from './DesignAssets.jsx';
import { useLibraries } from './useLibraries.js';
import {
  tokenLinks,
  withLibraryTokens,
  withLibraryUpdate,
} from './libraries.js';
import {
  reactLibrariesTaken,
  reactLibraryChanges,
  reactLinks,
  withReactLibraryComponent,
  withReactLibraryUpdate,
  withoutReactLink,
} from './reactLibraries.js';
import {
  replacesFor,
  dropFilesOf,
  holdsFiles,
  dragGhost,
} from './dropOnPage.js';
import { videoHtml } from './media.js';

/* The Design tab for a React app (reactApp.js), in two modes. Design: the
   app on the canvas (ReactCanvas.jsx), every page at Desktop, Tablet and
   Phone, its layers as React has them (ReactLayers.jsx), anything in it
   selected and changed in place, the code following. Code: its modules
   as files to edit, the app running beside them as it's changed. The
   agent is in both, scoped to what's selected or the module open. Its
   content is its data node's (the CMS) and its colours and type its
   design system's, opened from here. Each save is a new version, as for
   a page. */

// CSS as the browser reads it, in a scratch style: whether shorthand `s`
// sets longhand `p`, and the longhands `value` gives property `s`, by
// their values (those not left initial; null when it isn't one).
let scratch = null;
const scratchStyle = () => {
  if (!scratch) scratch = document.createElement('div').style;
  scratch.cssText = '';
  return scratch;
};
const cssCovers = (s, p) => {
  const st = scratchStyle();
  st.setProperty(s, 'inherit');
  return st.getPropertyValue(p) === 'inherit';
};
const cssGives = (s, value) => {
  const st = scratchStyle();
  st.setProperty(s, value);
  if (!st.length) return null;
  const out = {};
  for (const p of Array.from(st))
    if (st.getPropertyValue(p) !== 'initial') out[p] = st.getPropertyValue(p);
  return out;
};

// What a new module starts as, by kind.
const START = {
  component: (name) => `import './${name}.css';

export default function ${name}({ children }) {
  return <div className="${kebab(name)}">{children}</div>;
}`,
  page: (
    name,
    label = name.replace(/([a-z])([A-Z])/g, '$1 $2'),
  ) => `import './${name}.css';

export default function ${name}() {
  return (
    <main className="${kebab(name)}-page">
      <h1>${label.replace(/[{}<>]/g, '')}</h1>
      <p>Write this page’s content here, or ask the agent to.</p>
    </main>
  );
}`,
  pageCss: (name) => `.${kebab(name)}-page {
  max-width: 960px;
  margin: 0 auto;
  padding: var(--space-5, 56px) var(--space-3, 20px);
}
.${kebab(name)}-page h1 {
  font-family: var(--text-h1-family);
  font-size: var(--text-h1-size);
  font-weight: var(--text-h1-weight);
  line-height: var(--text-h1-line-height);
  letter-spacing: var(--text-h1-letter-spacing);
  color: var(--color-heading);
}
.${kebab(name)}-page p {
  margin-top: var(--space-3, 20px);
  color: var(--color-muted);
}`,
  css: (name) => `.${kebab(name)} {\n}`,
};
const kebab = (s) =>
  String(s)
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
const pascal = (s) =>
  String(s)
    .replace(/\.\w+$/, '')
    .replace(/[^A-Za-z0-9]+(.)?/g, (m, c) => (c ? c.toUpperCase() : ''))
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/^[^A-Za-z]+/, '');
// The order files are listed in: the app, its pages, components, the rest,
// stylesheets last.
const rank = (p) =>
  /\.css$/.test(p)
    ? 4
    : /^src\/App\.\w+$/.test(p)
      ? 0
      : /\/(pages|routes|views)\//.test(p)
        ? 1
        : /\/components\//.test(p)
          ? 2
          : 3;
const nameOf = (p) => p.split('/').pop();
// Where an element is written, as the preview says it (src/App.jsx:3).
const SRC = /^[\w./-]+:\d+$/;
const folderOf = (p) => p.split('/').slice(1, -1).join('/');
// "About, How it works and Help": names in a sentence.
const listOf = (xs) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(xs);
/** What links that lead nowhere (`dead`) are missing, in a sentence. */
function deadSentence(dead) {
  const routes = dead.filter((l) => l.route).map((l) => l.href),
    places = dead.filter((l) => !l.route).map((l) => l.href);
  const or = (xs) =>
    new Intl.ListFormat('en', { type: 'disjunction' }).format(xs);
  const missing = [
    routes.length && `the app has no page at ${or(routes)}`,
    places.length && `this page has no ${or(places)}`,
  ]
    .filter(Boolean)
    .join(', and ');
  return `${listOf(dead.map((l) => `“${l.text || l.href}”`))} ${dead.length === 1 ? 'leads' : 'lead'} nowhere: ${missing}.`;
}
// A route's name when its link says nothing: "#/how-it-works" → "How it works".
const routeLabel = (href) => {
  const s = routePath(href).split('/').pop().replace(/[-_]+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : 'Home';
};
// A new page's name from its link: what the link says when it reads as a
// name ("Contact"), else from its route ("Get started →" at #/start: "Start").
const pageLabel = (l) =>
  /^[\p{L}\p{N}][\p{L}\p{N} &'-]{0,23}$/u.test(l.text || '') &&
  l.text.split(/\s+/).length <= 3
    ? l.text
    : routeLabel(l.href);
// "src/components/X.jsx: Unexpected token (3:7)" → line 3.
/* What Insert adds to a React app, in the app's own look, as the page
   editor's Insert does (DesignEditor's HTML_ITEMS): boxes a tint of the
   text colour, a button in its accent, a picture a spot to fill. */
const TINT =
  "background: 'color-mix(in srgb, currentColor 12%, transparent)', borderRadius: 10";
const INSERT = [
  // Ready-made sections (sections.js), made as HTML and written as JSX.
  // (Monthly or yearly switches with a component of the app's own, as an app
  // hasn't Fil's click script.)
  ...SECTION_KINDS.map((k) => ({
    ...k,
    layouts: k.layouts.map((l) =>
      l.key === 'pricing-switch' ? { ...l, make: appPricingSwitch } : l,
    ),
  })),
  // Blocks that work with no script of Fil's.
  ...APP_BLOCKS,
  {
    key: 'frame',
    group: 'Layout',
    label: 'Frame',
    icon: 'frame',
    tip: 'A box to hold other elements',
    jsx: `<div style={{ width: 240, height: 160, ${TINT} }}></div>`,
  },
  {
    key: 'stack',
    group: 'Layout',
    label: 'Stack',
    icon: 'stack-h',
    tip: 'Children side by side (flex)',
    jsx: `<div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 16 }}>\n  <div style={{ width: 96, height: 96, ${TINT} }}></div>\n  <div style={{ width: 96, height: 96, ${TINT} }}></div>\n</div>`,
  },
  {
    key: 'column',
    group: 'Layout',
    label: 'Column',
    icon: 'stack-v',
    tip: 'Children stacked (flex column)',
    jsx: `<div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>\n  <div style={{ height: 64, ${TINT} }}></div>\n  <div style={{ height: 64, ${TINT} }}></div>\n</div>`,
  },
  {
    key: 'grid',
    group: 'Layout',
    label: 'Grid',
    icon: 'grid',
    tip: 'A three-column grid',
    jsx: `<div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 16 }}>\n  <div style={{ aspectRatio: 1, ${TINT} }}></div>\n  <div style={{ aspectRatio: 1, ${TINT} }}></div>\n  <div style={{ aspectRatio: 1, ${TINT} }}></div>\n</div>`,
  },
  {
    key: 'section',
    group: 'Layout',
    label: 'Section',
    icon: 'panel-l',
    tip: 'A page section with a title',
    jsx: "<section style={{ padding: '96px 64px' }}>\n  <h2 style={{ fontSize: 40, lineHeight: 1.1, margin: '0 0 16px' }}>Section title</h2>\n  <p style={{ maxWidth: '36em', fontSize: 18, lineHeight: 1.6, margin: 0 }}>Say what this section is about in a sentence or two.</p>\n</section>",
  },
  {
    key: 'heading',
    group: 'Text',
    label: 'Heading',
    icon: 'heading',
    tip: 'A heading',
    jsx: '<h2>Heading</h2>',
  },
  {
    key: 'text',
    group: 'Text',
    label: 'Text',
    icon: 'type',
    tip: 'A paragraph',
    jsx: '<p>Write something here.</p>',
  },
  {
    key: 'link',
    group: 'Text',
    label: 'Link',
    icon: 'link',
    tip: 'A text link',
    jsx: '<a href="#/">Link</a>',
  },
  {
    key: 'list',
    group: 'Text',
    label: 'List',
    icon: 'menu',
    tip: 'A bulleted list',
    jsx: '<ul>\n  <li>First item</li>\n  <li>Second item</li>\n  <li>Third item</li>\n</ul>',
  },
  {
    key: 'quote',
    group: 'Text',
    label: 'Quote',
    icon: 'pilcrow',
    tip: 'A quotation',
    jsx: '<blockquote style={{ fontSize: 24, lineHeight: 1.4, margin: 0 }}>“A line worth quoting.”</blockquote>',
  },
  {
    key: 'button',
    group: 'Elements',
    label: 'Button',
    icon: 'btn-shape',
    tip: 'A button link',
    jsx: "<a href=\"#/\" style={{ display: 'inline-block', padding: '14px 24px', borderRadius: 999, background: 'var(--color-accent, #111111)', color: 'var(--color-bg, #ffffff)', fontWeight: 600, textDecoration: 'none' }}>Button</a>",
  },
  {
    key: 'image',
    group: 'Elements',
    label: 'Image',
    icon: 'image',
    tip: 'A picture to fill',
    jsx: "<img src=\"facet:slot\" alt=\"\" style={{ display: 'block', width: 320, maxWidth: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 12 }} />",
  },
  {
    key: 'icon',
    group: 'Elements',
    label: 'Icon',
    icon: 'star',
    tip: 'Icon',
    icons: true,
  },
  {
    key: 'rect',
    group: 'Shapes',
    label: 'Rectangle',
    icon: 'square',
    tip: 'A rectangle',
    jsx: `<div style={{ width: 160, height: 120, ${TINT} }} />`,
  },
  {
    key: 'ellipse',
    group: 'Shapes',
    label: 'Ellipse',
    icon: 'circle',
    tip: 'An ellipse',
    jsx: "<div style={{ width: 120, height: 120, borderRadius: '50%', background: 'color-mix(in srgb, currentColor 12%, transparent)' }} />",
  },
  {
    key: 'star',
    group: 'Shapes',
    label: 'Star',
    icon: 'star',
    tip: 'A star',
    jsx: '<svg width="96" height="96" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>',
  },
  {
    key: 'divider',
    group: 'Elements',
    label: 'Divider',
    icon: 'minus',
    tip: 'A line',
    jsx: "<hr style={{ border: 0, borderTop: '1px solid currentColor', opacity: 0.2, margin: '24px 0' }} />",
  },
  {
    key: 'input',
    group: 'Elements',
    label: 'Input',
    icon: 'input-box',
    tip: 'A text field',
    jsx: "<input type=\"email\" placeholder=\"you@example.com\" style={{ padding: '12px 14px', border: '1px solid color-mix(in srgb, currentColor 25%, transparent)', borderRadius: 10, background: 'transparent', color: 'inherit' }} />",
  },
];
// Elements Insert adds into rather than after.
const BOXES =
  /^(div|section|header|footer|main|nav|article|aside|form|figure|fieldset|details)$/;

/** An earlier version of the app, running read-only where the app is. */
function VersionApp({ asset }) {
  const [text, setText] = useState(null);
  const { id, url } = asset;
  useEffect(() => {
    let on = true;
    setText(null);
    pageText({ id, url }).then(
      (t) => on && setText(withRuntime(t)),
      () => on && setText(''),
    );
    return () => {
      on = false;
    };
  }, [id, url]);
  const { html, ready } = usePageLinks(text, asset.workspace_id);
  if (text === '')
    return <p className="lv-ed-note dz-spin">This version couldn’t be read.</p>;
  if (!html || !ready)
    return <span className="spin dz-spin" aria-label="Opening the version" />;
  return (
    <iframe
      className="dz-react-frame"
      title={`Version of ${asset.name}`}
      sandbox="allow-scripts allow-forms allow-modals"
      srcDoc={guardLinks(html)}
    />
  );
}

/** Where in `data` (an app's data) object `obj` is, as a prop it's given
    shows it (features.0 for { slug, title, text }): the one place whose
    fields are all its, or of several, the one ending in `at` (which item
    of a list it is); null when it isn't there. */
function dataPathOf(data, obj, at) {
  const keys = Object.keys(obj || {});
  if (!keys.length || !data) return null;
  const out = [];
  const look = (v, path) => {
    if (out.length > 8 || !v || typeof v !== 'object') return;
    if (path && !Array.isArray(v) && keys.every((k) => v[k] === obj[k]))
      out.push(path);
    for (const [k, x] of Object.entries(v)) look(x, path ? `${path}.${k}` : k);
  };
  look(data, '');
  if (out.length < 2) return out[0] ?? null;
  const mine = out.filter((p) => p.endsWith('.' + at));
  return mine.length === 1 ? mine[0] : null;
}

/** `plain` (an app's data) with the value at `path` (images.hero_alt,
    team.0.photo_alt) set to `value`. */
function plainSet(plain, path, value) {
  const [k, ...rest] = String(path).split('.');
  const base = Array.isArray(plain) ? plain.slice() : { ...(plain || {}) };
  base[k] = rest.length ? plainSet(base[k], rest.join('.'), value) : value;
  return base;
}

export default function ReactEditor({
  commands = null,
  asset,
  // Its node on the canvas (DesignStudio's key), for the site it's part of.
  pageKey = null,
  // The page to open on (#/about), picked on the canvas.
  startAt = null,
  // A right panel to show ({id: 'agent', seq}: the agent, its box focused).
  openPanel = null,
  // A new count when its design system or data saved while it's shown: it
  // reads them again and takes them in, through its history.
  pulse = 0,
  takeNews = () => [],
  title,
  studio,
  onSave,
  onSaved,
  onDirty,
  ask: askSeq = 0,
  closeNote,
  active = true,
  tabs,
  onClose,
  agent,
  history,
  system,
  // Design systems' changes not yet saved, by node (DesignStudio.jsx).
  drafts = null,
  data: dataApi,
  // The workspace's pictures, for an image's Replace (ImagePicker.jsx).
  library = null,
  // The pictures and videos on its canvas, for Assets.
  canvasLibrary = null,
  // Its branches (branches.js, the canvas's: { list, keep, main }).
  branches = null,
  // New pictures and videos (the agent's), made beside the app on the canvas.
  images = null,
  videos = null,
  back,
}) {
  const { toast, openMenu, ask: askUser } = useUI();
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  // The file as edited, and what undo and redo step through.
  const [text, setText] = useState(null);
  const textRef = useRef(null);
  const put = (next) => {
    textRef.current = next;
    setText(next);
  };
  const hist = useRef({ done: [], undone: [], saved: null });
  const lastMerge = useRef(null);
  const lastAt = useRef(0);
  // The agent is editing the app: nothing else changes it meanwhile.
  const workingRef = useRef(false);
  const base = useRef(asset);
  // Claude working on a message with Fil's tools (design/designWork.js,
  // server/designChat.js), as Design's agent hands one over: its turns sit
  // in the thread, and the app's change one asks for is made as its edit.
  const work = useDesignWork(
    agent?.work ? agent.work(base.current || asset, pageKey) : null,
  );
  const workSent = useRef(new Map());
  const changing = useRef(null);
  const signedIn = useAuth()?.user || null;
  const [, bump] = useState(0);
  const [sel, setSel] = useState(null);
  // Design (the canvas) or Code (the modules, the app beside them).
  const [mode, setMode] = useState('design');
  const modeRef = useRef(mode);
  modeRef.current = mode;
  // The right panel: its mode's own (Design's inspector, the code), the
  // agent (open again if it was when the app last closed) or the version
  // history.
  const threadKey = pageKey || asset?.id || null;
  const [panel, setPanelNow] = useState(() =>
    agent && keptThread(threadKey).panel === 'agent' ? 'agent' : 'design',
  );
  /** A panel shown: Design's or the code's in its mode. */
  const setPanel = (p) => {
    if (p === 'code' || p === 'design') setMode(p);
    setPanelNow(p);
  };
  // The preview alone, with the code put away.
  const [wide, setWide] = useState(false);
  const [saving, setSaving] = useState(false);
  const [askClose, setAskClose] = useState(false);
  const [naming, setNaming] = useState(null);
  // What the app said when it last ran: an error and where, or fine.
  const [ran, setRan] = useState(null);
  const ranRef = useRef(ran);
  ranRef.current = ran;

  useEffect(() => {
    let on = true;
    pageText(asset)
      .then((t) => {
        if (!on) return;
        put(t);
        hist.current = { done: [], undone: [], saved: t };
        const mods = modulesOf(t);
        setSel(
          (
            mods.find((m) => /^src\/App\.\w+$/.test(m.path)) ||
            mods.find((m) => !m.style) ||
            mods[0]
          )?.path || null,
        );
        setStatus('ready');
      })
      .catch(() => {
        if (!on) return;
        setError('This app couldn’t be opened. Try again.');
        setStatus('failed');
      });
    return () => {
      on = false;
    };
    // The file it opened on; versions saved here don't reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dirty = text != null && text !== hist.current.saved;

  /** A change, as one undo step; `merge` folds typing in one module into
      one step, until a pause. Whether it was folded into the last. */
  const change = useCallback((fn, merge) => {
    const cur = textRef.current;
    if (cur == null) return false;
    const next = fn(cur);
    if (next === cur) return false;
    const h = hist.current;
    const now = Date.now();
    const merged = !!(
      merge &&
      lastMerge.current === merge &&
      now - lastAt.current < 1200 &&
      h.done.length
    );
    if (!merged) h.done.push(cur);
    h.undone = [];
    lastMerge.current = merge || null;
    lastAt.current = now;
    put(next);
    return merged;
  }, []);
  const undo = () => {
    const h = hist.current;
    if (!h.done.length) return;
    lastMerge.current = null;
    const to = h.done.pop();
    stepFrame(to);
    forget(to);
    h.undone.push(textRef.current);
    put(to);
  };
  const redo = () => {
    const h = hist.current;
    if (!h.undone.length) return;
    lastMerge.current = null;
    const to = h.undone.pop();
    stepFrame(to);
    forget(to);
    h.done.push(textRef.current);
    put(to);
  };
  /** Before undo or redo to `to`: a selection whose module's elements
      change (one added, moved or taken out) wouldn't be where it was, so
      nothing is selected. */
  function forget(to) {
    const src = pickedRef.current?.src;
    if (!src) return;
    const path = src.slice(0, src.lastIndexOf(':'));
    const names = (t) =>
      (
        jsxElements(
          modulesOf(t || '').find((m) => m.path === path)?.code || '',
          path,
        ) || []
      )
        .map((e) => e.name)
        .join();
    if (names(textRef.current) === names(to)) return;
    tell({ filDesign: 'select', src: null });
    setPicked(null);
    setCompSel(null);
  }

  const mods = useMemo(() => (text == null ? [] : modulesOf(text)), [text]);
  const depth = (p) => p.split('/').length;
  const files = useMemo(
    () =>
      [...mods].sort(
        (a, b) =>
          rank(a.path) - rank(b.path) ||
          depth(a.path) - depth(b.path) ||
          a.path.localeCompare(b.path),
      ),
    [mods],
  );
  const cur = mods.find((m) => m.path === sel) || null;

  /* ---------- the preview ---------- */
  // The app as last run: shown a moment after typing stops.
  const [shown, setShown] = useState(null);
  const shownNow = useRef(null);
  shownNow.current = shown;
  // Changes shown in the preview as they were designed, so the app needn't
  // run again for them (liveText: the text the preview shows, as it ran and
  // with those changes). Any other change (code typed, a page added) leaves
  // it behind, and it runs again; undo and redo step it back and forth in
  // place over changes made there (frameSteps.js). `patched`: it holds
  // changes to its elements that the app running again for its own
  // reasons (another page) would lose; `force`: it runs again regardless.
  const liveText = useRef(null);
  const steps = useRef(null);
  if (!steps.current) steps.current = frameSteps();
  const force = useRef(false);
  const patched = useRef(false);
  const shownFor = useRef(null);
  // A change to the app's structure: it runs again at once, not after a
  // pause as for typing.
  const quick = useRef(false);
  /** The preview, showing the text as it is, stepped to text `to` in
      place when changes made there lead to it (else it runs again). */
  const stepFrame = (to) => {
    const msgs =
      liveText.current === textRef.current
        ? steps.current.between(textRef.current, to)
        : null;
    if (!msgs) return;
    for (const m of msgs) tell(m);
    liveText.current = to;
  };
  useEffect(() => {
    if (text == null) return;
    const t = setTimeout(
      () => {
        shownFor.current = text;
        const doc = withRuntime(text);
        // The app as it ran already (an undo before it ran again): run
        // again only when the preview shows something else.
        if (doc !== shownNow.current) setShown(doc);
        else if (liveText.current !== text) runAgain.current?.();
      },
      shown == null || quick.current ? 0 : 500,
    );
    quick.current = false;
    return () => clearTimeout(t);
    // The text, settled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const route = useRef(startAt && /^#[/!]/.test(startAt) ? startAt : '');
  const linked = usePageLinks(shown, asset.workspace_id);
  const srcdoc = useMemo(
    () =>
      linked.html
        ? guardLinks(
            linked.html.replace(
              /<head\b[^>]*>/i,
              (m) =>
                m +
                STUDIO_FRAME +
                shaderScript({ still: true }) +
                motionScript({ still: true }),
            ),
          )
        : '',
    [linked.html],
  );
  const frame = useRef(null);
  // The page of the app shown, and what its links lead to.
  const [routeNow, setRouteNow] = useState(() =>
    route.current ? routePath(route.current.slice(1)) : '/',
  );
  const [links, setLinks] = useState([]);
  // Its pages, the last list read while App.jsx is being typed in.
  const lastPages = useRef(null);
  const pages = useMemo(() => {
    if (text == null) return null;
    const now = appPages(text);
    if (
      now ||
      !lastPages.current ||
      !/\bpages\s*=\s*\[/.test(
        modulesOf(text).find((m) => /^src\/App\.\w+$/.test(m.path))?.code || '',
      )
    )
      lastPages.current = now;
    return lastPages.current;
  }, [text]);
  const pagesRef = useRef(null);
  pagesRef.current = pages;
  // Its links that lead nowhere, pointed out until dismissed (that set).
  const dead = useMemo(
    () => deadLinks(links, pages, routePath),
    [links, pages],
  );
  const deadKey = dead.map((l) => l.href).join(' ');
  const [hiddenDead, setHiddenDead] = useState('');
  /** Shows the app's page at `path` (/about): on the canvas, its row, its
      Desktop frame the one edited. */
  const go = (path) => {
    const at = routePath(path);
    const hash = '#' + at;
    route.current = hash;
    setRouteNow(at);
    if (modeRef.current === 'design') {
      editFrame(frameId(at, 'base'));
      setGoTo({ key: at, seq: Date.now() });
      return;
    }
    frame.current?.contentWindow?.postMessage({ filGo: hash }, '*');
  };
  // The page on the canvas asked for (Pages).
  const [goTo, setGoTo] = useState(null);
  /* The app's frames on the canvas, by their windows (ReactCanvas.jsx
     keeps them): every page at each breakpoint, the one edited `activeId`
     (where the selection is, its layers). */
  const reg = useRef(null);
  if (!reg.current) reg.current = { byWin: new Map(), shown: new Map() };
  const [activeId, setActiveId] = useState(null);
  const activeRef = useRef(null);
  activeRef.current = activeId;
  // What each frame's links lead to and the pictures it shows, by frame.
  const linksBy = useRef(new Map());
  useEffect(() => {
    const on = (e) => {
      const onCanvas = reg.current.byWin.get(e.source) || null;
      if (!onCanvas && e.source !== frame.current?.contentWindow) return;
      const d = e.data;
      // A link the preview couldn't follow: a place the page doesn't have
      // (pointed out already), or a file of a site, which an app isn't.
      if (d?.filPreview === 'link' && typeof d.href === 'string' && !onCanvas) {
        if (d.missing) {
          // One of its pages (#about for #/about): there.
          const at = routePath(d.href.slice(1));
          if (
            at !== '/' &&
            pagesRef.current?.some((p) => routePath(p.path) === at)
          )
            go(at);
          else setHiddenDead('');
        } else if (!/^(https?:|mailto:|tel:|\/\/)/i.test(d.href))
          toast(
            `“${d.href}” isn’t a page of this app: its pages are at #/ addresses, like #/about.`,
            { quiet: true },
          );
        return;
      }
      if (d?.filDesign) return designHeard.current?.(d, e.source, onCanvas);
      if (!d?.filReact) return;
      // The app ran: in design mode, selecting as it was.
      if (d.filReact === 'ok' || d.filReact === 'error')
        designHeard.current?.({ filDesign: 'ran' }, e.source, onCanvas);
      // (Each frame on the canvas stays on its page.)
      if (d.filReact === 'route' && onCanvas) return;
      if (d.filReact === 'route') {
        route.current = typeof d.hash === 'string' ? d.hash.slice(0, 200) : '';
        setRouteNow(routePath(route.current));
        // Another page: changes made to elements in place would go, so
        // the app runs again as its code is now.
        if (patched.current) runAgain.current?.();
      } else if (d.filReact === 'links') {
        const got = {
          links: cleanLinks(d.links),
          pictures: cleanPictures(d.pictures),
        };
        if (onCanvas) {
          linksBy.current.set(onCanvas, got);
          if (onCanvas !== activeRef.current) return;
        }
        setLinks(got.links);
        // The pictures it shows, for the agent's planning.
        shownPics.current = got.pictures;
        if (!onCanvas)
          setRouteNow(routePath(typeof d.hash === 'string' ? d.hash : ''));
      } else if (d.filReact === 'ok')
        setRan((r) => (onCanvas && r?.error ? r : { ok: true }));
      else if (d.filReact === 'error')
        setRan((r) =>
          r?.error
            ? r
            : {
                error: String(d.message || 'The app stopped with an error.'),
                path: d.path || null,
              },
        );
    };
    addEventListener('message', on);
    return () => removeEventListener('message', on);
  }, []);
  /* What the studio tells the app's frames. A change shown in place (its
     styles, classes and texts) goes to every frame, and is kept until the
     app runs again, for a frame that runs meanwhile (on the canvas, one
     coming into view; the app beside the code): each takes them once it
     has run. Anything else goes to the frame edited. */
  const shownLog = useRef(new Map());
  const windows = () =>
    [frame.current?.contentWindow, ...reg.current.byWin.keys()].filter(Boolean);
  const editedWin = () =>
    (modeRef.current === 'design'
      ? reg.current.shown.get(activeRef.current)
      : frame.current?.contentWindow) || null;
  const tell = (msg) => {
    const k = msg?.filDesign;
    if (k === 'sheet' || k === 'inline' || k === 'class' || k === 'text') {
      // (The last of each is what shows.)
      const key =
        k === 'sheet'
          ? 'sheet|' + msg.module
          : k === 'inline'
            ? `inline|${msg.src}|${msg.prop}`
            : k === 'text'
              ? 'text|' + msg.src
              : `class|${msg.src}|${msg.add || msg.remove}`;
      shownLog.current.delete(key);
      shownLog.current.set(key, msg);
      for (const w of windows()) w.postMessage(msg, '*');
    } else if (k === 'mode')
      for (const w of windows())
        w.postMessage({ ...msg, canvas: reg.current.byWin.has(w) }, '*');
    else editedWin()?.postMessage(msg, '*');
  };
  const designHeard = useRef(null);

  /* ---------- saving ---------- */
  // The places in its data typed into here (site.intro, features.0.title):
  // on save they go into the data files it's built from, as the app has
  // them then (an undo too), each a new version (pushData).
  const dataTouched = useRef(new Set());
  /** Saves the app as a new version (on its own as changes settle, or now
      with ⌘S). */
  async function save(opts) {
    const auto = opts?.auto === true;
    // As it is now (not as this render had it).
    let now = textRef.current;
    if (now == null || now === hist.current.saved) return true;
    // Another save on its way (a restore): not yet.
    if (savingRef.current) return null;
    savingRef.current = true;
    setSaving(true);
    try {
      let out;
      // On top of the newest version, with what it changed in this copy: the
      // server says when one was saved that this copy hasn't heard of, or a
      // moment before this one from the same version. A merge that fails
      // saves as it is, so the work is still kept.
      let guard = true;
      let also = null;
      // On a branch: a version on it, the app's node left as it is.
      const on = branchRef.current;
      if (on) guard = false;
      for (let tries = 0; ; tries++) {
        if (tries >= 5) guard = false;
        const known = on ? null : histRef.current?.newest?.(base.current);
        try {
          if (known && known.id !== base.current?.id) await takeIn(known);
        } catch (e) {
          console.warn(
            'Fil: a newer version couldn’t come in before saving.',
            e,
          );
          guard = false;
        }
        now = textRef.current;
        if (now === hist.current.saved) return true;
        out = await onSave({
          asset: base.current,
          text: now,
          auto,
          ...(on ? { branch: on.id, note: `On ${on.name}` } : {}),
          ...(guard ? { guard } : {}),
          ...(also ? { also } : {}),
        });
        if (!out) return false;
        if (on && out.asset) moveBranch(on.id, out.asset.id);
        const newer = guard && (out.moved || out.behind);
        if (!newer) break;
        // (Saved already, a moment after theirs: it's put on top of theirs.)
        if (out.behind) also = out.asset;
        keepText(newer.id, out.text);
        try {
          await takeIn(newer);
        } catch (e) {
          console.warn(
            'Fil: a newer version couldn’t come in before saving.',
            e,
          );
          guard = false;
          if (out.behind) break;
        }
      }
      if (out.asset) base.current = out.asset;
      // What this save changed, for when a later one from elsewhere takes the
      // same lines (takeIn).
      if (!on && out.asset)
        ownSave.current = { base: hist.current.saved, text: now };
      hist.current.saved = now;
      bump((n) => n + 1);
      onSaved?.(out, now);
      // (A branch's changes to the data go on into it when it's merged.)
      if (on) dataTouched.current.clear();
      else if (dataTouched.current.size) pushData(now);
      return true;
    } catch (e) {
      toast(e?.message || 'The app couldn’t be saved. Try again.', {
        bad: true,
      });
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  const savingRef = useRef(false);
  /** The places in the data typed into here, as app `now` has them, into
      the data files it's built from that hold them (each a new version),
      and on into the other pages those feed, as the page editor does. */
  async function pushData(now) {
    const paths = [...dataTouched.current];
    dataTouched.current.clear();
    const plain = dataOfApp(now);
    if (!paths.length || !plain || !dataApi) return;
    const d = await dataApi.of(base.current).catch(() => null);
    const names = [];
    for (const src of d?.sources || []) {
      let next = src.data;
      for (const path of paths) {
        const v = getPath(plain, path);
        const was = getPath(plainOf(next), path);
        if (
          (typeof v !== 'string' && typeof v !== 'number') ||
          was === undefined ||
          was === v
        )
          continue;
        next = setPath(next, path, v);
      }
      if (next === src.data) continue;
      try {
        const text = writeData(next);
        const out = await onSave({ asset: src.asset, text, auto: true });
        if (out?.asset && dataApi.updatePages)
          await dataApi.updatePages(
            out.asset,
            text,
            new Set([
              ...(studio?.dirty || []),
              ...(studio?.current ? [studio.current] : []),
            ]),
          );
        names.push(src.name);
      } catch (e) {
        toast(e?.message || `${src.name} couldn’t take the change.`, {
          bad: true,
        });
      }
    }
    if (names.length)
      toast(
        `${names.join(' and ')} ${names.length === 1 ? 'has' : 'have'} the new content, and the pages showing it are updated.`,
        { quiet: true },
      );
  }
  // It saves itself as changes settle; never while the agent works on it.
  const autosave = useAutosave({
    dirty: dirty && status === 'ready',
    change: text,
    save,
    active,
    ready: () => !workingRef.current,
    gap: 30000,
  });
  /** Closing saves what isn't saved yet; it asks only when that fails. */
  const requestClose = async () => {
    if (dirty && !(await autosave.flush({ force: true })))
      return setAskClose(true);
    // A picture still being made goes in only while it's open.
    if (placingRef.current) return setAskClose(true);
    onClose();
  };
  useEffect(() => {
    if (askSeq) requestClose();
    // Only a new request asks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askSeq]);
  // Every key, from ? or View (ShortcutList.jsx).
  const [keyList, setKeyList] = useState(false);
  // Keys while it's shown and nothing else has them.
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    // The agent's question takes its own keys (Enter, Esc).
    if (e.target.closest?.('.dz-approve')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'f' && !e.shiftKey && designing) {
      e.preventDefault();
      return openFind();
    }
    if (
      !mod &&
      e.shiftKey &&
      e.key.toLowerCase() === 't' &&
      designing &&
      !e.target?.closest?.('input, textarea, select, [contenteditable]')
    ) {
      e.preventDefault();
      return setTimeline((on) => !on);
    }
    if (
      !mod &&
      e.key === '?' &&
      designing &&
      !e.target?.closest?.('input, textarea, select, [contenteditable]')
    ) {
      e.preventDefault();
      if (keyList || !document.querySelector('.menu.on, .fz-pop'))
        setKeyList(!keyList);
      return;
    }
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      // Now, as a version of its own; not while the agent edits the app
      // (its version comes next).
      if (!workingRef.current) autosave.flush({ force: true, manual: true });
    } else if (
      mod &&
      e.key.toLowerCase() === 'z' &&
      !e.target.closest?.('input')
    ) {
      e.preventDefault();
      if (workingRef.current) return;
      if (e.shiftKey) redo();
      else undo();
    } else if (designing && structureKey(e)) {
      e.preventDefault();
      if (!workingRef.current) structureKey(e)();
    } else if (designing && canvasKey(e)) {
      // The canvas's zoom: ⌘+, ⌘−, ⌘0, ⇧1 (everything), ⇧2 (the selection).
      e.preventDefault();
      canvasApi.current?.zoom(canvasKey(e));
    } else if (
      e.key === 'Escape' &&
      !e.defaultPrevented &&
      !e.target.closest?.('textarea,input') &&
      // Escape closes an open menu first, not the editor.
      !document.querySelector('.menu.on') &&
      !askClose &&
      !naming
    ) {
      // A version looked at closes; in design mode it climbs out of a
      // selection. Never the file (the ✕ does).
      if (comparing) setComparing(false);
      else if (viewing) setViewing(null);
      else if (designing && pickedRef.current) selectUp();
    }
  };
  // The canvas (ReactCanvas.jsx), to zoom, its zoom now, and where its
  // view was while Code is shown.
  const canvasApi = useRef(null);
  const canvasView = useRef(null);
  const [zoom, setZoom] = useState(1);
  const canvasKey = (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === '=' || e.key === '+')) return 'in';
    if (mod && e.key === '-') return 'out';
    if (mod && e.key === '0') return 1;
    if (
      !mod &&
      e.shiftKey &&
      !e.target?.closest?.('input, textarea, select, [contenteditable]')
    )
      return e.code === 'Digit1' ? 'fit' : e.code === 'Digit2' ? 'sel' : null;
    return null;
  };
  useEffect(() => {
    if (!active) return;
    // An app's own CSS says its widths: the Design tab's defaults here (a
    // site's custom ones are its pages', cssValues.js).
    setBreakpointWidths(BREAKPOINT_DEFAULTS);
    const key = (e) => keyRef.current(e);
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [active]);

  /* ---------- files ---------- */
  // The modules the app starts from (renamed or deleted, it wouldn't run).
  const isEntry = (p) => /^src\/(App|main)\.\w+$/.test(p);
  // The modules importing `m`, by its file's name.
  const importersOf = (m) => {
    const stem = nameOf(m.path).replace(/\.\w+$/, '');
    // Names are letters, digits, - and _: nothing to escape.
    const re = new RegExp(
      `(?:from\\s+|import\\s+)['"][^'"]*/${stem}(?:\\.\\w+)?['"]`,
    );
    return mods.filter((x) => x.path !== m.path && !x.style && re.test(x.code));
  };
  /** New pages at `list` ([{ label, path }]), each its module in
      src/pages/ with its stylesheet, in App's pages list and so in the
      navigation; the first one shown. False when the app has no list. */
  function addPages(list) {
    if (workingRef.current || !pages) return false;
    const made = [];
    change((t) => {
      let next = t;
      for (const { label, path } of list.slice(0, 4)) {
        const name = pageComponent(
          next,
          pascal(label) || pascal(path.replace(/\//g, ' ')) || 'Page',
        );
        const out =
          name &&
          withAppPage(next, {
            component: name,
            label,
            path,
            code: START.page(name, label),
            css: START.pageCss(name),
          });
        if (!out) continue;
        next = out;
        made.push({ label, path, file: `src/pages/${name}.jsx` });
      }
      return next;
    });
    if (!made.length) {
      toast('Those pages are in the app already.', { quiet: true });
      return true;
    }
    // On the canvas, its row; else its code.
    if (modeRef.current !== 'design') {
      setSel(made[0].file);
      setPanel('code');
    }
    go(made[0].path);
    toast(
      made.length === 1
        ? `Added ${made[0].label} at #${made[0].path}, in the navigation.`
        : `Added ${made.map((m) => m.label).join(', ')}, in the navigation.`,
      { quiet: true },
    );
    return true;
  }
  function addModule(kind, raw) {
    setNaming(null);
    if (workingRef.current) return;
    const name = pascal(raw);
    if (!name) return;
    // A page of an app that lists its pages joins the list.
    if (kind === 'page' && pages) {
      const label = String(raw).trim().replace(/\s+/g, ' ');
      return void addPages([{ label, path: '/' + kebab(name) }]);
    }
    const path =
      kind === 'css'
        ? `src/${kebab(name)}.css`
        : kind === 'page'
          ? `src/pages/${name}.jsx`
          : `src/components/${name}.jsx`;
    if (mods.some((m) => m.path === path)) {
      setSel(path);
      return toast(`${nameOf(path)} is in the app already.`, { quiet: true });
    }
    change((t) => {
      let next = withModule(t, path, START[kind](name));
      if (kind === 'component')
        next = withModule(next, `src/components/${name}.css`, START.css(name));
      if (kind === 'page')
        next = withModule(next, `src/pages/${name}.css`, START.pageCss(name));
      return next;
    });
    setSel(path);
    setPanel('code');
    if (kind === 'page')
      toast(
        `Added ${nameOf(path)}. This app doesn’t list its pages yet, so nothing opens it: set up pages to give it a route.`,
        {
          quiet: true,
          ...(agent
            ? {
                action: {
                  label: 'Set up pages',
                  run: () =>
                    setUpPages([
                      { text: raw, href: '#/' + kebab(name), nav: true },
                    ]),
                },
              }
            : {}),
        },
      );
    else
      toast(`Added ${nameOf(path)}. Import it where it’s used.`, {
        quiet: true,
      });
  }
  function renameModule(m, raw) {
    setNaming(null);
    if (workingRef.current || isEntry(m.path)) return;
    const ext = m.path.split('.').pop();
    // A stylesheet keeps its kind of name: ProductCard.css, or index.css.
    const stem =
      m.style && !/^[A-Z]/.test(nameOf(m.path))
        ? kebab(pascal(raw))
        : pascal(raw);
    const path =
      stem &&
      modulePath(
        `${folderOf(m.path) ? folderOf(m.path) + '/' : ''}${stem}.${ext}`,
      );
    if (!path || path === m.path) return;
    if (mods.some((x) => x.path === path))
      return toast(`There’s a ${nameOf(path)} already.`, { bad: true });
    const from = nameOf(m.path).replace(/\.\w+$/, ''),
      to = nameOf(path).replace(/\.\w+$/, '');
    change((t) => {
      let next = withModule(withModule(t, path, m.code), m.path, null);
      // Imports of it, by its file's name.
      for (const x of modulesOf(next))
        if (!x.style) {
          const code = x.code.replace(
            new RegExp(
              `((?:from\\s+|import\\s+)['"][^'"]*/)${from}((?:\\.${ext})?['"])`,
              'g',
            ),
            `$1${to}$2`,
          );
          if (code !== x.code) next = withModule(next, x.path, code);
        }
      return next;
    });
    setSel(path);
  }
  function removeModule(m) {
    if (workingRef.current) return;
    if (isEntry(m.path))
      return toast(`The app needs its ${nameOf(m.path)}.`, { bad: true });
    const still = importersOf(m);
    change((t) => withModule(t, m.path, null));
    if (sel === m.path)
      setSel(files.find((x) => x.path !== m.path && !x.style)?.path || null);
    toast(
      still.length
        ? `Removed ${nameOf(m.path)}. ${still.map((x) => nameOf(x.path)).join(' and ')} still ${still.length === 1 ? 'imports' : 'import'} it: change ${still.length === 1 ? 'it' : 'them'}, or undo.`
        : `Removed ${nameOf(m.path)}. Undo brings it back.`,
      { quiet: !still.length, bad: !!still.length },
    );
  }
  const fileMenu = (e, m) => {
    e.preventDefault();
    if (workingRef.current) return;
    if (isEntry(m.path))
      return toast(
        `${nameOf(m.path)} is where the app starts: it keeps its name.`,
        { quiet: true },
      );
    openMenu(
      e.currentTarget,
      [
        { h: nameOf(m.path) },
        { label: 'Rename…', v: 'rename', icon: 'pencil' },
        { label: 'Delete', v: 'delete', icon: 'trash' },
      ],
      (v) => (v === 'rename' ? setNaming({ rename: m.path }) : removeModule(m)),
    );
  };

  /* ---------- the code ---------- */
  // The editor (CodeArea.jsx): its keys, colours and line numbers.
  const area = useRef(null);
  const lines = (cur?.code || '').split('\n').length;
  const errLine =
    ran?.error && ran.path === cur?.path ? lineOf(ran.error) : null;
  /** The caret at the start of line `n` of the module open. */
  const toLine = (n) => area.current?.toLine(n);
  /** The line the app stopped at, in its module, in the code. */
  const showError = () => {
    if (!ran?.path || !mods.some((m) => m.path === ran.path)) return;
    setPanel('code');
    setSel(ran.path);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => toLine(lineOf(ran.error))),
    );
  };
  const edit = (code) =>
    change((t) => withModule(t, cur.path, code), 'code:' + cur.path);

  /* ---------- the panes ---------- */
  // The files, the code and the app, resized by the borders between them.
  const panes = usePanes('react');
  const leftPane = useRef(null);
  const codePane = useRef(null);
  const stagePane = useRef(null);

  /* ---------- the agent ---------- */
  // A request put in the agent's field (not run: its cost is asked first).
  const [seed, setSeed] = useState(null);
  const askAgent = (prompt) => {
    setSeed((x) => ({ text: prompt, n: (x?.n || 0) + 1 }));
    setPanel('agent');
    setWide(false);
  };
  // Opened on the agent (Edit with agent on its node), its box empty, or
  // with what Fix with agent asks (a build check's errors).
  useEffect(() => {
    // Opened again after a restore: its history, still shown.
    if (openPanel?.id === 'history' && history) setPanel('history');
    if (openPanel?.id === 'agent' && agent) askAgent(openPanel.text || '');
    // A new request opens it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPanel?.seq]);
  /** Fix: the error the app stops with sent to the agent at once, with the
      module it names and the lines around it as its focus (appErrors.js);
      its price is asked in the thread, as for any request. `after`: the
      agent's own change just stopped it (`fixes`, that run). */
  function fixError({ after = false, fixes = null } = {}) {
    const r = ranRef.current;
    if (!agent || !r?.error) return;
    const code = r.path
      ? modulesOf(textRef.current || '').find((m) => m.path === r.path)?.code ||
        ''
      : '';
    const { text, layer } = fixRequest(r, { code, after });
    setSeed((x) => ({
      text,
      n: (x?.n || 0) + 1,
      send: true,
      fix: fixes || true,
      carry: !!fixes,
      ...(layer ? { ctx: { layer, pics: [] } } : {}),
    }));
    setPanel('agent');
    setWide(false);
  }
  // An agent's edit that stops an app that ran is fixed by the agent, once
  // (a fix that stops it again leaves Fix to you).
  useEffect(() => {
    const l = landedRun.current;
    if (!ran?.error || !l || Date.now() - l.at > 30000) return;
    landedRun.current = null;
    if (!l.ranBefore || l.fix) return;
    fixError({ after: true, fixes: l.jobId });
    // The app's run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ran]);
  const [errorShut, setErrorShut] = useState('');
  /** The agent asked to make links ({ text, href }) lead somewhere: the
      app's pages set up, or the missing ones made. */
  function setUpPages(list) {
    const named = listOf(
      list.map((l) =>
        l.text
          ? `${l.text.slice(0, 60)} (${l.href.slice(0, 80)})`
          : l.href.slice(0, 80),
      ),
    );
    // Navigation links in an app without pages: pages. Anything else: the
    // sections they point to, or a page they should point at.
    askAgent(
      !pages && list.some((l) => l.nav)
        ? `Set up pages for this app: its home page and a page for ${named}, each a module in src/pages/ with real content of its own. List them once in App.jsx as export const pages = [{ path: '/', label: 'Home', Page: Home }, …], show the one at the location hash (#/about), make the navigation from that list, and point every link at its page.`
        : `Make these links lead somewhere: ${named}. Add the section each points to on its page, with that id, or point the link at a page the app has${pages ? ' (or give it a page of its own, a module in src/pages/ added to the pages list in App.jsx)' : ''}, whichever fits.`,
    );
  }
  const histRef = useRef(history);
  histRef.current = history;
  const [histTick, setHistTick] = useState(0);
  const loadHistory = useCallback(
    () => histRef.current?.load(base.current) ?? Promise.resolve([]),
    [],
  );
  /* ---------- version history ---------- */
  // The version being looked at, running where the app is.
  const [viewing, setViewing] = useState(null);
  // The version looked at, side by side with another.
  const [comparing, setComparing] = useState(false);
  useEffect(() => {
    if (!viewing) setComparing(false);
  }, [viewing]);
  const lastPanel = useRef('design');
  // It's looked at only while the history is open.
  useEffect(() => {
    if (panel !== 'history' || wide) setViewing(null);
  }, [panel, wide]);
  async function viewVersion(row) {
    if (!row) return setViewing(null);
    try {
      const a = await histRef.current.assetOf(row.assetId);
      if (!a?.url) throw new Error('That version isn’t available any more.');
      setViewing({ row, asset: a });
    } catch (e) {
      toast(e?.message || 'That version couldn’t be opened.', { bad: true });
    }
  }
  /** The version looked at restored: saved as a new version (made from the
      current one, so nothing drops out of the history), one undo step. */
  async function restoreVersion() {
    const v = viewing;
    if (!v || workingRef.current || v.row.assetId === base.current.id) return;
    // Its changes first, as a version of their own (after any save on its way).
    if (
      !(await autosave.flush({ force: true, manual: true })) ||
      savingRef.current
    )
      return;
    savingRef.current = true;
    setSaving(true);
    try {
      // An app of a site goes back with the whole site (it opens again on
      // its restored version); on a branch, the branch alone.
      const on = branchRef.current;
      const site = on
        ? null
        : await restoreWithSite({
            studio,
            key: pageKey,
            row: v.row,
            title,
            toast,
            history: histRef.current,
            current: base.current,
          });
      if (site?.failed) return;
      if (site) {
        if (!site.keys.includes(pageKey)) setViewing(null);
        setHistTick((t) => t + 1);
        return;
      }
      const next = await pageText({ id: v.asset.id, url: v.asset.url });
      const out = await onSave({
        asset: base.current,
        restore: v.row.assetId,
        note: `Restored from ${versionWhen(v.row.at)}`,
        ...(on ? { branch: on.id } : {}),
      });
      if (!out?.asset) return;
      if (on) moveBranch(on.id, out.asset.id);
      base.current = out.asset;
      hist.current.done.push(textRef.current);
      hist.current.undone = [];
      hist.current.saved = next;
      lastMerge.current = null;
      put(next);
      setViewing(null);
      setHistTick((t) => t + 1);
      setPartsTick((t) => t + 1);
      onSaved?.(out, next);
    } catch (e) {
      toast(e?.message || 'That version couldn’t be restored. Try again.', {
        bad: true,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  const [agentRun, setAgentRun] = useState(null);
  const [agentBusy, setAgentBusy] = useState(false);
  // A newer version of the app saved elsewhere since it opened (an agent's
  // edit or a fix made through the MCP, a save in another tab, or a link
  // opened on a copy of the canvas kept from before it) comes into this copy
  // a module at a time (mergeApp.js): what isn't saved here yet stays on top
  // of it, as do undo's steps, so what's saved and what the agent edits go on
  // from it instead of an older copy. True when it came in.
  const textOf = async (a) =>
    keptText(a.id) ?? pageText(a.url ? a : await histRef.current.assetOf(a.id));
  const saidIn = useRef(false);
  // The last save from here ({ base, text }), until a version from elsewhere
  // comes in on top of it.
  const ownSave = useRef(null);
  async function takeIn(newer) {
    if (!newer?.id || newer.id === base.current?.id) return false;
    const next = await textOf(newer);
    const h = hist.current;
    const was = h.saved;
    const m = mergedApp(was, textRef.current, next);
    h.done = h.done.map((t) => mergedApp(was, t, next).text);
    h.undone = h.undone.map((t) => mergedApp(was, t, next).text);
    h.saved = next;
    lastMerge.current = null;
    base.current = newer;
    put(m.text);
    setHistTick((t) => t + 1);
    setPartsTick((t) => t + 1);
    onSaved?.({ asset: newer }, next);
    const who =
      newer.created_by && newer.created_by !== undefined ? undefined : null;
    if (m.clash.length) {
      const names = m.clash
        .filter((p) => p !== 'settings')
        .map((p) => p.split('/').pop());
      toast(
        `${who || 'Someone'} also changed ${names.join(', ') || 'this app’s settings'}. Yours is kept, and theirs is in the version history.`,
      );
    } else if (!saidIn.current) {
      saidIn.current = true;
      toast(
        who
          ? `${who}’s changes are in.`
          : 'Updated to the newest version, saved elsewhere.',
        { quiet: true },
      );
    }
    return true;
  }
  const takingNewest = useRef(false);
  async function takeNewest() {
    // (A branch goes its own way: the app's newer versions stay the app's.)
    if (branchRef.current) return false;
    const newer = histRef.current?.newest?.(base.current);
    if (
      !newer ||
      newer.id === base.current?.id ||
      takingNewest.current ||
      savingRef.current
    )
      return false;
    takingNewest.current = true;
    try {
      return await takeIn(newer);
    } catch (e) {
      console.warn('Fil: a newer version couldn’t come in.', e);
      return false;
    } finally {
      takingNewest.current = false;
    }
  }
  const newerId = history?.newest?.(base.current)?.id;
  useEffect(() => {
    if (
      branchRef.current ||
      !newerId ||
      newerId === base.current?.id ||
      !active ||
      agentRun ||
      agentBusy ||
      viewing ||
      saving
    )
      return;
    // (Not under a drag: when it's let go.)
    let t;
    const go = () => {
      if (pressing()) t = setTimeout(go, 700);
      else takeNewest();
    };
    go();
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newerId, active, agentRun, agentBusy, viewing, saving]);
  /* ---------- branches ---------- */
  // The branch the app is on (branches.js, kept on its node as a page's
  // are): what's saved goes on it, while the app's node stays where it is.
  // Merging brings it in a module at
  // a time (mergeApp.js).
  const [branch, setBranch] = useState(null);
  const branchRef = useRef(null);
  branchRef.current = branch;
  const [branchTick, setBranchTick] = useState(0);
  // The list as this editor last kept it, which the canvas's copy of its
  // node has a render later: read for a moment after, so two changes in a
  // row don't undo each other.
  const keptList = useRef(null);
  const branchList = () => {
    if (!branches) return [];
    const k = keptList.current;
    return k && Date.now() - k.at < 4000 ? k.list : branches.list(pageKey);
  };
  const keepBranches = async (list) => {
    keptList.current = { list, at: Date.now() };
    await branches.keep(pageKey, list);
    setBranchTick((n) => n + 1);
  };
  /** Branch `id` moved on to version `head`: the one shown too, when it's
      the branch the app is on. */
  function moveBranch(id, head) {
    if (branchRef.current?.id === id) {
      const at = { ...branchRef.current, head };
      branchRef.current = at;
      setBranch(at);
    }
    keepBranches(movedBranch(branchList(), id, head));
  }
  /** Version `a` shown as the one being edited, saved as it is: a line of
      its own, so undo doesn't step back across it. */
  async function openVersion(a) {
    const next = await textOf(a);
    base.current = a;
    hist.current = { done: [], undone: [], saved: next };
    lastMerge.current = null;
    dataTouched.current.clear();
    tell({ filDesign: 'select', src: null });
    setPicked(null);
    setCompSel(null);
    quick.current = true;
    put(next);
    setViewing(null);
    setHistTick((t) => t + 1);
    setPartsTick((t) => t + 1);
  }
  async function newBranch(name) {
    if (!branches || status !== 'ready' || workingRef.current) return;
    if (!(await autosave.flush({ force: true }))) return;
    const id = Math.random().toString(36).slice(2, 7);
    const list = withBranch(branchList(), {
      id,
      name,
      from: base.current.id,
      by: null,
    });
    const made = list.find((b) => b.id === id);
    if (!made)
      return toast('An app can have 20 branches. Delete one first.', {
        quiet: true,
      });
    await keepBranches(list);
    branchRef.current = made;
    setBranch(made);
  }
  async function openBranch(b) {
    if (workingRef.current) return;
    if (!(await autosave.flush({ force: true }))) return;
    const a = await histRef.current.assetOf(b.head).catch(() => null);
    if (!a)
      return toast('That branch’s version couldn’t be read.', { bad: true });
    branchRef.current = b;
    setBranch(b);
    await openVersion(a);
  }
  async function leaveBranch() {
    const main = branches.main(pageKey);
    if (!main)
      return toast('The app’s own version couldn’t be read.', { bad: true });
    if (!(await autosave.flush({ force: true }))) return;
    branchRef.current = null;
    setBranch(null);
    await openVersion(main);
  }
  /** Branch `b` into the app: what changed on it since it began goes on top
      of what the app has now, a module at a time, line by line. Where both
      changed the same lines, it asks first: the branch's go in, and the
      app's stay in the version before. */
  async function mergeBranch(b) {
    if (workingRef.current || savingRef.current) return;
    if (!(await autosave.flush({ force: true }))) return;
    // The app as it is now: the version shown when it's not on a branch
    // (just saved), else its node's.
    const main = branchRef.current ? branches.main(pageKey) : base.current;
    if (!main)
      return toast('The app’s own version couldn’t be read.', { bad: true });
    try {
      // (The branch shown is where its last save left it.)
      const fresh =
        branchRef.current?.id === b.id
          ? branchRef.current
          : branchList().find((x) => x.id === b.id) || b;
      const [headFile, baseFile] = await Promise.all([
        histRef.current.assetOf(fresh.head),
        histRef.current.assetOf(fresh.base),
      ]);
      const [headText, baseText, mainText] = await Promise.all([
        textOf(headFile),
        textOf(baseFile),
        textOf(main),
      ]);
      const merged =
        main.id === fresh.base
          ? { text: headText, clash: [] }
          : mergedApp(baseText, headText, mainText);
      // Both changed the same lines: which, said before anything is saved.
      const files = merged.clash
        .filter((p) => p !== 'settings')
        .map((p) => p.split('/').pop());
      const where = files.length ? listOf(files) : '';
      if (merged.clash.length) {
        // (Its data and settings, where both changed the same lines, keep
        // the app's: mergedApp takes theirs for what's outside the modules.)
        const settings = merged.clash.includes('settings');
        const yes = await askUser({
          title: `Merge ${fresh.name}?`,
          text: [
            where
              ? `${fresh.name} and the app both changed the same lines in ${where}${settings ? ', and in the app’s data or settings' : ''}. Merging keeps the branch’s lines in ${files.length === 1 ? 'it' : 'them'}${settings ? ', and the app’s in its data and settings' : ''}.`
              : `${fresh.name} and the app both changed the same lines of the app’s data or settings. Merging keeps the app’s there.`,
            'The app as it is now stays in Version history.',
          ].join(' '),
          confirm: 'Merge',
        });
        if (!yes) return;
      }
      const out = await onSave({
        asset: main,
        text: merged.text,
        note: `Merged ${fresh.name}`,
      });
      if (!out?.asset) throw new Error('It couldn’t be saved. Try again.');
      keepText(out.asset.id, merged.text);
      branchRef.current = null;
      setBranch(null);
      await keepBranches(withoutBranch(branchList(), fresh.id));
      await openVersion(out.asset);
      onSaved?.(out, merged.text);
      // What it changed in the app's data goes on into the data it's built
      // from, as a save of the app does.
      for (const path of dataChanges(baseText, headText))
        dataTouched.current.add(path);
      if (dataTouched.current.size) pushData(merged.text);
      toast(
        where
          ? `${fresh.name} is in the app, with its lines in ${where}.`
          : `${fresh.name} is in the app.`,
        { quiet: true },
      );
    } catch (e) {
      toast(e?.message || 'The branch couldn’t be merged. Try again.', {
        bad: true,
      });
    }
  }
  async function deleteBranch(b) {
    if (branchRef.current?.id === b.id) await leaveBranch();
    await keepBranches(withoutBranch(branchList(), b.id));
    toast(`${b.name} is gone. Its versions stay in the history.`, {
      quiet: true,
    });
  }
  // Requests that didn't make an edit, and questions the agent answered
  // here ({ key, prompt, reply, at }): kept for when the app opens again
  // (agentThread.js), as they're in no version history.
  const [missed, setMissed] = useKept(threadKey, 'missed');
  const [answers, setAnswers] = useKept(threadKey, 'answers');
  // Whether the agent was open, for the next time the app opens.
  useEffect(() => {
    if (panel === 'history') return;
    if (panel === 'agent' || keptThread(threadKey).panel)
      keepThread(threadKey, { panel: panel === 'agent' ? 'agent' : 'code' });
  }, [panel, threadKey]);
  const [changedMods, setChangedMods] = useState(null);
  const [focusOff, setFocusOff] = useState(false);
  // The element asked about from the floating bar on the stage, sent in
  // place of the module open until another module or element is picked.
  const [elFocus, setElFocus] = useState(null);
  useEffect(() => {
    setFocusOff(false);
    setElFocus(null);
  }, [sel]);
  const focus = focusOff
    ? null
    : elFocus ||
      (cur
        ? {
            name: nameOf(cur.path),
            path: cur.path,
            text: `The module ${cur.path} of the app:\n${cur.code}`.slice(
              0,
              2400,
            ),
          }
        : null);
  // A run's cost, asked in the agent's thread.
  const approval = useApproval(threadKey);
  /* What requests make besides their edits: pictures and videos, each made
     beside the app on the canvas and put in it once it's there, where the
     agent wrote its address (makeAddress), or in place of the picture it
     replaces. `tag` is the request's part of those addresses. Pictures
     alone, once approved, are kept for when the app opens again
     (agentThread.js), as the thread shows them with those from before. */
  const [made, setMade] = useState([]);
  const madeRef = useRef(made);
  const [shownMade, keepMade] = useKeptMedia(threadKey, made);
  const changeMade = (fn) => {
    madeRef.current = fn(madeRef.current);
    setMade(madeRef.current);
    keepMade(madeRef.current);
  };
  const setItem = (key, mark, patch) =>
    changeMade((list) =>
      list.map((m) =>
        m.key === key
          ? {
              ...m,
              items: m.items.map((x) =>
                x.mark === mark ? { ...x, ...patch } : x,
              ),
            }
          : m,
      ),
    );
  const setMadeOf = (key, patch) =>
    changeMade((list) =>
      list.map((m) => (m.key === key ? { ...m, ...patch } : m)),
    );
  // The request being planned, and its turn: Cancel (or Esc) stops it
  // until what it costs is approved, nothing spent.
  const [planning, setPlanning] = useState(null);
  const turnRef = useRef(null);
  // What the preview last said it shows (reactFrame.js pictures).
  const shownPics = useRef([]);
  /** What `prompt` makes besides its edit, planned by Claude and priced:
      { edit, items, pictures }. Planning that fails leaves the edit to run
      on its own. */
  async function planMedia(
    prompt,
    asked,
    { thread = [], answer = true, focusText = focus?.text, attached = [] } = {},
  ) {
    const none = { edit: true, items: [], pictures: [], look: [] };
    if (!agent.plan) return none;
    const text = textRef.current;
    const media = !!(images || videos);
    // Its pictures as the page shown has them (a spot showing nothing, one
    // set free over its card), by the addresses its data and code write,
    // and which are cutouts, so a new one for them is too.
    const own = media ? appPictures(text) : [];
    const ids = [
      ...new Set(
        own.map((p) => /^facet:asset\/(.+)$/.exec(p.src)?.[1]).filter(Boolean),
      ),
    ];
    const signed = ids.length
      ? await assetLinks(asset.workspace_id, ids).catch(() => new Map())
      : new Map();
    const byPath = new Map(
      [...signed].map(([id, url]) => [
        String(url).split('?')[0],
        `facet:asset/${id}`,
      ]),
    );
    const addressOf = (src) =>
      /^facet:/.test(src)
        ? src
        : /^data:slot/.test(src)
          ? 'facet:slot' + src.slice(9)
          : byPath.get(String(src).split('?')[0]) || '';
    const pictures = media
      ? await withClear(
          withShown(own, shownPics.current, addressOf),
          asset.workspace_id,
        )
      : [];
    // The images attached to the message and wired into the app, which
    // the plan says which of to look at.
    const known = agent.attachedOf?.(base.current, attached) || [];
    let plan;
    try {
      plan = await agent.plan({
        prompt,
        focus: focusText || null,
        history: asked,
        title:
          /<title>([^<]*)<\/title>/i.exec(text)?.[1]?.trim() ||
          title ||
          asset.name ||
          '',
        pictures: planPictures(pictures),
        attached: known,
        look: lookOf(text),
        thread,
        outline: appOutline(text),
        answer,
        // It may hand the message to Claude working with Fil's tools.
        ...(work.on && answer ? { work: true } : {}),
      });
    } catch {
      if (answer && asksQuestion(prompt)) return { failed: true };
      toast(
        'The agent couldn’t plan pictures for this, so it edits the app on its own.',
        { quiet: true },
      );
      return none;
    }
    // The skills and links it read for this (server/agentMedia.js), which
    // its answer says and its edit goes on from.
    const reads = plan?.reads?.length ? { reads: plan.reads } : {};
    // For Claude working with Fil's tools (server/designChat.js).
    if (answer && plan?.work && work.on) return { work: true };
    if (answer && plan?.reply) return { reply: plan.reply, ...reads };
    const items = media
      ? pricedItems(plan?.media, pictures, { images, videos })
      : [];
    // A new picture where one is goes in at its address, wherever the app
    // writes it; an empty spot could be any of them, so the agent says which.
    const swaps = items.every(
      (x) =>
        x.src.startsWith('facet:asset/') &&
        (x.kind === 'video') === (pictures[x.target]?.tag === 'video'),
    );
    // The wired pictures the edit has to see, by their ids.
    const look = (plan?.look || []).map((i) => known[i]?.id).filter(Boolean);
    return {
      edit: plan?.edit !== false || !items.length || !swaps,
      items,
      pictures,
      look,
      ...reads,
    };
  }
  /** Starts item `x` of request `key`: asked with the rest in the thread
      (`approve`), else at the price shown there. */
  async function makeItem(key, x, { approve = null } = {}) {
    const api = x.kind === 'video' ? videos : images;
    try {
      const jobId = await api.run({
        asset: base.current,
        prompt: x.prompt,
        model: x.model,
        w: x.w,
        h: x.h,
        clear: x.clear,
        name: x.name,
        ...(x.res ? { res: x.res } : {}),
        ...(approve ? { approve } : {}),
      });
      if (!jobId) throw new Error('It couldn’t be started.');
      setItem(key, x.mark, { jobId });
    } catch (e) {
      const declined = /canceled before spending/i.test(e?.message || '');
      setItem(key, x.mark, {
        error: declined ? 'Canceled' : e?.message || 'It couldn’t be started.',
      });
      if (declined && approve) throw e;
    }
  }
  /** Asks the agent for `prompt`: the app's changes saved first; then what
      it makes besides the edit planned, all of it priced and asked once in
      the thread; then the run on the app's node and each picture and video
      beside it, put in the app as they're made. A request for pictures
      alone makes them in place, with no edit. */
  async function runAgent({
    prompt,
    model,
    effort,
    history: asked,
    thread = [],
    edit: asEdit = false,
    why = '',
    ctx = null,
    fixes = null,
  }) {
    if (!agent || agentRun || agentBusy) return false;
    let quoted = null;
    // What goes with it (DesignAgent): the module selected and the pictures
    // wired in, kept on what it leads to in the thread; sent again from
    // there, the module it was sent with.
    const lay = ctx ? ctx.layer : focus;
    let sent = ctx || { layer: lay, pics: [] };
    // The pictures attached to this message alone, sent with it before
    // those wired in (and again from the thread).
    const attached = (sent.pics || []).filter((p) => p.attached);
    // What was sent stays in the thread from here on, as Codex and Claude
    // keep it: being read, then asked, then its answer, its run, or why it
    // didn't run. It never goes back to the box.
    const at = new Date().toISOString();
    const stage = (s) => setPlanning((p) => (p ? { ...p, stage: s } : p));
    // Each wait until it's approved ends at once when it's canceled (what
    // it was waiting for is then let go: a price asked after is declined).
    const turn = (turnRef.current = agentTurn());
    let read = false;
    setAgentBusy(true);
    setPlanning({ prompt, at, stage: 'read', ctx: sent });
    workingRef.current = true;
    try {
      // What it edits, as it is now: nothing here changes until it's back.
      // Its newest version (one saved elsewhere since it opened) first.
      await takeNewest();
      if (!(await turn.step(autosave.flush({ force: true, manual: true }))))
        throw new Error(
          'The app couldn’t be saved first, so nothing was sent.',
        );
      const plan = await turn.step(
        planMedia(prompt, asked, {
          thread,
          answer: !asEdit,
          focusText: lay?.text || null,
          attached,
        }),
      );
      read = true;
      // More than the app: Claude works on it with Fil's tools, as Design's
      // agent hands one over (server/designChat.js), asked first as any
      // paid run is; the app's change it ends with is made as its edit.
      if (plan.work) {
        stage('price');
        const most = work.host?.price || 0;
        const yes = await turn.step(
          approval.ask({
            prompt,
            ctx: sent,
            work: true,
            model: 'Claude',
            minimum: Math.min(1, most),
            maximum: most,
          }),
        );
        if (!yes)
          throw Object.assign(new Error('Canceled before spending anything.'), {
            canceled: true,
            plain: true,
          });
        turn.lock();
        stage('start');
        const ap = approvalOf(signedIn, designChat(threadKey));
        const { messageId } = await turn.step(
          work.send(prompt, {
            auto: ap.mode === 'ask' ? 0 : ap.cap,
            uploads: attached.map((p) => p.id),
            design: {
              ...(lay?.text ? { layer: String(lay.text).slice(0, 2500) } : {}),
              ...(thread.length ? { said: saidText(thread) } : {}),
              ...(model?.id === 'claude-opus-5-5' ? { model: model.id } : {}),
              effort: ['low', 'medium', 'high'].includes(effort)
                ? effort
                : 'medium',
            },
          }),
        );
        workSent.current.set(messageId, { ctx: sent, at, ours: true });
        return true;
      }
      // A question: answered in the thread, with nothing saved.
      if (plan.failed)
        throw Object.assign(new Error('The agent couldn’t answer just now.'), {
          answer: true,
        });
      if (plan.reply) {
        setAnswers((a) => [
          ...a,
          {
            key: 'said-' + Date.now(),
            prompt,
            reply: plan.reply,
            ...(plan.reads ? { read: readList(plan.reads) } : {}),
            at,
            ctx: sent,
          },
        ]);
        return true;
      }
      // An edit that can't run now (no key for the model): why.
      if (why && plan.edit) throw new Error(why);
      // The wired pictures it looks at go with it in the thread too.
      sent = withLooked(sent, plan.look);
      setPlanning((p) => (p ? { ...p, ctx: sent } : p));
      const items = plan.items;
      const extra = items.reduce((n, x) => n + x.cost, 0);
      // The key for what it makes, before asking.
      const short =
        items.length &&
        (items[0].kind === 'video' ? videos : images).whyNot(
          items[0].model,
          extra,
        );
      if (short) throw new Error(short);
      stage('price');
      // Asked once, for all of it: the edit's least to most, and each
      // picture and video at its one price.
      const ask = (q, total) => {
        if (turn.canceled) return Promise.resolve(false);
        const least = (plan.edit ? (q.minimum ?? q.maximum) : 0) + extra;
        return approval
          .ask({
            ...q,
            prompt,
            ctx: sent,
            model: model.name,
            plan: !!model.plan,
            editing: !!plan.edit,
            edit: plan.edit ? q.maximum : 0,
            editMin: q.minimum ?? q.maximum,
            media: items,
            minimum: least,
            maximum: total,
          })
          .then((yes) => {
            quoted = yes
              ? {
                  ...q,
                  minimum: least,
                  maximum: total,
                  media: items.length,
                  auto: yes === 'auto',
                }
              : null;
            if (yes) {
              turn.lock();
              stage('start');
            }
            return yes;
          });
      };
      const tag =
        Math.random()
          .toString(36)
          .slice(2, 7)
          .replace(/[^a-z0-9]/g, '') || 'k';
      if (!plan.edit) {
        // Pictures alone: the first asks for them all, the rest go at the
        // price shown, each in place of the one it replaces.
        const key = 'media-' + Date.now();
        changeMade((list) => [
          ...list,
          {
            key,
            tag,
            prompt,
            edit: false,
            approved: null,
            items,
            at,
            ctx: sent,
          },
        ]);
        try {
          await turn.step(
            makeItem(key, items[0], { approve: (q) => ask(q, extra) }),
          );
        } catch (e) {
          changeMade((list) => list.filter((m) => m.key !== key));
          throw e;
        }
        // The first couldn't start before it was asked: nothing was
        // approved, so the rest don't start either, and the thread says why.
        if (!quoted) {
          const first = madeRef.current.find((m) => m.key === key)?.items[0];
          changeMade((list) => list.filter((m) => m.key !== key));
          throw new Error(first?.error || 'It couldn’t be started.');
        }
        setMadeOf(key, { approved: quoted });
        for (const x of items.slice(1)) makeItem(key, x);
        return true;
      }
      const from = base.current,
        before = textRef.current;
      const jobId = await turn.step(
        agent.run({
          asset: from,
          opened: asset,
          prompt,
          model,
          effort,
          focus: lay?.text || null,
          history: asked,
          attached: attached.map((p) => p.id),
          look: plan.look,
          noun: 'app',
          // On a branch, kept off the app's node: it lands on the branch.
          ...(branchRef.current ? { candidate: true } : {}),
          // What's made alongside it, and the address each goes in.
          ...(items.length
            ? { making: makingText(items, plan.pictures, { app: tag }) }
            : {}),
          // …and the skills and links read for it.
          ...(plan.reads ? { reads: plan.reads } : {}),
          // Its cost, asked in the agent's thread, with what it makes.
          approve: (q) => ask(q, q.maximum + extra),
        }),
      );
      if (!jobId) throw new Error('The agent couldn’t start.');
      setChangedMods(null);
      if (items.length) {
        changeMade((list) => [
          ...list,
          {
            key: jobId,
            tag,
            prompt,
            edit: true,
            approved: quoted,
            items,
            at,
            ctx: sent,
          },
        ]);
        for (const x of items) makeItem(jobId, x);
      }
      setAgentRun({
        jobId,
        prompt,
        model: model.name,
        from,
        before,
        approved: quoted,
        ctx: sent,
        ranBefore: !ranRef.current?.error,
        fix: !!fixes,
        ...(branchRef.current ? { branch: branchRef.current.id } : {}),
        ...(plan.reads ? { read: readList(plan.reads) } : {}),
      });
      return true;
    } catch (e) {
      // Declined, canceled, or it couldn't start: kept in the thread with
      // why, nothing spent, to send again from there (as it was sent, when
      // it was canceled before it was read as a question or a change).
      // Stopped for a message steered in, it's read again with that one.
      const declined =
        !!e?.canceled || /canceled before spending/i.test(e?.message || '');
      if (!(turn.quiet && declined))
        setMissed((m) => [
          ...m,
          {
            jobId: 'ask-' + Date.now(),
            prompt,
            why: declined
              ? 'Nothing was spent'
              : e?.message || 'The agent couldn’t start.',
            canceled: declined,
            answer: !!e?.answer,
            plain: !!e?.canceled && !read && !asEdit,
            at,
            ctx: sent,
          },
        ]);
      return true;
    } finally {
      // Its turn in the thread is what it led to now, in this same render.
      if (turnRef.current === turn) turnRef.current = null;
      setPlanning(null);
      setAgentBusy(false);
    }
  }
  const agentState = agentRun && agent ? agent.status(agentRun.jobId) : null;
  const landing = useRef(null);
  const landedRun = useRef(null);
  useEffect(() => {
    if (!agentRun || !agentState) return;
    const st = agentState.status;
    if (['failed', 'nsfw', 'canceled', 'unknown'].includes(st)) {
      const why =
        st === 'canceled'
          ? 'Canceled'
          : agentState.error || 'The agent couldn’t edit the app.';
      if (st !== 'canceled') toast(why, { bad: true });
      setMissed((m) => [
        ...m,
        {
          jobId: agentRun.jobId,
          prompt: agentRun.prompt,
          why,
          canceled: st === 'canceled',
          at: new Date().toISOString(),
          ctx: agentRun.ctx || null,
        },
      ]);
      // What it was making still goes in, in the pictures it replaces.
      setMadeOf(agentRun.jobId, { failed: true });
      setAgentRun(null);
      return;
    }
    if (
      st !== 'completed' ||
      !agentState.asset ||
      landing.current === agentRun.jobId
    )
      return;
    landing.current = agentRun.jobId;
    const run = agentRun;
    let out = agentState.asset;
    (async () => {
      let landed = false;
      try {
        // On a branch, the edit is the branch's next version, where it is
        // (the app showing it, if it's still on it).
        if (run.branch) {
          const b = branchList().find((x) => x.id === run.branch);
          if (b && b.head === run.from.id) moveBranch(b.id, out.id);
          if (branchRef.current?.id !== run.branch) {
            toast(
              `The agent’s edit is on ${b?.name || 'its branch'}: open it there from Version history.`,
              { quiet: true },
            );
            return;
          }
        }
        // The app changed some other way meanwhile: it stays, and the
        // agent's edit is a version of its own.
        if (base.current.id !== run.from.id || textRef.current !== run.before) {
          toast(
            'The agent’s edit is saved as a version of its own: find it in Version history.',
            { quiet: true },
          );
          return;
        }
        // An app of a site lands once the canvas has put what it changed in
        // its colours and content into its design system and data, as the
        // version that's in step with them (finishSite). (Not a branch's,
        // which is kept off the canvas.)
        const settled = run.branch
          ? null
          : await agent.settled?.(run.jobId).catch(() => null);
        if (settled?.asset?.id) out = settled.asset;
        let next =
          settled?.text ?? (await pageText({ id: out.id, url: out.url }));
        // (Changed meanwhile, while that was done.)
        if (textRef.current !== run.before) {
          toast(
            'The agent’s edit is saved as a version of its own: find it in Version history.',
            { quiet: true },
          );
          return;
        }
        // Someone saved while it worked: their changes and its edit go
        // together on top of theirs, so neither drops out.
        let side = run.branch ? null : histRef.current?.sideOf?.(run.from, out);
        try {
          for (let tries = 0; side && tries < 4; tries++) {
            const both = mergedApp(run.before, next, await textOf(side)).text;
            const saved = await onSave({
              asset: side,
              text: both,
              auto: true,
              note: 'The agent’s edit, with changes saved while it worked',
              guard: true,
              also: out,
            });
            if (saved?.asset) {
              out = saved.asset;
              next = both;
              break;
            }
            if (saved?.moved) keepText(saved.moved.id, saved.text);
            side = saved?.moved || null;
          }
        } catch (e) {
          console.warn(
            'Fil: the agent’s edit couldn’t take in what was saved meanwhile.',
            e,
          );
        }
        base.current = out;
        // One step back to before it.
        hist.current.done.push(textRef.current);
        hist.current.undone = [];
        hist.current.saved = next;
        lastMerge.current = null;
        put(next);
        landed = true;
        // If this edit stops an app that ran, the agent fixes it, once.
        landedRun.current = {
          jobId: run.jobId,
          at: Date.now(),
          ranBefore: run.ranBefore,
          fix: run.fix,
        };
        if (!run.branch) await agent.adopt?.(run.from, out);
        const was = new Map(modulesOf(run.before).map((m) => [m.path, m.code]));
        const list = modulesOf(next)
          .filter((m) => was.get(m.path) !== m.code)
          .map((m) => ({ id: m.path, name: nameOf(m.path) }));
        setChangedMods(list);
        setHistTick((t) => t + 1);
        onSaved?.({ asset: out }, next);
      } catch (e) {
        toast(e?.message || 'The agent’s edit couldn’t be opened.', {
          bad: true,
        });
      } finally {
        // Its pictures and videos go in where it put their addresses, or
        // (it didn't land) in the pictures they replace.
        setMadeOf(run.jobId, landed ? { landed: true } : { failed: true });
        setAgentRun(null);
      }
    })();
    // The run's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentState?.status, agentState?.asset?.id]);

  // Messages typed while the agent works (agentQueue.js), as Design's
  // agent has them: each sent in the Agent panel once it's done; one
  // steered in while the message before is still being read or priced
  // stops that one, quietly, and the two are read again as one.
  // (Claude working with Fil's tools on a message holds the rest too.)
  const between =
    status === 'ready' &&
    !!agent &&
    !agentBusy &&
    !agentRun &&
    !approval.asking &&
    !planning &&
    !work.busy;
  // The app's change Claude asked for, working with Fil's tools
  // (server/designChat.js), for a message sent from here: made once, as
  // its edit, with what went with that message.
  useEffect(() => {
    if (!between) return;
    const t = work.turns.findLast((x) => workSent.current.get(x.ask.id)?.ours);
    const r = t?.reply;
    const change = changeOf(r);
    if (!change || changeTaken(r.id) || changing.current === r.id) return;
    changing.current = r.id;
    takeChange(r.id);
    const was = workSent.current.get(t.ask.id);
    setPanel('agent');
    setSeed({
      text: change,
      n: Date.now(),
      send: true,
      edit: true,
      ...(was?.ctx ? { ctx: was.ctx } : {}),
      done: (ok) => {
        changing.current = null;
        if (!ok) forgetChange(r.id);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work.messages, between]);
  const queue = useAgentQueue({
    key: threadKey ? 'design:' + threadKey : null,
    free: between,
    send: (x) =>
      new Promise((done) => {
        setPanel('agent');
        setWide(false);
        setSeed({
          text: x.text,
          ctx: x.with?.ctx || null,
          n: Date.now(),
          send: true,
          done,
        });
      }),
    join: (x) => {
      const t = turnRef.current;
      const now = approval.asking || planning;
      if (!t || t.locked || t.canceled || !now?.prompt) return null;
      t.quiet = true;
      if (approval.asking) approval.asking.answer(false);
      else t.cancel();
      return {
        text: joinText(now.prompt, x.text),
        with: { ctx: joinCtx(now.ctx, x.with?.ctx) },
      };
    },
  });

  /* ---------- its pictures and videos, as they're made ---------- */
  const FAILED = ['failed', 'nsfw', 'canceled', 'cancelled', 'unknown'];
  const statusOf = (x) =>
    x.jobId
      ? (x.kind === 'video' ? videos : images)?.status(x.jobId) || null
      : null;
  // Requests with something still to go in.
  const placing = made.some((m) =>
    m.items.some((x) => !x.placed && !x.lost && !x.done),
  );
  const placingRef = useRef(placing);
  placingRef.current = placing;
  // A picture on its way goes in only while the app is open: closing asks
  // first, as unsaved changes do.
  useEffect(() => onDirty?.(dirty || placing), [dirty, placing, onDirty]);
  /** `from` (an address) as `to` in the data feeding the app too, with the
      alt text at `alt.at` saying `alt.text`, each a new version, the other
      pages it feeds following, so the app stays in step with its data. */
  async function swapInData(from, to, alt = null) {
    const d = dataApi && (await dataApi.of(base.current).catch(() => null));
    for (const src of d?.sources || []) {
      const was = writeData(src.data);
      if (!was.includes(from)) continue;
      let text = was.split(from).join(to);
      if (alt)
        text = writeData(
          setPath(
            readData(
              text,
              src.data.kind || 'json',
              src.asset?.name || src.name,
            ),
            alt.at,
            alt.text,
          ),
        );
      try {
        const out = await onSave({ asset: src.asset, text, auto: true });
        if (out?.asset && dataApi.updatePages)
          await dataApi.updatePages(
            out.asset,
            text,
            new Set([
              ...(studio?.dirty || []),
              ...(studio?.current ? [studio.current] : []),
            ]),
          );
      } catch (e) {
        toast(e?.message || `${src.name} couldn’t take the new picture.`, {
          bad: true,
        });
      }
    }
  }
  const placingNow = useRef(false);
  /** Each picture and video made, once its edit is in (or didn't land),
      in the app: at the address the agent wrote for it, else in place of
      the one it replaces; one with nowhere to go stays on the canvas, and
      the spot of one that couldn't be made stays an empty one. */
  async function placeMade() {
    if (
      placingNow.current ||
      workingRef.current ||
      status !== 'ready' ||
      textRef.current == null
    )
      return;
    placingNow.current = true;
    try {
      for (const m of madeRef.current) {
        if (m.edit && !m.landed && !m.failed) continue;
        for (const x of m.items) {
          if (x.placed || x.lost || x.done) continue;
          // An agent run started meanwhile: its edit comes first.
          if (workingRef.current) return;
          const st = statusOf(x);
          const what = x.kind === 'video' ? 'video' : 'picture';
          const at = makeAddress(m.tag, x.mark);
          if (x.error || FAILED.includes(st?.status)) {
            if (textRef.current.includes(at))
              change((t) => t.split(at).join('facet:slot'));
            await swapInData(at, 'facet:slot');
            setItem(m.key, x.mark, { done: true });
            continue;
          }
          if (!st?.asset) continue;
          const text = textRef.current;
          const from =
            m.landed && text.includes(at)
              ? at
              : x.src.startsWith('facet:asset/') && text.includes(x.src)
                ? x.src
                : null;
          if (!from) {
            setItem(m.key, x.mark, { lost: true });
            continue;
          }
          // Saved at the size its spot needs first (server/webSize.js).
          if (x.kind !== 'video' && !x.sized && images?.webSize) {
            await images.webSize(st.asset, x.size).catch(() => null);
            setItem(m.key, x.mark, { sized: true });
            if (workingRef.current) return;
          }
          const to = `facet:asset/${st.asset.id}`;
          // Put where the picture it replaces was, its alt text says what
          // the new one shows (the agent writes its own where it marks).
          const alt =
            from === x.src && x.altAt && x.alt
              ? { at: x.altAt, text: x.alt }
              : null;
          change((t) => {
            const next = t.split(from).join(to);
            const d = alt && dataOfApp(next);
            return d && getPath(d, alt.at) !== undefined
              ? withReactData(next, plainSet(d, alt.at, alt.text))
              : next;
          });
          await swapInData(from, to, alt);
          setItem(m.key, x.mark, { placed: true });
          toast(`The new ${what} is in.`, { quiet: true });
        }
      }
    } finally {
      placingNow.current = false;
    }
  }
  const placeRef = useRef(placeMade);
  placeRef.current = placeMade;
  const makes = !!(images || videos);
  useEffect(() => {
    if (!placing || !makes) return;
    const t = setInterval(() => placeRef.current(), 1500);
    return () => clearInterval(t);
  }, [placing, makes]);

  /* ---------- what it's built from ---------- */
  const [parts, setParts] = useState({ data: [], system: null });
  // Read again after a version is restored, which has its own copies.
  const [partsTick, setPartsTick] = useState(0);
  // Its design system or data saved while it's shown: read again, and taken
  // in through its history.
  useEffect(() => {
    if (!pulse) return;
    takeNews();
    setPartsTick((t) => t + 1);
    // On each pulse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulse]);
  // Its design system's changes not yet saved run with it, never in its
  // file (systemDraft.js).
  const look = useDraftLook(drafts, parts.system, { active });
  const runDoc = useMemo(() => withLook(srcdoc, look), [srcdoc, look]);
  // What the frame runs: the app as it is, run again only when it must
  // (behind, another draft, or on demand), on the page it was showing.
  const [frameDoc, setFrameDoc] = useState('');
  // The same for the canvas, whose frames each open on their own page.
  const [appDoc, setAppDoc] = useState('');
  const frameLook = useRef(undefined);
  // A run before its pictures' links were signed (a picture just put in)
  // runs again once they are.
  const unsigned = useRef(false);
  const withRoute = (doc) =>
    route.current && /^#[/!]/.test(route.current)
      ? doc.replace(
          /<head\b[^>]*>/i,
          (m) =>
            `${m}<script>location.hash=${JSON.stringify(route.current).replace(/</g, '\\u003c')}</script>`,
        )
      : doc;
  const loadFrame = (doc) => {
    force.current = false;
    patched.current = false;
    liveText.current = shownFor.current;
    frameLook.current = look;
    unsigned.current = !linked.ready;
    // A new run has the changes made in place in it.
    shownLog.current = new Map();
    // (The document it has, after changes made in place: run again.)
    const next = withRoute(doc);
    setFrameDoc((now) => runAgainDoc(now, next));
    setAppDoc((now) => runAgainDoc(now, doc));
  };
  useEffect(() => {
    if (
      runDoc &&
      (!frameDoc ||
        force.current ||
        shownFor.current !== liveText.current ||
        look !== frameLook.current ||
        (unsigned.current && linked.ready))
    )
      loadFrame(runDoc);
    // Run again for these only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runDoc]);
  // A new run starts with a clean slate.
  useEffect(() => setRan(null), [frameDoc]);
  const runAgain = useRef(null);
  runAgain.current = () => {
    if (shownFor.current === textRef.current && runDoc)
      return loadFrame(runDoc);
    force.current = true;
    shownFor.current = textRef.current;
    setShown(withRuntime(textRef.current));
  };
  useEffect(() => {
    if (status !== 'ready' || !active) return;
    let on = true;
    Promise.all([
      dataApi?.of(base.current).catch(() => null),
      system?.of(base.current).catch(() => null),
    ]).then(([d, s]) => {
      if (!on) return;
      setParts({
        data: d?.sources || [],
        system: s?.asset ? s : null,
        read: true,
      });
      // Its data and tokens as their nodes have them now: saved there while
      // this app had changes of its own, they come in here, through its
      // history too, so undo doesn't bring the old ones back.
      const sync = (t) =>
        t == null
          ? t
          : pageInStep(t, {
              system:
                s?.text && s?.node
                  ? { text: s.text, node: s.node, feeding: [s.node] }
                  : null,
              plain: d?.sources?.length ? d.plain : null,
            });
      const cur = textRef.current;
      if (cur == null || workingRef.current || sync(cur) === cur) return;
      const h = hist.current;
      h.done = h.done.map(sync);
      h.undone = h.undone.map(sync);
      put(sync(cur));
      toast(
        `${title || asset.name} has its ${d?.sources?.length ? 'content' : 'design system'} as saved there now. Save to keep it.`,
        { quiet: true },
      );
    });
    return () => {
      on = false;
    };
    // Read again on coming back to it, and once its system's changes are
    // saved or let go.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, active, !!look, partsTick]);

  const working = !!agentRun || agentBusy;
  workingRef.current = working;
  // Pages, as the left panel lists them: an app's own pages in its place
  // (when it lists them), beside its design system and data.
  const sidePages = useMemo(() => {
    const list = studio?.list || [];
    if (!pages) return list;
    const own = pages.map((p) => ({
      key: 'route:' + routePath(p.path),
      name: p.label || routeLabel(p.path),
      kind: 'route',
      ready: true,
      sub: '#' + routePath(p.path),
    }));
    return [
      ...list.filter((p) => p.kind !== 'page'),
      ...own,
      ...list.filter((p) => p.kind === 'page' && p.key !== studio.current),
    ];
  }, [studio?.list, studio?.current, pages]);
  /* ---------- design ---------- */
  // Design mode: the app on the canvas, its elements selected and changed
  // in place, each change written into the code (jsxSource.js, cssEdit.js).
  const designing = mode === 'design' && status === 'ready';
  const [picked, setPicked] = useState(null);
  const pickedRef = useRef(null);
  pickedRef.current = picked;
  // Its options in a bar by it on the canvas (ReactFloatBar.jsx), clear of
  // its text being typed in place.
  const [fbarOn, showFbar] = useFloatBarOn();
  const [typing, setTyping] = useState(false);
  // Another element picked: the one asked about before isn't the focus.
  useEffect(() => {
    if (picked) setElFocus((f) => (f && f.src !== picked.src ? null : f));
  }, [picked]);
  // The app's pages on the canvas, a row each: those it lists (not those
  // with a part of their address a name, /posts/:id), or the app as it
  // opens when it lists none.
  const rowsKey = JSON.stringify(
    (pages || [])
      .map((p) => [routePath(p.path), p.label || routeLabel(p.path)])
      .filter(
        ([path], i, all) =>
          !/[:*]/.test(path) && all.findIndex((x) => x[0] === path) === i,
      ),
  );
  const rows = useMemo(() => {
    const list = JSON.parse(rowsKey);
    return list.length
      ? list.map(([key, name]) => ({ key, name }))
      : [{ key: '/', name: 'Home' }];
  }, [rowsKey]);
  /** The frame `id` ('/about|tablet') the one edited: the selection, and
      the layers it sends, leave the one before. */
  function editFrame(id) {
    const was = activeRef.current;
    if (id === was) return;
    const old = reg.current.shown.get(was);
    old?.postMessage({ filDesign: 'select', src: null }, '*');
    old?.postMessage({ filDesign: 'layers', on: false }, '*');
    activeRef.current = id;
    setActiveId(id);
    setPicked(null);
    setLayers(null);
    setCompSel(null);
    reg.current.shown
      .get(id)
      ?.postMessage({ filDesign: 'layers', on: true }, '*');
    const at = routeOfFrame(id);
    route.current = '#' + at;
    setRouteNow(at);
    const got = linksBy.current.get(id);
    setLinks(got?.links || []);
    shownPics.current = got?.pictures || [];
  }
  // On the canvas, a frame of the page shown is the one edited (once its
  // pages are read: one it opened at is
  // among them).
  useEffect(() => {
    if (
      mode !== 'design' ||
      text == null ||
      (activeId && rows.some((r) => r.key === routeOfFrame(activeId)))
    )
      return;
    const at = rows.some((r) => r.key === routeNow) ? routeNow : rows[0].key;
    editFrame(frameId(at, 'base'));
    if (at !== '/') setGoTo({ key: at, seq: Date.now() });
    // On the rows, and coming to the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, rows, text == null]);
  // Its page's module is the one open: what Code opens on, and the agent
  // looks at, with nothing selected.
  useEffect(() => {
    if (mode !== 'design') return;
    const p = pages?.find((x) => routePath(x.path) === routeNow);
    if (p?.module && mods.some((m) => m.path === p.module)) setSel(p.module);
    // On the page, once the app has opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, routeNow, status]);
  /* ---------- layers ---------- */
  // The frame edited's layers (reactLayers.js), and the component chosen in
  // them ({ id, first }: it shows selected while its first element is).
  const [layers, setLayers] = useState(null);
  const [wording, setWording] = useState(false);
  // The motion timeline under the canvas (⇧T): its frame has run again, its
  // stage was pressed, and a motion to play once the app has run with it.
  const [timeline, setTimeline] = useState(false);
  const [ranTick, setRanTick] = useState(0);
  const [restTick, setRestTick] = useState(0);
  const motionAfterRun = useRef(null);
  const [compSel, setCompSel] = useState(null);
  // The left panel: Layers, Insert or Find.
  const [left, setLeft] = useState('layers');
  // Find (⌘F): words in the app's code (findJsx.js).
  const [find, setFind] = useState({
    open: true,
    query: '',
    to: '',
    matchCase: false,
    cur: null,
    run: null,
  });
  const [findAsk, setFindAsk] = useState(0);
  const pickedId = picked ? `${picked.src}#${picked.idx || 0}` : null;
  const layerOn = compSel && compSel.first === pickedId ? compSel.id : pickedId;
  const comp =
    compSel && layerOn === compSel.id
      ? findLayer(layers || [], compSel.id)?.node || null
      : null;
  // The selection asked for in Layers, shown on the canvas once its frame
  // says where it is.
  const [reveal, setReveal] = useState(null);
  /** Layer `n` selected on the canvas (a component its first element), or
      nothing. */
  function selectLayer(n) {
    if (!n) {
      tell({ filDesign: 'select', src: null });
      setPicked(null);
      setCompSel(null);
      return;
    }
    const first = firstElement(n);
    if (!first) return;
    setCompSel(n.comp ? { id: n.id, first: first.id } : null);
    tell({ filDesign: 'select', src: first.src, idx: first.idx });
    setReveal({ seq: Date.now(), src: first.src, idx: first.idx });
  }
  const hoverLayer = (n) => {
    const first = n && firstElement(n);
    tell({ filDesign: 'hover', src: first?.src || null, idx: first?.idx || 0 });
  };
  /** Module `path` open in Code at line `line`. */
  function openCode(path, line = 1) {
    if (!mods.some((m) => m.path === path)) return false;
    setSel(path);
    setPanel('code');
    requestAnimationFrame(() => requestAnimationFrame(() => toLine(line)));
    return true;
  }
  /** Where element `src` (src/App.jsx:3) is written: { path, line }. */
  function writtenAt(src) {
    const i = String(src).lastIndexOf(':');
    const path = src.slice(0, i),
      code = mods.find((m) => m.path === path)?.code;
    const e =
      code != null && jsxElements(code, path)?.[Number(src.slice(i + 1))];
    return e ? { path, line: code.slice(0, e.start).split('\n').length } : null;
  }
  /** Layer `n`'s code: a component where it's defined, an element where
      it's written. */
  function openLayer(n) {
    if (n?.comp)
      return (
        n.file &&
        openCode(
          n.file,
          definedAt(mods.find((m) => m.path === n.file)?.code, n.name),
        )
      );
    const at = n?.src && writtenAt(n.src);
    if (at) openCode(at.path, at.line);
  }
  /** The mode shown. Code opens where what's selected is written (a
      component where it's defined), or on the page shown's module. */
  function toMode(m) {
    if (m === mode) return;
    if (m === 'design') {
      setMode('design');
      setWide(false);
      if (panel === 'code') setPanelNow('design');
      // The page Code showed, on the canvas.
      if (
        rows.some((r) => r.key === routeNow) &&
        routeOfFrame(activeRef.current) !== routeNow
      ) {
        editFrame(frameId(routeNow, 'base'));
        setGoTo({ key: routeNow, seq: Date.now() });
      }
      return;
    }
    if (comp) return void (openLayer(comp) || setPanel('code'));
    const at = picked && writtenAt(picked.src);
    if (at) return void openCode(at.path, at.line);
    setPanel('code');
  }
  const tint = () =>
    getComputedStyle(document.documentElement)
      .getPropertyValue('--accent')
      .trim() || '#7b6cff';
  useEffect(() => {
    tell({ filDesign: 'mode', on: designing, tint: tint() });
    if (!designing) setPicked(null);
    // Its mode follows the panel; a new run hears it when it's ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designing]);
  // The element picked: its module, its number there, and its JSX.
  const at = picked?.src?.lastIndexOf(':') ?? -1;
  const srcPath = at > 0 ? picked.src.slice(0, at) : null;
  const srcK = at > 0 ? Number(picked.src.slice(at + 1)) : -1;
  const srcCode = srcPath ? mods.find((m) => m.path === srcPath)?.code : null;
  const srcEls = useMemo(
    () => (srcCode == null ? null : jsxElements(srcCode, srcPath)),
    [srcCode, srcPath],
  );
  const el = srcEls?.[srcK] || null;
  const vars = useMemo(() => (text == null ? [] : tokensOf(text)), [text]);
  /** The stylesheet for module `path`'s own rules: one it imports, its
      namesake beside it (imported), the app's index.css, or a new one. */
  function sheetFor(path) {
    const dir = path.split('/').slice(0, -1);
    const code = mods.find((m) => m.path === path)?.code || '';
    for (const m of code.matchAll(/import\s+['"](\.{1,2}\/[^'"]+\.css)['"]/g)) {
      const parts = [...dir];
      for (const x of m[1].split('/'))
        if (x === '..') parts.pop();
        else if (x !== '.') parts.push(x);
      if (mods.some((y) => y.path === parts.join('/')))
        return { path: parts.join('/') };
    }
    const same = path.replace(/\.\w+$/, '.css');
    if (mods.some((y) => y.path === same))
      return { path: same, importIt: `./${nameOf(same)}` };
    if (mods.some((y) => y.path === 'src/index.css'))
      return { path: 'src/index.css' };
    return { path: same, importIt: `./${nameOf(same)}` };
  }
  // The breakpoint of the frame edited on the canvas: its changes go in
  // rules for that width, as the page editor's breakpoints do (Tablet's
  // apply up to 1199px, Phone's up to 809px), Desktop's in the rules
  // themselves.
  const editBp =
    designing && activeId
      ? activeId.slice(activeId.lastIndexOf('|') + 1)
      : 'base';
  const widthOf = (bp) => BREAKPOINTS.find((b) => b.id === bp)?.max || null;
  /** Where a change to property `prop` of the element picked goes, in
      `text` (the app as it is, or as a batch of changes has it so far):
      the rule styling it (when it's the element's own), its own class's
      rule (one made, with a class, when it has none), or its inline style
      when no rule of its own would win. At Tablet or Phone, its class's
      rule for that width: an inline style or an !important rule wins over
      it at every width, so then its value is !important too. */
  function styleTarget(prop, text = textRef.current) {
    if (!picked) return null;
    const ms = modulesOf(text || '');
    const code = ms.find((m) => m.path === srcPath)?.code;
    const e = code != null ? jsxElements(code, srcPath)?.[srcK] || null : null;
    if (!e) return null;
    const css = ms.filter((m) => m.style);
    const max = widthOf(editBp);
    const want = max ? [`(max-width: ${max}px)`] : [];
    const src = picked.from?.[(LONGHANDS[prop] || [prop])[0]];
    if (src?.inline && !max) return { inline: true, module: srcPath };
    // (One its code works out: at a width, a class it always has, or one
    // of its own written into it.)
    const worked = classesOf(e) == null;
    const classes = worked ? fixedClassesOf(e) : classesOf(e);
    const last = (sel) =>
      String(sel || '')
        .split(/[\s>+~]+/)
        .at(-1) || '';
    if (
      src?.module &&
      css.some((m) => m.path === src.module) &&
      (classes || []).some((c) =>
        new RegExp(`\\.${c.replace(/[^\w-]/g, '')}(?![\\w-])`).test(
          last(src.matched),
        ),
      )
    )
      return {
        module: src.module,
        selector: src.selector,
        context: max ? want : src.context || [],
        count: picked.counts?.[src.selector],
        imp: !!(max && src.imp),
      };
    // An !important rule styling it wins over a rule or style of its own
    // unless that's !important too.
    const imp = !!src?.imp || (!!max && !!src?.inline);
    if (worked && !max) return { inline: true, module: srcPath, imp };
    let cls = null,
      module = null,
      add = null;
    for (const c of [...classes].reverse()) {
      const m = css.find((x) => findRule(x.code, '.' + c));
      if (m) {
        cls = c;
        module = m.path;
        break;
      }
    }
    if (!cls) cls = classes.at(-1) || null;
    if (!cls) {
      // A class of its own, named for its module and tag: hero__h1.
      const base = kebab(pascal(nameOf(srcPath))) || 'app';
      const taken = (c) => ms.some((m) => m.code.includes(c));
      cls = `${base}__${e.name.toLowerCase()}`;
      for (let i = 2; taken(cls); i++)
        cls = `${base}__${e.name.toLowerCase()}-${i}`;
      add = cls;
    }
    const sheet = module ? { path: module } : sheetFor(srcPath);
    let selector = '.' + cls;
    const count = add ? picked.count : picked.counts?.[selector];
    // It has to win over the rule styling it now.
    if (src?.spec && cmpSpec(specificity(selector), src.spec) <= 0) {
      const prefix = String(src.matched || '')
        .replace(/[^\s>+~]+$/, '')
        .trim();
      selector = prefix ? `${prefix} .${cls}` : selector;
      if (cmpSpec(specificity(selector), src.spec) <= 0)
        return max
          ? {
              module: sheet.path,
              selector,
              context: want,
              add,
              importIt: sheet.importIt,
              imp: true,
              count,
            }
          : { inline: true, module: srcPath, imp };
    }
    return {
      module: sheet.path,
      selector,
      context: want,
      add,
      importIt: sheet.importIt,
      imp,
      count,
    };
  }
  const shownTarget = picked && el ? styleTarget('color') : null;
  /** Changes to the picked element's styles (`map`: property → value; ''
      or null takes it out), written into its code as one undo step and
      shown in the preview at once; `o.merge` folds a drag into one step. */
  function designStyles(map, o) {
    if (workingRef.current || !picked) return;
    const list = Object.entries(map || {}).map(([p, v]) => [
      p,
      v === '' ? null : v,
    ]);
    // A value is a value: nothing that would end its rule or the sheet.
    if (list.some(([, v]) => v != null && /[;{}<>]|\/\*/.test(String(v))))
      return toast('That value can’t be used here.', { bad: true });
    const before = textRef.current;
    let next = before;
    const fwd = [],
      back = [];
    for (const [prop, value] of list) {
      const out = styleStep(next, prop, value);
      if (out?.error) return toast(out.error, { quiet: true });
      if (!out) continue;
      next = out.next;
      fwd.push(...out.fwd);
      back.unshift(...out.back);
    }
    if (next === before) return;
    for (const m of fwd) tell(m);
    // (A preview still behind runs again, as it is now.)
    if (liveText.current === before) liveText.current = next;
    const merged = change(
      () => next,
      o?.merge ? `design:${picked.src}:${list.map(([p]) => p).join()}` : null,
    );
    if (textRef.current !== next) return;
    steps.current.add(before, next, back, fwd, merged);
    const was =
      setNow.current.text === before &&
      setNow.current.src === picked.src &&
      setNow.current.at === activeId
        ? setNow.current.vals
        : {};
    setNow.current = {
      text: next,
      src: picked.src,
      at: activeId,
      vals: { ...was, ...Object.fromEntries(list) },
    };
  }
  // The values the last changes set in the frame edited, while the code is
  // as they left it: an arrow key pressed again steps on from them, before
  // the frame has told what they are now.
  const setNow = useRef({ text: null, src: null, at: null, vals: {} });
  const setHere = (src) =>
    setNow.current.text === textRef.current &&
    setNow.current.src === src &&
    setNow.current.at === activeId;
  /** A change to the picked element's `prop` (designStyles). */
  const designStyle = (prop, value, o) => designStyles({ [prop]: value }, o);
  /** One property's change on `text`: { next, fwd, back } (what it tells
      the preview, and what takes that back), or { error }. */
  function styleStep(text, prop, raw) {
    const t = styleTarget(prop, text);
    if (!t || t.error) return t;
    let value = raw;
    if (t.imp && value != null && !/!\s*important/i.test(value))
      value = `${value} !important`;
    const clear = LONGHANDS[prop] || [];
    let next = text;
    const codeOf = (path) => modulesOf(next).find((m) => m.path === path)?.code;
    const elNow = () =>
      jsxElements(codeOf(srcPath) || '', srcPath)?.[srcK] || null;
    if (t.inline) {
      // (A shorthand holding var() gives it its value: what it sets.)
      const had = picked.from?.[clear[0] || prop];
      const out = styleChange(codeOf(srcPath), srcPath, srcK, prop, value, {
        clear,
        covers: cssCovers,
        gives: cssGives,
        had: had?.via ? had : null,
      });
      if (!out)
        return {
          error:
            'This element’s style is worked out by its code: change it there.',
        };
      next = withModule(next, srcPath, out.code);
      const inline = ([p, v]) => ({
        filDesign: 'inline',
        src: picked.src,
        prop: p,
        value: v,
      });
      patched.current = true;
      return { next, fwd: out.fwd.map(inline), back: out.back.map(inline) };
    }
    if (t.add) {
      const e = elNow();
      const code = e && withClass(codeOf(srcPath), e, t.add);
      if (!code)
        return {
          error:
            'This element’s classes are worked out by its code: change it there.',
        };
      next = withModule(next, srcPath, code);
      patched.current = true;
    }
    // Its stylesheet imported where it's used, when it's a new one.
    if (
      t.importIt &&
      !new RegExp(`['"]${t.importIt.replace(/[.]/g, '\\.')}['"]`).test(
        codeOf(srcPath),
      )
    )
      next = withModule(
        next,
        srcPath,
        withImport(codeOf(srcPath), `import '${t.importIt}';`, srcPath),
      );
    const was = codeOf(t.module) ?? '';
    const css = setDeclAt(was, t, prop, value, { clear });
    next = withModule(next, t.module, css);
    const sheet = (c) => ({
      filDesign: 'sheet',
      module: t.module,
      css: withLinks(c, asset.workspace_id),
    });
    return {
      next,
      fwd: [
        ...(t.add ? [{ filDesign: 'class', src: picked.src, add: t.add }] : []),
        sheet(css),
      ],
      back: [
        sheet(was),
        ...(t.add
          ? [{ filDesign: 'class', src: picked.src, remove: t.add }]
          : []),
      ],
    };
  }
  /** The picked element's attributes (`map`, by their HTML names: a value,
      '' for a boolean one, or null to take it out), written into its JSX;
      the app runs again with them. */
  function designAttrs(map) {
    if (picked) attrsAt(srcPath, srcK, map);
  }
  /** Element `k` of module `path` with attributes `map` (as designAttrs
      takes them) written into its JSX, as one undo step; the app runs
      again with them. Whether they were. */
  function attrsAt(path, k, map) {
    if (workingRef.current) return false;
    const before = codeOf(path);
    if (before == null) return false;
    let code = before;
    for (const [name, value] of Object.entries(map || {})) {
      if (
        value != null &&
        /[<>{}]/.test(String(value)) &&
        name !== 'alt' &&
        name !== 'title' &&
        name !== 'aria-label'
      )
        return (toast('That value can’t be used here.', { bad: true }), false);
      const e = jsxElements(code, path)?.[k];
      const out =
        e && withAttr(code, e, name, value == null ? null : String(value));
      if (out == null)
        return (
          toast(
            `Its ${name} is worked out by its code, so it’s changed there.`,
            { quiet: true },
          ),
          false
        );
      code = out;
    }
    if (code === before) return false;
    quick.current = true;
    change((t) => withModule(t, path, code));
    return true;
  }
  /** A font picked in the Text section (pickFont): a Google font's link,
      or a workspace font's faces, in the app's head once, then the font. */
  function designFont(stack, load) {
    if (workingRef.current || !picked) return;
    const head = (t, tag, has) =>
      has(t) || !/<\/head>/i.test(t)
        ? t
        : t.replace(/<\/head>/i, `${tag}\n</head>`);
    if (typeof load === 'string' && load) {
      const href = fontLink(load);
      change((t) =>
        head(
          t,
          `<link rel="stylesheet" href="${href.replace(/"/g, '&quot;')}">`,
          (x) => x.includes(href),
        ),
      );
      quick.current = true;
    } else if (load?.name && load.faces) {
      change((t) =>
        head(
          t,
          `<style data-fil-font="${String(load.name).replace(/"/g, '')}">${load.faces}</style>`,
          (x) => x.includes(`data-fil-font="${load.name}"`),
        ),
      );
      quick.current = true;
    }
    designStyle('font-family', stack);
  }
  // What the page editor's sections ask of the element (ReactInspector's
  // pageProps): its styles in one undo step, an arrow key's step on a
  // field, hiding it, a font, its attributes, a picture from the library.
  const inspectorApi = {
    // Quick words, as a page's (server/quickWords.js).
    wording,
    rewrite: images?.words ? (way) => rewriteOwn(way) : null,
    canRewrite: () => !!(el && ownText(el)?.trim()),
    writeAlt: images?.altText ? () => writeAltHere() : null,
    motionTimeline: () => setTimeline(true),
    // The selection's `kind` of motion played once on the stage: now, and
    // again when the app has run with the change that set it.
    motionPreview: (kind) => {
      const src = pickedRef.current?.src;
      if (!src) return;
      motionAfterRun.current = { src, kind, until: Date.now() + 2000 };
      toFrame({ filDesign: 'motion', src, kind });
    },
    style: (p, v, o) => designStyles({ [p]: v }, o),
    styles: (map, o) => designStyles(map, o),
    stepEach: (props, by, o = {}) => {
      const st = pickedRef.current?.styles || {};
      const own = setHere(pickedRef.current?.src) ? setNow.current.vals : {};
      const map = {};
      for (const p of props) {
        const from = [own[p], st[p]].find((v) => parseLen(v)) || '0px';
        const n0 = parseLen(stepLen(from, by, 'px'));
        if (!n0) continue;
        let n = n0.n;
        if (o.min != null) n = Math.max(o.min, n);
        if (o.max != null) n = Math.min(o.max, n);
        if (n !== parseLen(from).n) map[p] = fmtNum(n, 3) + (n0.u || 'px');
      }
      if (Object.keys(map).length) designStyles(map, o);
    },
    toggleHidden: () =>
      designStyle(
        'display',
        pickedRef.current?.styles?.display === 'none' ? null : 'none',
      ),
    font: designFont,
    // Fil's image tools on the picture, when it's written as a library file.
    editPicture: images?.editFor ? (anchor) => pictureMenu(anchor) : null,
    regenerating: (id) => making[id] || null,
    // A shader behind it (shaders.js): the attribute, the holder it needs and
    // a gradient of its colours for where nothing draws it.
    shader: (value, o) => {
      const was = attrsOf(el || { attrs: {} }).find(
        ([n]) => n === 'data-fil-shader',
      )?.[1];
      const fall = (v) => shaderFallback(resolveShader(v).colors);
      designAttrs({ 'data-fil-shader': value });
      if (value == null) {
        if (
          was != null &&
          (picked?.from?.['background-image']?.value || '').startsWith(
            'linear-gradient',
          )
        )
          designStyles({ 'background-image': null }, o);
        return;
      }
      designStyles(
        {
          position: 'relative',
          isolation: 'isolate',
          'background-image': fall(value),
        },
        o,
      );
    },
    attr: (n, v) => designAttrs({ [n]: v }),
    attrs: designAttrs,
    pickImage: (cb) => {
      // A picture its code works out (from its data, say) is changed there.
      if (el && !attrsOf(el).some(([n]) => n === 'src'))
        return toast(
          'This picture comes from its code, so it’s changed there.',
          {
            quiet: true,
            ...(parts.data[0]
              ? {
                  action: {
                    label: 'Edit in data',
                    run: () => studio?.openFile?.(parts.data[0].asset),
                  },
                }
              : {}),
          },
        );
      setPicker({ cb });
    },
    page: {
      // Its colours, fonts and sizes are its design system's.
      setVar: () =>
        toast(
          'Its colours, fonts and sizes come from its design system: change them there.',
          {
            quiet: true,
            ...(parts.system
              ? {
                  action: {
                    label: 'Open it',
                    run: () => studio?.openFile?.(parts.system.asset),
                  },
                }
              : {}),
          },
        ),
    },
  };
  // A picture being picked from the library (ContentSection's Replace…).
  const [picker, setPicker] = useState(null);
  // The element as the inspector and the floating bar show it: as the
  // frame last told it, with the values changes set since (it tells them
  // a moment later), so a field's arrow keys step on from them.
  const fresh =
    picked && setNow.current.text === text && setHere(picked.src)
      ? Object.entries(setNow.current.vals).filter(([, v]) => v != null)
      : [];
  const inspected = fresh.length
    ? {
        ...picked,
        styles: {
          ...picked.styles,
          ...Object.fromEntries(fresh.filter(([, v]) => parseLen(v))),
        },
        from: {
          ...picked.from,
          ...Object.fromEntries(
            fresh.map(([p, v]) => [
              p,
              { ...picked.from?.[p], value: v, bind: null },
            ]),
          ),
        },
      }
    : picked;
  // The app's fonts, as the floating bar has them: those it loads and its
  // design system's (ReactFloatBar.jsx).
  const appFonts = picked
    ? [
        ...new Set([
          ...(picked.fonts || []),
          ...(vars || [])
            .filter(
              (v) => v.type === 'fontFamily' && !/^\s*var\(/.test(v.value),
            )
            .map((v) => familyOf(v.value)),
        ]),
      ].filter(Boolean)
    : [];
  /** The picked element's own text set to `text`, in its code and in the
      preview (unless it was typed there). */
  function designText(
    text,
    { typed = false, src = picked?.src, was = null } = {},
  ) {
    if (workingRef.current || !src) return;
    const i = src.lastIndexOf(':');
    const path = src.slice(0, i),
      k = Number(src.slice(i + 1));
    const code = modulesOf(textRef.current).find((m) => m.path === path)?.code;
    const e = code != null && jsxElements(code, path)?.[k];
    const out = e && withText(code, e, text);
    // A text from the data: there.
    if (!out && src === picked?.src && dataPaths.length === 1)
      return void designDataText(dataPaths[0], text);
    if (!out) {
      // Typed in place: the preview shows it as it was again.
      if (typed && was != null) tell({ filDesign: 'text', src, text: was });
      return toast(
        'This text comes from the app’s data or code, so it’s changed there.',
        { quiet: true },
      );
    }
    const before = textRef.current;
    const next = withModule(before, path, out);
    if (!typed) tell({ filDesign: 'text', src, text });
    patched.current = true;
    if (liveText.current === before) liveText.current = next;
    change(() => next);
    // Undo shows the text it had there (typed over, or as picked).
    const had = typed
      ? was
      : pickedRef.current?.src === src
        ? pickedRef.current.text
        : null;
    if (textRef.current === next)
      steps.current.add(
        before,
        next,
        had == null ? null : [{ filDesign: 'text', src, text: had }],
        [{ filDesign: 'text', src, text }],
      );
  }
  // The data a worked-out text shows, by where it is in the data
  // (site.intro, features.0.title): for an item a list repeats, the one at
  // its place in the list when the words alone don't say.
  const dataPaths = useMemo(() => {
    const want = picked?.text?.trim();
    if (!want || (el && ownText(el) != null)) return [];
    const out = [];
    const look = (v, path) => {
      if (out.length > 8) return;
      if (
        (typeof v === 'string' && v.trim() === want) ||
        (typeof v === 'number' && String(v) === want)
      )
        out.push(path);
      else if (Array.isArray(v))
        v.forEach((x, i) => look(x, path ? `${path}.${i}` : String(i)));
      else if (v && typeof v === 'object')
        for (const [k, x] of Object.entries(v))
          look(x, path ? `${path}.${k}` : k);
    };
    look(dataOfApp(text), '');
    const mine =
      out.length > 1
        ? out.filter((p) => `.${p}.`.includes(`.${picked.idx || 0}.`))
        : [];
    return mine.length === 1 ? mine : out.slice(0, 4);
  }, [picked?.text, picked?.idx, el, text]);
  /** Text `text` for what shows the data at `path` (features.0.title), in
      the app's data: one undo step, the app runs again with it, and on
      save it goes into the data files it's built from (pushData). */
  function designDataText(path, text) {
    if (workingRef.current) return;
    const before = textRef.current;
    const d = dataOfApp(before);
    const had = d ? getPath(d, path) : undefined;
    if (typeof had !== 'string' && typeof had !== 'number')
      return toast(
        'This text is worked out by the app’s code, so it’s changed there.',
        { quiet: true },
      );
    // A number stays a number.
    const value =
      typeof had === 'number' && /^-?\d+(\.\d+)?$/.test(text.trim())
        ? Number(text)
        : text;
    if (value === had) return;
    dataTouched.current.add(path);
    quick.current = true;
    change(() => withReactData(before, plainSet(d, path, value)));
  }
  // Selected once the app has run again, after a change to its structure.
  const pendingSel = useRef(null);
  /* ---------- structure ---------- */
  // What stays where it's written, and why, in a sentence (jsxStructure.js).
  const FIXED = {
    return: (stem) =>
      `This is what ${stem} is built in, so it stays. Change it in its code, or remove ${stem} where it’s used.`,
    list: () =>
      'This is repeated for each item of a list. Change the list in its data or its code.',
    expr: () =>
      'This shows when a condition in the code is met, so it’s changed there.',
    gone: () => 'That isn’t in the code any more.',
    itself: () => 'It can’t go inside itself.',
    hold: () => 'That can’t hold other elements.',
  };
  const codeOf = (path) =>
    modulesOf(textRef.current || '').find((m) => m.path === path)?.code;
  const atOf = (src) => {
    const i = String(src).lastIndexOf(':');
    return { path: src.slice(0, i), k: Number(src.slice(i + 1)) };
  };
  /** A structural change to module `path`: `fn(code)` gives { code, at }
      or { error }. One undo step; the app runs again at once, and the
      element it leaves (`at`, where it starts now) is selected once it
      has. */
  function restructure(path, fn, also) {
    if (workingRef.current) return false;
    const code = codeOf(path);
    if (code == null) return false;
    const out = fn(code);
    if (!out?.code) {
      const say = FIXED[out?.error]?.(pascal(nameOf(path)));
      if (say) toast(say, { quiet: true });
      return false;
    }
    const k = out.at != null ? indexAt(out.code, path, out.at) : -1;
    pendingSel.current = k >= 0 ? { src: `${path}:${k}`, idx: 0 } : null;
    tell({ filDesign: 'select', src: null });
    setPicked(null);
    setCompSel(null);
    quick.current = true;
    change((t) => {
      const next = withModule(t, path, out.code);
      return also ? also(next) : next;
    });
    return true;
  }
  /** Where component layer `node` is used in the code ({ path, k }): in
      the modules of the elements around it, nearest first, by its order
      among the same component's layers when it's used more than once. */
  function instanceOf(node) {
    const found = findLayer(layers || [], node.id);
    if (!found) return null;
    const up = [...found.path].reverse();
    const paths = [
      ...new Set([
        ...up.filter((n) => n.src).map((n) => atOf(n.src).path),
        ...up.filter((n) => n.comp && n.file).map((n) => n.file),
      ]),
    ];
    const same = [];
    const look = (xs) => {
      for (const x of xs || []) {
        if (x.comp && x.name === node.name) same.push(x.id);
        look(x.kids);
      }
    };
    look(layers);
    for (const path of paths) {
      const code = codeOf(path);
      const at =
        code == null
          ? []
          : (jsxElements(code, path) || [])
              .map((e, k) => (e.name === node.name ? k : -1))
              .filter((k) => k >= 0);
      if (!at.length) continue;
      if (at.length === 1) return { path, k: at[0] };
      const n = same.indexOf(node.id);
      return same.length === at.length && n >= 0 ? { path, k: at[n] } : null;
    }
    return null;
  }
  /** Where layer `n` is written: a component where it's used, an element
      where it's written; or { error }. */
  const layerAt = (n) =>
    n.comp
      ? instanceOf(n) || {
          error: `Fil can’t tell where this ${n.name} is used in the code, so change it there.`,
        }
      : atOf(n.src);
  /** Where what's selected is written, or null. */
  const selectedAt = () =>
    comp
      ? layerAt(comp)
      : pickedRef.current
        ? atOf(pickedRef.current.src)
        : null;
  const refuse = (s) =>
    s?.error ? (toast(s.error, { quiet: true }), true) : !s;
  /* ---------- components ---------- */
  // The component selected in Layers, or the nearest one the selection is
  // in, as the inspector shows it (ReactInspector's ComponentSection): the
  // props it's given where it's used, those it declares (with their
  // defaults), and the text it holds there.
  const compData = useMemo(() => {
    if (!picked || !layers) return null;
    // (Not the app or a page: each is there once, and what's in it is the
    // page's own.)
    const pageMods = new Set(
      (pages || []).map((p) => p.module).filter(Boolean),
    );
    const part = (n) =>
      n.comp && n.name !== 'App' && !(n.file && pageMods.has(n.file));
    const node =
      comp ||
      [...(findLayer(layers, pickedId)?.path || [])].reverse().find(part) ||
      null;
    if (!node) return null;
    if (!comp) {
      let count = 0;
      const look = (xs) => {
        for (const x of xs || []) {
          if (x.comp && x.name === node.name) count++;
          look(x.kids);
        }
      };
      look(layers);
      return { node, root: false, count };
    }
    const at = instanceOf(node);
    const code = at && codeOf(at.path);
    const e = code != null ? jsxElements(code, at.path)?.[at.k] || null : null;
    const given = e ? propsOf(e, code) : [];
    const decl = node.file
      ? declaredProps(codeOf(node.file) || '', node.name, node.file)
      : null;
    const declared = (n) => decl?.props.find((d) => d.name === n) || null;
    // What each is as the app runs (a spread's, a default's); an object it's
    // given from the data, where it is there (which item of a list this
    // one is, among the same component's beside it).
    const now = node.props || {};
    const sibs =
      findLayer(layers, node.id)
        ?.path.at(-1)
        ?.kids?.filter((k) => k.comp && k.name === node.name) || [];
    const data = dataOfApp(text);
    const fromData = (v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? dataPathOf(data, v, Math.max(0, sibs.indexOf(node)))
        : null;
    const props = [
      ...given.map((p) => {
        const at = p.kind === 'code' ? fromData(now[p.name]) : null;
        // (From the data: its fields, each changed there.)
        if (at)
          return {
            name: p.name,
            kind: 'data',
            at,
            code: p.code,
            fields: Object.entries(now[p.name]).map(([key, value]) => ({
              key,
              kind:
                typeof value === 'number'
                  ? 'number'
                  : typeof value === 'boolean'
                    ? 'yes'
                    : 'text',
              value,
            })),
            given: true,
            declared: !!declared(p.name),
            def: null,
          };
        return {
          ...p,
          given: true,
          declared: !!declared(p.name),
          def: declared(p.name)?.def || null,
          now: now[p.name],
        };
      }),
      ...(decl?.props || [])
        .filter(
          (d) => d.name !== 'children' && !given.some((p) => p.name === d.name),
        )
        .map((d) => {
          const v = now[d.name];
          const kind =
            typeof v === 'boolean' || d.def?.kind === 'yes'
              ? 'yes'
              : typeof v === 'number' || d.def?.kind === 'number'
                ? 'number'
                : 'text';
          return {
            name: d.name,
            kind,
            value:
              kind === 'yes'
                ? typeof v === 'boolean'
                  ? v
                  : !!d.def?.value
                : null,
            def: d.def,
            now: v,
            given: false,
            declared: true,
          };
        }),
    ];
    // (One a list repeats takes what's set here in every item.)
    const list = !!e && jsxPlaces(code, at.path)?.[at.k]?.place === 'list';
    return {
      node,
      root: true,
      where: at?.path || null,
      written: !!e,
      list,
      spread: !!e?.spread,
      props,
      text: e ? ownText(e) : null,
    };
    // (instanceOf, codeOf and the data read the app as it is: `text`.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked?.src, pickedId, comp, layers, text, pages]);
  const compPanel = compData && {
    ...compData,
    name: compData.node.name,
    onSelect: () => selectLayer(compData.node),
    onProp: (name, v) => designProp(compData.node, name, v),
    onText: (t) => designProp(compData.node, null, t),
    onField: (p, key, v) =>
      p.kind === 'data'
        ? designDataText(`${p.at}.${key}`, String(v))
        : designProp(compData.node, p.name, v, key),
    onData: parts.data[0]
      ? () => studio?.openFile?.(parts.data[0].asset)
      : null,
    onMain: compData.node.file ? () => openLayer(compData.node) : null,
  };
  /** Prop `name` of component layer `node` set to `value` (null takes it
      out), where it's used, or (no name) the text it holds there: one
      undo step, and the app runs again with it. */
  function designProp(node, name, value, field = null) {
    if (workingRef.current) return;
    const at = instanceOf(node);
    const code = at && codeOf(at.path);
    const e = code != null ? jsxElements(code, at.path)?.[at.k] : null;
    if (!e)
      return toast(
        `Fil can’t tell where this ${node.name} is used in the code, so change it there.`,
        { quiet: true },
      );
    // (A field of an object prop: { title: … }.)
    const out =
      name == null
        ? withText(code, e, value)
        : field != null
          ? withPropField(code, e, name, field, value)
          : withProp(code, e, name, value);
    if (out == null)
      return toast(
        name == null
          ? 'Its text is worked out by its code, so it’s changed there.'
          : `Its ${name} is worked out by its code, so it’s changed there.`,
        { quiet: true },
      );
    if (out === code) return;
    quick.current = true;
    change((t) => withModule(t, at.path, out));
  }
  /** Layer or element `s` ({ path, k }) deleted. */
  function removeNode(s) {
    if (!refuse(s)) restructure(s.path, (c) => removeAt(c, s.path, s.k));
  }
  /** `s` copied right after itself, the copy selected. */
  function duplicateNode(s) {
    if (!refuse(s)) restructure(s.path, (c) => duplicateAt(c, s.path, s.k));
  }
  /** `s` moved past the element beside it (`dir` -1 up, 1 down). */
  function stepNode(s, dir) {
    if (refuse(s)) return;
    restructure(s.path, (c) => {
      const t = siblingOf(c, s.path, s.k, dir);
      return t < 0
        ? { error: 'same' }
        : moveAt(c, s.path, s.k, t, dir < 0 ? 'before' : 'after');
    });
  }
  /** `from` moved `where` ('before', 'after', 'inside') `to`, both
      { path, k }: within the module they're written in. */
  function moveNode(from, to, where) {
    if (refuse(from) || refuse(to)) return;
    if (from.path !== to.path)
      return toast(
        `Elements move within the file they’re written in, and this one is in ${nameOf(from.path)}: move it in the code.`,
        { quiet: true },
      );
    restructure(from.path, (c) => moveAt(c, from.path, from.k, to.k, where));
  }
  /** Something from Insert, added inside the selection when it's a box,
      after it otherwise, or to the page shown with nothing selected. */
  /** What an Insert item adds, as JSX: its own, or what it makes as HTML (an
      icon; a section's layout, `make`, in the app's look). */
  function itemJsx(item) {
    if (item.jsx) return { jsx: item.jsx, use: item.use || null };
    if (item.html) return { jsx: htmlToJsx(item.html) };
    if (!item.make) return null;
    const pics = (library || [])
      .filter((a) => a.kind === 'image' && !a.archived)
      .sort((a, b) =>
        String(b.created_at || '').localeCompare(String(a.created_at || '')),
      )
      .slice(0, 8)
      .map((a) => ({
        src: `facet:asset/${a.id}`,
        alt: String(a.name || '')
          .replace(/\.[a-z0-9]+$/i, '')
          .slice(0, 120),
      }));
    const ctx = {
      id: (stem) => stem,
      pages: (pages || []).map((p) => ({
        name: p.name || routeLabel?.(p.path) || 'Page',
        href: `#${routePath(p.path)}`,
      })),
      brand: title || '',
      forms: [],
      lists: [],
      pics,
      look: sectionLook((vars || []).map((v) => v.name)),
    };
    // Its Tablet and Phone changes go in the app's stylesheet, on classes
    // named as a design change's are: pricing__grid.
    const base = kebab(item.kind || 'section') || 'section';
    const taken = (c) => mods.some((m) => m.code.includes(c));
    const made = item.make(ctx);
    const { html, rules } = sectionRules(
      made,
      (mark) => {
        let c = `${base}__${mark}`;
        for (let i = 2; taken(c); i++) c = `${base}__${mark}-${i}`;
        return c;
      },
      { tablet: widthOf('tablet'), phone: widthOf('phone') },
    );
    return { jsx: htmlToJsx(html), rules, part: made.part };
  }
  /** A component a section brings with it (its `part`), as module `path` uses
      it: named so it takes nothing the app has, or the app's copy of it. */
  function partFor(part, path) {
    const inApp = (name) =>
      mods.find((m) => m.path === `src/components/${name}.jsx`);
    const at = codeOf(path) || '';
    const free = (name) => {
      const had = inApp(name);
      if (had) return had.code === part.code(name);
      return !new RegExp(`\\b${name}\\b`).test(at);
    };
    let name = part.name;
    for (let i = 2; !free(name); i++) name = `${part.name}${i}`;
    const file = `src/components/${name}.jsx`;
    return {
      tag: part.tag,
      name,
      file,
      code: part.code(name),
      line: `import ${name} from '${importPath(path, file)}';`,
    };
  }
  /** `part` (partFor) in the app, on `t`, imported by module `path`. */
  function withPart(t, path, part) {
    if (!part) return t;
    const next = withModule(t, part.file, part.code);
    const code = modulesOf(next).find((m) => m.path === path)?.code;
    return code == null || code.includes(part.line)
      ? next
      : withModule(next, path, withImport(code, part.line, path));
  }
  /** `rules` (sectionRules) in the stylesheet for module `path`, on `t`. */
  function withRules(t, path, rules) {
    if (!rules?.length) return t;
    const sheet = sheetFor(path);
    const ms = modulesOf(t);
    const css = rules.reduce(
      (c, r) => setDeclAt(c, r, r.prop, r.value),
      ms.find((m) => m.path === sheet.path)?.code ?? '',
    );
    let next = withModule(t, sheet.path, css);
    const code = ms.find((m) => m.path === path)?.code;
    if (
      sheet.importIt &&
      code != null &&
      !code.includes(`'${sheet.importIt}'`) &&
      !code.includes(`"${sheet.importIt}"`)
    )
      next = withModule(
        next,
        path,
        withImport(code, `import '${sheet.importIt}';`, path),
      );
    return next;
  }
  function insertItem(item, at = null) {
    const made = itemJsx(item);
    if (!made?.jsx) return false;
    // Dragged to a place on the canvas (dropAtPoint's): there, in its frame.
    if (at?.place) {
      if (at.frame !== activeRef.current) editFrame(at.frame);
      const { path, k, where } = at.place;
      if (inItself(made.use, path)) return false;
      const part = made.part ? partFor(made.part, path) : null;
      const jsx = part
        ? made.jsx.replace(
            new RegExp(`(</?)${part.tag}\\b`, 'g'),
            `$1${part.name}`,
          )
        : made.jsx;
      return restructure(
        path,
        (c) => insertAt(c, path, k, where, jsx),
        (t) =>
          withUse(
            withPart(withRules(t, path, made.rules), path, part),
            path,
            made.use,
          ),
      );
    }
    let s = selectedAt();
    if (s?.error) return toast(s.error, { quiet: true });
    let where = null;
    if (s) {
      const el = jsxPlaces(codeOf(s.path) || '', s.path)?.[s.k];
      where =
        el && canHold(el) && (BOXES.test(el.name) || el.place !== 'child')
          ? 'inside'
          : 'after';
    } else {
      const p =
        pages?.find((x) => routePath(x.path) === routeNow)?.module ||
        mods.find((m) => /^src\/App\.\w+$/.test(m.path))?.path;
      const spot = p && addSpot(codeOf(p) || '', p);
      if (!spot) return toast('Select where it goes first.', { quiet: true });
      s = { path: p, k: spot.k };
      where = spot.where;
    }
    // A section goes after what's selected, between the page's parts.
    if (item.section && where === 'inside' && selectedAt()) where = 'after';
    if (inItself(made.use, s.path)) return false;
    const part = made.part ? partFor(made.part, s.path) : null;
    const jsx = part
      ? made.jsx.replace(
          new RegExp(`(</?)${part.tag}\\b`, 'g'),
          `$1${part.name}`,
        )
      : made.jsx;
    return restructure(
      s.path,
      (c) => insertAt(c, s.path, s.k, where, jsx),
      (t) =>
        withUse(
          withPart(withRules(t, s.path, made.rules), s.path, part),
          s.path,
          made.use,
        ),
    );
  }
  /** `t` with component `use` ({ name, file, write(t) }, a library's) in
      the app, imported by module `path`. */
  function withUse(t, path, use) {
    if (!use) return t;
    const next = use.write(t);
    const code = modulesOf(next).find((m) => m.path === path)?.code;
    if (code == null || new RegExp(`\\bimport\\s+${use.name}\\b`).test(code))
      return next;
    return withModule(
      next,
      path,
      withImport(
        code,
        `import ${use.name} from '${importPath(path, use.file)}';`,
        path,
      ),
    );
  }
  /** Whether `use` would go inside its own module (said so). */
  function inItself(use, path) {
    if (!use || use.file !== path) return false;
    toast(`${use.name} can’t go inside itself: select a place outside it.`, {
      quiet: true,
    });
    return true;
  }
  /* ---------- libraries ---------- */
  // Other sites' design systems in the workspace (reactLibraries.js): a
  // component of one becomes one of the app's, linked to it, and its
  // colours and type go where the app's tokens are, its design system when
  // it has one. Which it uses is kept on that system's node, the site's
  // list, else on the app's.
  const sysNow = parts.system;
  const libNode =
    system?.libraries && parts.read && !viewing
      ? sysNow?.node || pageKey || null
      : null;
  const libTaken = useCallback(
    (t) => reactLibrariesTaken(t, sysNow?.text ?? t),
    [sysNow],
  );
  const libChanges = useCallback(
    (t, f) => reactLibraryChanges(t, f, sysNow?.text ?? t),
    [sysNow],
  );
  const libs = useLibraries({
    system,
    node: libNode,
    text,
    wanted: !!libNode && left === 'assets',
    active: active && status === 'ready',
    takenOf: libTaken,
    changesOf: libChanges,
  });
  const libName = (node) =>
    libs.files.get(node)?.name ||
    libs.list?.find((l) => l.node === node)?.name ||
    'its library';
  const libColours = useMemo(
    () =>
      new Set(
        [...tokenLinks(sysNow ? sysNow.text : text || '')]
          .filter(([, l]) => l.all)
          .map(([n]) => n),
      ),
    [sysNow, text],
  );
  /** `fn` on the app as one step (change's); whether it changed it. */
  const changed = (fn) => {
    const was = textRef.current;
    change(fn);
    return textRef.current !== was;
  };
  /** Library `lib` ({ node, name }) used by this app or not. */
  async function switchLibrary(lib, on) {
    if (!libNode) return;
    const was = libs.using;
    const list = on
      ? [...new Set([...was, lib.node])]
      : was.filter((n) => n !== lib.node);
    libs.setUsing(list);
    const ok = await system.use(libNode, list).catch(() => false);
    if (!ok) {
      libs.setUsing(was);
      toast(
        `${lib.name} couldn’t be ${on ? 'turned on' : 'turned off'} here. Try again.`,
        { bad: true },
      );
    }
  }
  /** Main `m` of library `lib` on the page: a component of the app first
      (one brought in before is used as it is), then where `at` says (a
      drop's), or as Insert adds one. */
  function insertFromLibrary(lib, m, at = null) {
    const f = libs.files.get(lib.node);
    if (!f?.text || workingRef.current) return;
    const r = withReactLibraryComponent(textRef.current, f, m.key);
    if (!r)
      return toast(`${lib.name} hasn’t got ${m.name} any more.`, { bad: true });
    const use = {
      name: r.name,
      file: r.path,
      write: (t) => withReactLibraryComponent(t, f, m.key)?.text ?? t,
    };
    const done = insertItem(
      { jsx: `<${r.name} />`, use },
      at?.place ? at : null,
    );
    if (done && r.added)
      toast(
        `Added ${m.name} from ${lib.name}, as ${r.path.replace(/^src\//, '')}. When it changes there, you can update it here.`,
        { quiet: true },
      );
  }
  /** A step of the app's design system: `fn` on its file, saved as a
      version named `note`, its other pages brought up to it, and this app
      taking it at once. Undo is the toast's: the system as it was. Whether
      it changed ('same' when there was nothing to change). */
  async function systemStep(fn, note, said) {
    const s = sysNow;
    if (!s?.asset || !system?.save) return false;
    if (studio?.dirty?.has(s.node)) {
      toast(`Save or discard your changes to ${s.name} first.`, { bad: true });
      return false;
    }
    const put = async (from, next, n) => {
      const saved = await system.save(from, next, n, s.node);
      if (!saved?.asset)
        throw new Error(`${s.name} couldn’t be saved. Try again.`);
      // (Not the pages open with changes, nor this app, which takes it here.)
      const skip = new Set([
        ...(studio?.dirty || []),
        ...(studio?.current ? [studio.current] : []),
        ...(pageKey ? [pageKey] : []),
      ]);
      if (system.updatePages)
        await system.updatePages(saved.asset, next, skip).catch(() => null);
      const fresh = { ...s, asset: saved.asset, text: next };
      setParts((p) => ({ ...p, system: fresh }));
      change((t) =>
        pageInStep(t, {
          system: { text: next, node: s.node, feeding: [s.node] },
        }),
      );
      return fresh;
    };
    try {
      const now =
        (await system.of(base.current, s.node).catch(() => null)) || s;
      const was = now.text;
      const next = fn(was);
      if (next === was) return 'same';
      const fresh = await put(now.asset, next, note);
      toast(said, {
        quiet: true,
        action: {
          label: 'Undo',
          run: () =>
            put(fresh.asset, was, `Back from: ${note}`).catch((e) =>
              toast(e.message, { bad: true }),
            ),
        },
      });
      return true;
    } catch (e) {
      toast(e?.message || `${s.name} couldn’t be changed. Try again.`, {
        bad: true,
      });
      return false;
    }
  }
  /** Library `lib`'s colours and type (all its variables, and its fonts)
      in the app: its system's, or its own. */
  async function takeLibraryTokens(lib) {
    const f = libs.files.get(lib.node);
    if (!f?.text || workingRef.current) return;
    const note = `Colours and type from ${lib.name}`;
    if (sysNow) {
      const ok = await systemStep(
        (t) => withLibraryTokens(t, f),
        note,
        `This app uses ${lib.name}’s colours and type now, through ${sysNow.name}.`,
      );
      if (ok === 'same')
        toast(`${lib.name} has no colours or type to use.`, { quiet: true });
      return;
    }
    if (changed((t) => withLibraryTokens(t, f)))
      toast(`This app uses ${lib.name}’s colours and type now.`, {
        quiet: true,
      });
    else toast(`${lib.name} has no colours or type to use.`, { quiet: true });
  }
  /** Library `lib`'s changes taken: the components that changed there (or
      those at `paths`), written again from it, and its variables as they
      are there now, one changed here too kept unless `replaceMine`. A
      component changed here is asked about first. */
  async function updateLibrary(
    lib,
    { paths = null, replaceMine = false } = {},
  ) {
    const f = libs.files.get(lib.node);
    if (!f?.text || workingRef.current) return;
    const ch = libChanges(textRef.current, f);
    const comps = ch.mains.filter(
      (m) => !m.gone && (paths ? paths.includes(m.path) : m.changed),
    );
    const mine = comps.filter((m) => m.edited);
    if (mine.length) {
      const names = mine.map((m) => m.name).join(', ');
      const yes = await askUser({
        title: `Update ${names} from ${lib.name}?`,
        text: `${mine.length === 1 ? `${names} was changed here since it came from ${lib.name}` : `${names} were changed here since they came from ${lib.name}`}. Updating writes ${mine.length === 1 ? 'it' : 'them'} again from there, so those changes go. The app as it is now stays in Version history once you save.`,
        confirm: 'Update',
      });
      if (!yes) return;
    }
    // The variables it brings, and whether any are to be known as taken
    // (those changed there as here already is, and those kept here).
    const vars =
      ch.tokens.changed.length +
      ch.tokens.added.length +
      (replaceMine ? ch.tokens.mine.length : 0);
    const kept = replaceMine ? 0 : ch.tokens.mine.length;
    const touch = vars + kept + ch.tokens.sync.length > 0;
    const keys = comps.map((m) => m.path);
    if (!keys.length && !touch)
      return toast(`Up to date with ${lib.name}.`, { quiet: true });
    const words = [
      ...comps.map((m) => m.name),
      ...(vars ? [vars === 1 ? '1 variable' : `${vars} variables`] : []),
    ];
    const note = words.length
      ? `Updated ${words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]} from ${lib.name}`
      : `Kept your values over ${lib.name}’s`;
    const said = `${note}${kept && words.length ? `; kept ${kept === 1 ? 'the value' : `the ${kept} values`} changed here` : ''}.`;
    const tokens = (t) =>
      withLibraryUpdate(t, f, { keys: [], replaceMine }).text;
    const own = !sysNow && touch;
    if (keys.length || own)
      change(
        (t) =>
          withReactLibraryUpdate(own ? tokens(t) : t, f, { paths: keys }).text,
      );
    if (sysNow && touch) await systemStep(tokens, note, said);
    else toast(said, { quiet: true });
  }
  /** What the inspector shows of a component's library, when it came from
      one (`file` its module): its name, whether it's changed there or here,
      Update and Detach. */
  function libraryOfModule(file) {
    const link = file && reactLinks(text || '').get(file);
    if (!link) return null;
    const lib = { node: link.node, name: libName(link.node) };
    const f = libs.files.get(link.node);
    const ch = libs.changes.get(link.node)?.mains.find((m) => m.path === file);
    return {
      name: lib.name,
      gone: f === null || !!ch?.gone,
      changed: !!ch?.changed,
      edited: link.edited,
      onUpdate: f?.text ? () => updateLibrary(lib, { paths: [file] }) : null,
      onDetach: () => {
        if (changed((t) => withoutReactLink(t, file)))
          toast(
            `${link.name} is this app’s own now: ${lib.name}’s changes no longer reach it.`,
            { quiet: true },
          );
      },
    };
  }
  const librariesPanel = libNode
    ? {
        list: libs.list,
        using: libs.using,
        taken: libs.taken,
        files: libs.files,
        changes: libs.changes,
        colours: libColours,
        here: 'app',
        onUse: switchLibrary,
        onInsert: (lib, m, at) => dropNow.current.insertFromLibrary(lib, m, at),
        onUpdate: (lib, o) => updateLibrary(lib, o),
        onTokens: takeLibraryTokens,
      }
    : null;
  /* ---------- dragged onto the app ---------- */
  // Something dragged over the canvas from Insert, Assets or the computer:
  // where it would go, drawn there as the pointer moves (`dropShow`), the
  // frames covered meanwhile so the drag stays the studio's (`dropCover` for
  // a drag from the panels, `fileCover` for files, which a frame says reach
  // it first).
  const [dropShow, setDropShow] = useState(null);
  const [dropCover, setDropCover] = useState(false);
  const [fileCover, setFileCover] = useState(false);
  // Each module's elements as last read, for the places a drag asks about.
  const placesOf = useRef(new Map());
  const elsOf = (path) => {
    const code = codeOf(path);
    if (code == null) return null;
    const had = placesOf.current.get(path);
    if (had?.code === code) return had.els;
    const els = jsxPlaces(code, path);
    placesOf.current.set(path, { code, els });
    return els;
  };
  /** Where the frame's place `sp` (reactFrame.js dropSpots) is in the code
      (jsxStructure.js placeOfSpot), or null. */
  const spotPlace = (sp) => placeOfSpot(sp, elsOf);
  const box4 = (b) =>
    Array.isArray(b) && b.length >= 4 && b.slice(0, 4).every(Number.isFinite)
      ? b.slice(0, 4)
      : null;
  /** The module of the page frame `id` shows, which a section dragged there
      goes in, between its parts. */
  const pageModuleOf = (id) =>
    pages?.find((x) => routePath(x.path) === routeOfFrame(id))?.module ||
    mods.find((m) => /^src\/App\.\w+$/.test(m.path))?.path ||
    null;
  /** What's dragged at a point of the screen (`what`: { replace: tags,
      section }): the frame there and where in its code it would go ({
      frame, place, line, host }), or the picture or video of `replace` it
      would take the place of ({ frame, over }); null where it can't land. */
  async function dropAtPoint(ev, what) {
    // (A point of the screen, or one in a frame: { frame, x, y }.)
    const f = ev.frame
      ? { id: ev.frame, x: ev.x, y: ev.y }
      : canvasApi.current?.at(ev.clientX, ev.clientY);
    const win = f && reg.current.shown.get(f.id);
    if (!win) return null;
    const r = await askFrame(
      {
        filDesign: 'dropAt',
        x: f.x,
        y: f.y,
        edge: 8 / (zoom || 1),
        replace: what.replace || [],
      },
      { win, wait: 2000 },
    ).catch(() => null);
    if (!r) return null;
    if (r.over && SRC.test(r.over.src || '') && box4(r.over.rect))
      return {
        frame: f.id,
        over: {
          src: r.over.src,
          idx: Number(r.over.idx) || 0,
          rect: box4(r.over.rect),
        },
      };
    const found = (Array.isArray(r.spots) ? r.spots : [])
      .slice(0, 60)
      .map((sp) => ({ sp, place: spotPlace(sp) }))
      .filter((x) => x.place && box4(x.sp.line));
    if (!found.length) return null;
    // A section goes between the page's parts: the outermost place in the
    // page's own module.
    const page = what.section && pageModuleOf(f.id);
    const pick =
      (page && found.filter((x) => x.place.path === page).at(-1)) || found[0];
    return {
      frame: f.id,
      place: pick.place,
      line: box4(pick.sp.line),
      host: box4(pick.sp.host),
    };
  }
  const showDrop = (at) =>
    setDropShow(
      at
        ? at.over
          ? { frame: at.frame, swap: at.over.rect }
          : { frame: at.frame, line: at.line, host: at.host }
        : null,
    );
  // (A drag can outlast this render.)
  const dropNow = useRef({});
  dropNow.current = { dropAtPoint, insertItem, putMedia, insertFromLibrary };
  /** Something dragged from Insert or Assets: `what` { label, thumb,
      replace, section } says what, and `put(at)` puts it where it's let go
      (dropAtPoint's). A press that doesn't move is the tile's own click;
      Esc lets it go. */
  function dragOntoApp(e, what, put) {
    if (
      e.button !== 0 ||
      e.pointerType === 'touch' ||
      !designing ||
      viewing ||
      workingRef.current
    )
      return;
    const x0 = e.clientX,
      y0 = e.clientY;
    let ghost = null,
      asking = false,
      again = null,
      cancelled = false;
    const look = async (ev) => {
      if (asking) return void (again = ev);
      asking = true;
      const at = await dropNow.current.dropAtPoint(ev, what);
      asking = false;
      if (!ghost) return;
      showDrop(at);
      if (again) {
        const n = again;
        again = null;
        look(n);
      }
    };
    const stop = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('keydown', esc, true);
      ghost?.remove();
      ghost = null;
      document.documentElement.classList.remove('dz-pressing');
      setDropCover(false);
      setDropShow(null);
    };
    const esc = (ev) => {
      if (ev.key !== 'Escape' || !ghost) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      cancelled = true;
      stop();
    };
    const move = (ev) => {
      if (cancelled) return;
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        ghost = dragGhost(what);
        setDropCover(true);
        // (Nothing in the panels is selected as text as it goes.)
        document.documentElement.classList.add('dz-pressing');
        try {
          getSelection()?.removeAllRanges();
        } catch {
          /* nothing selected */
        }
      }
      ghost.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`;
      look(ev);
    };
    const up = async (ev) => {
      const dragged = !!ghost;
      stop();
      if (!dragged) return;
      // (The press ended on the tile, or wasn't a click at all: no click.)
      const swallow = (c) => {
        c.stopPropagation();
        c.preventDefault();
      };
      addEventListener('click', swallow, true);
      setTimeout(() => removeEventListener('click', swallow, true), 0);
      const at =
        ev.type === 'pointercancel'
          ? null
          : await dropNow.current.dropAtPoint(ev, what);
      if (at) put(at);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('keydown', esc, true);
  }
  /* Files from the computer: the frames are covered from the moment a drag
     holding files is over the studio (or a frame says one reached it), until
     it's dropped, leaves the window or is gone (no dragover for a while); one
     let go in a frame before then is sent on by it (`dropFiles`). A file let
     go anywhere else in the editor stays out of the tab: the browser would
     open it, in the editor's place. */
  const fileDrag = useRef({ asking: false, again: null, gone: true, timer: 0 });
  const lowerFiles = () => {
    const q = fileDrag.current;
    clearTimeout(q.timer);
    q.gone = true;
    setFileCover(false);
    setDropShow(null);
  };
  const raiseFiles = useRef(null);
  raiseFiles.current = () => {
    const q = fileDrag.current;
    clearTimeout(q.timer);
    q.timer = setTimeout(lowerFiles, 1200);
    setFileCover(true);
  };
  useEffect(() => {
    if (!designing || !active) return;
    const hold = (e) => {
      if (!holdsFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.type === 'drop') return lowerFiles();
      raiseFiles.current();
      // Off the canvas: no place shown.
      if (!stagePane.current?.contains(e.target)) {
        fileDrag.current.gone = true;
        setDropShow(null);
      }
    };
    // Out of the window: gone.
    const left = (e) =>
      !e.relatedTarget &&
      (e.clientX <= 0 ||
        e.clientY <= 0 ||
        e.clientX >= innerWidth ||
        e.clientY >= innerHeight) &&
      lowerFiles();
    addEventListener('dragenter', hold);
    addEventListener('dragover', hold);
    addEventListener('drop', hold);
    addEventListener('dragleave', left);
    return () => {
      removeEventListener('dragenter', hold);
      removeEventListener('dragover', hold);
      removeEventListener('drop', hold);
      removeEventListener('dragleave', left);
      lowerFiles();
    };
    // (lowerFiles sets state only.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designing, active]);
  const canDropFiles = () =>
    designing && !viewing && !workingRef.current && !!dataApi?.uploadMedia;
  function fileOver(e) {
    if (!holdsFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    raiseFiles.current();
    if (!canDropFiles()) return void (e.dataTransfer.dropEffect = 'none');
    e.dataTransfer.dropEffect = 'copy';
    const q = fileDrag.current;
    const point = { clientX: e.clientX, clientY: e.clientY };
    const replace = replacesFor(
      [...e.dataTransfer.items]
        .filter((i) => i.kind === 'file')
        .map((i) => i.type),
    );
    const go = async (p) => {
      q.asking = true;
      const at = await dropNow.current.dropAtPoint(p, { replace });
      q.asking = false;
      if (q.gone) return;
      showDrop(at);
      if (q.again) {
        const n = q.again;
        q.again = null;
        go(n);
      }
    };
    q.gone = false;
    if (q.asking) q.again = point;
    else go(point);
  }
  function fileDropped(e) {
    if (!holdsFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    // (Read now: a drop's files go once it's been handled.)
    dropFiles(e.dataTransfer.files, { clientX: e.clientX, clientY: e.clientY });
  }
  /** Files let go at `point` (of the screen, or { frame, x, y }): uploaded
      quietly, then put where they were let go. */
  async function dropFiles(list, point) {
    const { files, left } = dropFilesOf(list);
    lowerFiles();
    if (!canDropFiles()) return;
    const at = files.length
      ? await dropAtPoint(point, {
          replace: replacesFor(files.map((f) => f.type)),
        })
      : null;
    if (!files.length)
      return toast('Only pictures and videos go in an app.', { quiet: true });
    if (left > 0)
      toast(
        `${files.length} added. The other ${left} ${left === 1 ? 'wasn’t a picture or video' : 'weren’t pictures or videos'}, or were one too many.`,
        { quiet: true },
      );
    if (!at) return toast('Drop it on a page of the app.', { quiet: true });
    // (One its code gives a picture says so before anything is uploaded.)
    if (at.over && !canReplace(at.over)) return;
    toast(
      files.length === 1
        ? `Uploading ${files[0].name}…`
        : `Uploading ${files.length} files…`,
      { quiet: true },
    );
    const got = [];
    for (const f of files) {
      const a = await dataApi.uploadMedia(f).catch(() => null);
      if (a?.id)
        got.push({
          ...a,
          kind: /^video\//.test(f.type) ? 'video' : a.kind || 'image',
        });
    }
    if (!got.length)
      return toast('That couldn’t be uploaded. Try again.', { bad: true });
    dropNow.current.putMedia(got, at);
  }
  /** A library picture or video (`a`) as JSX: a picture a block as wide as
      Insert's, a video playing on its own, quiet and looping. */
  function mediaJsx(a) {
    const name = String(a.name || '').replace(/\.[a-z0-9]+$/i, '');
    if (a.kind === 'video')
      return htmlToJsx(
        videoHtml(a.id, name || 'Video').replace(/ data-name="[^"]*"/, ''),
      );
    const alt = String(pictureAlt(a).alt || '').replace(/[<>&"]/g, '');
    return htmlToJsx(
      `<img src="facet:asset/${a.id}" alt="${alt}" style="display: block; width: 320px; max-width: 100%; height: auto; border-radius: 12px;">`,
    );
  }
  /** Pictures and videos from the library (`list`) where they were let go
      (`at`, dropAtPoint's): in the place of the one they're over, or added
      there, the first selected; one undo step. */
  async function putMedia(list, at) {
    if (!list?.length || !at || workingRef.current) return;
    // Their links signed first, so the app's first run shows them (not a
    // broken picture until it runs again with them).
    await signed(list);
    if (at.frame !== activeRef.current) editFrame(at.frame);
    if (at.over) return replaceMedia(at.over, list[0]);
    const { path, k, where } = at.place;
    restructure(path, (c) =>
      insertAt(c, path, k, where, list.map(mediaJsx).join('\n')),
    );
  }
  /** Whether the picture or video at `over` has its src written in its JSX,
      so a file can take its place; when its code works it out (from its
      data, say), it says so, as Replace does. */
  function canReplace(over) {
    const { path, k } = atOf(over.src);
    const code = codeOf(path);
    const e = code != null ? jsxElements(code, path)?.[k] : null;
    if (!e) return false;
    if (attrsOf(e).some(([n]) => n === 'src')) return true;
    toast(
      `This ${e.name === 'video' ? 'video' : 'picture'} comes from its code, so it’s changed there.`,
      {
        quiet: true,
        ...(parts.data[0]
          ? {
              action: {
                label: 'Edit in data',
                run: () => studio?.openFile?.(parts.data[0].asset),
              },
            }
          : {}),
      },
    );
    return false;
  }
  /** The picture or video at `over` ({ src, idx }) showing library file `a`,
      as Replace does it: written into its JSX, one undo step, and selected. */
  function replaceMedia(over, a) {
    const { path, k } = atOf(over.src);
    const code = codeOf(path);
    const e = code != null ? jsxElements(code, path)?.[k] : null;
    if (!e) return;
    const video = e.name === 'video';
    if (video !== (a.kind === 'video') || !canReplace(over)) return;
    if (
      attrsAt(
        path,
        k,
        video
          ? { src: `facet:asset/${a.id}` }
          : { src: `facet:asset/${a.id}`, srcset: null, ...pictureAlt(a) },
      )
    ) {
      pendingSel.current = { src: over.src, idx: over.idx || 0 };
      tell({ filDesign: 'select', src: null });
      setPicked(null);
      setCompSel(null);
    }
  }
  /** A picture or video clicked in Assets: in the selected one's place, or
      added (inside the selected box, after the selected element, or at the
      end of the page shown). */
  const signed = (list) =>
    assetLinks(
      asset.workspace_id,
      list.map((a) => a.id),
    ).catch(() => null);
  async function pickMedia(a) {
    await signed([a]);
    const one = picked && !comp ? picked.tag : null;
    if (one === (a.kind === 'video' ? 'video' : 'img'))
      return replaceMedia({ src: picked.src, idx: picked.idx || 0 }, a);
    insertItem({ jsx: mediaJsx(a) });
  }
  /* ---------- pictures: Fil's image tools (Edit, in the Image section) ---------- */
  const [pictureEdit, setPictureEdit] = useState(null);
  // Remove background and Upscale running on a picture, by element.
  const [making, setMaking] = useState({});
  const FILE_SRC = /^facet:asset\/([0-9a-f-]{36})$/;
  /** Element `src` ("module:k") with attribute `name` set in its code. */
  function setAttrAt(src, name, value) {
    const { path, k } = atOf(src);
    const code = codeOf(path);
    const e = code != null && jsxElements(code, path)?.[k];
    const out = e && withAttr(code, e, name, value);
    if (out == null) return;
    quick.current = true;
    change((t) => withModule(t, path, out));
  }
  /** What the element at `src` says around it, from its module's words. */
  const wordsNear = (src) => {
    const { path } = atOf(src);
    const words = (jsxElements(codeOf(path) || '', path) || [])
      .map(ownText)
      .filter(Boolean);
    return `Near it: ${words.join(' ').slice(0, 600)}`;
  };
  /** The selected element's own text rewritten as `way` asks; left as it is
      if the app was changed while it was written. */
  async function rewriteOwn(way) {
    const src = picked?.src;
    const text = el && ownText(el);
    if (!src || !text?.trim() || wording || !images?.words) return;
    const was = textRef.current;
    setWording(true);
    try {
      const out = await images.words({
        way,
        text,
        tag: /^[a-z][a-z0-9-]*$/.test(el.name) ? el.name : '',
        around: wordsNear(src),
      });
      if (textRef.current === was && out?.text) designText(out.text, { src });
    } catch (e) {
      toast(e?.message || 'That couldn’t be rewritten. Try again.', {
        bad: true,
      });
    } finally {
      setWording(false);
    }
  }
  /** The selected picture's alt text, written from the picture. */
  async function writeAltHere() {
    const src = picked?.src;
    const ref =
      el &&
      FILE_SRC.exec(attrsOf(el).find(([n]) => n === 'src')?.[1] || '')?.[1];
    if (!src || !ref || wording || !images?.altText) return;
    const was = textRef.current;
    setWording(true);
    try {
      const out = await images.altText({ ref, around: wordsNear(src) });
      if (textRef.current === was && out?.text) setAttrAt(src, 'alt', out.text);
    } catch (e) {
      toast(e?.message || 'That couldn’t be written. Try again.', {
        bad: true,
      });
    } finally {
      setWording(false);
    }
  }
  const toFrame = (m) =>
    reg.current.shown.get(activeRef.current)?.postMessage(m, '*');
  // What's on the page shown, as Layers has it, and each layer's motion from
  // its JSX. (Layers go while a frame runs again: the last ones stay.)
  const lastRows = useRef({ time: [], scroll: [] });
  const timelineRows = useMemo(() => {
    if (!timeline || !layers) return lastRows.current;
    const seen = new Set(),
      list = [];
    const walk = (nodes) => {
      for (const n of nodes || []) {
        if (n.src && !seen.has(n.src)) {
          seen.add(n.src);
          const { path, k } = atOf(n.src);
          const e = jsxElements(codeOf(path) || '', path)?.[k];
          const attrs = e && new Map(attrsOf(e));
          if (attrs)
            list.push({
              id: n.src,
              name: n.name,
              get: (a) => attrs.get(a) ?? null,
              kids: n.kids?.length || 0,
              text: '',
            });
        }
        walk(n.kids);
      }
    };
    walk(layers);
    return (lastRows.current = rowsOfLayers(list));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline, layers, text]);
  function usePicture(a) {
    const src = pictureEdit?.src;
    setPictureEdit(null);
    if (src) setAttrAt(src, 'src', `facet:asset/${a.id}`);
    toast('The new picture is in.', { quiet: true });
  }
  function pictureMenu(anchor) {
    const src = picked?.src;
    const ref =
      el &&
      FILE_SRC.exec(attrsOf(el).find(([n]) => n === 'src')?.[1] || '')?.[1];
    if (!src || !ref || !images?.editFor) return;
    const file = library?.find((a) => a.id === ref) || {
      id: ref,
      kind: 'image',
    };
    if (isSvgAsset(file))
      return toast('An SVG is changed in its own file.', { quiet: true });
    const size = picked?.natural?.[0] > 0 ? picked.natural : null;
    const price = (kind) => {
      const n = images.tools.cost(kind, size);
      return `${fmtCost(n)}`;
    };
    const items = editToolItems(file, { cutout: true, upscale: true, size })
      .filter((i) => i.v !== 'layers' && i.v !== 'grid')
      .map((i) =>
        i.v === 'cutout' || isUpscale(i.v) ? { ...i, kbd: price(i.v) } : i,
      );
    openMenu(anchor, [{ h: 'Edit' }, ...items], async (v) => {
      if (v === 'cutout' || isUpscale(v))
        return runPictureTool(src, file, v, size);
      const shown = await images.fileOf(ref);
      if (!shown?.url)
        return toast('This picture couldn’t be opened.', { bad: true });
      setPictureEdit({ src, asset: shown, tool: v });
    });
  }
  async function runPictureTool(src, file, kind, size) {
    const tool = images.tools.of(kind);
    const why = images.whyNot(tool, images.tools.cost(kind, size));
    if (why) return toast(why, { bad: true });
    const key = `${src}#${picked?.idx || 0}`;
    const stop = () => setMaking(({ [key]: _, ...rest }) => rest);
    setMaking((m) => ({ ...m, [key]: { src, jobId: null, model: tool.name } }));
    try {
      const jobId = await images.tools.run({
        asset: base.current,
        file,
        kind,
        size,
      });
      if (jobId)
        setMaking((m) => (m[key] ? { ...m, [key]: { ...m[key], jobId } } : m));
      else stop();
    } catch (e) {
      stop();
      if (!/canceled before spending/i.test(e?.message || ''))
        toast(e?.message || 'The picture couldn’t be started.', { bad: true });
    }
  }
  const pictureTick = useRef(null);
  pictureTick.current = () => {
    for (const [key, x] of Object.entries(making)) {
      if (!x.jobId || workingRef.current) continue;
      const st = images?.status(x.jobId);
      if (!st) continue;
      if (
        ['failed', 'canceled', 'cancelled', 'nsfw', 'unknown'].includes(
          st.status,
        )
      ) {
        setMaking(({ [key]: _, ...rest }) => rest);
        toast(st.error || 'The picture couldn’t be made.', { bad: true });
      } else if (st.asset) {
        setMaking(({ [key]: _, ...rest }) => rest);
        setAttrAt(x.src, 'src', `facet:asset/${st.asset.id}`);
        toast('The new picture is in.', { quiet: true });
      }
    }
  };
  const makingAny = Object.keys(making).length > 0;
  useEffect(() => {
    if (!makingAny) return;
    const t = setInterval(() => pictureTick.current(), 1500);
    return () => clearInterval(t);
  }, [makingAny]);
  /* ---------- find (⌘F) ---------- */
  const findOn = left === 'find' && active;
  const findSearch = useMemo(
    () => (findOn ? searchOf(find.query, { matchCase: find.matchCase }) : null),
    [findOn, find.query, find.matchCase],
  );
  const findModules = useMemo(() => {
    if (!findSearch) return [];
    return modulesOf(text || '')
      .filter((m) => /\.[jt]sx$/.test(m.path))
      .map((m) => ({
        key: m.path,
        name: m.path.replace(/^src\//, ''),
        hits: findInModule(m.code, m.path, findSearch),
      }))
      .filter((m) => m.hits.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findSearch, text]);
  const findAll = useMemo(
    () => findModules.flatMap((m) => m.hits),
    [findModules],
  );
  function openFind() {
    setLeft('find');
    setFindAsk((n) => n + 1);
  }
  function goToHit(hit) {
    if (!hit) return;
    setFind((f) => ({ ...f, cur: { key: hit.key, path: hit.path } }));
    // In another page's file: that page.
    const page = pages?.find((p) => p.module === hit.key);
    const there = page && routePath(page.path);
    if (
      there &&
      there !== routeOfFrame(activeRef.current) &&
      rows.some((r) => r.key === there)
    ) {
      editFrame(frameId(there, 'base'));
      setGoTo({ key: there, seq: Date.now() });
    }
    tell({ filDesign: 'select', src: hit.src, idx: 0 });
    setReveal({ seq: Date.now(), src: hit.src, idx: 0 });
  }
  function stepHit(by) {
    if (!findAll.length) return;
    const at = find.cur
      ? findAll.findIndex(
          (h) => h.key === find.cur.key && h.path === find.cur.path,
        )
      : -1;
    goToHit(
      findAll[
        at < 0
          ? by > 0
            ? 0
            : findAll.length - 1
          : (at + by + findAll.length) % findAll.length
      ],
    );
  }
  function replaceHit() {
    const at = find.cur
      ? findAll.findIndex(
          (h) => h.key === find.cur.key && h.path === find.cur.path,
        )
      : -1;
    const hit = findAll[at];
    if (!hit) return stepHit(1);
    const out = replaceInElement(
      codeOf(hit.key) || '',
      hit.key,
      hit.k,
      findSearch,
      find.to,
    );
    if (out == null) return;
    quick.current = true;
    change((t) => withModule(t, hit.key, out));
    const next = findAll[at + 1];
    if (next) goToHit(next);
    else setFind((f) => ({ ...f, cur: null }));
  }
  function replaceEverywhere() {
    let n = 0;
    const edits = findModules.map((m) => {
      const out = replaceInModule(
        codeOf(m.key) || '',
        m.key,
        findSearch,
        find.to,
      );
      n += out.count;
      return [m.key, out.code];
    });
    if (!n) return;
    quick.current = true;
    // One undo step, however many files.
    change((t) =>
      edits.reduce((acc, [path, code]) => withModule(acc, path, code), t),
    );
    setFind((f) => ({ ...f, cur: null }));
    toast(`Replaced ${n} ${n === 1 ? 'place' : 'places'}.`, { quiet: true });
  }
  /** A layer's menu (right-click in Layers) at `at`. */
  function layerMenu(n, at) {
    selectLayer(n);
    const s = layerAt(n);
    openMenu(
      at,
      [
        { h: n.name },
        { label: 'Duplicate', v: 'dup', kbd: '⌘D' },
        { label: 'Delete', v: 'del', kbd: '⌫' },
        { sep: true },
        { label: 'Move up', v: 'up', kbd: '↑' },
        { label: 'Move down', v: 'down', kbd: '↓' },
        { sep: true },
        {
          label: n.comp ? 'Show where it’s defined' : 'Show where it’s written',
          v: 'code',
        },
        { sep: true },
        { label: 'Copy as PNG', v: 'copy' },
        { label: 'Export as PNG', v: 'layer' },
        ...(images?.keepOnCanvas
          ? [{ label: 'Put a picture on the canvas', v: 'keepLayer' }]
          : []),
      ],
      (v) =>
        v === 'dup'
          ? duplicateNode(s)
          : v === 'del'
            ? removeNode(s)
            : v === 'up'
              ? stepNode(s, -1)
              : v === 'down'
                ? stepNode(s, 1)
                : v === 'copy' || v === 'layer' || v === 'keepLayer'
                  ? exportAs(v, { ...firstElement(n), name: n.name })
                  : openLayer(n),
    );
  }
  /** What a key does to the selection on the canvas: ⌫ deletes, ⌘D
      duplicates, the arrows (and ⌘[ ⌘]) move it past the element beside
      it; null for any other key. */
  const structureKey = (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (
      !pickedRef.current ||
      e.altKey ||
      e.target?.closest?.('input, textarea, select, [contenteditable]')
    )
      return null;
    if (!mod && (e.key === 'Backspace' || e.key === 'Delete'))
      return () => removeNode(selectedAt());
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'd')
      return () => duplicateNode(selectedAt());
    if (
      (mod && e.key === '[') ||
      (!mod && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowLeft'))
    )
      return () => stepNode(selectedAt(), -1);
    if (
      (mod && e.key === ']') ||
      (!mod && !e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowRight'))
    )
      return () => stepNode(selectedAt(), 1);
    return null;
  };
  /** What a frame says (`win`; on the canvas, frame `at`): the frame
      edited, of its selection; any of them, that it ran, and its keys. */
  designHeard.current = (d, win, at) => {
    const edited = !at || at === activeRef.current;
    if (d.filDesign === 'selected') {
      // Something selected in another frame: that one's the one edited.
      if (at && !edited) editFrame(at);
      const info = cleanInfo(d.info);
      // A field typed in for the element picked before is its: committed
      // (on blur) before this one is picked.
      if (
        info &&
        (info.src !== pickedRef.current?.src ||
          info.idx !== pickedRef.current?.idx) &&
        document.activeElement?.closest?.('.dz-rx-insp, .dz-fbar, .dz-fbpop')
      )
        document.activeElement.blur();
      setPicked(info);
    } else if (d.filDesign === 'gone') edited && setPicked(null);
    else if (d.filDesign === 'typing') edited && setTyping(d.on === true);
    // Typed in place, while designing, in the element picked.
    else if (
      d.filDesign === 'typed' &&
      designing &&
      edited &&
      typeof d.text === 'string' &&
      d.src === pickedRef.current?.src
    )
      designText(d.text.slice(0, 5000), {
        typed: true,
        src: d.src,
        was: typeof d.was === 'string' ? d.was.slice(0, 5000) : null,
      });
    else if (d.filDesign === 'layers')
      at && edited && setLayers(cleanLayers(d.tree));
    else if (
      d.filDesign === 'drop' &&
      designing &&
      edited &&
      SRC.test(d.src) &&
      SRC.test(d.to) &&
      (d.where === 'before' || d.where === 'after')
    )
      moveNode(atOf(d.src), atOf(d.to), d.where);
    else if (d.filDesign === 'dragFiles' && at) raiseFiles.current?.();
    else if (d.filDesign === 'dropFiles' && at && Array.isArray(d.files))
      dropFiles(
        d.files.filter((x) => x instanceof File),
        { frame: at, x: Number(d.x) || 0, y: Number(d.y) || 0 },
      );
    else if (d.filDesign === 'stageDown') {
      if (timeline) setRestTick((n) => n + 1);
    } else if (d.filDesign === 'ran') {
      // What was changed in place since the app last ran, there too.
      for (const m of shownLog.current.values()) win.postMessage(m, '*');
      if (at && at === activeRef.current) {
        if (timeline) setRanTick((n) => n + 1);
        const played = motionAfterRun.current;
        motionAfterRun.current = null;
        if (played && Date.now() < played.until)
          win.postMessage(
            { filDesign: 'motion', src: played.src, kind: played.kind },
            '*',
          );
      }
      if (edited) setTyping(false);
      // The app beside the code, on the page shown.
      if (!at && route.current) win.postMessage({ filGo: route.current }, '*');
      if (!designing) return;
      win.postMessage(
        { filDesign: 'mode', on: true, tint: tint(), canvas: !!at },
        '*',
      );
      if (!edited) return;
      const pick = pendingSel.current || pickedRef.current;
      if (pick)
        win.postMessage(
          { filDesign: 'select', src: pick.src, idx: pick.idx || 0 },
          '*',
        );
      if (pendingSel.current && at)
        setReveal({ seq: Date.now(), src: pick.src, idx: pick.idx || 0 });
      pendingSel.current = null;
      if (at) win.postMessage({ filDesign: 'layers', on: true }, '*');
    } else if (
      d.filDesign === 'key' &&
      designing &&
      typeof d.key === 'string'
    ) {
      if (d.key === 'Escape') keyList ? setKeyList(false) : selectUp();
      else
        keyRef.current({
          key: d.key,
          code: typeof d.code === 'string' ? d.code : '',
          metaKey: d.meta,
          ctrlKey: false,
          shiftKey: d.shift,
          preventDefault() {},
          target: document.body,
        });
    }
  };
  /** The picked element's parent picked, or nothing at the top. */
  function selectUp() {
    const up = pickedRef.current?.parents?.[0];
    if (up) return tell({ filDesign: 'select', src: up.src, idx: 0 });
    tell({ filDesign: 'select', src: null });
    setPicked(null);
  }
  /** Shows where the picked element is written, in the code. */
  const showInCode = () => {
    if (!el || !srcPath) return;
    openCode(srcPath, srcCode.slice(0, el.start).split('\n').length);
  };
  /** The element picked, for the agent: where it's written and its JSX. */
  function pickedFocus() {
    if (!picked || !el || srcCode == null) return null;
    const line = srcCode.slice(0, el.start).split('\n').length;
    const name =
      picked.tag + (picked.cls ? '.' + picked.cls.split(/\s+/)[0] : '');
    const head = `The element ${name} in ${srcPath}, line ${line}${picked.count > 1 ? `, one of ${picked.count} it makes on this page` : ''}:`;
    let jsx = srcCode.slice(el.start, el.end);
    const room = 2400 - head.length - 1;
    if (jsx.length > room) jsx = jsx.slice(0, room - 1) + '…';
    return {
      src: picked.src,
      name,
      path: `${srcPath}:${line}`,
      text: head + '\n' + jsx,
    };
  }
  // On the canvas, what's selected is what the agent looks at.
  useEffect(() => {
    if (designing) setElFocus(picked ? pickedFocus() : null);
    // The selection, and its code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designing, picked?.src, picked?.idx, srcCode]);
  /** A message to the agent from the floating bar: in the Agent panel,
      about the element, sent as if typed there. */
  const askAbout = (prompt) => {
    setElFocus(pickedFocus());
    setFocusOff(false);
    setSeed({ text: prompt, n: Date.now(), send: true });
    setPanel('agent');
    setWide(false);
  };
  const openSide = (key) => {
    if (!key.startsWith('route:')) return studio.open(key);
    const path = key.slice(6);
    go(path);
    // (On the canvas, its row.)
    if (mode === 'design') return;
    const p = pages?.find((x) => routePath(x.path) === path);
    if (p?.module) {
      setSel(p.module);
      if (wide) setWide(false);
      setPanel('code');
    }
  };
  // Downloads are of the app as it is here: its changes saved first.
  // Or as a prompt for another tool, as a page is (Claude Code, Lovable,
  // v0, Cursor).
  const downloadMenu = (e) =>
    openMenu(
      e.currentTarget,
      [
        { h: 'Download' },
        {
          label: 'Vite project',
          sub: 'Every module as a file, ready for npm install',
          v: 'project',
          icon: 'folder',
        },
        {
          label: 'HTML file',
          sub: 'The app as one file, as it runs here',
          v: 'html',
          icon: 'file',
        },
        {
          label: 'A picture of this page',
          sub: `PNG of all of it, at ${sizeNow().label}`,
          v: 'png',
          icon: 'image',
        },
        {
          label: 'A PDF of this page',
          sub: 'One long page',
          v: 'pdf',
          icon: 'file',
        },
        ...(images?.keepOnCanvas
          ? [
              {
                label: 'A picture on the canvas',
                sub: 'This page, beside it, ready to use',
                v: 'keep',
                icon: 'canvas',
              },
            ]
          : []),
        ...(designing && picked
          ? [
              {
                label: `A picture of ${pickedName()}`,
                sub: 'PNG of this layer',
                v: 'layer',
                icon: 'image',
              },
            ]
          : []),
        { sep: true },
        {
          label: 'Copy prompt',
          sub: 'Build it in Claude Code, Lovable, v0 or Cursor',
          v: 'prompt',
          icon: 'copy',
        },
        { sep: true },
        {
          label: 'Copy for Figma',
          sub: 'Paste it in Fil’s Figma plugin, as layers',
          v: 'figma',
          icon: 'copy',
        },
        {
          label: 'Copy for Framer',
          sub: 'Paste it on a Framer page, as layers',
          v: 'framer',
          icon: 'copy',
        },
        {
          label: 'Fil’s Figma plugin',
          sub: 'Download it, then import it in Figma',
          v: 'plugin',
          icon: 'download',
        },
      ],
      (v) =>
        v === 'png' || v === 'pdf' || v === 'keep' || v === 'layer'
          ? exportAs(v)
          : v === 'prompt'
            ? copyPrompt()
            : v === 'figma' || v === 'framer'
              ? copyLayers(v, layersOfApp(), toast)
              : v === 'plugin'
                ? downloadFigmaPlugin()
                : download(v),
    );
  /** The frame edited (or `win`) asked `msg`, and what it answers
      (reactFrame.js), within `wait` ms. */
  function askFrame(msg, { win: to = null, wait = 15000 } = {}) {
    const win =
      to ||
      editedWin() ||
      [...reg.current.byWin.keys()][0] ||
      frame.current?.contentWindow;
    if (!win) return Promise.reject(new Error('The app isn’t open yet.'));
    const seq = Math.random().toString(36).slice(2);
    return new Promise((done, fail) => {
      const on = (e) => {
        const d = e.data;
        if (e.source !== win || d?.filDesign !== msg.filDesign || d.seq !== seq)
          return;
        clearTimeout(late);
        removeEventListener('message', on);
        done(d);
      };
      const late = setTimeout(() => {
        removeEventListener('message', on);
        fail(
          new Error('The app couldn’t be read. Try again once it has loaded.'),
        );
      }, wait);
      addEventListener('message', on);
      win.postMessage({ ...msg, seq }, '*');
    });
  }
  /* ---------- Export: a picture of it ---------- */
  const sizeNow = () =>
    BREAKPOINTS.find((b) => b.id === editBp) || BREAKPOINTS[0];
  const pageName = (key) => rows.find((r) => r.key === key)?.name || '';
  const pickedName = () =>
    comp?.name ||
    findLayer(layers || [], pickedId)?.node.name ||
    picked?.tag ||
    'this layer';
  /** The app to draw, as it is this moment, on the page shown: given a
      window's height, its document, run as the frames have it (still, and
      all of it in view), apart from them. */
  async function appToDraw() {
    const file = withRuntime(textRef.current);
    if (asset.workspace_id)
      await assetLinks(asset.workspace_id, pageAssetIds(file)).catch(
        () => null,
      );
    const still = withLinks(file, asset.workspace_id).replace(
      /<head\b[^>]*>/i,
      (m) => m + shaderScript({ still: true }) + motionScript({ still: true }),
    );
    const doc = onRoute(withLook(still, look), routeNow);
    return (vh) =>
      withFit(doc, {
        token: 'draw',
        vh,
        allInView: true,
        min: FIT_MIN,
        max: FIT_MAX,
      });
  }
  /** The page shown at the size edited, as a picture: { blob, scale }. */
  async function drawnApp(png = true) {
    const { w, h } = sizeNow();
    return appPicture(await appToDraw(), { width: w, height: h, png });
  }
  /** Element `at` ({ src, idx }), a PNG of its part of the page. */
  async function drawnLayer(at) {
    const rect = (
      await askFrame({ filDesign: 'rectOf', src: at.src, idx: at.idx || 0 })
    ).rect;
    if (!rect) throw new Error('That layer has nothing to show here.');
    const { blob, scale } = await drawnApp();
    return cropPicture(blob, rect, scale);
  }
  const pictured = async (run, done) => {
    toast('Drawing it. This takes a few seconds.', { quiet: true });
    try {
      done(await run());
    } catch (e) {
      toast(e?.message || 'That couldn’t be drawn. Try again.', { bad: true });
    }
  };
  /** Export (exportPicture.js): the page shown, or layer `at` ({ src, idx,
      name }, the selection unless it's another's). */
  function exportAs(
    how,
    at = picked && { src: picked.src, idx: picked.idx, name: pickedName() },
  ) {
    const named = [
      title || asset.name,
      rows.length > 1 ? pageName(routeNow) : '',
    ]
      .filter(Boolean)
      .join(' ');
    const size = sizeNow().label;
    if (how === 'png')
      return pictured(drawnApp, ({ blob }) => {
        savePicture(blob, exportName(named, size, 'png'));
        toast('Saved a picture of the page.', { quiet: true });
      });
    if (how === 'pdf')
      return pictured(
        async () => {
          const { blob, scale } = await drawnApp(false);
          return pictureAsPdf(blob, scale);
        },
        (blob) => {
          savePicture(blob, exportName(named, size, 'pdf'));
          toast('Saved a PDF of the page.', { quiet: true });
        },
      );
    if (how === 'layer')
      return pictured(
        () => drawnLayer(at),
        (blob) => {
          savePicture(blob, exportName(`${named} ${at.name}`, size, 'png'));
          toast(`Saved a picture of ${at.name}.`, { quiet: true });
        },
      );
    if (how === 'copy') {
      // (In the click itself: the browser holds its place for the picture.)
      toast('Drawing it. This takes a few seconds.', { quiet: true });
      return copyPicture(drawnLayer(at)).then(
        () => toast('Copied as a picture.', { quiet: true }),
        (e) =>
          toast(e?.message || 'That couldn’t be copied. Try Export as PNG.', {
            bad: true,
          }),
      );
    }
    if (how === 'keep' || how === 'keepLayer')
      return pictured(
        async () => {
          const blob =
            how === 'keep' ? (await drawnApp()).blob : await drawnLayer(at);
          return images.keepOnCanvas(
            base.current,
            new File(
              [blob],
              exportName(
                how === 'keep' ? named : `${named} ${at.name}`,
                size,
                'png',
              ),
              { type: 'image/png' },
            ),
          );
        },
        () => toast('It’s on the canvas, beside the app.', { quiet: true }),
      );
  }
  /* ---------- Review this page (pageReview.js) ---------- */
  // Free, and it changes nothing. Its notes find their layers by name as the
  // app changes, on the page it looked at, each pinned there until it's put
  // away.
  const [review, setReview] = useState(null);
  async function runReview() {
    if (!agent?.review || status !== 'ready' || review?.busy) return;
    const route = routeNow;
    setPanel('agent');
    setWide(false);
    setReview({ busy: true });
    try {
      const read = await askFrame({ filDesign: 'pageRead' });
      const name = title || asset.name;
      const r = await agent.review({
        title: rows.length > 1 ? `${name} · ${pageName(route)}` : name,
        outline: read.outline || '',
        names: appLayerNames({ kids: cleanLayers(read.tree) || [] }),
        shots: await pageShots(await appToDraw(), APP_DRAW),
      });
      setReview({ ...r, route });
    } catch (e) {
      setReview({
        error: e?.message || 'The page couldn’t be reviewed. Try again.',
      });
    }
  }
  const notesHere = designing && review?.route === routeNow;
  const reviewShown = review?.notes
    ? {
        ...review,
        notes: review.notes.map((n) => ({
          ...n,
          id:
            (notesHere && layerOfNote({ kids: layers || [] }, n.layer)) || null,
        })),
      }
    : review;
  // A note about the phone goes on the page's Phone frame, one about the
  // desktop on its Desktop frame; one about both stays on the frame edited.
  const noteFrame = (n) =>
    n.where === 'Phone'
      ? frameId(review.route, 'phone')
      : n.where === 'Desktop'
        ? frameId(review.route, 'base')
        : activeId;
  const reviewPins = (reviewShown?.notes || []).flatMap((n, i) => {
    const first = n.id && firstElement(findLayer(layers || [], n.id)?.node);
    return first
      ? [
          {
            id: 'note:' + i,
            n: i + 1,
            frame: noteFrame(n),
            src: first.src,
            idx: first.idx,
            layer: n.id,
          },
        ]
      : [];
  });
  const goToNote = (id) => {
    const n = id && findLayer(layers || [], id)?.node;
    if (n) selectLayer(n);
  };
  /** The app as layers, as the frame edited shows it (pageLayers.js, in
      reactFrame.js), its library pictures by links that work for a day
      (the frame's are signed for an hour). */
  async function layersOfApp() {
    const got = await askFrame({
      filDesign: 'pageLayers',
      title: title || asset.name,
    });
    if (!got.layers)
      throw new Error(
        'The app couldn’t be read. Try again once it has loaded.',
      );
    const ids = pageAssetIds(textRef.current || '');
    const idOf = new Map(
      [...knownLinks(asset.workspace_id, ids)].map(([id, u]) => [u, id]),
    );
    const lasting =
      ids.length && asset.workspace_id
        ? await lastingLinks(asset.workspace_id, ids).catch(() => new Map())
        : new Map();
    return swapPictures(got.layers, (u) => lasting.get(idOf.get(u)) || u);
  }
  /** The app as a prompt (reactPrompt.js): its Vite project's files, its
      pages, look and content, its library pictures by links that work for
      a day; at most `max` characters. */
  async function promptOfApp(max = PROMPT_MAX) {
    const t = textRef.current;
    if (t == null) throw new Error('The app isn’t open yet.');
    const name = title || asset.name;
    const files = viteProject(t, { name });
    const ids = pageAssetIds(Object.values(files).join('\n'));
    const links =
      ids.length && asset.workspace_id
        ? await lastingLinks(asset.workspace_id, ids).catch(() => new Map())
        : new Map();
    return reactPrompt({
      name,
      files,
      pages: appPages(t) || [],
      tokens: tokensOf(t),
      data: dataOfApp(t),
      links,
      until: Date.now() + 24 * 3600 * 1000,
      max,
    });
  }
  /** Copy prompt: the app's prompt on the clipboard. The clipboard is asked
      at once, with the words to come: Safari lets a click write to it, not
      a moment after. */
  function copyPrompt() {
    const made = promptOfApp();
    let wrote = null;
    try {
      if (typeof ClipboardItem === 'function' && navigator.clipboard?.write)
        wrote = navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': made.then(
              (o) => new Blob([o.text], { type: 'text/plain' }),
            ),
          }),
        ]);
    } catch {
      wrote = null;
    }
    (async () => {
      try {
        const out = await made;
        const ok = wrote
          ? await wrote.then(
              () => true,
              () => copyText(out.text),
            )
          : await copyText(out.text);
        if (!ok) throw new Error('The prompt couldn’t be copied.');
        toast(
          `Prompt copied, with ${out.left.length ? `${out.files} of its files` : `its ${out.files} files`}${out.pictures ? ` and ${out.pictures === 1 ? 'its picture' : `its ${out.pictures} pictures`}` : ''}. Paste it into Claude Code, Lovable, v0 or Cursor.`,
        );
      } catch (err) {
        toast(err?.message || 'The prompt couldn’t be made.', { bad: true });
      }
    })();
  }
  /** The app as a Vite project ('project') or one HTML file ('html'). */
  async function download(v) {
    try {
      if (!(await autosave.flush({ force: true }))) return;
      if (v === 'html')
        return await downloadPage(
          { name: title || asset.name, workspace_id: asset.workspace_id },
          withRuntime(textRef.current),
        );
      const name = await downloadApp(textRef.current, {
        title: title || asset.name,
        workspaceId: asset.workspace_id,
      });
      toast(
        `Downloaded ${name}.zip, a Vite project: npm install, then npm run dev.`,
        { quiet: true },
      );
    } catch (err) {
      toast(err?.message || 'The download couldn’t be made. Try again.', {
        bad: true,
      });
    }
  }
  const toggleHistory = () => {
    if (panel === 'history') setPanel(lastPanel.current);
    else {
      lastPanel.current = panel;
      setPanel('history');
      setWide(false);
    }
    setViewing(null);
  };

  // What it's built from (its data, its design system), to open.
  const builtFrom = (
    <>
      {(parts.data.length > 0 || parts.system) && (
        <div className="dz-built">
          <span className="dz-built-h">Built from</span>
          {parts.data.map((d) => (
            <button
              key={d.key}
              type="button"
              className="ly dz-coll"
              data-tip="Its content, edited as a CMS"
              onClick={() => studio?.openFile?.(d.asset)}
            >
              <Icon name="database" />
              <span className="t">{d.name}</span>
              <small>data.json</small>
            </button>
          ))}
          {parts.system && (
            <button
              type="button"
              className="ly dz-coll"
              data-tip="Its colours, type and spacing"
              onClick={() => studio?.openFile?.(parts.system.asset)}
            >
              <Icon name="palette" />
              <span className="t">{parts.system.name}</span>
              <small>tokens</small>
            </button>
          )}
        </div>
      )}
    </>
  );
  // The right panel: its mode's own (the inspector, the code), the agent,
  // the history.
  const rightPanel = (
    <section
      className="dz-right dz-code-panel"
      aria-label={
        panel === 'agent' ? 'Agent' : panel === 'design' ? 'Design' : 'Code'
      }
      ref={codePane}
    >
      <div className="dz-tabs dz-rtabs" role="tablist" aria-label="Panel">
        {[
          mode === 'design' ? ['design', 'Design'] : ['code', 'Code'],
          ...(agent ? [['agent', 'Agent']] : []),
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={panel === id}
            onClick={() => setPanel(id)}
          >
            {label}
            {id === 'agent' && agentRun && <span className="spin" />}
          </button>
        ))}
      </div>
      {status === 'loading' && (
        <span className="spin dz-spin" aria-label="Opening the app" />
      )}
      {status === 'failed' && (
        <div className="dz-assets-empty">
          <Icon name="warn" />
          <b>This app couldn’t be opened</b>
          <p>{error}</p>
        </div>
      )}
      {status === 'ready' && panel === 'code' && (
        <div className="dz-code-ed">
          {cur ? (
            <>
              <div className="dz-code-h">
                <Icon name={cur.style ? 'palette' : 'code'} />
                <b>{cur.path}</b>
                <small>{lines} lines</small>
              </div>
              <CodeArea
                ref={area}
                path={cur.path}
                value={cur.code}
                onChange={edit}
                onKey={(e) => keyRef.current(e)}
                errLine={errLine}
                busy={working}
                label={`Code of ${cur.path}`}
              />
              {working && (
                <div className="dz-locked" role="status">
                  The agent is editing this app…
                </div>
              )}
            </>
          ) : (
            <div className="dz-assets-empty">
              <Icon name="code" />
              <b>No module open</b>
              <p>Pick a file on the left.</p>
            </div>
          )}
          {ran?.error && (
            <div className="dz-run-err">
              <button
                type="button"
                className="dz-run-err-t"
                onClick={showError}
              >
                <Icon name="warn" />
                <span className="mono">{ran.error.split('\n')[0]}</span>
                {ran.path && <em>Show</em>}
              </button>
              {agent && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={working}
                  onClick={() => fixError()}
                >
                  <Icon name="wand" />
                  Fix
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {status === 'ready' && history && panel === 'history' && (
        <DesignHistory
          load={loadHistory}
          more={(row) =>
            histRef.current?.more?.(row, base.current) ?? Promise.resolve([])
          }
          refresh={histTick}
          current={base.current.id}
          viewing={viewing?.row.assetId}
          onView={viewVersion}
          nameOf={history.nameOf}
          branches={
            branches
              ? {
                  list: branchList(),
                  on: branch?.id || null,
                  tick: branchTick,
                  noun: 'app',
                  onNew: newBranch,
                  onOpen: openBranch,
                  onMerge: mergeBranch,
                  onDelete: deleteBranch,
                  onLeave: leaveBranch,
                }
              : null
          }
          running={!!agentRun}
          onClose={() => {
            setPanel(
              lastPanel.current === 'history' ? mode : lastPanel.current,
            );
            setViewing(null);
          }}
          onName={
            history?.rename
              ? (row, name) => {
                  const ok = histRef.current?.rename(
                    base.current,
                    row.jobId,
                    name,
                  );
                  if (ok)
                    setViewing((v) =>
                      v?.row.jobId === row.jobId
                        ? { ...v, row: { ...v.row, name: name || undefined } }
                        : v,
                    );
                  return ok;
                }
              : null
          }
        />
      )}
      {status === 'ready' && panel === 'design' && (
        <div
          className={'dz-rx-insp' + (working ? ' dz-busy' : '')}
          inert={working || undefined}
        >
          <ReactInspector
            key={picked ? `${picked.src}#${picked.idx}` : 'none'}
            info={inspected}
            comp={
              compPanel && {
                ...compPanel,
                library: libraryOfModule(compPanel.node.file),
              }
            }
            target={shownTarget}
            own={el ? ownText(el) : null}
            data={dataPaths}
            onDataText={(path, t) => designDataText(path, t)}
            vars={vars}
            fonts={appFonts}
            attrs={el ? attrsOf(el) : []}
            api={inspectorApi}
            library={library}
            onStyle={designStyle}
            onText={(t) => designText(t)}
            onSelect={(src) => tell({ filDesign: 'select', src, idx: 0 })}
            onCode={showInCode}
            onData={
              parts.data[0]
                ? () => studio?.openFile?.(parts.data[0].asset)
                : null
            }
          />
        </div>
      )}
      {status === 'ready' && agent && panel === 'agent' && (
        <DesignAgent
          agent={agent}
          workspaceId={asset.workspace_id}
          load={loadHistory}
          refresh={histTick}
          focus={focus}
          onClearFocus={() => setFocusOff(true)}
          pageBytes={text ? bareApp(text).length : 0}
          pictures={agent?.picturesFor?.(base.current) || []}
          pictureOf={agent?.pictureOf}
          running={agentRun && { ...agentRun, status: agentState?.status }}
          busy={agentBusy}
          asking={approval.asking}
          approvals={approval.chat}
          changed={changedMods}
          missed={missed}
          answers={answers}
          // Messages Claude worked on with Fil's tools, and the app's
          // change one asked for, made from its turn when it wasn't here.
          work={work.on ? work : null}
          workCtx={(id) => workSent.current.get(id)?.ctx || null}
          onWorkChange={(r, change, ctx) => {
            if (!takeChange(r.id)) return;
            setPanel('agent');
            setSeed({
              text: change,
              n: Date.now(),
              send: true,
              edit: true,
              ...(ctx ? { ctx } : {}),
            });
          }}
          sites={[]}
          onOpenSite={null}
          planning={planning}
          made={shownMade}
          mediaStatus={statusOf}
          noun="app"
          review={reviewShown}
          onReview={agent?.review ? runReview : null}
          onReviewNote={goToNote}
          onReviewFix={(skip) => {
            const route = review?.route;
            const notes = review?.notes || [];
            setReview(null);
            askAgent(
              reviewFixPrompt(
                notes,
                skip,
                rows.length > 1
                  ? `the ${pageName(route)} page (#${route}) of this app`
                  : 'this app',
              ),
            );
          }}
          onReviewClose={() => setReview(null)}
          seed={seed}
          queue={queue}
          hint={
            mode === 'design'
              ? 'Select anything in the app and say what to change in it, or describe a change to the app.'
              : 'Open a module and say what to change in it, or describe a change to the app.'
          }
          suggestions={[
            'Add a testimonials section with three quotes from the data',
            'Make the product cards show their price',
            'Add an About page to the navigation',
          ]}
          onSelect={(path) => {
            setSel(path);
            setPanel('code');
          }}
          onRun={runAgent}
          onStop={() => turnRef.current?.cancel()}
          onCancel={() =>
            agentRun && stopRun(agent, agentRun.jobId, setAgentRun)
          }
          onView={null}
        />
      )}
    </section>
  );
  // Over the app: that it stopped, and links that lead nowhere.
  const stageBars = (
    <>
      {/* The app stopped: what it said, where, and Fix. */}
      {ran?.error &&
        errorShut !== ran.error &&
        status === 'ready' &&
        !viewing && (
          <div className="dz-dead is-error" role="alert">
            <Icon name="warn" />
            <span className="t">
              <b>
                The app stopped
                {ran.path
                  ? ` in ${ran.path.split('/').pop()}${lineOf(ran.error) ? `, line ${lineOf(ran.error)}` : ''}`
                  : ''}
              </b>
              <span className="mono">{errorLine(ran.error, ran.path)}</span>
            </span>
            {ran.path && mods.some((m) => m.path === ran.path) && (
              <button
                type="button"
                className="btn btn-sm btn-plain"
                onClick={showError}
              >
                Show
              </button>
            )}
            {agent && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={working}
                onClick={() => fixError()}
              >
                <Icon name="wand" />
                Fix
              </button>
            )}
            <button
              type="button"
              className="fz-ib"
              aria-label="Dismiss"
              data-tip="Dismiss"
              onClick={() => setErrorShut(ran.error)}
            >
              <Icon name="x" />
            </button>
          </div>
        )}
      {dead.length > 0 && hiddenDead !== deadKey && status === 'ready' && (
        <div className="dz-dead" role="status">
          <Icon name="link" />
          <span className="t">{deadSentence(dead)}</span>
          {pages && dead.every((l) => l.route) ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={working}
              onClick={() =>
                addPages(
                  dead.map((l) => ({
                    label: pageLabel(l),
                    path: routePath(l.href),
                  })),
                )
              }
            >
              <Icon name="plus" />
              {dead.length === 1
                ? `Add ${pageLabel(dead[0])}`
                : `Add ${Math.min(dead.length, 4)} pages`}
            </button>
          ) : agent ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={working}
              data-tip="Puts the request in the agent: you see its cost before it runs"
              onClick={() => setUpPages(dead)}
            >
              <Icon name="wand" />
              {!pages && dead.some((l) => l.nav)
                ? 'Set up pages'
                : 'Fix with the agent'}
            </button>
          ) : null}
          <button
            type="button"
            className="fz-ib"
            aria-label="Dismiss"
            data-tip="Dismiss"
            onClick={() => setHiddenDead(deadKey)}
          >
            <Icon name="x" />
          </button>
        </div>
      )}
    </>
  );
  // An earlier version, looked at where the app is.
  const versionView = (
    <>
      {viewing && (
        <div className="dz-rx-version">
          <VersionApp key={viewing.asset.id} asset={viewing.asset} />
          {comparing && (
            <VersionCompare
              view={viewing}
              current={base.current}
              history={history}
              width={1440}
              prepare={withRuntime}
              sandbox="allow-scripts allow-forms allow-modals"
            />
          )}
          <div className="dz-vbar" role="status">
            <Icon name="history" />
            <span>
              <b>{describeVersion(viewing.row).title}</b>
              <small>{versionWhen(viewing.row.at)}</small>
            </span>
            {viewing.row.assetId !== base.current.id && history && (
              <button
                type="button"
                className={'btn btn-sm' + (comparing ? ' on' : '')}
                aria-pressed={comparing}
                onClick={() => setComparing((c) => !c)}
              >
                Compare
              </button>
            )}
            {viewing.row.assetId === base.current.id ? (
              <small className="dz-vnow">This is the current version</small>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={saving || working}
                onClick={restoreVersion}
              >
                {saving ? <span className="spin" /> : null}
                Restore this version
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setViewing(null)}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
  // Its design system's unsaved changes, shown with it (DraftBar.jsx); or
  // the branch it's on, to go back to the app or merge.
  const draftBar = branch ? (
    <div
      className="dz-draft dz-trying"
      role="status"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <span className="dz-draft-dot" aria-hidden="true" />
      <span className="dz-draft-t">
        On the branch <b>{branch.name}</b>. The app itself stays as it was.
      </span>
      <button
        type="button"
        className="btn btn-sm btn-plain"
        disabled={working}
        onClick={leaveBranch}
      >
        Back to the app
      </button>
      <button
        type="button"
        className="btn btn-sm btn-primary dz-draft-save"
        disabled={working}
        onClick={() => mergeBranch(branch)}
      >
        Merge
      </button>
    </div>
  ) : (
    <DraftBar
      look={look}
      onOpen={() => studio?.openFile?.(parts.system.asset)}
    />
  );
  /** The selection's options by it on the canvas, at `box` there (the
      canvas `size`), while nothing else has it (typing in place, the
      agent at work, an earlier version). */
  const floatBar = (box, size) =>
    box && fbarOn && designing && picked && !typing && !working && !viewing ? (
      <ReactFloatBar
        // A new selection starts with its popovers closed.
        key={`${picked.src}#${picked.idx || 0}`}
        box={box}
        stage={size}
        info={inspected}
        vars={vars}
        onStyle={designStyle}
        name={picked.tag + (picked.cls ? '.' + picked.cls.split(/\s+/)[0] : '')}
        onAsk={agent ? askAbout : null}
        onReplace={
          picked.tag === 'img'
            ? () =>
                inspectorApi.pickImage((src, a) =>
                  designAttrs({ src, srcset: null, ...pictureAlt(a) }),
                )
            : null
        }
        menu={() => [
          ...(picked.parents?.length
            ? [{ label: 'Select parent', v: 'parent', kbd: 'Esc' }]
            : []),
          ...(el ? [{ label: 'Show where it’s written', v: 'code' }] : []),
          { sep: true },
          { label: 'Duplicate', v: 'dup', kbd: '⌘D' },
          { label: 'Delete', v: 'del', kbd: '⌫' },
          { sep: true },
          { label: 'Hide this bar', v: 'hide' },
        ]}
        onMenu={(k) => {
          if (k === 'parent') return selectUp();
          if (k === 'code') return showInCode();
          if (k === 'dup') return duplicateNode(selectedAt());
          if (k === 'del') return removeNode(selectedAt());
          showFbar(false);
          toast(
            'Options by the selection are off. Turn them on again in View, in the Fil menu.',
            { quiet: true },
          );
        }}
      />
    ) : null;
  // Code mode's: the app running beside the code.
  const codeStage = (
    <div className="dz-react-stage" ref={stagePane}>
      {stageBars}
      {frameDoc ? (
        <iframe
          ref={frame}
          key={asset.id}
          className="dz-react-frame"
          title={`App: ${title || asset.name}`}
          sandbox="allow-scripts allow-forms allow-modals"
          srcDoc={frameDoc}
        />
      ) : (
        <span className="spin dz-spin" aria-label="Starting the app" />
      )}
      {versionView}
      {draftBar}
    </div>
  );
  // The canvas: every page at each breakpoint (ReactCanvas.jsx).
  const canvasStage = (
    <div
      className="dz-react-stage dz-rx-canvas"
      ref={stagePane}
      onDragOver={fileOver}
      onDrop={fileDropped}
    >
      {designing && appDoc && activeId ? (
        <ReactCanvas
          ref={canvasApi}
          doc={appDoc}
          rows={rows}
          active={activeId}
          reg={reg.current}
          selName={
            comp
              ? comp.name
              : picked
                ? picked.tag +
                  (picked.cls ? '.' + picked.cls.split(/\s+/)[0] : '')
                : ''
          }
          reveal={reveal}
          goTo={goTo}
          onActive={(id) => {
            selectLayer(null);
            editFrame(id);
          }}
          onEmpty={() => selectLayer(null)}
          onZoom={setZoom}
          keys={active && !askClose && !viewing}
          keep={canvasView}
          bar={floatBar}
          marks={reviewPins.length ? reviewPins : null}
          onMark={(m) => goToNote(m.layer)}
          drop={dropShow}
          cover={dropCover || fileCover}
        />
      ) : status === 'failed' ? null : (
        <span className="spin dz-spin" aria-label="Starting the app" />
      )}
      {stageBars}
      {versionView}
      {draftBar}
    </div>
  );
  // The Fil menu's rows, for it and for ⌘K (commands.js).
  const filMenus = () => [
    {
      label: 'File',
      items: [
        {
          label: 'Save a version',
          v: 'save',
          kbd: '⌘S',
          disabled: status !== 'ready' || working,
        },
        ...(history
          ? [
              {
                label: 'Version history',
                v: 'history',
                on: panel === 'history',
                disabled: status !== 'ready',
              },
            ]
          : []),
        { sep: true },
        {
          label: 'Download as a Vite project',
          v: 'project',
          disabled: status !== 'ready' || working,
        },
        {
          label: 'Download as one HTML file',
          v: 'html',
          disabled: status !== 'ready' || working,
        },
        {
          label: 'Save a picture of this page',
          v: 'png',
          disabled: status !== 'ready',
        },
        {
          label: 'Save a PDF of this page',
          v: 'pdf',
          disabled: status !== 'ready',
        },
        { sep: true },
        { label: 'Copy prompt', v: 'prompt', disabled: status !== 'ready' },
        { label: 'Copy for Figma', v: 'figma', disabled: status !== 'ready' },
        { label: 'Copy for Framer', v: 'framer', disabled: status !== 'ready' },
      ],
      run: (k) => {
        if (k === 'save') autosave.flush({ force: true, manual: true });
        if (k === 'history') toggleHistory();
        if (k === 'project' || k === 'html') download(k);
        if (k === 'png' || k === 'pdf') exportAs(k);
        if (k === 'prompt') copyPrompt();
        if (k === 'figma' || k === 'framer')
          copyLayers(k, layersOfApp(), toast);
      },
    },
    {
      label: 'Edit',
      items: [
        {
          label: 'Undo',
          v: 'undo',
          kbd: '⌘Z',
          disabled: !hist.current.done.length || working,
        },
        {
          label: 'Redo',
          v: 'redo',
          kbd: '⇧⌘Z',
          disabled: !hist.current.undone.length || working,
        },
      ],
      run: (k) => (k === 'undo' ? undo() : redo()),
    },
    {
      label: 'View',
      items: [
        ...(agent?.review
          ? [
              {
                label: 'Review this page',
                v: 'review',
                disabled: status !== 'ready' || working,
              },
              { sep: true },
            ]
          : []),
        { label: 'Options by the selection', v: 'fbar', on: fbarOn },
        ...(designing
          ? [
              {
                label: 'Motion timeline',
                v: 'timeline',
                kbd: '⇧T',
                on: timeline,
              },
              { sep: true },
              { label: 'Keyboard shortcuts', v: 'keys', kbd: '?' },
            ]
          : []),
      ],
      run: (k) =>
        k === 'review'
          ? runReview()
          : k === 'keys'
            ? setKeyList(true)
            : k === 'timeline'
              ? setTimeline((on) => !on)
              : k === 'fbar' && showFbar(!fbarOn),
    },
  ];
  if (commands)
    commands.current = {
      get list() {
        return status === 'ready' ? menuCommands(filMenus(), 'This app') : [];
      },
      run: (key) => runCommand(key, { menus: filMenus }),
    };
  useEffect(() => () => commands && (commands.current = null), [commands]);
  return (
    <div
      className="scrim on lv-editor dz dz-react"
      role="dialog"
      aria-modal="true"
      aria-label="React app"
      hidden={!active}
    >
      <div className="lv-ed-bar dz-bar">
        <FilMenu onClose={requestClose} site menus={filMenus} />
        {back && (
          <button
            type="button"
            className="icon-btn dz-back"
            aria-label={`Back to ${back.label}`}
            data-tip={`Back to ${back.label}`}
            onClick={back.open}
          >
            <Icon name="arrow-l" />
          </button>
        )}
        <EditorTitle
          name={title || asset.name}
          onRename={
            studio?.rename && studio.current
              ? (v) => studio.rename(studio.current, v)
              : null
          }
          sub={
            status === 'loading' ? (
              'Opening…'
            ) : (
              <>
                {`React app · ${mods.filter((m) => !m.style).length} ${mods.filter((m) => !m.style).length === 1 ? 'module' : 'modules'}`}
                <SavesAsYouGo />
              </>
            )
          }
        />
        <button
          type="button"
          className="icon-btn"
          aria-label="Undo"
          data-tip="Undo"
          data-key="⌘Z"
          disabled={!hist.current.done.length || working}
          onClick={undo}
        >
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Redo"
          data-tip="Redo"
          data-key="⇧⌘Z"
          disabled={!hist.current.undone.length || working}
          onClick={redo}
        >
          <Icon name="redo" />
        </button>
        {mode === 'design' ? (
          <button
            type="button"
            className="btn btn-sm btn-plain dz-zoom"
            aria-label="Zoom"
            disabled={!designing}
            onClick={(e) =>
              openMenu(
                e.currentTarget,
                [
                  { label: 'Zoom in', v: 'in', kbd: '⌘+' },
                  { label: 'Zoom out', v: 'out', kbd: '⌘−' },
                  { label: 'Zoom to fit', v: 'fit', kbd: '⇧1' },
                  { label: 'Zoom to page', v: 'page' },
                  {
                    label: 'Zoom to selection',
                    v: 'sel',
                    kbd: '⇧2',
                    disabled: !picked,
                  },
                  { sep: true },
                  { label: '50%', v: 0.5 },
                  { label: '100%', v: 1, kbd: '⌘0' },
                  { label: '200%', v: 2 },
                ],
                (k) => canvasApi.current?.zoom(k),
              )
            }
          >
            {Math.round(zoom * 100)}%
            <Icon name="chev-d" />
          </button>
        ) : (
          <button
            type="button"
            className={'icon-btn' + (wide ? ' on' : '')}
            aria-label={wide ? 'Show the code' : 'Preview only'}
            aria-pressed={wide}
            data-tip={wide ? 'Show the code' : 'Preview only'}
            onClick={() => setWide((w) => !w)}
          >
            <Icon name={wide ? 'code' : 'monitor'} />
          </button>
        )}
        <span className="sp" />
        {history && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Version history"
            aria-pressed={panel === 'history'}
            data-tip="Version history"
            disabled={status !== 'ready'}
            onClick={toggleHistory}
          >
            <Icon name="history" />
          </button>
        )}
        {status === 'ready' && (
          <SaveState
            saving={saving}
            dirty={dirty}
            failed={autosave.failed}
            onRetry={() => autosave.flush({ force: true })}
          />
        )}
        {/* View, Design and Code: the full view's tabs (ImageEditor.jsx),
            with the app's Code mode beside Design. */}
        {tabs?.({
          code: mode === 'code',
          onDesign: () => toMode('design'),
          onCode: () => toMode('code'),
        })}
        <button
          type="button"
          className="btn btn-sm"
          aria-label="Export"
          data-tip="Export"
          disabled={status !== 'ready' || working}
          onClick={downloadMenu}
        >
          <Icon name="share" />
          <span className="dz-dl-label">Export</span>
          <Icon name="chev-d" />
        </button>
      </div>
      <div
        className={
          'dz-body dz-react-body' +
          (mode === 'design' ? ' is-canvas' : wide ? ' wide' : '') +
          (timeline && designing ? ' has-tl' : '')
        }
        ref={panes.box}
        style={mode === 'design' ? undefined : panes.style}
      >
        <aside
          className="dz-left"
          aria-label={mode === 'design' ? 'Layers' : 'Files'}
          ref={leftPane}
        >
          {studio && (
            <DesignPages
              pages={sidePages}
              current={pages ? 'route:' + routeNow : studio.current}
              dirty={
                pages && studio.dirty.has(studio.current)
                  ? new Set([...studio.dirty, 'route:' + routeNow])
                  : studio.dirty
              }
              onOpen={openSide}
              onAdd={
                status === 'ready' && !working
                  ? () => setNaming({ add: 'page' })
                  : null
              }
              addTip={pages ? 'Add a page, in the navigation' : 'Add a page'}
              onRename={studio.rename}
            />
          )}
          {naming?.add === 'page' && (
            <div className="dz-left-in dz-page-new">
              <NameInput
                placeholder="About, Pricing…"
                onDone={(v) => (v ? addModule('page', v) : setNaming(null))}
              />
            </div>
          )}
          {mode === 'design' ? (
            <div className="dz-left-in dz-rx-left">
              <div className="dz-tabs dz-ltabs" role="tablist">
                {[
                  ['layers', 'Layers'],
                  ['insert', 'Insert'],
                  ['assets', 'Assets'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={left === id}
                    onClick={() => setLeft(id)}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  role="tab"
                  className="dz-ltabs-find"
                  aria-selected={left === 'find'}
                  aria-label="Find"
                  data-tip="Find"
                  data-key="⌘F"
                  onClick={() =>
                    left === 'find' ? setLeft('layers') : openFind()
                  }
                >
                  <Icon name="search" />
                </button>
              </div>
              <div
                className={'dz-left-b' + (working ? ' dz-busy' : '')}
                inert={working || undefined}
              >
                {status === 'ready' && left === 'layers' && (
                  <ReactLayers
                    key={activeId || ''}
                    tree={layers}
                    page={
                      rows.find((r) => r.key === routeOfFrame(activeId))
                        ?.name || 'Page'
                    }
                    sel={layerOn}
                    onSelect={selectLayer}
                    onHover={hoverLayer}
                    onOpen={openLayer}
                    onMove={(from, to, where) =>
                      moveNode(layerAt(from), layerAt(to), where)
                    }
                    onMenu={layerMenu}
                  />
                )}
                {status === 'ready' && left === 'find' && (
                  <FindPanel
                    find={find}
                    change={(p) => setFind((f) => ({ ...f, ...p }))}
                    here={{ name: '', hits: [] }}
                    others={findModules}
                    busy={false}
                    canReplace
                    unit="files"
                    hint="Words and alt text written in the app’s code."
                    onGo={goToHit}
                    onStep={stepHit}
                    onReplace={replaceHit}
                    onReplaceAll={replaceEverywhere}
                    onClose={() => setLeft('layers')}
                    focus={findAsk}
                  />
                )}
                {status === 'ready' && left === 'insert' && (
                  <InsertPanel
                    items={INSERT}
                    onInsert={insertItem}
                    onDragItem={dragOntoApp}
                    onPlaced={(at, it) => dropNow.current.insertItem(it, at)}
                    note="Click to add inside the selected box, or after the selected element; with nothing selected, it goes at the end of the page. Or drag it to where it goes."
                  />
                )}
                {status === 'ready' && left === 'assets' && (
                  <MediaPanel
                    libraries={librariesPanel}
                    workspaceId={asset?.workspace_id || null}
                    media={{
                      canvas: canvasLibrary || [],
                      library: library || [],
                      replacing: !!picked && !comp && picked.tag === 'img',
                      onPick: (a) => pickMedia(a),
                      onPut: (a, at) => dropNow.current.putMedia([a], at),
                      onDragItem: dragOntoApp,
                    }}
                  />
                )}
              </div>
              {builtFrom}
            </div>
          ) : (
            <div className="dz-left-in">
              <div className="dz-colls-h">
                <span>Files</span>
                <button
                  type="button"
                  className="fz-ib"
                  aria-label="Add a file"
                  data-tip="Add a component, page or stylesheet"
                  disabled={status !== 'ready' || working}
                  onClick={(e) =>
                    openMenu(
                      e.currentTarget,
                      [
                        { h: 'Add' },
                        {
                          label: 'Component',
                          sub: 'src/components/, with its CSS',
                          v: 'component',
                          icon: 'component',
                        },
                        {
                          label: 'Page',
                          sub: 'src/pages/',
                          v: 'page',
                          icon: 'file',
                        },
                        {
                          label: 'Stylesheet',
                          sub: 'src/, plain CSS',
                          v: 'css',
                          icon: 'palette',
                        },
                      ],
                      (v) => setNaming({ add: v }),
                    )
                  }
                >
                  <Icon name="plus" />
                </button>
              </div>
              <div
                className="dz-colls dz-files"
                role="listbox"
                aria-label="Modules"
              >
                {files.map((m) =>
                  naming?.rename === m.path ? (
                    <NameInput
                      key={m.path}
                      value={nameOf(m.path).replace(/\.\w+$/, '')}
                      onDone={(v) => (v ? renameModule(m, v) : setNaming(null))}
                    />
                  ) : (
                    <button
                      key={m.path}
                      type="button"
                      role="option"
                      aria-selected={m.path === sel}
                      className={
                        'ly dz-coll dz-file' + (m.path === sel ? ' on' : '')
                      }
                      data-tip={m.path}
                      onClick={() => {
                        setSel(m.path);
                        if (wide) setWide(false);
                        if (panel !== 'code') setPanel('code');
                      }}
                      onContextMenu={(e) => fileMenu(e, m)}
                      onDoubleClick={() =>
                        !working &&
                        !isEntry(m.path) &&
                        setNaming({ rename: m.path })
                      }
                    >
                      <Icon
                        name={
                          m.style
                            ? 'palette'
                            : /\/components\//.test(m.path)
                              ? 'component'
                              : /\/(pages|routes|views)\//.test(m.path)
                                ? 'file'
                                : 'code'
                        }
                      />
                      <span className="t">
                        {nameOf(m.path)}
                        {/* Components and pages say so by their icon; other folders by name. */}
                        {folderOf(m.path) &&
                          !/^(components|pages|routes|views)$/.test(
                            folderOf(m.path),
                          ) && <small> {folderOf(m.path)}</small>}
                      </span>
                      {ran?.error && ran.path === m.path && (
                        <span
                          className="dz-file-err"
                          aria-label="Has an error"
                        />
                      )}
                      <span
                        className="fz-ib dz-file-more"
                        role="button"
                        tabIndex={-1}
                        aria-label={`More for ${nameOf(m.path)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          fileMenu(e, m);
                        }}
                      >
                        <Icon name="dots" />
                      </span>
                    </button>
                  ),
                )}
                {naming?.add && naming.add !== 'page' && (
                  <NameInput
                    placeholder={
                      naming.add === 'component'
                        ? 'ProductCard, Hero…'
                        : naming.add === 'page'
                          ? 'About, Pricing…'
                          : 'theme, layout…'
                    }
                    onDone={(v) =>
                      v ? addModule(naming.add, v) : setNaming(null)
                    }
                  />
                )}
              </div>
              {builtFrom}
            </div>
          )}
        </aside>
        {mode !== 'design' && (
          <PaneHandle
            panes={panes}
            name="left"
            pane={leftPane}
            room={[
              [codePane, 320],
              [stagePane, 320],
            ]}
            min={180}
            max={420}
            label="Resize the files"
          />
        )}
        {mode === 'design' ? canvasStage : !wide && rightPanel}
        {timeline && designing && (
          <MotionTimeline
            rows={timelineRows}
            selected={picked?.src ? [picked.src] : []}
            deferred
            tick={ranTick}
            restTick={restTick}
            onSelect={(src) => {
              tell({ filDesign: 'select', src, idx: 0 });
              setReveal({ seq: Date.now(), src, idx: 0 });
            }}
            onHover={(src) =>
              tell({ filDesign: 'hover', src: src || null, idx: 0 })
            }
            onSet={(row, value) =>
              setAttrAt(row.id, motionAttr(row.kind), value)
            }
            onSeek={(items, at) =>
              toFrame({ filDesign: 'motionSeek', items, at })
            }
            onRest={() => toFrame({ filDesign: 'motionRest' })}
            onClose={() => setTimeline(false)}
          />
        )}
        {mode !== 'design' && !wide && (
          <PaneHandle
            panes={panes}
            name="code"
            pane={codePane}
            room={[[stagePane, 320]]}
            min={320}
            label="Resize the code"
          />
        )}
        {mode === 'design' ? rightPanel : codeStage}
      </div>

      {askClose && (
        <div
          className="scrim on dz-ask"
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved changes"
        >
          <div className="modal dz-ask-b">
            {!dirty && placing ? (
              <>
                <b>A new picture is still being made</b>
                <p>
                  It goes into {title || asset.name} when it’s done, while the
                  app is open here. If you close now, it arrives on the canvas
                  as its own node instead.
                </p>
              </>
            ) : (
              <>
                <b>Your changes to {title || asset.name} aren’t saved yet</b>
                <p>
                  Saving them didn’t work just now. Try again, or close without
                  them.
                  {placing &&
                    ' A new picture still being made goes into the app only while it’s open.'}
                  {closeNote && ` ${closeNote}`}
                </p>
              </>
            )}
            <div className="dz-ask-row">
              <button
                type="button"
                className={
                  'btn btn-sm' +
                  (!dirty && placing ? ' btn-primary' : ' btn-plain')
                }
                autoFocus={!dirty && placing}
                onClick={() => setAskClose(false)}
              >
                {!dirty && placing ? 'Keep it open' : 'Keep editing'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  // Thrown away: nothing more saves as it closes.
                  autosave.drop();
                  setAskClose(false);
                  onClose();
                }}
              >
                {!dirty && placing ? 'Close anyway' : 'Discard'}
              </button>
              {dirty && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  autoFocus
                  onClick={async () => {
                    if (await autosave.flush({ force: true })) {
                      setAskClose(false);
                      onClose();
                    }
                  }}
                >
                  Try again
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {pictureEdit &&
        images?.editFor &&
        createPortal(
          <div className="dz-pic-tools">
            <FullView
              asset={pictureEdit.asset}
              edit={images.editFor({ page: base.current, onFile: usePicture })}
              editing
              tool={pictureEdit.tool}
              use={{
                from: pictureEdit.asset.id,
                label: 'Use on the page',
                onUse: usePicture,
              }}
              onClose={() => setPictureEdit(null)}
            />
          </div>,
          document.body,
        )}
      {keyList && (
        <ShortcutList kind="react" find onClose={() => setKeyList(false)} />
      )}
      {picker && (
        <ImagePicker
          library={library}
          onUpload={dataApi?.upload}
          onPick={(src, a) => {
            const cb = picker.cb;
            setPicker(null);
            cb(src, a);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

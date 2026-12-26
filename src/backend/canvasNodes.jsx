import { showUrl } from './svg.js';
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { tasteLabel } from './taste.js';
import { Icon, KCOL, KICON, KLABEL, useUI, ClientLogo } from './ui.jsx';
import RunFailure from './RunFailure.jsx';
import { Markdown } from './markdown.jsx';
import { templateOf } from './imageTemplates.js';
import { isUpscale } from './imageTools.js';
import {
  Media,
  AskedFor,
  imageTool,
  modelItems,
  jobLabel,
  modelName,
  mb,
  fmtRes,
  modelsFor,
  FullButton,
  ratioOf,
  downloadHref,
  downloadClick,
  KN,
  GenField,
  BusyRing,
  Elapsed,
  TYPICAL,
  took,
  clock,
  spentOf,
  jobOf,
  creditsFor,
  creditRange,
  fmtCost,
  fmtRange,
  PostButtons,
  useGlbInfo,
  clipLabel,
  clipCat,
  clipIcon,
  pickClip,
  MadeBy,
  formatOf,
  useImageSize,
  shapeOf,
  useShapes,
  ACTIVE,
  pageText,
  firstModel,
  settingsFor,
  MakerMark,
  useAppPages,
  unavailable,
  useHostedFiles,
  EditToolsButton,
  editToolItems,
  MarkdownLinks,
  plainOffset,
} from './media.jsx';
import { isLottieAsset } from './lottieFile.js';
import { isRiveAsset } from './riveFile.js';
import { startModelFor } from './lastModels.js';
import { pageImages } from '../../server/pageImages.js';
import {
  FORMAT_LABEL,
  RETIRED_FORMATS,
  isSvgAsset,
  isProseAsset,
  isArticleAsset,
  isTextAsset,
  MAX_HISTORY_ITEM,
  FBX_PRESETS,
  MESH_LABEL,
  RETOPO_QUAD_MOST,
  TEXTURE_LABEL,
  TOOL_WORDS,
  facesLabel,
  modelTool,
  FINAL_RES,
  finalCredits,
  finalReady,
} from '../../server/models.js';
import { ONE_FILE } from './nodeRuns.js';
import { editsWithAgent } from './siteList.js';
import { formatLabel, lengthLabel } from '../../server/mediaFiles.js';
import { assetLinks } from './pageAssets.js';
import { LivePage } from './livePage.jsx';
import { isCloneDoc, siteName, cloneNote } from './webNodes.js';
import { mentionAt } from './mentions.js';
import { MentionMenu } from './MentionMenu.jsx';
import { PROMPT_TEXT_MAX } from './pasteText.js';
import { useMeshyMotions, actionsText } from './MotionPicker.jsx';
import { Still } from './CanvasCards.jsx';
import { BACKGROUNDS, LINK_STYLES, TINTS } from './canvasSettings.js';
import { isDataAsset } from './siteData.js';
import { isPlanAsset, KANBAN_MIME } from './plans.js';
import { DECK_MIME } from './decks.js';
import { isPostAsset } from './posts.js';
import { isCustomAsset } from './customNode.js';
import {
  RUN_RENEW,
  runGoing,
  runOn,
  runTag,
  runsOn,
  tabGone,
} from './model3d/agentRuns.js';
import {
  useInStep,
  useLiveData,
  setLiveData,
  quietVersion,
} from './siteLive.js';
import { SystemParts, SystemCard, SYSTEM_RATIO } from './siteParts.jsx';
import { sitePartsWords } from './siteHosts.js';
import { routePath } from './reactApp.js';
import { SYSTEM_MIME } from './designSystem.js';
import { downloadName } from './downloadName.js';
import { isSkillDoc } from './docs.js';
import { isCalcDoc } from './calc.js';
import { CalcSheet } from './calcView.jsx';
import { isTableDoc, readTable } from './table.js';
import { FILL_CREDITS, FILL_LEAST } from '../../server/fillPrice.js';
// A node made from what's connected that hasn't filled in by now never will.
export const FILL_STALE = 15 * 60e3;
import { TableFoot, TableTile, TableFacts } from './tableView.jsx';
import { DrawBoard, DrawFoot, DrawFacts } from './draw/DrawBoard.jsx';
import { DriveBody, DriveFoot, DriveFacts } from './DriveNode.jsx';
import { useDraw } from './draw/drawStore.js';
import { fitBytes, textBytes } from './docEdit.js';
import {
  DOC_BYTES,
  TEXT_BYTES,
  isEditableDoc,
  isLongDoc,
  sizeWords,
} from './longDocs.js';
import DocEditor, { docPic, docPoint } from './DocEditor.jsx';
import { itemOf as videoItem } from './video/canvasVideo.js';
import {
  RecordDrop,
  RecTileButton,
  RecSec,
  CleanBadge,
  BestBadge,
} from './video/RecNode.jsx';
import { ImportDrop } from './ImportDrop.jsx';
import { ReadChip, ReadPanel } from './VideoReading.jsx';
import { ClipsBody, ClipsTag, ClipsFacts } from './ClipsNode.jsx';
import { FROM_LABEL, importState } from './videoLinks.js';
import { bytes as sizeOf } from '../data/fileSizes.js';
import { needsKey } from '../data/providerKeys.js';
import { REC_NODE, recOf } from './video/recNode.js';
import { lengthLabel as editLength } from './video/edit.js';
import { exportOf } from './video/frames.js';
import { MovieCover } from './video/MovieCover.jsx';
import './video/videoNode.css';
import './workflows.css';
import { SYSTEM_FIRST, SYSTEM_BYTES } from './splitSystem.js';
import { NodeStamp, NodeWho } from './NodeHistory.jsx';

/* Node, panel and template components for the live canvas (WorkspaceCanvas). */

export const GEN = ['image', 'video', '3d', 'code', 'audio'];
export const OUTPUTS = GEN;
export const GEN_VERB = {
  image: 'Generate image',
  video: 'Generate video',
  '3d': 'Generate 3D model',
  code: 'Generate page',
  audio: 'Generate audio',
  auto: 'Plan and generate',
};
// A prompt's Auto medium: Claude Sonnet 5.5 plans the nodes it becomes.
const AUTO = { icon: 'spark', color: 'var(--accent)', label: 'Auto' };
const mediumLook = (m) =>
  m === 'auto' ? AUTO : { icon: KICON[m], color: KCOL[m], label: KLABEL[m] };
// Kinds whose output can feed another node; models are an end point.
const FEEDS = ['image', 'video', '3d', 'code'];
// Prompt fields grow with their text up to this height, then scroll; on a
// node they stop at NODE_FIELD_H, so a long prompt doesn't stretch it (the
// rest fades out below), and in the inspector at INSPECTOR_FIELD_H.
const MAX_FIELD_H = 300;
const NODE_FIELD_H = 50;
// A Prompt node's text, which is the whole node, keeps more room.
const PROMPT_NODE_H = 100;
const INSPECTOR_FIELD_H = 100;
// Tiles a node shows before pointing to the panel for the rest.
const MAX_TILES = 8;

/** A node's tiles in two columns, each placed in the shorter column so far
    at its own shape (width / height), so results made at different shapes
    sit together without gaps. */
function twoColumns(tiles, shapes) {
  const cols = [
    { h: 0, tiles: [] },
    { h: 0, tiles: [] },
  ];
  tiles.forEach((tile, i) => {
    const col = cols[1].h < cols[0].h ? cols[1] : cols[0];
    col.tiles.push(tile);
    // In column widths, with the 4px gap at a typical column's width.
    col.h += 1 / shapes[i] + 0.03;
  });
  return cols.map((c, i) => (
    <div key={i} className="node-col">
      {c.tiles}
    </div>
  ));
}

// Above any node's own stacking order (each new node takes the next one).
const REVIEW_Z = 1e6;
// A node's own settings a review's row can change.
const RUN_KEYS = ['ar', 'res', 'dur', 'quality', 'format', 'effort', 'n'];
// A Tripo tool on a wired model: its mark and its words (TOOL_WORDS).
export const POST_ICON = {
  agent: 'wand',
  rig: 'body',
  animate: 'steps',
  split: 'scissors',
  retexture: 'palette',
  retopo: 'mesh',
  upscale: 'sparkle',
  fbx: 'download',
};
// Tripo's tools for a model, as rows of a menu or buttons: each adds a node
// wired from it, which waits for Generate (WorkspaceCanvas toolNode).
export const MODEL_TOOLS = modelsFor('3d').filter(modelTool);
// Rigging and animating an existing model.
const RIG_MODEL = modelsFor('3d').find((m) => m.post === 'rig');
const ANIM_MODEL = modelsFor('3d').find((m) => m.post === 'animate');
const MESHY_ANIM = modelsFor('3d').find(
  (m) => m.post === 'animate' && m.provider === 'meshy',
);
export const RIG_LABEL = { off: 'No rig', rig: 'Rigged', animate: 'Animated' };
export const RIG_OPTION = { off: 'Off', rig: 'Rig', animate: 'Rig + animate' };
// A clip's sound, on a model that can leave it out (Kling 3.0).
export const SOUND_LABEL = { on: 'Audio', off: 'No audio' };
export const SOUND_OPTION = { on: 'On', off: 'Off' };
export const SOUND_HINT = {
  on: 'Sound designed to match the shot',
  off: 'A silent clip, cheaper below 4K',
};
// Draft mode (Seedance 2.5): a 480p preview, made final at 1080p later.
export const DRAFT_LABEL = { on: 'Draft', off: 'No draft' };
export const DRAFT_OPTION = { on: 'On', off: 'Off' };
export const DRAFT_HINT = {
  on: 'A 480p preview to check the shot, for less; make it final after',
  off: 'Made at the resolution you pick',
};
export const QUALITY_HINT = {
  low: 'Fast drafts',
  medium: 'Balanced detail and speed',
  high: 'Most detail, slower',
};
// A 3D model's detail (Tripo 3.1's texture, and its geometry at Ultra).
export const TEXTURE_HINT = {
  standard: 'Quicker, softer surfaces',
  detailed: 'Sharp faces and fine print',
  ultra: 'Finest shape too, for faces and hair up close',
};
/** A 3D model's detail on its chip: its texture, or Ultra detail. */
export const textureChip = (v) =>
  v === 'ultra' ? 'Ultra detail' : `${fmtRes(v)} texture`;
// How hard a page model thinks; more costs more.
export const EFFORT_HINT = {
  low: 'Quickest and cheapest, for simple pages',
  medium: 'Balanced, for most pages: the default',
  high: 'Thorough, for detailed pages',
  xhigh: 'Thinks longer, for complex pages',
  max: 'Thinks the longest, costs the most',
};
// How long an image model (Nano Banana, Muse Image) plans before it draws.
const THINK_HINT = {
  minimal: 'Quickest: draws with little planning',
  // Muse Image's low: one pass, without refining (its high is the default).
  low: 'Quicker: draws in one pass',
  medium: 'Plans the image first: the default',
  high: 'Plans longest, for busy scenes and text',
};
/** What a run's price means, where it's not the plain price: a page is
    billed for the tokens it uses. `range` is its range (creditRange). */
const costTitle = (m, range) =>
  m?.price
    ? `${priceText(range, true)}: billed for the tokens it uses`
    : undefined;
/** A price: a range ({ min, max } in cents, creditRange) as "$0.04–$0.50", or a
    number and the least it costs (`least`, a number; the same, or none, for
    a plain price). A `least` that's only true, unknown, says "Up to". */
export const priceText = (credits, least) =>
  credits && typeof credits === 'object'
    ? fmtRange(credits.min, credits.max)
    : typeof least === 'number'
      ? fmtRange(least, credits)
      : (least ? 'Up to ' : '') + fmtCost(credits);
/** The menu hint for an effort, on a node of `kind`. */
export const effortHint = (kind, v) =>
  (kind === 'image' ? THINK_HINT : EFFORT_HINT)[v];
export const RIG_HINT = {
  off: 'Just the model',
  rig: 'Adds a skeleton',
  animate: 'Skeleton and preset motions',
};
/** A setting's value on its chip, on a node of `kind`. */
export const settingChip = (kind, key, v) =>
  key === 'res'
    ? kind === '3d'
      ? textureChip(v)
      : fmtRes(v)
    : key === 'quality'
      ? fmtRes(v)
      : key === 'dur'
        ? `${v} s`
        : key === 'format'
          ? FORMAT_LABEL[v]
          : key === 'effort'
            ? `${fmtRes(v)} effort`
            : key === 'n'
              ? `×${v}`
              : key === 'rigging'
                ? RIG_LABEL[v]
                : key === 'sound'
                  ? SOUND_LABEL[v]
                  : key === 'draft'
                    ? DRAFT_LABEL[v]
                    : key === 'mesh'
                      ? v === 'keep'
                        ? 'Own mesh'
                        : MESH_LABEL[v]
                      : key === 'faces'
                        ? v === 'auto'
                          ? 'Auto faces'
                          : facesLabel(v)
                        : key === 'texture'
                          ? TEXTURE_LABEL[v]
                          : key === 'preset'
                            ? FBX_PRESETS[v]
                            : v;
/** Menu items for setting `key` of model `m` on a node of `kind`, the one
    `isOn` says is picked marked; a retired format (HTML slides) only on a node already on it. */
export const settingItems = (kind, m, key, isOn, { st = null } = {}) =>
  (m[key] || [])
    .filter((v) => key !== 'format' || !RETIRED_FORMATS.includes(v) || isOn(v))
    .filter(
      (v) =>
        key !== 'faces' ||
        st?.mesh !== 'quad' ||
        v === 'auto' ||
        Number(v) <= RETOPO_QUAD_MOST,
    )
    .map((v) => ({
      v,
      label: ['res', 'quality', 'effort'].includes(key)
        ? fmtRes(v)
        : key === 'format'
          ? FORMAT_LABEL[v]
          : key === 'rigging'
            ? RIG_OPTION[v]
            : key === 'sound'
              ? SOUND_OPTION[v]
              : key === 'draft'
                ? DRAFT_OPTION[v]
                : key === 'dur'
                  ? `${v} seconds`
                  : key === 'n'
                    ? `${v} ${v === 1 ? 'image' : 'variants'}`
                    : key === 'mesh'
                      ? MESH_LABEL[v]
                      : key === 'faces'
                        ? facesLabel(v)
                        : ['texture', 'preset'].includes(key)
                          ? settingChip(kind, key, v)
                          : v,
      icon: key === 'format' ? FORMAT_ICON[v] : undefined,
      sub:
        key === 'quality'
          ? QUALITY_HINT[v]
          : key === 'res' && kind === '3d'
            ? TEXTURE_HINT[v]
            : key === 'effort'
              ? effortHint(kind, v)
              : key === 'format'
                ? FORMAT_HINT[v]
                : key === 'rigging'
                  ? RIG_HINT[v]
                  : key === 'sound'
                    ? SOUND_HINT[v]
                    : key === 'draft'
                      ? DRAFT_HINT[v]
                      : ['mesh', 'texture'].includes(key)
                        ? toolPrice(m, st, key, v)
                        : undefined,
      on: isOn(v),
    }));
const SETTING_NAME = {
  model: 'Model',
  ar: 'Aspect ratio',
  res: 'Resolution',
  dur: 'Duration',
  quality: 'Quality',
  effort: 'Effort',
  format: 'What it makes',
  n: 'Images per run',
  rigging: 'Rigging',
  sound: 'Audio',
  draft: 'Draft mode',
  voice: 'Voice',
  mesh: 'Mesh',
  faces: 'Faces',
  texture: 'Quality',
  preset: 'For',
};
/** What `v` of setting `key` makes a tool's run cost, for its menu row. */
const toolPrice = (m, st, key, v) =>
  `${fmtCost(creditsFor(m, { ...st, [key]: v }))}`;
/** A setting's name, as its menu's heading, on a node of `kind`. */
export const settingName = (kind, key) =>
  key === 'res' && kind === '3d' ? 'Texture' : SETTING_NAME[key];
// What each Code node format makes (CODE_FORMATS).
export const FORMAT_HINT = {
  site: 'Pages, a design system and data, kept in step: the default',
  website: 'One self-contained page: the quickest, for a one-off',
  react: 'The site as a React app, with its components and data, to export',
  component: 'One UI element on its own, such as a card or a form',
  slides: 'A deck of 16:9 slides to click through',
  article: 'A post or guide in Markdown, with its pictures',
  text: 'Just the words: an email, a post, a script or copy',
  post: 'A post, thread or video as X, Threads, LinkedIn, Instagram, TikTok or YouTube show it',
  brand: 'Logo, colours, type and voice, laid out as a guide',
  motion: 'An animated piece that plays on its own',
  svg: 'A vector illustration, kept as an image',
  three: 'A real-time 3D scene you can turn',
  skill: 'A SKILL.md written from the flow before it',
  system: 'Colours, type and components pages share',
  data: 'The content pages show: collections of entries, as a CMS',
  calendar: 'Deadlines, launches and invoices on a month, by partner',
  tasks: 'A checklist or board to tick, by due date or partner',
  kanban: 'Columns of cards you drag along as work moves',
  deck: 'Slides to edit like Keynote, present and export',
  custom: 'Alpha: a tool of your own, running on its node',
};
// Each format's icon in the menu that picks it: an icon's name, or for a
// website and a React app the marks of HTML5 and React.
export const FORMAT_ICON = {
  site: <TechLogo kind="html" />,
  website: 'file',
  react: <TechLogo kind="react" />,
  component: 'component',
  slides: 'monitor',
  article: 'pilcrow',
  text: 'type',
  post: 'at',
  brand: 'diamond',
  motion: 'play-o',
  svg: 'pen-tool',
  three: 'rotate3d',
  skill: 'book',
  system: 'palette',
  data: 'database',
  calendar: 'calendar',
  tasks: 'list-checks',
  kanban: 'kanban',
  deck: 'slides',
  custom: 'sliders',
};
/** A setting chip's icon, before its value: what a Code node makes, as
    its menu shows it, and the bulb of how hard a model thinks. Other
    settings have none. */
export function chipIcon(key, v) {
  const icon =
    key === 'format'
      ? FORMAT_ICON[v]
      : key === 'effort'
        ? 'bulb'
        : key === 'taste'
          ? 'palette'
          : null;
  return typeof icon === 'string' ? <Icon name={icon} /> : icon || null;
}
// A Code node making part of a site, as its header names it: a website, an
// HTML page or a React app by the Code icon, its design system or its data
// by theirs.
const SITE_PART = {
  site: { label: 'Website' },
  website: { label: 'HTML' },
  react: { label: 'React' },
  system: { label: 'Design system', icon: 'component' },
  data: { label: 'Data', icon: 'database' },
};
/** React's atom and HTML5's shield (its 5 cut out), drawn plainly at icon
    size in the colour around them. */
export function TechLogo({ kind }) {
  return kind === 'react' ? (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1">
        <ellipse cx="12" cy="12" rx="10" ry="3.9" />
        <ellipse
          cx="12"
          cy="12"
          rx="10"
          ry="3.9"
          transform="rotate(60 12 12)"
        />
        <ellipse
          cx="12"
          cy="12"
          rx="10"
          ry="3.9"
          transform="rotate(120 12 12)"
        />
      </g>
      <circle cx="12" cy="12" r="1.9" fill="currentColor" />
    </svg>
  ) : (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M3.2 1.5h17.6l-1.6 18.1L12 22.5l-7.2-2.9L3.2 1.5zM7.6 5.6h8.9l-.2 2.3h-6.3l.2 2.5h5.9l-.6 6.4-3.5 1.1-3.5-1.1-.2-2.8h2.2l.1 1.3 1.4.4 1.4-.4.2-2.4H8.1L7.6 5.6z"
      />
    </svg>
  );
}
// A site part's Edit: what its steering prompt asks, and what it edits.
const STEER_ASK = {
  site: 'What should change on this page?',
  website: 'What should change on this page?',
  react: 'What should change in the app?',
  system: 'What should change in the design system?',
  data: 'What should change in the data?',
  calendar: 'What should change in the calendar?',
  tasks: 'What should change in the tasks?',
  kanban: 'What should change on the board?',
  deck: 'What should change in the slides?',
  post: 'What should change in the post?',
};
const STEER_NOUN = {
  site: 'page',
  website: 'page',
  react: 'app',
  system: 'design system',
  data: 'data',
  calendar: 'calendar',
  tasks: 'task list',
  kanban: 'board',
  deck: 'slides',
  post: 'post',
};
/** What a site part's Edit holds: its model's price for a run that reads
    its file (`asset`), the brief it was made from and the steering prompt
    (WorkspaceCanvas steerNode passes the same as its most). */
export const steerCredits = (m, s, ask, brief, asset) =>
  steerRange(m, s, ask, brief, asset).max;
/** The same as a range: the least it's likely to cost too (creditRange). */
const steerRange = (m, s, ask, brief, asset) =>
  creditRange(m, {
    ...s,
    chars:
      String(ask || '').length +
      Math.min(String(brief || '').length, MAX_HISTORY_ITEM),
    pageBytes: asset?.size_bytes || 0,
  });
const FORMAT_EMPTY = {
  site: 'Your site will appear here',
  website: 'Your page will appear here',
  react: 'Your app will appear here',
  component: 'Your component will appear here',
  slides: 'Your slides will appear here',
  article: 'Your article will appear here',
  text: 'Your text will appear here',
  post: 'Your post will appear here',
  brand: 'Your brand guide will appear here',
  motion: 'Your animation will appear here',
  svg: 'Your illustration will appear here',
  three: 'Your scene will appear here',
  skill: 'Your skill will appear here',
  system: 'Your design system will appear here',
  data: 'Your site’s data will appear here',
  calendar: 'Your calendar will appear here',
  tasks: 'Your tasks will appear here',
  kanban: 'Your board will appear here',
  deck: 'Your slides will appear here',
  custom: 'Your node will run here',
};
export const motionName = (m) => m[0].toUpperCase() + m.slice(1);
/** "Idle, Walk" for two motions or fewer, else "4 motions". */
const motionsText = (list) =>
  list.length <= 2 ? list.map(motionName).join(', ') : `${list.length} motions`;
export const NCOL = { ...KCOL, doc: 'var(--fg-3)' };
export const NICON = { ...KICON, doc: 'book' };
export const NLABEL = { ...KLABEL, doc: 'Document' };
export const wc = (t) => ((t || '').trim().match(/\S+/g) || []).length;
/** How many words document content `c` has: a long one's, as saved
    (longDocs.js), else its text's. */
const docWords = (c) =>
  isLongDoc(c) && c.words != null ? c.words : wc(c.text);
const DOC_EXT = {
  'application/pdf': 'pdf',
  'text/markdown': 'md',
  'text/html': 'html',
  'text/csv': 'csv',
  'application/json': 'json',
};
/** A document's format, from its name's extension or else its type. A web
    page pasted as a link is named by its title, and is a web page. */
/** Whether document node `n` is Markdown shown as itself: not a web page,
    an HTML page or a PDF it keeps. */
const isMarkdownDoc = (n, info) =>
  n.kind === 'doc' &&
  !n.c.url &&
  !info?.page &&
  !info?.pdf &&
  /^(MD|MARK|MDX)$/.test(docExt(n.c));
/** Whether document node `n` is plain text, edited as it reads: not
    Markdown, nor the words taken from a web page, HTML page or PDF. */
const isTextDoc = (n, info) =>
  n.kind === 'doc' &&
  !n.c.url &&
  !info?.page &&
  !info?.pdf &&
  !/^(MD|MARK|MDX|HTML?|PDF|WEB)$/.test(docExt(n.c));
/** What node `n` is filled as from the nodes wired into it (makeFrom,
    server/fillFrom.js): 'table', 'calc', 'md', 'txt' or 'survey', or null
    for a node that isn't filled that way. */
export const fillKindOf = (n, info) =>
  n?.kind !== 'doc' || !n.c || isSkillDoc(n.c)
    ? null
    : isTableDoc(n.c)
      ? 'table'
      : isCalcDoc(n.c)
        ? 'calc'
        : isMarkdownDoc(n, info)
          ? 'md'
          : // (Not a CSV or JSON file's: Claude writes prose.)
            isTextDoc(n, info) && docExt(n.c) === 'TXT'
            ? 'txt'
            : null;
/** "12 lines" of a calculator's sheet. */
const calcLines = (text = '') => {
  const n = text ? text.replace(/\n+$/, '').split('\n').length : 0;
  return n
    ? `${n.toLocaleString()} ${n === 1 ? 'line' : 'lines'}`
    : 'Type a sum on each line';
};
export const docExt = (c) =>
  (
    (c.url && 'web') ||
    /\.([a-z0-9]{1,5})$/i.exec(c.name || '')?.[1] ||
    DOC_EXT[c.mime] ||
    'txt'
  )
    .slice(0, 4)
    .toUpperCase();
/** "WAV · 1.25 s": a sound's format and length, where its row has one. */
export const soundFacts = (a) =>
  [
    formatLabel(a.mime_type, a.name),
    a.duration_ms != null && lengthLabel(a.duration_ms / 1000),
  ]
    .filter(Boolean)
    .join(' · ');
/** Kind used for colour and icon: references take their file's kind (a
    recording node, what it records: recNode.js). */
export const visualKind = (n, info) =>
  n.kind === 'asset'
    ? info?.asset?.kind ||
      REC_NODE[recOf(n.c)]?.kind ||
      (n.c.imp ? 'video' : null) ||
      'image'
    : n.kind;

/** Prompt text with a local draft; saves on pause and on blur, never
    silently overwrites another edit. With `mentions`, typing "/" or "@"
    opens a menu of what `mentions(trigger, query)` lists, in groups;
    `onMention(item)` does what picking one does and says what replaces the
    typed "/" or "@": its `text`, and the part of it to `select`. */
export function PromptField({
  value,
  onPreview,
  version,
  save,
  editable,
  className,
  rows,
  max = MAX_FIELD_H,
  fade,
  placeholder,
  label,
  autoFocus,
  copy,
  onEnter,
  mentions,
  onMention,
  // A document's text: held to this many bytes (docs.js), with a count as
  // it nears them.
  bytes,
  // Any other text: held to this many characters, what what it feeds takes
  // (a prompt what a run takes, PROMPT_TEXT_MAX; a fill's direction 2,000),
  // with a count as it nears them.
  most = 2000,
}) {
  const ui = useUI();
  const [text, setText] = useState(value || '');
  // Typing or pasting stops at the limit, and text already longer (an agent
  // writes prompts up to 9,000) is never cut short by an edit. (A field held
  // to 2,000 once cut a pasted prompt there, and one key in a 4,000-character
  // prompt pasted on the canvas cut it to 2,000 too.)
  const room = Math.max(most, text.length);
  const fit = (v) =>
    bytes ? fitBytes(v, bytes) : v.length > room ? v.slice(0, room) : v;
  const [conflict, setConflict] = useState(false);
  // The "/" or "@" being typed (mentionAt), its menu's active item, and a
  // token Escape closed, which stays closed until another is typed.
  const [token, setToken] = useState(null);
  const [active, setActive] = useState(0);
  const dismissed = useRef(-1);
  const caretNext = useRef(null);
  // Text past `max`, which a fading field fades out while it isn't focused.
  const [more, setMore] = useState(false);
  const area = useRef(null);
  // Grow with the text up to `max`, then scroll. Re-fits when the field is
  // resized; a hidden field (another view) keeps its last height.
  useLayoutEffect(() => {
    const el = area.current;
    const fit = () => {
      if (!el.offsetParent) return;
      el.style.height = 'auto';
      const chrome = el.offsetHeight - el.clientHeight;
      const h = el.scrollHeight + chrome;
      el.style.height = Math.min(h, max) + 'px';
      el.style.overflowY = h > max ? 'auto' : 'hidden';
      setMore(h > max);
    };
    fit();
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== w) {
        w = el.clientWidth;
        fit();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, max]);
  const focused = useRef(false),
    timer = useRef(0),
    last = useRef(value || ''),
    // The text and version this edit started from, for conflict detection.
    base = useRef({ text: value || '', version });
  useEffect(() => {
    // A read-only field follows the latest text even while focused.
    if ((!focused.current || !editable) && !conflict) {
      setText(value || '');
      last.current = value || '';
      base.current = { text: value || '', version };
    }
  }, [value, version, conflict, editable]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Focuses when asked, not only on mount: a new canvas's prompt is already
  // there when the canvas asks. The caret goes after any text.
  useEffect(() => {
    const el = area.current;
    if (!autoFocus || !el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);
  const flush = async (v, force) => {
    clearTimeout(timer.current);
    if (!editable || (v === last.current && !force)) return;
    last.current = v;
    const saved = await save(v, force ? null : base.current);
    if (saved) base.current = { text: v, version: saved };
    setConflict(!saved);
  };
  // What the "/" or "@" being typed lists, read as it changes.
  const groups = useMemo(
    () => (token && mentions ? mentions(token.trigger, token.query) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token],
  );
  const flat = groups ? groups.flatMap((g) => g.items) : [];
  // A search that matches nothing closes the menu; a bare "/" or "@" still
  // says why it has nothing to list.
  const listing = !!groups && (flat.length > 0 || !token.query);
  const at = Math.min(active, flat.length - 1);
  /** Follows the caret into and out of a "/" or "@" (mentionAt). */
  const track = (el) => {
    if (!mentions || !editable) return;
    const t =
      el.selectionStart === el.selectionEnd
        ? mentionAt(el.value, el.selectionStart)
        : null;
    if (!t) dismissed.current = -1;
    const next = t && t.start !== dismissed.current ? t : null;
    setToken((p) =>
      p?.start === next?.start &&
      p?.query === next?.query &&
      p?.trigger === next?.trigger
        ? p
        : next,
    );
  };
  // Each new search starts at its first item.
  useLayoutEffect(() => setActive(0), [token]);
  /** Picks `it`: onMention does what it does, and what it returns takes the
      place of the "/" or "@" typed. */
  const pick = (it) => {
    const el = area.current,
      t = token;
    setToken(null);
    const r = el && t && onMention?.(it);
    if (!r) return;
    // What was picked doesn't open the menu again.
    dismissed.current = r.text ? t.start : -1;
    const before = text.slice(0, t.start);
    let after = text.slice(Math.max(el.selectionStart, t.start));
    let ins = r.text || '';
    if (ins && !/^\s/.test(after)) ins += ' ';
    // Nothing in its place: no space left doubled.
    if (!ins && /(^|\s)$/.test(before)) after = after.replace(/^[ \t]+/, '');
    const v = fit(before + ins + after);
    const s = before.length;
    caretNext.current = r.select
      ? [s + r.select[0], s + r.select[1]]
      : [s + ins.length, s + ins.length];
    setText(v);
    onPreview?.(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(v), 900);
  };
  // After a pick, the caret goes after what replaced it, or a template's
  // first [bracket] is selected to type over.
  useLayoutEffect(() => {
    const s = caretNext.current,
      el = area.current;
    if (!s || !el) return;
    caretNext.current = null;
    el.setSelectionRange(s[0], s[1]);
  }, [text]);
  const field = (
    <textarea
      ref={area}
      className={className}
      rows={rows}
      placeholder={placeholder}
      aria-label={label}
      value={text}
      maxLength={bytes ? undefined : room}
      readOnly={!editable}
      onFocus={() => (focused.current = true)}
      onBlur={(e) => {
        focused.current = false;
        setToken(null);
        // A faded field shows its start again.
        if (fade) e.currentTarget.scrollTop = 0;
        flush(text);
      }}
      onChange={(e) => {
        const v = fit(e.target.value);
        setText(v);
        onPreview?.(v);
        clearTimeout(timer.current);
        // A document longer than its node holds is saved as typing leaves
        // it: each save is a new version of its file (longDocs.js).
        if (!bytes || textBytes(v) <= TEXT_BYTES)
          timer.current = setTimeout(() => flush(v), 900);
        track(e.target);
      }}
      onSelect={(e) => track(e.currentTarget)}
      onKeyDown={(e) => {
        // The "/" or "@" menu takes the arrows, Enter, Tab and Escape.
        if (listing && !e.nativeEvent.isComposing) {
          const n = flat.length;
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
            e.preventDefault();
            setActive((at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
            return;
          }
          if (((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') && n) {
            e.preventDefault();
            pick(flat[at]);
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            dismissed.current = token.start;
            setToken(null);
            return;
          }
        }
        if (e.key === 'Escape') e.currentTarget.blur();
        // Enter sends once the text is saved; Shift+Enter starts a new line.
        if (
          onEnter &&
          e.key === 'Enter' &&
          !e.shiftKey &&
          !e.nativeEvent.isComposing
        ) {
          e.preventDefault();
          const done = flush(text);
          e.currentTarget.blur();
          done.then(onEnter);
        }
      }}
    />
  );
  return (
    <>
      {fade ? (
        // The box is drawn by this wrapper, so the fade masks only the text.
        <div className={'lv-pf' + (more ? ' more' : '')}>
          {field}
          {copy && (
            <button
              type="button"
              className="icon-btn lv-pf-copy"
              data-tip="Copy prompt"
              aria-label="Copy prompt"
              onClick={() => {
                const done = () => ui?.toast('Copied to clipboard');
                // Where the browser refuses the clipboard, as the prototype
                // does: select the text and copy it the older way.
                const fallback = () => {
                  area.current.select();
                  if (document.execCommand('copy')) done();
                  else
                    ui?.toast('Select the text and copy it manually', {
                      bad: true,
                    });
                };
                navigator.clipboard?.writeText(text).then(done, fallback) ??
                  fallback();
              }}
            >
              <Icon name="copy" />
            </button>
          )}
        </div>
      ) : (
        field
      )}
      {bytes && editable && textBytes(text) >= bytes * 0.8 && (
        <div
          className={
            'lv-bytes' + (textBytes(text) > bytes * 0.97 ? ' full' : '')
          }
        >
          {sizeWords(textBytes(text))} of {sizeWords(bytes)}
        </div>
      )}
      {!bytes && editable && text.length >= most * 0.8 && (
        <div className={'lv-bytes' + (text.length >= most ? ' full' : '')}>
          {text.length.toLocaleString('en-US')} of{' '}
          {most.toLocaleString('en-US')} characters
        </div>
      )}
      {listing && (
        <MentionMenu
          field={area.current}
          groups={groups}
          active={at}
          empty={
            token.trigger === '@'
              ? 'No files to use here yet. Drop or upload some, or generate them.'
              : 'No templates or skills for this node yet.'
          }
          onPick={pick}
          onHover={setActive}
        />
      )}
      {conflict && (
        <div className="lv-conflict">
          <span>This was changed elsewhere. Your text is kept.</span>
          <button type="button" onClick={() => flush(text, true)}>
            Keep mine
          </button>
          <button
            type="button"
            onClick={() => {
              setConflict(false);
              setText(value || '');
              last.current = value || '';
              base.current = { text: value || '', version };
            }}
          >
            Use theirs
          </button>
        </div>
      )}
    </>
  );
}

/** Whether table, calculator or document `n` has nothing in it. */
const fillBlank = (n) =>
  !n.c.textId &&
  (isTableDoc(n.c)
    ? readTable(n.c.text).cells.every((r) => r.every((x) => !String(x).trim()))
    : !String(n.c.text || '').trim());

/** A table, calculator or document with nodes wired into it, as a
    generation node shows its inputs (server/fillFrom.js): their pictures,
    documents and pages, the words of the prompts feeding it, a direction
    while it's empty, and Generate with its price, the most it holds and
    the least it's likely to cost. Filled, Generate again writes it anew. */
function FillBar({ n, fill, filled, filling, act, editable, focus }) {
  const run = (
    <button
      type="button"
      className={'btn' + (filled ? '' : ' btn-primary')}
      data-nrun=""
      disabled={!editable || !!filling}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => act('fill', n.id)}
    >
      {filling ? (
        <span className="spin" />
      ) : (
        <Icon name={filled ? 'redo' : 'play'} />
      )}
      {filled ? 'Generate again' : 'Generate'}
      {!filling && (
        <span
          className="node-cost lv-price"
          title={`${priceText({ min: FILL_LEAST, max: FILL_CREDITS })}: billed for the tokens Claude uses`}
        >
          {priceText({ min: FILL_LEAST, max: FILL_CREDITS })}
        </span>
      )}
    </button>
  );
  const what = (
    <>
      <Refs
        info={{ videos: [], models: [], sounds: [], ...fill }}
        kind="code"
      />
      {fill.texts && (
        <div className="node-in ft">
          <Icon name="type" />
          <span>{fill.texts}</span>
        </div>
      )}
    </>
  );
  // Filled: what it's made from, and Generate again beside it.
  if (filled)
    return (
      <div className="lv-fill-in done">
        <div className="lv-fill-row">
          <div className="lv-fill-what">{what}</div>
          {run}
        </div>
      </div>
    );
  return (
    <div className="lv-fill-in">
      {what}
      <div className="lv-fill-row">
        <PromptField
          className="node-p"
          rows={1}
          max={NODE_FIELD_H}
          fade
          label="Direction"
          placeholder={
            fill.texts
              ? 'Add direction (optional)'
              : 'What to make from it (optional)'
          }
          value={n.c.ask || ''}
          onPreview={(ask) => act('previewText', n.id, 'ask', ask)}
          version={n.version}
          editable={editable && !filling}
          autoFocus={focus}
          save={(ask, base) => act('text', n.id, 'ask', ask, base)}
          onEnter={editable && !filling ? () => act('fill', n.id) : undefined}
        />
        {run}
      </div>
    </div>
  );
}

/** Thumbnails of the files feeding a generation node. */
function Refs({ info, kind }) {
  const files = [...info.images, ...info.videos];
  // A design system or site data feeding a page is what it's built with,
  // not a page it revises.
  const feeds = (info.codes || []).filter(
    (a) => isDataAsset(a) || a.mime_type === SYSTEM_MIME,
  );
  const pages = (info.codes || []).filter((a) => !feeds.includes(a));
  // A page pasted from the web is made again from what it shows, not
  // revised (server/pastedPages.js).
  const web = pages.filter((a) => info.pasted?.includes(a));
  const meshes = info.models || [];
  // Sound files wired in are there to compare with; no model hears them,
  // but a talking photo, which says them (`audios`).
  const sounds = info.sounds || [];
  const spoken = info.audios || [];
  if (
    !files.length &&
    !info.docs.length &&
    !pages.length &&
    !meshes.length &&
    !sounds.length &&
    !spoken.length
  )
    return null;
  const label =
    meshes.length && info.model?.post
      ? `${TOOL_WORDS[info.model.post]?.doing || (info.model.post === 'rig' ? 'Rigging' : 'Animating')} ${String(
          meshes[0].name,
        )
          .split(' · ')[0]
          .replace(/\.glb$/i, '')}`
      : kind === '3d' && files.length
        ? info.prepared
          ? 'Source image, prepared for 3D'
          : 'Source image'
        : kind === 'video' &&
            !info.model?.audioPrompt &&
            info.images.length === 1 &&
            !info.videos.length
          ? info.model?.avatar
            ? spoken.length
              ? 'Who speaks and what they say'
              : 'Who speaks'
            : 'Start frame'
          : [
              files.length &&
                `${files.length} reference${files.length > 1 ? 's' : ''}`,
              pages.length > web.length &&
                `${info.settings?.material ? 'from' : info.matches ? 'matching' : 'revising'} ${pages.length - web.length} page${pages.length - web.length > 1 ? 's' : ''}`,
              web.length &&
                `rebuilding ${web.length === 1 ? 'a web page' : `${web.length} web pages`}`,
              ...feeds.map((a) => `with ${a.name}`),
              info.docs.length &&
                `${info.docs.length} doc${info.docs.length > 1 ? 's' : ''}`,
              sounds.length &&
                (sounds.length === 1
                  ? `compare with ${sounds[0].name}`
                  : `${sounds.length} sounds to compare with`),
              spoken.length &&
                (info.model?.audioPrompt
                  ? `${spoken.length} audio reference${spoken.length > 1 ? 's' : ''}`
                  : `says ${spoken[0].name}`),
            ]
              .filter(Boolean)
              .join(' · ')
              .replace(/^./, (c) => c.toUpperCase());
  return (
    <div className="node-in lv-refs">
      {files
        .slice(0, 5)
        .map((a) =>
          a.kind === 'video' ? (
            <video key={a.id} src={a.small || a.url} muted preload="metadata" />
          ) : (
            <img key={a.id} src={a.thumb || a.url} alt="" draggable="false" />
          ),
        )}
      {info.prepared && (
        // The redraw Claude had made for Tripo, which the model came from.
        <span className="lv-prep" data-tip="Prepared for 3D">
          <Icon name="arrow-r" />
          <img
            src={info.prepared.thumb || info.prepared.url}
            alt="Prepared for 3D"
            draggable="false"
          />
        </span>
      )}
      {meshes.slice(0, 2).map((a) => (
        <span key={a.id} className="lv-doc-chip">
          <Icon name="cube" />
        </span>
      ))}
      {pages.slice(0, 2).map((a) => (
        <span key={a.id} className="lv-doc-chip">
          <Icon name="terminal" />
        </span>
      ))}
      {info.docs.slice(0, 3).map((d, i) => (
        <span key={i} className="lv-doc-chip">
          <Icon name="book" />
        </span>
      ))}
      {[...spoken, ...sounds].slice(0, 2).map((a) => (
        <span key={a.id} className="lv-doc-chip">
          <Icon name="music" />
        </span>
      ))}
      <span>{label}</span>
    </div>
  );
}

// The "Inspire from" preset, which replaces the prompt: new takes on an
// image reference. Variations of a reference start from VARY_PROMPT.
export const VARY_PROMPT =
  'Make variations of this image, keeping its subject and style.';
export const INSPIRE_PROMPT =
  'Change the name, the text, the numbers and the brand, and explore new ideas inspired by this image.';

/** Claude Sonnet 5.5's review of a run before it starts, asked like Claude
    Code's questions: what would go wrong, a question, up to three proposals
    (the recommended one first, picked with a click or its number), and a
    field to answer in your own words, which asks again. The picked
    proposal lists what it makes, each changed here before anything runs:
    the images it makes first (their model, shape and resolution, or an
    image of your own in their place) and the node's own run (its model and
    settings, the node's footer chips while the review is open), or the
    files it splits the run into (a Code node each, any of them left out
    with a click) and the design system they're built on, made first
    unless it's turned off. Its prompts can be edited before they're used. */
export function ReviewCard({ n, info, act, editable }) {
  const r = info.review;
  const { openMenu } = useUI();
  const [pick, setPick] = useState(0);
  const [edits, setEdits] = useState({});
  // Changes to the images each option makes first, by `option:image`: a
  // model, shape, resolution or quality, or `own`, an image of the user's
  // own used in its place.
  const [tweaks, setTweaks] = useState({});
  // The node's settings picked in its row: an option's own proposal for
  // them no longer applies, even where the pick is what the node had.
  const [kept, setKept] = useState(() => new Set());
  // Files an option makes that are left out, by `option:part`.
  const [dropped, setDropped] = useState(() => new Set());
  // Options whose design system is switched from SYSTEM_FIRST, by index.
  const [flipped, setFlipped] = useState(() => new Set());
  const [own, setOwn] = useState('');
  const area = useRef(null);
  const o = r.options[pick] || r.options[0];
  const p = o.prepare;
  const text = edits[pick] ?? (p?.prompt || o.prompt || '');
  // A page's section images, each prompt editable on its own.
  const secs = o.sections || [];
  const secText = (j) => edits[`${pick}:${j}`] ?? secs[j].prompt;
  // Several files, a Code node each: each one's prompt editable on its own,
  // sent with the prompt they share.
  const pts = o.parts || [];
  const ptText = (j) => edits[`${pick}:p${j}`] ?? pts[j].prompt;
  const ptOn = (k, j) => !dropped.has(`${k}:${j}`);
  const ptsOn = (k) => (r.options[k].parts || []).filter((_, j) => ptOn(k, j));
  const shownPts = pts.flatMap((_, j) => (ptOn(pick, j) ? [j] : []));
  // The design system several files are built on, made first: only for
  // two or more, which it makes match.
  const sysOn = (k) => SYSTEM_FIRST !== flipped.has(k);
  const sysMade = (k) => sysOn(k) && ptsOn(k).length > 1;
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight + 2, MAX_FIELD_H * 0.6) + 'px';
  }, [text, pick]);
  const now = info.model;
  // The models that run here, and the settings last picked for each.
  const picks = info.reviewPicks || {};
  const imageModel = (id) => modelsFor('image').find((y) => y.id === id);
  const kindModel = (id) => modelsFor(n.kind).find((y) => y.id === id);
  const tweak = (k, j, patch) =>
    setTweaks((t) => ({
      ...t,
      [`${k}:${j}`]: { ...t[`${k}:${j}`], ...patch },
    }));
  /** The images option `k` makes first (a prepared image, then a page's
      sections) as set here: each one's model, settings and price, or the user's
      own image in its place, which costs nothing. */
  const madeFirst = (k) => {
    const x = r.options[k];
    return [
      ...(x.prepare ? [{ ...x.prepare, refs: true }] : []),
      ...(x.sections || []),
    ].map((y, j) => {
      const t = tweaks[`${k}:${j}`] || {};
      const m = imageModel(t.model || y.model);
      if (!m) return { ...y, own: t.own || null, credits: 0 };
      const s = settingsFor(m, {
        ...picks.prefs?.[m.id],
        ar: t.ar || y.ar,
        ...(t.res ? { res: t.res } : {}),
        ...(t.quality ? { quality: t.quality } : {}),
        n: 1,
      });
      return {
        ...y,
        m,
        model: m.id,
        ar: s.ar,
        res: s.res,
        quality: s.quality,
        own: t.own || null,
        credits: t.own
          ? 0
          : creditsFor(m, { ...s, refs: y.refs ? info.images.length : 0 }),
      };
    });
  };
  // The node's model, shape or length, once set here or on the node since
  // it was reviewed: an option's own proposal for it no longer applies.
  const held = (k) =>
    kept.has(k) ||
    (!!r.at &&
      (k === 'model'
        ? now?.id !== r.at.model
        : (info.settings?.[k] ?? null) !== r.at[k]));
  /** The node's own run under option `x`: its model and settings, and which
      of them the option changes. */
  const runOf = (x) => {
    const by = (k) => (x[k] && !held(k) ? x[k] : null);
    const m = kindModel(by('model')) || now;
    if (!m) return null;
    // Another model takes what the node has that it supports, as picking
    // the option does.
    const want = {
      ...(m === now ? info.settings : { ...picks.prefs?.[m.id], ...n.c }),
      ...(by('ar') ? { ar: by('ar') } : {}),
      ...(by('dur') ? { dur: by('dur') } : {}),
      // Several files are each an HTML component.
      ...(x.parts?.length ? { format: 'component' } : {}),
    };
    const s = { ...info.settings, ...settingsFor(m, want) };
    return {
      m,
      s,
      by: {
        model: m !== now,
        ar: !!by('ar') && s.ar === x.ar,
        dur: !!by('dur') && s.dur === x.dur,
      },
    };
  };
  /** The design system's run before several files on `run` (runOf): the
      same model, its price as { min, max } (creditRange). */
  const systemRun = (run) => creditRange(run.m, { ...run.s, format: 'system' });
  /** What option `k` costs: the images it makes first, this node's run
      (a page starts by itself once its images are done; a clip or model
      waits to be run), and their total. */
  const partsOf = (k) => {
    const run = runOf(r.options[k]);
    // A page's price is a range: the least it's likely to cost, and the
    // most it holds (creditRange). `least` is the total's.
    const { min, max: cost } = run
      ? creditRange(run.m, run.s)
      : { min: 0, max: 0 };
    const first = madeFirst(k);
    const page = n.kind === 'code';
    // Several files: a run of this model for each one kept, each reading
    // the design system when it's made first, and the system's run.
    if (r.options[k].parts?.length) {
      const many = ptsOn(k).length;
      const sys = run && sysMade(k) ? systemRun(run) : null;
      const one = sys
        ? creditRange(run.m, {
            ...run.s,
            pageBytes: (run.s.pageBytes || 0) + SYSTEM_BYTES,
          })
        : { min, max: cost };
      return {
        images: 0,
        count: 0,
        run: one.max * many,
        runLeast: one.min * many,
        system: sys,
        total: run && many ? one.max * many + (sys?.max || 0) : null,
        least: one.min * many + (sys?.min || 0),
      };
    }
    if (!first.length)
      return {
        images: 0,
        count: 0,
        run: cost,
        runLeast: min,
        total: run ? cost : null,
        least: min,
      };
    const made = first.filter((y) => !y.own);
    const images = made.reduce((t, y) => t + y.credits, 0);
    return {
      images,
      count: made.length,
      run: page ? cost : 0,
      runLeast: page ? min : 0,
      total: images + (page ? cost : 0),
      least: images + (page ? min : 0),
    };
  };
  const creditsOf = (k) => partsOf(k).total;
  /** Option `k`'s changes in a line, for the options not picked. */
  const changes = (k) => {
    const x = r.options[k],
      run = runOf(x);
    return [
      x.prepare &&
        [x.prepare.name, imageModel(x.prepare.model)?.name, x.prepare.ar]
          .filter((v, i) => v && (i || x.sections?.length))
          .join(' · '),
      x.sections?.length &&
        `${x.sections.length} section ${x.sections.length === 1 ? 'image' : 'images'}: ${x.sections.map((y) => y.name).join(', ')}`,
      x.parts?.length &&
        `${x.parts.length} HTML components${sysMade(k) ? ' on one design system' : ''}: ${x.parts
          .slice(0, 5)
          .map((y) => y.name)
          .join(', ')}${x.parts.length > 5 ? ', …' : ''}`,
      // The whole plan's price, in its parts: the images, then the page.
      madeFirst(k).length > 0 &&
        n.kind === 'code' &&
        (({ images, count, run: page, runLeast, least }) =>
          `${count} ${count === 1 ? 'image' : 'images'} ${fmtCost(images)} + page ${priceText(page, runLeast)} = ${priceText(images + page, least)}`)(
          partsOf(k),
        ),
      run?.by.model && `${now?.name} → ${run.m.name}`,
      run?.by.ar && `${info.settings?.ar || 'Shape'} → ${run.s.ar}`,
      run?.by.dur && `${info.settings?.dur || '?'} s → ${run.s.dur} s`,
    ].filter(Boolean);
  };
  const first = madeFirst(pick);
  const made = first.filter((y) => !y.own);
  const run = runOf(o);
  const cost = creditsOf(pick);
  // Prompts of images the user's own replace aren't used.
  const pOwn = !!p && !!first[0]?.own;
  const secOwn = (j) => !!first[(p ? 1 : 0) + j]?.own;
  const shownSecs = secs.flatMap((_, j) => (secOwn(j) ? [] : [j]));
  const prompted = shownSecs.length + (p && !pOwn ? 1 : 0);
  const go = (choice, extra) => act('review', n.id, choice, extra);
  /** A menu of setting `key` (or the model) for a row: `models` to pick
      from, `m` and `value` what it's on now. */
  const menu = (el, key, { kind, m, value, models }, set) =>
    openMenu(
      el,
      [
        { h: settingName(kind, key) },
        ...(key === 'model'
          ? modelItems(models, value, null)
          : settingItems(kind, m, key, (v) => v === value)),
      ],
      set,
    );
  // Settings a row offers: those its model has a choice of.
  const choices = (m, keys) => keys.filter((k) => m?.[k]?.length > 1);
  const name = n.c.name || KLABEL[n.kind];
  return (
    <div
      className="node-in lv-review"
      role="group"
      aria-label="Review by Claude Sonnet 5.5"
      onKeyDown={(e) => {
        if (e.target.closest('input,textarea')) return;
        const k = Number(e.key);
        if (k >= 1 && k <= r.options.length) setPick(k - 1);
      }}
    >
      <div className="lv-review-h">
        <Icon name="spark" />
        <b>Review</b>
        <span>Claude Sonnet 5.5</span>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close the review"
          data-tip="Close"
          onClick={() => go('close')}
        >
          <Icon name="x" />
        </button>
      </div>
      {r.summary && <p className="lv-review-sum">{r.summary}</p>}
      <p className="lv-review-q" id={`rq-${n.id}`}>
        {r.question}
      </p>
      <div
        className="lv-review-opts"
        role="radiogroup"
        aria-labelledby={`rq-${n.id}`}
      >
        {r.options.map((x, k) => {
          const c = creditsOf(k);
          const on = k === pick;
          const ch = on ? [] : changes(k);
          return (
            <div key={k} className="lv-review-o" data-on={on || undefined}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                className="lv-review-opt"
                disabled={!editable}
                onClick={() => setPick(k)}
              >
                <span className="num">{k + 1}</span>
                <span className="mt">
                  <b>
                    {x.label}
                    {k === 0 && r.options.length > 1 && <em>Recommended</em>}
                  </b>
                  {x.detail && <small>{x.detail}</small>}
                  {ch.length > 0 && (
                    <small className="ch">{ch.join(' · ')}</small>
                  )}
                </span>
                {c != null && (
                  <span className="lv-price">
                    {priceText(c, partsOf(k).least)}
                  </span>
                )}
              </button>
              {on && (first.length > 0 || run) && (
                // What it makes, each changed here before anything runs.
                <ul
                  className="lv-review-set"
                  aria-label={`What ${x.label} makes`}
                >
                  {first.map((y, j) => (
                    <li key={j} className="lv-review-row">
                      <button
                        type="button"
                        className={'lv-review-slot' + (y.own ? ' own' : '')}
                        aria-label={
                          y.own
                            ? `Change your image for ${y.name}`
                            : `Use your own image for ${y.name}`
                        }
                        data-tip={
                          y.own
                            ? 'Change your image'
                            : 'Use your own image instead'
                        }
                        disabled={!editable}
                        onClick={(e) =>
                          act('ownImage', e.currentTarget, y.name, (a) =>
                            tweak(k, j, { own: a }),
                          )
                        }
                      >
                        {y.own ? (
                          <img src={y.own.thumb || y.own.url} alt="" />
                        ) : (
                          <Icon name="img-plus" />
                        )}
                      </button>
                      <span className="mt">
                        <span className="lv-review-rh">
                          <b>{y.name}</b>
                          {!y.own && (
                            <span className="lv-price">
                              {fmtCost(y.credits)}
                            </span>
                          )}
                        </span>
                        <span className="lv-review-chips">
                          {y.own ? (
                            <>
                              <small>Your image, as it is</small>
                              <button
                                type="button"
                                className="chip"
                                disabled={!editable}
                                onClick={() => tweak(k, j, { own: null })}
                              >
                                <Icon name="spark" />
                                Generate instead
                              </button>
                            </>
                          ) : (
                            y.m &&
                            [
                              'model',
                              ...choices(y.m, ['ar', 'res', 'quality']),
                            ].map((key) => (
                              <button
                                key={key}
                                type="button"
                                className="chip"
                                data-tip={settingName('image', key)}
                                disabled={!editable}
                                onClick={(e) =>
                                  menu(
                                    e.currentTarget,
                                    key,
                                    {
                                      kind: 'image',
                                      m: y.m,
                                      value: key === 'model' ? y.model : y[key],
                                      // An image made from the references
                                      // needs a model that takes them all.
                                      models: (picks.images || []).filter(
                                        (z) =>
                                          !y.refs ||
                                          (z.images || 0) >= info.images.length,
                                      ),
                                    },
                                    (v) => tweak(k, j, { [key]: v }),
                                  )
                                }
                              >
                                {key === 'model'
                                  ? y.m.name
                                  : settingChip('image', key, y[key])}
                                <Icon name="chev-d" className="i chev" />
                              </button>
                            ))
                          )}
                        </span>
                      </span>
                    </li>
                  ))}
                  {x.parts?.length > 0 && (
                    // Several files, a Code node each: the node makes the
                    // first. Any can be left out.
                    <li className="lv-review-row">
                      <span
                        className="lv-review-slot kind"
                        style={{ color: KCOL.code }}
                      >
                        <Icon name={KICON.code} />
                      </span>
                      <span className="mt">
                        <span className="lv-review-rh">
                          <b>
                            {ptsOn(k).length
                              ? `${ptsOn(k).length} HTML ${ptsOn(k).length === 1 ? 'component' : 'components'}`
                              : 'Pick the sections to make'}
                          </b>
                          {ptsOn(k).length > 1 && (
                            <small
                              data-tip={`${name} makes the first, a new Code node each of the others`}
                            >
                              {ptsOn(k).length - 1} new{' '}
                              {ptsOn(k).length === 2 ? 'node' : 'nodes'}
                            </small>
                          )}
                        </span>
                        <span className="lv-review-chips">
                          {x.parts.map((y, j) => {
                            const on = ptOn(k, j);
                            return (
                              <button
                                key={j}
                                type="button"
                                className="chip lv-review-part"
                                aria-pressed={on}
                                data-tip={on ? 'Leave it out' : 'Make it'}
                                disabled={!editable}
                                onClick={() =>
                                  setDropped((d) => {
                                    const next = new Set(d);
                                    if (on) next.add(`${k}:${j}`);
                                    else next.delete(`${k}:${j}`);
                                    return next;
                                  })
                                }
                              >
                                {on && <Icon name="check" />}
                                {y.name}
                              </button>
                            );
                          })}
                        </span>
                      </span>
                    </li>
                  )}
                  {x.parts?.length > 0 && run && ptsOn(k).length > 1 && (
                    // The design system they're built on, made first so
                    // they match; it can be turned off.
                    <li
                      className="lv-review-row"
                      data-off={!sysOn(k) || undefined}
                    >
                      <span
                        className="lv-review-slot kind"
                        style={{ color: KCOL.code }}
                      >
                        <Icon name={FORMAT_ICON.system} />
                      </span>
                      <span className="mt">
                        <span className="lv-review-rh">
                          <b>Design system</b>
                          <small data-tip="Every component is built on its tokens: one palette, type scale, spacing and radii">
                            {sysOn(k) ? 'Made first' : 'Off'}
                          </small>
                          {sysOn(k) && (
                            <span className="lv-price">
                              {priceText(systemRun(run))}
                            </span>
                          )}
                          <button
                            type="button"
                            role="switch"
                            className="switch"
                            aria-checked={sysOn(k)}
                            aria-label="Make a design system first"
                            data-tip={
                              sysOn(k)
                                ? 'Make the components without it'
                                : 'Build the components on one design system'
                            }
                            disabled={!editable}
                            onClick={() =>
                              setFlipped((f) => {
                                const next = new Set(f);
                                if (next.has(k)) next.delete(k);
                                else next.add(k);
                                return next;
                              })
                            }
                          />
                        </span>
                      </span>
                    </li>
                  )}
                  {run && (
                    <li className="lv-review-row">
                      <span
                        className="lv-review-slot kind"
                        style={{ color: KCOL[n.kind] }}
                      >
                        <Icon name={KICON[n.kind]} />
                      </span>
                      <span className="mt">
                        <span className="lv-review-rh">
                          <b>{x.parts?.length ? 'Each component' : name}</b>
                          {first.length > 0 && (
                            <small>
                              {n.kind !== 'code'
                                ? 'Generate it after'
                                : made.length
                                  ? `Starts after the ${made.length === 1 ? 'image' : 'images'}`
                                  : `Starts with your ${first.length === 1 ? 'image' : 'images'}`}
                            </small>
                          )}
                          <span className="lv-price">
                            {priceText(
                              x.parts?.length && sysMade(k)
                                ? creditRange(run.m, {
                                    ...run.s,
                                    pageBytes:
                                      (run.s.pageBytes || 0) + SYSTEM_BYTES,
                                  })
                                : creditRange(run.m, run.s),
                            )}
                            {x.parts?.length ? ' each' : ''}
                          </span>
                        </span>
                        <span className="lv-review-chips">
                          {['model', ...choices(run.m, RUN_KEYS)]
                            // Several files are each an HTML component.
                            .filter(
                              (key) => !(x.parts?.length && key === 'format'),
                            )
                            .map((key) => {
                              const value =
                                key === 'model' ? run.m.id : run.s[key];
                              const was =
                                key === 'model'
                                  ? now?.name
                                  : now?.[key] &&
                                    settingChip(
                                      n.kind,
                                      key,
                                      info.settings?.[key],
                                    );
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  className={
                                    'chip' +
                                    (run.by[key] ? ' lv-review-new' : '')
                                  }
                                  data-tip={
                                    run.by[key]
                                      ? `${settingName(n.kind, key)} · proposed, was ${was}`
                                      : settingName(n.kind, key)
                                  }
                                  disabled={!editable}
                                  onClick={(e) =>
                                    menu(
                                      e.currentTarget,
                                      key,
                                      {
                                        kind: n.kind,
                                        m: run.m,
                                        value,
                                        models: picks.models || [],
                                      },
                                      // On the node itself, as its footer
                                      // chips do.
                                      (v) => {
                                        setKept((s) => new Set(s).add(key));
                                        if (key === 'model')
                                          act('setModel', n.id, v);
                                        else act('patch', n.id, { [key]: v });
                                      },
                                    )
                                  }
                                >
                                  {key !== 'model' && chipIcon(key, value)}
                                  {key === 'model'
                                    ? run.m.name
                                    : settingChip(n.kind, key, value)}
                                  <Icon name="chev-d" className="i chev" />
                                </button>
                              );
                            })}
                        </span>
                      </span>
                    </li>
                  )}
                </ul>
              )}
            </div>
          );
        })}
        <form
          className="lv-review-own"
          onSubmit={(e) => {
            e.preventDefault();
            if (own.trim()) go('direct', { text: own });
          }}
        >
          <span className="num">{r.options.length + 1}</span>
          <input
            className="input"
            value={own}
            maxLength={500}
            disabled={!editable}
            placeholder="Something else? Tell Sonnet what you want"
            aria-label="Your own direction"
            onChange={(e) => setOwn(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
          />
          <button
            type="submit"
            className="icon-btn"
            aria-label="Ask again with this direction"
            data-tip="Ask again"
            disabled={!editable || !own.trim()}
          >
            <Icon name="send" />
          </button>
        </form>
      </div>
      {((text && !pOwn) || shownSecs.length > 0 || shownPts.length > 0) && (
        <details className="lv-review-edit">
          <summary>
            {pts.length
              ? shownPts.length
                ? `Prompts for ${shownPts.length} ${shownPts.length === 1 ? 'component' : 'components'}`
                : 'Prompt'
              : shownSecs.length
                ? `Prompts for ${prompted} ${prompted === 1 ? 'image' : 'images'}`
                : p && !pOwn
                  ? `Prompt for ${p.name}`
                  : 'Prompt'}
            <Icon name="chev-d" className="i chev" />
          </summary>
          {text && !pOwn && (shownSecs.length > 0 || pts.length > 0) && (
            <span className="lv-review-k">
              {pts.length ? 'Every component' : p ? p.name : 'Page prompt'}
            </span>
          )}
          {text && !pOwn && (
            <textarea
              ref={area}
              className="node-p lv-review-p"
              value={text}
              maxLength={2000}
              readOnly={!editable}
              aria-label={p ? `Prompt for ${p.name}` : 'Proposed prompt'}
              onChange={(e) =>
                setEdits((d) => ({ ...d, [pick]: e.target.value }))
              }
              onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
            />
          )}
          {shownSecs.map((j) => (
            <label key={j} className="lv-review-sec">
              <span className="lv-review-k">
                {secs[j].name} · {first[(p ? 1 : 0) + j]?.ar || secs[j].ar}
              </span>
              <textarea
                className="node-p lv-review-p"
                rows={3}
                value={secText(j)}
                maxLength={2000}
                readOnly={!editable}
                onChange={(e) =>
                  setEdits((d) => ({
                    ...d,
                    [`${pick}:${j}`]: e.target.value,
                  }))
                }
                onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
              />
            </label>
          ))}
          {shownPts.map((j) => (
            <label key={`p${j}`} className="lv-review-sec">
              <span className="lv-review-k">{pts[j].name}</span>
              <textarea
                className="node-p lv-review-p"
                rows={3}
                value={ptText(j)}
                maxLength={800}
                readOnly={!editable}
                onChange={(e) =>
                  setEdits((d) => ({
                    ...d,
                    [`${pick}:p${j}`]: e.target.value,
                  }))
                }
                onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
              />
            </label>
          ))}
          {p && o.prompt && (
            <p className="lv-review-k">
              This node’s prompt is rewritten for the new image too.
            </p>
          )}
        </details>
      )}
      <div className="lv-review-a">
        <button
          type="button"
          className="icon-btn lv-review-x"
          aria-label="Cancel the review"
          data-tip="Cancel"
          onClick={() => go('close')}
        >
          <Icon name="x" />
        </button>
        <button
          type="button"
          className="btn btn-sm btn-plain"
          disabled={!editable}
          onClick={() => go('as-is')}
        >
          Generate as is
        </button>
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={
            !editable ||
            (p ? !pOwn && !text.trim() : !!o.prompt && !text.trim()) ||
            shownSecs.some((j) => !secText(j).trim()) ||
            (pts.length > 0 && !shownPts.length) ||
            shownPts.some((j) => !ptText(j).trim())
          }
          onClick={() =>
            go('pick', {
              index: pick,
              text,
              sections: secs.map((_, j) => secText(j)),
              ...(pts.length
                ? {
                    parts: shownPts.map((j) => ({
                      name: pts[j].name,
                      prompt: ptText(j),
                    })),
                    system: sysMade(pick),
                  }
                : {}),
              images: first.map((y) => ({
                model: y.model,
                ar: y.ar,
                res: y.res,
                quality: y.quality,
                own: y.own,
              })),
              keep: ['model', 'ar', 'dur'].filter(held),
            })
          }
        >
          {pts.length
            ? shownPts.length
              ? `Make ${sysMade(pick) ? 'system + ' : ''}${shownPts.length} ${shownPts.length === 1 ? 'component' : 'components'}`
              : 'Make components'
            : first.length
              ? n.kind === 'code'
                ? // The whole queue: its images, then the page by itself.
                  made.length
                  ? `Make ${made.length} ${made.length === 1 ? 'image' : 'images'} + page`
                  : 'Make the page'
                : made.length > 1
                  ? `Make ${made.length} images`
                  : made.length
                    ? `Make ${made[0].name}`
                    : 'Use your image'
              : 'Apply and generate'}
          {cost > 0 && (
            <span className="node-cost lv-price">
              {priceText(cost, partsOf(pick).least)}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

/* The "+" handle leans toward the cursor while hovered, like Flora's. Measured
   from the node's edge (where the handle rests), so its own offset never feeds
   back; converted to canvas units so the pull is the same at any zoom. */
const PORT_PULL = 0.28;
function pullPort(e) {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const p = e.currentTarget,
    node = p.parentElement,
    r = node.getBoundingClientRect(),
    k = (node.offsetWidth / r.width) * PORT_PULL;
  p.style.setProperty('--mx', `${(e.clientX - r.right) * k}px`);
  p.style.setProperty('--my', `${(e.clientY - r.top - r.height / 2) * k}px`);
}
function releasePort(e) {
  e.currentTarget.style.removeProperty('--mx');
  e.currentTarget.style.removeProperty('--my');
}
export function galleryOfNode(n, info) {
  const result = info.picked || (n.kind === '3d' ? info.upload : null);
  if (n.kind === '3d') return result ? [result] : [];
  return info.outs?.length ? info.outs : result ? [result] : [];
}
/** The tiles a node's run in progress shows ahead of its gallery: while
    planning or submitting, one per image it makes; once a varied run is
    under way (a job per image), one per image still running. A node being
    checked has made its takes, and its check's mend or retake makes one more.
    The chat shows the same (ChatPanel.jsx). */
export const pendingTiles = (n, info) =>
  info.status !== 'gen' || info.label === 'Checking'
    ? 0
    : n.kind !== 'image' || n.c.mending
      ? 1
      : n.c.varied && info.label !== 'Planning' && info.label !== 'Submitting'
        ? Math.max(1, info.active)
        : info.settings?.n || 1;

/** A 3D agent's run on its model's tile (model3d/agentRuns.js): it's at work
    with the editor closed, Stop; what it came to, and the way to it. */
function AgentRunTag({ n, act, editable, step = false }) {
  const who = act('agentWho');
  const r = runOn(n.c, who?.me) || runsOn(n.c)[0] || null;
  const going = runGoing(r);
  const [, tick] = useState(0);
  // (A claim not renewed reads differently after a while.)
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => tick((k) => k + 1), RUN_RENEW);
    return () => clearInterval(t);
  }, [going]);
  const tag = runTag(r, who?.me, {
    gone: tabGone,
    who: who?.nameOf?.(r?.by)?.split(' ')[0] || 'Someone',
  });
  // (A step's own tile says the rest: working, and what it made or why not.)
  if (!tag || (step && tag.state !== 'wait')) return null;
  const click = editable && (tag.open || tag.carry);
  return (
    <span
      className={'node-tag lv-agent-run is-' + tag.state}
      role={click ? 'button' : undefined}
      tabIndex={click ? 0 : undefined}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={
        click
          ? (e) => (
              e.stopPropagation(),
              act(tag.carry ? 'agentCarry' : 'agentOpen', n.id)
            )
          : undefined
      }
    >
      {tag.state === 'going' ? (
        <span className="spin" />
      ) : (
        <Icon
          name={
            tag.state === 'done'
              ? 'check'
              : tag.state === 'failed' || tag.state === 'left'
                ? 'warn'
                : tag.state === 'wait'
                  ? 'bolt'
                  : 'dot'
          }
        />
      )}
      {tag.text}
      {editable && tag.stop && (
        <button
          type="button"
          aria-label="Stop"
          data-tip="Stop"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            act('agentStop', n.id);
          }}
        >
          <Icon name="x" />
        </button>
      )}
    </span>
  );
}

export const Node = memo(function Node({
  n,
  info,
  // A React app's page picked on it (/about).
  page,
  // A Website node (siteHosts.js): { frame, pages, parts, pick, name }. Its
  // frame (where it is, its size, its id on the canvas) is `frame`'s, the
  // page or part picked in it is `n`, and each page and part is a tile.
  site = null,
  // A design system or data dragged out of its Website node: that node's
  // id, for the button that attaches it back.
  attach = null,
  sel,
  single,
  editable,
  act,
  focus,
  renaming,
  // A Markdown document being edited in place: where it was opened
  // ({ x, y, scroll }), or null.
  editing,
  // A version of it shown instead of it (its history).
  viewing = null,
  // Picked alone: the kinds it can switch to while it's new (`kinds`, or
  // null) and the kind Claude suggests for its words (`offer`), or null.
  switcher = null,
}) {
  const ref = useRef(null);
  const { openMenu } = useUI();
  const [h, setH] = useState(0);
  // The node on the canvas: a Website node's frame, else the node itself.
  const fr = site?.frame || n;
  // A site part's steering prompt as it's typed (saved a moment later):
  // what Edit sends.
  const [steerLive, setSteerLive] = useState(null);
  useEffect(() => setSteerLive(null), [n.c.steer]);
  // A calculator's line count as its sheet shows it, typed but not yet
  // saved too, for its footer.
  const [calcCount, setCalcCount] = useState(null);
  // What a Code node is called once it makes part of a site, and its icon
  // (until then, a Code node).
  // (A Website node is a website whichever of its parts is picked.)
  const part =
    n.kind === 'code' && ['done', 'gen'].includes(info?.status)
      ? SITE_PART[
          site?.parts.some((p) => p.id === n.id)
            ? fr.c.format
            : info?.settings?.format
        ]
      : null;
  // Markdown documents: rendered preview or the source.
  const [docTab, setDocTab] = useState('preview');
  // A document's text as it's written in place, not yet saved, for its
  // footer's size and words.
  const [docTyped, setDocTyped] = useState(null);
  // Edited in place, it shows its Preview again after.
  useEffect(() => {
    if (editing) setDocTab('preview');
    else setDocTyped(null);
  }, [editing]);
  const docLink = useContext(MarkdownLinks);
  // Report height so links attach to the vertical centre of each node.
  useLayoutEffect(() => {
    const el = ref.current;
    const ro = new ResizeObserver(() => {
      // A hidden canvas measures 0; keep the last real height.
      if (!el.offsetHeight) return;
      setH(el.offsetHeight);
      act('height', fr.id, el.offsetHeight);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fr.id, act]);
  const vk = visualKind(n, info);
  // A 3D node rigging or animating a model reads as the prototype's Rig node.
  const post = n.kind === '3d' ? info.model?.post : null;
  // A step of the 3D agent going: its button stops it.
  const stopsHere =
    post === 'agent' &&
    info.status === 'gen' &&
    runOn(n.c, act('agentWho')?.me)?.by === act('agentWho')?.me;
  // A Lottie or Rive animation (lottieFile.js, riveFile.js) is a motion of
  // its own.
  const lottie =
    n.kind === 'asset' && isLottieAsset(info.asset) && !info.asset.archived;
  const rive =
    n.kind === 'asset' && isRiveAsset(info.asset) && !info.asset.archived;
  const color = lottie || rive ? NCOL.video : NCOL[vk],
    icon = POST_ICON[post] || (lottie ? 'spline' : rive ? 'shapes' : NICON[vk]);
  // The 3D model this node shows, and the motions in it.
  const glb = useGlbInfo(
    n.kind === 'asset'
      ? info.asset
      : n.kind === '3d'
        ? info.picked || info.upload
        : null,
  );
  // A model with no shape setting (an upscale, a cutout) keeps its
  // picture's: the result's once there is one, the reference's before.
  const natural = useImageSize(
    ['image', 'video'].includes(n.kind) && info.model && !info.model.ar
      ? info.picked || info.outs?.[0] || info.images?.[0]
      : null,
  );
  // Each image or video result keeps the shape it was made at, whatever the
  // node is set to now: learned from its picture, then remembered.
  useShapes(
    ['image', 'video'].includes(n.kind) ? info.outs || [] : [],
    MAX_TILES,
  );
  // A React app's pages, a tile each (its file read for its list).
  const appPages = useAppPages(
    n.kind === 'code' && n.c.format === 'react' ? info.outs?.[0] : null,
  );
  // A page picked that the app no longer has: Home again.
  useEffect(() => {
    if (
      page &&
      appPages &&
      !appPages.some((p) => routePath(p.path) === routePath(page))
    )
      act('pickPage', n.id, undefined);
  }, [page, appPages, act, n.id]);
  // The file an Animate node works on: a skeleton its rigger didn't make
  // means rigging it again.
  const srcGlb = useGlbInfo(
    post === 'animate' || modelTool(info.model) ? info.models?.[0] : null,
  );
  const reRig =
    post === 'animate' && !!srcGlb?.rigged && !info.settings?.rigged;
  // What a tool does to a rigged model: only an FBX keeps its skeleton, and
  // Tripo's leaves its motions out.
  const loses =
    modelTool(info.model) && srcGlb?.rigged && info.status !== 'done'
      ? post === 'fbx'
        ? srcGlb.clips?.length
          ? 'Tripo keeps its skeleton but leaves its motions out. The 3D editor’s Export › FBX keeps them, free.'
          : null
        : 'It comes back without its skeleton and motions. Rig it again after.'
      : null;
  // Meshy's motions are named from its library.
  const motionLib = useMeshyMotions(!!info.settings?.actions);
  const clipChip = glb?.clips.length ? (
    <button
      key="clip"
      type="button"
      className="chip"
      disabled={!editable}
      data-tip="Motion"
      onClick={(e) => act('clipMenu', n.id, glb.clips, e.currentTarget)}
    >
      <Icon name="steps" />
      {clipLabel(pickClip(glb.clips, n.c.clip))}
    </button>
  ) : null;
  // A drawing open for drawing here (draw/drawStore.js).
  const drawing = useDraw((s) => n.kind === 'draw' && s.active === fr.id);
  // Being made from what's connected (server/fillFrom.js), until it's
  // written or, a run gone quiet, a while after it began.
  const filling =
    n.c.filling && Date.now() - (n.c.filling.at || 0) < FILL_STALE
      ? n.c.filling
      : null;
  // Filled from what's wired into it, as a generation node is (FillBar):
  // its direction asked for while it's empty.
  const fillIn = info.fill && fillKindOf(n, info) ? info.fill : null;
  const fillEmpty = !!fillIn && fillBlank(n);
  const cls =
    n.kind === 'asset'
      ? `n-${vk} n-ref`
      : n.kind === 'doc'
        ? `n-text lv-n-doc${isTableDoc(n.c) ? ' lv-n-table' : ''}`
        : n.kind === 'draw'
          ? `n-draw lv-draw${drawing ? ' lv-drawing' : ''}`
          : `n-${n.kind}`;
  const out = OUTPUTS.includes(n.kind);
  const gen = info.status === 'gen';
  // A sound file feeds audio nodes and prompts, as the sound to compare with;
  // a drawing, a picture of it.
  const canFeed =
    n.kind === 'text' ||
    n.kind === 'doc' ||
    n.kind === 'draw' ||
    (n.kind === 'asset' && (FEEDS.includes(vk) || vk === 'audio')) ||
    (FEEDS.includes(n.kind) && post !== 'fbx');
  let tag = null,
    body,
    foot;

  if (n.kind === 'text') {
    const medium = info.medium || 'image',
      look = mediumLook(medium);
    body = (
      <>
        <PromptField
          className="node-txt"
          rows={4}
          max={PROMPT_NODE_H}
          fade
          label="Prompt"
          placeholder="Describe a shot, a product or a character"
          most={PROMPT_TEXT_MAX}
          value={n.c.text}
          onPreview={(text) => act('previewText', n.id, 'text', text)}
          version={n.version}
          editable={editable}
          autoFocus={focus}
          save={(text, base) => act('text', n.id, 'text', text, base)}
          mentions={(t, q) => act('mentions', n.id, t, q)}
          onMention={(it) => act('mention', n.id, it)}
        />
        {switcher?.offer && (
          <KindOffer n={n} offer={switcher.offer} act={act} />
        )}
        {/* References wired into the prompt go into whatever it makes. */}
        {info.attached > 0 && <Refs info={info} kind={medium} />}
      </>
    );
    foot = (
      <footer className="node-f">
        {editable ? (
          <>
            <button
              type="button"
              className="chip lv-medium"
              aria-label="Generate as"
              onClick={(e) => act('mediumMenu', n.id, e.currentTarget)}
            >
              <Icon name={look.icon} style={{ color: look.color }} />
              {look.label}
              <Icon name="chev-d" className="i chev" />
            </button>
            <span className="sp" style={{ flex: 1 }} />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!wc(n.c.text) || info.planning}
              data-tip={
                !wc(n.c.text)
                  ? 'Write a prompt first'
                  : info.runs
                    ? `Makes ${info.runs}, the node it feeds`
                    : medium === 'auto'
                      ? 'Claude plans the nodes; you confirm before anything runs'
                      : GEN_VERB[medium]
              }
              onClick={(e) => act('quick', n.id, e.currentTarget)}
            >
              {info.planning ? (
                <span className="spin" />
              ) : (
                <Icon name={medium === 'auto' ? 'spark' : 'play'} />
              )}
              {info.planning
                ? 'Planning'
                : medium === 'auto'
                  ? 'Plan'
                  : 'Generate'}
              {info.quickCost != null && (
                // What the run will cost, as on generation nodes.
                <span className="node-cost lv-price">
                  {priceText(info.quickCost, info.quickLeast)}
                </span>
              )}
            </button>
          </>
        ) : (
          <>
            <span className="node-hint">{wc(n.c.text)} words</span>
          </>
        )}
      </footer>
    );
  } else if (n.kind === 'draw') {
    // A drawing: its board, drawn on together (draw/DrawBoard.jsx).
    body = <DrawBoard n={n} active={drawing} />;
    foot = (
      <DrawFoot
        n={n}
        active={drawing}
        editable={editable}
        onDraw={(on) => act('draw', n.id, on)}
      />
    );
  } else if (n.kind === 'doc' && isTableDoc(n.c)) {
    // A table: its cells typed in here, its rows and columns sized,
    // added and moved here too (tableView.jsx).
    body = (
      <TableTile
        n={n}
        editable={editable}
        act={act}
        autoFocus={focus && !fillEmpty}
      />
    );
    foot = <TableFoot n={n} editable={editable} act={act} chip={null} />;
  } else if (n.kind === 'doc' && isCalcDoc(n.c)) {
    // A calculator: its lines typed here, each one's answer beside it
    // (calcView.jsx), and full screen to work in.
    // A long one (longDocs.js) shows its first lines, all of them full
    // screen.
    body = (
      <div className="lv-calc-frame">
        <CalcSheet
          text={n.c.text || ''}
          version={n.version}
          onPreview={(text) => act('previewText', n.id, 'text', text)}
          editable={editable && !isLongDoc(n.c)}
          partial={isLongDoc(n.c)}
          save={(text, base) => act('text', n.id, 'text', text, base)}
          label={n.name}
          autoFocus={focus && !fillEmpty}
          onText={(text) => setCalcCount(calcLines(text))}
        />
      </div>
    );
    foot = (
      <footer className="node-f">
        {/* A long one's size: its node holds only its first lines. */}
        <span className="node-hint lv-ellipsis">
          {isLongDoc(n.c)
            ? sizeWords(n.c.size || 0)
            : (calcCount ?? calcLines(n.c.text))}
        </span>
        <button
          type="button"
          className="icon-btn lv-calc-open"
          aria-label={editable ? 'Open full screen' : 'View full size'}
          data-tip={editable ? 'Open full screen' : 'View full size'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => act('fullDoc', n.id, true)}
        >
          <Icon name="expand" />
        </button>
      </footer>
    );
  } else if (n.kind === 'doc') {
    tag = (
      <span className="node-tag">{isCloneDoc(n.c) ? 'HTML' : docExt(n.c)}</span>
    );
    // A Clone shows its copy of the page, never the site, so it can't pass for
    // it. An HTML document renders as the page, a PDF as its first page (all of
    // them in the full view); other documents show their text.
    body = n.c.url ? (
      <div className="node-out">
        <div
          className="tile"
          style={{ aspectRatio: ratioOf('code'), cursor: 'default' }}
          onDoubleClick={() => info.page && act('fullOn', n.id, info.page)}
        >
          {info.page ? (
            <Media asset={info.page} />
          ) : (
            <span className="lv-ph">
              <span className="spin" />
            </span>
          )}
          {info.page && (
            <FullButton onClick={() => act('fullOn', n.id, info.page)} />
          )}
        </div>
      </div>
    ) : info.page ? (
      <div className="node-out">
        <div
          className="tile"
          style={{ aspectRatio: ratioOf('code'), cursor: 'default' }}
          onDoubleClick={() => act('fullOn', n.id, info.page)}
        >
          <Media asset={info.page} />
          <FullButton onClick={() => act('fullOn', n.id, info.page)} />
        </div>
      </div>
    ) : info.pdf ? (
      <div className="node-out">
        <div
          className="tile lv-pdf-tile"
          style={{ cursor: 'default' }}
          onDoubleClick={() => act('full', info.pdf)}
        >
          <Media asset={info.pdf} />
          <FullButton onClick={() => act('full', info.pdf)} />
        </div>
      </div>
    ) : /^(MD|MARK|MDX)$/.test(docExt(n.c)) ? (
      <>
        {editing && editable && !isLongDoc(n.c) ? (
          // Edited in place as rich text, its bar where the tabs were.
          <DocEditor
            text={n.c.text || ''}
            version={n.version}
            at={editing}
            max={DOC_BYTES}
            save={(text, base) => act('text', n.id, 'text', text, base)}
            onChange={setDocTyped}
            onDone={() => act('editDocDone', n.id)}
          />
        ) : (
          <>
            <div className="lv-doc-bar">
              <div className="seg lv-doc-tabs" role="group" aria-label="View">
                {['preview', 'code'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={docTab === t}
                    onClick={() => setDocTab(t)}
                  >
                    {t === 'preview' ? 'Preview' : 'Code'}
                  </button>
                ))}
              </div>
              {/* (Not one too long to edit in Fil, longDocs.js.) */}
              {editable && isEditableDoc(n.c) && (
                <button
                  type="button"
                  className="lv-doc-edit-b"
                  data-tip="Edit here, on the canvas"
                  onClick={() => act('editDoc', n.id)}
                >
                  <Icon name="pencil" />
                  Edit
                </button>
              )}
            </div>
            <div className="lv-doc-frame">
              <div
                className="lv-doc lv-doc-md"
                // Double-clicking the Preview opens it full screen, as other
                // nodes do: on Edit, the caret where it was clicked.
                onDoubleClick={(e) =>
                  docTab === 'preview' &&
                  !e.target.closest('a,button,input') &&
                  act('fullDoc', n.id, false, {
                    point: docPoint(e),
                    pic: docPic(e),
                  })
                }
              >
                {docTab === 'preview' ? (
                  // Links to nodes as chips.
                  <>
                    {n.c.text ? (
                      <Markdown
                        text={n.c.text}
                        link={docLink}
                        web
                        onTask={
                          editable && isEditableDoc(n.c)
                            ? (i, on) => act('docTask', n.id, i, on)
                            : null
                        }
                      />
                    ) : (
                      <p className="lv-doc-none">Nothing written yet</p>
                    )}
                    {/* A long one shows its opening (longDocs.js). */}
                    {isLongDoc(n.c) && (
                      <button
                        type="button"
                        className="lv-doc-rest"
                        onClick={() => act('fullDoc', n.id)}
                      >
                        {sizeWords(n.c.size || 0)} in all · Open full screen
                      </button>
                    )}
                  </>
                ) : (
                  // Editable, so a template's skill can be changed in place:
                  // a long one full screen, as the canvas holds its opening.
                  <PromptField
                    className="lv-doc-code lv-doc-edit"
                    rows={14}
                    max={376}
                    label="Markdown"
                    value={n.c.text}
                    onPreview={(text) => act('previewText', n.id, 'text', text)}
                    version={n.version}
                    editable={editable && !isLongDoc(n.c)}
                    bytes={DOC_BYTES}
                    save={(text, base) => act('text', n.id, 'text', text, base)}
                  />
                )}
              </div>
              {/* Full screen, as a Code node's Markdown opens: on Edit, with
                  the inspector beside it. */}
              <FullButton
                label={
                  editable && isEditableDoc(n.c)
                    ? 'Edit full screen'
                    : 'View full size'
                }
                onClick={() => act('fullDoc', n.id)}
              />
            </div>
          </>
        )}
      </>
    ) : editing && editable && isTextDoc(n, info) && !isLongDoc(n.c) ? (
      // Plain text, edited where it reads, its bar where its text began.
      <DocEditor
        plain
        text={n.c.text || ''}
        version={n.version}
        at={editing}
        max={DOC_BYTES}
        save={(text, base) => act('text', n.id, 'text', text, base)}
        onChange={setDocTyped}
        onDone={() => act('editDocDone', n.id)}
      />
    ) : (
      <>
        <div
          className="lv-doc"
          // Double-clicking plain text opens it full screen, the caret
          // where it was clicked.
          onDoubleClick={(e) =>
            isTextDoc(n, info) &&
            act('fullDoc', n.id, true, { offset: plainOffset(e) })
          }
        >
          {n.c.text ? (
            <p>{n.c.text.slice(0, 420)}</p>
          ) : (
            <p className="lv-doc-none">Nothing written yet</p>
          )}
          {/* Plain text full screen too, all of it. */}
          {isTextDoc(n, info) && (
            <FullButton
              label={
                editable && isEditableDoc(n.c)
                  ? 'Edit full screen'
                  : 'View full size'
              }
              onClick={() => act('fullDoc', n.id, true)}
            />
          )}
        </div>
        {/* HTML or a PDF added before they were kept: attach the file to
            show it. */}
        {editable && /^(HTML?|PDF)$/.test(docExt(n.c)) && (
          <button
            type="button"
            className="btn btn-sm lv-attach"
            onClick={() => act('attachPage', n.id)}
          >
            <Icon name="upload" />
            Add the file to preview
          </button>
        )}
      </>
    );
    // As it's written in place, too.
    const doc =
      docTyped != null
        ? { ...n.c, text: docTyped, size: textBytes(docTyped) }
        : n.c;
    foot = (
      <footer className="node-f">
        {n.c.url ? (
          <a
            className="node-hint lv-ellipsis lv-site-link"
            // Only a web address: agents can change it.
            href={/^https?:\/\//i.test(n.c.url) ? n.c.url : undefined}
            target="_blank"
            rel="noopener noreferrer"
            data-tip="Open the site"
            onPointerDown={(e) => e.stopPropagation()}
          >
            {cloneNote(n.c.url)}
            <Icon name="external" />
          </a>
        ) : (
          <span className="node-hint lv-ellipsis">
            {!doc.text && !doc.size && !doc.pages
              ? 'Empty'
              : [
                  mb(doc.size || 0),
                  // A PDF's pages, and its words unless it has none (a scan).
                  doc.pages > 0 &&
                    `${doc.pages.toLocaleString()} ${doc.pages === 1 ? 'page' : 'pages'}`,
                  (doc.text || !doc.pages) &&
                    `${docWords(doc).toLocaleString()} words`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </span>
        )}
      </footer>
    );
  } else if (n.kind === 'drive') {
    // A Drive (DriveNode.jsx): files dropped on it to share, each with its
    // own download link.
    body = <DriveBody n={n} editable={editable} />;
    foot = <DriveFoot n={n} editable={editable} />;
  } else if (n.kind === 'clips') {
    // Clips cut from a read video (ClipsNode.jsx): how finding them goes,
    // then its 9:16 shorts to play, keep and export.
    tag = <ClipsTag n={n} />;
    body = <ClipsBody n={n} editable={editable} act={act} />;
    foot = null;
  } else if (n.kind === 'movie') {
    // A video edit: the video last exported from it, else its first frame
    // (its cover, as Reels and Shorts show it); its editor opens from here.
    const mv = info.movie || { scenes: [] };
    const out = info.out;
    // The story's, not what plays over it (B-roll, a logo).
    const scenes = mv.edit
      ? mv.edit.clips.filter(
          (c) => (c.kind === 'video' || c.kind === 'image') && !c.ov,
        ).length
      : 0;
    body = (
      <div className="node-out">
        <div
          className="tile lv-movie"
          style={{ aspectRatio: (mv.ratio || '16:9').replace(':', ' / ') }}
          // Played full screen (View), as a file opens; Edit video edits.
          onDoubleClick={() => act('viewVideo', n.id)}
        >
          {out ? (
            <Media asset={out} />
          ) : mv.scenes.length ? (
            <MovieCover edit={mv.edit} assets={mv.start} first={mv.scenes[0]} />
          ) : (
            <span className="lv-movie-empty">
              <Icon name="clapper" />
              {/* Not while a long edit's clips are on their way. */}
              {!mv.loading && 'Add videos, pictures and sounds'}
            </span>
          )}
          <MovieBadge c={n.c} info={info} mv={mv} out={out} />
          {(out || mv.clips > 0) && (
            <FullButton onClick={() => act('viewVideo', n.id)} />
          )}
        </div>
      </div>
    );
    foot = (
      <footer className="node-f">
        <span className="node-hint lv-ellipsis">
          {info.status === 'gen'
            ? 'Putting it together…'
            : mv.loading
              ? `${mv.clips} clips · ${editLength(mv.length)} · ${mv.ratio}`
              : mv.clips
                ? // (No story, only lanes over each other: its clips.)
                  `${scenes || mv.clips} ${scenes ? (scenes === 1 ? 'scene' : 'scenes') : mv.clips === 1 ? 'clip' : 'clips'} · ${editLength(mv.length)} · ${mv.ratio}`
                : 'Empty'}
        </span>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => act('openVideo', n.id)}
        >
          <Icon name="clapper" />
          {editable ? 'Edit video' : 'Open'}
        </button>
      </footer>
    );
  } else if (n.kind === 'asset') {
    const a = info.asset;
    // A recording node (recNode.js), until it's recorded.
    const rec = recOf(n.c);
    const toRecord = rec && (!a || a.archived);
    // A video coming in from a link or a large upload (ImportDrop.jsx).
    const imp = n.c.imp && (!a || a.archived) ? n.c.imp : null;
    tag = imp ? (
      <span className="node-tag">
        {importState(n.c).status === 'failed' ? 'Not in' : 'Coming in'}
      </span>
    ) : toRecord ? (
      <span className="node-tag">To record</span>
    ) : (
      <span className="node-tag">Library</span>
    );
    body = (
      <div className="node-out">
        {imp ? (
          <ImportDrop n={n} imp={imp} editable={editable} act={act} />
        ) : toRecord ? (
          <RecordDrop n={n} editable={editable} act={act} />
        ) : a && !a.archived ? (
          <div
            className={'tile' + (a.kind === '3d' ? ' obj' : '')}
            style={{
              cursor: 'default',
              aspectRatio: ['3d', 'code', 'audio'].includes(a.kind)
                ? ratioOf(a.kind)
                : undefined,
            }}
            // Full screen, as a generated result opens.
            onDoubleClick={() => act('fullOn', n.id, a)}
          >
            {/* A sound plays where it sits, as an audio node's results do. */}
            <Media asset={a} clip={n.c.clip} play={a.kind === 'audio'} />
            <LayersBadge
              c={n.c}
              asset={a}
              onOpen={editable ? () => act('edit', n.id, a, 'layers') : null}
            />
            {a.kind === 'video' && (
              <span className="badge">
                <Icon name="play" />
                Video
              </span>
            )}
            <MadeBy asset={a} />
            {editable && (
              <EditToolsButton
                asset={a}
                cutout
                upscale
                onPick={(tool) =>
                  tool === 'cutout' || isUpscale(tool)
                    ? act(tool, n.id, a)
                    : act('edit', n.id, a, tool)
                }
              />
            )}
            {editable && a.kind === '3d' && (
              <PostButtons
                asset={a}
                onRig={() => act('rig', n.id, a)}
                onAnimate={() => act('animate', n.id, a)}
                onEdit={() => act('edit', n.id, a)}
                onTools={(el) => act('toolMenu', n.id, a, el)}
              />
            )}
            <FullButton onClick={() => act('fullOn', n.id, a)} />
            {/* A recording's way back to it: its settings, or again. */}
            {editable && rec && <RecTileButton n={n} act={act} />}
            {/* A voice recording's clean up on its way (CleanUp.jsx). */}
            <CleanBadge n={n} />
            {/* Picked as its section's best take (video/camTakes.js). */}
            <BestBadge n={n} />
          </div>
        ) : (
          <div className="node-empty" style={{ aspectRatio: '4 / 3' }}>
            <Icon name="warn" />
            <span>{a ? 'This file is in the trash' : 'File unavailable'}</span>
          </div>
        )}
        {/* What the video is and says, once read (VideoReading.jsx). */}
        {a && !a.archived && a.kind === 'video' && !imp && (
          <ReadPanel n={n} editable={editable} act={act} />
        )}
      </div>
    );
    foot = (
      <footer className="node-f">
        {clipChip}
        {editable && a && !a.archived && a.kind === 'video' && !imp && (
          <ReadChip n={n} />
        )}
        <span className="node-hint lv-ellipsis">
          {toRecord
            ? REC_NODE[rec].kind === 'video'
              ? 'Becomes a video'
              : 'Becomes a sound'
            : imp
              ? [
                  FROM_LABEL[imp.from] || 'Video',
                  imp.secs > 0 && lengthLabel(imp.secs),
                  imp.total > 0 && sizeOf(imp.total),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : !a
                ? 'Library file'
                : a.kind === 'audio'
                  ? `${soundFacts(a)} · ${mb(a.size_bytes)}`
                  : `${rec ? 'Recorded' : modelName(a)} · ${a.size_bytes >= 1024 ** 3 ? sizeOf(a.size_bytes) : mb(a.size_bytes)}`}
        </span>
      </footer>
    );
  } else {
    const m = info.model,
      st = info.settings || {};
    // The picked variant, or a GLB uploaded in place of a generated model.
    const result = info.picked || (n.kind === '3d' ? info.upload : null);
    const gallery = galleryOfNode(n, info);
    let pend = pendingTiles(n, info);
    // A website's page, a Simple HTML page or a React app, once made: it's
    // changed with the Design tab's agent (Edit with agent), on the page
    // shown. (Another take of a Simple HTML page: ↵ in its prompt, or
    // Generate in the node's menu.)
    const agentFile = result || gallery[0];
    const withAgent =
      n.kind === 'code' && editsWithAgent(st.format, info.status, agentFile);
    // A site's design system or data with its file: it's edited as a second
    // prompt asks (Edit), its own prompt the brief it was made from, never
    // run again into more takes.
    const steering =
      !withAgent &&
      n.kind === 'code' &&
      ONE_FILE.includes(st.format) &&
      info.status === 'done' &&
      !!gallery[0];
    const shown = gallery.slice(0, Math.max(0, MAX_TILES - pend));
    // A React app shows each of its pages, at its route; anything else its
    // results.
    // (Four at most: each runs the app. The one picked is always shown.)
    const pageAt = appPages ? pageIndex(appPages, page) : 0;
    const room = Math.min(4, Math.max(0, MAX_TILES - pend));
    const pageTiles =
      appPages?.length > 1 && gallery.length === 1
        ? (pageAt < room || !room
            ? appPages.slice(0, room)
            : [...appPages.slice(0, room - 1), appPages[pageAt]]
          ).map((p) => ({
            a: gallery[0],
            route: '#' + routePath(p.path),
            label: p.label,
            path: p.path,
          }))
        : null;
    /** Every page of the app, to pick one from (`el` anchors the menu). */
    const pageMenu = (el) =>
      openMenu(
        el,
        [
          { h: `${appPages.length} pages` },
          ...appPages.map((p, k) => ({
            label: p.label,
            sub: routePath(p.path),
            v: p.path,
            icon: 'file',
            on: k === pageAt,
          })),
        ],
        (v) => act('pickPage', n.id, v),
      );
    // A Website node: a tile for each of its pages, each its own file, data
    // and state (four at most, as a React app's; the one picked and one
    // being made always among them), then one for each of its parts.
    const siteTiles =
      site && (site.pages.length > 1 || site.parts.length)
        ? (() => {
            const must = site.pages.filter(
              (p) =>
                p.id === site.pick || (!p.asset && p.info?.status === 'gen'),
            );
            const keep = new Set(
              [...must, ...site.pages.filter((p) => !must.includes(p))]
                .slice(0, 4)
                .map((p) => p.id),
            );
            return site.pages
              .filter((p) => keep.has(p.id))
              .map((p) => ({ a: p.asset, label: p.name, page: p }));
          })()
        : null;
    /** Every page of the site, to pick one from (`el` anchors the menu). */
    const siteMenu = (el) =>
      openMenu(
        el,
        [
          { h: `${site.pages.length} pages` },
          ...site.pages.map((p) => ({
            label: p.name,
            v: p.id,
            icon: 'file',
            on: p.id === site.pick,
          })),
        ],
        (v) => act('pickSite', fr.id, v),
      );
    /** What a page's tile offers on a right-click. */
    const pageMenuOf = (p, el) =>
      openMenu(
        el,
        [
          {
            label: 'Open in Design',
            v: 'design',
            icon: 'pencil',
            disabled: !p.asset,
          },
          ...(editable
            ? [
                {
                  label: 'Duplicate',
                  v: 'duplicate',
                  icon: 'copy',
                  disabled: !p.asset,
                },
                {
                  label: 'Set as home page',
                  v: 'home',
                  icon: 'home',
                  disabled: p === site.pages[0],
                },
                {
                  label: 'Delete page',
                  v: 'delete',
                  icon: 'trash',
                  danger: p !== site.pages[0],
                  disabled: p === site.pages[0],
                  sub:
                    p === site.pages[0]
                      ? 'Set another page as home first'
                      : undefined,
                },
              ]
            : []),
        ],
        (v) => act('sitePage', v, p.id, p.asset),
      );
    // Its design system and data, after its pages: dragged out (or Detach
    // here), each is a node of its own again. (Two of a kind go by their
    // names.)
    const partTiles = siteTiles
      ? site.parts.map((p) => ({
          a: p.asset,
          label:
            site.parts.filter((q) => q.node.c.format === p.node.c.format)
              .length > 1
              ? p.name
              : SITE_PART[p.node.c.format]?.label,
          page: p,
          part: true,
        }))
      : [];
    /** What a part's tile offers on a right-click. */
    const partMenuOf = (p, el) =>
      openMenu(
        el,
        [
          {
            label: 'View full size',
            v: 'full',
            icon: 'expand',
            disabled: !p.asset,
          },
          ...(editable
            ? [{ label: 'Detach from website', v: 'detach', icon: 'unlink' }]
            : []),
        ],
        (v) =>
          v === 'full'
            ? act('full', p.asset, [p.asset])
            : act('sitePart', v, p.id),
      );
    const items = siteTiles || pageTiles || shown.map((a) => ({ a }));
    // (A Website node's page being made shows in its own tile.)
    if (siteTiles) pend = 0;
    const tiles = pend + items.length;
    // A review in place of the empty "will appear here" space until it's
    // answered; a failure or a wait still shows there.
    const reviewing =
      !gen && info.review && info.status !== 'failed' && !info.waiting;
    // The shape the node makes now: a run in progress shows it, and so does
    // a result until its own shape is known.
    const ar = natural
      ? `${natural[0]} / ${natural[1]}`
      : ratioOf(n.kind, st.ar);
    const [arW, arH] = ar.split('/').map(Number);
    const shapes = [
      ...Array(pend).fill(arW / arH),
      ...shown.map((a) => shapeOf(a) || arW / arH),
    ];
    // Image and video results keep the shapes they were made at, so several
    // sit in two columns rather than in rows.
    const arrange = (els) =>
      tiles > 1 && ['image', 'video'].includes(n.kind)
        ? twoColumns(els, shapes)
        : els;
    tag = m ? (
      <button
        type="button"
        className="node-model"
        disabled={!editable}
        onClick={(e) => act('optMenu', n.id, 'model', e.currentTarget)}
      >
        <span className="lv-cmp-mark">
          <MakerMark endpoint={m.endpoint} />
        </span>
        {m.name}
        <Icon name="chev-d" className="i chev" />
      </button>
    ) : (
      <span className="node-model lv-static">Not connected</span>
    );
    /** A tile in the node's grid: a result, a React app's page, or a
        Website node's page or part (its own node, state and file). */
    const tileOf = ({ a, route, label, path, page: sp, part: isPart }, i) => {
      // Several images: click one to show it and feed it downstream.
      const many = tiles > 1 && !pageTiles && !siteTiles;
      // A React app's page, or a Website node's: click it to
      // show it in the inspector (and open Design and the full
      // view on it).
      const isPage = !!pageTiles || !!siteTiles;
      const onPage = sp
        ? sp.id === site.pick
        : isPage && routePath(path) === routePath(appPages[pageAt].path);
      const pickIt = () =>
        sp ? act('pickSite', fr.id, sp.id) : act('pickPage', n.id, path);
      // The page's own: its node and state (a Website node's).
      const pn = sp ? sp.node : n,
        pi = sp ? sp.info || {} : info;
      if (sp && !a)
        // A page being made, or that wasn't: in its tile.
        return (
          <div
            key={'site:' + sp.id}
            className={
              'tile lv-pg' +
              (pi.status === 'gen' ? ' gen lv-gen' : '') +
              (onPage && sel ? ' sel' : '')
            }
            style={{ aspectRatio: 'var(--ar)', cursor: 'pointer', '--p': 0.15 }}
            data-site-part={isPart ? sp.id : undefined}
            role="button"
            tabIndex={0}
            aria-label={`Show ${label}`}
            aria-pressed={onPage}
            onClick={pickIt}
            onKeyDown={(e) => e.key === 'Enter' && pickIt()}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              (isPart ? partMenuOf : pageMenuOf)(sp, e.currentTarget);
            }}
          >
            {pi.status === 'gen' ? (
              <>
                <GenField kind="code" since={pi.since} />
                <span className="gstat">
                  <span className="spin" />
                  <span className="gs">{pi.label}</span>
                  <Elapsed since={pi.since} />
                </span>
                {/* (No estimate: the page's name is where it goes.) */}
                {ACTIVE.includes(pi.job?.status) && (
                  <LivePage
                    jobId={pi.job.id}
                    workspaceId={pi.job.workspace_id}
                  />
                )}
              </>
            ) : (
              <div className="node-empty lv-site-empty">
                <Icon
                  name={
                    pi.status === 'failed'
                      ? 'warn'
                      : isPart
                        ? SITE_PART[sp.node.c.format]?.icon
                        : 'file'
                  }
                />
                <span>
                  {pi.status === 'failed'
                    ? pi.job?.error || jobLabel(pi.job)
                    : 'Not made yet'}
                </span>
              </div>
            )}
            <span className="badge">{label}</span>
          </div>
        );
      return (
        <div
          // (Site data keeps its tile from version to version, and
          // with it the cells being typed in; a site's part or a
          // page fed by data, its frame, which takes its new
          // versions in place.)
          key={
            sp
              ? 'site:' + sp.id
              : isDataAsset(a)
                ? 'data'
                : (ONE_FILE.includes(n.c.format) || info.dataFeeds?.length
                    ? 'now'
                    : a.id) + (route || '')
          }
          // Clicked, it's the image Delete removes (WorkspaceCanvas).
          data-variant={many ? a.id : undefined}
          // A Website node's part, dragged out of it (WorkspaceCanvas).
          data-site-part={isPart ? sp.id : undefined}
          className={
            'tile' +
            (isPage ? ' lv-pg' : '') +
            (isPostAsset(a) ? ' lv-post-tile' : '') +
            (isCustomAsset(a) ? ' lv-custom-tile' : '') +
            (a.kind === 'video' ? ' lv-vid' : '') +
            (a.kind === '3d' ? ' obj' : '') +
            ((many && a.id === result?.id) || (onPage && sel) ? ' sel' : '') +
            // A result that just arrived resolves into view once
            // (not a page kept in step with its data).
            (Date.now() - Date.parse(a.created_at) < 12000 &&
            !quietVersion(a.id)
              ? ' lv-reveal'
              : '')
          }
          style={{
            // (A design system's card is a little taller than a page, and
            // a Website node's parts are each as tall as it.)
            // (A post's is as tall as it is, up to a point.)
            aspectRatio:
              isPart || a.mime_type === SYSTEM_MIME
                ? SYSTEM_RATIO
                : isPostAsset(a) || isCustomAsset(a)
                  ? 'auto'
                  : shapeOf(a) || 'var(--ar)',
            cursor: (many && editable) || isPage ? 'pointer' : 'default',
          }}
          role={many || isPage ? 'button' : undefined}
          tabIndex={many || isPage ? 0 : undefined}
          aria-label={
            isPage ? `Show ${label}` : many ? `Use image ${i + 1}` : undefined
          }
          aria-pressed={
            isPage ? onPage : many ? a.id === result?.id : undefined
          }
          data-tip={
            isPage && !onPage
              ? `Show ${label}`
              : a.id === n.c.pick &&
                  a.id === result?.id &&
                  n.c.mending?.from === a.id
                ? // Its check's mend or retake, on its way.
                  n.c.mending.redo
                  ? `Claude is making one more take: ${n.c.mending.redo}`
                  : `Claude is mending this take: ${n.c.mending.fix}`
                : n.c.checkNote && a.id === n.c.pick && a.id === result?.id
                  ? `Kept by Claude: ${n.c.checkNote}`
                  : undefined
          }
          onClick={
            isPage
              ? pickIt
              : many && editable
                ? () => act('pick', n.id, a.id)
                : undefined
          }
          onKeyDown={(e) =>
            e.key === 'Enter' &&
            (isPage ? pickIt() : many && editable && act('pick', n.id, a.id))
          }
          // A Website node's page opens in Design.
          onDoubleClick={() =>
            sp && !isPart
              ? act('design', sp.id, a)
              : act('fullOn', (sp || n).id, a, sp ? [a] : gallery, route)
          }
          onContextMenu={
            sp
              ? (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  (isPart ? partMenuOf : pageMenuOf)(sp, e.currentTarget);
                }
              : undefined
          }
        >
          {a.mime_type === SYSTEM_MIME ? (
            // A design system: its card, read from its tokens.
            <SystemCard asset={a} pageText={pageText} />
          ) : pi.dataFeeds?.length && a.kind === 'code' && !isDataAsset(a) ? (
            // A page fed by site data: in step with it.
            <SitePage feeds={pi.dataFeeds} asset={a} route={route} />
          ) : (
            <Media
              asset={a}
              clip={n.c.clip}
              play
              route={route}
              // A Custom node's page: its node's, taking the pointer once
              // it's selected.
              customNode={pn.id}
              active={sel}
              // Site data: typed into here, or opened to edit.
              onData={
                editable && isDataAsset(a)
                  ? {
                      save: (base, text, note) =>
                        act('saveData', base, text, note, pn.id),
                      open: () => act('design', pn.id, a),
                      // What it shows, for the pages it feeds.
                      live: (data) => setLiveData(pn.id, data),
                    }
                  : undefined
              }
            />
          )}
          <PageLabel label={label} />
          <LayersBadge
            c={pn.c}
            asset={a}
            onOpen={editable ? () => act('edit', pn.id, a, 'layers') : null}
          />
          {a.kind === 'video' && (
            <span className="badge">
              <Icon name="play" />
              Video
            </span>
          )}
          <MadeBy asset={a} />
          {editable && (
            <EditToolsButton
              asset={a}
              cutout
              upscale
              tools={true}
              onPick={(tool) =>
                tool === 'cutout' || isUpscale(tool)
                  ? act(tool, n.id, a)
                  : act('edit', n.id, a, tool)
              }
            />
          )}
          {editable && a.kind === '3d' && (
            <PostButtons
              asset={a}
              onRig={() => act('rig', n.id, a)}
              onAnimate={() => act('animate', n.id, a)}
              onEdit={() => act('edit', n.id, a)}
              onTools={(el) => act('toolMenu', n.id, a, el)}
            />
          )}
          {attach && (
            // A design system or data dragged out of its Website node:
            // back into it, beside View full size.
            <button
              type="button"
              className="icon-btn lv-full lv-site-attach"
              aria-label="Attach to website"
              data-tip="Attach to website"
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                act('sitePart', 'attach', n.id);
              }}
            >
              <Icon name="link" />
            </button>
          )}
          <FullButton
            onClick={() =>
              act('fullOn', (sp || n).id, a, sp ? [a] : gallery, route)
            }
          />
        </div>
      );
    };
    body = (
      <>
        {n.kind === 'image' && m && !imageTool(m) && (
          <TemplatePhoto n={n} info={info} />
        )}
        <Refs info={info} kind={n.kind} />
        {(info.filling?.length > 0 || info.writing) && (
          // New pictures on their way into the page (see PageImagesSec).
          <div className="node-in ft lv-filling">
            <span className="spin" />
            <span>
              {info.writing
                ? 'Writing picture prompts'
                : `Adding ${info.filling.length} ${info.filling.length === 1 ? 'picture' : 'pictures'} to the page`}
            </span>
          </div>
        )}
        {info.planSource && (
          // Planned by Auto: its own prompt already covers that prompt's text.
          <div className="node-in ft">
            <Icon name="spark" />
            <span>Planned from {info.planSource}</span>
          </div>
        )}
        {info.texts && (
          <div className="node-in ft">
            <Icon name={info.covered ? 'spark' : 'type'} />
            <span>
              {info.covered
                ? `Prompt rewritten from “${info.texts}”`
                : info.texts}
            </span>
          </div>
        )}
        {info.issue && (
          <div className="lv-issue">
            <Icon name="warn" />
            <span>{info.issue}</span>
          </div>
        )}
        {!info.issue && reRig && (
          <div className="lv-issue">
            <Icon name="warn" />
            <span>
              Has its own skeleton.{' '}
              {info.model.provider === 'meshy' ? 'Meshy' : 'Tripo'} will rig it
              again to add motions.
            </span>
          </div>
        )}
        {!info.issue && loses && (
          <div className="lv-issue">
            <Icon name="warn" />
            <span>{loses}</span>
          </div>
        )}
        {(!post || m?.words) && !m?.faithful && (
          <PromptField
            className="node-p"
            rows={info.texts ? 1 : 2}
            max={NODE_FIELD_H}
            fade
            label={info.planSource ? 'Prompt' : 'Direction'}
            // With a reference image, describing is optional; a talking
            // photo saying a wired sound reads none.
            placeholder={
              m?.audioPrompt && info.videos?.length
                ? 'Edit @Video1 or continue from @PreviousVideo'
                : m?.audioPrompt && info.audios?.length
                  ? 'Describe the scene and how to use @Audio1'
                  : info.audios?.length
                    ? 'Speaks the wired sound'
                    : m?.words
                      ? 'What its surfaces should be'
                      : info.settings?.format === 'skill'
                        ? 'What the skill is for (optional)'
                        : info.settings?.format === 'custom' && !info.texts
                          ? 'What it does, what goes in and what it gives'
                          : ['calendar', 'tasks', 'kanban', 'deck'].includes(
                                info.settings?.format,
                              ) && info.docs?.length
                            ? `What to keep from the ${info.docs.length === 1 ? 'document' : `${info.docs.length} documents`} (optional)`
                            : n.kind === 'image' && templateOf(n.c.template)
                              ? 'Your idea, title or topic (optional)'
                              : info.texts
                                ? 'Add direction (optional)'
                                : info.images?.length && !info.model?.post
                                  ? 'Describe what to make (optional)'
                                  : 'Describe what to make'
            }
            most={PROMPT_TEXT_MAX}
            value={n.c.prompt}
            onPreview={(prompt) => act('previewText', n.id, 'prompt', prompt)}
            version={n.version}
            editable={editable}
            autoFocus={focus}
            save={(prompt, base) => act('text', n.id, 'prompt', prompt, base)}
            onEnter={
              editable && !info.review ? () => act('run', n.id) : undefined
            }
            mentions={(t, q) => act('mentions', n.id, t, q)}
            onMention={(it) => act('mention', n.id, it)}
          />
        )}
        {switcher?.offer && (
          <KindOffer n={n} offer={switcher.offer} act={act} />
        )}
        <div className="node-out" style={{ '--ar': ar }}>
          {tiles ? (
            <div className={'node-grid ' + (tiles > 1 ? 'g4' : 'g1')}>
              {arrange([
                ...Array.from({ length: pend }, (_, k) => (
                  <div
                    key={'pend' + k}
                    className="tile gen lv-gen"
                    style={{ aspectRatio: 'var(--ar)', '--p': 0.15 }}
                  >
                    <GenField
                      kind={n.kind}
                      since={info.since}
                      offset={k * 3.7}
                    />
                    {k === 0 && (
                      <>
                        <span className="gstat">
                          <span className="spin" />
                          <span className="gs">{info.label}</span>
                          <Elapsed since={info.since} />
                        </span>
                        {n.kind === 'code' &&
                        ACTIVE.includes(info.job?.status) ? (
                          <LivePage
                            jobId={info.job.id}
                            workspaceId={info.job.workspace_id}
                            eta={TYPICAL.code}
                          />
                        ) : (
                          pend === 1 && (
                            <span className="lv-eta">{TYPICAL[n.kind]}</span>
                          )
                        )}
                      </>
                    )}
                  </div>
                )),
                ...items.map(tileOf),
              ])}
            </div>
          ) : reviewing ? null : info.status === 'failed' ? (
            // Why it failed, and the closest model to try instead.
            <div
              className="node-empty lv-run-failed"
              style={{ aspectRatio: 'var(--ar)' }}
            >
              <RunFailure
                failure={info.failure}
                error={info.stepWhy || info.job?.error || jobLabel(info.job)}
                price={
                  info.failure?.instead && priceText(info.failure.instead.cost)
                }
                editable={editable && !gen}
                onTry={(model) => act('fallback', n.id, model)}
                face={
                  info.failure?.face
                    ? {
                        fix: null,
                        price: m && priceText(creditRange(m, st)),
                        onUse: () => act('useFace', n.id),
                        onCancel: () => {},
                      }
                    : null
                }
              />
            </div>
          ) : (
            <div
              className={'node-empty' + (info.waiting ? ' lv-waiting' : '')}
              style={{ aspectRatio: 'var(--ar)' }}
            >
              <Icon name={info.waiting ? 'clock' : icon} />
              <span>
                {info.waiting
                  ? info.waitSystem
                    ? 'Waiting for the design system. Starts when it’s done.'
                    : `Waiting for ${info.waiting} ${post === 'agent' ? (info.waiting === 1 ? 'step' : 'steps') : info.waiting === 1 ? 'image' : 'images'}. Starts when ${info.waiting === 1 ? 'it’s' : 'they’re'} done.`
                  : {
                      image: 'Images will appear here',
                      video: 'Your clip will appear here',
                      '3d':
                        TOOL_WORDS[post]?.made ||
                        (post === 'rig'
                          ? 'Your rigged character will appear here'
                          : post === 'animate'
                            ? 'Your animated character will appear here'
                            : 'Your model will appear here'),
                      code: FORMAT_EMPTY[st.format] || FORMAT_EMPTY.website,
                      audio: 'Your audio will appear here',
                    }[n.kind]}
              </span>
            </div>
          )}
          {siteTiles && site.pages.length > siteTiles.length ? (
            <button
              type="button"
              className="lv-more lv-more-b"
              data-tip="Pick any page"
              aria-haspopup="menu"
              onClick={(e) => siteMenu(e.currentTarget)}
            >
              Showing {siteTiles.length} of {site.pages.length} pages
              <Icon name="chev-d" />
            </button>
          ) : pageTiles && appPages.length > pageTiles.length ? (
            <button
              type="button"
              className="lv-more lv-more-b"
              data-tip="Pick any page"
              aria-haspopup="menu"
              onClick={(e) => pageMenu(e.currentTarget)}
            >
              Showing {pageTiles.length} of {appPages.length} pages
              <Icon name="chev-d" />
            </button>
          ) : (
            gallery.length > shown.length && (
              <p className="lv-more">
                Showing {shown.length} of {gallery.length} · all in the panel
              </p>
            )
          )}
          {partTiles.length > 0 && (
            // A Website node's design system and data, a tile each.
            <div className="node-grid g4 lv-site-parts">
              {partTiles.map(tileOf)}
            </div>
          )}
          {/* A design system's components, each to edit on its own. */}
          {n.kind === 'code' &&
            result?.mime_type === SYSTEM_MIME &&
            result.url && (
              <SystemParts
                asset={result}
                pageText={pageText}
                onOpen={
                  editable ? (key) => act('component', n.id, result, key) : null
                }
              />
            )}
          {info.lastError ? (
            <RunFailure
              compact
              failure={info.failure}
              error={info.lastError}
              price={
                info.failure?.instead && priceText(info.failure.instead.cost)
              }
              editable={editable && !gen}
              onTry={(model) => act('fallback', n.id, model)}
              face={
                info.failure?.face
                  ? {
                      fix: null,
                      price: m && priceText(creditRange(m, st)),
                      onUse: () => act('useFace', n.id),
                      onCancel: () => {},
                    }
                  : null
              }
            />
          ) : (
            !gen &&
            info.job?.status === 'completed' &&
            (() => {
              const secs = took(info.job, info.outs[0]) || 0;
              const spent = spentOf(info.job);
              // Nothing to say about a run that took no time and cost
              // nothing (a deck, board or calendar made free).
              return (
                (secs >= 1 || spent) && (
                  <p className="lv-run">
                    Last run
                    {secs >= 1 && ` · ${clock(secs)}`}
                    {spent &&
                      ` · ${spent.main}` + (spent.sub ? ` (${spent.sub})` : '')}
                  </p>
                )
              );
            })()
          )}
          {!gen && info.note && (
            <div className="lv-issue">
              <Icon name="warn" />
              <span>{info.note}</span>
            </div>
          )}
        </div>
        {!gen && info.review && (
          <ReviewCard
            key={info.review.key}
            n={n}
            info={info}
            act={act}
            editable={editable}
          />
        )}
        {/* What to change, right above Edit. */}
        {steering && !info.review && editable && (
          <PromptField
            className="node-p lv-steer"
            rows={1}
            max={NODE_FIELD_H}
            label="What to change"
            placeholder={STEER_ASK[st.format] || 'What should change?'}
            value={n.c.steer}
            onPreview={(t) => {
              setSteerLive(t);
              act('previewText', n.id, 'steer', t);
            }}
            version={n.version}
            editable={editable && !gen}
            save={(t, base) => act('text', n.id, 'steer', t, base)}
            onEnter={
              !gen
                ? () => act('steer', n.id, steerLive ?? n.c.steer)
                : undefined
            }
          />
        )}
      </>
    );
    // Generate plans first (its review will propose takes): it says Plan.
    const plans = !gen && !!info.plans;
    // An Image node's template, beside its shape: its icon, and its name
    // once one is picked.
    const tpl = n.kind === 'image' && !imageTool(m) && templateOf(n.c.template);
    const chips = m
      ? [
          n.kind === 'image' &&
            !imageTool(m) && [
              'template',
              <>
                <Icon
                  name={tpl ? tpl.icon : 'layers'}
                  className="i lv-ntpl-i"
                />
                {tpl ? tpl.short : 'Template'}
              </>,
            ],
          ...[
            'ar',
            'res',
            'dur',
            'quality',
            'format',
            'effort',
            'mesh',
            'faces',
            'texture',
            'preset',
          ].map(
            (k) =>
              m[k] && [
                k,
                // A sound effect's length chip also says it loops.
                settingChip(n.kind, k, st[k]) +
                  (k === 'dur' && st.loop ? ' · Loop' : ''),
              ],
          ),
          // A new site's look (TastePicker.jsx), picked before its first
          // run: its picks, or Look before any.
          n.kind === 'code' &&
            (st.format || 'site') === 'site' &&
            !result && [
              'taste',
              <span className="lv-taste-chip">
                {tasteLabel(n.c.taste) || 'Look'}
              </span>,
            ],
          m.n && [
            'n',
            // Compact: the count, and a shuffle mark when images vary.
            <>
              ×{st.n}
              {st.n > 1 && <Icon name="shuffle" className="i lv-vary-i" />}
            </>,
          ],
          m.rigging && ['rigging', settingChip(n.kind, 'rigging', st.rigging)],
          m.sound && ['sound', settingChip(n.kind, 'sound', st.sound)],
          m.draft && ['draft', settingChip(n.kind, 'draft', st.draft)],
          // (Not while a talking photo says a wired sound instead.)
          (m.voices || m.voicePattern) &&
            !info.audios?.length && ['voice', info.voiceName || st.voice],
          st.motions && ['motions', motionsText(st.motions)],
          st.actions && ['actions', actionsText(st.actions, motionLib)],
        ].filter(Boolean)
      : [];
    foot = (
      <footer className="node-f">
        {clipChip}
        {chips.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className="chip"
            disabled={!editable}
            data-tip={
              k === 'template'
                ? tpl
                  ? `Template · ${tpl.name}`
                  : 'Template: a kind of image made well'
                : k === 'ar'
                  ? info.autoAr
                    ? 'Aspect ratio · matches the reference'
                    : 'Aspect ratio'
                  : k === 'dur' && m.durRange
                    ? 'Length, loop and prompt influence'
                    : k === 'quality'
                      ? 'Quality'
                      : k === 'format'
                        ? 'What it makes'
                        : k === 'taste'
                          ? 'Look'
                          : k === 'effort'
                            ? 'Effort: how hard the model thinks'
                            : [
                                  'rigging',
                                  'sound',
                                  'draft',
                                  'mesh',
                                  'faces',
                                  'texture',
                                  'preset',
                                ].includes(k)
                              ? settingName(n.kind, k)
                              : k === 'motions'
                                ? st.motions.map(motionName).join(', ')
                                : k === 'actions'
                                  ? st.actions
                                      .map((id) => motionLib?.byId.get(id)?.[1])
                                      .filter(Boolean)
                                      .join(', ') || 'Motions'
                                  : k === 'n'
                                    ? st.n > 1
                                      ? `${st.n} images · ${VARY_LABEL[n.c.vary || 'high']}`
                                      : 'Images per run'
                                    : undefined
            }
            onClick={(e) =>
              k === 'template'
                ? act('templateMenu', n.id, e.currentTarget)
                : k === 'taste'
                  ? act('taste', n.id)
                  : k === 'n'
                    ? act('varyMenu', n.id, e.currentTarget)
                    : k === 'motions'
                      ? act('motionMenu', n.id, e.currentTarget)
                      : k === 'actions'
                        ? act('actionMenu', n.id, e.currentTarget)
                        : act('optMenu', n.id, k, e.currentTarget)
            }
          >
            {chipIcon(k, st[k])}
            {label}
          </button>
        ))}
        {!chips.length && !clipChip && (
          <span className="chip">
            {m?.upscale
              ? '2× size'
              : m?.cutout
                ? 'Transparent PNG'
                : post === 'rig'
                  ? 'Skeleton'
                  : post === 'split'
                    ? 'Named parts'
                    : n.kind === 'code'
                      ? 'HTML'
                      : n.kind === 'video'
                        ? 'MP4'
                        : 'GLB'}
          </span>
        )}
        {post === 'agent' && n.c.agentChat && (
          <button
            type="button"
            className="node-hint lv-agent-thread"
            onClick={() => act('agentThread', n.id)}
          >
            <Icon name="chat" />
            Thread
          </button>
        )}
        <span className="sp" style={{ flex: 1 }} />
        {n.kind === '3d' && post !== 'fbx' && (
          <button
            type="button"
            className="icon-btn"
            aria-label={result ? 'Replace with a GLB file' : 'Upload a GLB'}
            data-tip={result ? 'Replace with a GLB file' : 'Upload a GLB'}
            disabled={!editable}
            onClick={() => act('uploadGlb', n.id)}
          >
            <Icon name="upload" />
          </button>
        )}
        {info.waiting ? (
          <button
            type="button"
            className="btn"
            data-tip="Stop waiting; generate it yourself when you’re ready"
            disabled={!editable}
            onClick={() => act('unwait', n.id)}
          >
            <Icon name="x" />
            Don’t wait
          </button>
        ) : info.review ? null : withAgent ? (
          // A page or an app: the Design tab, on its Agent tab, ready to
          // type into. Its cost is asked there, before it runs.
          <button
            type="button"
            className="btn btn-primary"
            data-nrun=""
            data-tip={
              `Opens this ${STEER_NOUN[st.format]} in Design, where the agent changes it as you ask` +
              (ONE_FILE.includes(st.format)
                ? ''
                : '. Another take: ↵ in its prompt')
            }
            disabled={!editable}
            onClick={() =>
              act(
                'agentEdit',
                n.id,
                agentFile,
                page ? '#' + routePath(page) : undefined,
              )
            }
          >
            <Icon name="wand" />
            Edit with agent
          </button>
        ) : steering ? (
          // A site part: Edit, as the prompt above asks, priced for its file.
          <button
            type="button"
            className="btn btn-primary"
            data-nrun=""
            data-tip={`Edits this ${STEER_NOUN[st.format] || 'file'} as you ask: a new version in its place`}
            disabled={
              gen || !editable || !String(steerLive ?? n.c.steer ?? '').trim()
            }
            onClick={() => act('steer', n.id, steerLive ?? n.c.steer)}
          >
            {gen ? <span className="spin" /> : <Icon name="pencil" />}
            Edit
            {!gen && m && (
              <span
                className="node-cost lv-price"
                title={costTitle(
                  m,
                  steerRange(m, st, n.c.steer, n.c.prompt, gallery[0]),
                )}
              >
                {priceText(
                  steerRange(m, st, n.c.steer, n.c.prompt, gallery[0]),
                )}
              </span>
            )}
          </button>
        ) : (
          // Under review, it runs from the review's own buttons. A run whose
          // review will propose takes plans first: it spends nothing yet.
          <button
            type="button"
            className="btn btn-primary"
            data-nrun=""
            data-tip={
              plans
                ? 'Claude Sonnet 5.5 suggests takes to pick from. Nothing is spent until you pick one.'
                : info.status === 'done'
                  ? post === 'agent'
                    ? 'Ask for more, on the model it made'
                    : 'Generate more and add them to this node'
                  : undefined
            }
            disabled={(gen && !stopsHere) || !editable}
            onClick={() =>
              stopsHere ? act('agentStop', n.id) : act('run', n.id)
            }
          >
            {stopsHere ? (
              <Icon name="x" />
            ) : gen ? (
              <span className="spin" />
            ) : (
              <Icon
                name={
                  plans ? 'spark' : info.status === 'done' ? 'plus' : 'play'
                }
              />
            )}
            {stopsHere
              ? 'Stop'
              : gen && info.label === 'Planning'
                ? 'Planning'
                : plans
                  ? 'Plan'
                  : info.status === 'done'
                    ? post === 'agent'
                      ? 'Again'
                      : 'Add'
                    : 'Generate'}
            {!gen && !plans && m && (
              // What this run will cost: a page's, from its least to its most.
              <span
                className="node-cost lv-price"
                title={costTitle(m, creditRange(m, st))}
              >
                {priceText(creditRange(m, st))}
              </span>
            )}
          </button>
        )}
      </footer>
    );
    // Under review, its model and settings are in the review's own row, and
    // it runs from the review's buttons.
    if (!gen && info.review) foot = null;
  }
  return (
    <div
      ref={ref}
      className={`node ${cls}${site ? ' lv-website' : ''}${sel ? ' sel' : ''}${single ? ' single' : ''}${gen ? ' lv-busy' : ''}${n.c.via || viewing ? ' lv-by-agent' : ''}${viewing ? ' lv-viewing' : ''}${switcher?.kinds ? (n.kind === 'text' ? ' lv-kinds-on' : ' lv-kinds-on lv-kinds-wide') : ''}`}
      data-node={fr.id}
      style={{
        left: fr.x,
        top: fr.y,
        width: fr.w,
        // A node showing its review sits above its neighbours until it closes.
        zIndex: info?.review ? REVIEW_Z : fr.c.z || undefined,
      }}
    >
      {renaming && !site ? (
        <input
          className="input node-name-in"
          autoFocus
          defaultValue={n.name}
          maxLength={60}
          aria-label="Node name"
          onBlur={(e) => act('rename', n.id, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') act('rename', n.id, null);
          }}
        />
      ) : (
        <div className="node-name" data-drag="" data-nname="">
          {/* A Website node: its site's name, the page shown beside it. */}
          {site ? (
            <>
              {site.name}
              <span className="lv-site-page"> · {n.name}</span>
            </>
          ) : (
            n.name
          )}
        </div>
      )}
      {n.c.via && !viewing ? (
        // Made by an agent over MCP (server/mcpTools.js), as its tag says.
        <span className="lv-via" data-tip={`Made by ${n.c.via}`}>
          <ClientLogo client={n.c.via} />
          {n.c.via}
        </span>
      ) : (
        // Which version is shown; it opens its Version history
        // (NodeHistory.jsx).
        viewing && (
          <NodeStamp viewing={viewing} onOpen={() => act('history', n.id)} />
        )
      )}
      {gen && <BusyRing kind={n.kind} since={info.since} />}
      {(out ||
        n.kind === 'text' ||
        n.kind === 'movie' ||
        fillKindOf(n, info)) && <span className="port in" aria-hidden="true" />}
      {canFeed && (
        <span
          className="port out"
          data-port=""
          style={{ '--pc': color }}
          data-tip="Click to add a node · drag to connect"
          onPointerMove={pullPort}
          onPointerLeave={releasePort}
          onPointerDown={releasePort}
        >
          <Icon name="plus" />
        </span>
      )}
      <header className="node-h" data-drag="">
        {/* A site part says what it is: a website, HTML, React, a design
            system, data. */}
        <span className="nt-ic" style={{ color }}>
          <Icon
            name={
              part?.icon ||
              (n.kind === 'doc' && isCloneDoc(n.c)
                ? 'copy'
                : n.kind === 'doc' && isCalcDoc(n.c)
                  ? 'calculator'
                  : n.kind === 'doc' && isTableDoc(n.c)
                    ? 'table'
                    : n.kind === 'doc' && isSkillDoc(n.c)
                      ? 'wand'
                      : icon)
            }
          />
        </span>
        <b>
          {n.kind === 'asset'
            ? recOf(n.c)
              ? REC_NODE[recOf(n.c)].name
              : lottie
                ? 'Lottie'
                : rive
                  ? 'Rive'
                  : 'Reference'
            : n.kind === 'doc'
              ? isCloneDoc(n.c)
                ? 'Clone'
                : isCalcDoc(n.c)
                  ? 'Calculator'
                  : isTableDoc(n.c)
                    ? 'Table'
                    : isSkillDoc(n.c)
                      ? 'Skill'
                      : 'Document'
              : post === 'rig'
                ? 'Rig'
                : post === 'animate'
                  ? 'Animate'
                  : post === 'agent'
                    ? 'Agent'
                    : post
                      ? info.model.label
                      : part?.label || KLABEL[n.kind]}
        </b>
        {n.c.agentRuns && (
          <AgentRunTag
            n={n}
            act={act}
            editable={editable}
            step={post === 'agent'}
          />
        )}
        {tag}
        {editable && (
          <button
            type="button"
            className="icon-btn node-del"
            aria-label={site ? 'Delete website' : 'Delete node'}
            onClick={() => act('remove', [fr.id])}
          >
            <Icon name="x" />
          </button>
        )}
      </header>
      {fillIn && (
        <FillBar
          n={n}
          fill={fillIn}
          filled={!fillEmpty}
          filling={filling}
          act={act}
          editable={editable && !viewing}
          focus={focus && fillEmpty}
        />
      )}
      <div className="node-b" inert={viewing || filling ? true : undefined}>
        {body}
        {/* Made from what's connected (server/fillFrom.js): Claude writing it. */}
        {filling && (
          <div className="lv-filling" role="status">
            <span className="spin" aria-hidden="true" />
            <span className="lv-ellipsis">
              Reading{' '}
              {filling.from?.length
                ? filling.from.map((x) => `“${x}”`).join(', ')
                : 'what’s connected'}
              …
            </span>
          </div>
        )}
      </div>
      {(n.c.fillError || n.c.filling) && !filling && (
        // Why Claude couldn't, or a run that went quiet and never finished.
        <p className="lv-fill-err" role="alert">
          <Icon name="warn" />
          <span>
            {n.c.fillError?.message ||
              'Claude didn’t finish this. Generate it again.'}
          </span>
          {editable && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Dismiss"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() =>
                act('patch', n.id, { fillError: null, filling: null })
              }
            >
              <Icon name="x" />
            </button>
          )}
        </p>
      )}
      {/* (Its foot waits while it's written.) */}
      {filling ? (
        <div className="lv-fill-foot" inert>
          {foot}
        </div>
      ) : (
        foot
      )}
      {n.c.note && (
        // A note an agent or a person left: where a file comes from, a cue.
        <p className="lv-nnote" title={n.c.note}>
          {n.c.note}
        </p>
      )}
      <i className="hd tl" />
      <i className="hd tr" />
      <i className="hd bl" />
      <i className="hd br" />
      {/* (A table's right edge is its last column's border, tableView.jsx.) */}
      {editable && !(n.kind === 'doc' && isTableDoc(n.c)) && (
        <span className="rz" data-rz="" title="Drag to resize" />
      )}
      {/* A chat is as tall as it's made: its bottom edge, and its corner
          for both; a table's corner sizes all of it, its columns and its
          rows alike. */}
      {editable && n.kind === 'doc' && isTableDoc(n.c) && (
        <>
          <span className="rz lv-rz-h" data-rz="h" title="Drag to resize" />
          <span className="rz lv-rz-wh" data-rz="wh" title="Drag to resize" />
        </>
      )}
      {/* A drawing's board grows down too: its bottom edge and corner. */}
      {editable && n.kind === 'draw' && (
        <>
          <span className="rz lv-rz-h" data-rz="h" title="Drag to resize" />
          <span className="rz lv-rz-wh" data-rz="wh" title="Drag to resize" />
        </>
      )}
      {/* Its size, as a design tool shows it. */}
      <span className="dim">{single ? `${fr.w} × ${h}` : ''}</span>
      {/* New, it can be another kind: a prompt that plans (said in words,
          the way out of the kind it was made as), or an image, video, 3D
          or code node, its words and links kept; or, from its "…", any
          node the toolbar's + makes (lit while it's one of those, Audio). */}
      {switcher?.kinds && (
        <div className="lv-kinds" role="group" aria-label="Switch to">
          {switcher.kinds.map((k) =>
            k === 'text' && n.kind !== 'text' ? (
              <button
                key={k}
                type="button"
                className="lv-kinds-new"
                onClick={() => act('switchKind', n.id, k)}
              >
                <Icon name={KICON[k]} />
                New prompt
              </button>
            ) : (
              <button
                key={k}
                type="button"
                className={k === n.kind ? 'on' : undefined}
                style={{ '--kc': NCOL[k] }}
                aria-label={KLABEL[k]}
                aria-pressed={k === n.kind}
                data-tip={KLABEL[k]}
                onClick={() => act('switchKind', n.id, k)}
              >
                <Icon name={KICON[k]} />
              </button>
            ),
          )}
          <button
            type="button"
            className={switcher.kinds.includes(n.kind) ? undefined : 'on'}
            style={{ '--kc': NCOL[n.kind] }}
            aria-label="More nodes"
            aria-haspopup="menu"
            data-tip="More nodes"
            onClick={(e) => act('moreKinds', n.id, e.currentTarget)}
          >
            <Icon name="dots" />
          </button>
        </div>
      )}
    </div>
  );
});

/** A file on its way in, where its reference node will land: its picture
    from the file itself, pulsing until the upload finishes and the node
    takes its place. Shaped like that node, so nothing moves. */
/** The kind Claude suggests node `n` becomes for the words in its prompt
    (server/kindSuggest.js), under them: one click switches it, its words
    and links kept; × puts it away until the words change. */
function KindOffer({ n, offer, act }) {
  const k = offer.kind;
  return (
    <div className="lv-kind-offer">
      <button
        type="button"
        className="lv-kind-go"
        style={{ '--kc': NCOL[k] }}
        onClick={() => act('switchKind', n.id, k, { format: offer.format })}
      >
        <Icon name="spark" className="lv-kind-spark" />
        <span className="lv-ellipsis">
          {k === 'text'
            ? 'Plan the pieces'
            : offer.label
              ? `Make it ${offer.label}`
              : `Switch to ${KLABEL[k]}`}
        </span>
        <span className="lv-kind-to">
          <Icon name={KICON[k]} />
          {KLABEL[k]}
        </span>
      </button>
      <button
        type="button"
        className="lv-kind-x"
        aria-label="Dismiss"
        data-tip="Dismiss"
        onClick={() => act('dismissKind', n.id)}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}
/** A page tile fed by site data (`feeds`, its data nodes and their files),
    shown in step with it as it changes (siteLive.js). */
function SitePage({ feeds, ...props }) {
  const plain = useInStep(feeds);
  return <Media {...props} play inStep={plain} />;
}
/** Data node `node`'s file, as its tile shows it while cells are typed in. */
function LiveData({ node, ...props }) {
  return <Media {...props} liveData={useLiveData(node)} />;
}
export function ArrivingNode({ file }) {
  // A pasted link while it's fetched, or opened and kept as it looks
  // (WorkspaceCanvas pasteLink): where it will land, and how it's going.
  if (file.link)
    return (
      <div
        className="node n-doc lv-arriving"
        style={{ left: file.x, top: file.y, width: file.w }}
        role="status"
        aria-label={`Adding ${file.name}`}
      >
        <div className="node-name">{file.name}</div>
        <header className="node-h">
          <span className="nt-ic" style={{ color: NCOL.doc }}>
            <Icon name="copy" />
          </span>
          <b>Clone</b>
          <span className="node-tag">HTML</span>
        </header>
        <div className="node-b">
          <div className="node-out">
            <div
              className="tile lv-tile-wait lv-arrive-folder"
              style={{ aspectRatio: '16 / 10' }}
            >
              <span className="lv-arrive-spin">
                <span className="spin" />
              </span>
            </div>
          </div>
        </div>
        <footer className="node-f">
          <span className="node-hint lv-ellipsis">{file.status}</span>
        </footer>
      </div>
    );
  // A folder becoming a website or React app (WorkspaceCanvas addFolder):
  // how far its files are, until its node arrives.
  if (file.folder)
    return (
      <div
        className="node n-code lv-arriving"
        style={{ left: file.x, top: file.y, width: file.w }}
        role="status"
        aria-label={`Adding the folder ${file.name}`}
      >
        <div className="node-name">{file.name}</div>
        <header className="node-h">
          <span className="nt-ic" style={{ color: NCOL.code }}>
            <Icon name={NICON.code} />
          </span>
          <b>{file.label || 'Folder'}</b>
          <span className="node-tag">
            {/^Reading/.test(file.status)
              ? 'Reading'
              : file.status === 'Adding'
                ? 'Adding'
                : 'Uploading'}
          </span>
        </header>
        <div className="node-b">
          <div className="node-out">
            <div
              className="tile lv-tile-wait lv-arrive-folder"
              style={{ aspectRatio: '16 / 10' }}
            >
              <span className="lv-arrive-spin">
                <span className="spin" />
              </span>
              {file.progress != null && (
                <span className="lv-arrive-bar" aria-hidden="true">
                  <i style={{ width: `${Math.round(file.progress * 100)}%` }} />
                </span>
              )}
            </div>
          </div>
        </div>
        <footer className="node-f">
          <span className="node-hint lv-ellipsis">
            {file.status === 'Reading' ? 'Reading the folder' : file.status}
            {file.size ? ` · ${mb(file.size)}` : ''}
          </span>
        </footer>
      </div>
    );
  return (
    <div
      className="node n-image n-ref lv-arriving"
      style={{ left: file.x, top: file.y, width: file.w }}
      role="status"
      aria-label={`Uploading ${file.name}`}
    >
      <div className="node-name">{file.name}</div>
      <header className="node-h">
        <span className="nt-ic" style={{ color: NCOL[file.kind] }}>
          <Icon name={NICON[file.kind]} />
        </span>
        <b>Reference</b>
        <span className="node-tag">Uploading</span>
      </header>
      <div className="node-b">
        <div className="node-out">
          <div
            className={'tile' + (file.url ? '' : ' lv-tile-wait')}
            style={{ aspectRatio: file.url ? undefined : '4 / 3' }}
          >
            {file.kind === 'image' && file.url && (
              <img src={file.url} alt="" draggable="false" />
            )}
            {file.kind === 'video' && file.url && (
              <video src={file.url} muted playsInline preload="metadata" />
            )}
            <span className="lv-arrive-spin">
              <span className="spin" />
            </span>
          </div>
        </div>
      </div>
      <footer className="node-f">
        <span className="node-hint lv-ellipsis">
          Uploading · {mb(file.size)}
        </span>
      </footer>
    </div>
  );
}

export function Layers({ nodes, edges, info, sels, select, hover }) {
  // Tree order: sources first, with the nodes they feed indented beneath them.
  const rows = [];
  const seen = new Set();
  const walk = (n, d) => {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    rows.push([n, d]);
    edges
      .filter((e) => e.from === n.id)
      .forEach((e) => {
        const c = nodes.find((x) => x.id === e.to);
        if (c) walk(c, Math.min(d + 1, 3));
      });
  };
  nodes
    .filter((n) => !edges.some((e) => e.to === n.id))
    .forEach((n) => walk(n, 0));
  nodes.forEach((n) => !seen.has(n.id) && rows.push([n, 0]));
  return (
    <div onPointerLeave={() => hover(null)}>
      <div className="ly-sec">
        Nodes<span>{nodes.length}</span>
      </div>
      {rows.map(([n, d]) => {
        const i = info.get(n.id) || {};
        const vk = visualKind(n, i);
        // What the node shows, as a thumbnail: a reference's file, or the
        // result picked (or uploaded) on a generation node.
        const pic =
          n.kind === 'asset'
            ? i.asset
            : OUTPUTS.includes(n.kind)
              ? i.picked || i.upload
              : null;
        const still =
          pic && !pic.archived && ['image', 'video', '3d'].includes(pic.kind);
        return (
          <button
            key={n.id}
            type="button"
            className={'ly' + (sels.includes(n.id) ? ' on' : '')}
            style={{ paddingLeft: 8 + d * 16 }}
            onClick={(e) => select(n.id, e.shiftKey)}
            onPointerEnter={() => hover(n.id)}
          >
            <span
              className={'ly-pic' + (still ? ' on' : '')}
              style={{ color: NCOL[vk] }}
            >
              {still ? (
                <Still asset={pic} icon={NICON[vk]} />
              ) : (
                <Icon name={NICON[vk]} />
              )}
            </span>
            <span className="t">{n.name}</span>
            <span className="s">
              {n.kind === 'text' ? (
                `${wc(n.c.text)}w`
              ) : n.kind === 'asset' ? (
                'Ref'
              ) : n.kind === 'doc' ? (
                isCloneDoc(n.c) ? (
                  'Clone'
                ) : isCalcDoc(n.c) ? (
                  'Calc'
                ) : isTableDoc(n.c) ? (
                  'Table'
                ) : (
                  docExt(n.c)
                )
              ) : i.status === 'gen' ? (
                <span className="spin" style={{ width: 11, height: 11 }} />
              ) : i.status === 'done' || (n.kind === '3d' && i.upload) ? (
                <span className="dot ok" style={{ width: 6, height: 6 }} />
              ) : i.status === 'failed' ? (
                <span
                  className="dot"
                  style={{ width: 6, height: 6, background: 'var(--bad)' }}
                />
              ) : (
                <span
                  className="dot"
                  style={{ width: 6, height: 6, background: 'var(--fg-4)' }}
                />
              )}
            </span>
          </button>
        );
      })}
      {!nodes.length && (
        <p className="as-note">
          No nodes yet. Press 1–5 to add one, or start from a template.
        </p>
      )}
    </div>
  );
}

const Sec = ({ title, aside, children }) => (
  <section className="ps">
    <div className="ps-h">
      {title}
      {aside != null && aside !== '' && <span>{aside}</span>}
    </div>
    {children}
  </section>
);

function OptGrid({ list, value, set, format = (v) => v, cols }) {
  return (
    <div className={'opt-grid' + (cols ? ' c' + cols : '')}>
      {list.map((v) => (
        <button
          key={v}
          type="button"
          className="opt"
          aria-pressed={value === v}
          onClick={() => set(v)}
        >
          {format(v)}
        </button>
      ))}
    </div>
  );
}

/** Format, Resolution and Size rows for an output's file, and any of its
    own (`after`) beneath its format. */
export function FileRows({ asset, format, sizeLabel = 'Size', after }) {
  if (!asset) return null;
  const f = format || formatOf(asset);
  return (
    <>
      {f && (
        <>
          <dt>Format</dt>
          <dd>{f}</dd>
        </>
      )}
      {after}
      <Resolution asset={asset} />
      {asset.duration_ms != null && (
        <>
          <dt>Length</dt>
          <dd>{lengthLabel(asset.duration_ms / 1000)}</dd>
        </>
      )}
      <dt>{sizeLabel}</dt>
      <dd>{mb(asset.size_bytes)}</dd>
    </>
  );
}
/** How many lines a file's text has, once it's read; null before, and
    for a file that isn't text (a PDF). */
function useLines(asset) {
  const [lines, setLines] = useState(null);
  const id = asset?.id,
    url = asset?.url;
  const text = /^text\/|json|html|svg|xml|javascript/.test(
    asset?.mime_type || '',
  );
  useEffect(() => {
    setLines(null);
    if (!id || !url || !text) return;
    let on = true;
    pageText({ id, url }).then(
      (t) =>
        on &&
        setLines(
          t
            ? t.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').length
            : 0,
        ),
      () => {},
    );
    return () => {
      on = false;
    };
  }, [id, url, text]);
  return lines;
}
/** A Code node's file rows: how many lines it has (of code, unless it's
    words); for a page made from a dropped folder, the page's own size and the
    files kept beside it, which are its site. */
function CodeFileRows({ asset, format }) {
  const hosted = useHostedFiles(asset);
  const lines = useLines(asset);
  return (
    <>
      <FileRows
        asset={asset}
        format={format}
        sizeLabel={hosted ? 'Page' : undefined}
        after={
          lines > 0 && (
            <>
              <dt>{isProseAsset(asset) ? 'Lines' : 'Lines of code'}</dt>
              <dd>{lines.toLocaleString('en-US')}</dd>
            </>
          )
        }
      />
      {hosted && (
        <>
          <dt>Site files</dt>
          <dd>
            {hosted.files.toLocaleString('en-US')}{' '}
            {hosted.files === 1 ? 'file' : 'files'} · {mb(hosted.bytes)}
          </dd>
        </>
      )}
    </>
  );
}
/** A node's note (where a file comes from, what it's for), shown under
    the node; agents add them over MCP, and they're changed here. */
function NoteSec({ n, editable, act }) {
  if (!editable && !n.c.note) return null;
  return (
    <Sec title="Note">
      <PromptField
        key={n.id}
        className="ps-ta"
        rows={2}
        max={INSPECTOR_FIELD_H}
        label="Note"
        placeholder="Where it comes from, what it’s for"
        value={n.c.note || ''}
        version={n.version}
        editable={editable}
        save={(text, base) =>
          act('text', n.id, 'note', text.trim() ? text : null, base)
        }
      />
    </Sec>
  );
}
/** Ask Claude on a selected Markdown document: what should change, or what
    should come next. Rewrite revises the whole of it; Add to it goes on in
    its own structure (a story's beats after its last). What comes back is
    saved as one step to undo (WorkspaceCanvas askDoc). */
function DocAsk({ n, act }) {
  const [ask, setAsk] = useState('');
  // The button whose answer is on its way, and why the last one failed.
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  // Claude writes the whole of it back, so not a long one (longDocs.js).
  const long = isLongDoc(n.c) || textBytes(n.c.text) > TEXT_BYTES;
  const go = async (mode) => {
    if (busy || long) return;
    setBusy(mode);
    setError('');
    try {
      if (await act('docAsk', n.id, mode, ask.trim())) setAsk('');
    } catch (e) {
      setError(e?.message || 'That didn’t work. Try again.');
    } finally {
      setBusy(null);
    }
  };
  const btn = (mode, icon, label) => (
    <button
      type="button"
      className="btn"
      disabled={!!busy || long}
      aria-busy={busy === mode}
      onClick={() => go(mode)}
    >
      {busy === mode ? <span className="spin" /> : <Icon name={icon} />}
      {label}
    </button>
  );
  return (
    <Sec title="Ask Claude">
      <textarea
        className="ps-ta lv-doc-ask"
        rows={3}
        maxLength={2000}
        aria-label="What should change, or what should come next?"
        placeholder="What should change, or what should come next?"
        value={ask}
        readOnly={!!busy}
        disabled={long}
        onChange={(e) => setAsk(e.target.value)}
        onKeyDown={(e) => {
          // ⌘↩ adds to it, the way a story grows.
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            go('continue');
          }
        }}
      />
      <div className="ps-row">
        {btn('rewrite', 'pencil', 'Rewrite')}
        {btn('continue', 'plus', 'Add to it')}
      </div>
      {error ? (
        <p className="lv-issue" role="alert">
          <Icon name="warn" />
          {error}
        </p>
      ) : (
        <p className="ps-sub">
          {long
            ? `Ask Claude works on documents up to ${TEXT_BYTES.toLocaleString()} bytes.`
            : busy
              ? `Claude is ${busy === 'rewrite' ? 'rewriting' : 'adding to'} ${n.name}…`
              : 'Claude Sonnet 5.5 changes it in place. Undo brings back what was there.'}
        </p>
      )}
    </Sec>
  );
}
/** An inspector preview of an image or video at the file's own shape, once
    measured (other kinds keep `style`). */
function NaturalFrame({ asset, className, style, children, onReveal }) {
  const size = useImageSize(asset);
  return (
    <div
      className={className + (onReveal ? ' lv-reveal-go' : '')}
      style={size ? { aspectRatio: `${size[0]} / ${size[1]}` } : style}
      // A picture, clicked, shows its node on the canvas.
      data-tip={onReveal ? 'Show on canvas' : undefined}
      onClick={onReveal}
    >
      {children}
    </div>
  );
}
/** The inspector's download of a result or reference, named for its format:
    "Download PNG"; a page downloads as an HTML file, site data as its own
    (JSON, CSV, SQL). As in the Library and
    the full view, a large file opens in a new tab, so the canvas never
    navigates away. */
function DownloadLink({ asset }) {
  if (!asset?.url) return null;
  return (
    <a
      className="ps-link"
      href={downloadHref(asset)}
      onClick={downloadClick(asset)}
      target="_blank"
      rel="noreferrer"
    >
      <Icon name="download" />
      Download{' '}
      {asset.mime_type === 'text/markdown'
        ? 'SKILL.md'
        : asset.kind === 'code'
          ? downloadName(asset).split('.').pop().toUpperCase()
          : formatOf(asset)}
    </a>
  );
}

/** An image as a PNG, the one image type browsers put on the clipboard;
    other formats are redrawn first. */
async function pngOf(asset) {
  const blob = await (await fetch(asset.url)).blob();
  if (blob.type === 'image/png') return blob;
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0);
  return new Promise((ok, bad) =>
    c.toBlob((b) => (b ? ok(b) : bad(new Error('No PNG'))), 'image/png'),
  );
}

/** The inspector's "Copy image", beside its download. The clipboard item
    takes the PNG as a promise, so Safari keeps the click's permission while
    it loads. */
function CopyImageLink({ asset }) {
  const ui = useUI();
  if (!asset?.url || asset.kind !== 'image') return null;
  const failed = () =>
    ui?.toast('Couldn’t copy this image. Download it instead.', { bad: true });
  return (
    <button
      type="button"
      className="ps-link"
      onClick={() => {
        if (!window.ClipboardItem || !navigator.clipboard?.write)
          return failed();
        navigator.clipboard
          .write([new ClipboardItem({ 'image/png': pngOf(asset) })])
          .then(() => ui?.toast('Image copied'), failed);
      }}
    >
      <Icon name="copy" />
      Copy image
    </button>
  );
}

/** Copies an article's Markdown or a plain text, to paste elsewhere. The
    clipboard is promised the text as it's read, as Safari requires. */
function CopyTextLink({ asset }) {
  const ui = useUI();
  const article = isArticleAsset(asset);
  if (!asset?.url || !(article || isTextAsset(asset))) return null;
  const failed = () =>
    ui?.toast('Couldn’t copy the text. Download it instead.', { bad: true });
  const done = () => ui?.toast(article ? 'Markdown copied' : 'Text copied');
  return (
    <button
      type="button"
      className="ps-link"
      onClick={() => {
        const text = pageText(asset);
        if (window.ClipboardItem && navigator.clipboard?.write)
          navigator.clipboard
            .write([
              new ClipboardItem({
                'text/plain': text.then(
                  (t) => new Blob([t], { type: 'text/plain' }),
                ),
              }),
            ])
            .then(done, failed);
        else
          text.then((t) => navigator.clipboard.writeText(t)).then(done, failed);
      }}
    >
      <Icon name="copy" />
      {article ? 'Copy Markdown' : 'Copy text'}
    </button>
  );
}

/** The photo an Image node's template takes, when it takes one: whether
    it's connected. The template itself is a footer chip. */
function TemplatePhoto({ n, info }) {
  const tpl = templateOf(n.c.template);
  if (!tpl?.photo) return null;
  const images = info.images?.length || 0;
  return (
    <p className={'lv-ntpl-photo' + (images ? ' on' : '')}>
      <span>{tpl.photo.label}</span>
      {images
        ? `${images} connected`
        : tpl.photo.need === 'optional'
          ? 'Optional: connect a photo, or Sonnet suggests one'
          : 'Connect a photo'}
    </p>
  );
}

/** The index of page `path` (/about) among an app's `pages`; Home (the
    first) when it isn't one. */
const pageIndex = (pages, path) =>
  Math.max(
    0,
    pages.findIndex((p) => routePath(p.path) === routePath(path || '/')),
  );
/** The name of the page of app `asset` the inspector shows. */
function PageBadge({ asset, page }) {
  const pages = useAppPages(asset);
  if (!pages || pages.length < 2) return null;
  return <span className="badge">{pages[pageIndex(pages, page)].label}</span>;
}
/** A React app's pages in its inspector: one picked shows above (as a
    page tile on its node picks it); double-clicked, it opens in Design. */
function AppPagesSec({ asset, page, onPick, onDesign }) {
  const pages = useAppPages(asset);
  if (!pages || pages.length < 2) return null;
  const at = pageIndex(pages, page);
  return (
    <Sec title="Pages" aside={`${pages.length}`}>
      <div className="ps-pages" role="group" aria-label="Its pages">
        {pages.map((p, k) => (
          <button
            key={p.path + k}
            type="button"
            aria-pressed={k === at}
            className={'ps-page' + (k === at ? ' on' : '')}
            data-tip={
              onDesign ? 'Double-click to open it in Design' : undefined
            }
            onClick={() => onPick(p.path)}
            onDoubleClick={onDesign ? () => onDesign(p.path) : undefined}
          >
            <Icon name="file" />
            <span className="lv-ellipsis">{p.label}</span>
            <small>{routePath(p.path)}</small>
          </button>
        ))}
      </div>
    </Sec>
  );
}

/** A Website node's pages in its inspector (siteHosts.js), the home page
    first: one picked is what the inspector and the node show; double-
    clicked, it opens in Design. */
function SitePagesSec({ site, onPick, onDesign }) {
  return (
    <Sec title="Pages" aside={`${site.pages.length}`}>
      <div className="ps-pages" role="group" aria-label="Its pages">
        {site.pages.map((p, k) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={p.id === site.pick}
            className={'ps-page' + (p.id === site.pick ? ' on' : '')}
            data-tip={
              onDesign && p.asset
                ? 'Double-click to open it in Design'
                : undefined
            }
            onClick={() => onPick(p.id)}
            onDoubleClick={onDesign ? () => onDesign(p) : undefined}
          >
            <Icon name={k === 0 ? 'home' : 'file'} />
            <span className="lv-ellipsis">{p.name}</span>
            {p.info?.status === 'gen' && !p.asset ? (
              <span className="spin" aria-label="Being made" />
            ) : null}
          </button>
        ))}
      </div>
    </Sec>
  );
}

/** Turn into skill: a SKILL.md written from the whole flow that made this
    result (WorkspaceCanvas turnIntoSkill). */
function SkillAction({ onClick }) {
  return (
    <button
      type="button"
      className="btn btn-sm"
      data-tip="Write a SKILL.md from the whole flow that made this"
      onClick={onClick}
    >
      <Icon name="book" />
      Turn into skill
    </button>
  );
}

/** Whether a file opens in the Design tab: a page or an SVG made in code
    (as FullView's designable), not a Custom node's, which runs on its node. */
const designable = (a) =>
  !!a &&
  ((a.kind === 'code' &&
    !isProseAsset(a) &&
    !isPlanAsset(a) &&
    !isPostAsset(a) &&
    !isCustomAsset(a)) ||
    isSvgAsset(a));
/** The inspector's Design button: every layer of a page or SVG, edited as
    in Figma (the full view's Design tab); site data's entries, as a CMS. */
function DesignAction({ onClick, data }) {
  return (
    <button
      type="button"
      className="btn btn-sm"
      data-tip={
        data
          ? 'Edit its collections and entries'
          : 'Edit every layer, as in Figma'
      }
      onClick={onClick}
    >
      <Icon name={data ? 'database' : 'pen-tool'} />
      {data ? 'Edit data' : 'Design'}
    </button>
  );
}
/** A tile's name (a Website node's page, a React app's). */
function PageLabel({ label }) {
  if (!label) return null;
  return <span className="badge">{label}</span>;
}
/** On a picture with a composition of layers kept on its node (the image
    editor's Layers): how many, and a way back into them. */
function LayersBadge({ c, asset, onOpen }) {
  const l = c?.layers;
  if (!l || l.of !== asset.id) return null;
  // As the editor counts them; the picture alone is no layers yet.
  const n = (l.items || []).length;
  if (n < 2) return null;
  const text = `${n} ${n === 1 ? 'layer' : 'layers'}`;
  return onOpen ? (
    <button
      type="button"
      className="badge lv-layers-badge"
      data-tip="Open its layers"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      <Icon name="layers" />
      {text}
    </button>
  ) : (
    <span className="badge">
      <Icon name="layers" />
      {text}
    </span>
  );
}
/** What the inspector offers for an image: edit it (a menu of the edit
    tools, then Remove background and Upscale), vary it or take inspiration
    from it, and turn its flow into a skill (each shown when its handler is
    given). `onEdit` gets the edit tool picked;
    `onVary` gets the click, to anchor a menu. */
function ImageActions({
  asset,
  onEdit,
  onDesign,
  onUpscale,
  onCutout,
  onVary,
  onInspire,
  onSkill,
  onVideo,
  onSplit,
}) {
  const { openMenu } = useUI();
  const size = useImageSize(onUpscale ? asset : null);
  const tools = editToolItems(asset, {
    cutout: !!onCutout,
    upscale: !!onUpscale,
    size,
    tools: !!onEdit,
  });
  const pick = (v) =>
    v === 'cutout' ? onCutout() : isUpscale(v) ? onUpscale(v) : onEdit(v);
  return (
    <div className="lv-hero-acts">
      {tools.length > 0 && (
        <button
          type="button"
          className="btn btn-sm"
          aria-haspopup={tools.length > 1 ? 'menu' : undefined}
          data-tip={
            tools.length > 1
              ? 'Inpaint, outpaint, crop, camera angle, layers, grid, remove background and upscale'
              : tools[0].sub
          }
          onClick={(e) =>
            tools.length > 1
              ? openMenu(e.currentTarget, [{ h: 'Edit' }, ...tools], pick)
              : pick(tools[0].v)
          }
        >
          <Icon name="brush" />
          Edit
          {tools.length > 1 && <Icon name="chev-d" className="i chev" />}
        </button>
      )}
      {onDesign && <DesignAction onClick={onDesign} />}
      {onVary && (
        <button type="button" className="btn btn-sm" onClick={onVary}>
          <Icon name="shuffle" />
          Variations
        </button>
      )}
      {onInspire && (
        <button
          type="button"
          className="btn btn-sm lv-inspire-ps"
          data-tip="New takes on this image: new name, text, numbers and brand"
          onClick={onInspire}
        >
          <Icon name="spark" />
          Inspire from
        </button>
      )}
      {onSplit && (
        <button type="button" className="btn btn-sm" onClick={onSplit}>
          <Icon name="cube" />
          Split for 3D
        </button>
      )}
      {onSkill && <SkillAction onClick={onSkill} />}
      {onVideo && <VideoAction onClick={onVideo} />}
    </div>
  );
}
/** What a video edit node says of its MP4: being made here (how far),
    asked for (made where the canvas is open), failed, its length once
    made, or not made yet. */
function MovieBadge({ c, info, mv, out }) {
  const r = exportOf(c);
  if (info.progress)
    return (
      <span
        className="badge lv-movie-busy"
        style={{ '--p': `${Math.round(info.progress.pct * 100)}%` }}
      >
        <span className="spin" />
        Exporting · {Math.round(info.progress.pct * 100)}%
      </span>
    );
  if (r && !r.error)
    return (
      <span
        className="badge"
        data-tip={`Asked for${r.by && r.by !== 'studio' ? ` by ${r.by}` : ''}: it’s made in the studio where this canvas is open`}
      >
        <span className="spin" />
        Export queued
      </span>
    );
  if (r?.error)
    return (
      <span className="badge lv-movie-bad" data-tip={r.error}>
        <Icon name="warn" />
        Export failed
      </span>
    );
  if (out)
    return (
      <span className="badge">
        <Icon name="play" />
        {editLength(mv.length || 0)}
      </span>
    );
  return mv.clips > 0 ? (
    <span className="badge">
      <Icon name="clapper" />
      Not exported yet
    </span>
  ) : null;
}

/** The inspector's way into the video editor: this node's video, picture
    or sound added to a video edit. */
/** Make final, on a Seedance draft take (`run` the draft's): the same take
    made again at FINAL_RES from the draft, for the price it shows (which is
    the confirmation), while BytePlus keeps the draft (finalReady); after
    that, it says the draft expired. */
function FinalAction({ asset, run, onClick }) {
  const model = modelsFor('video').find((m) => m.endpoint === asset.model);
  if (!model?.draft || run.status !== 'completed') return null;
  const ready = finalReady(run);
  return (
    <button
      type="button"
      className={'btn btn-sm' + (ready ? ' btn-primary' : '')}
      data-tip={ready ? `Make final at ${FINAL_RES}` : 'Draft expired'}
      disabled={!ready}
      onClick={onClick}
    >
      <Icon name="spark" />
      {ready ? 'Make final' : 'Draft expired'}
      {ready && (
        <span className="node-cost lv-price">
          {fmtCost(finalCredits(model, run.usage.draft))}
        </span>
      )}
    </button>
  );
}
function VideoAction({ onClick }) {
  return (
    <button
      type="button"
      className="btn btn-sm"
      data-tip="Add it to a video edit, with other clips, words and sound"
      onClick={onClick}
    >
      <Icon name="clapper" />
      Add to video editor
    </button>
  );
}
/** A Resolution row for an image or video's original, once measured. */
function Resolution({ asset }) {
  const size = useImageSize(asset);
  return size ? (
    <>
      <dt>Resolution</dt>
      <dd>
        {size[0]} × {size[1]}
      </dd>
    </>
  ) : null;
}

// How far a multi-image run strays: stored as low/medium/high.
/* Shortcuts on a drawing of a Mac keyboard: the keys in use are tinted, and
   hovering a shortcut (or a key) lights up what goes together. Each key is
   [id, label, width in key units]; rows are 15 units wide. */
const KEY_ROWS = [
  [
    ['`', '`'],
    ...'1234567890'.split('').map((k) => [k, k]),
    ['-', '-'],
    ['=', '='],
    ['bksp', '⌫', 2],
  ],
  [
    ['tab', '⇥', 1.5],
    ...'QWERTYUIOP'.split('').map((k) => [k, k]),
    ['[', '['],
    [']', ']'],
    ['\\', '\\', 1.5],
  ],
  [
    ['caps', '⇪', 1.75],
    ...'ASDFGHJKL'.split('').map((k) => [k, k]),
    [';', ';'],
    ["'", "'"],
    ['enter', '↵', 2.25],
  ],
  [
    ['shift', '⇧', 2.25],
    ...'ZXCVBNM'.split('').map((k) => [k, k]),
    [',', ','],
    ['.', '.'],
    ['/', '/'],
    ['rshift', '⇧', 2.75],
  ],
  [
    ['fn', 'fn', 1.25],
    ['ctrl', '⌃', 1.25],
    ['alt', '⌥', 1.25],
    ['cmd', '⌘', 1.5],
    ['space', '', 5.5],
    ['rcmd', '⌘', 1.5],
    ['ralt', '⌥', 1.25],
    ['left', '←', 1.5],
  ],
];
const SHORTCUTS = [
  ['Move tool', [['V']]],
  ['Hand tool', [['H'], ['space']]],
  ['Annotate', [['shift', 'T']]],
  ['Show or hide annotations', [['shift', 'N']]],
  [
    'Add prompt, image, video, 3D, code, audio',
    [['1'], ['2'], ['3'], ['4'], ['5'], ['6']],
  ],
  ['Turn off snapping while dragging', [['alt']]],
  ['Zoom to fit', [['shift', '1']]],
  ['Duplicate', [['cmd', 'D']]],
  ['Paste images and files', [['cmd', 'V']]],
  ['Delete, or the image clicked in a node', [['bksp']]],
  ['Undo', [['cmd', 'Z']]],
  ['Redo', [['shift', 'cmd', 'Z']]],
  ['Generate selected', [['enter']]],
  ['Command menu', [['cmd', 'K']]],
];
const KEY_LABEL = {
  space: 'Space',
  bksp: '⌫',
  enter: '↵',
  alt: '⌥',
  shift: '⇧',
  cmd: '⌘',
};
function ShortcutKeyboard({ list }) {
  const [hot, setHot] = useState(null); // a shortcut index, or a key id
  const used = new Set(SHORTCUTS.flatMap(([, combos]) => combos.flat()));
  // What a key does, for its tooltip: all a folded keyboard says.
  const does = (id) =>
    SHORTCUTS.filter(([, combos]) => combos.flat().includes(id))
      .map(([label]) => label)
      .join(' · ');
  const lit = new Set(
    typeof hot === 'number' ? SHORTCUTS[hot][1].flat() : hot ? [hot] : [],
  );
  const rowOn = (i) =>
    hot === i ||
    (typeof hot === 'string' && SHORTCUTS[i][1].flat().includes(hot));
  return (
    <div className="lv-kb" onPointerLeave={() => setHot(null)}>
      <div className="lv-kb-board" aria-hidden="true">
        {KEY_ROWS.map((row, r) => (
          <div key={r} className="lv-kb-row">
            {row.map(([id, label, w = 1]) => (
              <span
                key={id}
                className={
                  'lv-key' +
                  (used.has(id) ? ' use' : '') +
                  (lit.has(id) ? ' on' : '')
                }
                style={{ flexGrow: w }}
                data-tip={used.has(id) ? does(id) : undefined}
                onPointerEnter={() => used.has(id) && setHot(id)}
              >
                {label}
              </span>
            ))}
          </div>
        ))}
      </div>
      {list && (
        <div className="kb-list lv-kb-list">
          {SHORTCUTS.map(([label, combos], i) => (
            <div
              key={label}
              className={rowOn(i) ? 'on' : ''}
              onPointerEnter={() => setHot(i)}
            >
              <span>{label}</span>
              <span className="kbs">
                {combos.map((combo) => (
                  <kbd key={combo.join('+')}>
                    {combo.map((k) => KEY_LABEL[k] || k).join(' ')}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Shortcuts, folded to the keyboard by default; the list opens beneath it
    and stays open once it's been opened. */
function ShortcutsSec() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem('facet.shortcuts') === 'open';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    try {
      localStorage.setItem('facet.shortcuts', open ? '' : 'open');
    } catch {
      /* ignore */
    }
    setOpen(!open);
  };
  return (
    <Sec
      title="Shortcuts"
      aside={
        <button
          type="button"
          className="ps-more"
          aria-expanded={open}
          onClick={toggle}
        >
          {open ? 'Hide list' : 'Show list'}
          <Icon name="chev-d" className="i chev" />
        </button>
      }
    >
      <ShortcutKeyboard list={open} />
    </Sec>
  );
}

/* A sound effect's settings, from its length chip: any length in its
   model's range (in tenths; the slider is finer at the short end, where a
   click and a hit differ), a seamless loop, and how closely it follows the
   prompt. Each change saves as it's made; a slider saves when let go. */
const toSlider = (v, [lo, hi]) =>
  Math.round((Math.log(v / lo) / Math.log(hi / lo)) * 1000);
const fromSlider = (p, [lo, hi]) =>
  Math.round(lo * (hi / lo) ** (p / 1000) * 10) / 10;
export function SoundPanel({ model, settings, onChange }) {
  const range = model.durRange;
  const fix = (v) =>
    Math.round(Math.min(range[1], Math.max(range[0], v)) * 10) / 10;
  const [dur, setDur] = useState(settings.dur);
  const [typed, setTyped] = useState(String(settings.dur));
  const [loop, setLoop] = useState(!!settings.loop);
  const [inf, setInf] = useState(settings.influence ?? 0.3);
  const saved = useRef({ dur: settings.dur, influence: inf, loop });
  const keepDur = (v) => {
    const d = fix(v);
    if (!Number.isFinite(d)) return setTyped(String(dur));
    setDur(d);
    setTyped(String(d));
    if (d !== saved.current.dur) {
      saved.current.dur = d;
      onChange({ dur: d });
    }
  };
  const keepInf = (v) => {
    if (v === saved.current.influence) return;
    saved.current.influence = v;
    onChange({ influence: v });
  };
  const cost = creditsFor(model, { ...settings, dur, loop, influence: inf });
  return (
    <div className="lv-snd">
      <div className="lv-snd-head">
        <label className="ps-lab" htmlFor="lv-snd-len">
          Length
        </label>
        <span className="lv-snd-num">
          <input
            id="lv-snd-len"
            className="input mono"
            type="number"
            inputMode="decimal"
            min={range[0]}
            max={range[1]}
            step={0.1}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => keepDur(Number(typed))}
            onKeyDown={(e) => e.key === 'Enter' && keepDur(Number(typed))}
          />
          s
        </span>
      </div>
      <input
        className="lv-snd-range"
        type="range"
        min={0}
        max={1000}
        value={toSlider(dur, range)}
        aria-label="Length in seconds"
        aria-valuetext={`${dur} seconds`}
        onChange={(e) => {
          const d = fromSlider(+e.target.value, range);
          setDur(d);
          setTyped(String(d));
        }}
        onPointerUp={() => keepDur(dur)}
        onKeyUp={() => keepDur(dur)}
      />
      <div className="seg lv-seg lv-snd-presets">
        {model.dur.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={dur === v}
            onClick={() => keepDur(v)}
          >
            {v} s
          </button>
        ))}
      </div>
      <p className="lv-pop-hint">
        A click under 1 s, a spell 1 to 3, an ambience bed 10 to 30.
      </p>
      {model.loop && (
        <>
          <div className="ps-lab">Loop</div>
          <div className="seg lv-seg">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={loop === v}
                onClick={() => {
                  setLoop(v);
                  if (v === saved.current.loop) return;
                  saved.current.loop = v;
                  onChange({ loop: v });
                }}
              >
                {v ? 'Seamless loop' : 'One shot'}
              </button>
            ))}
          </div>
        </>
      )}
      {model.influence && (
        <>
          <div className="lv-snd-head">
            <label className="ps-lab" htmlFor="lv-snd-inf">
              Prompt influence
            </label>
            <span className="lv-snd-val mono">{Math.round(inf * 100)}%</span>
          </div>
          <input
            id="lv-snd-inf"
            className="lv-snd-range"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={inf}
            onChange={(e) => setInf(+e.target.value)}
            onPointerUp={() => keepInf(inf)}
            onKeyUp={() => keepInf(inf)}
          />
          <p className="lv-pop-hint">
            Lower is freer; higher follows the prompt closely.
          </p>
        </>
      )}
      <p className="lv-snd-cost">{fmtCost(cost)} a run</p>
    </div>
  );
}

export const VARY_LABEL = {
  same: 'Repeat',
  low: 'Iterate',
  medium: 'Remix',
  high: 'Explore',
};
const VARY_HINT = {
  same: 'Takes of your prompt as written, to keep the best one.',
  low: 'Small refinements: light, colour and details change.',
  medium: 'The same idea with new composition, palette or styling.',
  high: 'Clearly different takes on your prompt.',
};
/** Keeps a popover with the control it opened from while the canvas pans or
    zooms under it: it moves as far as `anchor`'s `x` and `y` edges have
    since `rect` was measured, so it stays on the side it opened on. */
export function useFollow(ref, anchor, rect, x, y) {
  useEffect(() => {
    const el = ref.current;
    if (!anchor || !el) return;
    let frame;
    const follow = () => {
      if (anchor.isConnected) {
        const r = anchor.getBoundingClientRect();
        el.style.translate = `${r[x] - rect[x]}px ${r[y] - rect[y]}px`;
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [ref, anchor, rect, x, y]);
}

/** The ×N popover: images per run, how much they vary and an optional
    direction. Claude Sonnet 5.5 turns these into one prompt per image. */
export function VaryPopover({
  node,
  model,
  settings,
  rect,
  anchor,
  act,
  canPlan,
  busy,
  onClose,
}) {
  const ref = useRef(null),
    note = useRef(null);
  const [pos, setPos] = useState(null);
  // Saves the custom direction; also runs on close, since clicking straight
  // onto Generate can remove the field before it blurs.
  const commit = useCallback(() => {
    const v = note.current?.value.trim() ?? '';
    if (v !== (node.c.varyNote || '')) act('patch', node.id, { varyNote: v });
  }, [act, node.id, node.c.varyNote]);
  useLayoutEffect(() => {
    const el = ref.current;
    const h = el.offsetHeight,
      w = el.offsetWidth;
    const top =
      rect.top - h - 8 > 8
        ? rect.top - h - 8
        : Math.min(rect.bottom + 8, innerHeight - h - 8);
    setPos({ top, left: Math.max(8, Math.min(rect.left, innerWidth - w - 8)) });
  }, [rect]);
  useFollow(ref, anchor, rect, 'left', pos?.top < rect.top ? 'top' : 'bottom');
  useEffect(() => {
    const away = (e) => {
      if (ref.current?.contains(e.target)) return;
      commit();
      onClose();
    };
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      commit();
      onClose();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [onClose, commit]);
  const vary = node.c.vary || 'high';
  const many = settings.n > 1;
  const set = (patch) => act('patch', node.id, patch);
  return (
    <div
      ref={ref}
      className="lv-pop"
      role="dialog"
      aria-label="Images and variation"
      style={pos || { visibility: 'hidden' }}
    >
      <div className="ps-lab">Images per run</div>
      <div className="seg lv-seg">
        {model.n.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={settings.n === v}
            onClick={() => set({ n: v })}
          >
            {v === 1 ? '1 image' : `${v} images`}
          </button>
        ))}
      </div>
      <div className="ps-lab">Variation</div>
      <div className="seg lv-seg">
        {Object.keys(VARY_LABEL).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={vary === v}
            disabled={!many}
            onClick={() => set({ vary: v })}
          >
            {VARY_LABEL[v]}
          </button>
        ))}
      </div>
      <p className="lv-pop-hint">
        {many ? VARY_HINT[vary] : 'Choose 2 or 4 images to vary them.'}
      </p>
      <input
        ref={note}
        className="input"
        key={node.id}
        defaultValue={node.c.varyNote || ''}
        maxLength={200}
        disabled={!many}
        placeholder="Custom direction (optional)"
        aria-label="Custom direction for the variations"
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <small className="lv-pop-note">
        <Icon name="spark" />
        {vary === 'same'
          ? 'Each image runs your prompt as written.'
          : canPlan
            ? `Claude Sonnet 5.5 writes a direction for each image${node.c.varyContext ? `. Last read as ${node.c.varyContext.toLowerCase()}.` : '.'}`
            : needsKey('anthropic', 'Planning variations')}
      </small>
      <button
        type="button"
        className="btn btn-primary lv-pop-go"
        disabled={busy}
        onClick={() => {
          commit();
          onClose();
          act('run', node.id);
        }}
      >
        <Icon name="play" />
        Generate
        <span
          className="node-cost lv-price"
          title={costTitle(model, creditRange(model, settings))}
        >
          {priceText(creditRange(model, settings))}
        </span>
      </button>
    </div>
  );
}

/** Auto's confirmation: the readings Claude planned for a prompt, one to pick,
    with its nodes to keep or drop. When the plan needs something only the user
    has (their face, their product), it asks for an image of it first: upload
    one, pick a recent upload, or use a placeholder. Nothing is made or spent
    until Add nodes or Generate. `rowsFor(refs)` gives each option's nodes their
    model, prompt, cost and any issue for those answers; `onUpload(file)`
    resolves to the uploaded asset or null; `blockedBy(credits)` says why a run
    can't start, or ''. */
export function PlanPopover({ rect, anchor, onClose, ...body }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  // Below the button when it fits, else above it, else on the roomier
  // side; the list scrolls.
  useLayoutEffect(() => {
    const below = innerHeight - rect.bottom - 16,
      above = rect.top - 16;
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    const left = Math.max(8, Math.min(rect.left, innerWidth - w - 8));
    setPos(
      below >= h || (above < h && below >= above)
        ? { left, top: rect.bottom + 8, maxHeight: Math.max(below, 200) }
        : { left, bottom: innerHeight - rect.top + 8, maxHeight: above },
    );
    ref.current.querySelector('[role=radio]')?.focus();
  }, [rect]);
  // It moves with the Generate button as the canvas scrolls.
  useFollow(ref, anchor, rect, 'left', pos?.bottom != null ? 'top' : 'bottom');
  useEffect(() => {
    // A model or shape menu opened from a row isn't outside it.
    const away = (e) =>
      !ref.current?.contains(e.target) &&
      !e.target.closest?.('.menu') &&
      onClose();
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      className="lv-pop lv-plan"
      role="dialog"
      aria-label="Confirm the planned nodes"
      style={pos || { visibility: 'hidden' }}
    >
      <PlanBody {...body} onClose={onClose} />
    </div>
  );
}

/** What Auto's confirmation shows (PlanPopover), wherever it is shown: on
    the canvas as a popover, or in a chat as a card (ChatPanel.jsx). `addText`
    names the button that adds without generating; `busy` holds both buttons
    while the plan is being made. */
export function PlanBody({
  plan,
  rowsFor,
  recent = [],
  onUpload,
  blockedBy,
  onConfirm,
  onClose,
  onEdit,
  capabilities,
  addText,
  busy = false,
  // Under the buttons (the chat's Don't ask again, Approvals.jsx).
  note = null,
  // Whether a plan ready to run starts without asking, given its price
  // (src/backend/approvals.js): asked as the card opens, and again when
  // `autoKey` changes (its task has more to spend); only a plan of one
  // option, with nothing to add first.
  auto = null,
  autoKey = '',
}) {
  const file = useRef(null),
    slot = useRef(0);
  const { openMenu } = useUI();
  const [choice, setChoice] = useState(0);
  const needs = plan.needs || [];
  // One answer per need: an image asset, false for a placeholder, or unset.
  const [refs, setRefs] = useState([]);
  const [loading, setLoading] = useState({});
  const rows = rowsFor(refs);
  // Nodes of the chosen option left out; nodes that can't run start out.
  const skipped = (k) =>
    new Set(rows[k].flatMap((r, j) => (r.issue ? [j] : [])));
  const [off, setOff] = useState(() => skipped(0));
  const pick = (k) => {
    if (k === choice) return;
    setChoice(k);
    setOff(skipped(k));
  };
  const answer = (i, v) =>
    setRefs((r) => {
      const next = [...r];
      next[i] = v;
      return next;
    });
  const browse = (i) => {
    slot.current = i;
    file.current.click();
  };
  const upload = async (i, f) => {
    if (!f?.type.startsWith('image/')) return;
    setLoading((s) => ({ ...s, [i]: true }));
    const a = await onUpload(f);
    setLoading((s) => ({ ...s, [i]: false }));
    if (a) answer(i, a);
  };
  const opt = plan.options[choice];
  // A node that can't run (a 3D model given a stand-in) is left out.
  const keep = opt.nodes.flatMap((_, j) =>
    off.has(j) || rows[choice][j].issue ? [] : [j],
  );
  // Needs the kept nodes depend on, and the first still unanswered.
  const asked = needs.map((_, i) =>
    keep.some((j) => opt.nodes[j].uses?.includes(i)),
  );
  // A stand-in is only for nodes that can describe one: a 3D model is made
  // from an image.
  const standIn = needs.map((_, i) =>
    keep.some(
      (j) => opt.nodes[j].uses?.includes(i) && opt.nodes[j].kind !== '3d',
    ),
  );
  const open = asked.findIndex((a, i) => a && refs[i] === undefined);
  const total = keep.reduce((t, j) => t + rows[choice][j].credits, 0);
  // A page's price is a range, so a total with one is too: the least of
  // each, and the most.
  const least = keep.reduce((t, j) => t + rows[choice][j].least, 0);
  // Not one of its nodes can run: why, said by its buttons (one node says
  // it on its own row).
  const stuck =
    !keep.length && rows[choice].every((r) => r.issue)
      ? rows[choice][0]?.issue || ''
      : '';
  const why =
    open >= 0
      ? `Add ${needs[open].name.toLowerCase()}${standIn[open] ? ' or use a placeholder' : ''} first`
      : keep.length
        ? blockedBy(total)
        : stuck;
  const started = useRef(null);
  useEffect(() => {
    if (started.current === autoKey || !auto) return;
    started.current = autoKey;
    if (
      plan.options.length === 1 &&
      open < 0 &&
      !why &&
      keep.length &&
      auto(total)
    )
      onConfirm(choice, keep, true, refs, true);
    // (As the card opens, and again when `autoKey` changes.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey]);
  const sum = (k) =>
    rows[k].reduce((t, r, j) => (r.issue ? t : t + r.credits), 0);
  const sumLeast = (k) =>
    rows[k].reduce((t, r) => (r.issue ? t : t + r.least), 0);
  /** How a node flows into the others: an image into its page, a page
      after its images. */
  const flowText = (o, pn, j) => {
    const into = (pn.feeds || []).filter((t) => keep.includes(t));
    if (into.length)
      return `${pn.design ? 'Layout for' : 'In'} ${into.map((t) => o.nodes[t].name).join(', ')}`;
    const from = keep.filter((i) => o.nodes[i].feeds?.includes(j)).length;
    return from
      ? `Starts after ${from} ${from === 1 ? 'image' : 'images'}`
      : null;
  };
  /** What a node's needs come to: its images, placeholders, or a question. */
  const usesText = (pn, r) => {
    if (!pn.uses?.length) return null;
    const names = pn.uses.map((i) => needs[i]?.name.toLowerCase()).join(', ');
    if (r.refs) return `Uses ${names}`;
    return pn.uses.some((i) => refs[i] === undefined)
      ? `Needs ${names}`
      : 'Placeholder';
  };
  return (
    <>
      <div className="lv-plan-h">
        <span className="tic">
          <Icon name="spark" />
        </span>
        <div>
          <b>
            {open >= 0
              ? `Add ${needs[open].name.toLowerCase()}?`
              : plan.options.length > 1
                ? 'Which should I make?'
                : `Make ${opt.label}?`}
          </b>
          <small>{plan.context || 'Planned by Claude Sonnet 5.5'}</small>
        </div>
        {onClose && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        )}
      </div>
      {needs.map(
        (need, i) =>
          asked[i] && (
            <div
              key={i}
              className={
                'lv-plan-need' + (refs[i] === undefined ? ' open' : '')
              }
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('Files')) return;
                e.preventDefault();
                e.stopPropagation();
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                upload(i, e.dataTransfer.files[0]);
              }}
            >
              <button
                type="button"
                className="lv-plan-slot"
                aria-label={`${refs[i] ? 'Replace' : 'Upload'} ${need.name.toLowerCase()}`}
                onClick={() => browse(i)}
              >
                {loading[i] ? (
                  <span className="spin" />
                ) : refs[i] ? (
                  <img src={refs[i].thumb || refs[i].url} alt="" />
                ) : (
                  <Icon name={refs[i] === false ? 'user' : 'img-plus'} />
                )}
              </button>
              <div className="mt">
                <b>{need.name}</b>
                <small>
                  {refs[i]
                    ? 'Used as the reference for its nodes.'
                    : refs[i] === false
                      ? 'Using a placeholder: each prompt describes a stand-in.'
                      : need.ask}
                </small>
                <div className="lv-plan-acts">
                  {refs[i] === undefined ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={loading[i]}
                        onClick={() => browse(i)}
                      >
                        <Icon name="upload" />
                        Upload
                      </button>
                      {recent.slice(0, 3).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          className="lv-plan-recent"
                          data-tip={a.name}
                          aria-label={`Use ${a.name}`}
                          onClick={() => answer(i, a)}
                        >
                          <img src={a.thumb || a.url} alt="" />
                        </button>
                      ))}
                      {standIn[i] && (
                        <button
                          type="button"
                          className="btn btn-sm btn-plain"
                          onClick={() => answer(i, false)}
                        >
                          Use a placeholder
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-plain"
                      onClick={() => answer(i, undefined)}
                    >
                      {refs[i] ? 'Remove' : 'Add an image instead'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ),
      )}
      <input
        ref={file}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files[0];
          e.target.value = '';
          upload(slot.current, f);
        }}
      />
      <div className="lv-plan-list" role="radiogroup" aria-label="Plans">
        {plan.options.map((o, k) => (
          <div key={k} className={'lv-plan-opt' + (k === choice ? ' on' : '')}>
            <button
              type="button"
              role="radio"
              aria-checked={k === choice}
              className="mopt"
              onClick={() => pick(k)}
            >
              <span className="rd" />
              <span className="mt">
                <b>{o.label}</b>
                {o.summary && <small>{o.summary}</small>}
              </span>
              <span className="c lv-price">
                {k === choice
                  ? priceText(total, least)
                  : priceText(sum(k), sumLeast(k))}
              </span>
            </button>
            {k === choice && (
              <ul className="lv-plan-nodes" aria-label={`Nodes in ${o.label}`}>
                {/* Pages come after the images they're fed. */}
                {[...o.nodes.keys()]
                  .sort(
                    (a, b) =>
                      o.nodes.some((x) => x.feeds?.includes(a)) -
                      o.nodes.some((x) => x.feeds?.includes(b)),
                  )
                  .map((j) => {
                    const pn = o.nodes[j];
                    const r = rows[k][j];
                    return (
                      <li key={j}>
                        <button
                          type="button"
                          className="lv-plan-node"
                          aria-pressed={!off.has(j) && !r.issue}
                          disabled={!!r.issue}
                          data-tip={r.issue || r.prompt}
                          onClick={() =>
                            setOff((s) => {
                              const next = new Set(s);
                              if (!next.delete(j)) next.add(j);
                              return next;
                            })
                          }
                        >
                          <span className="ck">
                            <Icon name="check" />
                          </span>
                          <Icon
                            name={KICON[pn.kind]}
                            style={{ color: KCOL[pn.kind] }}
                          />
                          <span className="mt">
                            <b>{pn.name}</b>
                            <small className="lv-plan-p">{r.prompt}</small>
                            {(r.issue || !r.picks) && (
                              <small>
                                {r.issue ||
                                  [
                                    r.model,
                                    r.format,
                                    // An edit keeps its file's own settings.
                                    r.edits
                                      ? `Edit of ${r.edits}, same settings`
                                      : pn.ar,
                                    pn.rigging !== 'off' &&
                                      RIG_LABEL[pn.rigging],
                                    usesText(pn, r),
                                    flowText(o, pn, j),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                              </small>
                            )}
                          </span>
                          <span className="c lv-price">
                            {priceText(r.credits, r.least)}
                          </span>
                        </button>
                        {/* Its model and shape, changed here before it's
                            made. */}
                        {r.picks && !r.issue && (
                          <div className="lv-plan-set">
                            <button
                              type="button"
                              className="chip"
                              data-tip="Model"
                              onClick={(e) =>
                                openMenu(
                                  e.currentTarget,
                                  [
                                    { h: 'Model' },
                                    ...modelItems(
                                      r.models,
                                      r.modelId,
                                      capabilities,
                                    ),
                                  ],
                                  (v) => onEdit?.(choice, j, { model: v }),
                                )
                              }
                            >
                              {r.model}
                              <Icon name="chev-d" className="i chev" />
                            </button>
                            {r.ars?.length > 1 && (
                              <button
                                type="button"
                                className="chip"
                                data-tip="Aspect ratio"
                                onClick={(e) =>
                                  openMenu(
                                    e.currentTarget,
                                    [
                                      { h: 'Aspect ratio' },
                                      ...r.ars.map((a) => ({
                                        v: a,
                                        label: a,
                                        on: a === r.ar,
                                      })),
                                    ],
                                    (v) => onEdit?.(choice, j, { ar: v }),
                                  )
                                }
                              >
                                {r.ar}
                                <Icon name="chev-d" className="i chev" />
                              </button>
                            )}
                            {[
                              r.format,
                              pn.rigging !== 'off' && RIG_LABEL[pn.rigging],
                              usesText(pn, r),
                              flowText(o, pn, j),
                            ]
                              .filter(Boolean)
                              .map((t) => (
                                <small key={t}>{t}</small>
                              ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
              </ul>
            )}
          </div>
        ))}
      </div>
      {stuck && rows[choice].length > 1 && (
        <p className="lv-plan-stuck">{stuck}</p>
      )}
      <div className="lv-plan-f">
        <button
          type="button"
          className="btn"
          disabled={busy || !keep.length || open >= 0}
          data-tip={
            open >= 0 ? why : 'Add them to the canvas without generating'
          }
          onClick={() => onConfirm(choice, keep, false, refs)}
        >
          <Icon name="plus" />
          {addText || `Add ${keep.length === 1 ? 'node' : 'nodes'}`}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !keep.length || !!why}
          data-tip={why || undefined}
          aria-busy={busy || undefined}
          onClick={() => onConfirm(choice, keep, true, refs)}
        >
          <Icon name="play" />
          Generate {keep.length}
          <span className="node-cost lv-price">{priceText(total, least)}</span>
        </button>
      </div>
      {typeof note === 'function' ? note(total) : note}
    </>
  );
}

/** Where a page's picture comes from, in a few words. */
const picSource = (x) =>
  x.kind === 'empty'
    ? 'Empty spot'
    : x.kind === 'asset'
      ? 'Library image'
      : x.kind === 'data'
        ? 'Inline picture'
        : 'Linked picture';

/** A page's pictures, read from its HTML: make new ones (an empty spot gets
    one, a picture made here runs its image node again) or pick one from the
    library. Nothing reruns the page: it takes the pictures as a new
    version. `info.filling` lists pictures still being made. */
function PageImagesSec({ n, page, info, editable, act, cost }) {
  const [imgs, setImgs] = useState(null);
  const [links, setLinks] = useState(() => new Map());
  useEffect(() => {
    let on = true;
    setImgs(null);
    pageText(page).then(
      (html) => {
        if (!on) return;
        const list = pageImages(html);
        // A page made from a folder finds its pictures through its <base>.
        const base = /<base\b[^>]*\bhref\s*=\s*"(https?:[^"]+)"/i.exec(
          html,
        )?.[1];
        for (const x of list)
          if (x.kind === 'external')
            try {
              // A React app's <img src={…}> has no address to show.
              x.shown = /^\{/.test(x.src)
                ? null
                : new URL(x.src, base || location.href).href;
            } catch {
              x.shown = null;
            }
        setImgs(list);
        const ids = list.filter((x) => x.asset).map((x) => x.asset);
        if (ids.length)
          assetLinks(page.workspace_id, ids).then((m) => on && setLinks(m));
      },
      () => on && setImgs([]),
    );
    return () => {
      on = false;
    };
  }, [page]);
  if (!imgs?.length) return null;
  const busy = info.filling || [];
  const working = busy.length > 0 || info.writing;
  const empty = imgs.filter((x) => x.kind === 'empty').map((x) => x.index);
  const all = empty.length ? empty : imgs.map((x) => x.index);
  return (
    <Sec title="Pictures" aside={imgs.length}>
      <p className="ps-p">
        Make new pictures for the page or pick them from the library. The page
        takes them as a new version, without running again.
      </p>
      {editable && (
        <button
          type="button"
          className="btn btn-sm lv-pics-all"
          disabled={working}
          data-tip={
            all.length > 1
              ? 'Claude Sonnet 5.5 writes the prompts; the first picture sets the look for the rest'
              : undefined
          }
          onClick={() => act('fillPage', n.id, all)}
        >
          <Icon name="spark" />
          {empty.length
            ? `Fill ${empty.length} empty ${empty.length === 1 ? 'spot' : 'spots'}`
            : `Make all ${imgs.length} again`}
          {cost != null && (
            <span className="node-cost lv-price">
              ~{fmtCost(cost * all.length)}
            </span>
          )}
        </button>
      )}
      {working && (
        <div className="lv-pics-note">
          <span className="spin" />
          <span>
            {info.writing
              ? 'Writing prompts…'
              : `Making ${busy.length} ${busy.length === 1 ? 'picture' : 'pictures'}. The page updates when they’re done.`}
          </span>
          {busy.length > 0 && editable && (
            <button
              type="button"
              className="btn btn-sm btn-plain"
              onClick={() => act('unfill', n.id)}
            >
              Stop
            </button>
          )}
        </div>
      )}
      <ul className="lv-pics">
        {imgs.map((x) => {
          const src =
            x.kind === 'asset'
              ? links.get(x.asset)
              : x.kind === 'empty'
                ? null
                : x.kind === 'external'
                  ? x.shown
                  : x.src;
          return (
            <li key={x.index} className="lv-pic">
              <span className={'lv-pic-t' + (src ? '' : ' none')}>
                {src ? <img src={src} alt="" /> : <Icon name="image" />}
                {busy.includes(x.index) && <span className="spin" />}
              </span>
              <span className="mt" data-tip={x.alt || undefined}>
                <b>{x.alt || undefined || `Picture ${x.index + 1}`}</b>
                <small>{picSource(x)}</small>
              </span>
              {editable && (
                <span className="lv-pic-a">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={
                      x.kind === 'empty' ? 'Make a picture' : 'Make again'
                    }
                    data-tip={
                      (x.kind === 'empty' ? 'Make a picture' : 'Make again') +
                      (cost != null ? ` · ~${fmtCost(cost)}` : '')
                    }
                    disabled={working}
                    onClick={() => act('fillPage', n.id, [x.index])}
                  >
                    <Icon name="spark" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Pick from the library"
                    data-tip="Pick from the library"
                    disabled={working}
                    onClick={(e) =>
                      act('pickImage', n.id, x.index, e.currentTarget)
                    }
                  >
                    <Icon name="grid" />
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Sec>
  );
}

/** Picks a picture for a page's picture `index`: one of the library's
    images. `onPick` gets the src to put in the page, and the library image
    when it's one. Without a page it picks from the library alone, for
    `label`, with an upload first when there's `onUpload` (which resolves
    to the uploaded image); with `kinds`, of either kind, a tab each
    (pictures or videos: a video edit's scene). It opens below `rect`
    from its left edge, or from its right (`align`, a page's picture). */
export function LibraryPicker({
  page,
  index,
  label,
  rect,
  anchor,
  assets,
  onPick,
  onUpload,
  onClose,
  // What it picks: pictures, or videos.
  kind: first = 'image',
  kinds = null,
  align = page ? 'right' : 'left',
  // Its heading, when it's not for something `label` names.
  title = null,
}) {
  const ref = useRef(null),
    file = useRef(null);
  const [kind, setKind] = useState(first);
  const [pos, setPos] = useState(null);
  const [q, setQ] = useState('');
  // How many of the library show, 60 more at a time.
  const [shown, setShown] = useState(60);
  const [spot, setSpot] = useState(null);
  const [uploading, setUploading] = useState(false);
  const upload = async (f) => {
    if (!(kinds || [kind]).some((k) => f?.type.startsWith(`${k}/`))) return;
    setUploading(true);
    const a = await onUpload(f).catch(() => null);
    setUploading(false);
    // Signed links come with the library's next load: until then the file
    // itself shows.
    if (a)
      onPick(`facet:asset/${a.id}`, {
        ...a,
        thumb: a.thumb || a.url || (await showUrl(f)),
      });
  };
  useEffect(() => {
    if (!page) return;
    let on = true;
    pageText(page).then(
      (html) => on && setSpot(pageImages(html)[index] || null),
      () => {},
    );
    return () => {
      on = false;
    };
  }, [page, index]);
  useLayoutEffect(() => {
    const el = ref.current;
    const w = el.offsetWidth,
      h = el.offsetHeight;
    // A page's picture opens from the inspector's right edge; a review's
    // image from its left.
    const left = Math.max(
      8,
      Math.min(
        align === 'right' ? rect.right - w : rect.left,
        innerWidth - w - 8,
      ),
    );
    // Above the canvas's toolbar at the bottom.
    const below = innerHeight - rect.bottom - 80;
    setPos(
      below >= h || below >= rect.top
        ? { left, top: rect.bottom + 8, maxHeight: Math.max(below, 240) }
        : {
            left,
            bottom: innerHeight - rect.top + 8,
            maxHeight: rect.top - 16,
          },
    );
  }, [rect, align]);
  useFollow(ref, anchor, rect, align, pos?.bottom != null ? 'top' : 'bottom');
  useEffect(() => {
    const away = (e) => !ref.current?.contains(e.target) && onClose();
    const key = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [onClose]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (text) => words.every((w) => text.toLowerCase().includes(w));
  const mine = (assets || [])
    .filter(
      (a) =>
        a.kind === kind &&
        !a.archived &&
        a.url &&
        hit(`${a.name || ''} ${a.prompt || ''}`),
    )
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const list = mine.slice(0, shown).map((a) => ({
    key: a.id,
    thumb: a.thumb || a.url,
    title: a.name,
    src: `facet:asset/${a.id}`,
    asset: a,
  }));
  return (
    <div
      ref={ref}
      className="lv-pop lv-picker"
      role="dialog"
      aria-label={kind === 'video' ? 'Pick a video' : 'Pick a picture'}
      style={pos || { visibility: 'hidden' }}
    >
      <div className="lv-picker-h">
        {kinds?.length > 1 && !page ? (
          <div className="seg lv-seg" role="tablist" aria-label="Show">
            {kinds.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
              >
                {k === 'video' ? 'Videos' : 'Pictures'}
              </button>
            ))}
          </div>
        ) : (
          <b className="lv-picker-t">
            {title
              ? title
              : kind === 'video'
                ? label
                  ? `Your video for ${label}`
                  : 'Your video'
                : label
                  ? `Your image for ${label}`
                  : 'Your image'}
          </b>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label="Close"
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
      </div>
      {kinds?.length > 1 && !page && label && (
        <p className="lv-picker-spot">
          For: <b>{label}</b>
        </p>
      )}
      {spot?.alt && (
        <p className="lv-picker-spot">
          For: <b>{spot.alt}</b>
        </p>
      )}
      <input
        className="input"
        value={q}
        placeholder={
          kind === 'video' ? 'Search your videos' : 'Search your images'
        }
        aria-label="Search"
        onChange={(e) => setQ(e.target.value)}
      />
      {onUpload && (
        <input
          ref={file}
          type="file"
          hidden
          accept={(kinds || [kind])
            .map((k) =>
              k === 'video'
                ? 'video/mp4,video/quicktime,video/webm'
                : 'image/png,image/jpeg,image/webp',
            )
            .join(',')}
          onChange={(e) => {
            const f = e.target.files[0];
            e.target.value = '';
            upload(f);
          }}
        />
      )}
      <div
        className="lv-picker-grid"
        onDragOver={(e) => {
          if (!onUpload || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          if (!onUpload) return;
          e.preventDefault();
          e.stopPropagation();
          upload(e.dataTransfer.files[0]);
        }}
      >
        {onUpload && (
          <button
            type="button"
            className="lv-picker-tile lv-picker-up"
            disabled={uploading}
            onClick={() => file.current.click()}
          >
            {uploading ? <span className="spin" /> : <Icon name="upload" />}
            <span>{uploading ? 'Uploading' : 'Upload'}</span>
          </button>
        )}
        {list.length
          ? [
              ...list.map((x) => (
                <button
                  key={x.key}
                  type="button"
                  className="lv-picker-tile"
                  data-tip={x.title}
                  aria-label={`Use ${x.title}`}
                  onClick={() => onPick(x.src, x.asset, x)}
                >
                  {/* A video without its poster yet shows its first frame. */}
                  {kind === 'video' && !x.asset?.thumb ? (
                    <video
                      src={x.asset?.small || x.asset?.url}
                      muted
                      playsInline
                      preload="metadata"
                    />
                  ) : (
                    <img src={x.thumb} alt="" loading="lazy" />
                  )}
                </button>
              )),
              mine.length > shown && (
                <button
                  key="more"
                  type="button"
                  className="lv-picker-tile lv-picker-up"
                  onClick={() => setShown(shown + 60)}
                >
                  <Icon name="plus" />
                  <span>Show more</span>
                </button>
              ),
            ]
          : (!onUpload || words.length > 0) && (
              <span className="lv-picker-empty">
                {words.length
                  ? 'Nothing matches.'
                  : kind === 'video'
                    ? 'No videos yet.'
                    : 'No images yet.'}
              </span>
            )}
      </div>
    </div>
  );
}

function MediumSeg({ value, set, auto }) {
  return (
    <div
      className={'seg lv-seg' + (auto ? ' lv-seg-auto' : '')}
      role="group"
      aria-label="Generate as"
    >
      {auto && (
        <button
          type="button"
          aria-pressed={value === 'auto'}
          data-tip="Claude Sonnet 5.5 plans the nodes"
          onClick={() => set('auto')}
        >
          <Icon name="spark" style={{ color: AUTO.color }} />
          {AUTO.label}
        </button>
      )}
      {OUTPUTS.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={value === m}
          onClick={() => set(m)}
        >
          <span className={`dot c${KN[m]}`} />
          {KLABEL[m]}
        </button>
      ))}
    </div>
  );
}

/** A 3D model's motions as the prototype's clip list, with Rig (until it has
    a skeleton) and Animate. `tripoRigged` or `meshyRigged`: that provider
    rigged it, so animating with it skips the rig (Meshy's, when it did). */
function AnimationSec({ n, asset, editable, act, tripoRigged, meshyRigged }) {
  const glb = useGlbInfo(asset);
  if (!asset || !glb) return null;
  const current = glb.clips.length ? pickClip(glb.clips, n.c.clip) : null;
  const cost = (model, s) => (
    <span className="node-cost lv-price">{fmtCost(creditsFor(model, s))}</span>
  );
  return (
    <>
      <Sec
        title="Animation"
        aside={
          glb.clips.length
            ? `${glb.clips.length} clip${glb.clips.length > 1 ? 's' : ''}`
            : ''
        }
      >
        {glb.clips.length ? (
          <div className="clips">
            {glb.clips.map((c) => (
              <button
                key={c}
                type="button"
                className={'clip' + (c === current ? ' on' : '')}
                disabled={!editable}
                onClick={() => act('patch', n.id, { clip: c })}
              >
                <span className="clip-ic">
                  <Icon name={clipIcon(c)} />
                </span>
                <span className="clip-t">
                  <b>{clipLabel(c)}</b>
                  <small>{clipCat(c)}</small>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="ps-p">
            {glb.rigged
              ? 'This model has a skeleton but no motions yet.'
              : 'Rig a character to give it a skeleton, then animate it with idle, walk, sit, run and more.'}
          </p>
        )}
        {editable && glb.rigged && !tripoRigged && !meshyRigged && (
          <p className="ps-p lv-bad">
            It has its own skeleton. Tripo can only add motions to a rig it
            made, so Animate rigs it again first
            {glb.clips.length
              ? '; the motions already in it still play here'
              : ''}
            .
          </p>
        )}
        {editable && (
          <div className="ps-row">
            {!glb.rigged && (
              <button
                type="button"
                className="btn"
                onClick={() => act('rig', n.id, asset)}
              >
                <Icon name="body" />
                Rig
                {cost(RIG_MODEL)}
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => act('animate', n.id, asset)}
            >
              <Icon name="steps" />
              Animate
              {meshyRigged
                ? cost(MESHY_ANIM, { rigged: true })
                : cost(ANIM_MODEL, { rigged: tripoRigged })}
            </button>
          </div>
        )}
      </Sec>
      {/* Tripo's tools: each a node wired from this one, waiting for Generate. */}
      {editable && (
        <Sec title="3D tools">
          <div className="ps-row lv-model-tools">
            {MODEL_TOOLS.map((m) => (
              <button
                key={m.id}
                type="button"
                className="btn"
                onClick={() => act('tool', n.id, asset, m.post)}
              >
                <Icon name={POST_ICON[m.post]} />
                {m.label}
                {cost(m, {})}
              </button>
            ))}
            <button
              type="button"
              className="btn"
              onClick={() => act('agentStep', n.id, asset)}
            >
              <Icon name={POST_ICON.agent} />
              3D agent
            </button>
          </div>
        </Sec>
      )}
    </>
  );
}

export function Props({
  nodes,
  edges,
  selNodes,
  selEdge,
  byId,
  info,
  // A run by id, for the time and cost of the result shown.
  runOf = () => null,
  // What a code node, and the site it's part of, cost in all.
  costOf = () => null,
  // The page picked on each React app's node, by node.
  pages: pageSel = {},
  // The Website node selected (siteHosts.js), whose picked page is
  // `selNodes[0]`: its pages, to pick one or open it in Design.
  site = null,
  inputsOf,
  editable,
  capabilities,
  look,
  setLook,
  act,
  runAll,
  select,
  duplicate,
  remove,
  align,
  fromSelection,
  // Its annotations (CanvasAnnotations.jsx), and the one picked.
  annotations,
  annotation,
  // What it has cost (CanvasCost.jsx), with nothing selected.
  cost,
  // Who made a node and changed it last, by id: { stamp } (nodeHistory.js
  // stampOf), or null where nobody keeps it yet.
  stampFor = () => null,
}) {
  const [medium, setMedium] = useState('image');
  // A calculator's line count as its sheet shows it ({ id, count }).
  const [calcLive, setCalcLive] = useState(null);
  // Links to nodes in a document, as on the canvas.
  const docLink = useContext(MarkdownLinks);
  // A single node's History: who made it and changed it, its versions.
  const one = selNodes.length === 1 ? selNodes[0] : null;
  const known = one && stampFor(one.id);
  const who = known && (
    <NodeWho stamp={known.stamp} onHistory={() => act('history', one.id)} />
  );
  const foot = editable && (
    <div className="ps-foot">
      <div className="ps-row">
        <button type="button" className="btn" onClick={duplicate}>
          <Icon name="dup" />
          Duplicate
        </button>
        <button type="button" className="btn" onClick={remove}>
          <Icon name="trash" />
          Delete
        </button>
      </div>
    </div>
  );
  const ioRow = (o, s) => (
    <button
      key={o.id}
      type="button"
      className="io"
      onClick={() => select(o.id)}
    >
      <span
        style={{ color: NCOL[visualKind(o, info.get(o.id))], display: 'flex' }}
      >
        <Icon name={NICON[visualKind(o, info.get(o.id))]} />
      </span>
      <span className="t">{o.name}</span>
      {s && <span className="s">{s}</span>}
    </button>
  );
  if (selEdge) {
    const a = byId.get(selEdge.from),
      b = byId.get(selEdge.to);
    const what =
      a?.kind === 'text'
        ? 'text becomes part of the prompt for'
        : a?.kind === 'doc'
          ? 'document text is added as reference notes for'
          : 'output is used as a reference for';
    return (
      <>
        <section className="ps ps-top">
          <div className="ps-title">
            <span className="tic">
              <Icon name="link" />
            </span>
            <div>
              <b>Link</b>
              <small>
                {a?.name} → {b?.name}
              </small>
            </div>
          </div>
        </section>
        <Sec title="What flows">
          <p className="ps-p">
            The {what} <b>{b?.name}</b>.
          </p>
        </Sec>
        {editable && (
          <div className="ps-foot">
            <button type="button" className="btn" onClick={remove}>
              <Icon name="trash" />
              Delete link
            </button>
          </div>
        )}
      </>
    );
  }

  if (selNodes.length > 1) {
    const gens = selNodes.filter((n) => GEN.includes(n.kind));
    const sources = selNodes.filter((n) =>
      ['text', 'doc', 'asset', ...FEEDS].includes(n.kind),
    );
    // What can go in a video edit: videos, pictures, sounds, words.
    const clips = selNodes.filter(
      (n) => n.kind === 'movie' || videoItem(n, info.get(n.id)),
    );
    const toVideo = editable && clips.length > 0 && (
      <button
        type="button"
        className="btn lv-to-video"
        data-tip="Videos and pictures play one after another as scenes; sounds go under them, words over them"
        onClick={(e) =>
          act(
            'toVideo',
            selNodes.map((n) => n.id),
            e.currentTarget,
          )
        }
      >
        <Icon name="clapper" />
        Add to video editor
        <span className="node-cost">
          {' '}
          · {clips.filter((n) => n.kind !== 'movie').length}
        </span>
      </button>
    );
    return (
      <>
        <section className="ps ps-top">
          <div className="ps-title">
            <span className="tic">
              <Icon name="layers" />
            </span>
            <div>
              <b>{selNodes.length} nodes</b>
              <small>
                {['text', 'doc', 'asset', ...GEN]
                  .map((t) => {
                    const c = selNodes.filter((n) => n.kind === t).length;
                    return c
                      ? `${c} ${t === 'asset' ? 'reference' : NLABEL[t].toLowerCase()}`
                      : '';
                  })
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </div>
          </div>
        </section>
        {editable && sources.length > 0 && (
          <Sec
            title="Generate from selection"
            aside={sources.length + ' inputs'}
          >
            <p className="ps-p">
              Wires every prompt, document and reference into one new node. You
              can also drag from any selected node’s dot.
            </p>
            <MediumSeg value={medium} set={setMedium} />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => fromSelection(medium)}
            >
              <Icon name="play" />
              {GEN_VERB[medium]}
            </button>
            {toVideo}
          </Sec>
        )}
        {toVideo && !(editable && sources.length > 0) && (
          <Sec title="Video">
            <p className="ps-p">
              Videos and pictures play one after another as scenes; sounds go
              under them, words over them.
            </p>
            {toVideo}
          </Sec>
        )}
        {editable && (
          <Sec title="Align">
            <div className="al-grid">
              {[
                ['al-l', 'l', 'Align left'],
                ['al-c', 'c', 'Align horizontal centres'],
                ['al-r', 'r', 'Align right'],
                ['al-t', 't', 'Align top'],
                ['al-m', 'm', 'Align vertical centres'],
                ['al-b', 'b', 'Align bottom'],
              ].map(([i, k, t]) => (
                <button
                  key={k}
                  type="button"
                  className="icon-btn"
                  data-tip={t}
                  aria-label={t}
                  onClick={() => align(k)}
                >
                  <Icon name={i} />
                </button>
              ))}
            </div>
            <div
              className="al-grid"
              style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}
            >
              <button
                type="button"
                className="btn btn-sm"
                disabled={selNodes.length < 3}
                onClick={() => align('dh')}
              >
                <Icon name="dist-h" />
                Distribute across
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={selNodes.length < 3}
                onClick={() => align('dv')}
              >
                <Icon name="dist-v" />
                Distribute down
              </button>
            </div>
          </Sec>
        )}
        <Sec title="Nodes">
          <div className="io-list">{selNodes.map((n) => ioRow(n))}</div>
        </Sec>
        {editable && (
          <div className="ps-foot">
            {gens.length > 0 && (
              <button
                type="button"
                className="btn"
                onClick={(e) => runAll(e.currentTarget, gens)}
              >
                <Icon name="play" />
                Run selected nodes
                <span className="node-cost"> · {gens.length}</span>
                {/* What they come to (runAll asks with the same). */}
                {(() => {
                  const todo = gens.filter(
                    (n) =>
                      info.get(n.id)?.status !== 'gen' &&
                      !info.get(n.id)?.issue,
                  );
                  const total = todo.reduce(
                    (t, n) =>
                      t +
                      creditsFor(
                        info.get(n.id)?.model,
                        info.get(n.id)?.settings,
                      ),
                    0,
                  );
                  const least = todo.reduce(
                    (t, n) =>
                      t +
                      creditRange(
                        info.get(n.id)?.model,
                        info.get(n.id)?.settings,
                      ).min,
                    0,
                  );
                  return total > 0 ? (
                    <span className="node-cost lv-price">
                      {fmtRange(least, total)}
                    </span>
                  ) : null;
                })()}
              </button>
            )}
            <div className="ps-row">
              <button type="button" className="btn" onClick={duplicate}>
                <Icon name="dup" />
                Duplicate
              </button>
              <button type="button" className="btn" onClick={remove}>
                <Icon name="trash" />
                Delete
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (selNodes.length === 1) {
    const n = selNodes[0],
      i = info.get(n.id) || {};
    const outs = edges
      .filter((e) => e.from === n.id)
      .map((e) => byId.get(e.to));
    const vk = visualKind(n, i);

    if (n.kind === 'text') {
      const m = i.medium || 'image',
        refs = inputsOf(n.id);
      return (
        <>
          <Sec title="Prompt">
            <PromptField
              key={n.id}
              className="ps-ta"
              rows={6}
              max={INSPECTOR_FIELD_H}
              fade
              label="Prompt"
              value={n.c.text}
              onPreview={(text) => act('previewText', n.id, 'text', text)}
              version={n.version}
              editable={editable}
              save={(text, base) => act('text', n.id, 'text', text, base)}
              mentions={(t, q) => act('mentions', n.id, t, q)}
              onMention={(it) => act('mention', n.id, it)}
            />
            <div className="ps-sub">
              {wc(n.c.text)} words · {(n.c.text || '').length} characters
            </div>
          </Sec>
          {editable && (
            <Sec title="Generate">
              <MediumSeg
                value={m}
                auto={i.canPlan}
                set={(v) => act('patch', n.id, { medium: v })}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={!wc(n.c.text) || i.planning}
                onClick={(e) => act('quick', n.id, e.currentTarget)}
              >
                {i.planning ? <span className="spin" /> : <Icon name="play" />}
                {i.planning ? 'Planning' : GEN_VERB[m]}
                {i.quickCost != null && (
                  <span className="node-cost lv-price">
                    {priceText(i.quickCost, i.quickLeast)}
                  </span>
                )}
              </button>
            </Sec>
          )}
          <Sec title="Details">
            <dl className="kv"></dl>
          </Sec>
          <Sec title="References" aside={refs.length || ''}>
            {refs.length ? (
              <div className="io-list">
                {refs.map((o) =>
                  ioRow(
                    o,
                    o.kind === 'doc'
                      ? docExt(o.c)
                      : o.kind === 'asset'
                        ? info.get(o.id)?.asset?.kind
                        : KLABEL[o.kind],
                  ),
                )}
              </div>
            ) : (
              <p className="ps-p">
                Drag from the dot on the right of an image, video or document
                into the dot on the left of this prompt. They go into whatever
                it makes.
              </p>
            )}
          </Sec>
          <Sec title="Feeds" aside={outs.length || ''}>
            {outs.length ? (
              <div className="io-list">
                {outs.map((o) => ioRow(o, info.get(o.id)?.model?.name))}
              </div>
            ) : (
              <p className="ps-p">
                Press Generate, or drag from the dot on the right into an image,
                video, 3D or code node.
              </p>
            )}
          </Sec>
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );
    }

    if (n.kind === 'doc')
      return (
        <>
          {/* A web address: which of the two it is (webNodes.js). */}
          {isCloneDoc(n.c) && (
            <Sec title="Clone" aside={siteName(n.c.url)}>
              <p className="ps-sub">
                A copy of this page kept in Fil, as it was when it came in.
                Changes here never reach the site.
              </p>
              {editable && i.page && (
                <DesignAction onClick={() => act('design', n.id, i.page)} />
              )}
            </Sec>
          )}
          {/* A PDF it keeps: its first page, every page in the full view. */}
          {i.pdf && (
            <Sec
              title="PDF"
              aside={
                n.c.pages > 0
                  ? `${n.c.pages.toLocaleString()} ${n.c.pages === 1 ? 'page' : 'pages'}`
                  : ''
              }
            >
              <div
                className="ps-prev lv-pdf-prev"
                onDoubleClick={() => act('full', i.pdf)}
              >
                <Media asset={i.pdf} />
                <FullButton onClick={() => act('full', i.pdf)} />
              </div>
              <DownloadLink asset={i.pdf} />
            </Sec>
          )}
          {/* A table: its header row, and copies of it to take elsewhere. */}
          {isTableDoc(n.c) ? (
            <TableFacts n={n} editable={editable} act={act} Sec={Sec} />
          ) : /* A calculator: its sheet, to type in here too. */
          isCalcDoc(n.c) ? (
            <Sec
              title="Calculator"
              aside={
                calcLive?.id === n.id ? calcLive.count : calcLines(n.c.text)
              }
            >
              <CalcSheet
                key={n.id}
                text={n.c.text || ''}
                version={n.version}
                onPreview={(text) => act('previewText', n.id, 'text', text)}
                editable={editable && !isLongDoc(n.c)}
                partial={isLongDoc(n.c)}
                save={(text, base) => act('text', n.id, 'text', text, base)}
                label={n.name}
                onText={(text) => {
                  const count = calcLines(text);
                  setCalcLive((cur) =>
                    cur?.id === n.id && cur.count === count
                      ? cur
                      : { id: n.id, count },
                  );
                }}
              />
              <div className="ps-row lv-doc-acts">
                <button
                  type="button"
                  className="btn"
                  onClick={() => act('fullDoc', n.id, true)}
                >
                  <Icon name="expand" />
                  {editable ? 'Open full screen' : 'View full size'}
                </button>
              </div>
              <p className="ps-sub">
                Connected nodes read each line with its answer.
              </p>
            </Sec>
          ) : /* A Markdown document reads as it does on the canvas, to edit
              there or to ask Claude to rewrite or add to. */
          isMarkdownDoc(n, i) ? (
            <>
              <Sec
                title={isSkillDoc(n.c) ? 'Skill' : 'Document'}
                aside={`${docWords(n.c).toLocaleString()} words`}
              >
                <div
                  className="lv-doc lv-doc-md lv-doc-full"
                  // Full screen, as on the canvas.
                  onDoubleClick={(e) =>
                    !e.target.closest('a,button,input') &&
                    act('fullDoc', n.id, false, {
                      point: docPoint(e),
                      pic: docPic(e),
                    })
                  }
                >
                  <Markdown
                    text={n.c.text}
                    link={docLink}
                    web
                    onTask={
                      editable && isEditableDoc(n.c)
                        ? (i, on) => act('docTask', n.id, i, on)
                        : null
                    }
                  />
                </div>
                {editable && isEditableDoc(n.c) && (
                  <div className="ps-row lv-doc-acts">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => act('editDoc', n.id)}
                    >
                      <Icon name="pencil" />
                      Edit
                    </button>
                  </div>
                )}
              </Sec>
              {editable && <DocAsk key={n.id} n={n} act={act} />}
            </>
          ) : (
            <Sec
              title={isTextDoc(n, i) ? 'Text' : 'Extracted text'}
              aside={`${docWords(n.c).toLocaleString()} words`}
            >
              {n.c.text || isTextDoc(n, i) ? (
                <>
                  <div
                    className="lv-doc lv-doc-full"
                    onDoubleClick={(e) =>
                      isTextDoc(n, i) &&
                      act('fullDoc', n.id, true, { offset: plainOffset(e) })
                    }
                  >
                    <p>{n.c.text}</p>
                  </div>
                  {editable && isTextDoc(n, i) && isEditableDoc(n.c) && (
                    <div className="ps-row lv-doc-acts">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => act('editDoc', n.id)}
                      >
                        <Icon name="pencil" />
                        Edit
                      </button>
                    </div>
                  )}
                  <p className="ps-sub">
                    Connected nodes add this text to their prompt as reference
                    notes, trimmed to fit the model’s prompt limit.
                  </p>
                </>
              ) : (
                <p className="ps-p">
                  This PDF has no text to read, only pictures (a scan, or slides
                  saved as pictures), so it adds nothing to prompts.
                </p>
              )}
            </Sec>
          )}
          <Sec title="Details">
            <dl className="kv"></dl>
          </Sec>
          <Sec title="Feeds" aside={outs.length || ''}>
            {outs.length ? (
              <div className="io-list">{outs.map((o) => ioRow(o))}</div>
            ) : (
              <p className="ps-p">
                Drag from the dot on the right into a node.
              </p>
            )}
          </Sec>
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );

    if (n.kind === 'clips')
      return (
        <>
          <Sec title="Clips">
            <ClipsFacts n={n} />
          </Sec>
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );
    if (n.kind === 'drive')
      return (
        <>
          <Sec title="Drive">
            <DriveFacts n={n} />
          </Sec>
          <Sec title="Details">
            <dl className="kv"></dl>
          </Sec>
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );
    if (n.kind === 'draw')
      return (
        <>
          <Sec title="Drawing">
            <DrawFacts
              n={n}
              editable={editable}
              onDraw={() => act('draw', n.id, true)}
            />
          </Sec>
          <Sec title="Details">
            <dl className="kv"></dl>
          </Sec>
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );

    if (n.kind === 'movie') {
      const mv = i.movie || { scenes: [] };
      const ins = inputsOf(n.id);
      return (
        <>
          <Sec title="Video edit">
            <div
              className="tile lv-movie ps-prev"
              style={{ aspectRatio: (mv.ratio || '16:9').replace(':', ' / ') }}
            >
              {i.out ? (
                <Media asset={i.out} controls />
              ) : mv.scenes.length ? (
                <MovieCover
                  edit={mv.edit}
                  assets={mv.start}
                  first={mv.scenes[0]}
                />
              ) : (
                <span className="lv-movie-empty">
                  <Icon name="clapper" />
                  {!mv.loading && 'Empty'}
                </span>
              )}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => act('openVideo', n.id)}
            >
              <Icon name="clapper" />
              {editable ? 'Open video editor' : 'Open'}
            </button>
            {editable && mv.clips > 0 && (
              <button
                type="button"
                className="btn lv-movie-export"
                disabled={!!(exportOf(n.c) && !exportOf(n.c).error)}
                data-tip="Made in your browser at 1080p, nothing spent, and kept on this node"
                onClick={() => act('exportVideo', n.id, 1080)}
              >
                {exportOf(n.c) && !exportOf(n.c).error ? (
                  <span className="spin" />
                ) : (
                  <Icon name="download" />
                )}
                {i.progress
                  ? `Exporting · ${Math.round(i.progress.pct * 100)}%`
                  : exportOf(n.c) && !exportOf(n.c).error
                    ? 'Export queued'
                    : i.out
                      ? 'Export again'
                      : 'Export MP4'}
              </button>
            )}
            {exportOf(n.c)?.error && (
              <p className="ps-p lv-bad">
                The last export failed: {exportOf(n.c).error}
              </p>
            )}
            <dl className="kv">
              <dt>Length</dt>
              <dd>{editLength(mv.length || 0)}</dd>
              <dt>Clips</dt>
              <dd>{mv.clips}</dd>
              <dt>Shape</dt>
              <dd>{mv.ratio || '16:9'}</dd>
              {i.out && <FileRows asset={i.out} />}
            </dl>
            {i.out ? (
              <div className="ps-links">
                <DownloadLink asset={i.out} />
              </div>
            ) : (
              <p className="ps-p">
                Export it from the editor to keep the video here.
              </p>
            )}
          </Sec>
          <Sec title="From" aside={ins.length || ''}>
            {ins.length ? (
              <div className="io-list">{ins.map((o) => ioRow(o))}</div>
            ) : (
              <p className="ps-p">
                Select videos, pictures or sounds on the canvas, then Add to
                video editor.
              </p>
            )}
          </Sec>
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );
    }

    if (n.kind === 'asset' && recOf(n.c) && (!i.asset || i.asset.archived))
      return (
        <>
          <RecSec
            n={n}
            i={i}
            nodes={nodes}
            editable={editable}
            eyes={false}
            act={act}
            select={select}
            Sec={Sec}
          />
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );
    if (n.kind === 'asset')
      return (
        <>
          <RecSec
            n={n}
            i={i}
            nodes={nodes}
            editable={editable}
            eyes={false}
            act={act}
            select={select}
            Sec={Sec}
          />
          <Sec title={KLABEL[vk]}>
            {i.asset ? (
              <>
                <NaturalFrame
                  asset={i.asset}
                  onReveal={
                    i.asset.kind === 'image'
                      ? () => act('reveal', n.id)
                      : undefined
                  }
                  className={'ps-prev' + (vk === '3d' ? ' lv-obj' : '')}
                  style={
                    vk === 'code' || vk === 'audio'
                      ? { aspectRatio: ratioOf(vk) }
                      : undefined
                  }
                >
                  <Media
                    asset={i.asset}
                    controls
                    interactive
                    onPage={(href) => act('page', href, i.asset)}
                  />
                  <FullButton onClick={() => act('fullOn', n.id, i.asset)} />
                </NaturalFrame>
                {/* The same as a generated image's; varying it or taking
                    inspiration from it makes a new image node from it. */}
                {editable && i.asset.kind === 'image' && (
                  <ImageActions
                    asset={i.asset}
                    onEdit={(tool) => act('edit', n.id, i.asset, tool)}
                    onDesign={
                      designable(i.asset)
                        ? () => act('design', n.id, i.asset)
                        : undefined
                    }
                    onUpscale={(v) => act(v, n.id, i.asset)}
                    onCutout={() => act('cutout', n.id, i.asset)}
                    onVary={() => act('derive', n.id, 'vary')}
                    onInspire={() => act('derive', n.id, 'inspire')}
                    onVideo={(e) => act('toVideo', [n.id], e?.currentTarget)}
                    onSplit={() => act('splitGear', n.id, i.asset)}
                  />
                )}
                {editable &&
                  (i.asset.kind === 'video' || i.asset.kind === 'audio') && (
                    <div className="lv-hero-acts">
                      <VideoAction
                        onClick={(e) => act('toVideo', [n.id], e.currentTarget)}
                      />
                    </div>
                  )}
                {editable && i.asset.kind === 'code' && designable(i.asset) && (
                  <div className="lv-hero-acts">
                    <DesignAction
                      data={isDataAsset(i.asset)}
                      onClick={() => act('design', n.id, i.asset)}
                    />
                  </div>
                )}
                <dl className="kv">
                  <dt>Name</dt>
                  <dd>{i.asset.name}</dd>
                  <dt>Model</dt>
                  <dd>{modelName(i.asset)}</dd>
                  <FileRows asset={i.asset} />
                </dl>
                <div className="ps-links">
                  <CopyImageLink asset={i.asset} />
                  <DownloadLink asset={i.asset} />
                  <a
                    className="ps-link"
                    href={'#' + i.asset.kind}
                    onClick={(e) => {
                      e.preventDefault();
                      act('openAsset', i.asset);
                    }}
                  >
                    <Icon name="grid" />
                    Open in Library
                  </a>
                </div>
              </>
            ) : (
              <p className="ps-p">This file is no longer in the library.</p>
            )}
          </Sec>
          {vk === '3d' && (
            <AnimationSec
              n={n}
              asset={i.asset}
              editable={editable}
              act={act}
              tripoRigged={i.tripoRigged}
              meshyRigged={i.meshyRigged}
            />
          )}
          <Sec title="Feeds" aside={outs.length || ''}>
            {outs.length ? (
              <div className="io-list">{outs.map((o) => ioRow(o))}</div>
            ) : (
              <p className="ps-p">
                {vk === 'code'
                  ? 'Drag from the dot on the right into a code node to revise this page.'
                  : vk === 'audio'
                    ? 'Drag from the dot on the right into an audio node or a prompt to keep this sound beside the versions made from it. No model hears it.'
                    : 'Drag from the dot on the right into an image, video, 3D or code node to use it as a reference.'}
              </p>
            )}
          </Sec>
          <NoteSec n={n} editable={editable} act={act} />
          {who}
          {foot}
        </>
      );

    // image, video, 3D and code nodes
    const m = i.model,
      st = i.settings || {};
    const shown =
      n.kind === '3d'
        ? [i.picked || i.upload].filter(Boolean)
        : i.outs?.length
          ? i.outs
          : i.upload
            ? [i.upload]
            : [];
    const inputs = inputsOf(n.id);
    // What it reads: its inputs, and the references wired into its prompts.
    const feeds = [
      ...new Map(
        inputs
          .flatMap((x) => [x, ...(x.kind === 'text' ? inputsOf(x.id) : [])])
          .map((x) => [x.id, x]),
      ).values(),
    ];
    // Documents wired in that are pages (one pasted from the web, an HTML
    // file): they go as pages, listed with the documents.
    const pageDocs = feeds.filter(
      (x) =>
        x.kind === 'doc' && x.c.pageId && !i.docs?.some((d) => d.id === x.id),
    );
    // The inspector is for detail and editing: the picked result at full
    // size, what can be done with it, its details, then the settings.
    const out = i.picked || shown[0];
    // A React app: the page picked on its node, which the preview shows
    // and Design and the full view open on.
    const isApp = n.kind === 'code' && n.c.format === 'react';
    const route =
      isApp && pageSel[n.id] ? '#' + routePath(pageSel[n.id]) : undefined;
    // The "Inspire from" preset, for an image node with image references:
    // offered beside a result's Variations, not before there is a result.
    const inspirable = editable && n.kind === 'image' && i.images.length > 0;
    const inspireNow = () => act('text', n.id, 'prompt', INSPIRE_PROMPT);
    // Details are the result shown's: the run that made it, and once it's
    // done, what it took and what it cost, in place of the price of a run.
    // A new run going meanwhile shows on the node and on Generate; before
    // there's a result, Details follow the run that's going.
    const run = out?.storage_path ? runOf(jobOf(out)) : null;
    // A page or a React app: every run it was billed for, added up, and
    // its site's, in place of the one run behind the file shown (which, for
    // a site, is the save that split off its parts and cost nothing).
    const total = n.kind === 'code' ? costOf(n.id) : null;
    const spent = total
      ? {
          main: `${fmtCost(total.credits)}`,
          sub: total.runs > 1 ? `${total.runs} runs` : spentOf(run)?.sub,
        }
      : spentOf(run);
    const live = out ? ACTIVE.includes(run?.status) : i.status === 'gen';
    const since = out ? run?.created_at : i.since;
    // The effort it ran at; before a result, the one the next run takes.
    const effort = out ? run?.usage?.effort : m?.effort && st.effort;
    const status = live
      ? i.label
      : out
        ? i.outs.length
          ? 'Generated'
          : 'GLB uploaded'
        : i.status === 'failed'
          ? jobLabel(i.job)
          : 'Not generated yet';
    const details = (
      <Sec title="Details">
        <dl className="kv">
          <dt>Status</dt>
          <dd>{status}</dd>
          {m && (
            <>
              <dt>Model</dt>
              <dd>{out?.model ? modelName(out) : m.name}</dd>
            </>
          )}
          {effort && (
            <>
              <dt>Effort</dt>
              <dd>{fmtRes(effort)}</dd>
            </>
          )}
          {n.kind === 'code' ? (
            <CodeFileRows
              asset={out}
              format={isApp ? 'React app' : undefined}
            />
          ) : (
            <FileRows asset={out} format={isApp ? 'React app' : undefined} />
          )}
          {live
            ? since && (
                <>
                  <dt>Elapsed</dt>
                  <dd>
                    <Elapsed since={since} />
                  </dd>
                </>
              )
            : took(run, out) >= 1 && (
                <>
                  <dt>Time</dt>
                  <dd>{clock(took(run, out))}</dd>
                </>
              )}
          {spent && (
            <>
              <dt>{total?.site ? 'This page cost' : 'Cost'}</dt>
              <dd className="lv-cost-dd">
                {spent.main}
                {spent.sub && <small>{spent.sub}</small>}
              </dd>
            </>
          )}
          {total?.site && (
            <>
              <dt>Whole site cost</dt>
              <dd className="lv-cost-dd">
                {fmtCost(total.site.credits)}
                <small>{total.site.pages} pages</small>
              </dd>
            </>
          )}
          <dt>Runs</dt>
          <dd>{n.c.runs}</dd>
          {m && !spent && (
            <>
              <dt>Cost per run</dt>
              <dd>{priceText(creditRange(m, st))}</dd>
            </>
          )}
        </dl>
        {i.status === 'failed' && i.job?.error && (
          <p className="ps-p lv-bad">{i.job.error}</p>
        )}
      </Sec>
    );
    return (
      <>
        {out && (
          <section className="ps lv-hero">
            <NaturalFrame
              asset={out}
              onReveal={
                out.kind === 'image' ? () => act('reveal', n.id) : undefined
              }
              className={
                'tile' +
                (out.kind === 'video' ? ' lv-vid' : '') +
                (out.kind === '3d' ? ' obj' : '')
              }
              style={{
                aspectRatio:
                  out.mime_type === SYSTEM_MIME
                    ? SYSTEM_RATIO
                    : isPlanAsset(out)
                      ? out.mime_type === KANBAN_MIME
                        ? '4 / 3'
                        : out.mime_type === DECK_MIME
                          ? '16 / 9'
                          : '1 / 1'
                      : isPostAsset(out)
                        ? '4 / 5'
                        : ['3d', 'code', 'audio'].includes(out.kind)
                          ? ratioOf(out.kind)
                          : undefined,
              }}
            >
              {out.mime_type === SYSTEM_MIME ? (
                <SystemCard asset={out} pageText={pageText} />
              ) : isDataAsset(out) ? (
                // As its tile shows it, cells being typed in and all.
                <LiveData node={n.id} asset={out} />
              ) : i.dataFeeds?.length && out.kind === 'code' ? (
                <SitePage feeds={i.dataFeeds} asset={out} route={route} />
              ) : (
                <Media
                  asset={out}
                  controls={out.kind === 'video' || out.kind === 'audio'}
                  interactive={out.kind !== 'code'}
                  route={route}
                />
              )}
              {isApp && <PageBadge asset={out} page={pageSel[n.id]} />}
              <MadeBy asset={out} />
              <FullButton
                onClick={() => act('fullOn', n.id, out, shown, route)}
              />
            </NaturalFrame>
            {editable && out.kind === 'image' && (
              <ImageActions
                asset={out}
                onEdit={(tool) => act('edit', n.id, out, tool)}
                onDesign={
                  designable(out) ? () => act('design', n.id, out) : undefined
                }
                onUpscale={(v) => act(v, n.id, out)}
                onCutout={() => act('cutout', n.id, out)}
                onVary={
                  m?.n
                    ? (e) => act('varyMenu', n.id, e.currentTarget)
                    : undefined
                }
                onInspire={inspirable ? inspireNow : undefined}
                onSkill={() => act('skill', n.id)}
                onVideo={(e) => act('toVideo', [n.id], e?.currentTarget)}
                onSplit={() => act('splitGear', n.id, out)}
              />
            )}
            {/* Any other result can be turned into a skill too; a skill
                itself can't. */}
            {editable &&
              out.kind !== 'image' &&
              out.mime_type !== 'text/markdown' && (
                <div className="lv-hero-acts">
                  {designable(out) && (
                    <DesignAction
                      data={isDataAsset(out)}
                      onClick={() => act('design', n.id, out, route)}
                    />
                  )}
                  {/* A Three.js scene: the model it draws, in the 3D editor. */}
                  {n.kind === 'code' &&
                    (i.settings?.format || n.c.format) === 'three' &&
                    act('canOpen3d') && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => act('open3d', n.id, out)}
                      >
                        <Icon name="cube" />
                        Edit in 3D
                      </button>
                    )}
                  {/* HTML slides, made no more: Slides from them, a node
                      wired from this one that waits for Generate. */}
                  {n.kind === 'code' &&
                    (i.settings?.format || n.c.format) === 'slides' && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => act('makeSlides', n.id)}
                      >
                        <Icon name="slides" />
                        Make Slides
                      </button>
                    )}
                  {/* A site's data and design system aren't flows of their own,
                      nor is a calendar or a task list. */}
                  {!isDataAsset(out) &&
                    out.mime_type !== SYSTEM_MIME &&
                    !isPlanAsset(out) && (
                      <SkillAction onClick={() => act('skill', n.id)} />
                    )}
                  {/* A Seedance draft: the same take at 1080p. */}
                  {out.kind === 'video' && run?.usage?.draft && (
                    <FinalAction
                      asset={out}
                      run={run}
                      onClick={() => act('makeFinal', n.id, out, run)}
                    />
                  )}
                  {(out.kind === 'video' || out.kind === 'audio') && (
                    <VideoAction
                      onClick={(e) => act('toVideo', [n.id], e.currentTarget)}
                    />
                  )}
                </div>
              )}
            {/* The file first, then where it lives. */}
            <div className="ps-links">
              <CopyImageLink asset={out} />
              <CopyTextLink asset={out} />
              {isApp ? (
                <button
                  type="button"
                  className="ps-link"
                  data-tip="A Vite project, as a zip: npm install, then npm run dev"
                  onClick={(e) => act('download', out, e.currentTarget, n.id)}
                >
                  <Icon name="download" />
                  Download project
                </button>
              ) : (
                <DownloadLink asset={out} />
              )}
              {n.kind !== 'code' &&
                n.kind !== 'audio' &&
                out?.kind !== 'file' && (
                  <a
                    className="ps-link"
                    href={'#' + n.kind}
                    onClick={(e) => {
                      e.preventDefault();
                      act('openAsset', out);
                    }}
                  >
                    <Icon name="grid" />
                    Open in {KLABEL[n.kind]}
                  </a>
                )}
              {/* One of several: it alone goes, the node keeps the rest. */}
              {editable && n.kind !== '3d' && shown.length > 1 && (
                <button
                  type="button"
                  className="ps-link"
                  data-key="⌫"
                  onClick={() => act('trashVariant', n.id, out.id)}
                >
                  <Icon name="trash" />
                  Delete this image
                </button>
              )}
            </div>
          </section>
        )}
        {site && (
          <SitePagesSec
            site={site}
            onPick={(id) => act('pickSite', site.frame.id, id)}
            onDesign={
              editable ? (p) => p.asset && act('design', p.id, p.asset) : null
            }
          />
        )}
        {isApp && out && (
          <AppPagesSec
            asset={out}
            page={pageSel[n.id]}
            onPick={(path) => act('pickPage', n.id, path)}
            onDesign={
              editable
                ? (path) => act('design', n.id, out, '#' + routePath(path))
                : null
            }
          />
        )}
        {/* An edit's result, with what was asked for: the marked copy of
            its zones and each change. */}
        {out && (n.c.edit || n.c.editOf) && (
          <Sec title="Asked for">
            <AskedFor prompt={out.prompt || n.c.prompt} marked={i.marked} />
          </Sec>
        )}
        {out && details}
        <Sec
          title="Inputs"
          aside={inputs.length ? `${inputs.length} connected` : ''}
        >
          {i.texts && (
            <button
              type="button"
              className="ps-quote"
              onClick={() => select(inputs.find((x) => x.kind === 'text').id)}
            >
              <Icon name="type" />
              <span>{i.texts}</span>
            </button>
          )}
          {(i.images.length > 0 ||
            i.videos.length > 0 ||
            i.models?.length > 0 ||
            i.codes.length > pageDocs.length) && (
            <div className="ps-refs">
              {feeds
                .filter((x) => x.kind !== 'text' && x.kind !== 'doc')
                .map((x) => {
                  const xi = info.get(x.id);
                  const a =
                    x.kind === 'asset'
                      ? xi?.asset
                      : x.kind === 'draw'
                        ? xi?.sent
                        : xi?.picked || xi?.outs?.[0] || xi?.upload;
                  return a ? (
                    <button
                      key={x.id}
                      type="button"
                      onClick={() => select(x.id)}
                    >
                      {a.kind === 'video' ? (
                        <video
                          src={a.small || a.url}
                          muted
                          preload="metadata"
                        />
                      ) : a.kind === 'code' ||
                        a.kind === '3d' ||
                        a.kind === 'audio' ? (
                        <span className="lv-ref-page">
                          <Icon
                            name={
                              a.kind === '3d'
                                ? 'cube'
                                : a.kind === 'audio'
                                  ? 'music'
                                  : 'terminal'
                            }
                          />
                        </span>
                      ) : (
                        <img src={a.thumb || a.url} alt="" />
                      )}
                      <span>{x.name}</span>
                    </button>
                  ) : null;
                })}
              <small>
                {n.kind === 'video' &&
                !m?.audioPrompt &&
                i.images.length === 1 &&
                !i.videos.length
                  ? m?.avatar
                    ? i.audios?.length
                      ? 'Who speaks and what they say'
                      : 'Who speaks'
                    : 'Start frame'
                  : m?.post
                    ? TOOL_WORDS[m.post]?.input ||
                      (m.post === 'rig'
                        ? 'Character to rig'
                        : 'Character to animate')
                    : n.kind === '3d'
                      ? 'Source image'
                      : i.codes.length > pageDocs.length
                        ? i.settings?.material
                          ? 'References and pages to make it from'
                          : 'References and pages to revise'
                        : 'References'}
              </small>
            </div>
          )}
          {(i.docs.length > 0 || pageDocs.length > 0) && (
            <div className="io-list">
              {feeds
                .filter((x) => x.kind === 'doc')
                .map((x) => ioRow(x, docExt(x.c)))}
            </div>
          )}
          {i.issue && <p className="ps-p lv-bad">{i.issue}</p>}
          {/* Read here and edited on the node. The rigger works from Tripo's
              preset motions, not a prompt. */}
          {(!m?.post || m.words) && n.c.prompt && (
            <PromptField
              key={n.id}
              className="ps-ta"
              rows={3}
              max={INSPECTOR_FIELD_H}
              fade
              copy
              label="Direction"
              value={n.c.prompt}
              version={n.version}
              editable={false}
            />
          )}
          {!inputs.length && (
            <p className="ps-sub">
              Connect prompts, documents and references by dragging into the dot
              on the left of this node.
            </p>
          )}
        </Sec>
        {n.kind === 'code' && i.picked && (
          <PageImagesSec
            n={n}
            page={i.picked}
            info={i}
            editable={editable}
            act={act}
            cost={(() => {
              // Each picture on the image model new ones start on.
              const pm =
                startModelFor('image', {
                  ready: (m) => !unavailable(m, capabilities),
                }) || firstModel('image', capabilities);
              return pm ? creditsFor(pm, settingsFor(pm, { n: 1 })) : null;
            })()}
          />
        )}
        {n.kind === '3d' && i.status !== 'gen' && (
          <AnimationSec
            n={n}
            asset={i.picked || i.upload}
            editable={editable}
            act={act}
            tripoRigged={i.tripoRigged}
            meshyRigged={i.meshyRigged}
          />
        )}
        {!out && details}
        <NoteSec n={n} editable={editable} act={act} />
        {who}
        {editable && (
          <div className="ps-foot">
            {/* More runs of a finished node start from the node itself. */}
            {i.status !== 'done' && (
              <button
                type="button"
                className="btn btn-primary"
                // Under review, it runs from the review on the node.
                disabled={i.status === 'gen' || !!i.review}
                onClick={() => run(n.id)}
              >
                {i.status === 'gen' ? (
                  <span className="spin" />
                ) : (
                  <Icon name={i.plans ? 'spark' : 'play'} />
                )}
                {i.status === 'gen' ? i.label : i.plans ? 'Plan' : 'Generate'}
              </button>
            )}
            {n.kind === '3d' && (
              <button
                type="button"
                className="btn"
                onClick={() => act('uploadGlb', n.id)}
              >
                <Icon name="upload" />
                {shown.length ? 'Replace with a GLB' : 'Upload a GLB instead'}
              </button>
            )}
            <div className="ps-row">
              {/* A Website node: a copy of the page shown; Delete takes the
                  whole website. */}
              <button
                type="button"
                className="btn"
                onClick={duplicate}
                data-tip={
                  site
                    ? `A copy of ${(site.pages.find((p) => p.id === n.id) || site.pages[0]).name}, a page of this site`
                    : undefined
                }
              >
                <Icon name="dup" />
                Duplicate
              </button>
              <button
                type="button"
                className="btn"
                onClick={remove}
                data-tip={
                  site
                    ? `Deletes ${site.name}: ${sitePartsWords(
                        site.pages.length,
                        site.parts.map((p) => p.node.c.format),
                      )}`
                    : undefined
                }
              >
                <Icon name="trash" />
                Delete
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (annotation) return annotation;
  // Nothing selected: how the canvas looks, its annotations, what it has cost
  // and shortcuts. Its name and Run are already in the header.
  return (
    <>
      {setLook && <CanvasLook look={look} set={setLook} />}
      {annotations}
      {cost}
      <ShortcutsSec />
    </>
  );
}

const capital = (v) => v[0].toUpperCase() + v.slice(1);

/** A canvas's background, links and snapping (canvasSettings.js). */
function CanvasLook({ look, set }) {
  return (
    <Sec title="Canvas">
      <div className="ps-lab">Background</div>
      <OptGrid
        list={BACKGROUNDS}
        value={look.bg}
        set={(bg) => set({ bg })}
        format={capital}
        cols={3}
      />
      <div className="ps-lab">Color</div>
      <div className="opt-grid lv-tints" role="group" aria-label="Color">
        {[null, ...Object.keys(TINTS)].map((k) => (
          <button
            key={k || 'none'}
            type="button"
            className="opt"
            aria-pressed={look.color === k}
            aria-label={k ? capital(k) : 'Default'}
            data-tip={k ? capital(k) : 'Default'}
            onClick={() => set({ color: k })}
          >
            <span
              className="lv-tint"
              style={k ? { '--tint': TINTS[k] } : undefined}
            />
          </button>
        ))}
      </div>
      <div className="ps-lab">Links</div>
      <OptGrid
        list={LINK_STYLES}
        value={look.links}
        set={(links) => set({ links })}
        format={capital}
        cols={3}
      />
      <div className="ps-lab">Snap to grid</div>
      <OptGrid
        list={['on', 'off']}
        value={look.snap ? 'on' : 'off'}
        set={(v) => set({ snap: v === 'on' })}
        format={capital}
        cols={2}
      />
    </Sec>
  );
}

/* The keys in Design, for the list ? opens (ShortcutList.jsx): a page's, an
   SVG's or a React app's, as DesignEditor's and ReactEditor's own keys take
   them. Each row is [what it does, ...keys]. */

const PAGE_TOOLS = [
  ['Select', 'V'],
  ['Hand', 'H'],
  ['Frame', 'F'],
  ['Text', 'T'],
  ['Image', 'I'],
  ['Rectangle', 'R'],
  ['Ellipse', 'O'],
  ['Line', 'L'],
];

const SVG_TOOLS = [
  ['Select', 'V'],
  ['Hand', 'H'],
  ['Rectangle', 'R'],
  ['Ellipse', 'O'],
  ['Line', 'L'],
  ['Pen', 'P'],
  ['Text', 'T'],
];

const ZOOMS = [
  ['Zoom in, out', '⌘+', '⌘−'],
  ['Zoom to 100%', '⌘0'],
  ['Zoom to fit', '⇧1'],
  ['Zoom to selection', '⇧2'],
];

const THIS_LIST = ['This list', '?'];

const reactGroups = ({ find }) => [
  {
    title: 'View',
    rows: [
      ['Pan, while held', 'Space'],
      ...ZOOMS,
      ['Motion timeline', '⇧T'],
      ...(find ? [['Find and replace', '⌘F']] : []),
      ['Search and commands', '⌘K'],
      THIS_LIST,
    ],
  },
  {
    title: 'Edit',
    rows: [
      ['Select the parent', 'Esc'],
      ['Swap with its neighbour', '↑', '↓'],
      ['Move back, forward', '⌘[', '⌘]'],
      ['Duplicate', '⌘D'],
      ['Delete', '⌫'],
      ['Undo, redo', '⌘Z', '⇧⌘Z'],
      ['Save a version', '⌘S'],
    ],
  },
];

/** The list's groups, [{ title, rows }], for a file of `kind` ('html', 'svg'
    or 'react'): `find` when it has Find and replace, `site` when it has other
    pages to go to. */
export function shortcutGroups({
  kind = 'html',
  find = false,
  site = false,
} = {}) {
  if (kind === 'react') return reactGroups({ find });
  const page = kind !== 'svg';
  return [
    {
      title: 'Tools',
      rows: page ? PAGE_TOOLS : SVG_TOOLS,
    },
    {
      title: 'View',
      rows: [
        ...(page ? [['Play', 'P']] : []),
        ['Pan, while held', 'Space'],
        ...ZOOMS,
        ...(page
          ? [
              ['Motion timeline', '⇧T'],
              ['Rulers', '⇧R'],
              ['Layout grid', '⌃G'],
            ]
          : []),
        ...(find ? [['Find and replace', '⌘F']] : []),
        ['Search and commands', '⌘K'],
        ...(site ? [['Next, previous page', 'PgDn', 'PgUp']] : []),
        THIS_LIST,
      ],
    },
    {
      title: 'Select',
      rows: [
        ['Add to the selection', '⇧', 'Click'],
        ['The deepest layer', '⌘', 'Click'],
        ['Type, or go inside', '↵'],
        ['Select the parent', '⇧↵'],
        ['Next, previous layer', 'Tab', '⇧Tab'],
        ['The layer and those beside it', '⌘A'],
        ['Back to Select, then up', 'Esc'],
        ['Measure, while held', '⌥'],
      ],
    },
    {
      title: 'Edit',
      rows: [
        ['Move 1 px, or swap', 'Arrows'],
        ['Move 10 px', '⇧', 'Arrows'],
        ['Delete', '⌫'],
        ['Copy, cut, paste', '⌘C', '⌘X', '⌘V'],
        ['Duplicate', '⌘D'],
        ['Copy, paste style', '⌥⌘C', '⌥⌘V'],
        [page ? 'Wrap in a frame, ungroup' : 'Group, ungroup', '⌘G', '⇧⌘G'],
        ['Move forward, back', '⌘]', '⌘['],
        ['Hide, lock', '⇧⌘H', '⇧⌘L'],
        ...(page ? [['Create component, detach', '⌥⌘K', '⌥⌘B']] : []),
        ['Undo, redo', '⌘Z', '⇧⌘Z'],
        ['Save a version', '⌘S'],
      ],
    },
  ];
}

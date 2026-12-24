import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BREAKPOINTS,
  SHEET_PARTS,
  BREAKPOINT_DEFAULTS,
  breakpointsOf,
  cleanBreakpoints,
  setBreakpointWidths,
  breakpointWidths,
  withBreakpoints,
  parseSheet,
  buildSheet,
  activeBreakpoints,
  breakpointAt,
} from '../../src/backend/design/cssValues.js';
import { withMotion, motionScript } from '../../src/backend/motion.js';

const PAGE = `<!doctype html>
<html><head><title>Lumen</title>
<style>.grid{display:grid}@media (max-width: 1199px){.grid{grid-template-columns:1fr 1fr}}@media (min-width: 810px) and (max-width: 1199px){.hero{padding:40px}}@media (max-width: 809px){.grid{grid-template-columns:1fr}}@media (max-width: 600px){.x{y:1}}</style>
<style data-fil-design>
@media (min-width: 1200px) {
  .fd-1 { font-size: 96px !important; }
}
@media (max-width: 1199px) {
  .fd-1 { font-size: 56px !important; }
}
@media (max-width: 809px) {
  .fd-1 { font-size: 40px !important; }
}
</style>
</head><body><h1 class="fd-1" style="max-width: 809px" data-fil-appear="fade">Roasted fresh</h1></body></html>
`;
const T = { tablet: 1023, phone: 767 };

test('a page says its widths in its head; the defaults where it doesn’t', () => {
  assert.deepEqual(breakpointsOf(PAGE), BREAKPOINT_DEFAULTS);
  assert.deepEqual(
    breakpointsOf(
      '<html><head><meta name="fil:breakpoints" content="tablet 1023, phone 767"></head></html>',
    ),
    T,
  );
  assert.deepEqual(breakpointsOf('tablet 900, phone 400'), {
    tablet: 900,
    phone: 400,
  });
  assert.deepEqual(breakpointsOf('tablet 500, phone 450'), BREAKPOINT_DEFAULTS);
  assert.equal(
    cleanBreakpoints({ tablet: 900, phone: 850 }).error,
    'Tablet needs to go at least 100 px wider than Phone.',
  );
  assert.equal(
    cleanBreakpoints({ tablet: 1200, phone: 200 }).error,
    'Phone goes up to between 320 and 1000 px.',
  );
  assert.equal(
    cleanBreakpoints({ tablet: 1800, phone: 767 }).error,
    'Tablet goes up to 1600 px at most.',
  );
});

test('new widths move every media query at the old ones, the Design tab’s and the page’s own, and come back exactly', () => {
  const moved = withBreakpoints(PAGE, BREAKPOINT_DEFAULTS, T);
  assert.match(
    moved,
    /<head>\n<meta name="fil:breakpoints" content="tablet 1023, phone 767"><title>/,
  );
  assert.match(moved, /@media \(max-width: 1023px\)\{\.grid/);
  assert.match(
    moved,
    /@media \(min-width: 768px\) and \(max-width: 1023px\)\{\.hero/,
  );
  assert.match(moved, /@media \(max-width: 767px\)\{\.grid/);
  assert.match(moved, /@media \(max-width: 600px\)/);
  assert.match(moved, /style="max-width: 809px"/);
  assert.match(moved, /@media \(min-width: 1024px\) \{\n  \.fd-1/);
  assert.deepEqual(breakpointsOf(moved), T);
  assert.equal(withBreakpoints(moved, T, BREAKPOINT_DEFAULTS), PAGE);
  const a = withBreakpoints(PAGE, BREAKPOINT_DEFAULTS, {
    tablet: 1199,
    phone: 809,
  });
  assert.equal(a, PAGE);
});

test('the Design tab works at the open page’s widths: its frames and its stylesheet', () => {
  try {
    setBreakpointWidths(T);
    assert.deepEqual(breakpointWidths(), T);
    assert.deepEqual(
      BREAKPOINTS.map((b) => [b.id, b.w, b.max]),
      [
        ['base', 1440, undefined],
        ['tablet', 810, 1023],
        ['phone', 390, 767],
      ],
    );
    assert.deepEqual(
      SHEET_PARTS.map((p) => [p.id, p.px]),
      [
        ['wide', 1024],
        ['tablet', 1023],
        ['phone', 767],
      ],
    );
    assert.deepEqual(activeBreakpoints(900), ['base', 'tablet']);
    assert.equal(breakpointAt(780), 'tablet');
    const css = parseSheet(
      withBreakpoints(PAGE, BREAKPOINT_DEFAULTS, T).match(
        /<style data-fil-design>([\s\S]*?)<\/style>/,
      )[1],
    );
    assert.deepEqual(
      [css.wide['fd-1'], css.tablet['fd-1'], css.phone['fd-1']],
      [
        { 'font-size': '96px' },
        { 'font-size': '56px' },
        { 'font-size': '40px' },
      ],
    );
    assert.match(
      buildSheet(css),
      /@media \(max-width: 767px\) \{\n  \.fd-1 \{ font-size: 40px !important; \}/,
    );
    setBreakpointWidths({ tablet: 1100, phone: 900 });
    assert.equal(BREAKPOINTS[1].w, 901);
  } finally {
    setBreakpointWidths(BREAKPOINT_DEFAULTS);
  }
  assert.deepEqual(
    SHEET_PARTS.map((p) => p.px),
    [1200, 1199, 809],
  );
});

test('motion plays at each page’s own widths', () => {
  assert.match(withMotion(PAGE), /"tablet":1199,"phone":809/);
  assert.match(
    withMotion(withBreakpoints(PAGE, BREAKPOINT_DEFAULTS, T)),
    /"tablet":1023,"phone":767/,
  );
  assert.match(
    motionScript({ still: true, widths: T }),
    /\{"tablet":1023,"phone":767\}\);<\/script>$/,
  );
});

test('a site can add Large (from its width up) and Small phone (up to its width): frames, the cascade and its meta', () => {
  try {
    assert.deepEqual(
      breakpointsOf(
        '<meta name="fil:breakpoints" content="tablet 1199, phone 809, large 1600, small 389">',
      ),
      { tablet: 1199, phone: 809, large: 1600, small: 389 },
    );
    assert.match(
      cleanBreakpoints({ tablet: 1199, phone: 809, large: 1300 }).error,
      /Large starts at least 200 px past Tablet \(1400 px\)/,
    );
    assert.match(
      cleanBreakpoints({ tablet: 1199, phone: 809, small: 790 }).error,
      /Small phone goes up to between 280 and 759/,
    );
    setBreakpointWidths({ tablet: 1199, phone: 809, large: 1600, small: 389 });
    assert.deepEqual(
      BREAKPOINTS.map((b) => [b.id, b.w, b.max ?? null, b.min ?? null]),
      [
        ['base', 1440, null, null],
        ['large', 1920, null, 1600],
        ['tablet', 810, 1199, null],
        ['phone', 390, 809, null],
        ['small', 360, 389, null],
      ],
    );
    assert.deepEqual(
      SHEET_PARTS.map((p) => `${p.id} ${p.media} ${p.px}`),
      [
        'wide min-width 1200',
        'large min-width 1600',
        'tablet max-width 1199',
        'phone max-width 809',
        'small max-width 389',
      ],
    );
    assert.deepEqual(activeBreakpoints(1920), ['base', 'large']);
    assert.deepEqual(activeBreakpoints(1440), ['base']);
    assert.equal(breakpointAt(360), 'small');
    assert.equal(breakpointAt(390), 'phone');
    assert.deepEqual(breakpointWidths(), {
      tablet: 1199,
      phone: 809,
      large: 1600,
      small: 389,
    });
    const sheet = buildSheet({
      large: { 'fd-a': { 'max-width': '1280px' } },
      small: { 'fd-a': { 'font-size': '30px' } },
      phone: { 'fd-a': { 'font-size': '36px' } },
    });
    assert.ok(
      sheet.indexOf('(min-width: 1600px)') <
        sheet.indexOf('(max-width: 809px)') &&
        sheet.indexOf('(max-width: 809px)') <
          sheet.indexOf('(max-width: 389px)'),
    );
    assert.deepEqual(parseSheet(sheet).small, {
      'fd-a': { 'font-size': '30px' },
    });
    setBreakpointWidths({ tablet: 1199, phone: 809 });
    assert.deepEqual(
      BREAKPOINTS.map((b) => b.id),
      ['base', 'tablet', 'phone'],
    );
  } finally {
    setBreakpointWidths(BREAKPOINT_DEFAULTS);
  }
});

test('moving Large and Small phone moves their queries; taking one away takes its Design tab changes, not the page’s own CSS', () => {
  const from = { tablet: 1199, phone: 809, large: 1600, small: 389 };
  const page = `<!doctype html><html><head><title>x</title><style>@media (min-width: 1600px) { .own { gap: 40px } }</style><style data-fil-design>
@media (min-width: 1600px) {
  .fd-a { max-width: 1280px !important; }
}
@media (max-width: 389px) {
  .fd-a { font-size: 30px !important; }
}
</style></head><body></body></html>`;
  const moved = withBreakpoints(page, from, {
    ...from,
    large: 1800,
    small: 360,
  });
  assert.match(
    moved,
    /<meta name="fil:breakpoints" content="tablet 1199, phone 809, large 1800, small 360">/,
  );
  assert.equal((moved.match(/\(min-width: 1800px\)/g) || []).length, 2);
  assert.match(moved, /\(max-width: 360px\)/);
  const gone = withBreakpoints(page, from, {
    tablet: 1199,
    phone: 809,
    small: 389,
  });
  assert.match(
    gone,
    /<style>@media \(min-width: 1600px\) \{ \.own \{ gap: 40px \} \}<\/style>/,
  );
  assert.doesNotMatch(gone.split('data-fil-design')[1], /min-width: 1600px/);
  assert.match(gone, /\(max-width: 389px\)/);
  assert.match(gone, /content="tablet 1199, phone 809, small 389"/);
});

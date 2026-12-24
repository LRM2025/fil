/* Calculations: a sheet of plain lines worked out as they're typed, as
   Soulver does, each line's answer beside it. A calculator node is a
   document node (`calc: true` on its content) whose text is the sheet.

   What a line can say:
   - Numbers and words together: "Flights to Tokyo $1,240" is $1,240;
     words that aren't sums are passed over. 1,200, 3.5, 1.2k, 5M, $2B,
     2 million.
   - + − × ÷ ^ and their words (plus, minus, times, divided by, mod), "x"
     and "at" or "@" between numbers ("5 nights at $180"), brackets.
   - Percentages: 20% of $80, $80 + 20%, $80 − 20%, 20% off $80, 5% on
     $200, 30 as a % of 120, $30 is 20% of what.
   - Units and their conversions: 5 km in miles, 1 h 30 min, 72 °F to °C,
     $25/h × 40 h, 60 km/h × 2 h, 500 GB in TB, 3 cups in ml.
   - Money in 30-odd currencies ($, €, £, ¥, S$, SGD…), converted at the
     day's European Central Bank rates when the sheet is given them.
   - Dates and times: today + 3 weeks, days until Dec 25, Mar 1 − today,
     3pm + 90 min, 2 days ago, next friday.
   - Names: "rent = $1,200" names a value later lines use (rent × 12),
     names of more than one word too; line1 or line 1, prev, and sum,
     total or average of the lines above it, up to a blank line or a
     heading.
   - "# A heading", "// a comment", "Label: …" (the label passed over),
     and "quoted words", which are passed over too.

   Plain functions, for the browser and the server alike. */

/** Whether document node content `c` is a calculator sheet. */
export const isCalcDoc = (c) => c?.calc === true;
export const CALC_NAME = 'Calculator';
// A sheet's text is held to a document's (docs.js TEXT_BYTES).

class CalcError extends Error {}
const fail = (m) => {
  throw new CalcError(m);
};

/* ---------- units ---------- */

// Each unit: what it's shown as (`sym`, and `one` for one of it), what it
// measures (`dims`), how many of the SI unit it is (`f`; a temperature's
// `off` too), the words it's written as anywhere (`words`, any case) and
// the short marks that only count right after a number (`short`, case as
// written: "5 m" is metres, "m" alone is just a letter).
const unit = (sym, dims, f, words = [], short = [], more = {}) => ({
  sym,
  dims,
  f,
  words,
  short,
  ...more,
});
const LEN = { L: 1 },
  MASS = { M: 1 },
  TIME = { T: 1 },
  DATA = { D: 1 },
  AREA = { L: 2 },
  VOL = { L: 3 },
  TEMP = { K: 1 },
  SPEED = { L: 1, T: -1 };
const UNITS = [
  unit('mm', LEN, 1e-3, [
    'millimeter',
    'millimeters',
    'millimetre',
    'millimetres',
    'mm',
  ]),
  unit('cm', LEN, 1e-2, [
    'centimeter',
    'centimeters',
    'centimetre',
    'centimetres',
    'cm',
  ]),
  unit('m', LEN, 1, ['meter', 'meters', 'metre', 'metres'], ['m']),
  unit('km', LEN, 1e3, [
    'kilometer',
    'kilometers',
    'kilometre',
    'kilometres',
    'km',
    'kms',
  ]),
  unit('in', LEN, 0.0254, ['inch', 'inches'], ['in', '"', '″']),
  unit('ft', LEN, 0.3048, ['foot', 'feet', 'ft'], ["'", '′']),
  unit('yd', LEN, 0.9144, ['yard', 'yards', 'yd', 'yds']),
  unit('mi', LEN, 1609.344, ['mile', 'miles', 'mi']),
  unit('nmi', LEN, 1852, ['nmi', 'nautical']),
  unit('mg', MASS, 1e-6, ['milligram', 'milligrams', 'mg']),
  unit('g', MASS, 1e-3, ['gram', 'grams', 'gramme', 'grammes'], ['g']),
  unit('kg', MASS, 1, ['kilogram', 'kilograms', 'kilo', 'kilos', 'kg', 'kgs']),
  unit('t', MASS, 1e3, ['tonne', 'tonnes', 'ton', 'tons']),
  unit('oz', MASS, 0.028349523125, ['ounce', 'ounces', 'oz']),
  unit('lb', MASS, 0.45359237, ['pound', 'pounds', 'lb', 'lbs']),
  unit('st', MASS, 6.35029318, ['stone', 'stones']),
  unit('ms', TIME, 1e-3, ['millisecond', 'milliseconds', 'ms']),
  unit('s', TIME, 1, ['second', 'seconds', 'sec', 'secs'], ['s']),
  unit('min', TIME, 60, ['minute', 'minutes', 'min', 'mins']),
  unit('h', TIME, 3600, ['hour', 'hours', 'hr', 'hrs'], ['h']),
  unit('days', TIME, 86400, ['day', 'days'], ['d'], { one: 'day' }),
  unit('weeks', TIME, 604800, ['week', 'weeks', 'wk', 'wks'], [], {
    one: 'week',
  }),
  unit('months', TIME, 2629746, ['month', 'months', 'mo', 'mos'], [], {
    one: 'month',
    cal: 1,
  }),
  unit('years', TIME, 31556952, ['year', 'years', 'yr', 'yrs'], [], {
    one: 'year',
    cal: 12,
  }),
  unit('bit', DATA, 0.125, ['bit', 'bits']),
  unit('B', DATA, 1, ['byte', 'bytes'], ['B']),
  unit('KB', DATA, 1e3, ['kilobyte', 'kilobytes', 'kb'], ['KB', 'kB']),
  unit('MB', DATA, 1e6, ['megabyte', 'megabytes', 'mb'], ['MB']),
  unit('GB', DATA, 1e9, ['gigabyte', 'gigabytes', 'gb'], ['GB']),
  unit('TB', DATA, 1e12, ['terabyte', 'terabytes', 'tb'], ['TB']),
  unit('PB', DATA, 1e15, ['petabyte', 'petabytes', 'pb']),
  unit('KiB', DATA, 1024, ['kib', 'kibibyte', 'kibibytes']),
  unit('MiB', DATA, 1024 ** 2, ['mib', 'mebibyte', 'mebibytes']),
  unit('GiB', DATA, 1024 ** 3, ['gib', 'gibibyte', 'gibibytes']),
  unit('TiB', DATA, 1024 ** 4, ['tib', 'tebibyte', 'tebibytes']),
  unit('m²', AREA, 1, ['m2', 'm²', 'sqm']),
  unit('cm²', AREA, 1e-4, ['cm2', 'cm²']),
  unit('km²', AREA, 1e6, ['km2', 'km²']),
  unit('ft²', AREA, 0.09290304, ['ft2', 'ft²', 'sqft']),
  unit('acres', AREA, 4046.8564224, ['acre', 'acres'], [], { one: 'acre' }),
  unit('ha', AREA, 1e4, ['hectare', 'hectares', 'ha']),
  unit('m³', VOL, 1, ['m3', 'm³']),
  unit(
    'ml',
    VOL,
    1e-6,
    ['milliliter', 'milliliters', 'millilitre', 'millilitres', 'ml'],
    ['mL'],
  ),
  unit('cl', VOL, 1e-5, [
    'centiliter',
    'centiliters',
    'centilitre',
    'centilitres',
    'cl',
  ]),
  unit('l', VOL, 1e-3, ['liter', 'liters', 'litre', 'litres'], ['l', 'L']),
  unit('gal', VOL, 3.785411784e-3, ['gallon', 'gallons', 'gal']),
  unit('qt', VOL, 9.46352946e-4, ['quart', 'quarts', 'qt']),
  unit('pt', VOL, 4.73176473e-4, ['pint', 'pints']),
  unit('cups', VOL, 2.365882365e-4, ['cup', 'cups'], [], { one: 'cup' }),
  unit('fl oz', VOL, 2.95735295625e-5, ['floz']),
  unit('tbsp', VOL, 1.478676478125e-5, ['tablespoon', 'tablespoons', 'tbsp']),
  unit('tsp', VOL, 4.92892159375e-6, ['teaspoon', 'teaspoons', 'tsp']),
  unit('°C', TEMP, 1, ['celsius', '°c', 'degc', '℃'], ['C'], { off: 273.15 }),
  unit('°F', TEMP, 5 / 9, ['fahrenheit', '°f', 'degf', '℉'], ['F'], {
    off: 459.67 * (5 / 9),
  }),
  unit('K', TEMP, 1, ['kelvin', 'kelvins'], [], { off: 0 }),
  unit('km/h', SPEED, 1 / 3.6, ['kph', 'kmh']),
  unit('mph', SPEED, 0.44704, ['mph']),
  unit('knots', SPEED, 1852 / 3600, ['knot', 'knots', 'kn'], [], {
    one: 'knot',
  }),
];
const WORD_UNIT = new Map();
const SHORT_UNIT = new Map();
for (const u of UNITS) {
  for (const w of u.words) WORD_UNIT.set(w, u);
  for (const s of u.short) SHORT_UNIT.set(s, u);
}
const DAY = WORD_UNIT.get('day'),
  HOUR = WORD_UNIT.get('hour'),
  MINUTE = WORD_UNIT.get('minute');

/* ---------- money ---------- */

// The currencies the European Central Bank sets a rate for each working
// day (against the euro), and what they're written as: the marks before
// or after an amount, and words. A three-letter code in capitals is that
// currency before or after an amount; a few read in small letters too.
const CURRENCIES = {
  USD: {
    sym: '$',
    marks: ['US$', '$'],
    words: ['usd', 'dollar', 'dollars', 'bucks'],
  },
  EUR: { sym: '€', marks: ['€'], words: ['eur', 'euro', 'euros'] },
  GBP: { sym: '£', marks: ['£'], words: ['gbp', 'quid', 'sterling'] },
  JPY: { sym: '¥', marks: ['¥', '円'], words: ['jpy', 'yen'] },
  CNY: {
    sym: 'CN¥',
    marks: ['CN¥', '元'],
    words: ['cny', 'rmb', 'yuan', 'renminbi'],
  },
  INR: { sym: '₹', marks: ['₹'], words: ['inr', 'rupee', 'rupees'] },
  KRW: { sym: '₩', marks: ['₩'], words: ['krw'] },
  SGD: { sym: 'S$', marks: ['S$'], words: ['sgd'] },
  AUD: { sym: 'A$', marks: ['AU$', 'A$'], words: ['aud'] },
  CAD: { sym: 'C$', marks: ['CA$', 'C$'], words: ['cad'] },
  HKD: { sym: 'HK$', marks: ['HK$'], words: ['hkd'] },
  NZD: { sym: 'NZ$', marks: ['NZ$'], words: ['nzd'] },
  MXN: { sym: 'MX$', marks: ['MX$'], words: ['mxn'] },
  BRL: { sym: 'R$', marks: ['R$'], words: ['brl', 'reais'] },
  CHF: { words: ['chf', 'franc', 'francs'] },
  THB: { sym: '฿', marks: ['฿'], words: ['thb', 'baht'] },
  PHP: { sym: '₱', marks: ['₱'], words: ['peso', 'pesos'] },
  TRY: { sym: '₺', marks: ['₺'], words: ['lira'] },
  ILS: { sym: '₪', marks: ['₪'], words: ['ils', 'shekel', 'shekels'] },
  MYR: { marks: ['RM'], words: ['myr', 'ringgit'] },
  IDR: { marks: ['Rp'], words: ['idr', 'rupiah'] },
  ZAR: { words: ['zar', 'rand'] },
  SEK: { words: ['sek'] },
  NOK: { words: ['nok'] },
  DKK: { words: ['dkk'] },
  PLN: { words: ['pln', 'zloty'] },
  CZK: { words: ['czk'] },
  HUF: { words: ['huf', 'forint'] },
  RON: { words: ['ron'] },
  BGN: { words: ['bgn'] },
  ISK: { words: [] },
};
const CUR_UNIT = new Map();
const CUR_WORD = new Map();
const CUR_MARKS = [];
for (const [code, c] of Object.entries(CURRENCIES)) {
  const u = unit(c.sym || code, { ['¤' + code]: 1 }, 1, [], [], {
    cur: code,
    prefix: !!c.sym,
  });
  CUR_UNIT.set(code, u);
  for (const w of c.words) CUR_WORD.set(w, u);
  for (const m of c.marks || []) CUR_MARKS.push([m, u]);
}
// Longest first, so S$ isn't read as $.
CUR_MARKS.sort((a, b) => b[0].length - a[0].length);
const isCur = (u) => !!u?.cur;

/* ---------- words ---------- */

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];
const MONTH_WORDS = new Map();
[
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
].forEach((m, i) => {
  MONTH_WORDS.set(m, i);
  MONTH_WORDS.set(MONTHS[i], i);
});
MONTH_WORDS.set('sept', 8);
const WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];
const WEEKDAY_WORDS = new Map();
WEEKDAYS.forEach((d, i) => {
  WEEKDAY_WORDS.set(d, i);
  WEEKDAY_WORDS.set(d.slice(0, 3), i);
});
WEEKDAY_WORDS.set('tues', 2);
WEEKDAY_WORDS.set('thurs', 4);
const SCALES = {
  thousand: 1e3,
  million: 1e6,
  mil: 1e6,
  mm: 1e6,
  billion: 1e9,
  bn: 1e9,
  trillion: 1e12,
  tn: 1e12,
  dozen: 12,
};
const FUNCS = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
  ceiling: Math.ceil,
  log: Math.log10,
  ln: Math.log,
  exp: Math.exp,
};
// What a few words do to the value after them.
const TIMES_WORDS = {
  half: 0.5,
  double: 2,
  twice: 2,
  triple: 3,
  quarter: 0.25,
};
const SUMS = {
  sum: 'sum',
  total: 'sum',
  subtotal: 'sum',
  average: 'avg',
  avg: 'avg',
  mean: 'avg',
};
const PREV = new Set(['prev', 'previous', 'ans', 'answer', 'above']);
const DAY_WORDS = new Set([
  'today',
  'tomorrow',
  'yesterday',
  'now',
  'noon',
  'midnight',
]);
// Names a line can't give a value: what the sheet means by them already.
const RESERVED = new Set([
  ...Object.keys(SUMS),
  ...PREV,
  ...DAY_WORDS,
  'line',
  'in',
  'to',
  'as',
  'of',
  'off',
  'on',
  'at',
  'per',
  'and',
  'plus',
  'minus',
  'times',
  'mod',
  'pi',
  'e',
  'grand',
]);

/* ---------- values ---------- */

// A number or an amount of something: { n, u } with `n` in SI units (the
// money of `u`'s currency), `u` the units it's shown in, [[unit, power]],
// empty for a plain number; `pct` on a percentage (n 0.2 for 20%). A date
// or time: { d } (ms), `clock` when it's a time of day.
const num = (n, pct = false) => ({ n, u: [], ...(pct ? { pct: true } : {}) });
const isDate = (v) => v?.d != null;
const plain = (v) => !isDate(v) && !v.u.length;
const factor = (u) => u.reduce((f, [x, p]) => f * x.f ** p, 1);
const lone = (u) => u.length === 1 && u[0][1] === 1;
/** `v` in its own units. */
function disp(v) {
  if (lone(v.u) && v.u[0][0].off != null)
    return (v.n - v.u[0][0].off) / v.u[0][0].f;
  return v.n / factor(v.u);
}
/** An amount `x` of units `u`. */
function amount(x, u) {
  if (lone(u) && u[0][0].off != null)
    return { n: x * u[0][0].f + u[0][0].off, u };
  return { n: x * factor(u), u };
}
function dimsOf(u) {
  const d = {};
  for (const [x, p] of u)
    for (const k in x.dims) d[k] = (d[k] || 0) + x.dims[k] * p;
  for (const k in d) if (!d[k]) delete d[k];
  return d;
}
const dimKey = (d, cur = false) =>
  Object.keys(d)
    .map((k) => (cur && k[0] === '¤' ? '¤' : k) + d[k])
    .sort()
    .join(' ');
const curOf = (d) => Object.keys(d).find((k) => k[0] === '¤');

/** `v` given units `u` measuring the same, money changed into `u`'s
    currency at the sheet's rates. */
function convert(v, u, ctx) {
  if (isDate(v)) fail('A date isn’t an amount.');
  if (!v.u.length) return amount(v.pct ? v.n * 100 : v.n, u);
  const a = dimsOf(v.u),
    b = dimsOf(u);
  if (dimKey(a) === dimKey(b)) return { n: v.n, u };
  if (dimKey(a, true) !== dimKey(b, true))
    fail(`Can’t turn ${unitText(v.u) || 'that'} into ${unitText(u)}.`);
  const from = curOf(a),
    to = curOf(b);
  return { n: v.n * rate(from.slice(1), to.slice(1), ctx) ** a[from], u };
}
/** How many of `to` one `from` is. */
function rate(from, to, ctx) {
  const r = ctx.rates?.rates;
  const of = (c) => (c === (ctx.rates?.base || 'EUR') ? 1 : r?.[c]);
  if (!of(from) || !of(to)) {
    ctx.needsRates = true;
    fail(
      ctx.rates
        ? `No rate for ${of(from) ? to : from} today.`
        : 'Exchange rates are loading.',
    );
  }
  ctx.usedRates = true;
  return of(to) / of(from);
}
/** `b` in `a`'s units, when they measure the same (money in another
    currency), else as it is. */
const alike = (a, b, ctx) =>
  a.u.length &&
  b.u.length &&
  dimKey(dimsOf(a.u), true) === dimKey(dimsOf(b.u), true)
    ? convert(b, a.u, ctx)
    : b;

function add(a, b, ctx, sign = 1) {
  if (isDate(a) || isDate(b)) {
    if (isDate(a) && isDate(b))
      return sign < 0 ? dateGap(a, b) : fail('Two dates don’t add up.');
    if (isDate(a)) return shiftDate(a, b, sign);
    return sign > 0
      ? shiftDate(b, a, 1)
      : fail('A date can’t be taken from an amount.');
  }
  // $80 + 20% is $80 and a fifth more; 20% + 5% is 25%.
  if (b.pct && !a.pct) return amount(disp(a) * (1 + sign * b.n), a.u);
  if (a.pct && b.pct) return num(a.n + sign * b.n, true);
  // $100 + 5 is $105: a plain number is of the other's units.
  if (!b.u.length) return amount(disp(a) + sign * b.n, a.u);
  if (!a.u.length) return amount(a.n + sign * disp(b), b.u);
  return amount(disp(a) + sign * disp(convert(b, a.u, ctx)), a.u);
}
/** Units `a` times units `b` to the power `p` (−1 divides), shown in
    `a`'s units where they measure the same. */
function mergeUnits(a, b, p = 1) {
  const out = a.map(([x, e]) => [x, e]);
  for (const [x, e] of b) {
    const same =
      out.find(([y]) => y === x) ||
      out.find(
        ([y]) =>
          !isCur(y) &&
          !isCur(x) &&
          dimKey(y.dims) === dimKey(x.dims) &&
          Object.keys(x.dims).length === 1,
      );
    if (same) same[1] += e * p;
    else out.push([x, e * p]);
  }
  return out.filter(([, e]) => e);
}
const money = (v) => v.u.length === 1 && isCur(v.u[0][0]) && v.u[0][1] === 1;
const counted = (v) => v.u.length > 0 && !v.u.some(([u]) => isCur(u));
function mul(a, b, ctx) {
  if (isDate(a) || isDate(b)) fail('Dates don’t multiply.');
  if (a.pct && b.pct) return num(a.n * b.n, true);
  if (b.pct) return amount(disp(a) * b.n, a.u);
  if (a.pct) return amount(a.n * disp(b), b.u);
  if (!b.u.length) return amount(disp(a) * b.n, a.u);
  if (!a.u.length) return amount(a.n * disp(b), b.u);
  // A price times how many of something is money: $45 × 5 days.
  if (money(a) && counted(b)) return amount(disp(a) * disp(b), a.u);
  if (money(b) && counted(a)) return amount(disp(a) * disp(b), b.u);
  b = alike(a, b, ctx);
  return tidy({ n: a.n * b.n, u: mergeUnits(a.u, b.u) });
}
function div(a, b, ctx) {
  if (isDate(a) || isDate(b)) fail('Dates don’t divide.');
  const by = b.pct ? b.n : b.u.length ? null : b.n;
  if (by != null) {
    if (!by) fail('Can’t divide by zero.');
    return a.pct ? num(a.n / by, true) : amount(disp(a) / by, a.u);
  }
  if (!b.n) fail('Can’t divide by zero.');
  b = alike(a, b, ctx);
  return tidy({ n: a.n / b.n, u: mergeUnits(a.u, b.u, -1) });
}
/** A value whose units cancelled out is a plain number. */
const tidy = (v) => (v.u.length ? v : num(v.n));
function pow(a, b) {
  if (isDate(a) || !plain(b)) fail('Only numbers are powers.');
  if (!a.u.length) return num(a.n ** b.n, a.pct);
  if (!Number.isInteger(b.n)) fail('Units take whole powers.');
  return { n: a.n ** b.n, u: a.u.map(([x, e]) => [x, e * b.n]) };
}
function mod(a, b, ctx) {
  if (isDate(a) || isDate(b)) fail('Dates have no remainder.');
  const m = b.u.length ? disp(convert(b, a.u.length ? a.u : b.u, ctx)) : b.n;
  if (!m) fail('Can’t divide by zero.');
  const x = a.u.length ? disp(a) : a.n;
  return a.u.length
    ? amount(x % m, a.u)
    : b.u.length
      ? amount(x % m, b.u)
      : num(x % m);
}
const neg = (v) =>
  isDate(v)
    ? fail('A date can’t be negative.')
    : { ...v, n: v.u.length ? amount(-disp(v), v.u).n : -v.n };
/** `a`, which is `b` of something: 20% of $80. */
function percentOf(a, b, ctx) {
  if (a.pct) return mul(b, num(a.n), ctx);
  return mul(a, b, ctx);
}

/* ---------- dates ---------- */

const startOfDay = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const dayDate = (y, m, d) => ({ d: new Date(y, m, d).getTime() });
/** Days from one date to the next, counted on the calendar. */
const calDays = (a, b) => {
  const x = new Date(a),
    y = new Date(b);
  return Math.round(
    (Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) -
      Date.UTC(y.getFullYear(), y.getMonth(), y.getDate())) /
      864e5,
  );
};
function shiftDate(date, by, sign) {
  if (by.pct) fail('A date can’t move by a percentage.');
  if (!by.u.length) by = amount(by.n, [[DAY, 1]]);
  if (dimKey(dimsOf(by.u)) !== 'T1') fail('A date moves by a time.');
  const d = new Date(date.d);
  const x = disp(by) * sign;
  // A month or a year on the calendar, not 30-odd days of seconds.
  const cal = lone(by.u) && by.u[0][0].cal;
  if (cal && Number.isInteger(x)) {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + x * cal);
    d.setDate(
      Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()),
    );
    return { d: d.getTime(), ...(date.clock ? { clock: true } : {}) };
  }
  const days = (by.n * sign) / 86400;
  if (!date.clock && Number.isInteger(Math.round(days * 1e6) / 1e6)) {
    d.setDate(d.getDate() + Math.round(days));
    return { d: d.getTime() };
  }
  return { d: date.d + by.n * sign * 1000, clock: true };
}
/** From date `b` to date `a`: days, or for times of day hours. */
function dateGap(a, b) {
  if (!a.clock && !b.clock) return amount(calDays(a.d, b.d), [[DAY, 1]]);
  const s = (a.d - b.d) / 1000;
  const u = Math.abs(s) >= 86400 ? DAY : Math.abs(s) >= 3600 ? HOUR : MINUTE;
  return { n: s, u: [[u, 1]] };
}

/* ---------- reading a line ---------- */

/** A line's words and marks, each with where it is in the line. */
function tokenize(s, base = 0) {
  const out = [];
  const at = (t, i, j, extra = {}) =>
    out.push({ t, s: base + i, e: base + j, ...extra });
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const rest = s.slice(i);
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    // A date (2026-12-25) or a time of day (3pm, 9:30 am, 15:30).
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(rest);
    if (m) {
      at('date', i, i + m[0].length, { v: dayDate(+m[1], +m[2] - 1, +m[3]) });
      i += m[0].length;
      continue;
    }
    m =
      /^(\d{1,2})(?::(\d{2}))?\s?([ap])\.?m\.?(?![a-z])/i.exec(rest) ||
      /^(\d{1,2}):(\d{2})(?![\d:])/.exec(rest);
    if (m && +m[1] <= (m[3] ? 12 : 23) && (m[2] == null || +m[2] < 60)) {
      let h = +m[1] % (m[3] ? 12 : 24);
      if (m[3] && m[3].toLowerCase() === 'p') h += 12;
      at('time', i, i + m[0].length, { h, min: +(m[2] || 0) });
      i += m[0].length;
      continue;
    }
    // A number: 1,200.50, .5, 1e6, then 1.2k, 5M or $2B.
    m = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?|^\.\d+/.exec(rest);
    if (m) {
      let j = i + m[0].length;
      let v = parseFloat(m[0].replace(/,/g, ''));
      const ex = /^e([+-]?\d+)(?![a-z])/i.exec(s.slice(j));
      if (ex) {
        v *= 10 ** +ex[1];
        j += ex[0].length;
      }
      const prevCur =
        out.at(-1)?.t === 'cur' &&
        /^\s?$/.test(s.slice(out.at(-1).e - base, i));
      const suf = /^(k|K|M|bn|B)(?![A-Za-z\d])/.exec(s.slice(j));
      if (suf && (suf[1] !== 'B' || prevCur)) {
        v *= { k: 1e3, K: 1e3, M: 1e6, bn: 1e9, B: 1e9 }[suf[1]];
        j += suf[0].length;
      }
      at('num', i, j, { v });
      i = j;
      // 3x4: the x is times.
      if (/^[xX]\s*[\d.(]/.test(s.slice(i))) {
        at('op', i, i + 1, { v: '*' });
        i++;
      }
      continue;
    }
    // Money's marks: $, €, S$, HK$, and RM or Rp only beside an amount
    // (RM 50, 50 RM; not the RM of RMB).
    const last = out.at(-1);
    const afterNum =
      last?.t === 'num' && /^\s?$/.test(s.slice(last.e - base, i));
    const cm = CUR_MARKS.find(
      ([mk]) =>
        rest.startsWith(mk) &&
        !(/^[A-Za-z]/.test(mk) && /[A-Za-z]/.test(s[i - 1] || '')) &&
        (!/^[A-Za-z]+$/.test(mk) ||
          /^\s?[\d.]/.test(s.slice(i + mk.length)) ||
          (afterNum && !/[\w]/.test(s[i + mk.length] || ''))),
    );
    if (cm) {
      at('cur', i, i + cm[0].length, { u: cm[1] });
      i += cm[0].length;
      continue;
    }
    // Degrees: °C, ºF.
    m = /^[°º]\s?([CFcf])(?![a-z])/.exec(rest);
    if (m) {
      at('word', i, i + m[0].length, {
        v: '°' + m[1].toLowerCase(),
        raw: '°' + m[1].toLowerCase(),
      });
      i += m[0].length;
      continue;
    }
    m = /^[A-Za-z_À-ÖØ-öø-ɏͰ-Ͽ℃℉][\wÀ-ÖØ-öø-ɏͰ-Ͽ²³]*/.exec(rest);
    if (m) {
      // A currency's code before its amount, as a mark: USD 100, CHF 1,500,
      // USD100 (in capitals, or small letters: sgd 20). After a number
      // it's the amount's currency already (100 USD).
      const w3 = /^[A-Za-z]{3}(?=\d|$)/.exec(m[0])?.[0];
      const code =
        w3 &&
        (/^[A-Z]{3}$/.test(w3)
          ? CUR_UNIT.get(w3)
          : /^[a-z]{3}$/.test(w3) && CUR_WORD.get(w3));
      if (code && /^\s?-?\s?[\d.]/.test(s.slice(i + 3)) && !afterNum) {
        at('cur', i, i + 3, { u: code });
        i += 3;
        continue;
      }
      at('word', i, i + m[0].length, { v: m[0].toLowerCase(), raw: m[0] });
      i += m[0].length;
      continue;
    }
    m = /^(\*\*|[+\-−–*×·/÷^()%,=:@!²³'"′″?;&])/.exec(rest);
    if (m) {
      const v =
        {
          '−': '-',
          '–': '-',
          '×': '*',
          '·': '*',
          '÷': '/',
          '**': '^',
          '&': 'and',
        }[m[1]] || m[1];
      at('op', i, i + m[1].length, { v });
      i += m[1].length;
      continue;
    }
    i++;
  }
  return out;
}

const P = { conv: 1, add: 2, mul: 4, juxt: 5, unary: 6, pow: 7 };
const isOp = (t, v) => t?.t === 'op' && t.v === v;
const isWord = (t, v) => t?.t === 'word' && (v === undefined || t.v === v);

/** Reads one line's tokens into its value. */
class Reader {
  constructor(tokens, ctx) {
    this.t = tokens;
    this.i = 0;
    this.ctx = ctx;
  }
  peek(k = 0) {
    return this.t[this.i + k];
  }
  take() {
    return this.t[this.i++];
  }
  mark(t, k) {
    if (t && !t.k) t.k = k;
  }
  /** The whole line: its value, or null when it holds none; `from` the
      value it goes on from ("+ 9%" under a line). */
  line(from = null) {
    return this.expr(0, from);
  }
  expr(min, from = null) {
    let left = from ?? this.nud();
    if (left == null) return null;
    for (;;) {
      const t = this.peek();
      if (!t) break;
      const step = this.led(t, left, min);
      if (step === 'stop') break;
      if (step === 'skip') {
        this.i++;
        continue;
      }
      left = step;
    }
    return left;
  }
  /** What the next token does to `left`: a new value, 'skip' for a
      token that does nothing here, 'stop' to hand back to a looser
      operator. */
  led(t, left, min) {
    const r = this.ctx;
    const bin = (prec, fn, right = prec + 1) => {
      if (prec <= min) return 'stop';
      this.mark(this.take(), 'o');
      const b = this.expr(right - 1);
      if (b == null) return left;
      return fn(left, b);
    };
    if (t.t === 'op') {
      switch (t.v) {
        case '+':
          return bin(P.add, (a, b) => add(a, b, r));
        case '-':
          return bin(P.add, (a, b) => add(a, b, r, -1));
        case '*':
        case '@':
          return bin(P.mul, (a, b) => mul(a, b, r));
        case '/':
          return bin(P.mul, (a, b) => div(a, b, r));
        case '^':
          return bin(P.pow, (a, b) => pow(a, b), P.pow);
        case '%':
          this.mark(this.take(), 'n');
          return plain(left) ? num(left.n / 100, true) : left;
        case '²':
        case '³':
          this.mark(this.take(), 'o');
          return pow(left, num(t.v === '²' ? 2 : 3));
        case '!': {
          this.mark(this.take(), 'o');
          if (
            !plain(left) ||
            left.n < 0 ||
            !Number.isInteger(left.n) ||
            left.n > 170
          )
            fail('Only whole numbers have a factorial.');
          let f = 1;
          for (let k = 2; k <= left.n; k++) f *= k;
          return num(f);
        }
        case '(':
          if (P.juxt <= min) return 'stop';
          {
            // "5 (" and "5 ()": a bracket with nothing in it changes nothing.
            const b = this.nud();
            return b == null ? left : mul(left, b, r);
          }
        case ')':
          return 'stop';
        case 'and':
          return bin(P.add, (a, b) => add(a, b, r));
        default:
          return 'skip';
      }
    }
    if (t.t === 'word') {
      const w = t.v;
      const n = this.peek(1);
      if (w === 'plus' || (w === 'and' && this.startsValue(n)))
        return bin(P.add, (a, b) => add(a, b, r));
      if (w === 'minus' || (w === 'less' && this.startsValue(n)))
        return bin(P.add, (a, b) => add(a, b, r, -1));
      if (
        w === 'times' ||
        ((w === 'x' || w === 'at' || w === 'each') &&
          this.startsValue(n) &&
          !r.vars.has(w))
      )
        return bin(P.mul, (a, b) => mul(a, b, r));
      if ((w === 'multiplied' || w === 'divided') && isWord(n, 'by')) {
        if (P.mul <= min) return 'stop';
        this.mark(this.take(), 'o');
        return bin(P.mul, (a, b) =>
          w === 'divided' ? div(a, b, r) : mul(a, b, r),
        );
      }
      if (w === 'by' && this.startsValue(n))
        return bin(P.mul, (a, b) => mul(a, b, r));
      if (w === 'over' && this.startsValue(n))
        return bin(P.mul, (a, b) => div(a, b, r));
      if (w === 'per') {
        // $25 per hour: per a unit is that unit's rate.
        const save = this.i;
        if (P.mul <= min) return 'stop';
        this.mark(this.take(), 'o');
        const us = this.unitTerm(true);
        if (us) return div(left, amount(1, [us]), r);
        this.i = save;
        return bin(P.mul, (a, b) => div(a, b, r));
      }
      if (w === 'mod' || w === 'modulo')
        return bin(P.mul, (a, b) => mod(a, b, r));
      if (w === 'of' || w === 'off' || (w === 'on' && left.pct)) {
        if (!this.startsValue(n)) return 'skip';
        return bin(P.mul, (a, b) =>
          w === 'of'
            ? percentOf(a, b, r)
            : a.pct
              ? add(b, a, r, w === 'off' ? -1 : 1)
              : mul(a, b, r),
        );
      }
      if (w === 'squared' || w === 'cubed') {
        this.mark(this.take(), 'o');
        return pow(left, num(w === 'squared' ? 2 : 3));
      }
      if (w === 'percent') {
        this.mark(this.take(), 'n');
        return plain(left) ? num(left.n / 100, true) : left;
      }
      if (w === 'ago') {
        // 2 days ago is a day; 3 hours ago a time.
        this.mark(this.take(), 'o');
        const byDays =
          !isDate(left) &&
          (!left.u.length ||
            (dimKey(dimsOf(left.u)) === 'T1' && left.n % 86400 === 0));
        return add(this.ctx.nowDate(!byDays), left, r, -1);
      }
      if (
        (w === 'from' || w === 'after' || w === 'before') &&
        !isDate(left) &&
        this.startsValue(n)
      ) {
        // 3 weeks from today; 2 days before Dec 25.
        if (P.add <= min) return 'stop';
        this.mark(this.take(), 'o');
        const b = this.expr(P.add);
        if (b == null) return left;
        return add(b, left, r, w === 'before' ? -1 : 1);
      }
      if (w === 'in' || w === 'to' || w === 'as' || w === 'into') {
        if (P.conv <= min && min > 0) return 'stop';
        const save = this.i;
        this.take();
        const target = this.target();
        if (!target) {
          this.i = save;
          return 'skip';
        }
        this.mark(this.t[save], 'o');
        if (target === '%') {
          if (isDate(left) || left.u.length)
            fail('Only a number is a percentage.');
          return num(left.pct ? left.n : left.n, true);
        }
        // Money turned into a currency: the one sums of mixed money use.
        if (lone(target) && isCur(target[0][0])) r.into = target[0][0].cur;
        return convert(left, target, r);
      }
    }
    if (this.startsValue(t)) {
      // Side by side with no sign between: 1 h 30 min, 5 ft 3 in, 2(3 + 4),
      // or a sum among words ("Room 3 costs $40": the $40).
      if (P.juxt <= min) return 'stop';
      const paren = isOp(t, '(') || (t.t === 'word' && r.vars.has(t.v));
      const b = this.expr(P.juxt);
      if (b == null) return left;
      if (paren && plain(left)) return mul(left, b, r);
      return juxt(left, b, r);
    }
    return 'skip';
  }
  /** Whether `t` can begin a value. */
  startsValue(t) {
    if (!t) return false;
    if (
      t.t === 'num' ||
      t.t === 'cur' ||
      t.t === 'date' ||
      t.t === 'time' ||
      isOp(t, '(') ||
      isOp(t, '-')
    )
      return true;
    if (t.t !== 'word') return false;
    const w = t.v;
    return (
      this.ctx.vars.has(w) ||
      PREV.has(w) ||
      w in SUMS ||
      DAY_WORDS.has(w) ||
      w in FUNCS ||
      w in TIMES_WORDS ||
      w === 'pi' ||
      w === 'π' ||
      w === 'line' ||
      w === 'next' ||
      w === 'last' ||
      w === 'this' ||
      w === 'square' ||
      w === 'cube' ||
      /^line\d+$/.test(w) ||
      (MONTH_WORDS.has(w) && this.monthDay(t)) ||
      WEEKDAY_WORDS.has(w) ||
      WORD_UNIT.has(w)
    );
  }
  /** Whether month word `t` is followed by a day ("Dec 25", "May 5"; a
      small "may" is only a word). */
  monthDay(t) {
    if (t.raw === 'may') return false;
    const k = this.t.indexOf(t);
    const n = this.t[k + 1];
    return n?.t === 'num' && Number.isInteger(n.v) && n.v >= 1 && n.v <= 31;
  }
  nud() {
    const r = this.ctx;
    for (;;) {
      const t = this.peek();
      if (!t) return null;
      if (t.t === 'num') return this.amountAfter(this.number());
      if (t.t === 'cur') {
        this.take();
        let sign = 1;
        if (isOp(this.peek(), '-')) {
          this.mark(this.take(), 'n');
          sign = -1;
        }
        if (this.peek()?.t !== 'num') continue;
        this.mark(t, 'n');
        const x = this.number();
        return this.rateOf(amount(sign * x.n, [[t.u, 1]]));
      }
      if (t.t === 'date') {
        this.mark(this.take(), 'n');
        return t.v;
      }
      if (t.t === 'time') {
        this.mark(this.take(), 'n');
        const d = new Date(r.now);
        return {
          d: new Date(
            d.getFullYear(),
            d.getMonth(),
            d.getDate(),
            t.h,
            t.min,
          ).getTime(),
          clock: true,
        };
      }
      if (isOp(t, '-') || isOp(t, '+')) {
        this.mark(this.take(), 'o');
        const v = this.expr(P.unary);
        if (v == null) return null;
        return t.v === '-' ? neg(v) : v;
      }
      if (isOp(t, '(')) {
        this.mark(this.take(), 'o');
        const v = this.expr(0);
        if (isOp(this.peek(), ')')) this.mark(this.take(), 'o');
        if (v == null) return null;
        return this.amountAfter(v);
      }
      if (t.t === 'word') {
        const v = this.word(t);
        if (v !== undefined) return v;
      }
      // Anything else (words, a comma) is passed over.
      this.i++;
    }
  }
  /** A number, scaled by a word after it (2 million, 3 dozen). */
  number() {
    const t = this.take();
    this.mark(t, 'n');
    let n = t.v;
    for (;;) {
      const w = this.peek();
      if (
        isWord(w) &&
        SCALES[w.v] &&
        !(w.v === 'mm' && this.unitWord(w, true))
      ) {
        this.mark(this.take(), 'n');
        n *= SCALES[w.v];
      } else break;
    }
    return num(n);
  }
  /** After an amount `v`: its date ("25 Dec"), percentage, currency or
      units ("5 km", "100 USD", "$25/h"). */
  amountAfter(v) {
    if (!plain(v) || v.pct) return this.rateOf(v);
    const t = this.peek();
    if (
      isWord(t) &&
      MONTH_WORDS.has(t.v) &&
      t.raw !== 'may' &&
      Number.isInteger(v.n) &&
      v.n >= 1 &&
      v.n <= 31
    ) {
      this.mark(this.take(), 'n');
      return this.withYear(MONTH_WORDS.get(t.v), v.n);
    }
    if (t?.t === 'cur') {
      // 50€, 50 S$ (not $5 after it: that's the next amount).
      const n = this.peek(1);
      if (n?.t !== 'num' || n.s > t.e + 1) {
        this.mark(this.take(), 'n');
        return this.rateOf(amount(v.n, [[t.u, 1]]));
      }
    }
    const u = this.units(true);
    if (u.length) return this.rateOf(amount(v.n, u));
    return v;
  }
  /** A rate after money: $25/h, €3 per kg. */
  rateOf(v) {
    if (isDate(v)) return v;
    const t = this.peek();
    if (isOp(t, '/') || isWord(t, 'per')) {
      const save = this.i;
      this.take();
      const d = this.unitTerm(true);
      if (d) {
        this.mark(t, 'o');
        return { n: v.n / d[0].f ** d[1], u: [...v.u, [d[0], -d[1]]] };
      }
      this.i = save;
    }
    return v;
  }
  /** Units after a number: km, km/h, m², sq ft. */
  units(short) {
    const out = [];
    const first = this.unitTerm(short);
    if (!first) return out;
    out.push(first);
    for (;;) {
      const t = this.peek();
      if (!(isOp(t, '/') || isWord(t, 'per'))) break;
      const save = this.i;
      this.take();
      const d = this.unitTerm(true);
      if (!d) {
        this.i = save;
        break;
      }
      this.mark(t, 'o');
      out.push([d[0], -d[1]]);
    }
    return out;
  }
  /** The unit `t` names: any of a unit's words, or right after a number
      (`short`) its marks too. */
  unitWord(t, short) {
    if (!t) return null;
    if (t.t === 'op' && short && SHORT_UNIT.has(t.v))
      return SHORT_UNIT.get(t.v);
    if (t.t !== 'word') return null;
    if (this.ctx.vars.has(t.v) && !short) return null;
    return (
      WORD_UNIT.get(t.v) ||
      (short && SHORT_UNIT.get(t.raw)) ||
      CUR_WORD.get(t.v) ||
      (/^[A-Z]{3}$/.test(t.raw) && CUR_UNIT.get(t.raw)) ||
      null
    );
  }
  /** One unit and its power: [unit, power], or null. */
  unitTerm(short) {
    const t = this.peek();
    let p = 1;
    let k = 0;
    if (
      isWord(t, 'sq') ||
      (isWord(t, 'square') && !isWord(this.peek(1), 'root'))
    )
      p = 2;
    else if (isWord(t, 'cubic')) p = 3;
    if (p > 1) k = 1;
    const w = this.peek(k);
    // "in" before what it's turned into is the turning, not inches.
    if (isWord(w, 'in') && this.targetAt(this.i + k + 1)) return null;
    if (w?.t === 'cur' && short) {
      this.i += k + 1;
      this.mark(w, 'u');
      return [w.u, 1];
    }
    const u = this.unitWord(w, short);
    if (!u) return null;
    // "5 m" is metres but "5 m people" may not be: a mark of one letter
    // counts only right after its number.
    if (
      u.short.includes(w.raw ?? w.v) &&
      !u.words.includes(w.v) &&
      w.t === 'word' &&
      w.raw.length === 1
    ) {
      const before = this.t[this.i + k - 1];
      if (
        !before ||
        (before.t !== 'num' &&
          !isOp(before, '/') &&
          !isWord(before, 'per') &&
          !isWord(before, 'in') &&
          !isWord(before, 'to'))
      )
        return null;
    }
    if (k) this.mark(t, 'u');
    this.i += k + 1;
    this.mark(w, 'u');
    if (p === 1) {
      const e = this.peek();
      if (isOp(e, '²') || isOp(e, '³')) {
        this.mark(this.take(), 'u');
        p = e.v === '²' ? 2 : 3;
      } else if (
        isOp(e, '^') &&
        this.peek(1)?.t === 'num' &&
        [2, 3].includes(this.peek(1).v)
      ) {
        this.mark(this.take(), 'u');
        p = this.take().v;
      }
    }
    return [u, p];
  }
  /** Whether what starts at token `k` is something to turn a value into. */
  targetAt(k) {
    const save = this.i;
    this.i = k;
    const marks = this.t.map((t) => t.k);
    const ok = !!this.target();
    this.t.forEach((t, j) => (t.k = marks[j]));
    this.i = save;
    return ok;
  }
  /** What a value is turned into after in, to or as: units, a currency,
      or a percentage ('%'). */
  target() {
    let t = this.peek();
    if (isWord(t, 'a') || isWord(t, 'an')) {
      this.i++;
      t = this.peek();
    }
    if (
      isOp(t, '%') ||
      isWord(t, 'percent') ||
      isWord(t, 'percentage') ||
      isWord(t, 'percentages')
    ) {
      this.mark(this.take(), 'u');
      return '%';
    }
    if (t?.t === 'cur') {
      this.mark(this.take(), 'u');
      const out = [[t.u, 1]];
      return this.perUnits(out);
    }
    const u = this.units(true);
    return u.length ? u : null;
  }
  perUnits(out) {
    for (;;) {
      const t = this.peek();
      if (!(isOp(t, '/') || isWord(t, 'per'))) break;
      const save = this.i;
      this.take();
      const d = this.unitTerm(true);
      if (!d) {
        this.i = save;
        break;
      }
      this.mark(t, 'o');
      out.push([d[0], -d[1]]);
    }
    return out;
  }
  /** "Dec 25" or "25 Dec", then a year if one follows. */
  withYear(month, day) {
    let y = new Date(this.ctx.now).getFullYear();
    if (
      isOp(this.peek(), ',') &&
      this.peek(1)?.t === 'num' &&
      this.peek(1).v >= 1000
    )
      this.i++;
    const n = this.peek();
    if (n?.t === 'num' && Number.isInteger(n.v) && n.v >= 1000 && n.v <= 9999) {
      this.mark(this.take(), 'n');
      return dayDate(n.v, month, day);
    }
    // This year's, unless "until" or "since" mean the next or the last.
    return { ...dayDate(y, month, day), yearless: true };
  }
  /** What word `t` is worth here, or undefined to pass over it. */
  word(t) {
    const r = this.ctx;
    const w = t.v;
    if (r.vars.has(w)) {
      this.mark(this.take(), 'v');
      r.uses = true;
      return this.amountAfter(r.vars.get(w));
    }
    const ref =
      /^line(\d+)$/.exec(w) ||
      (w === 'line' && this.peek(1)?.t === 'num'
        ? [null, this.peek(1).v]
        : null);
    if (ref) {
      this.mark(this.take(), 'f');
      if (w === 'line') this.mark(this.take(), 'f');
      r.uses = true;
      const v = r.lineValue(+ref[1]);
      return v ?? fail(`Line ${ref[1]} has no answer.`);
    }
    if (PREV.has(w)) {
      this.mark(this.take(), 'f');
      r.uses = true;
      return r.prev() ?? fail('The line above has no answer.');
    }
    if (w === 'grand' && isWord(this.peek(1), 'total')) {
      this.mark(this.take(), 'f');
      this.mark(this.take(), 'f');
      r.uses = true;
      r.sums = true;
      return r.block('sum', true) ?? num(0);
    }
    if (w in SUMS) {
      // "sum of", "total of" what's above.
      this.mark(this.take(), 'f');
      if (isWord(this.peek(), 'of') && !this.startsValue(this.peek(1)))
        this.mark(this.take(), 'f');
      else if (isWord(this.peek(), 'of')) return undefined;
      r.uses = true;
      r.sums = true;
      return r.block(SUMS[w]) ?? num(0);
    }
    if (DAY_WORDS.has(w)) {
      this.mark(this.take(), 'n');
      const d = new Date(r.now);
      if (w === 'now') return { d: r.now, clock: true };
      if (w === 'noon' || w === 'midnight')
        return {
          d: new Date(
            d.getFullYear(),
            d.getMonth(),
            d.getDate() + (w === 'midnight' ? 1 : 0),
            w === 'noon' ? 12 : 0,
          ).getTime(),
          clock: true,
        };
      return dayDate(
        d.getFullYear(),
        d.getMonth(),
        d.getDate() + (w === 'tomorrow' ? 1 : w === 'yesterday' ? -1 : 0),
      );
    }
    if (
      (w === 'next' || w === 'last' || w === 'this') &&
      isWord(this.peek(1)) &&
      WEEKDAY_WORDS.has(this.peek(1).v)
    ) {
      this.mark(this.take(), 'n');
      return this.weekday(
        WEEKDAY_WORDS.get(this.take().v),
        w,
        this.t[this.i - 1],
      );
    }
    if (WEEKDAY_WORDS.has(w) && t.raw[0] === t.raw[0].toUpperCase()) {
      return this.weekday(WEEKDAY_WORDS.get(this.take().v), 'this', t);
    }
    if (MONTH_WORDS.has(w) && this.monthDay(t)) {
      this.mark(this.take(), 'n');
      const day = this.take();
      this.mark(day, 'n');
      return this.withYear(MONTH_WORDS.get(w), day.v);
    }
    if (w === 'pi' || w === 'π') {
      this.mark(this.take(), 'n');
      return num(Math.PI);
    }
    if ((w === 'square' || w === 'cube') && isWord(this.peek(1), 'root')) {
      this.mark(this.take(), 'f');
      this.mark(this.take(), 'f');
      if (isWord(this.peek(), 'of')) this.mark(this.take(), 'f');
      const v = this.expr(P.unary);
      if (v == null) return null;
      return this.call(w === 'square' ? 'sqrt' : 'cbrt', v);
    }
    if (w in FUNCS) {
      this.mark(this.take(), 'f');
      if (isWord(this.peek(), 'of')) this.mark(this.take(), 'f');
      const v = this.expr(P.unary);
      if (v == null) return null;
      return this.call(w, v);
    }
    if (
      w in TIMES_WORDS &&
      this.startsValue(isWord(this.peek(1), 'of') ? this.peek(2) : this.peek(1))
    ) {
      this.mark(this.take(), 'f');
      if (isWord(this.peek(), 'of')) this.mark(this.take(), 'f');
      const v = this.expr(P.mul);
      if (v == null) return null;
      return mul(v, num(TIMES_WORDS[w]), r);
    }
    // A unit on its own: "days until Dec 25", or 1 of it ("per hour").
    const u = WORD_UNIT.get(w);
    if (u) {
      const n = this.peek(1);
      if (
        isWord(n, 'until') ||
        isWord(n, 'till') ||
        isWord(n, 'since') ||
        isWord(n, 'to')
      ) {
        if (u.dims.T !== 1) return undefined;
        this.mark(this.take(), 'u');
        this.mark(this.take(), 'o');
        const d = this.expr(P.add);
        if (d == null) return null;
        if (!isDate(d)) fail('Until or since a date.');
        const today = this.ctx.nowDate(d.clock);
        let at = d;
        // Mar 28 when it's gone by this year is next year's (since: last).
        if (d.yearless && (n.v === 'since' ? d.d > today.d : d.d < today.d)) {
          const x = new Date(d.d);
          x.setFullYear(x.getFullYear() + (n.v === 'since' ? -1 : 1));
          at = { d: x.getTime() };
        }
        const gap = n.v === 'since' ? dateGap(today, at) : dateGap(at, today);
        return convert(gap, [[u, 1]], r);
      }
      return undefined;
    }
    return undefined;
  }
  weekday(day, which, tok) {
    this.mark(tok, 'n');
    const now = new Date(this.ctx.now);
    const today = now.getDay();
    let gap = (day - today + 7) % 7;
    if (which === 'next') gap = gap || 7;
    if (which === 'last') gap = gap ? gap - 7 : -7;
    return dayDate(now.getFullYear(), now.getMonth(), now.getDate() + gap);
  }
  call(fn, v) {
    if (isDate(v)) fail('A date isn’t a number.');
    const x = v.u.length ? disp(v) : v.pct ? v.n * 100 : v.n;
    let y = FUNCS[fn](x);
    if (fn === 'sqrt' && v.u.length) {
      // √(9 m²) is 3 m.
      if (v.u.some(([, e]) => e % 2))
        fail('That has no square root in its units.');
      return { n: Math.sqrt(v.n), u: v.u.map(([u, e]) => [u, e / 2]) };
    }
    if (!Number.isFinite(y)) fail('That has no answer.');
    if (v.pct) return num(y / 100, true);
    return v.u.length ? amount(y, v.u) : num(y);
  }
}

/** When values sit side by side: an amount and its smaller part (1 h 30
    min), else the one that's money or has units ("Room 3 costs $40"), or
    of two plain numbers the larger ("Apartment 2 rent 1500"). */
function juxt(a, b, ctx) {
  if (
    !isDate(a) &&
    !isDate(b) &&
    a.u.length &&
    b.u.length &&
    dimKey(dimsOf(a.u), true) === dimKey(dimsOf(b.u), true)
  )
    return add(a, b, ctx);
  const has = (v) => isDate(v) || v.u.length > 0 || v.pct;
  if (has(a) !== has(b)) return has(a) ? a : b;
  if (!has(a)) return Math.abs(b.n) >= Math.abs(a.n) ? b : a;
  return b;
}

/* ---------- showing ---------- */

const SUPS = { 2: '²', 3: '³', 4: '⁴', '-1': '⁻¹', '-2': '⁻²', '-3': '⁻³' };
/** `x` to `d` decimals as it's written, a half away from zero: $1,532.225
    is $1,532.23, though in binary it's a hair under, and so is a sum that
    came to 1532.2249999999997. */
function roundTo(x, d) {
  const a = Math.abs(x);
  // To 15 figures, where a double's last bits go (below a trillion that
  // keeps three decimals or more).
  const [m, e = 0] = String(a < 1e12 ? Number(a.toPrecision(15)) : a).split(
    'e',
  );
  return Math.sign(x) * Number(Math.round(Number(`${m}e${+e + d}`)) + 'e' + -d);
}
/** A number as a sheet shows it: 1,234.5, 0.3333; money to the cent. */
export function fmtNum(x, money = false) {
  if (Number.isNaN(x)) return '—';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '-∞';
  const a = Math.abs(x);
  if (a && (a >= 1e15 || a < 1e-9))
    return x
      .toExponential(4)
      .replace(/\.?0+e/, 'e')
      .replace('e+', 'e');
  let digits = a >= 1 || !a ? 2 : Math.min(10, 3 - Math.floor(Math.log10(a)));
  if (money && a >= 0.01) digits = 2;
  const r = roundTo(x, digits);
  const whole = Number.isInteger(r);
  const s = Math.abs(r).toLocaleString('en-US', {
    maximumFractionDigits: digits,
    minimumFractionDigits: money && !whole ? 2 : 0,
  });
  return (r < 0 ? '-' : '') + s;
}
function unitText(u, x = 2) {
  // One of a unit, and a unit something is per, read singular: 1 day,
  // $100/month.
  const name = ([v, e]) =>
    ((Math.abs(x) === 1 || e < 0) && v.one && Math.abs(e) === 1
      ? v.one
      : v.sym) +
    (Math.abs(e) === 1 ? '' : SUPS[Math.abs(e)] || '^' + Math.abs(e));
  const top = u.filter(([, e]) => e > 0).map(name),
    bottom = u.filter(([, e]) => e < 0).map(name);
  if (!top.length && !bottom.length) return '';
  return (top.join('·') || '1') + (bottom.length ? '/' + bottom.join('/') : '');
}
const DATE_FMT = { weekday: 'short', month: 'short', day: 'numeric' };
/** A value as its answer reads: "$1,240", "3.11 mi", "20%", "Fri, Dec 25". */
export function show(v, now = Date.now()) {
  if (isDate(v)) {
    const d = new Date(v.d);
    const year = d.getFullYear() !== new Date(now).getFullYear();
    const time = d
      .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
      .toLowerCase();
    if (v.clock)
      return startOfDay(v.d) === startOfDay(now)
        ? time
        : `${d.toLocaleDateString('en-US', { ...DATE_FMT, ...(year ? { year: 'numeric' } : {}) })}, ${time}`;
    return d.toLocaleDateString('en-US', {
      ...DATE_FMT,
      ...(year ? { year: 'numeric' } : {}),
    });
  }
  if (v.pct) return fmtNum(v.n * 100) + '%';
  if (!v.u.length) return fmtNum(v.n);
  const x = disp(v);
  const cur = v.u.find(([u, e]) => isCur(u) && e === 1);
  if (cur) {
    const rest = unitText(v.u.filter((p) => p !== cur));
    const amt = fmtNum(Math.abs(x), true);
    const tail = rest
      ? rest.startsWith('1/')
        ? rest.slice(1)
        : ' ' + rest
      : '';
    if (cur[0].prefix) return (x < 0 ? '-' : '') + cur[0].sym + amt + tail;
    return (x < 0 ? '-' : '') + amt + ' ' + cur[0].cur + tail;
  }
  const t = unitText(v.u, x);
  return fmtNum(x) + (t.startsWith('1/') ? t.slice(1) : ' ' + t);
}

/* ---------- the sheet ---------- */

// A line that's a label, then what it says: "Rent: $1,200".
const LABEL = /^(\s*[A-Za-zÀ-ÖØ-öø-ɏ][^:=]{0,60}?:)(?=\s|$)/;
// A line naming its value: "rent = $1,200", "monthly rent = …".
const NAME = /^(\s*)([A-Za-z_À-ÖØ-öø-ɏ][\wÀ-ÖØ-öø-ɏ ]{0,40}?)(\s*=)(?!=)/;
// Percentage phrases, read whole: 30 as a % of 120; $30 is 20% of what.
const AS_PCT =
  /\s+(?:is\s+what|as(?:\s+an?)?)\s+(?:%|percent(?:age)?)\s+of\s+/i;
const OF_WHAT = /\s+is\s+(.+?)\s+(of|off|on)\s+what\s*\??\s*$/i;
// A line that's a subtotal of the lines above.
const SUBTOTAL = /^\s*(?:sum|total|subtotal|grand\s+total)\s*$/i;
// A line going on from the one above.
const GOES_ON =
  /^\s*(?:[+*×÷/^]|[-−–](?=\s)|(?:plus|minus|times|divided\s+by|multiplied\s+by)\b)/i;

/* A link on a line: a Markdown link, [words](address), or a web address
   as it is. Its words and address are passed over, so an address's
   numbers and slashes are never a sum or a comment. */
const LINKS =
  /\[([^\[\]\n]*)\]\((https?:\/\/[^\s()<>"]*(?:\([^\s()]*\)[^\s()<>"]*)*)\)|https?:\/\/[^\s<>"“”]+/gi;
/** The links on line `raw`, in order: { start, end, href, label }, where
    `label` is a Markdown link's words ([start, end]) and null for an
    address written as it is. */
export function lineLinks(raw) {
  const out = [];
  if (!/https?:\/\//i.test(raw)) return out;
  for (const m of raw.matchAll(LINKS)) {
    if (m[2] !== undefined) {
      out.push({
        start: m.index,
        end: m.index + m[0].length,
        href: m[2],
        label: m[1].trim() ? [m.index + 1, m.index + 1 + m[1].length] : null,
      });
      continue;
    }
    // What ends the sentence around an address isn't part of it.
    let href = m[0].replace(/[.,;:!?'’)\]}]+$/, '');
    // A bracket it opened itself is.
    const cut = m[0].slice(href.length);
    if (
      cut[0] === ')' &&
      (href.match(/\(/g) || []).length > (href.match(/\)/g) || []).length
    )
      href += ')';
    if (!/^https?:\/\/[^/?#]/i.test(href)) continue;
    out.push({ start: m.index, end: m.index + href.length, href, label: null });
  }
  return out;
}

/** Works out every line of sheet `text`: { lines: [{ text, kind, value,
    answer, spans, name, links }], total, needsRates, usedRates }. `links`
    are a line's links (lineLinks), when it has any; each has a span of its
    own, [start, end, 'k', which link]. `kind` is
    blank, heading, comment, text (nothing to work out) or value; `spans`
    colour the line: [start, end, k] with k n (a number or unit), o (an
    operator), v (a name), f (a function or reference), w (a word passed
    over), c (a comment), h (a heading), l (a label). `rates` are the
    day's exchange rates ({ base, rates, date }); `now` the time it's
    worked out at. */
export function evaluate(
  text,
  { rates = null, now = Date.now(), home = null } = {},
) {
  const lines = String(text ?? '').split('\n');
  const vars = new Map();
  const out = [];
  const ctx = {
    rates,
    now,
    vars,
    needsRates: false,
    usedRates: false,
    // Where sums of mixed money land: the currency lines turn money into
    // ("30k USD to SGD"), else the person's own (`home`), as Soulver adds in
    // your local currency.
    into: null,
    home: CURRENCIES[home] ? home : null,
    nowDate: (clock) =>
      clock ? { d: now, clock: true } : { d: startOfDay(now) },
  };
  for (let i = 0; i < lines.length; i++)
    out.push(evalLine(lines[i], i, out, ctx));
  return {
    lines: out,
    total: sheetTotal(out, ctx),
    needsRates: ctx.needsRates,
    usedRates: ctx.usedRates,
  };
}

function evalLine(raw, i, done, ctx) {
  const line = { text: raw, kind: 'text', value: null, answer: '', spans: [] };
  const cls = new Array(raw.length).fill('w');
  const paint = (s, e, k) => {
    for (let j = s; j < e && j < cls.length; j++) cls[j] = k;
  };
  const links = lineLinks(raw);
  if (links.length) line.links = links;
  const finish = () => {
    links.forEach((l, k) => paint(l.start, l.end, 'k' + k));
    line.spans = runs(raw, cls).map((r) =>
      /^k\d/.test(r[2]) ? [r[0], r[1], 'k', +r[2].slice(1)] : r,
    );
    return line;
  };
  if (!raw.trim()) {
    line.kind = 'blank';
    return finish();
  }
  if (/^\s*#/.test(raw)) {
    line.kind = 'heading';
    paint(0, raw.length, 'h');
    return finish();
  }
  // Comments and quoted words are passed over.
  let body = raw;
  // Links are passed over, before an address's // can start a comment.
  for (const l of links)
    body =
      body.slice(0, l.start) + ' '.repeat(l.end - l.start) + body.slice(l.end);
  const cm = /\/\/|(?:^|\s)--\s/.exec(body);
  if (cm) {
    paint(cm.index, raw.length, 'c');
    body = body.slice(0, cm.index);
  }
  body = body.replace(/"[^"\n]*"|“[^”\n]*”/g, (q, at) => {
    paint(at, at + q.length, 'c');
    return ' '.repeat(q.length);
  });
  if (!body.trim()) {
    line.kind = 'comment';
    return finish();
  }
  let start = 0;
  // A label may hold links, or be one: "[Invoice 12](…): $400". Each
  // counts as a letter, however long its address.
  let lab = null;
  if (links.length) {
    let sq = '',
      at = 0;
    for (const l of links) {
      sq += body.slice(at, l.start) + 'L';
      at = l.end;
    }
    const m = LABEL.exec(sq + body.slice(at));
    if (m) {
      let n = m[1].length;
      for (const l of links) if (l.start < n) n += l.end - l.start - 1;
      lab = [m[0], body.slice(0, n)];
    }
  } else lab = LABEL.exec(body);
  if (lab && !NAME.test(body)) {
    paint(0, lab[1].length, 'l');
    start = lab[1].length;
  }
  let name = null;
  const nm = NAME.exec(body.slice(start));
  if (nm) {
    const key = nm[2].trim().toLowerCase().replace(/\s+/g, ' ');
    if (!RESERVED.has(key) && !/^\d/.test(key)) {
      name = key;
      paint(start + nm[1].length, start + nm[1].length + nm[2].length, 'v');
      paint(start + nm[1].length + nm[2].length, start + nm[0].length, 'o');
      start += nm[0].length;
    }
  }
  const expr = body.slice(start);
  const lineCtx = {
    ...ctx,
    start,
    uses: false,
    sums: false,
    prev: () => {
      for (let k = done.length - 1; k >= 0; k--) {
        if (done[k].kind === 'blank') continue;
        return done[k].value;
      }
      return null;
    },
    lineValue: (n) => done[n - 1]?.value ?? null,
    block: (how, all = false) => {
      const vals = [];
      for (let k = done.length - 1; k >= 0; k--) {
        const d = done[k];
        if (!all && (d.kind === 'blank' || d.kind === 'heading')) break;
        // Sums above aren't counted again.
        if (d.value && !d.sums) vals.unshift(d.value);
      }
      const sum = sumOf(vals, ctx);
      if (!sum) return null;
      if (how !== 'avg') return sum;
      const kind = dimKey(dimsOf(sum.u), true);
      return div(
        sum,
        num(
          vals.filter(
            (v) => !isDate(v) && !v.pct && dimKey(dimsOf(v.u), true) === kind,
          ).length,
        ),
        ctx,
      );
    },
  };
  let value = null;
  try {
    value = readExpr(expr, start, lineCtx, paint);
  } catch (e) {
    // A line this can't read has no answer; it never takes the sheet, or
    // Fil around it, down ("5 5 (" once did).
    line.kind = 'error';
    line.error =
      e instanceof CalcError ? e.message : 'That can’t be worked out.';
    // Money in another currency, before the day's rates are in.
    if (lineCtx.needsRates) line.waits = true;
  }
  ctx.needsRates ||= lineCtx.needsRates;
  ctx.usedRates ||= lineCtx.usedRates;
  if (lineCtx.into) ctx.into = lineCtx.into;
  // A line that's only a sum is a subtotal: Fil draws it under a rule.
  if (value && SUBTOTAL.test(expr)) line.subtotal = true;
  if (value) {
    line.kind = 'value';
    line.value = value;
    line.answer = show(value, ctx.now);
    if (lineCtx.uses) line.derived = true;
    if (lineCtx.sums) line.sums = true;
  }
  if (name) {
    line.name = name;
    if (value) ctx.vars.set(name, value);
  }
  return finish();
}

/** The value of expression `s` (at `base` in its line), its tokens
    painted as they're read. */
function readExpr(s, base, ctx, paint) {
  const as = AS_PCT.exec(s);
  if (as) {
    paint(base + as.index, base + as.index + as[0].length, 'o');
    const a = readExpr(s.slice(0, as.index), base, ctx, paint);
    const b = readExpr(
      s.slice(as.index + as[0].length),
      base + as.index + as[0].length,
      ctx,
      paint,
    );
    if (!a || !b) return a || b;
    if (isDate(a) || isDate(b)) fail('A date isn’t a percentage of anything.');
    const r = div(a, alike(a, b, ctx), ctx);
    if (!plain(r)) fail('Those aren’t the same kind of amount.');
    return num(r.n, true);
  }
  const ow = OF_WHAT.exec(s);
  if (ow) {
    const at = base + ow.index + ow[0].indexOf(ow[1]);
    paint(base + ow.index, base + s.length, 'o');
    const a = readExpr(s.slice(0, ow.index), base, ctx, paint);
    const p = readExpr(ow[1], at, ctx, paint);
    if (!a || !p) return a;
    if (!p.pct) fail('“Of what” needs a percentage.');
    const way = ow[2].toLowerCase();
    return div(
      a,
      num(way === 'of' ? p.n : way === 'off' ? 1 - p.n : 1 + p.n),
      ctx,
    );
  }
  const tokens = tokenize(s, base);
  const vars = ctx.vars;
  const merged = mergeNames(tokens, vars);
  const reader = new Reader(merged, ctx);
  // A line that starts with an operator goes on from the line above:
  // "+ 9% GST", "* 12", "- $40" (not "-5", a negative number).
  let from = null;
  if (base === ctx.start && GOES_ON.test(s)) {
    from = ctx.prev();
    if (from) ctx.uses = true;
  }
  const v = reader.line(from);
  for (const t of merged) if (t.k) paint(t.s, t.e, t.k);
  return v;
}

/** Words that together are a name ("monthly rent") as one token. */
function mergeNames(tokens, vars) {
  if (!vars.size) return tokens;
  const longest = Math.max(...[...vars.keys()].map((k) => k.split(' ').length));
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    let hit = null;
    for (let n = Math.min(longest, tokens.length - i); n >= 1; n--) {
      const run = tokens.slice(i, i + n);
      if (!run.every((t) => t.t === 'word' || (t.t === 'num' && t !== run[0])))
        continue;
      const key = run.map((t) => (t.t === 'num' ? String(t.v) : t.v)).join(' ');
      if (vars.has(key)) {
        hit = { t: 'word', v: key, raw: key, s: run[0].s, e: run.at(-1).e };
        i += n - 1;
        break;
      }
    }
    out.push(hit || tokens[i]);
  }
  return out;
}

/** `vals` added up, money in the first's currency: the ones that measure
    what the first amount with units does (plain numbers when none has
    any); null when none do. */
function sumOf(vals, ctx) {
  const list = vals.filter((v) => !isDate(v) && !v.pct);
  const first = list.find((v) => v.u.length) || list[0];
  if (!first) return null;
  const kind = dimKey(dimsOf(first.u), true);
  let sum = null;
  const curs = new Set();
  for (const v of list) {
    if (dimKey(dimsOf(v.u), true) !== kind) continue;
    try {
      sum = sum ? add(sum, v, ctx) : v;
      const c = curOf(dimsOf(v.u));
      if (c) curs.add(c);
    } catch (e) {
      if (!(e instanceof CalcError)) throw e;
    }
  }
  // Money in more than one currency comes to the sheet's (or your own).
  const to = ctx.into || ctx.home;
  if (
    sum &&
    curs.size > 1 &&
    to &&
    lone(sum.u) &&
    isCur(sum.u[0][0]) &&
    sum.u[0][0].cur !== to
  )
    try {
      return convert(sum, [[CUR_UNIT.get(to), 1]], ctx);
    } catch (e) {
      if (!(e instanceof CalcError)) throw e;
    }
  return sum;
}

/** What the amounts typed in come to, as Soulver's total at the foot:
    two or more of one kind, sums and subtotals left out, on a sheet that
    works nothing else out from its own lines (no name or line going on
    from another, which the total would seem to contradict). Money in
    more than one currency comes to the sheet's or yours (sumOf).
    { value, answer, count } or null. */
function sheetTotal(lines, ctx) {
  const vals = lines.filter(
    (l) => l.kind === 'value' && !l.sums && !isDate(l.value) && !l.value.pct,
  );
  if (vals.length < 2 || lines.some((l) => (l.derived && !l.sums) || l.name))
    return null;
  // Amounts of different kinds (money and kilometres) have no one total.
  if (
    new Set(
      vals
        .filter((l) => l.value.u.length)
        .map((l) => dimKey(dimsOf(l.value.u), true)),
    ).size > 1
  )
    return null;
  const sum = sumOf(
    vals.map((l) => l.value),
    ctx,
  );
  return sum
    ? { value: sum, answer: show(sum, ctx.now), count: vals.length }
    : null;
}

/** Runs of the same class: [start, end, k]. */
function runs(text, cls) {
  const out = [];
  for (let i = 0; i < text.length; ) {
    let j = i + 1;
    while (j < text.length && cls[j] === cls[i]) j++;
    out.push([i, j, cls[i]]);
    i = j;
  }
  return out;
}

/** Sheet `text` with each line's answer after it ("Rent $1,200 = $1,200"),
    for a model or an agent to read. */
export function withAnswers(text, opts) {
  const { lines, total } = evaluate(text, opts);
  const out = lines.map((l) =>
    l.answer ? `${l.text.replace(/\s+$/, '')}  → ${l.answer}` : l.text,
  );
  if (total) out.push('', `Total: ${total.answer}`);
  return out.join('\n');
}

/** The ECB's daily reference rates (eurofxref-daily.xml) as a sheet's
    `rates`: { base: 'EUR', date, rates: { USD: 1.08, … } }, or null. */
export function readEcbRates(xml) {
  const rates = {};
  for (const m of String(xml).matchAll(
    /currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g,
  ))
    if (CURRENCIES[m[1]]) rates[m[1]] = +m[2];
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1] || null;
  return Object.keys(rates).length ? { base: 'EUR', date, rates } : null;
}

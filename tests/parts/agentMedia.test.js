import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from 'linkedom';
import { resolveAgentMedia, MAX_AGENT_MEDIA } from '../../server/agentMedia.js';
import { agentTexts } from '../../server/code.js';
import { generationInput } from '../../server/higgsfield.js';
import {
  MAKE,
  pagePictures,
  planPictures,
  markAll,
  makingText,
  shapeOf,
  sizeOf,
  appPictures,
  makeAddress,
  pricedItems,
  withShown,
} from '../../src/backend/design/agentMedia.js';
import { cleanPictures } from '../../src/backend/design/reactFrame.js';

const pictures = [
  {
    tag: 'img',
    alt: 'Roasted beans',
    kind: 'asset',
    src: 'facet:asset/66666666-6666-4666-8666-000000000099',
  },
  { tag: 'video', alt: '', kind: 'empty', src: '' },
];

test('a plan keeps real targets, one item each, at most four', () => {
  const item = (o) => ({
    kind: 'image',
    prompt: 'A cup of coffee',
    alt: 'A cup',
    name: 'Cup',
    shape: '1:1',
    transparent: false,
    target: null,
    ...o,
  });
  const out = resolveAgentMedia(
    {
      edit: false,
      media: [
        item({ target: 0 }),
        item({ target: 0, prompt: 'Again' }),
        item({ target: 9 }),
        item({ prompt: ' ' }),
        item({}),
        item({}),
        item({}),
      ],
    },
    pictures,
  );
  assert.equal(out.media.length, MAX_AGENT_MEDIA);
  assert.deepEqual(
    out.media.map((x) => x.target),
    [0, null, null, null],
  );
  assert.equal(out.edit, true);
});

test('new pictures only in the spots there: no edit; a picture becoming a video: an edit', () => {
  const swap = resolveAgentMedia(
    {
      edit: false,
      media: [
        {
          kind: 'image',
          target: 0,
          prompt: 'A person listening to music',
          alt: 'Listener',
          name: 'Hero',
          shape: '4:3',
          transparent: true,
        },
      ],
    },
    pictures,
  );
  assert.equal(swap.edit, false);
  assert.equal(swap.media[0].transparent, true);
  assert.equal(swap.media[0].ar, '4:3');
  const video = resolveAgentMedia(
    {
      edit: false,
      media: [
        {
          kind: 'video',
          target: 0,
          prompt: 'Coffee poured',
          alt: 'Pour',
          name: 'Pour',
          shape: '16:9',
          transparent: true,
        },
      ],
    },
    pictures,
  );
  assert.equal(video.edit, true);
  assert.equal(video.media[0].transparent, false);
  assert.equal(
    resolveAgentMedia(
      {
        edit: false,
        media: [
          {
            kind: 'video',
            target: 1,
            prompt: 'Waves',
            alt: 'Waves',
            name: 'Waves',
            shape: '16:9',
            transparent: false,
          },
        ],
      },
      pictures,
    ).edit,
    false,
  );
  assert.deepEqual(resolveAgentMedia({ edit: false, media: [] }, pictures), {
    edit: true,
    media: [],
    look: [],
  });
});

test('the planner reads the page’s pictures: what each shows, its heading, the selected one’s shape', () => {
  const doc = new DOMParser().parseFromString(
    `<!doctype html><html><body><h1>Lumen Coffee</h1><img data-fil-id="a" src="facet:asset/66666666-6666-4666-8666-000000000099" alt="Roasted beans"><h2>Visit</h2><img data-fil-id="b" src="facet:slot" alt="Our shop" width="300" height="300"><img data-fil-id="c" src="https://x.test/p.jpg"><video data-fil-id="d" aria-label="Pouring"></video></body></html>`,
    'text/html',
  );
  const list = pagePictures(doc, {
    selected: 'a',
    box: [617, 463],
    clear: true,
  });
  assert.deepEqual(
    list.map((p) => [p.id, p.tag, p.kind, p.ar || '', p.heading, !!p.selected]),
    [
      ['a', 'img', 'asset', '4:3', 'Lumen Coffee', true],
      ['b', 'img', 'empty', '1:1', 'Visit', false],
      ['c', 'img', 'external', '', 'Visit', false],
      ['d', 'video', 'empty', '', 'Visit', false],
    ],
  );
  assert.equal(list[0].clear, true);
  assert.equal(list[3].alt, 'Pouring');
  assert.ok(planPictures(list).every((p) => !('id' in p) && !('src' in p)));
  assert.equal(shapeOf(1920, 1080), '16:9');
  assert.deepEqual(sizeOf('3:4'), [300, 400]);
});

test('the code agent is told where each goes, marked to be filled', () => {
  const media = markAll([
    { kind: 'image', target: 0, alt: 'A listener', ar: '4:3' },
    { kind: 'image', target: null, alt: 'A portrait', ar: '1:1' },
    { kind: 'video', target: null, alt: 'Coffee poured', ar: '16:9' },
  ]);
  assert.deepEqual(
    media.map((x) => x.mark),
    ['m1', 'm2', 'v1'],
  );
  const text = makingText(media, pictures);
  const [one, two, three] = text.split('\n');
  assert.match(
    one,
    new RegExp(
      `in place of the picture <img src="facet:asset/[^"]+" alt="Roasted beans">.*add ${MAKE}="m1"`,
    ),
  );
  assert.match(
    two,
    new RegExp(`write <img src="facet:slot" ${MAKE}="m2" alt="A portrait">`),
  );
  assert.match(
    three,
    new RegExp(
      `write <video ${MAKE}="v1" autoplay muted loop playsinline></video>`,
    ),
  );
  assert.doesNotMatch(three, /src=/);
  assert.match(
    makingText(
      markAll([{ kind: 'video', target: 0, alt: 'Pour', ar: '16:9' }]),
      pictures,
    ),
    /Replace it with <video data-fil-make="v1"/,
  );
});

test('what it makes goes with a code run only, and reaches the agent', () => {
  const run = generationInput(
    {
      medium: 'code',
      model: 'claude-sonnet-5-5',
      prompt: 'Add portraits',
      making: '- m1: a picture of a portrait',
    },
    {},
  );
  assert.equal(run.input.making, '- m1: a picture of a portrait');
  assert.throws(
    () =>
      generationInput(
        { medium: 'image', model: 'nano-banana-2.1', prompt: 'x', making: 'y' },
        {},
      ),
    /too long/,
  );
  const said = agentTexts({ making: '- m1: a picture of a portrait' }).join(
    '\n',
  );
  assert.match(said, /data-fil-make/);
  assert.match(said, /<making>\n- m1: a picture of a portrait\n<\/making>/);
  assert.deepEqual(agentTexts({}), []);
});

const APP = `<!doctype html><html><head><title>PULSEWAY</title>
<script type="application/json" data-fil-data>
${JSON.stringify({
  site: { name: 'PULSEWAY' },
  images: {
    stone: 'facet:asset/33333333-3333-4333-8333-000000000001',
    stoneAlt: 'A pebble',
    yoga: 'facet:slot',
    yogaAlt: 'A woman stretching',
  },
  team: [{ name: 'Ana', photo: 'facet:slot', photo_alt: 'Ana smiling' }],
})}
</script></head><body><div id="root"></div>
<script type="text/fil-module" data-fil-module="src/App.jsx">
export default function App() {
  return <main><img src="facet:asset/55555555-5555-4555-8555-000000000001" alt="Runner at dawn" /><video src="facet:slot" autoPlay /></main>;
}
</script></body></html>`;

test('an app’s pictures are the addresses its data and code write, with what each shows', () => {
  const list = appPictures(APP);
  assert.deepEqual(
    list.map((p) => [p.id, p.tag, p.kind, p.alt, p.heading]),
    [
      ['data:images.stone', 'img', 'asset', 'A pebble', ''],
      ['data:images.yoga', 'img', 'empty', 'A woman stretching', ''],
      ['data:team.0.photo', 'img', 'empty', 'Ana smiling', 'Ana'],
      ['src/App.jsx:2', 'img', 'asset', 'Runner at dawn', ''],
      ['src/App.jsx:2', 'video', 'empty', '', ''],
    ],
  );
  assert.deepEqual(
    list.map((p) => p.altAt || null),
    ['images.stoneAlt', 'images.yogaAlt', 'team.0.photo_alt', null, null],
  );
  assert.ok(
    planPictures(list).every(
      (p) => !('id' in p) && !('src' in p) && !('altAt' in p),
    ),
  );
});

test('in an app, the agent writes each made picture’s own address where it goes', () => {
  const list = appPictures(APP);
  const media = markAll([
    {
      kind: 'image',
      target: 0,
      alt: 'A moon over books',
      ar: '1:1',
      transparent: true,
    },
    { kind: 'image', target: 1, alt: 'A child reading', ar: '3:4' },
    { kind: 'image', target: null, alt: 'A lamp', ar: '4:3' },
  ]);
  assert.equal(makeAddress('k3x', 'm1'), 'facet:slot#k3xm1');
  const [one, two, three] = makingText(media, list, { app: 'k3x' }).split('\n');
  assert.match(
    one,
    /in place of the picture at "facet:asset\/33333333[^"]+"\. Write "facet:slot#k3xm1" in place of that address/,
  );
  assert.match(one, /a cutout on a transparent background/);
  assert.match(
    two,
    /in the empty spot "facet:slot" for "A woman stretching" \(the data's images\.yoga\)\. Write "facet:slot#k3xm2"/,
  );
  assert.match(
    three,
    /new spot\. Where it goes, show an <img> whose src is "facet:slot#k3xm3"/,
  );
  assert.doesNotMatch(three, /data-fil-make/);
  assert.equal(
    appPictures(APP.replace('"facet:slot"', '"facet:slot#k3xm2"'))[1].kind,
    'empty',
  );
});

test('each item is priced on its model, a cutout on one that draws a clear background, a new video spot too', () => {
  const models = [
    { id: 'nano-banana-2.1', name: 'Nano Banana 2.1' },
    {
      id: 'gpt-image-2.5-flare',
      name: 'GPT Image 2.5 Flare',
      transparent: true,
    },
  ];
  const images = {
    models,
    costOf: (m, o) => (m.transparent ? 9 : 4) + (o.clear ? 1 : 0),
  };
  const videos = {
    models: [{ id: 'seedance-2', name: 'Seedance 2' }],
    costOf: () => 30,
  };
  const items = pricedItems(
    [
      {
        kind: 'image',
        target: 0,
        prompt: 'A pebble on a transparent background',
        alt: 'Pebble',
        ar: '1:1',
        transparent: true,
      },
      {
        kind: 'image',
        target: null,
        prompt: 'A lamp',
        alt: 'Lamp',
        ar: '4:3',
        transparent: false,
      },
      {
        kind: 'video',
        target: null,
        prompt: 'Waves',
        alt: 'Waves',
        ar: '16:9',
        transparent: false,
      },
    ],
    appPictures(APP),
    { images, videos, last: { image: 'nano-banana-2.1', video: 'seedance-2' } },
  );
  assert.deepEqual(
    items.map((x) => [
      x.mark,
      x.model.id,
      x.clear,
      x.cost,
      x.src.slice(0, 12),
      x.at,
      x.altAt || null,
    ]),
    [
      [
        'm1',
        'gpt-image-2.5-flare',
        true,
        10,
        'facet:asset/',
        'data:images.stone',
        'images.stoneAlt',
      ],
      ['m2', 'nano-banana-2.1', false, 4, '', null, null],
      ['v1', 'seedance-2', false, 30, '', null, null],
    ],
  );
});

test('an app’s pictures as its page shows them: a spot showing nothing, one set free over its card, the rest not shown', () => {
  const STONE = 'facet:asset/33333333-3333-4333-8333-000000000001';
  const own = appPictures(APP);
  const shown = cleanPictures([
    {
      tag: 'img',
      src: 'https://x.test/library/ws/job/output-0?token=a',
      alt: 'A pebble',
      at: 'src/components/ChartCard.jsx:7',
      cls: 'chart-card__stone',
      w: 240,
      h: 240,
      free: true,
      heading: 'Reading streak',
    },
    {
      tag: 'img',
      src: '',
      alt: '',
      at: 'src/components/PhotoCard.jsx:3',
      cls: '',
      w: 300,
      h: 400,
      heading: '',
    },
    {
      tag: 'img',
      src: 'data:slot',
      alt: 'A woman stretching',
      at: 'src/App.jsx:4',
      w: 400,
      h: 300,
    },
    { evil: 1, tag: 'script', src: { x: 1 }, at: '"><img', w: -5 },
  ]);
  assert.equal(shown[3].tag, 'img');
  assert.equal(shown[3].at, '');
  assert.equal(shown[3].w, 0);
  const byPath = new Map([['https://x.test/library/ws/job/output-0', STONE]]);
  const addressOf = (src) =>
    /^facet:/.test(src)
      ? src
      : /^data:slot/.test(src)
        ? 'facet:slot' + src.slice(9)
        : byPath.get(src.split('?')[0]) || '';
  const list = withShown(own, shown, addressOf);
  assert.deepEqual(
    list.map((p) => [
      p.id,
      p.kind,
      p.free || false,
      p.hidden || false,
      p.ar || '',
    ]),
    [
      ['data:images.stone', 'asset', true, false, '1:1'],
      ['shown:src/components/PhotoCard.jsx:3', 'empty', false, false, '3:4'],
      ['data:images.yoga', 'empty', false, false, '4:3'],
      ['shown:3', 'empty', false, false, ''],
      ['data:team.0.photo', 'empty', false, true, ''],
      ['src/App.jsx:2', 'asset', false, true, ''],
      ['src/App.jsx:2', 'empty', false, true, ''],
    ],
  );
  assert.equal(list[0].heading, 'Reading streak');
  assert.ok(
    planPictures(list).every(
      (p) => !('at' in p) && !('cls' in p) && !('src' in p),
    ),
  );
  const line = makingText(
    markAll([{ kind: 'image', target: 1, alt: 'A child reading', ar: '3:4' }]),
    list,
    { app: 'k3x' },
  );
  assert.match(
    line,
    /for the picture the app shows with no src now \(written in src\/components\/PhotoCard\.jsx\)\. Give it the src "facet:slot#k3xm1", written where its src comes from/,
  );
  assert.equal(withShown(own, [], addressOf), own);
});

test('a picture’s description is said to the planner but never written over', () => {
  const text = APP.replace(
    '"photo":"facet:slot","photo_alt":"Ana smiling"',
    '"photo":"facet:slot","description":"Ana runs the shop"',
  );
  const ana = appPictures(text).find((p) => p.id === 'data:team.0.photo');
  assert.equal(ana.alt, 'Ana runs the shop');
  assert.equal(ana.altAt, undefined);
});

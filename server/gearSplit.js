import { claude } from './anthropic.js';
import sharp from 'sharp';
import {
  GEAR_SLOTS,
  SPLIT_KINDS,
  GEAR_AIMS,
  MAX_GEAR,
  resolveGear,
} from './gearPlan.js';

/* Before a character is made in 3D with its gear apart (gearPlan.js),
   Claude Sonnet 5.5 looks at its picture once and writes the prompts: the
   body redrawn as a T-pose turnaround without the gear (three
   views, so Tripo sees the back), and each piece drawn alone. It also says
   where each piece is worn, how long it is next to the character, where
   it's held and which way it points, for equipping it after. */

const BODY_GUIDE = `The body's prompt asks an image model to redraw the character in the reference picture as a clean turnaround sheet without its gear: exactly three full-body views side by side on one shared baseline, left to right: the front; a side profile facing the right edge of the image; the back. It is the same character at the same scale in the same strict, symmetrical T-pose in every view. It removes every piece of gear by name, leaving the hands empty, and rebuilds the clothing or armour naturally where they were. The T-pose: arms held straight out to the sides at shoulder height, elbows straight, palms facing down, hands open with all five fingers visibly separated and spread; legs straight, feet shoulder-width apart, flat and pointing forward; head level, looking straight ahead. In the side profile the arms point straight at and away from the viewer, seen end-on and foreshortened, never stretched forward or back. The views are evenly spaced with clear empty space between and around them; no arm or hand reaches into another view. It keeps the design exactly, naming what to keep: the face (shape, eyes, brows, nose, lips, skin tone, age, expression), hair colour and length, the clothes or armour piece by piece, colours, materials, markings, wear and proportions; long hair falls behind the shoulders, clear of the face. It ends with: a plain light grey background, flat, even, diffuse light from the front, no cast shadows, no floor or ground line, matte surfaces with no glossy highlights, nothing cropped, no text, labels or other figures. Six to nine sentences.`;

const GEAR_GUIDE = `Each piece's prompt asks an image model to draw only that piece from the reference picture, alone, whole and centred on a plain light grey background, as a standalone equipment reference: a weapon upright, its point or head at the top and its grip or pommel at the bottom; a shield seen straight from the front; a bag, quiver or scabbard from the front. No hand, arm, character, other gear or text. The same design, shape, colours, materials, markings and wear as in the reference, filling most of the frame, with flat even light, no cast shadow and matte surfaces. Two to three sentences.`;

const SYSTEM = `You prepare a character picture for 3D, the way game studios do: the body and its gear are made as separate models, then the gear is equipped on the body's skeleton. A sword made as part of the body fuses into it, bends with the arm and can't be held; made alone, it stays straight in the hand.

Look at the picture and the user's prompt (which may be empty, or may say which character or which gear).

Gear is what the character holds, or carries strapped over its body: weapons (swords, axes, maces, daggers, staffs, spears, bows, guns), shields, quivers, backpacks and bags, scabbards and sheathed weapons. Armour, helmets, clothes, belts, capes, cloaks, shoulder mantles, hair and jewellery stay on the body: a cape made apart is rigid and cuts through the legs as they move, so the turnaround keeps it. Leave out anything small (rings, pendants, pouches smaller than a hand) and anything not clearly visible. At most ${MAX_GEAR} pieces, the biggest first; a character with no gear has an empty list.

Write the body's prompt. ${BODY_GUIDE}

For each piece:
- name: what it is, in one to three words ("Longsword", "Kite shield", "Red cape").
- kind: ${SPLIT_KINDS.join(', ')}.
- slot: where it's worn: ${Object.keys(GEAR_SLOTS).join(', ')}. right_hand is the character's own right hand (on the viewer's left when it faces the viewer). A shield strapped to an arm goes on that forearm; a quiver, backpack or weapon sheathed on the back goes on the back; a sheathed sword or bag at a hip goes on that hip. A weapon with no clear hand goes in the right hand, a shield on the left forearm.
- size: its length along its own up direction as the prompt draws it (a sword from pommel to tip, a shield top to bottom, a quiver base to rim), as a share of the character's full height, judged against the character in the picture: a longsword about 0.55, a dagger 0.2, a round shield 0.4, a quiver 0.3.
- grip: for a held piece, where the hand closes on it, from its bottom end (0) to its top (1): a sword or axe about 0.08, a staff or spear 0.4, a bow 0.5; otherwise 0.5.
- aim: for a held piece, how it comes out of the fist: forward when its top comes out of the thumb's side (the usual hold: swords, axes, staffs, spears, torches, bows), reverse for a reverse grip (a dagger held point down); otherwise forward.
- prompt: ${GEAR_GUIDE}

The subject names the character in a few words, by its name when the picture's name or the prompt gives one ("The Ashen Knight", "Young summoner"). The note tells the user in one short sentence what you split off, for example "Took the longsword and kite shield off the knight to equip after."`;

const GEAR = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    kind: { type: 'string', enum: SPLIT_KINDS },
    slot: { type: 'string', enum: Object.keys(GEAR_SLOTS) },
    size: { type: 'number' },
    grip: { type: 'number' },
    aim: { type: 'string', enum: GEAR_AIMS },
    prompt: { type: 'string' },
  },
  required: ['name', 'kind', 'slot', 'size', 'grip', 'aim', 'prompt'],
  additionalProperties: false,
};
const SCHEMA = {
  type: 'object',
  properties: {
    subject: { type: 'string' },
    body: {
      type: 'object',
      properties: { prompt: { type: 'string' } },
      required: ['prompt'],
      additionalProperties: false,
    },
    gear: { type: 'array', items: GEAR },
    note: { type: 'string' },
  },
  required: ['subject', 'body', 'gear', 'note'],
  additionalProperties: false,
};

// What Claude sees: the picture at most 1568 px on its long edge.
const PLAN_PX = 1568;
// Sonnet 5.5 list prices, USD per million tokens.
const PRICE = { in: 2, out: 10 };

/** The split of `image` (bytes), given the user's `prompt` and the name
    its node goes by (a character's, often): { subject,
    body, gear: [{ name, kind, slot, size, grip, aim, prompt }], note,
    usage }. Throws (status 400) when Claude declines or finds no body. */
export async function planGear({ image, prompt = '', name = '' }) {
  const client = claude({ timeout: 90000, maxRetries: 1 }, 'gear-split');
  const shown = await sharp(image)
    .rotate()
    .resize(PLAN_PX, PLAN_PX, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 88 })
    .toBuffer();
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 8000,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: shown.toString('base64'),
            },
          },
          {
            type: 'text',
            text: [
              String(name || '').trim() &&
                `The picture is called “${String(name).trim().slice(0, 120)}”.`,
              String(prompt || '').trim()
                ? `The user's prompt:\n${String(prompt).trim()}`
                : 'The user gave no prompt.',
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ],
      },
    ],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to split this picture.'), {
      status: 400,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const plan = resolveGear(JSON.parse(text));
  if (!plan)
    throw Object.assign(
      new Error('There’s no character in this picture to split.'),
      { status: 400 },
    );
  const u = message.usage || {};
  const usd =
    ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25) *
      (PRICE.in / 1e6) +
    (u.cache_read_input_tokens || 0) * (PRICE.in / 10 / 1e6) +
    (u.output_tokens || 0) * (PRICE.out / 1e6);
  return {
    ...plan,
    usage: {
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      usd: Math.round(usd * 1e6) / 1e6,
    },
  };
}

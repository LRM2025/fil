/* Image templates: a kind of image made well, chosen on an Image node
   (None by default) or picked when its prompt names one ("Create YouTube
   cover"). Each is a skill (a SKILL.md) saying how that kind of image is
   made and what it needs. On Generate, the review (server/review.js) reads
   it with the node's words and references and proposes takes to pick from,
   suggesting what's missing (a title, a subject) and offering to make a
   portrait first; it also writes this run's own skill from it, which joins
   the canvas as a document wired into the node, to edit and reuse. */

const YOUTUBE = `---
name: youtube-cover
description: Makes YouTube covers (thumbnails) at 16:9 that read at a glance on a phone feed: one big title, one face or subject, one idea. Use for YouTube covers, thumbnails and video title cards.
---
# YouTube cover

## Inputs
- Title: the words on the cover. Use two to five of them; cut a long title to its hook rather than shrinking the type. Render it exactly as given.
- Subject: what the video is about. It decides the one visual beside or behind the title.
- Portrait (optional): a photo of the creator. Keep their face, hair and skin tone exactly as in the photo.

## Layout
- 16:9. Design for 160 px wide: if it doesn't read there, it doesn't work.
- One focal point. With a portrait, the face takes the right 40 to 50% of the frame, cut at the chest, looking at the camera or at the title, with an expression that fits the topic (surprise, focus, delight).
- The title on the other side in two or three lines, about a third of the height, in a heavy condensed sans-serif, tightly leaded.
- Keep the bottom-right corner clear: YouTube shows the video length there.

## Look
- Strong contrast between the title and what's behind it: a thick dark outline, a drop shadow or a solid colour block.
- Two or three saturated colours that hold up in light and dark feeds; complementary pairs (yellow and purple, orange and blue, red and cyan) work well.
- One visual of the subject (an object, a screen, a symbol or a before-and-after split), bigger than feels natural.
- A crisp rim light separating the face from a simple, graphic or softly blurred background.

## Avoid
More than one idea, small or thin text, sentences, busy backgrounds, and anything near the edges.

## Prompt template
YouTube thumbnail, 16:9. [With a portrait: the person in the reference photo, keeping their face, hair and skin tone exactly, on the right, chest-up, EXPRESSION, crisp rim light.] Bold title text "TITLE" on the left in a heavy condensed sans-serif with a thick dark outline, COLOUR on COLOUR. Beside it, one large visual of SUBJECT. Simple graphic background in PALETTE. High contrast, saturated, sharp, readable at small size, bottom-right corner left clear.`;

const CHARACTER = `---
name: character-sheet
description: Makes character sheets: one character shown in front, three-quarter, side and back views at the same scale, with expressions and colour swatches, ready to model or animate. Use for character sheets, turnarounds, model sheets and character designs to build in 3D.
---
# Character sheet

## Inputs
- Character: who they are and how they look (age, build, outfit, colours, props).
- Style (optional): the art style, such as stylised 3D, anime, painterly or flat.

## Layout
- A wide sheet (16:9). The full-body views in one row on a shared baseline: front, three-quarter, side, back, all at the same height and scale, in a relaxed A-pose with arms slightly away from the body and empty hands.
- Below or beside them: three to four head close-ups with different expressions, and a row of colour swatches for skin, hair and each main material.
- A plain light grey background with flat, even light and no cast shadows, so every view can be cut out.

## Consistency
Every view is the same character: identical proportions, outfit, colours, hair and props, nothing cropped. Props are held in the expression panel only, never in the turnaround views.

## Avoid
Dynamic poses in the turnaround, perspective distortion, scenery, text other than short view labels, and views of different sizes.

## Prompt template
Character sheet of CHARACTER in STYLE. A row of four full-body views at the same scale on one baseline: front, three-quarter, side and back, in a relaxed A-pose, arms slightly away from the body, empty hands. Below: three head close-ups showing EXPRESSIONS, and colour swatches for the skin, hair and outfit. Plain light grey background, flat even studio light, clean and consistent, nothing cropped.`;

const WEB = `---
name: web-design
description: Makes website and landing page designs as a flat screenshot of the whole page at desktop width, with real copy and a clear visual system. Use for web designs, landing page mockups, website concepts and app marketing pages.
---
# Web design

## Inputs
- Product: its name and what it is, for whom.
- Sections (optional): the sections in order, or the copy to use.
- Style (optional): the visual direction, palette or a brand to match.

## Layout
- A flat screenshot of the entire page from top to bottom at 1440 px wide, no browser chrome, device frame or perspective.
- Sections in order: navigation (logo, four or five links, one button), hero (a headline of six to ten words, a one-line subhead, a primary and a secondary button, and a product visual), logos or proof, three to six features, a testimonial, pricing or a call to action, and a footer.
- A 12-column grid with generous margins; one clear focal point per section.

## Look
- Two typefaces at most: a characterful display face for headlines and a clean sans-serif for text, with a strong size contrast.
- One accent colour used sparingly for actions; neutrals for everything else.
- Real, specific copy that fits the product. Never lorem ipsum. Spell every name exactly as given.
- Product visuals as UI screens, photos or illustrations in one consistent style.

## Avoid
Cramped sections, more than one accent colour, centred walls of text, and generic stock imagery.

## Prompt template
A flat full-page website design for PRODUCT, WHAT IT IS, shown as one screenshot from top to bottom at desktop width with no browser frame. Navigation with the PRODUCT wordmark; a hero with the headline "HEADLINE", a subhead and two buttons beside a product visual; then SECTIONS. STYLE: two typefaces, one accent colour, generous spacing on a 12-column grid, real copy.`;

const LOGO = `---
name: logo-design
description: Makes logo designs: a simple, distinctive mark and an exactly spelled wordmark on a plain background, that work at small sizes and in one colour. Use for logos, brand marks, app icons and wordmarks.
---
# Logo design

## Inputs
- Brand name: spelled exactly, with its capitalisation.
- What it does: the business or product, and the feeling it should give.
- Style (optional): geometric, hand-drawn, retro, luxury, playful and so on.

## Rules
- One idea: a symbol built from a single concept (the initial, a shape tied to what it does, or a negative-space trick). Recognisable at 16 px.
- A wordmark in one typeface that suits the symbol, set beside or below it with clear space.
- Flat vector shapes in one or two colours, with no gradients, textures, shadows or 3D unless asked.
- Centred on a plain white or light background with generous space around it. No mockups, no business cards, no extra text.

## Avoid
Clip art, overly detailed symbols, more than two colours, misspellings, and several logos in one image unless variations are asked for.

## Prompt template
A logo for BRAND, WHAT IT DOES. A simple flat vector symbol of CONCEPT beside the wordmark "BRAND" in a STYLE typeface, COLOURS on a plain white background, centred with generous space. Clean, distinctive, works at small sizes and in one colour.`;

const ILLUSTRATION = `---
name: illustration
description: Makes editorial and spot illustrations with one clear idea, a limited palette and a consistent shape language. Use for illustrations for articles, blog headers, empty states, onboarding and marketing.
---
# Illustration

## Inputs
- Subject: what it shows, and the idea it should get across.
- Style (optional): flat, line art, painterly, isometric, grainy and so on.

## Rules
- One idea told by one scene: a main figure or object, a clear action, and two or three supporting elements.
- A limited palette of three to five colours with one accent; consistent line weights and corner radii.
- A clear silhouette and focal point; generous negative space; a simple or no background.
- No text unless asked; if asked, render it exactly.

## Avoid
Clutter, photorealism, mixed styles, and visual clichés (lightbulbs for ideas, handshakes for deals).

## Prompt template
An editorial illustration of SUBJECT, showing IDEA through ACTION. STYLE, limited palette of PALETTE with one accent, consistent line weight, clear silhouette, generous negative space, simple background, no text.`;

const HEADSHOT = `---
name: headshot
description: Makes professional headshots of a real person from their photo, keeping their face exactly while improving light, framing, clothes and background. Use for headshots, profile photos, LinkedIn and team page portraits.
---
# Headshot

## Inputs
- Photo: a clear photo of the person. Their face, hair, skin tone, age and features stay exactly as in it.
- Setting (optional): the background, such as a grey studio, an office or outdoors.
- Look (optional): clothes and mood.

## Rules
- Head and shoulders, the eyes about a third from the top, a slight turn of the shoulders, looking into the camera with a natural, relaxed expression.
- A portrait lens look (around 85 mm) at eye level, the eyes tack sharp with catchlights, the background softly out of focus.
- A soft key light from one side and a gentle fill; natural skin texture, no smoothing or reshaping.
- Plain, well-fitting clothes in solid colours that suit the setting.

## Avoid
Changing the face, age, body or skin tone; heavy retouching; busy backgrounds; hands near the face; tilted horizons.

## Prompt template
A professional headshot of the person in the reference photo, keeping their face, hair, skin tone and features exactly as they are. Head and shoulders, slight turn, looking into the camera with a relaxed, confident expression. LOOK. SETTING background softly out of focus. Soft key light from the side, gentle fill, catchlights in the eyes, natural skin texture, 85 mm portrait lens look, sharp focus on the eyes.`;

/** Each template: what it's called (in full, and short for its chip), its
    icon, the shape it makes, the photo it takes
    (a reference image wired in: 'optional' or 'required'), the words in a
    prompt that pick it, and its skill. */
export const IMAGE_TEMPLATES = [
  {
    id: 'youtube',
    short: 'YouTube',
    icon: 'play',
    name: 'YouTube cover',
    blurb: 'A 16:9 thumbnail: one title, one face, one idea',
    ar: '16:9',
    photo: { label: 'Portrait', need: 'optional' },
    names:
      /\byou ?tube\b[^.]{0,40}\b(?:covers?|thumbnails?|thumbs?)\b|\b(?:covers?|thumbnails?)\b[^.]{0,30}\byou ?tube\b/i,
    skill: YOUTUBE,
  },
  {
    id: 'character',
    short: 'Character',
    icon: 'layers',
    name: 'Character sheet',
    blurb: 'Front, side and back views at one scale, with expressions',
    ar: '16:9',
    names:
      /\bcharacter (?:sheets?|turnarounds?|model sheets?|design sheets?)\b|\bturnaround sheet\b/i,
    skill: CHARACTER,
  },
  {
    id: 'web',
    short: 'Web',
    icon: 'frame',
    name: 'Web design',
    blurb: 'A full landing page at desktop width, with real copy',
    ar: '2:3',
    names:
      /\b(?:web ?site|web|landing[- ]page|home ?page|saas) (?:designs?|mock-?ups?|concepts?)\b/i,
    skill: WEB,
  },
  {
    id: 'logo',
    short: 'Logo',
    icon: 'spark',
    name: 'Logo design',
    blurb: 'A simple mark and an exact wordmark on plain white',
    ar: '1:1',
    names:
      /\blogos? (?:designs?|ideas?|concepts?|marks?|for)\b|\b(?:design|create|make|draw) (?:me )?(?:a |an |the |our |my )?(?:new |simple |minimal |modern )?logos?\b/i,
    skill: LOGO,
  },
  {
    id: 'illustration',
    short: 'Illustration',
    icon: 'palette',
    name: 'Illustration',
    blurb: 'One idea, a limited palette, a consistent style',
    ar: '4:3',
    // Too common a word to pick it from a prompt.
    names: null,
    skill: ILLUSTRATION,
  },
  {
    id: 'headshot',
    short: 'Headshot',
    icon: 'user',
    name: 'Headshot',
    blurb: 'A professional portrait from your photo',
    ar: '3:4',
    photo: { label: 'Photo', need: 'required' },
    names:
      /\bhead ?shots?\b|\b(?:linkedin|profile) (?:photo|picture|portrait)s?\b/i,
    skill: HEADSHOT,
  },
];

/** The template `id` names, or null (None). */
export const templateOf = (id) =>
  IMAGE_TEMPLATES.find((t) => t.id === id) || null;

/** The template a prompt names in so many words, or null. */
export const templateFor = (prompt = '') =>
  IMAGE_TEMPLATES.find((t) => t.names?.test(prompt)) || null;

/** What template `t` still needs on a node with `images` reference images:
    a required photo's label, or nothing. */
export const missingFor = (t, images = 0) =>
  t?.photo?.need === 'required' && !images ? [t.photo.label] : [];

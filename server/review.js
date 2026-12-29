import { claude } from './anthropic.js';
import sharp from 'sharp';
import {
  MODELS,
  imageTool,
  FORMAT_LABEL,
  durOf,
  defaultModel,
  asksTransparent,
} from './models.js';
import {
  TRIPO_INPUT,
  PREPARE_GUIDE,
  TURNAROUND_GUIDE,
  CLEAN_SHEET,
  sheetFacts,
} from './plan3d.js';

/* Before a run on the canvas starts (an image, video, 3D model, page or
   audio), Claude Sonnet 5.6 looks at what
   will be sent (model, settings, prompt, reference images, and what the
   result feeds) and judges it. A run set up well goes ahead. Otherwise the
   node asks a question with up to three proposals to pick from, best first,
   like Claude Code's questions: a better prompt, shape, length or model, or
   an image to make first and feed in, such as a clean turnaround for 3D or a
   start frame for a video. The user can also answer in their own words,
   which asks again with that direction. */

export const REVIEW_KINDS = ['image', 'video', '3d', 'code', 'audio'];
// The documents wired into a run, as much as a review (and a take's check)
// reads of them: a long story's last pages included.
export const NOTES_MAX = 24000;
const MAX_OPTIONS = 3;
// Pictures one page can have made for its sections, as Auto plans them.
const MAX_SECTIONS = 6;
// Files one request can be split into, a Code node each (a page's sections
// as HTML components), and what each one's own prompt holds beside the
// prompt they share.
export const MAX_PARTS = 16;
const PART_MAX = 800;
// Every shape and length any model offers; each option keeps its model's.
const every = (key) => [
  ...new Set(
    Object.values(MODELS).flatMap((l) => l.flatMap((m) => m[key] || [])),
  ),
];
const ARS = every('ar');
// Models that make something from a prompt: not the upscaler, the
// background remover or Tripo's rig and animate, which take a finished file,
// nor a retired model.
const makers = (kind) =>
  (MODELS[kind] || []).filter((m) => !imageTool(m) && !m.post && !m.retired);
const MAKERS = REVIEW_KINDS.flatMap((k) => makers(k).map((m) => m.id));
/** Models of `kind` that can run with the server keys `on` has, and the image
    models that can make a prepared image: `first` (the model the user's new
    image nodes start on), then the image default, then reference-taking
    ones. Every image made first is made on the one that leads. */
export function runnable(kind, on, first) {
  const ready = (m) => on[m.provider || 'higgsfield'];
  const lead = [first, defaultModel('image').id];
  const rank = (m) => (lead.includes(m.id) ? lead.indexOf(m.id) : lead.length);
  const prep = makers('image')
    .filter(ready)
    .sort((a, b) => rank(a) - rank(b) || !!b.images - !!a.images);
  return { models: makers(kind).filter(ready), prepModels: prep };
}
// Prompts the reviewer writes, within what each kind's models take (a
// model's own limit when it has one).
const PROMPT_MAX = {
  image: 2000,
  video: 2000,
  '3d': 1000,
  code: 3000,
  audio: 2000,
};
// A run's own prompt, within its model's limit: an image's can carry a comic
// page's every panel and its words. Pictures made first stay at PROMPT_MAX.
const RUN_MAX = { ...PROMPT_MAX, image: 3000 };

const SINGLE_SHAPES = `"9:16" for a standing figure, "3:4" for a stocky one, "1:1" for a compact object or creature, "4:3" or "16:9" for a long one such as a horse or a car`;
const KIND_GUIDE = {
  image: `Image runs. A strong image prompt names the subject, composition and framing, style, lighting, palette, and any text to render, word for word. With reference images, it says what to take from each (the character, the product, the style or the layout) and what to change. A one-line request such as "Create a char sheet." leaves the layout, views, background and style to chance: write them out.

When this image feeds a 3D node, it is the image the model is made from. ${TRIPO_INPUT} So it must be made for that. For a character, creature or vehicle, recommend a clean turnaround, which Tripo models from every side. ${CLEAN_SHEET} Offer one clean full-body view of the subject facing the viewer in a relaxed A-pose, on a plain light grey background with flat, even light, as the other option.

When this image feeds a video node, it is the clip's start frame: it should be the opening shot, framed and lit for the scene, at the video's shape.

Never propose prepare for an image run.`,
  video: `Video runs. A strong video prompt gives the subject, the action as it unfolds over the clip's length, the camera move and framing, the setting, lighting and mood, and any sound or dialogue. Too much action for the length looks rushed and too little looks frozen: suggest a length from the model's list when the action needs it.

With one reference image, the clip starts on it, so it must already be the opening shot: the right subject in the right setting, framed for the scene, at the video's shape. A character sheet, a turnaround, a cutout or product on a plain background, a collage, or a picture of a different scene makes a poor start frame. Then propose prepare: an image of the opening shot made from the references, at the video's aspect ratio, and write the video prompt as it should run from that frame. Several reference images guide the subject and style instead of starting the clip.`,
  code: `Page runs. A Code node writes one self-contained HTML page. A strong page prompt says what the page is for and who it's for, its sections in order with the real content (names, headings, copy, prices, links) that the user gave, the visual style (palette, type, layout, imagery, mood), and any interaction, animation or behaviour. Reference images are the page's look or its pictures (see below); pages to revise are earlier pages the model edits (see Changes to a page). Keep every name, word of copy and fact the user gave exactly, and never invent a brand they didn't ask for: new names, copy or a brand they ask for are written by the page model (see Changes to a page), or once for all of them when a request makes several files (see Several files). A model change is worth proposing only for a large, complex page or app on a faster model.

Changes to a page. With pages to revise, the model changes a page that exists. You see an outline of each (its parts and words in order, and what each of its pictures and drawings shows), and the page model reads the whole file, so it knows the page better than any prompt can say. A page pasted from the web (a page with a from address) is a copy of a site the person found: the page model makes the file new from a longer outline of it and pictures of it as it looks, following its layout, parts and look, rather than editing its HTML. Its pictures come with it: the page model shows each one from its address on the site, so a pasted page has its pictures, and needs new ones made only for a change that asks for new pictures or gives it a new subject (another kind of business, product or place): then its pictures show the old subject, so offer to make new ones first, as below. "This", "it" and "the page" mean that page, and everything below applies to it as to any other.
- A request with a clear goal is "go", however few its words ("switch it to a light theme", "rewrite it for a yoga studio", "add a pricing section", "animate it in on scroll"). So is one that says what to change without saying what to change it to ("new colours", "change the copy", "swap the icons"), and one that makes the page into another kind of file (motion design, slides, an article, an app), whose content is the page's: the page model picks what fits, what each slide or part takes from the page included. A new brand, names, numbers or copy asked for without saying what they become is just as clear: the same kind of business under a name, words and numbers the page model makes up. Never ask what the new brand is, what it does or what the page should become. A new brand keeps the subject, so the page's pictures still fit it. A different kind of business, product or place (a yoga studio or a coffee roaster in place of an agency) is a new subject: clear too, but a website or app with pictures then needs new ones, so answer "improve" and offer them as section images first, with the page run as it is as the other option. Answer "improve" only when it's unclear what to change, or when the change needs pictures made first; never only to add detail the page model can work out from the page, such as the new copy and what it covers, the colours or icons, or how things move and for how long.
- A rewritten prompt carries every change the person asked for, and so does every option, the options differing only in how. Never tell the model to keep anything they asked to change, or anything their change replaces: asking for new text means new words (written by the page model when they gave none), and a new subject means new words, pictures and drawings.
- Never invent values they didn't give: no palette or colour codes, fonts, copy, names, numbers or facts of your own. Name the change ("a light theme", "new copy for a yoga studio", "warmer colours") and leave its values to the page model, which writes them to fit the page. Words the person gave go in exactly. Any detail a rewrite adds comes from the page's outline, never made up.
- Visual style is how things are drawn (palette, type, layout, line, light, spacing, motion), never what they show. Keeping a page's style while changing its subject means pictures and drawings of the new subject, drawn the same way. Say so, naming the pictures and drawings in the outline that change (a coffee shop's cups and beans become a bike shop's bikes and tools), and never keep the old pictures, drawings or labels under the new words.
- Keep only what the person said to keep, and what their change plainly leaves alone (the words and pictures under new colours, the content of a page made into motion or another format). Say it in general terms ("every word and picture"). Never quote the page's words, names or numbers back in the prompt: the page model has them.
- Pictures in the outline are image files the page shows; drawings are drawn by its code (SVG, canvas, Three.js), which the page model redraws itself. When a website's or app's change needs new pictures, offer to make them first as section images, one for each picture that changes, at the shape it has on the page. Other formats take no pictures made first, and only reach pictures wired into them: with none wired in, a change of pictures means new ones the page model draws in code, so the prompt says so and never mentions pictures made for it, generated or wired in.

Several files. A Code node makes one file, but a request can ask for several: each section of a page as its own HTML component ("break it down into sections, each an HTML component", "a component for each section", "split it into components"), or a set of components it names. That is a clear goal, never a question about what they meant or what the result should be: answer "improve", since the run becomes several, with a first option whose parts are those files, each made by its own Code node as one HTML component. For a page's sections, one part for each section of the page in order, from its navigation to its footer, as its outline (or the design reference, or the documents, when there's no page) shows them, joining none and leaving none out unless they asked; at most ${MAX_PARTS}. Each part has a name of one to three words for its section ("Navigation", "Hero", "Stats", "Pricing") and a prompt that says which section of the page it makes, alone as one component, and what that section holds (its layout and the kinds of things in it, in general terms, never its words), under 500 characters. The option's prompt is what every part shares, sent after each part's own, so it's written for any one component of the set and never asks for the page or the other components: the change they asked for, applied to every component alike. The parts are made apart from each other and must still look like one product, so when they ask for a new brand, names, copy or colours, this prompt sets them once for all: the new brand's name and what it does, its palette (a few colours named, with hex codes), its typefaces, and a line on its voice. This is the one place you write values of your own. When they keep the page's words or look, it says so. A component can show the page's own pictures (the outline gives their addresses) but has none made for it, so unless they asked for new pictures, it keeps the page's. Parts take no pictures made first, so an option with parts has no prepare or sections. Its summary says what will be made (how many components, from what, with what change), and its question asks how to make them. Its summary says what will be made as the person would put it (an HTML component for each of the page's sections, in one new brand), never how the parts are made or why the brand is set once.
Sections of one page are still one file: making a page's sections clearer, or adding, removing or reordering sections, changes one page. Split only when they ask for each section, or the ones they name, to be a file of its own (a component, a separate file, a reusable piece). A React app already writes each section as its own component, in one app, so asking for React components, or a run that makes a React app, is one run and never parts: "go" when the node makes a React app. When they ask to break a page into sections without saying into what, the components come first and one page in clear sections is the second option; otherwise a request for components gets that one option, with no second.

A page looks finished with real pictures in it rather than placeholders, and it shows the images wired into it. An image of a whole website or app design is a layout reference the page follows; any other image (a product photo, a logo, a portrait) is content the page shows. Reference images made on the canvas by nodes that feed the page are pictures made for it, usually planned with it: each one's name says which picture it is (a hero shot, a feature image, a portrait), and the page model is told what each one shows, so the page prompt needn't say where each goes. Count them as the page's pictures, and a picture a design reference shows as made when one of them is it. They come attached in no particular order, so a page prompt never tells the page to use them in order or by number: each goes where what it shows belongs. Never offer to make a picture the page already has; with its pictures made, a page is set up well for them.
When a page that needs pictures has no reference images, or its references are neither a website or app design nor pictures made for it, offer to make images first (never for a page pasted from the web, which has its own, unless the change gives it a new subject):
- A page design (prepare): a flat screenshot of the whole page from top to bottom at a desktop width, aspect ratio "2:3", showing its layout, sections, type and colours with the real headings and copy. The node's reference images go into it, so describe what to take from them; it feeds the page as its layout reference, and the references stay on the page as content.
- Section images (sections): one image for each picture the page's sections show, at most the number the run allows (a hero shot, product photos, feature or service images, a team or testimonial portrait, a background), each at the shape it appears in ("16:9" or "21:9" for a hero or banner, "4:3", "3:2" or "1:1" for cards and features, "1:1" for portraits). Each prompt makes that one picture on its own, as a photograph or illustration, never a screenshot or a page layout, and every image shares one visual style so the page holds together. Set refs on an image that should show what a reference shows, such as the product in a photo.
  Each picture is either a photo that fills its frame edge to edge (a hero, a card's photo, a background) or a cutout: a person, product or object standing free of any backdrop, set over a coloured card, panel or shape, breaking out of or overlapping its card's edges, floating over the page background, or placed like a sticker (a product, a 3D object, a mascot). Set transparent on a cutout. Its prompt begins "A cutout on a transparent background:" and shows the subject alone, whole or cropped as the page shows it, with no backdrop, floor, scenery or shadow plate, in the same light and style as the other pictures; its shape is the subject's own ("3:4" or "9:16" for a standing person, "1:1" for a compact object). The page draws the card, colour or shape behind it in CSS, so never paint them into the picture, and never make a cutout of a photo that fills its frame. Icons, logos and app or social badges are UI the page draws, however sticker-like they look, so never a section image.
Offer each as its own option, recommending the one that suits the request; a design and its section images can also go together in one option. The page waits for these images and then starts, and the user sees the total cost before anything runs.
A screenshot of a website or app design shows its pictures, but the page can't take pixels out of a screenshot: without images of their own, those pictures become placeholders or flat colour. So when a design reference (or a request to recreate or match one) has pictures in it that no other reference is, such as a hero photo or illustration, background art or scenery, product shots, 3D renders, card images or portraits, recommend section images that recreate each one as the design shows it (its subject, composition, palette and light), at the shape it appears in, with refs: true so the image model sees the design. Look at how each sits in the design: a person or object over a coloured card or shape, overlapping a card's edge or a chart, or floating over the background is a cutout (transparent: true), while a photo with its own scenery filling its card is not. UI shown inside the design (a dashboard, an app screen, charts, forms, logos and icons) is drawn by the page in HTML and CSS, so it is never a section image; say so in the prompt. Skip section images only when the page is mostly text, the design has no pictures beyond UI, icons and flat colour, or the user asked to draw everything in code.
A Code node can also make an HTML component (one UI element on its own), HTML slides (a 16:9 deck clicked through one slide at a time), motion design (an animated piece that plays and loops on its own), an SVG illustration, a Three.js scene (a real-time 3D scene), an article in Markdown (headings, paragraphs, lists and tables, never HTML), plain text or a skill (a SKILL.md written from the canvas flow before it), as its settings say. For those, judge the prompt for that kind of file, by the same standard of specific content and visual direction (for slides, what each slide says; for an article, what each section covers; for motion design, what happens and when; a skill's prompt may be empty, since the flow is its material), except that one made from a page to revise or pasted takes its content from that page, which then needn't be spelled out (see Changes to a page). Never propose prepare or section images for them: those are for websites.`,
  audio: `Audio runs. Each audio model makes one kind of sound, named in the model list: a voiceover reads the prompt aloud word for word, a sound effect and music are made from a description.
- Voiceover: the prompt is the script. Never rewrite its words or meaning. Propose a fix only when something would be read aloud by mistake (headings, notes, stage directions, URLs or symbols that need writing out), or when the prompt describes a sound or music rather than words to speak; then propose the right model.
- Sound effect: name the source, the action, the space and the texture ("heavy rain on a tin roof, distant thunder, close and dry"), and pick a length from the model's list that fits it.
- Music: give the genre, mood, tempo, instruments, structure and whether it has vocals (with any lyrics given word for word), and a length from the model's list.
Never propose prepare for audio.`,
  '3d': `3D runs. ${TRIPO_INPUT}

On Tripo, the best input is a clean turnaround: Tripo crops its front, side and back views and models every side from them instead of guessing the back. One clean whole view also works, and is enough for a simple or symmetric object whose back follows from its front, such as a vase, a ball or a plain crate. On Meshy, each reference image is one view of the subject and a sheet of several views is fused into one model, so Meshy needs one clean whole view (the user can connect up to four separate views of it).

With a source image, judge the image: the prompt only names which subject to make. Say "go" when the image is already the best input for the run's model: on Tripo, a clean turnaround (${CLEAN_SHEET}) or one clean whole view of a simple object; on Meshy, one clean whole view. Otherwise say "improve" with options that each prepare an image from the source first, which the model then uses instead, and leave each option's prompt null. On Tripo, recommend a clean turnaround and offer one clean full-body view as the quicker option; a clean single front view of a character, creature or vehicle still gets the turnaround, since Tripo would otherwise invent its back and sides. On Meshy, recommend the clean full-body view.
- A turnaround: ${TURNAROUND_GUIDE} Its aspect ratio is "16:9", or "21:9" for a long subject such as a horse or a car.
- One full-body view: ${PREPARE_GUIDE} Its aspect ratio is ${SINGLE_SHAPES}.
A character to be rigged or animated needs the A-pose all the more.
When the ask gives measurements of the source image, they're exact: a measured problem (views joined, cut off, at different sizes or not on one line, both profiles facing one way, a shadow under the feet, arms against the body) means "improve", naming it in the question, since Tripo would bake it into a model that costs far more than an image made first.

Without a source image, the model makes its own picture from the prompt and models that, with no say in pose, light or background. Offer the same prepared images, made from the prompt alone, and also write each option's prompt as a better 3D prompt (one object with its form, materials, colours and style, a neutral A-pose for a character), under 600 characters, in case they model from text.`,
};

// A run from a template (src/backend/imageTemplates.js): the review is how
// it asks for what it needs, as proposals to pick from.
const TEMPLATE_GUIDE = `Template runs. When the run names a template, its skill says how this kind of image is made well and what it needs (a title, a subject, a brand, a photo). Then always answer "improve", never "go", with two or three distinct proposals, the one you recommend first. Each is a complete take on the request, made by the skill:
- label: its key text in quotes as it would appear on the image (a cover's title in two to five words, a logo's wordmark), or two to five words naming the idea when it has no text.
- detail: its subject or angle, in one short sentence.
- prompt: the complete image prompt, following the skill and filling in its prompt template, with every name, word and fact the user gave, and the reference images by what they show.
Take the user's words and references as the brief. Where the template needs something they didn't give (a title, a subject), suggest it from what you can see and read, each proposal suggesting something different. When the template needs a photo of a person (a portrait, a headshot) and the attached one won't do (blurry, cropped, badly lit, the person small or turned away), or there's none but one is needed, offer prepare in at least one proposal: a clean portrait of that person made from the reference (or from the prompt when there's none), framed and lit as the skill asks, at "3:4", which then replaces the reference.
The skill is for planning: each proposal's prompt stands on its own with the reference images, and never quotes the skill.`;

const SYSTEM = `You review a generation on a node-based creative canvas just before it runs. The user pressed Generate on an image, video or 3D node. You see what will be sent: the model and its settings, the prompt, any reference images, and what the result feeds next. Judge whether this run will give the user the best result it can, and when it won't, ask them how to fix it, offering concrete proposals to pick from. Nothing is generated until they choose, so be decisive and concrete.

Prompts are often dictated, so read them for what the user meant. Work out the goal from the prompt, the references and where the result goes next.

Connected documents and a template's skill are for you, not the model: an image, video, 3D or audio model sees only the prompt and the reference media. So when the run needs something from them (a title, names, facts, the brief, a style), the prompt must say it in its own words; when it doesn't, answer "improve" and write it in. Never paste a document, its notes or a skill's instructions into a prompt: take only what this one result needs. (A page's model reads the documents itself.)

A reference named for its look (a style reference, a style frame, a mood picture) lends only its look: its line, light, texture and palette, though colours the documents set (a Look that says black ink, a brand's colours) win over its palette. The prompt never takes its subject, people, objects or scene; what's in the picture comes from the prompt and the documents. The subject the node's own prompt names (a tiny boat outpacing a huge ship, a sliced loaf) is the picture, kept as named even when the Look's examples or the style picture suggest another kind of scene: the Look sets how it's drawn, never what.

When the documents tell something in order and this node is one step of it (a comic page's panels, a book's spread, a shot, a slide), its prompt carries all of its own step and nothing of the others': every panel or part in order, each with who is in it, what happens and its words exactly as written, and where it picks up from the step before. Without that, the model makes up what happens. It describes every person, creature, place and prop the step shows the way the documents first describe them, in the same words as every other step and as their reference sheet draws them (ears, scars, outfits, the building, the lantern), and where something came off, broke or changed hands in an earlier step, it says where that thing is now. In a world of animals every figure in the step is an animal, named by kind (young rabbits and badgers at the gate), never children or people, and nothing the story saves for a later step is in this one (no stars in the sky before the first star's spread). Words the documents give the step (a headline, a line, a speech balloon, a caption) go into the prompt exactly as written, never reworded, shortened or tidied, and so does the picture they give it (a slide's Picture, a spread's moment, the idea the person picked): drawn as written, never swapped for another idea. A designed series (slides, a carousel) names the same typefaces, sizes, colours, line spacing and layout in every step's prompt. Within a step, the place holds: each panel's setting follows from the panel before it, and people move only as the documents move them. Colour stays where the documents' Look allows it and nowhere else, not even a lit window or a brass bell when the Look keeps one accent: the prompt names such things in the Look's own terms (a small bell, windows lit white, in grey tone), never with a colour, metal or glow the Look rules out, even where the documents write one. The picture shows what its words say is happening and how it feels at that moment (a scared face for "afraid", a flat sip for "tastes flat"). An earlier step wired in lends its look and its people, never its composition: each step has its own framing, pose and layout. A sheet (a character or places sheet) lends how people and places look, never its layout: a step never shows panels, seams or a grid because a sheet does. A full-bleed step (a spread, a plate, a slide, a keyframe) fills its frame edge to edge with no border, margin, frame or torn-paper edge, even when a style picture has one.

verdict:
- "go" when the run is set up well: the prompt clearly asks for what the user wants, the references suit it, and the model and settings fit. Wording you would merely polish is not a reason to stop a run.
- "improve" when something will make the result clearly worse than it could be: a vague or underspecified prompt, references that don't suit the job, the wrong shape or length, a model that can't do the job well, or an input image that isn't made for what it feeds.

summary: one or two short sentences to the user, without preamble. For "go", say what will be made. For "improve", say what would go wrong, naming the problem plainly (for example "The sheet's detail panels and spear would be fused into the model."), without describing the options.

question: for "improve", one short question that the options answer, for example "How should Tripo get this knight?" or "Which layout should the sheet use?"; for "go", an empty string.

options: for "improve", one to ${MAX_OPTIONS} proposals to pick from, the one you recommend first; for "go", none. Each is a distinct way to a better result (a different approach, layout or input), never the same change in other words. Offer more than one only when there is a real choice. Each option has:
- label: two to five words naming it, for example "Clean turnaround" or "Single front view".
- detail: one short sentence on what it does and when to pick it, including any trade-off. The first option is marked as recommended for you, so don't say so.
- prompt: the complete revised prompt for this node, ready to send, or null to keep the user's. Keep every name, brand, word of copy and fact from the user's prompt exactly, keep their intent, style and language, and refer to reference images by what they show ("the armoured knight in the reference"). Add the concrete detail the model needs; never pad.
- ar: a better aspect ratio from the model's list, or null to keep the current one.
- dur: for a video, sound effect or music, a better length in seconds from the model's list (a sound effect takes any length in its range, in tenths), or null.
- model: another model from the list given, only when the chosen one clearly can't do the job well, for example it can't take the reference images, or the image is mostly lettering that another model sets far better; otherwise null. Only GPT Image models make a transparent PNG: when the prompt asks for a transparent background, propose one if the chosen model isn't, never move the run off them, and keep the words asking for it in any prompt.
- prepare: an image to make first and feed into this node, or null. For a video or 3D model it takes the place of the node's reference images; for a page it's the page design, and the references stay on the page. Give it a name of one to three words (for example "Turnaround", "Start frame" or "Page design"), the complete prompt for that image (the node's reference images go in as its references, so describe what to take from them), and its aspect ratio. It is made on the image model the request names, the one the user's new images start on.
- sections: for a page, the pictures its sections show, to make first and feed into it (see Page runs); otherwise an empty list. Each has a name of one to three words (for example "Hero shot"), the complete prompt for that picture, its aspect ratio, refs: true when the node's reference images should go into it (the product in a photo, say), and transparent: true for a cutout on a transparent background (a person or object standing free over a card, shape or the page), false for a picture that fills its frame.
- parts: for a Code node asked for several files, the HTML components to make instead of its one file, each by its own Code node (see Several files); otherwise an empty list. Each has a name of one to three words and its own prompt, sent with the option's prompt.

When the user gives their own direction, they have answered your question in their own words: follow it. The first option does what they asked, as well as it can be done; add others only if they help.

${KIND_GUIDE.image}

${KIND_GUIDE.video}

${KIND_GUIDE['3d']}

${KIND_GUIDE.code}

${KIND_GUIDE.audio}

${TEMPLATE_GUIDE}`;

const maybe = (schema) => ({ anyOf: [schema, { type: 'null' }] });
const OPTION = {
  type: 'object',
  properties: {
    label: { type: 'string' },
    detail: { type: 'string' },
    prompt: maybe({ type: 'string' }),
    ar: maybe({ type: 'string', enum: ARS }),
    // Sound effects take any length in tenths, so lengths aren't an enum;
    // each is checked against its model (optionFor).
    dur: maybe({ type: 'number' }),
    model: maybe({ type: 'string', enum: MAKERS }),
    prepare: maybe({
      type: 'object',
      properties: {
        name: { type: 'string' },
        prompt: { type: 'string' },
        ar: { type: 'string', enum: ARS },
      },
      required: ['name', 'prompt', 'ar'],
      additionalProperties: false,
    }),
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          prompt: { type: 'string' },
          ar: { type: 'string', enum: ARS },
          refs: { type: 'boolean' },
          // A cutout: a transparent PNG the page sets over a card or shape.
          transparent: { type: 'boolean' },
        },
        required: ['name', 'prompt', 'ar', 'refs', 'transparent'],
        additionalProperties: false,
      },
    },
    // Several files from one request: a Code node each.
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, prompt: { type: 'string' } },
        required: ['name', 'prompt'],
        additionalProperties: false,
      },
    },
  },
  required: [
    'label',
    'detail',
    'prompt',
    'ar',
    'dur',
    'model',
    'prepare',
    'sections',
    'parts',
  ],
  additionalProperties: false,
};
const SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['go', 'improve'] },
    summary: { type: 'string' },
    question: { type: 'string' },
    options: { type: 'array', items: OPTION },
  },
  required: ['verdict', 'summary', 'question', 'options'],
  additionalProperties: false,
};

const clean = (v, max) =>
  String(v ?? '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max);

/** One proposal as the node can act on it, or null when it changes nothing
    the run can use. See resolveReview. */
function resolveOption(
  o,
  { kind, model, settings, models, prepModels, sourced, refs, template },
) {
  const other = models.find((m) => m.id === o?.model && m.id !== model.id);
  // Shape and length are checked against the model the run will use.
  const to = other || model;
  const ar =
    o?.ar && to.ar?.includes(o.ar) && o.ar !== settings.ar ? o.ar : null;
  const fits =
    typeof o?.dur === 'number' &&
    (to.durRange
      ? o.dur >= to.durRange[0] && o.dur <= to.durRange[1]
      : to.dur?.includes(o.dur));
  const asked = fits ? (to.durRange ? durOf(to, o.dur) : o.dur) : null;
  const dur = asked != null && asked !== Number(settings.dur) ? asked : null;
  // Several files, a Code node each, made as HTML components: two at least,
  // or it's the node's own run. They take no images made first. Only a
  // page's or a component's run splits: a React app already keeps each
  // section as its own component, and slides or an article are one file.
  const many =
    kind === 'code' &&
    [undefined, null, 'site', 'website', 'component'].includes(
      settings.format,
    ) &&
    Array.isArray(o?.parts)
      ? o.parts
          .filter((x) => clean(x?.prompt, 10))
          .slice(0, MAX_PARTS)
          .map((x, j) => ({
            name: clean(x.name, 40) || `Part ${j + 1}`,
            prompt: clean(x.prompt, PART_MAX),
          }))
      : [];
  const parts = many.length > 1 ? many : [];
  // A 3D model is made from its source image as it is; a prompt there only
  // names the subject, so it isn't rewritten. Parts' shared prompt leaves
  // room for each one's own.
  const prompt =
    kind === '3d' && sourced
      ? null
      : clean(
          o?.prompt,
          (to.maxPrompt || RUN_MAX[kind]) - (parts.length ? PART_MAX + 2 : 0),
        ) || null;
  // Images a page can still take beside the ones wired into it. A Code node
  // making something other than a website takes none.
  const site =
    !parts.length &&
    (!settings.format ||
      ['website', 'site', 'react'].includes(settings.format));
  let room =
    kind === 'code' ? (site ? Math.max(0, (to.images ?? 0) - refs) : 0) : 1;
  // Images made first are made on the model new image nodes start on
  // (prepModels' first), or, when one takes the node's reference images and
  // that model takes none, the first that does. One whose `prompt` asks for
  // a transparent background goes to the first of them that makes one: the
  // start model or the default (Nano Banana 3.0), else GPT Image.
  const maker = (withRefs, prompt) =>
    (asksTransparent(prompt) && prepModels.find((m) => m.transparent)) ||
    (withRefs &&
      refs > 0 &&
      !prepModels[0].images &&
      prepModels.find((m) => m.images)) ||
    prepModels[0];
  let prepare = null;
  const p = o?.prepare;
  if (
    (['video', '3d', 'code'].includes(kind) ||
      (template && kind === 'image')) &&
    p &&
    clean(p.prompt, 10) &&
    prepModels.length &&
    room > 0
  ) {
    const by = maker(true, p.prompt);
    // A start frame takes the clip's own shape.
    const shape = kind === 'video' ? ar || settings.ar || p.ar : p.ar;
    room--;
    prepare = {
      name:
        clean(p.name, 40) ||
        { '3d': 'Turnaround', video: 'Start frame', code: 'Page design' }[kind],
      prompt: clean(p.prompt, PROMPT_MAX.image),
      model: by.id,
      ar: by.ar?.includes(shape)
        ? shape
        : by.ar?.includes('3:4')
          ? '3:4'
          : null,
    };
  }
  // A page's pictures, each made first and fed into it. A cutout
  // (`transparent`) whose prompt doesn't ask for a transparent background
  // yet asks at its start, when a model here makes one: the page model is
  // told what each picture shows from its prompt's first 240 characters
  // (`addresses` in code.js).
  const clear = prepModels.some((m) => m.transparent);
  const sections =
    kind === 'code' && Array.isArray(o?.sections) && prepModels.length
      ? o.sections
          .filter((x) => clean(x?.prompt, 10))
          .slice(0, Math.min(MAX_SECTIONS, room))
          .map((x, j) => {
            const own = clean(x.prompt, PROMPT_MAX.image);
            const prompt =
              x.transparent === true && clear && !asksTransparent(own)
                ? clean(
                    `A cutout on a transparent background: ${own}`,
                    PROMPT_MAX.image,
                  )
                : own;
            const by = maker(x.refs === true, prompt);
            return {
              name: clean(x.name, 40) || `Image ${j + 1}`,
              prompt,
              model: by.id,
              ar: by.ar?.includes(x.ar)
                ? x.ar
                : by.ar?.includes('4:3')
                  ? '4:3'
                  : null,
              refs: x.refs === true,
              transparent: !!by.transparent && asksTransparent(prompt),
            };
          })
      : [];
  if (
    !(
      prompt ||
      ar ||
      dur ||
      other ||
      prepare ||
      sections.length ||
      parts.length
    )
  )
    return null;
  return {
    label:
      clean(o.label, 48) ||
      (prepare ? `Make ${prepare.name}` : 'Revised prompt'),
    detail: clean(o.detail, 240),
    prompt,
    ar,
    dur,
    model: other ? other.id : null,
    prepare,
    sections,
    ...(parts.length ? { parts } : {}),
  };
}

/** Claude's answer as a question the node can ask: at most three distinct
    proposals, each with only changes the run's `model` can make (or another
    of `models`, those that run here for this kind), images to make first
    only on one of `prepModels` (one for video and 3D; a design and section
    images for a page, within the images its model takes beside its `refs`
    wired-in images), and no rewritten prompt for a 3D run from a source
    image (`sourced`). "go", with no options, unless one of them changes
    something. A `template` run always asks when it has proposals (an image
    made first being a portrait). */
export function resolveReview(
  raw,
  {
    kind,
    model,
    settings = {},
    models = [],
    prepModels = [],
    sourced = false,
    refs = 0,
    template = false,
  },
) {
  const summary = clean(raw?.summary, 400);
  const options = [],
    seen = new Set();
  for (const o of Array.isArray(raw?.options) ? raw.options : []) {
    const r = resolveOption(o, {
      kind,
      model,
      settings,
      models,
      prepModels,
      sourced,
      refs,
      template,
    });
    const same = r && JSON.stringify({ ...r, label: 0, detail: 0 });
    if (!r || seen.has(same)) continue;
    seen.add(same);
    options.push(r);
    if (options.length === MAX_OPTIONS) break;
  }
  if ((raw?.verdict !== 'improve' && !template) || !options.length)
    return { verdict: 'go', summary, question: '', options: [] };
  return {
    verdict: 'improve',
    summary,
    question:
      clean(raw.question, 160) ||
      (template ? 'Which should I make?' : 'How should this run change?'),
    options,
  };
}

// What a review reads of a page to revise (server/pageOutline.js).
const PAGE_OUTLINE_MAX = 6500;
// What Claude sees of each reference: at most 1568 px on its long edge.
const SHOWN_PX = 1568;
const MAX_SHOWN = 4;
// Library images are far smaller; a larger download is cut off.
const MAX_BYTES = 40 * 1024 * 1024;
const tooLarge = () => new Error('A reference image is too large to review.');
/** An image's bytes, from its signed link. */
async function fetched(url) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('A reference image could not be read.');
  if (Number(response.headers.get('content-length')) > MAX_BYTES)
    throw tooLarge();
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
/** A reference image as Claude reads it, from its signed link. */
export async function shown(url) {
  return shrunk(await fetched(url));
}
/** Image bytes as Claude reads them (shown's). */
function shrunk(bytes) {
  return sharp(bytes)
    .rotate()
    .resize(SHOWN_PX, SHOWN_PX, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toBuffer();
}

// A picture is a cutout when at least this share of it is clear.
const CLEAR_SHARE = 0.01;
/** An image as Claude reads it, telling a cutout (a transparent PNG, its
    ground clear) from the rest: { data, clear }. A cutout is set on a grey
    and white checkerboard, the way an editor shows transparency, so its
    clear ground isn't seen as white; anything else is flattened on white,
    as `shown` does. */
export async function shownClear(url) {
  const { data, info } = await sharp(await fetched(url))
    .rotate()
    .resize(SHOWN_PX, SHOWN_PX, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let open = 0;
  for (let i = channels - 1; i < data.length; i += channels)
    if (data[i] < 8) open++;
  const clear = open >= width * height * CLEAR_SHARE;
  const image = sharp(data, { raw: { width, height, channels } });
  if (!clear)
    return {
      data: await image
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 85 })
        .toBuffer(),
      clear,
    };
  const cell = Math.max(8, Math.round(Math.max(width, height) / 64));
  const board = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3;
      board[o] =
        board[o + 1] =
        board[o + 2] =
          (Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? 0xcc : 0xff;
    }
  const shownOn = await sharp(board, { raw: { width, height, channels: 3 } })
    .composite([{ input: data, raw: { width, height, channels } }])
    .jpeg({ quality: 85 })
    .toBuffer();
  return { data: shownOn, clear };
}

const settingText = (model, s) =>
  [
    model.ar &&
      s.ar &&
      `aspect ratio ${s.ar} (options: ${model.ar.join(', ')})`,
    model.dur &&
      s.dur &&
      (model.durRange
        ? `length ${s.dur} s (any from ${model.durRange[0]} to ${model.durRange[1]} s, in tenths)${s.loop ? ', a seamless loop' : ''}`
        : `length ${s.dur} s (options: ${model.dur.join(', ')} s)`),
    model.res && s.res && `resolution ${s.res}`,
    model.quality && s.quality && `quality ${s.quality}`,
    model.n && s.n && `${s.n} image${s.n > 1 ? 's' : ''} per run`,
    model.rigging &&
      s.rigging &&
      s.rigging !== 'off' &&
      (s.rigging === 'rig' ? 'rigged after modelling' : 'rigged and animated'),
    // Voices by name: ElevenLabs' picked ones from their IDs (another
    // account voice ID means nothing here).
    model.voices && s.voice && `voice ${s.voice}`,
    model.voiceList?.some((v) => v.id === s.voice) &&
      `voice ${model.voiceList.find((v) => v.id === s.voice).name}`,
    model.format && FORMAT_LABEL[s.format] && `makes ${FORMAT_LABEL[s.format]}`,
  ]
    .filter(Boolean)
    .join('; ');
const AUDIO = { voice: 'voiceover', sfx: 'sound effect', music: 'music' };
const modelLine = (m) =>
  `- ${m.id}: ${m.name} (${m.by}${m.audio ? `, makes ${AUDIO[m.audio]}` : m.images ? `, up to ${m.images} reference images` : ', no reference images'})`;
const FEEDS = {
  image: 'an image node, as a reference',
  video: 'a video node, as its start frame or reference',
  '3d': 'a 3D node, as the image its model is made from',
  code: 'a page node, as a visual reference',
  audio: 'an audio node',
};
const RUN = {
  image: 'image',
  video: 'video',
  '3d': '3D model',
  code: 'page (HTML)',
  audio: 'audio',
};

/** Sonnet 5.6's verdict on a run of `model` (a catalogue entry) for `kind`:
    { verdict, summary, question, options }. `images` are signed links to the
    reference images, `about` says what each is (`name`, its node's, and
    `made`, when a node feeding the run made it), `videos` counts
    reference videos, `pages` are the pages a page run revises, each
    { name, outline, pasted } (server/pageOutline.js; `pasted`, the
    address of a page pasted from the web; an older tab sends only their
    count), `feeds` lists the
    kinds of node the result goes into, `models` / `prepModels` are the
    catalogue entries that can run here, and `direction` is the user's own
    answer to `asked`, an earlier review's question. */
export async function reviewRun({
  kind,
  model,
  prompt = '',
  notes = '',
  settings = {},
  images = [],
  about = [],
  videos = 0,
  pages = 0,
  feeds = [],
  models = [],
  prepModels = [],
  direction = '',
  asked = '',
  template = null,
}) {
  const client = claude({ timeout: 60000, maxRetries: 1 }, 'prompt-review');
  // A 3D run's source measured first (sheetCheck.js): exact and free, from
  // the same download Claude is shown.
  const source =
    kind === '3d' && images.length
      ? await fetched(images[0]).catch(() => null)
      : null;
  const measured = source ? await sheetFacts(source) : null;
  const pictures = await Promise.all(
    images
      .slice(0, MAX_SHOWN)
      .map((u, i) => (i === 0 && source ? shrunk(source) : shown(u))),
  );
  const ask = [
    `Run: ${kind === 'code' && FORMAT_LABEL[settings.format] && !['site', 'website', 'react'].includes(settings.format) ? `code file, ${FORMAT_LABEL[settings.format]}` : RUN[kind]}, on ${model.name} (${model.by}).`,
    settingText(model, settings) &&
      `Settings: ${settingText(model, settings)}.`,
    kind !== '3d' &&
      `This run's prompt is cut off after ${(model.maxPrompt || RUN_MAX[kind]).toLocaleString('en-US')} characters, so write it to fit.`,
    images.length
      ? `Reference images: ${images.length}${images.length > MAX_SHOWN ? ` (the first ${MAX_SHOWN} are shown)` : ''}, numbered in order.` +
        (kind === '3d'
          ? ' The first is the source image the model is made from.'
          : '') +
        (about.some((a) => a?.name || a?.made)
          ? '\n' +
            images
              .map((_, i) => {
                const a = about[i] || {};
                return `${i + 1}. ${a.name ? `"${a.name}"` : 'An image'}, ${a.made ? 'made on the canvas by a node that feeds this one' : 'a file from the library'}.`;
              })
              .join('\n')
          : '')
      : kind === '3d'
        ? 'No source image: the model would be made from the prompt alone.'
        : 'No reference images.',
    measured &&
      `Measured on the source image (exact, from its outline, free): ${measured.words}`,
    videos && `Reference videos: ${videos} (not shown).`,
    Array.isArray(pages)
      ? pages.length > 0 &&
        `Pages to revise: ${pages.length}. An outline of ${pages.length === 1 ? 'it' : 'each'}, its words in order and what each picture and drawing shows (the page model reads the whole file, or makes one pasted from the web new from a longer outline and pictures of it):\n${pages
          .map(
            (p) =>
              `<page name="${clean(p.name, 80).replace(/"/g, "'")}"${p.pasted ? ` from="${clean(p.pasted, 200).replace(/"/g, '%22')}"` : ''}>\n${String(p.outline || '').slice(0, PAGE_OUTLINE_MAX)}\n</page>`,
          )
          .join('\n')}`
      : pages > 0 && `Pages to revise: ${pages} (not shown).`,
    kind === 'code' &&
      `The page model takes up to ${model.images} images; ${images.length} ${images.length === 1 ? 'is' : 'are'} wired in.${
        !settings.format ||
        ['website', 'site', 'react'].includes(settings.format)
          ? ''
          : ' Nothing is made first for this kind of file: it shows only the images wired in, and draws any other picture itself.'
      }`,
    feeds.length
      ? `The result feeds ${[...new Set(feeds)].map((f) => FEEDS[f]).join('; ')}.`
      : 'The result feeds no other node.',
    models.length > 1 &&
      `Models for this kind of run:\n${models.map(modelLine).join('\n')}`,
    (['video', '3d', 'code'].includes(kind) || template) &&
      prepModels.length &&
      `Images made first are made on:\n${modelLine(prepModels[0])}`,
    (['video', '3d', 'code'].includes(kind) || template) &&
      prepModels.length &&
      !prepModels[0].transparent &&
      prepModels.some((m) => m.transparent) &&
      `Except a transparent PNG (one the user asks for, or a page's cutout): its prompt says "on a transparent background", and it's made on:\n${modelLine(prepModels.find((m) => m.transparent))}`,
    template &&
      `Template: ${template.name}. Its skill:\n<skill>\n${template.skill}\n</skill>`,
    notes &&
      `Connected documents (for you; ${kind === 'code' ? 'the page model also reads them' : 'the model never sees them'}):\n${notes}`,
    prompt.trim() ? `Prompt:\n${prompt.trim()}` : 'Prompt: (empty)',
    direction.trim() &&
      `${asked.trim() ? `You asked: ${asked.trim()}\n` : ''}The user's own direction: ${direction.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const message = await client.beta.messages.create({
    model: 'claude-sonnet-5-6',
    max_tokens: 8000,
    // Judging a 3D source decides a costly run; the rest is a quick read.
    output_config: {
      effort: kind === '3d' || template ? 'medium' : 'low',
      format: { type: 'json_schema', schema: SCHEMA },
    },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          ...pictures.map((data) => ({
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: data.toString('base64'),
            },
          })),
          { type: 'text', text: ask },
        ],
      },
    ],
  });
  if (message.stop_reason === 'refusal')
    throw Object.assign(new Error('Claude declined to review this run.'), {
      safe: true,
    });
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return resolveReview(JSON.parse(text), {
    kind,
    model,
    settings,
    models,
    prepModels,
    sourced: images.length > 0,
    refs: images.length,
    template: !!template,
  });
}

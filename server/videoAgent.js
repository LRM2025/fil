import { uuid } from './jobs.js';
import { currentModel } from './models.js';
import { editText, INSERT_HELP } from '../src/backend/video/ops.js';
import * as E from '../src/backend/video/edit.js';
import { SCENE_FIELDS } from '../src/data/sceneFields.js';
import { SCENE_BY_ID, sceneIdOf } from '../src/data/sceneStyles.js';

/* The video editor's agent (src/backend/video/AgentTab.jsx): the canvas's
   chat (server/chat.js), asked from inside the video editor. A message
   sent there carries `video` (the edit's node, the playhead, the clips
   picked); it isn't placed on the canvas as a Prompt node, since the edit
   it changes is the node. Claude reads the edit as the editor shows it
   (its clips, lanes and captions, word by word) with rules for working in
   it, and answers with the canvas chat's video_edit, which the editor
   makes at once as one step to undo. Same model, history and price as the
   canvas's chat. */

// Most clips a message names as picked.
export const MAX_PICKED = 40;
// Most new pictures, videos or motion designs one reply asks for
// (server/chat.js videoOfReply).
export const MAX_GEN = 4;
const CLIP_ID = /^[\w:-]{1,40}$/;
// The models a message from the video editor may pick: the chat's own.
export const AGENT_MODELS = ['claude-sonnet-5-6'];
// How much a reply thinks, picked in the Agent tab (medium when it isn't).
export const AGENT_EFFORTS = ['low', 'medium', 'high'];
// The longest playhead time taken, in seconds (six hours).
const MAX_AT = 6 * 3600;

/** The `video` a chat message sent from the video editor brings, checked:
    `{ node, at, picked, model }` (`model` only when one's picked);
    undefined without one, null when it's wrong. */
export function videoInput(v) {
  if (v === undefined) return undefined;
  if (!v || typeof v !== 'object' || Array.isArray(v) || !uuid(v.node))
    return null;
  const at = v.at == null ? 0 : v.at;
  if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || at > MAX_AT)
    return null;
  const picked = v.picked == null ? [] : v.picked;
  if (
    !Array.isArray(picked) ||
    picked.length > MAX_PICKED ||
    !picked.every((id) => typeof id === 'string' && CLIP_ID.test(id))
  )
    return null;
  if (
    !(v.model == null || AGENT_MODELS.includes(currentModel(v.model))) ||
    !(v.effort == null || AGENT_EFFORTS.includes(v.effort))
  )
    return null;
  return {
    node: v.node,
    at: Math.round(at * 1000) / 1000,
    picked: [...new Set(picked)],
    ...(v.model ? { model: currentModel(v.model) } : {}),
    ...(v.effort ? { effort: v.effort } : {}),
  };
}

/** How Claude works in the editor, after the canvas chat's own brief
    (which stays as it is, cached). `k` is the edit's canvas number. */
export const editorRules = (k) =>
  [
    'Working in the video editor:',
    `- They're editing this video now and see your reply beside it. To change it, set video_edit with to ${k} and every change as commands, make false. The editor makes them as soon as your reply arrives, as one step they can undo, so say in a sentence or two what you changed (it's done, not proposed) and anything you couldn't do. Don't ask before a change you can make; ask only when the request is unclear in a way that changes the result.`,
    '- "This", "it" and "here" mean the picked clips, else what plays at the playhead.',
    "- Do all of a request in one reply, every scene it covers (up to 40 commands), with the clip ids listed. Times are seconds on the timeline. Each command sees the video as the ones before it left it: trim by dur (its own length) in any order, but give cut, split and at times from the end of the video back to its start, so later changes don't move what an earlier one meant.",
    "- A scene's voiceover is the sound that plays during it. To fit scenes to their voiceovers, trim each scene with dur to end a little (about 0.3 s) after its voiceover ends; a scene with no sound under it keeps its length.",
    '- Words given "over" a clip last as long as it. A title, title card or lower third shows for a few seconds: give it at and dur (3 to 5 s) instead, with animate_in and animate_out in set.',
    '- More commands here: {"op":"add","node":5,"at":12,"overlay":true} keeps a canvas node\'s video or picture over what plays, as B-roll, rather than putting it into the story; {"op":"add","insert":"<id>","at":12} adds one of Fil\'s inserts (' +
      INSERT_HELP +
      '); {"op":"caption","caption":"<caption id>","text":"…"} changes one caption\'s words (or start, end, nudge, split_after, merge or remove; "position" and "offset" place it on its own for its time, "position":"default" puts it back); "cut":true takes its words out of the video, and "cut_words":[first, last] (counting its words from 1) just those, exactly where they\'re said: the way to cut something someone says; {"op":"captions","ranges":[{"start":4.1,"end":5,"position":"bottom","offset":-380}]} places the captions elsewhere for stretches of time (every range replaced, [] for none), so they stay off a face that fills the frame while a split keeps them on its seam; {"op":"lane","lane":"<lane id>","mute":true} mutes, hides or locks a lane.',
    '- Chapters are YouTube\'s: named parts of the video one after another (Hook, Intro, Sponsor, How-to, Demo, Recap, Outro), the first at 0:00, each running to the next one\'s start, shown in View as parts of its bar and copied into a YouTube description from the inspector. {"op":"chapters","chapters":[{"at":0,"name":"Hook"},{"at":42,"name":"Sponsor"}]} sets them all (from what\'s said, a chapter starting where a new part of it does, on a scene\'s start); {"op":"chapter","at":42,"name":"Sponsor"} adds one; {"op":"chapter","chapter":"<id>","name":"…"} renames one (or at moves it, "remove":true deletes it). YouTube shows them with at least 3, each 10 s or longer.',
    '- Markers are notes for whoever edits the video, never in it: {"op":"marker","at":12,"name":"Fix the colour","color":"red"} adds one ("marker":"<id>" with name, color, at, "make_chapter":true or "remove":true changes one). {"op":"freeze","clip":"<id>","at":12,"dur":2} holds a video on its frame at 12 s for 2 s, then it carries on (in the story everything after moves later; without at, its last frame after it). {"op":"slip","clip":"<id>","by":1.5} plays a later part of its file in it (negative earlier, or "from" where in the file it starts), the clip staying where it is; {"op":"roll","clip":"<id>","by":-0.5} moves the cut into that clip earlier, the clip before it shorter as this one gets longer, nothing else moving.',
    `- {"op":"generate","clip":"<id>","kind":"video","prompt":"…","name":"Brass lamp"} has something new made for a picture or video clip: a picture ("image"), a video ("video"), or motion design ("motion": a picture clip rebuilt as animated HTML, its words live type). It takes the clip's place once it's made, keeping the clip's place, length, layout, animations and transition. "clip":"new" means the clip the command just before it added: for B-roll that isn't there yet, add one of Fil's scenes as a stand-in where and as long as it should play, then generate for "new". The prompt is all the model reads, so write it to stand alone: the subject, setting, light, framing and style, and for a video the one continuous shot (what moves, how the camera moves); fit what's said over the clip (its captions) and the look of the scenes around it, and put no words in a picture unless asked. name is what it shows in two to four words (a stand-in takes it as its name). "from":true starts from the picture there now (a video that opens on it, or that picture redrawn as the prompt says); leave it out for a new shot. Motion design is made from the picture there; its prompt (what happens) may be "". At most ${MAX_GEN} in a reply.`,
    '- {"op":"layers","clip":"<id>"} opens an HTML scene as layers, as expanding it on the timeline does: its words, pictures, boxes, gradients, SVG lines and shapes become clips of their own (words that come in one after another one clip played by word; ins, outs and loops Fil\'s own animations), grouped with the scene, which keeps what can\'t be split. Use it when they want to change one part of a scene by hand.',
    '- {"op":"motion","clip":"<id>","clips":["<id>",…]} pastes a clip\'s motion onto others, as Paste motion does: its animations, slow move and keyframes replace theirs ("part":"animations" or "keyframes" for one or the other). Use it to make clips move alike.',
    '- {"op":"pauses"} shortens every pause longer than 0.8 s to 0.3 s ("longer_than" and "keep" in seconds change that), measured from the sound itself, and {"op":"fillers"} cuts filler words (um, uh, like and you know where set off, stutters, words said twice) found in the captions\' words; both cut every lane, and with several voices only where every voice is quiet. The editor lists their cuts in its Tighten panel for them to check and untick before anything is cut, so say they\'re listed, not done. Filler words need the words: with no captions, the editor offers to transcribe first, priced. Use these rather than cut commands for pauses and fillers.',
    '- Making things costs money: the editor shows each new picture, video or motion design with its model and price, and captions ({"op":"captions","generate":true}, by the length of sound) the same way, and makes them only once they agree. Say what you\'ve asked for and that it\'s waiting for their OK, never that it\'s made. Everything else here is free.',
    "- Sounds (voiceovers, music, effects) aren't made from here: say they can ask in the canvas's chat. Leave make false.",
    "- A screen recording or a screenshot asked for here (capture, as Screen capture says) goes into this video at the playhead, over what plays, as the Insert tab's recording does: a recording as a screen recording clip as long as the take (a region cropped to it, zoomed in where it was clicked), a screenshot as a picture for 4 s. Nothing is recorded until they press Start in the thread, so say what it records and where it goes, never that it's recorded.",
  ].join('\n');

const timeWords = (t) => `${Math.round(t * 100) / 100} s`;

/** What the editor shows Claude with a message sent from it: the edit
    (`edit`, video edit node `n`, its canvas number `k`), its captions'
    words (`track`), where the playhead is (`at`), the clips picked
    (`picked`), and how to work there. `names(c)` names a clip's file;
    `num` numbers canvas nodes as Claude knows them. */
export function editorText({
  n,
  k,
  edit,
  track = null,
  at = 0,
  picked = [],
  names = (c) => c.name,
  num = new Map(),
}) {
  const name = String(n?.name || 'Video edit').replace(/"/g, "'");
  if (!edit)
    return [
      `<video_editor edit="#${k}" name="${name}">`,
      'Its clips couldn’t be read just now: say so, and change nothing.',
      '</video_editor>',
    ].join('\n');
  const label = (c) =>
    c.kind === 'text'
      ? `words “${String(c.text || '').slice(0, 60)}”`
      : `“${names(c) || c.name || 'clip'}”`;
  const under = edit.clips
    .filter((c) => c.kind !== 'audio' && at >= c.at - 1e-3 && at < E.endOf(c))
    .sort((a, b) => b.at - a.at);
  const scene = under.find(E.isScene);
  const sel = picked
    .map((id) =>
      id === 'cap'
        ? 'the captions'
        : id.startsWith('cap:')
          ? `caption ${id.slice(4)}`
          : E.clipOf(edit, id)
            ? `${label(E.clipOf(edit, id))} (${id})`
            : null,
    )
    .filter(Boolean);
  const body = editText(edit, { name: names, track, cues: !!track })
    // Its clips' nodes by their numbers, as Claude knows them.
    .replace(/ \(node ([0-9a-f-]{36})\)/g, (m, id) =>
      num.get(id) ? ` (#${num.get(id)})` : '',
    );
  return [
    `<video_editor edit="#${k}" name="${name}">`,
    `The playhead is at ${timeWords(at)}${scene ? `, in ${label(scene)} (${scene.id})` : under.length ? `, over ${label(under[0])} (${under[0].id})` : ', where nothing plays'}.`,
    sel.length ? `Picked: ${sel.join(', ')}.` : 'Nothing is picked.',
    '',
    body,
    ...sceneLines(edit, names),
    '',
    editorRules(k),
    '</video_editor>',
  ].join('\n');
}

/** A line for each of Fil's own HTML scenes in `edit` (inserts.js): the
    words and colours set.words and set.colors take. */
function sceneLines(edit, names) {
  const byId = new Map();
  for (const c of edit.clips) {
    const id = c.html && sceneIdOf(c.asset);
    if (id && SCENE_FIELDS[id]) byId.set(id, [...(byId.get(id) || []), c]);
  }
  return [...byId].map(([id, clips]) => {
    const info = SCENE_FIELDS[id];
    const words = info.texts
      .map((x) => `${x.key} (${x.label}) “${x.text}”`)
      .join(', ');
    return `Scene “${SCENE_BY_ID[id]?.name || names(clips[0])}” (${clips.map((c) => c.id).join(', ')}): set.words ${words || 'none'}; set.mode light or dark.`;
  });
}

/* A scene for a video, written as a prompt for the 3D agent (Model3dAgent's
   "Set a scene for a video"): a low-poly set, its people and what they do,
   a background, a camera move and a length, which the agent builds by its
   scene recipe (server/model3dChat.js) and renders as a guide a video model
   follows. Words only: the agent does the building. */

/** Each place: what it is, then what's in it (the time of day between). */
export const SCENE_PLACES = {
  street: ['city street', 'buildings on both sides'],
  plaza: ['small city plaza', 'shops round it'],
  park: ['park path', 'trees and a bench beside it'],
  rooftop: ['rooftop', 'a city skyline beyond'],
  boardwalk: ['seaside boardwalk', 'palm trees along it'],
};
export const SCENE_TIMES = {
  golden: 'at golden hour',
  midday: 'at midday',
  overcast: 'on an overcast morning',
  night: 'at night, its windows and shop signs lit',
};
export const SCENE_PEOPLE = {
  none: '',
  one: 'one person',
  two: 'two people',
  few: 'a few people',
};
export const SCENE_DOING = {
  toward: 'walking toward the camera',
  across: 'walking across the frame',
  run: 'running past',
  stand: 'standing and talking',
};
export const SCENE_TRAFFIC = {
  none: '',
  taxi: 'a taxi passing',
  cars: 'cars driving by',
};
export const SCENE_MOVES = {
  push: 'pushing in slowly',
  pull: 'pulling back to show the whole place',
  truck: 'trucking alongside them',
  orbit: 'orbiting slowly',
  crane: 'craning up',
  handheld: 'handheld, following them',
  still: 'still',
};
export const SCENE_SECONDS = [5, 6, 7, 8, 10];
export const SCENE_FRAMES = {
  '16:9': 'wide (16:9)',
  '9:16': 'tall for a phone (9:16)',
  '1:1': 'square (1:1)',
};
export const SCENE_DEFAULT = {
  place: 'street',
  time: 'golden',
  people: 'two',
  doing: 'toward',
  traffic: 'taxi',
  move: 'push',
  seconds: 7,
  frame: '16:9',
};

/** Each pick's short name, as its menu shows it. */
export const SCENE_LABELS = {
  place: {
    street: 'City street',
    plaza: 'Plaza',
    park: 'Park path',
    rooftop: 'Rooftop',
    boardwalk: 'Boardwalk',
  },
  time: {
    golden: 'Golden hour',
    midday: 'Midday',
    overcast: 'Overcast',
    night: 'Night',
  },
  people: {
    none: 'No one',
    one: 'One person',
    two: 'Two people',
    few: 'A few people',
  },
  doing: {
    toward: 'Toward camera',
    across: 'Across frame',
    run: 'Running past',
    stand: 'Standing, talking',
  },
  traffic: { none: 'No cars', taxi: 'A taxi', cars: 'Cars' },
  move: {
    push: 'Push in',
    pull: 'Pull back',
    truck: 'Truck alongside',
    orbit: 'Orbit',
    crane: 'Crane up',
    handheld: 'Handheld',
    still: 'Still',
  },
  frame: { '16:9': '16:9', '9:16': '9:16', '1:1': '1:1' },
};

/** Ready scenes to start from (the agent's examples). */
export const SCENE_EXAMPLES = [
  'A low-poly city street at golden hour, buildings on both sides, two people walking toward the camera, a taxi passing, the camera pushing in slowly for 7 s, wide (16:9). Build it as a scene for a video and render its guide.',
  'A low-poly city plaza at night, shops lit round it, a woman crossing it, the camera orbiting slowly for 8 s, wide (16:9). Build it as a scene for a video and render its guide.',
  'A low-poly park path on an overcast morning, trees and a bench, a man running past, the camera trucking alongside him for 6 s, wide (16:9). Build it as a scene for a video and render its guide.',
  'A low-poly rooftop at golden hour over a city skyline, one person walking to the edge, the camera craning up for 6 s, tall for a phone (9:16). Build it as a scene for a video and render its guide.',
];

/** The prompt for `c` (SCENE_DEFAULT's keys): one sentence the agent reads. */
export function scenePromptText(c = {}) {
  const s = { ...SCENE_DEFAULT, ...c };
  const who = SCENE_PEOPLE[s.people]
    ? `${SCENE_PEOPLE[s.people]} ${SCENE_DOING[s.doing] || SCENE_DOING.toward}`
    : '';
  const what = [who, SCENE_TRAFFIC[s.traffic] || ''].filter(Boolean).join(', ');
  const seconds =
    SCENE_SECONDS.includes(+s.seconds) || (+s.seconds >= 3 && +s.seconds <= 15)
      ? +s.seconds
      : SCENE_DEFAULT.seconds;
  const [place, inIt] = SCENE_PLACES[s.place] || SCENE_PLACES.street;
  return `A low-poly ${place} ${SCENE_TIMES[s.time] || SCENE_TIMES.golden}, ${inIt}${what ? `, ${what}` : ''}, the camera ${SCENE_MOVES[s.move] || SCENE_MOVES.push} for ${seconds} s, ${SCENE_FRAMES[s.frame] || SCENE_FRAMES['16:9']}. Build it as a scene for a video and render its guide.`;
}

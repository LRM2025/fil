/* Starting points for each create view: suggestion cards above the
   composer, and the sample prompts its empty prompt box types in turn.
   `img` is a sample picture (src/data/art.js) of what the prompt makes;
   pages show an icon instead. Picking one only fills the prompt box. */
export const SUGGESTIONS = {
  image: [
    {
      title: 'Wildflowers',
      img: 'petals',
      prompt:
        'Cream and blush wildflowers against a deep green backdrop, soft directional light, shallow focus, 85mm',
    },
    {
      title: 'Product still',
      img: 'vase',
      prompt:
        'A sage glazed ceramic vase with two olive stems on a wooden table, soft window light, long shadows',
    },
    {
      title: 'Architecture',
      img: 'pool',
      prompt:
        'A low white house beside a still pool, one palm, clear morning light, 35mm',
    },
  ],
  video: [
    {
      title: 'Desert walk',
      img: 'dunes',
      prompt:
        'Wind lifts sand off the crest of tall dunes at sunset. Slow push in, then crane up.',
    },
    {
      title: 'Alpine glide',
      img: 'lake',
      prompt:
        'A low drone glide over a clear alpine lake toward granite peaks, morning light',
    },
    {
      title: 'Misty ridges',
      img: 'ridges',
      prompt:
        'Mist drifts between layered mountain ridges at sunrise, slow drift right, long lens',
    },
  ],
  '3d': [
    {
      title: 'Ceramic vase',
      img: 'vase',
      prompt:
        'A sage glazed ceramic vase with a rounded belly and a short neck',
    },
    {
      title: 'Olive tree',
      img: 'tree',
      prompt:
        'A small stylized olive tree with a round leafy crown and a twisted trunk',
    },
    {
      title: 'Desert villa',
      img: 'villa',
      prompt:
        'A small stylized desert villa with flat roofs, tall windows and a cypress on each side',
    },
  ],
  code: [
    {
      title: 'Launch page',
      icon: 'layers',
      prompt:
        'A calm launch page for Northwind: a hero with a photo, three features and a sign-up form',
    },
    {
      title: 'Booking page',
      icon: 'clock',
      prompt:
        'A booking page for a ceramics studio with class times, prices and a booking form',
    },
    {
      title: 'Portfolio',
      icon: 'grid',
      prompt:
        'A one-page photography portfolio with a full-bleed hero, a masonry grid and a contact section',
    },
  ],
};

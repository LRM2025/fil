/* What can be changed in each of Fil's scene styles: its length, its changeable
   words (key, label, the scene's own words), its own mode, its colours in each
   mode (variable, value), its fonts (variable, role, family) and its picture
   slots (key, label, fit). */

export const SCENE_FIELDS = {
  compare: {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'Every step of a film. Done before lunch.',
      },
      {
        key: 'rows',
        label: 'Rows',
        text: 'By hand · With Fil',
      },
      {
        key: 'values',
        label: 'Times',
        text: '3 days · 20 min',
      },
      {
        key: 'tasks',
        label: 'Steps',
        text: 'Script · Boards · Shoot · Voice · Edit · Fixes',
      },
      {
        key: 'day',
        label: 'Day',
        text: 'Day',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  strike: {
    dur: 5,
    texts: [
      {
        key: 'node',
        label: 'Node title',
        text: 'Launch film',
      },
      {
        key: 'meta',
        label: 'Node detail',
        text: '0:45',
      },
      {
        key: 'caption',
        label: 'Subtitle in the film',
        text: 'We shipped it before lunch.',
      },
      {
        key: 'new',
        label: 'New way',
        text: 'Skip to the film.',
      },
      {
        key: 'old',
        label: 'Old way (files, struck out)',
        text: 'launch-script.docx · poster-final.png · rough-cut.mov · captions.srt',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  pulse: {
    dur: 5,
    texts: [
      {
        key: 'title',
        label: 'Run node title',
        text: 'Workflow',
      },
      {
        key: 'button',
        label: 'Button',
        text: 'Run',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Press Run. Watch it all arrive.',
      },
      {
        key: 'nodes',
        label: 'Nodes',
        text: 'Poster · Film · Voice · Page',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  thread: {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'One thread from idea to finished work.',
      },
      {
        key: 'steps',
        label: 'Steps',
        text: 'Idea · Pictures · Film · Site',
      },
      {
        key: 'idea',
        label: 'The idea, as written',
        text: 'A 45-second launch film for Orbit: warm, hopeful, at dusk.',
      },
      {
        key: 'site',
        label: 'The launch line (film and site)',
        text: 'Launch day.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'generate-all': {
    dur: 5,
    texts: [
      {
        key: 'section',
        label: 'Workflow name',
        text: 'Launch film',
      },
      {
        key: 'button',
        label: 'Button',
        text: 'Generate all',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Every step, one click.',
      },
      {
        key: 'steps',
        label: 'Steps',
        text: 'Script · Poster · Hero shot · Voice · Scene 1 · Scene 2 · Captions · Music · Edit',
      },
      {
        key: 'models',
        label: 'Models',
        text: 'Claude · GPT Image · Nano Banana · ElevenLabs · Kling · Seedance · Scribe · ElevenLabs · Fil',
      },
      {
        key: 'status',
        label: 'Status words',
        text: 'steps · done',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  branch: {
    dur: 5,
    texts: [
      {
        key: 'source',
        label: 'Source document',
        text: 'Launch.md',
      },
      {
        key: 'title',
        label: "The document's title",
        text: 'Orbit for Mac',
      },
      {
        key: 'brief',
        label: "The document's lines",
        text: 'One canvas for every idea, now in a window of its own. Out Monday.',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Write it once. Use it everywhere.',
      },
      {
        key: 'outputs',
        label: 'Outputs',
        text: 'Poster · Film · Post · Page · 3D model',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  agent: {
    dur: 5,
    texts: [
      {
        key: 'menu',
        label: 'Menu title',
        text: 'Replace with',
      },
      {
        key: 'other',
        label: 'Another choice in the menu',
        text: 'Sound effects',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Change a step. Keep the rest.',
      },
      {
        key: 'plan',
        label: 'Plan steps',
        text: 'Script · Storyboard · Six scenes · Music · Edit',
      },
      {
        key: 'swap',
        label: 'The step it becomes',
        text: 'Voiceover',
      },
      {
        key: 'kept',
        label: 'Mark on the steps that stay',
        text: 'Kept',
      },
      {
        key: 'title',
        label: 'Project name',
        text: 'Orbit',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  models: {
    dur: 5,
    texts: [
      {
        key: 'models',
        label: 'Models',
        text: 'Nano Banana · Kling · ElevenLabs · Claude',
      },
      {
        key: 'node',
        label: 'Node',
        text: 'Launch',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'The best model for every step.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  inline: {
    dur: 5,
    texts: [
      {
        key: 'sentence',
        label: 'Sentence (words in [brackets] become nodes)',
        text: 'Turn a [Launch.md] into a [film] and a [site].',
      },
      {
        key: 'brand',
        label: 'Name on the site',
        text: 'Orbit',
      },
      {
        key: 'pagehead',
        label: 'Site headline',
        text: 'Launch night.',
      },
      {
        key: 'button',
        label: 'Site button',
        text: 'Join',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  ribbon: {
    dur: 5,
    texts: [
      {
        key: 'idea',
        label: 'First node',
        text: 'Prompt',
      },
      {
        key: 'prompt',
        label: 'The idea, as written',
        text: 'A lighthouse at dusk, its beam sweeping the sea.',
      },
      {
        key: 'node',
        label: 'Last node',
        text: 'Film',
      },
      {
        key: 'meta',
        label: 'Film length',
        text: '0:30',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Pull it through.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'pull-back': {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'Change the moodboard. Everything follows.',
      },
      {
        key: 'sections',
        label: 'Sections',
        text: 'Moodboard · Scenes · Film · Site · Posts',
      },
      {
        key: 'project',
        label: 'Project name',
        text: 'Orbit',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'brand-swap': {
    dur: 5,
    texts: [
      {
        key: 'scenes',
        label: 'Scene words',
        text: 'Launch day · 3× faster · Shipped before lunch. · orbit.example',
      },
      {
        key: 'chips',
        label: 'Colours',
        text: 'Amber · Rose · Sky · Iris',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Change the colour. Every scene follows.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  cursors: {
    dur: 5,
    texts: [
      {
        key: 'names',
        label: 'Names',
        text: 'Ana · Kai',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Design it together in real time.',
      },
      {
        key: 'source',
        label: 'Document',
        text: 'Poster.md',
      },
      {
        key: 'note',
        label: 'Document text',
        text: 'Big type over our tile pattern, in the brand colours.',
      },
      {
        key: 'brand',
        label: 'Brand node',
        text: 'Brand',
      },
      {
        key: 'node',
        label: 'Poster node',
        text: 'Poster',
      },
      {
        key: 'draft',
        label: 'Draft title',
        text: 'Untitled',
      },
      {
        key: 'title',
        label: 'Poster title',
        text: 'Studio night',
      },
      {
        key: 'info',
        label: 'Poster details',
        text: 'Fri 7 pm · Hall B',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  lens: {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'Nothing you ask for is lost.',
      },
      {
        key: 'asks',
        label: 'Asks (it rewinds to the first)',
        text: 'Orbit poster, midnight blue · Orbit poster, first pass · Add a moon · Warmer sky · Make it a sunset · Bigger sun · Teal dawn over the sea · Lower the horizon · Violet hour · Back to night, more stars',
      },
      {
        key: 'take',
        label: "The new take's ask",
        text: 'Midnight blue, full moon over the sea',
      },
      {
        key: 'run',
        label: 'Button',
        text: 'Run',
      },
      {
        key: 'from',
        label: 'Rerun tag (before the version it came from)',
        text: 'from',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  timeline: {
    dur: 5,
    texts: [
      {
        key: 'sound',
        label: 'Sound name',
        text: 'Score',
      },
      {
        key: 'duration',
        label: 'Duration',
        text: '0:45',
      },
      {
        key: 'cost',
        label: 'Export cost',
        text: 'No cost',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Cut together, free.',
      },
      {
        key: 'clips',
        label: 'Clips',
        text: 'Hook · Problem · Turn · How · Proof · Close',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  publish: {
    dur: 5,
    texts: [
      {
        key: 'node',
        label: 'Page node',
        text: 'Page',
      },
      {
        key: 'button',
        label: 'Button',
        text: 'Publish',
      },
      {
        key: 'done',
        label: 'Button once published',
        text: 'Published',
      },
      {
        key: 'status',
        label: 'Status',
        text: 'Live',
      },
      {
        key: 'address',
        label: 'Address',
        text: 'orbit.example',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'It’s live the moment you publish.',
      },
      {
        key: 'visitors',
        label: 'Visitors',
        text: 'Lisbon · Osaka · Austin',
      },
      {
        key: 'more',
        label: 'More visitors',
        text: '+24',
      },
      {
        key: 'tagline',
        label: 'Site line',
        text: 'Every launch, on schedule.',
      },
      {
        key: 'cta',
        label: 'Site button',
        text: 'Start free',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
      {
        name: '--live',
        value: '#5fd38d',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
        {
          name: '--live',
          value: '#1fa45a',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
        {
          name: '--live',
          value: '#5fd38d',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  mark: {
    dur: 5,
    texts: [
      {
        key: 'name',
        label: 'Name',
        text: 'Fil',
      },
      {
        key: 'line',
        label: 'Line',
        text: 'One thread from idea to finished work.',
      },
      {
        key: 'address',
        label: 'Address',
        text: 'orbit.example',
      },
      {
        key: 'parts',
        label: 'The three nodes',
        text: 'Poster · Type · Product',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-hook': {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'Make the whole launch by tonight.',
      },
      {
        key: 'kicker',
        label: 'Kicker',
        text: 'Introducing Fil',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-problem': {
    dur: 5,
    texts: [
      {
        key: 'steps',
        label: "The old way's steps",
        text: 'Script · Storyboard · Shoot · Edit · Redo',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'The old way doesn’t hold.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-shift': {
    dur: 5,
    texts: [
      {
        key: 'before',
        label: 'Before (the old way)',
        text: 'Months of planning',
      },
      {
        key: 'after',
        label: 'After (the new way)',
        text: 'Minutes of making',
      },
      {
        key: 'label',
        label: 'Small label',
        text: 'A launch film, start to finish',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-name': {
    dur: 5,
    texts: [
      {
        key: 'name',
        label: 'Name',
        text: 'Fil',
      },
      {
        key: 'descriptor',
        label: 'What it is',
        text: 'A canvas where Claude makes pictures, films, sites and 3D.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
    images: [
      {
        key: 'logo',
        label: 'Logo',
        fit: 'contain',
      },
    ],
  },
  'kt-feature': {
    dur: 5,
    texts: [
      {
        key: 'label',
        label: 'Small label',
        text: 'Organize',
      },
      {
        key: 'line',
        label: 'The feature, in one line',
        text: 'Every piece, in its place.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-list': {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'One canvas makes all of it.',
      },
      {
        key: 'list',
        label: 'Three features',
        text: 'Pictures in seconds · Films cut to the beat · Sites that go live',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-number': {
    dur: 5,
    texts: [
      {
        key: 'number',
        label: 'Number',
        text: '20',
      },
      {
        key: 'unit',
        label: 'Unit',
        text: 'min',
      },
      {
        key: 'line',
        label: 'What it means',
        text: 'From one idea to a finished launch film.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-quote': {
    dur: 5,
    texts: [
      {
        key: 'quote',
        label: 'Quote',
        text: 'By lunch, the idea was a film.',
      },
      {
        key: 'name',
        label: 'Name',
        text: 'Maya Lindqvist',
      },
      {
        key: 'role',
        label: 'Role',
        text: 'Founder, Northfield Studio',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-line': {
    dur: 5,
    texts: [
      {
        key: 'line',
        label: 'The line',
        text: 'One thread from idea to finished work.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
  },
  'kt-end': {
    dur: 5,
    texts: [
      {
        key: 'line',
        label: 'The line',
        text: 'One thread from idea to finished work.',
      },
      {
        key: 'name',
        label: 'Name',
        text: 'Fil',
      },
      {
        key: 'where',
        label: 'Where to get it',
        text: 'orbit.example',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
    images: [
      {
        key: 'logo',
        label: 'Logo',
        fit: 'contain',
      },
    ],
  },
  'ui-hero': {
    dur: 5,
    texts: [
      {
        key: 'kicker',
        label: 'Kicker',
        text: 'Introducing Fil',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'The whole launch, made in an afternoon.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
    images: [
      {
        key: 'shot',
        label: 'Screenshot',
        fit: 'cover',
      },
    ],
  },
  'ui-compare': {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'Less clutter. More room to think.',
      },
      {
        key: 'after',
        label: 'After label',
        text: 'After',
      },
      {
        key: 'before',
        label: 'Before label',
        text: 'Before',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
    images: [
      {
        key: 'shot',
        label: 'Before screenshot',
        fit: 'cover',
      },
      {
        key: 'shot2',
        label: 'After screenshot',
        fit: 'cover',
      },
    ],
  },
  'ui-features': {
    dur: 5,
    texts: [
      {
        key: 'features',
        label: 'Features',
        text: 'Stills that sell · Films that move · Models that turn',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
    images: [
      {
        key: 'shot',
        label: 'Screenshot',
        fit: 'cover',
      },
    ],
  },
  'ui-scroll': {
    dur: 5,
    texts: [
      {
        key: 'headline',
        label: 'Headline',
        text: 'Everything you’ve made, a scroll away.',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
    images: [
      {
        key: 'shot',
        label: 'Screenshot',
        fit: 'cover',
      },
    ],
  },
  'ui-phone': {
    dur: 5,
    texts: [
      {
        key: 'kicker',
        label: 'Kicker',
        text: 'Orbit for iPhone',
      },
      {
        key: 'headline',
        label: 'Headline',
        text: 'Every launch, in your pocket.',
      },
      {
        key: 'note',
        label: 'Notification',
        text: 'Launch published · Live in 4 places',
      },
    ],
    colors: [
      {
        name: '--bg',
        value: '#08090a',
      },
      {
        name: '--ink',
        value: '#f3f4f5',
      },
      {
        name: '--muted',
        value: '#8a8e96',
      },
      {
        name: '--card',
        value: '#141518',
      },
      {
        name: '--line',
        value: '#26282c',
      },
      {
        name: '--accent',
        value: '#a3abff',
      },
      {
        name: '--accent-ink',
        value: '#0b0c10',
      },
      {
        name: '--c1',
        value: '#efb36c',
      },
      {
        name: '--c2',
        value: '#ef7d9b',
      },
      {
        name: '--c3',
        value: '#82c1ee',
      },
    ],
    mode: 'dark',
    palettes: {
      light: [
        {
          name: '--bg',
          value: '#f5f5f3',
        },
        {
          name: '--ink',
          value: '#111215',
        },
        {
          name: '--muted',
          value: '#6a6e75',
        },
        {
          name: '--card',
          value: '#ffffff',
        },
        {
          name: '--line',
          value: '#dddcd8',
        },
        {
          name: '--accent',
          value: '#5560e0',
        },
        {
          name: '--accent-ink',
          value: '#ffffff',
        },
        {
          name: '--c1',
          value: '#e39a45',
        },
        {
          name: '--c2',
          value: '#e2617f',
        },
        {
          name: '--c3',
          value: '#4f9fd8',
        },
      ],
      dark: [
        {
          name: '--bg',
          value: '#08090a',
        },
        {
          name: '--ink',
          value: '#f3f4f5',
        },
        {
          name: '--muted',
          value: '#8a8e96',
        },
        {
          name: '--card',
          value: '#141518',
        },
        {
          name: '--line',
          value: '#26282c',
        },
        {
          name: '--accent',
          value: '#a3abff',
        },
        {
          name: '--accent-ink',
          value: '#0b0c10',
        },
        {
          name: '--c1',
          value: '#efb36c',
        },
        {
          name: '--c2',
          value: '#ef7d9b',
        },
        {
          name: '--c3',
          value: '#82c1ee',
        },
      ],
    },
    fonts: [
      {
        name: '--font-display',
        label: 'Headlines',
        value: 'Geist',
      },
      {
        name: '--font-text',
        label: 'Text',
        value: 'Geist',
      },
      {
        name: '--font-mono',
        label: 'Labels',
        value: 'Geist Mono',
      },
    ],
    images: [
      {
        key: 'phone',
        label: 'Phone screen',
        fit: 'cover',
      },
    ],
  },
};

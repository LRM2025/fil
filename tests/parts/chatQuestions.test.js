import test from 'node:test';
import assert from 'node:assert/strict';
import {
  questionsOfReply,
  answersText,
  answerOf,
  questionsText,
  questionsPast,
  MAX_QUESTIONS,
  MAX_OPTIONS,
} from '../../src/backend/chatQuestions.js';
import {
  resolveChat,
  keptPlan,
  chatInput,
  CHAT_SCHEMA,
  CHAT_SCHEMA_3D,
  CHAT_SCHEMA_DECK,
} from '../../server/chat.js';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LOOK = {
  question: 'Which look?',
  options: [
    { label: 'Cinematic', detail: 'Moody light and film grain' },
    { label: 'Clean studio' },
    { label: 'Hand-drawn' },
  ],
};
const LENGTH = {
  question: 'How long?',
  options: [{ label: '15 seconds' }, { label: '30 seconds' }],
};
const WHERE = {
  question: 'Where will it go?',
  options: ['X', 'Instagram', 'YouTube'],
  multi: true,
};

test('questions are read from Claude’s JSON: two to four answers each, at most four questions', () => {
  assert.deepEqual(questionsOfReply(JSON.stringify([LOOK, LENGTH])), [
    LOOK,
    LENGTH,
  ]);
  assert.deepEqual(questionsOfReply([WHERE]), [
    {
      question: 'Where will it go?',
      options: [{ label: 'X' }, { label: 'Instagram' }, { label: 'YouTube' }],
      multi: true,
    },
  ]);
  assert.deepEqual(
    questionsOfReply([
      { question: 'Sure?', options: ['Yes'] },
      { question: '', options: ['A', 'B'] },
      LENGTH,
      LENGTH,
    ]),
    [LENGTH],
  );
  assert.deepEqual(
    questionsOfReply([{ question: 'Which?', options: ['A', 'a', 'B'] }])[0]
      .options,
    [{ label: 'A' }, { label: 'B' }],
  );
  const many = Array.from({ length: 6 }, (_, i) => ({
    question: `Q${i}?`,
    options: ['A', 'B', 'C', 'D', 'E'],
  }));
  const out = questionsOfReply(many);
  assert.equal(out.length, MAX_QUESTIONS);
  assert.equal(out[0].options.length, MAX_OPTIONS);
  assert.deepEqual(questionsOfReply('not json'), []);
  assert.deepEqual(questionsOfReply('{"question":"x"}'), []);
  assert.deepEqual(questionsOfReply(undefined), []);
});

test('every answer goes back as one message, a line a question, own words included', () => {
  const qs = questionsOfReply([LOOK, LENGTH, WHERE]);
  const text = answersText(qs, [
    { pick: [0] },
    { own: 'about 20 seconds' },
    { pick: [2, 0] },
  ]);
  assert.equal(
    text,
    'Which look? Cinematic\nHow long? about 20 seconds\nWhere will it go? X, YouTube',
  );
  assert.equal(answersText(qs, [{ pick: [1] }]), 'Which look? Clean studio');
  assert.equal(answerOf(qs[0], { pick: [9] }), '');
});

test('where no card can show them, they read as words', () => {
  const qs = questionsOfReply([LOOK, LENGTH]);
  assert.equal(
    questionsText(qs),
    '- Which look? Cinematic / Clean studio / Hand-drawn\n- How long? 15 seconds / 30 seconds',
  );
  assert.equal(
    questionsPast(qs),
    '\n\n[Asked: Which look? (Cinematic / Clean studio / Hand-drawn); How long? (15 seconds / 30 seconds)]',
  );
  assert.equal(questionsPast([]), '');
});

const raw = (o = {}) => ({
  make: false,
  title: 'Launch film',
  reply: 'A few choices first.',
  request: '',
  attach: [],
  plan: { context: '', needs: [], options: [] },
  choices: ['Just make it'],
  questions: JSON.stringify([LOOK, LENGTH]),
  ...o,
});

test('a reply asks its questions as a card, kept with the reply, without quick replies', () => {
  assert.ok(CHAT_SCHEMA.required.includes('questions'));
  assert.ok(
    !('questions' in CHAT_SCHEMA_3D.properties) &&
      !CHAT_SCHEMA_3D.required.includes('questions'),
  );
  assert.ok(!('questions' in CHAT_SCHEMA_DECK.properties));
  const out = resolveChat(raw(), {});
  assert.equal(out.questions.length, 2);
  assert.deepEqual(out.choices, []);
  assert.deepEqual(keptPlan(out).questions, out.questions);
  assert.deepEqual(resolveChat(raw({ questions: '[]' }), {}).choices, [
    'Just make it',
  ]);
});

test('in the video editor’s Agent tab the questions join the reply’s words', () => {
  const out = resolveChat(raw(), { asks: false });
  assert.deepEqual(out.questions, []);
  assert.match(
    out.reply,
    /A few choices first\.\n\n- Which look\? Cinematic \/ Clean studio \/ Hand-drawn\n- How long\?/,
  );
});

test('a plan goes without questions', () => {
  const node = {
    name: '',
    prompt: 'A key frame',
    shape: 'default',
    rigging: 'off',
    sound: 'none',
    format: 'none',
    edit: 0,
    seconds: 0,
    uses: [],
    placeholder: '',
    feeds: [],
    design: false,
    kind: 'image',
  };
  const out = resolveChat(
    raw({
      make: true,
      request: 'A launch film',
      plan: {
        context: 'Film',
        needs: [],
        options: [{ summary: 'Make it', nodes: [node] }],
      },
    }),
    {},
  );
  assert.equal(out.plan.options.length, 1);
  assert.deepEqual(out.questions, []);
  assert.equal(keptPlan(out).questions, undefined);
});

test('a message says how much the chat lets start without asking', () => {
  const base = {
    workspaceId: id(1),
    canvasId: id(2),
    chatId: id(3),
    messageId: id(4),
    text: 'Go',
    paymentSource: 'personal',
  };
  assert.equal(chatInput({ ...base, auto: 100 }).auto, 100);
  assert.equal(chatInput(base).auto, undefined);
  for (const bad of [0, -5, 2.5, '100', 5000])
    assert.equal(chatInput({ ...base, auto: bad }), null);
});

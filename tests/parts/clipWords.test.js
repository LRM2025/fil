import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clipCat,
  clipGroups,
  clipLabel,
  clipMatches,
} from '../../src/backend/clipWords.js';

const KAYKIT = [
  '1H_Melee_Attack_Chop',
  '2H_Melee_Idle',
  'Block',
  'Cheer',
  'Death_A',
  'Idle',
  'Jump_Full_Long',
  'Lie_Idle',
  'Running_A',
  'Sit_Chair_Down',
  'Walking_A',
  'Walking_Backwards',
];

test('a motion reads as words', () => {
  assert.equal(clipLabel('1H_Melee_Attack_Chop'), '1h melee attack chop');
  assert.equal(clipLabel('Armature|Walk'), 'Walk');
  assert.equal(clipLabel('preset:running'), 'Run');
  assert.equal(clipLabel('WalkJump'), 'Walk jump');
  assert.equal(clipLabel('Dance_inplace'), 'Dance');
});

test('its kind comes from a word anywhere in it, a pose before a move', () => {
  assert.equal(clipCat('Walking_A'), 'Locomotion');
  assert.equal(clipCat('Running_A'), 'Locomotion');
  assert.equal(clipCat('2H_Melee_Idle'), 'Locomotion');
  assert.equal(clipCat('Jump_Full_Long'), 'Locomotion');
  assert.equal(clipCat('Lie_Idle'), 'Pose');
  assert.equal(clipCat('Sit_Chair_Down'), 'Pose');
  assert.equal(clipCat('Cheer'), 'Gestures');
  assert.equal(clipCat('Hip_Hop_Dancing'), 'Dance');
  assert.equal(clipCat('1H_Melee_Attack_Chop'), 'Action');
  assert.equal(clipCat('Headbutt'), 'Action');
});

test('a search finds every word in its words or its name', () => {
  assert.ok(clipMatches('1H_Melee_Attack_Chop', 'chop'));
  assert.ok(clipMatches('1H_Melee_Attack_Chop', 'melee CHOP'));
  assert.ok(clipMatches('1H_Melee_Attack_Chop', '1h'));
  assert.ok(!clipMatches('1H_Melee_Attack_Chop', 'chop jump'));
  assert.ok(clipMatches('Armature|Walk', 'armature'));
  assert.ok(clipMatches('Block', '  '));
});

test('a long list groups by kind, Play’s own on top, in the file’s order', () => {
  const groups = clipGroups(KAYKIT, { first: ['Idle', 'Walking_A', 'Gone'] });
  assert.deepEqual(
    groups.map((g) => [g.kind, g.names]),
    [
      ['Play', ['Idle', 'Walking_A']],
      [
        'Locomotion',
        ['2H_Melee_Idle', 'Jump_Full_Long', 'Running_A', 'Walking_Backwards'],
      ],
      ['Pose', ['Lie_Idle', 'Sit_Chair_Down']],
      ['Gestures', ['Cheer']],
      ['Action', ['1H_Melee_Attack_Chop', 'Block', 'Death_A']],
    ],
  );
});

test('a search leaves only the groups it finds something in', () => {
  assert.deepEqual(clipGroups(KAYKIT, { q: 'idle', first: ['Idle'] }), [
    { kind: 'Play', names: ['Idle'] },
    { kind: 'Locomotion', names: ['2H_Melee_Idle'] },
    { kind: 'Pose', names: ['Lie_Idle'] },
  ]);
  assert.deepEqual(clipGroups(KAYKIT, { q: 'nothing like it' }), []);
});

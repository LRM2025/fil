import test from 'node:test';
import assert from 'node:assert/strict';
import { STYLE_GUIDE, promptShows } from '../../server/pageImages.js';
import { aboutRef, addressText } from '../../server/code.js';

const SHOWS =
  'A photograph of a roaster in an apron tending a vintage brass and iron drum roaster in a sunlit workshop.';
const ID = '0d4c8f2a-1b2c-4d3e-8f90-123456789abc';

test('a picture matched to a lead is described by what it shows', () => {
  const about = aboutRef({
    prompt: `${STYLE_GUIDE}\n\n${SHOWS}`,
    name: 'Roaster story',
  });
  assert.equal(about, SHOWS);
  const listed = addressText([{ id: ID, about }]);
  assert.match(listed, /drum roaster/);
  assert.doesNotMatch(listed, /style guide|copy its content/);
});

test('only the note goes: other prompts stay as they are', () => {
  assert.equal(promptShows(SHOWS), SHOWS);
  assert.equal(
    promptShows(`${STYLE_GUIDE.replace('’', "'")}\n\n${SHOWS}`),
    SHOWS,
  );
  const asks = 'Use the reference image only as a style guide for the label.';
  assert.equal(promptShows(asks), asks);
  assert.equal(aboutRef({ prompt: '', name: 'Hero photo' }), 'Hero photo');
});

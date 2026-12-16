const { it } = require('node:test');
const assert = require('node:assert/strict');
const { canTransition } = require('../../src/utils/transitions');

it('canTransition allows only the moves in the state machine', () => {
  const table = [
    ['triggered', 'acknowledge', true],
    ['acknowledged', 'acknowledge', false],
    ['resolved', 'acknowledge', false],
    ['triggered', 'resolve', true],
    ['acknowledged', 'resolve', true],
    ['resolved', 'resolve', false],
    ['triggered', 'explode', false],
  ];
  for (const [from, action, expected] of table) {
    assert.equal(canTransition(from, action), expected, `${from} --${action}-->`);
  }
});

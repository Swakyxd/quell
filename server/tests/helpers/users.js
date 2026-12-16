const User = require('../../src/models/User');
const { signToken } = require('../../src/services/authService');

let n = 0;

/** Create a user directly in the DB and return it with a ready-made Authorization header. */
// The counter must go up on EVERY call: when it only went up for unnamed users, two calls in the
// same millisecond (fast CI runners) produced the same email and a duplicate-key error.
async function makeUser(role = 'responder', name) {
  const id = ++n;
  const user = await User.create({
    name: name ?? `User ${id}`,
    email: `user${id}@test.dev`,
    passwordHash: 'x',
    role,
  });
  return { user, auth: { Authorization: `Bearer ${signToken(user)}` } };
}

module.exports = { makeUser };

const User = require('../../src/models/User');
const { signToken } = require('../../src/services/authService');

let n = 0;

/** Create a user directly in the DB and return it with a ready-made Authorization header. */
async function makeUser(role = 'responder', name = `User ${++n}`) {
  const user = await User.create({
    name,
    email: `user${n}-${Date.now()}@test.dev`,
    passwordHash: 'x',
    role,
  });
  return { user, auth: { Authorization: `Bearer ${signToken(user)}` } };
}

module.exports = { makeUser };

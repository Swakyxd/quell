// All "now" reads go through here so tests can move time forward without waiting.
const clock = { now: () => new Date() };

module.exports = clock;

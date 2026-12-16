const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

// A throwaway in-memory MongoDB per test file. Replica set so transactions/indexes behave like Atlas.
let mongo;

async function startDb() {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await mongoose.connection.syncIndexes();
}

async function clearDb() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

async function stopDb() {
  await mongoose.disconnect();
  await mongo.stop();
}

module.exports = { startDb, clearDb, stopDb };

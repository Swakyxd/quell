const mongoose = require('mongoose');
const env = require('./config/env');
const { connectDb } = require('./config/db');
const app = require('./app');

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

async function start() {
  await connectDb(env.MONGODB_URI);
  const server = app.listen(env.PORT, () => console.log(`API listening on :${env.PORT}`));

  process.on('SIGTERM', async () => {
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  });
}

start().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});

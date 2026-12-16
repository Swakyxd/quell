// Standalone escalation worker process: `npm run worker`.
const mongoose = require('mongoose');
const env = require('./config/env');
const { connectDb } = require('./config/db');
const { startEscalationWorker } = require('./jobs/escalationWorker');

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

connectDb(env.MONGODB_URI)
  .then(() => {
    const stop = startEscalationWorker();
    process.on('SIGTERM', async () => {
      stop();
      await mongoose.disconnect();
      process.exit(0);
    });
  })
  .catch((err) => {
    console.error('Worker failed to start:', err);
    process.exit(1);
  });

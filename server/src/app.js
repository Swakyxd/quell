const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const env = require('./config/env');
const { notFound, errorHandler } = require('./middlewares/errorHandler');

// The app is built here without listen(), so tests can import it directly.
const app = express();
app.set('trust proxy', env.TRUST_PROXY);

app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => res.json({ data: { status: 'ok' } }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/services', require('./routes/services'));
app.use('/api/api-keys', require('./routes/apiKeys'));
app.use('/api/escalation-policies', require('./routes/policies'));
app.use('/api/oncall', require('./routes/oncall'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/incidents', require('./routes/incidents'));
app.use('/api/metrics', require('./routes/metrics'));
app.use('/api/users', require('./routes/users'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;

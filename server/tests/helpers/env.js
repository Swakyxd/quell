// Preloaded (--require) before any test file, so config/env.js validation passes.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'set-by-memory-server';
process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

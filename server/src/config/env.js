const { z } = require('zod');

// Validate all configuration once at startup and fail fast if anything is missing.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters (try: openssl rand -hex 32)'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  // Number of proxies in front of the app (Render: 1). Needed so req.ip is the real client IP for
  // rate limiting; 0 locally, otherwise anyone could fake their IP with X-Forwarded-For.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  RUN_WORKER: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:');
  for (const issue of parsed.error.issues)
    console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

module.exports = parsed.data;

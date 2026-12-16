const { z } = require('zod');

const register = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  email: z.email('Invalid email').trim().toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
});

const login = z.object({
  email: z.email('Invalid email').trim().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

module.exports = { register, login };

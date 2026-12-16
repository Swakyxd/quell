import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // In development the API runs on :4000; proxying /api avoids CORS entirely.
  server: { proxy: { '/api': 'http://localhost:4000' } },
  test: { environment: 'jsdom', include: ['src/**/*.test.jsx'] },
});

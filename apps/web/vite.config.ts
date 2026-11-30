import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { stockfish } from './vite/stockfish.js';

// Cross-origin isolation enables SharedArrayBuffer, which the multi-threaded engine needs.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  plugins: [react(), tailwindcss(), stockfish()],
  server: {
    port: 5173,
    headers: isolation,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        ws: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  preview: { headers: isolation },
});

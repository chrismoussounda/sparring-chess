import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { stockfish } from './vite/stockfish.js';

// Cross-origin isolation enables SharedArrayBuffer, which the multi-threaded engine needs.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const proxy = {
  '/api': {
    target: 'http://localhost:3000',
    ws: true,
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    stockfish(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Sparring',
        short_name: 'Sparring',
        description: 'Train with a partner that thinks out loud.',
        theme_color: '#2f5d50',
        background_color: '#f6f1e7',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,mp3,wasm}'],
        // Only the default sound set is installed up front; the others are cached once picked.
        globIgnores: ['sound/{piano,nes,futuristic}/**', 'og.png'],
        // The lite engine's WASM files are about 1.8 MB each.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
        // Board images are only fetched once picked, then kept for offline use.
        runtimeCaching: [
          {
            urlPattern: /\/board\/[\w-]+\.jpg$/,
            handler: 'CacheFirst',
            options: { cacheName: 'boards', expiration: { maxEntries: 8 } },
          },
          {
            urlPattern: /\/sound\/\w+\/\w+\.mp3$/,
            handler: 'CacheFirst',
            options: { cacheName: 'sounds', expiration: { maxEntries: 40 } },
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    headers: isolation,
    proxy,
  },
  preview: { headers: isolation, proxy },
});

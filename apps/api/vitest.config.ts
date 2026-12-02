import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // A file's first Fastify app compiles its route schemas: past 5 s when every package tests at once.
    testTimeout: 15_000,
  },
});

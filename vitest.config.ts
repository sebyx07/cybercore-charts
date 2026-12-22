import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Ember ships its `@ember/*` modules inside ember-source; apps get the mapping from their
    // build, the Ember adapter tests get it here.
    alias: [{ find: /^@ember\/(.+)$/, replacement: 'ember-source/@ember/$1/index.js' }],
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Only ends a test that hangs. bin/check runs the suite next to the other steps, and a busy
    // machine must not fail one that merely waited for a CPU.
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      reporter: ['text', 'json-summary', 'html'],
    },
  },
});

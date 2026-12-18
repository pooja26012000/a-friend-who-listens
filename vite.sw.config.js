import { defineConfig } from 'vite';

// The service worker is one plain file at /sw.js, built from the same source as the app so both use
// the same rules for which step a check in follows up. Runs after the app build, into the same dist.
export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    rollupOptions: { input: 'src/sw.js', output: { format: 'iife', entryFileNames: 'sw.js' } },
  },
});

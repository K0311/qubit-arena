import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

/**
 * The menu's 3D board is a lazy chunk, so the browser would only learn about it after the main
 * bundle has run. Name it in index.html to download both together; low priority, so the menu text
 * still comes first.
 */
function preloadMenuBoard(): Plugin {
  return {
    name: 'preload-menu-board',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle, chunk: entry }) {
        const board = Object.values(bundle ?? {}).find(
          (c) => c.type === 'chunk' && c.facadeModuleId?.endsWith('/board3d/menu-board.tsx'),
        );
        if (board?.type !== 'chunk') return [];
        return [board.fileName, ...board.imports]
          .filter((file) => file !== entry?.fileName)
          .map((file) => ({
            tag: 'link',
            attrs: {
              rel: 'modulepreload',
              crossorigin: true,
              fetchpriority: 'low',
              href: `/${file}`,
            },
            injectTo: 'head' as const,
          }));
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), preloadMenuBoard()],
  server: {
    port: 5173,
    strictPort: true,
    // Compile the first screen when the dev server starts, not when the page first asks for it.
    warmup: { clientFiles: ['./src/main.tsx', './src/components/board3d/menu-board.tsx'] },
  },
  // The 3D board chunk (three.js, about 850 kB) is lazy: the menu and the game screen load it.
  build: { chunkSizeWarningLimit: 900 },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
});

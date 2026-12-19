import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Relative base: the build serves from any GitHub Pages repo path without a rename touching config.
  base: './',
  // The lazy deck.gl chunk (flow canvas) is the only chunk over 500 kB and never blocks first paint.
  build: { chunkSizeWarningLimit: 800 },
  test: {
    include: ['src/**/*.test.ts'],
  },
})

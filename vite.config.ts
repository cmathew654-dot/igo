import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Relative base: the build serves from any GitHub Pages repo path without a rename touching config.
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
  },
})

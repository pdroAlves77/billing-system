import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  base: './',
  envDir: false,
  envPrefix: [],
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: mode === 'demo' ? undefined : { '/charges': 'http://127.0.0.1:8080' },
  },
  test: { environment: 'jsdom' },
}))

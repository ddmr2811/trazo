import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { host: process.env.HOST ?? '127.0.0.1', port: 8811, proxy: { '/api': `http://${process.env.HOST ?? '127.0.0.1'}:${process.env.PORT ?? 8810}` } },
  build: { chunkSizeWarningLimit: 900 },
})

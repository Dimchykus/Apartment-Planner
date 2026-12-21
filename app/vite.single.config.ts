import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One self-contained HTML file (JS, CSS and plan images inlined) that works offline, straight from disk.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  resolve: { alias: [{ find: /^.*\/lib\/piper$/, replacement: fileURLToPath(new URL('./src/lib/piperStub.ts', import.meta.url)) }] },
  build: { outDir: 'dist-single', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 6000, cssCodeSplit: false },
})

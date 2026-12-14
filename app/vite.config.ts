import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { rmSync } from 'node:fs'

// Dos páginas: la aplicación (pizarras y, más adelante, el resto) y el análisis de vídeo, que lleva su propio tema oscuro y se mantiene aislado.
export default defineConfig({
  base: './',   // rutas relativas: la carpeta dist/ funciona desde cualquier dirección o subcarpeta, sin servidor propio ni instalación
  // El modelo de transcripción (public/modelos, ~110 MB) solo lo usa la página de gestión: fuera de esta compilación.
  plugins: [react(), { name: 'sin-modelos', closeBundle: () => rmSync(resolve(__dirname, 'dist/modelos'), { recursive: true, force: true }) }],
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), atalaya: resolve(__dirname, 'atalaya.html') },
    },
  },
  optimizeDeps: {
    // El pre-bundling rompe el Worker interno de ffmpeg.wasm (new URL('./worker.js', import.meta.url)); workaround documentado por ffmpeg.wasm.
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', '@electric-sql/pglite'],
  },
})

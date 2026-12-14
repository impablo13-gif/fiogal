import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// Compilación de la página de gestión (gestion.html) en su propia carpeta, sin tocar vite.config.ts ni dist/.
// Uso: npx vite build -c vite.gestion.config.ts   ·   npx vite preview -c vite.gestion.config.ts --port 8768
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  build: { outDir: 'dist-gestion', rollupOptions: { input: { gestion: resolve(__dirname, 'gestion.html') } } },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
})

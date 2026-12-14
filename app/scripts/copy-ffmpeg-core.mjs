// Copia el nucleo de ffmpeg.wasm (un solo hilo) desde node_modules a public/ffmpeg
// para servirlo desde el propio origen, sin depender de un CDN externo.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
// El build ESM, no el UMD: el worker interno de @ffmpeg/ffmpeg carga el
// nucleo con `await import(coreURL)` y espera un `export default` — el UMD
// no lo tiene, asi que el worker falla con "failed to import ffmpeg-core.js".
const srcDir = join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm')
const destDir = join(root, 'public', 'ffmpeg')

const files = ['ffmpeg-core.js', 'ffmpeg-core.wasm']

if (!existsSync(srcDir)) {
  console.warn(`[copy-ffmpeg-core] No se encontro ${srcDir}; ¿esta instalado @ffmpeg/core?`)
  process.exit(0)
}

mkdirSync(destDir, { recursive: true })

for (const file of files) {
  const src = join(srcDir, file)
  if (!existsSync(src)) {
    console.warn(`[copy-ffmpeg-core] Falta ${src}`)
    continue
  }
  copyFileSync(src, join(destDir, file))
  console.log(`[copy-ffmpeg-core] Copiado ${file} -> public/ffmpeg/`)
}

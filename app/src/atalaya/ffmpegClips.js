// Corte y union de clips con ffmpeg.wasm -- todo dentro del navegador,
// nucleo autoalojado en public/ffmpeg/ (sin CDN, funciona offline una vez
// cacheado). Usa copia de flujo (`-c copy`), sin recodificar: mucho mas
// rapido, con precision de fotograma clave -- de sobra para revisar jugadas.
// Opcion "corte exacto": recodifica cada clip (H.264 + AAC, siempre .mp4) para
// que empiece justo donde se marco; es mucho mas lento (ffmpeg.wasm usa un solo hilo).
//
// El video se MONTA (WORKERFS) en lugar de copiarlo a la memoria de ffmpeg:
// asi un partido completo de varios GB no se duplica en RAM. Si el montaje
// no esta disponible, cae a la copia en memoria (limitada a ~2 GB).

let ffmpegPromise = null
let progressCb = null // quien escucha el progreso ({ progress, time en microsegundos de salida }) de la operacion en curso

export async function getFFmpeg(onLog) {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const { FFmpeg } = await import('@ffmpeg/ffmpeg')
      const ffmpeg = new FFmpeg()
      if (onLog) ffmpeg.on('log', ({ message }) => onLog(message))
      ffmpeg.on('progress', (p) => progressCb?.(p))
      const base = import.meta.env.BASE_URL
      const coreURL = new URL(`${base}ffmpeg/ffmpeg-core.js`, window.location.href).href
      const wasmURL = new URL(`${base}ffmpeg/ffmpeg-core.wasm`, window.location.href).href
      await ffmpeg.load({ coreURL, wasmURL })
      return ffmpeg
    })().catch((err) => {
      ffmpegPromise = null
      throw err
    })
  }
  return ffmpegPromise
}

async function openInput(ffmpeg, file, onProgress) {
  const ext = (file.name?.split('.').pop() || 'mp4').toLowerCase()
  if (file.name) {
    try {
      await ffmpeg.createDir('/data')
      await ffmpeg.mount('WORKERFS', { files: [file] }, '/data')
      return {
        path: `/data/${file.name}`,
        ext,
        close: async () => {
          try { await ffmpeg.unmount('/data') } catch { /* ya desmontado */ }
          try { await ffmpeg.deleteDir('/data') } catch { /* ya borrado */ }
        },
      }
    } catch {
      try { await ffmpeg.unmount('/data') } catch { /* nada montado */ }
      try { await ffmpeg.deleteDir('/data') } catch { /* nada creado */ }
    }
  }
  const { fetchFile } = await import('@ffmpeg/util')
  onProgress?.('Leyendo el vídeo en memoria…')
  const name = `input.${ext}`
  await ffmpeg.writeFile(name, await fetchFile(file))
  return { path: name, ext, close: async () => { try { await ffmpeg.deleteFile(name) } catch { /* ya borrado */ } } }
}

// Argumentos de ffmpeg de un corte. Con `exact` se recodifica: -ss ANTES de -i busca el
// fotograma clave anterior y descarta lo que sobra, asi que el clip arranca en el instante pedido.
export function cutArgs({ path, start, end, outName, exact = false, preset = 'veryfast' }) {
  const duration = Math.max(0.2, end - start)
  if (exact) {
    return [
      '-ss', String(start), '-i', path, '-t', String(duration),
      '-c:v', 'libx264', '-preset', preset, '-crf', '21', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outName,
    ]
  }
  return ['-ss', String(start), '-i', path, '-t', String(duration), '-c', 'copy', '-avoid_negative_ts', 'make_zero', outName]
}

async function cutRange(ffmpeg, input, start, end, outName, exact, preset) {
  await ffmpeg.exec(cutArgs({ path: input.path, start, end, outName, exact, preset }))
}

// Cortador reutilizable: abre el video UNA vez y deja cortar y unir tramos (sin
// recodificar). Los cortes viven en el sistema de archivos de ffmpeg y se leen
// o se unen por nombre. Hay que llamar a close().
export async function openCutter(videoFile, onProgress, { exact = false, preset = 'ultrafast' } = {}) {
  const ffmpeg = await getFFmpeg()
  onProgress?.('Preparando el vídeo…')
  const input = await openInput(ffmpeg, videoFile, onProgress)
  const alive = new Set()
  let n = 0
  const drop = async (name) => {
    alive.delete(name)
    try { await ffmpeg.deleteFile(name) } catch { /* ya borrado */ }
  }
  const ext = exact ? 'mp4' : input.ext
  return {
    ext,
    async cut(start, end) {
      const name = `corte_${n++}.${ext}`
      // el "progress" de ffmpeg.wasm se mide contra el video ENTERO; aqui se mide contra este clip
      const clipSeconds = Math.max(0.2, end - start)
      progressCb = exact ? ({ time }) => onProgress?.(`Recodificando con precisión… ${Math.round(Math.min(1, Math.max(0, time / 1e6 / clipSeconds)) * 100)} %`) : null
      try {
        await cutRange(ffmpeg, input, start, end, name, exact, preset)
      } finally {
        progressCb = null
      }
      alive.add(name)
      return name
    },
    read: (name) => ffmpeg.readFile(name),
    remove: drop,
    async concat(names) {
      const list = `lista_${n++}.txt`
      const out = `union_${n++}.${ext}`
      await ffmpeg.writeFile(list, names.map((x) => `file '${x}'`).join('\n'))
      alive.add(list)
      try {
        await ffmpeg.exec(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out])
        alive.add(out)
        return await ffmpeg.readFile(out)
      } finally {
        await drop(list)
        await drop(out)
      }
    },
    async close() {
      for (const name of [...alive]) await drop(name)
      await input.close()
    },
  }
}

// WebM (grabado en el navegador) -> MP4 H.264/AAC, para reproducirlo en cualquier sitio.
export async function convertWebmToMp4(webmBlob, onProgress) {
  const { fetchFile } = await import('@ffmpeg/util')
  const ffmpeg = await getFFmpeg()
  onProgress?.('Convirtiendo a MP4…')
  await ffmpeg.writeFile('in.webm', await fetchFile(webmBlob))
  try {
    await ffmpeg.exec(['-i', 'in.webm', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', 'out.mp4'])
    const data = await ffmpeg.readFile('out.mp4')
    return new Blob([data.buffer], { type: 'video/mp4' })
  } finally {
    try { await ffmpeg.deleteFile('in.webm') } catch { /* ya borrado */ }
    try { await ffmpeg.deleteFile('out.mp4') } catch { /* ya borrado */ }
  }
}

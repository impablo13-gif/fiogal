// Destinos de la exportacion. Todos tienen la misma forma:
//   add(path, data)  guarda un archivo (path con '/' = subcarpetas; data = Uint8Array | Blob | string)
//   finish()         cierra (genera el .zip, etc.)
//   abort()          descarta lo pendiente
//
//   zip      un unico .zip con todo dentro (carpeta por lista)
//   folder   archivos SUELTOS escritos en una carpeta que elige el usuario
//            (File System Access API: Chrome / Edge; sin zip, sin pasar por Descargas)
//   files    descargas sueltas una a una (funciona en cualquier navegador)

const MIME = { csv: 'text/csv;charset=utf-8', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', png: 'image/png', json: 'application/json' }

export const mimeOf = (path) => MIME[path.split('.').pop().toLowerCase()] || 'application/octet-stream'

export function toBlob(data, path) {
  return data instanceof Blob ? data : new Blob([data], { type: mimeOf(path) })
}

export function canPickFolder() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'
}

export function browserDownload(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function createZipSink({ JSZip, zipName, download = browserDownload }) {
  let zip = new JSZip()
  return {
    async add(path, data) {
      zip.file(path, data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data)
    },
    // STORE: los videos ya estan comprimidos, comprimir de nuevo solo gasta tiempo
    async finish() {
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true })
      download(blob, zipName)
      return `${zipName} (en tu carpeta de Descargas)`
    },
    abort() { zip = null },
  }
}

// rootHandle: FileSystemDirectoryHandle elegido por el usuario. Se crea dentro la subcarpeta `folderName`.
export function createFolderSink({ rootHandle, folderName }) {
  let base = null
  return {
    async add(path, data) {
      base = base || (await rootHandle.getDirectoryHandle(folderName, { create: true }))
      const parts = path.split('/')
      const file = parts.pop()
      let dir = base
      for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true })
      const handle = await dir.getFileHandle(file, { create: true })
      const w = await handle.createWritable()
      try {
        await w.write(data)
        await w.close()
      } catch (err) {
        try { await w.abort() } catch { /* ya cerrado */ }
        throw err
      }
    },
    async finish() { return `carpeta «${folderName}»` },
    abort() { /* lo ya escrito se queda en la carpeta */ },
  }
}

export function createDownloadsSink({ download = browserDownload, delay = 400, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  return {
    async add(path, data) {
      download(toBlob(data, path), path.replace(/\//g, ' - '))
      await sleep(delay) // el navegador limita las descargas simultaneas
    },
    async finish() { return 'tu carpeta de Descargas' },
    abort() { /* lo ya descargado se queda */ },
  }
}

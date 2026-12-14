// Almacen de proyectos con cache en memoria y escritura diferida a un
// "backend" (IndexedDB en el navegador). Es logica pura, con el backend
// inyectado, para poder probarla sin navegador.
//
//   backend: { loadAll(): Promise<project[]>, putMany(list): Promise, remove(id): Promise }
//   legacy:  { read(): project[], clear(): void }   (datos antiguos en localStorage)
//
// Las lecturas son sincronas (cache); las escrituras se agrupan (throttle) y
// devuelven una promesa con true/false segun si llegaron a disco.

export function createProjectStore({ backend, legacy = null, delay = 300, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let cache = []
  const pending = new Map()
  let timer = null
  let waiters = []
  let writing = Promise.resolve()

  const indexOf = (id) => cache.findIndex((p) => p.id === id)

  // Carga el backend y migra lo que hubiera en el almacenamiento antiguo.
  // Los datos antiguos solo se borran cuando se ha comprobado que estan en el backend.
  async function init() {
    cache = await backend.loadAll()
    const report = { migrated: 0, kept: false, error: null }
    const old = legacy?.read() || []
    const missing = old.filter((p) => p?.id && !cache.some((c) => c.id === p.id))
    if (old.length === 0) return report
    try {
      if (missing.length) await backend.putMany(missing)
      const stored = new Set((await backend.loadAll()).map((p) => p.id))
      if (!old.every((p) => !p?.id || stored.has(p.id))) throw new Error('la comprobación de lectura no coincide')
      cache = await backend.loadAll()
      legacy.clear()
      report.migrated = missing.length
    } catch (err) {
      // no se pudo asegurar la copia: los datos antiguos se quedan donde estaban y se siguen mostrando
      for (const p of missing) cache.push(p)
      report.kept = true
      report.error = err?.message || String(err)
    }
    return report
  }

  const list = () => cache.slice()

  function flush() {
    if (timer) { clearTimer(timer); timer = null }
    const batch = [...pending.values()]
    pending.clear()
    const done = waiters
    waiters = []
    if (!batch.length) { done.forEach((w) => w(true)); return writing }
    writing = writing
      .then(() => backend.putMany(batch))
      .then(() => done.forEach((w) => w(true)))
      .catch((err) => {
        console.warn('No se pudo guardar en el almacenamiento del navegador', err)
        // lo no guardado vuelve a la cola para reintentarlo en el siguiente guardado
        for (const p of batch) if (!pending.has(p.id) && indexOf(p.id) >= 0) pending.set(p.id, cache[indexOf(p.id)])
        done.forEach((w) => w(false))
      })
    return writing
  }

  function upsert(project) {
    const i = indexOf(project.id)
    if (i >= 0) cache[i] = project
    else cache.push(project)
    pending.set(project.id, project)
    return new Promise((resolve) => {
      waiters.push(resolve)
      if (!timer) timer = setTimer(flush, delay)
    })
  }

  async function remove(id) {
    cache = cache.filter((p) => p.id !== id)
    pending.delete(id)
    await writing
    await backend.remove(id)
  }

  return { init, list, upsert, remove, flush, hasPending: () => pending.size > 0 }
}

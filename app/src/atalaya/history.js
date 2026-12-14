// Historial deshacer / rehacer de una lista de jugadas (instantaneas inmutables).
// `record(prev)` se llama cuando la lista cambia (con la version anterior);
// `undo(current)` y `redo(current)` devuelven la lista a restaurar o null.

export function createHistory(limit = 200) {
  let past = []
  let future = []
  return {
    record(prev) {
      past.push(prev)
      if (past.length > limit) past.shift()
      future = []
    },
    undo(current) {
      if (!past.length) return null
      future.push(current)
      return past.pop()
    },
    redo(current) {
      if (!future.length) return null
      past.push(current)
      return future.pop()
    },
    clear() { past = []; future = [] },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  }
}

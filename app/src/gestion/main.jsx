import { createRoot } from 'react-dom/client'
import '../index.css'
import './gestion.css'
import Gestion from './Gestion.jsx'

createRoot(document.getElementById('root')).render(<Gestion />)

// Uso sin cobertura: el trabajador de servicio guarda la aplicación y la base (WASM). Las anotaciones ya se escriben en el propio navegador.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw-gestion.js')
  // La primera visita carga antes de que el trabajador controle la página: se le pasan los ficheros ya descargados, un poco después.
  const guardar = () => navigator.serviceWorker.ready.then((r) => r.active.postMessage([location.pathname, './favicon.svg', ...performance.getEntriesByType('resource').map((e) => e.name)]))
  window.addEventListener('load', () => setTimeout(guardar, 4000))
}

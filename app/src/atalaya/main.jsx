import { createRoot } from 'react-dom/client'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/oswald/500.css'
import '@fontsource/oswald/600.css'
import '@fontsource/oswald/700.css'
import './atalaya.css'
import App from './App.jsx'
import { initStorage } from './storage.js'

// Los análisis viven en IndexedDB: hay que cargarlos (y migrar los antiguos) antes de pintar la aplicación.
// Sin StrictMode: el vídeo y ffmpeg.wasm no toleran bien el doble montaje de desarrollo.
initStorage().finally(() => {
  createRoot(document.getElementById('root')).render(<App />)
})

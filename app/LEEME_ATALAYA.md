# Análisis de vídeo (Atalaya) dentro de FíoGal

Atalaya (`Documents/noia-longomatch`), la aplicación tipo LongoMatch del flujo NPA STATS, está portada **completa** como una página propia de la aplicación: `atalaya.html` (se abre desde la pantalla de inicio con «Abrir el análisis de vídeo»). Va aislada porque lleva su propio tema oscuro y sus estilos globales.

## Qué incluye
Etiquetado con paneles configurables y teclas rápidas, línea de tiempo, listas de reproducción, telestración sobre el vídeo (21 herramientas, seguimiento básico de un objeto), importación de NPA STATS, exportación de clips (sin recodificar o «corte exacto» con ffmpeg.wasm), informes en .json/.csv, copias de seguridad en carpeta, y las tres pizarras (que son **el mismo código** que usa la pantalla Pizarras de FíoGal, sin duplicar).

## Cambios respecto a Atalaya
- **Fotos de jugadores desactivadas** (`src/atalaya/privacidad.js`, `FOTOS_PERMITIDAS = false`): no se importan de NPA STATS ni de archivos de plantilla y no se pueden subir. Son menores. Cinco pruebas se adaptaron a esta regla y se añadió una que lo vigila.
- **Aviso de privacidad** en la pantalla de inicio y enlace «Volver a FíoGal».
- Las rutas de las pizarras apuntan a `src/pizarras/`; React 19 en lugar de 18.
- Sin cambios en la lógica de etiquetado, dibujo, importación ni exportación.

## Qué se comprobó (vídeo SINTÉTICO de 12 s, 640×360)
- Se carga el vídeo y se crea el análisis; se etiqueta una jugada («Tiro») y aparece la codificación rápida.
- Exportar un clip **sin recodificar**: mp4 válido de 8,0 s. Exportar con **corte exacto** (ffmpeg.wasm, libx264): mp4 válido de 8,0 s en 2 s. El worker de ffmpeg funciona con Vite 8.
- Se abren la telestración, el importador de NPA STATS y las pizarras 2D y 3D (WebGL) desde dentro del análisis. Sin errores de consola.
- 182 pruebas portadas de la lógica (`npm test`, junto a las 58 de las pizarras).

## Qué NO se comprobó
- **Ningún partido real**, ni vídeos de varios GB, ni la importación de NPA STATS con datos reales (las pruebas usan datos sintéticos).
- La interfaz tiene pruebas manuales mínimas: solo la lógica pura está cubierta por tests. No se probó en móvil ni en dispositivos táctiles reales.
- El vídeo con dibujos se graba en tiempo real y la conversión a MP4 es lenta en 1080p (ver el README original de Atalaya).

## Privacidad y datos
- Todo ocurre **en el navegador** (IndexedDB): el vídeo y el análisis no se suben a ningún servidor. Atalaya no hace peticiones de red; ffmpeg se sirve desde `public/ffmpeg/`.
- **No está conectada a la base de datos de FíoGal.** Si el navegador borra sus datos, se pierde el análisis: usa las copias de seguridad.
- Trabaja por **dorsal**. Los nombres, si se ponen, quedan en el navegador y en las copias exportadas.
- Un vídeo exportado con rostros de menores necesita **consentimiento de imagen** vigente y no debe circular fuera del cuerpo técnico.
- Si se quisiera guardar vídeo o análisis en la base de datos habría que pasar antes por el registro de lecturas, el consentimiento y la evaluación de impacto: no se ha hecho.

## Licencias
`@ffmpeg/core` incluye códecs (por ejemplo x264) con licencia **GPL**. Su uso interno en el navegador no plantea problema, pero si FíoGal se distribuyera como producto hay que revisar las licencias con un jurista.

## Cómo ejecutarla
```bash
cd app
npm install     # copia el núcleo de ffmpeg a public/ffmpeg (no se sube al repositorio)
npm run dev     # http://localhost:5173/atalaya.html
npm test        # 240 pruebas (58 de las pizarras + 182 del análisis de vídeo)
npm run build
```

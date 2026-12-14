# Pizarras de FíoGal (portadas de Atalaya)

Las tres pizarras del flujo **NPA STATS → Atalaya (noia-longomatch)** están portadas aquí **sin cambiar su lógica**:

| Pizarra | Qué hace |
|---|---|
| **2D** | Pista completa, media pista o en blanco; fichas con orientación corporal; muñecos articulados (12 articulaciones); flechas de pase, desplazamiento, conducción y tiro; zonas y textos; animación por fotogramas; exporta PNG y vídeo WebM. |
| **Porteros** | Plano de portería frontal, cenital y de perfil; zonas de finalización (6 o 9); ángulo de tiro; marcas de gol y parada con porcentaje. Es el mismo editor que la 2D con fondos propios. |
| **3D** | Pista de 40 × 20 m a escala con dos equipos de cinco; cámaras; sistemas 3-1, 4-0, 2-2 y rombo; zonas 1-2-3; animación con trayectorias; exporta PNG y vídeo WebM. |

## Dónde está el código
- `src/pizarras/board2d/`, `src/pizarras/board3d/`, `src/pizarras/Board2DModal.jsx`, `src/pizarras/Board3DModal.jsx`: copiados de `Documents/noia-longomatch/src` (solo se cambiaron las rutas de importación).
- `src/pizarras/pizarras.css`: estilos extraídos de Atalaya; las variables de color están acotadas a `.lm-b3d` para no afectar al resto.
- `src/pizarras/proyecto.js`: el «documento de pizarras» (`boards2d`, `boardsGk`, `boards3d`), adaptado de `model.js` de Atalaya.
- `src/almacen.js`: guardado local en IndexedDB, exportar e importar JSON.
- `tests/pizarras/`: las 58 pruebas de Atalaya sobre los modelos (`npm test`).

## Cómo usarlas
```bash
cd app
npm install
npm run dev     # http://localhost:5173
npm test        # 58 pruebas de la lógica de las pizarras
npm run build
```

## Qué NO está hecho
- **No hay guardado en servidor, a propósito:** las pizarras viven en el navegador (IndexedDB) y no se suben a ninguna base de datos (decisión del 02-11-2026). Para pasarlas a otra persona u ordenador, usa Exportar e Importar (archivo JSON).
- Las limitaciones de las pizarras de Atalaya siguen valiendo: el vídeo exportado se graba en tiempo real; las poses de los muñecos de portero son genéricas y no están validadas por un entrenador de porteros; la pizarra 3D no está probada en móvil o tableta reales.
- Nada de esto se ha probado todavía con datos reales ni en dispositivos táctiles reales.

## Privacidad
Las pizarras **no deben contener nombres de jugadores**: solo dorsales o funciones. Como no se envían a ningún servidor, no hay filtro automático: la responsabilidad es de quien dibuja. Si exportas un JSON, trátalo como un documento interno.

## Usarlas sin instalar nada
- Se construyen con `npm run build` y la carpeta `app/dist/` se aloja como archivos estáticos en cualquier web o subcarpeta (las rutas son relativas). No hace falta servidor propio ni instalar nada en el ordenador de quien las usa: basta abrir la dirección en el navegador.
- Cada navegador guarda sus propios datos; un navegador distinto o el modo privado no ven lo de otro. Compartir = Exportar / Importar.
- Abrir los archivos con doble clic (`file://`) **no funciona**: hace falta una dirección web.
- El análisis de vídeo (`atalaya.html`) funciona igual, también sin instalar.

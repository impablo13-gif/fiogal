# FíoGal

Gestión de selecciones de fútbol sala en el móvil: jugadores y seguimiento, sesiones y modo pista, convocatorias, calendario, partidos y rivales, pizarras y análisis de vídeo.

**Es una demostración con datos inventados.** No hay servidor ni inicio de sesión: la base de datos (Postgres en el navegador, con los mismos permisos que `sql/`) vive en tu dispositivo. No introduzcas datos reales de menores.

## Instalar como app
Abre la web en el móvil y elige «Instalar app» (Android) o «Compartir → Añadir a pantalla de inicio» (iPhone).

Tus datos no se sincronizan entre dispositivos: usa «Copia de seguridad» (usuario Administración). Una versión nueva con cambios en la base empieza de cero.

## Desarrollo
```
cd app && npm ci && npm run modelo && npm test
npx vite -c vite.gestion.config.ts
cd ../db-tests && npm ci && npm test
```

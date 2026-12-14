# BORRADOR · Finalidad y necesidad de cada dato personal del menor (H-12)

> Borrador técnico para el delegado de protección de datos y el registro de actividades de tratamiento. **No es una decisión**: la columna «Propuesta» es una recomendación del desarrollador; la decisión de mantener, reducir o eliminar cada dato es del responsable del tratamiento. Principio aplicable: minimización (RGPD art. 5.1.c; LOPDGDD art. 73.e como tipo de infracción grave).

| Dato | Dónde | Finalidad concreta en la plataforma | ¿Se puede lograr sin él? | Propuesta |
|---|---|---|---|---|
| Nombre y apellidos | `jugador` | Identificar al jugador en convocatorias, listas y fichas | No (los equipos y las listas oficiales lo exigen) | Mantener |
| Fecha de nacimiento completa | `jugador.nacimiento` | Verificar elegibilidad por categoría y detectar sesgo de edad relativa (se usa el mes) | Parcialmente: el año basta para la categoría; el mes para el análisis de edad relativa; el día no se necesita | **Reducir a año y mes** salvo que las bases del campeonato exijan la fecha completa para la lista oficial (verificar en la normativa de cada competición) |
| Club actual | `jugador.club_actual` | Contexto de procedencia; coordinación con el club | Sí en la mayoría de usos | Mantener solo si se coordina con clubes; si no, eliminar |
| Club en cada lista de campeonato | `lista_jugador.club`, `club_matriz`, `club_nivel` | Lo exigen las bases (cupo por club, filiales, nivel) | No para las listas oficiales | Mantener solo en listas; se suprime en la seudonimización |
| Localidad | `jugador.localidad` | Logística de viajes y detección de zonas con poca captación | Sí | **Eliminar o hacer opcional** con justificación; valorar municipio en lugar de localidad |
| Demarcación, pierna, perfil de juego | `jugador.*` | Seguimiento deportivo y composición de convocatorias | Parcialmente | Mantener demarcación y pierna; **evitar texto libre** en `perfil_juego` |
| Pertenencia a selecciones e histórico | `pertenencia` | Seguimiento longitudinal (finalidad central del proyecto) | No | Mantener, con plazo de conservación |
| Convocatorias y asistencia | `convocatoria`, `convocado` | Organización | No | Mantener, con plazo |
| Valoraciones deportivas | `evaluacion` | Seguimiento de la evolución técnica | No | Mantener; límites de longitud, sin salud; la comparación entre jugadores de una selección se admite (necesaria para el rendimiento) y queda registrada |
| Enlaces de vídeo | `evaluacion.evidencia_url` | Análisis técnico interno | Sí (el análisis puede hacerse sin vídeo del menor) | Solo con consentimiento de imagen verificado y dominios autorizados |
| Nota de convocatoria | `convocado_nota` | Incidencia logística | Sí | Mantener con límite de 300 caracteres; sin motivos médicos |
| Certificado de delitos sexuales del personal (fecha de vigencia) | `perfil_privado` | Cumplimiento de LOPIVI arts. 57–59 | Depende de quién custodie la verificación | **Decisión del asesor** (H-18) |

**Decisiones pendientes para el responsable:** (1) fecha de nacimiento completa o año/mes; (2) localidad y club actual; (3) plazos de conservación de cada fila de la tabla.

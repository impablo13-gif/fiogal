# FíoGal · avisos, consentimientos y compromisos necesarios (borradores)

**TODO ESTO ES BORRADOR TÉCNICO. NO TIENE VALIDEZ JURÍDICA** hasta que lo revise y apruebe el asesor jurídico / delegado de protección de datos de la entidad responsable. Los textos marcados `[ASESOR]` dependen de decisiones que no me corresponden (base jurídica, responsable, plazos). No he inventado ninguna cita legal concreta: las referencias son generales y deben verificarse.

## Qué documentos hacen falta y a quién van
| # | Documento | Destinatario | Cuándo | Qué se registra en la base |
|---|---|---|---|---|
| 1 | `01_aviso_privacidad_familias.md` | Madre/padre/tutor de cada jugador | Antes de dar de alta al jugador | `consentimiento` con resultado `informado` |
| 2 | `02_informacion_jugadores_lenguaje_claro.md` | El propio jugador, en lenguaje adaptado a su edad | Antes del alta | `consentimiento` con resultado `informado` (documento `informacion_menores`) |
| 3 | `03_consentimiento_imagen_video.md` | Madre/padre/tutor (y el jugador si tiene 14 años o más, según indique el asesor) | Antes de asociar cualquier vídeo o imagen a un jugador | `consentimiento` `otorgado`/`denegado`; sin él, el sistema **rechaza** enlaces de vídeo |
| 4 | `04_compromiso_personal_tecnico.md` | Todo el personal con acceso (seleccionadores, auxiliares, coordinación, administración) | Antes de acceder a datos reales y cada vez que cambie la versión | `aceptacion_documento`; en modo real, sin aceptarlo **no se ve ningún menor** |

Cada documento se publica con su versión y huella (`documento_legal`), solo es vigente cuando alguien lo aprueba (`aprobar_documento`), y una vez aprobado no se puede editar: se publica una versión nueva.

## Avisos dentro de la aplicación (a implementar en la interfaz)
- **Al iniciar sesión (personal):** «Tus accesos a datos de menores quedan registrados. Usa los datos solo para tu labor en la selección.»
- **Campos de texto libre (observaciones, notas de convocatoria):** «No escribas datos de salud ni lesiones, ni datos de terceros. FíoGal no almacena datos de salud.»
- **Al asociar un enlace de vídeo/imagen:** «Solo con consentimiento de imagen vigente del jugador.» (el sistema ya lo bloquea.)
- **En la ficha del jugador:** indicador de «avisos pendientes» (`avisos_pendientes`): documento informativo sin constancia de entrega.
- **Al exportar o consultar el registro:** «Esta acción queda registrada.»
- **Pie de la aplicación:** enlace al aviso de privacidad vigente y contacto del responsable.

## Lo que decide la entidad (no yo)
1. Quién es responsable del tratamiento y quién es el delegado de protección de datos (si procede).
2. La **base jurídica** de cada tratamiento. Que el documento 3 sea un consentimiento no implica que el resto del tratamiento se base en consentimiento.
3. La edad a partir de la cual el propio jugador debe consentir o ser informado de forma separada.
4. Plazos de conservación (tabla `politica_conservacion`, hoy vacía).
5. Si hay cesiones a clubes, federaciones u otros, y si hay transferencias fuera del EEE (por el proveedor de alojamiento).
6. Dónde se custodian los originales firmados (`evidencia_ref` guarda solo una referencia).

## Antes de activar datos reales
`activar_datos_reales()` solo funciona cuando constan: los cuatro documentos aprobados, responsable y contacto definidos, plazos validados para evaluaciones, convocatorias y accesos, y al menos un auditor designado. Los textos de esta carpeta **no cuentan** hasta que se aprueben.

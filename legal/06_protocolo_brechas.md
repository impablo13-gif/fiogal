# BORRADOR · Protocolo de gestión de brechas de seguridad

> Borrador técnico sin validez jurídica. Revisar por el asesor / DPD. `[ASESOR]` = decisión de la entidad. Los plazos citados proceden de la lectura del RGPD (arts. 33 y 34) y de la LOPDGDD (art. 73, letras r y s) en el BOE; verificarlos antes de aprobar el documento.

**Qué es una brecha:** cualquier incidente que cause la destrucción, pérdida, alteración, comunicación o acceso no autorizados a datos personales (p. ej. cuenta comprometida, copia de seguridad expuesta, envío a un destinatario equivocado, dispositivo perdido con sesión abierta).

## 1. Detección y primera respuesta (primeras horas)
1. Cualquier persona que sospeche una brecha avisa **de inmediato** a [ASESOR: contacto y teléfono del responsable de seguridad / DPD]. No se investiga por cuenta propia ni se borra nada.
2. Administración contiene el incidente: bloquea la cuenta (`activo=false`), cierra sesiones en el proveedor, retira enlaces o archivos expuestos, rota claves si procede.
3. Se abre un registro en `incidente_seguridad` indicando **la fecha y hora en que se tuvo constancia** (es lo que hace correr el plazo). No incluir datos personales en el texto.
4. El auditor revisa `consultar_accesos` y `anomalias_acceso` de las cuentas implicadas y conserva la evidencia.

## 2. Evaluación (el mismo día)
- ¿Qué datos, de cuántas personas, de qué categorías (¿menores?, ¿valoraciones?, ¿imágenes?).
- ¿Es probable que suponga un **riesgo** para los derechos y libertades de las personas? ¿Y un **alto riesgo**?
- Decisión motivada y por escrito de [ASESOR: quién decide] — **también si se decide no notificar**.

## 3. Notificación a la autoridad de control
- Si es probable que haya riesgo: notificar **sin dilación indebida y, de ser posible, a más tardar 72 horas** después de tener constancia (RGPD art. 33.1). Si se supera el plazo, se explica el motivo.
- Contenido mínimo y canal: [ASESOR: indicar autoridad competente y procedimiento].
- Notificar tarde, no notificar o no documentar puede constituir infracción (LOPDGDD art. 73.r; art. 74 para notificación incompleta o tardía).

## 4. Comunicación a los afectados
- Si es probable un **alto riesgo**: comunicarlo a los afectados **sin dilación indebida** (RGPD art. 34.1), en lenguaje claro. En el caso de menores, dirigido a madres, padres o tutores. [ASESOR: plantilla y canal.]
- Si interviene un encargado (el proveedor), debe avisar al responsable sin demora; revisar sus compromisos en el contrato.

## 5. Cierre
- Medidas correctoras con responsable y fecha. Actualizar la EIPD si cambia el riesgo.
- Si el incidente afecta a la seguridad de menores (p. ej. contacto indebido), **activar además el protocolo de protección frente a la violencia** y avisar al delegado/a de protección (LOPIVI art. 48.1.c).
- Revisión del protocolo en el siguiente simulacro (`auditoria/03_guion_simulacro_brecha.md`).

## Contactos [ASESOR: completar]
Responsable del tratamiento · DPD · Delegado/a de protección (LOPIVI) · Proveedor de alojamiento (soporte de seguridad) · Autoridad de control · Asesoría jurídica.

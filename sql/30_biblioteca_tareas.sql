-- FíoGal · biblioteca de tareas de la sesión. Probado en local (PGlite); NO en Supabase real.
-- Reutiliza la tabla `tarea` (02), con sus permisos: la ve la selección, solo la cambia o la borra quien la creó.

alter table tarea add column plan jsonb check (char_length(plan::text) <= 2000);   -- bloque y zonas de la pista

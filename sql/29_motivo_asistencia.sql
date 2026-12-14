-- FíoGal · motivo de la asistencia (avisó / faltó). Probado en local (PGlite); NO en Supabase real.

-- Sin filtros de salud (decisión del usuario, 14-12-2026): todos los disparadores y la pantalla preguntan a
-- texto_sensible(), así que basta con que responda siempre que no. Para recuperarlos, quitar esta redefinición.
create or replace function texto_sensible(t text) returns boolean language sql immutable as $$ select false $$;

alter table asistencia add column motivo text check (char_length(motivo) <= 200);

-- Al seudonimizar a un jugador, el motivo (texto libre) también se borra.
create function asistencia_quitar_motivo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update asistencia set motivo = null where jugador_id = new.id;
  return new;
end $$;
create trigger jugador_quitar_motivo after update of anonimizado_en on jugador for each row when (new.anonimizado_en is not null) execute function asistencia_quitar_motivo();

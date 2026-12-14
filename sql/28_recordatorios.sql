-- FíoGal · recordatorios personales (v0.31). Probado en local (PGlite); NO en Supabase real.
-- Las «tareas pendientes» de cada persona: solo las ve quien las escribe (tampoco administración). La tabla `tarea` es otra cosa (ejercicios de entrenamiento).

create table recordatorio (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references perfil,
  texto text not null check (length(trim(texto)) between 1 and 200),
  fecha date,
  creado_en timestamptz not null default now(),
  hecho_en timestamptz,
  borrado_en timestamptz
);
create function recordatorio_sin_salud() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.texto) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  return new;
end $$;
create trigger recordatorio_texto_sensible before insert or update on recordatorio for each row execute function recordatorio_sin_salud();

alter table recordatorio enable row level security;
revoke all on recordatorio from authenticated, anon;
grant select on recordatorio to authenticated;
grant insert (texto, fecha) on recordatorio to authenticated;
grant update (hecho_en, borrado_en) on recordatorio to authenticated;
create policy rec_propio on recordatorio for all using (usuario_id = auth.uid() and acceso_datos_menores()) with check (usuario_id = auth.uid() and acceso_datos_menores());

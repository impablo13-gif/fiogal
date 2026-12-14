-- FíoGal · asistencia a sesiones (v0.27). Probado en local (PGlite); NO en Supabase real.
-- Sobre sesion/sesion_contenido (migración 01). La asistencia no admite motivo ni texto: un motivo podría ser un dato de salud.

alter table sesion add column borrado_en timestamptz;
revoke delete on sesion from authenticated;                                    -- papelera, no borrado

create function sesion_objetivo_sin_salud() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.objetivo_principal) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  return new;
end $$;
create trigger sesion_objetivo_sensible before insert or update on sesion for each row execute function sesion_objetivo_sin_salud();

create table asistencia (
  sesion_id uuid not null references sesion on delete cascade,
  jugador_id uuid not null references jugador on delete cascade,      -- el borrado de datos de un jugador arrastra su asistencia
  estado text not null check (estado in ('presente','ausente','avisado')),   -- avisado = faltó habiendo avisado
  registrado_por uuid default auth.uid() references perfil,
  primary key (sesion_id, jugador_id)
);
alter table asistencia enable row level security;
revoke all on asistencia from anon;
create policy asis_ver on asistencia for select using (
  exists (select 1 from sesion s where s.id = sesion_id and ve_seleccion(s.seleccion_id)) and puede_ver_jugador(jugador_id));
create policy asis_edit on asistencia for all
  using (exists (select 1 from sesion s where s.id = sesion_id and en_seleccion(s.seleccion_id, 'sesiones:editar')))
  with check (exists (select 1 from sesion s where s.id = sesion_id and s.borrado_en is null and en_seleccion(s.seleccion_id, 'sesiones:editar')
                        and exists (select 1 from pertenencia p where p.jugador_id = asistencia.jugador_id and p.seleccion_id = s.seleccion_id and p.hasta is null)));

-- La exportación de datos de un jugador (RGPD) incluye también su asistencia.
alter function exportar_jugador(uuid) rename to _exportar_jugador_base;
create function exportar_jugador(jid uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb := _exportar_jugador_base(jid);          -- comprueba que es administración
begin
  return r || jsonb_build_object('asistencia', coalesce((select jsonb_agg(to_jsonb(a)) from asistencia a where a.jugador_id = jid), '[]'));
end $$;

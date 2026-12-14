-- FíoGal · estadísticas de un partido, agenda de observación y acuerdos del cuerpo técnico. Probado en local (PGlite); NO en Supabase real.

-- El borrado total de un jugador no puede fallar por tener estadísticas apuntadas.
alter table partido_jugador drop constraint partido_jugador_jugador_id_fkey,
  add constraint partido_jugador_jugador_id_fkey foreign key (jugador_id) references jugador on delete cascade;

-- Lo apuntado en un partido, para revisarlo o corregirlo (mismo freno y registro que el resto de estadísticas).
create function leer_estadisticas_partido(pid uuid)
returns table (jugador_id uuid, minutos int, goles int, asistencias int, faltas int)
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from partido p where p.id = pid and ve_seleccion(p.seleccion_id)) then return; end if;
  select count(*) into n from partido_jugador pj where pj.partido_id = pid and puede_ver_jugador(pj.jugador_id);
  if n = 0 then return; end if;
  perform _control_volumen(n);
  return query select pj.jugador_id, pj.minutos, pj.goles, pj.asistencias, pj.faltas from partido_jugador pj where pj.partido_id = pid and puede_ver_jugador(pj.jugador_id);
  perform _log_listado(n);
end $$;
revoke execute on function leer_estadisticas_partido from public, anon;
grant execute on function leer_estadisticas_partido to authenticated;

-- A quién ir a ver y cuándo.
create table cita_observacion (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugador on delete cascade,
  seleccion_id text not null references seleccion,
  fecha date not null,
  lugar text check (length(lugar) <= 120),
  nota text check (length(nota) <= 300),                -- qué mirar
  creado_por uuid references perfil default auth.uid(), creado_en timestamptz not null default now(),
  hecha_en timestamptz, borrado_en timestamptz
);
alter table cita_observacion enable row level security;
revoke all on cita_observacion from authenticated, anon;
grant select on cita_observacion to authenticated;
grant insert (jugador_id, seleccion_id, fecha, lugar, nota) on cita_observacion to authenticated;
grant update (fecha, lugar, nota, hecha_en, borrado_en) on cita_observacion to authenticated;
create policy cita_ver on cita_observacion for select using (en_seleccion(seleccion_id, 'evaluar:ver') and puede_ver_jugador(jugador_id));
create policy cita_alta on cita_observacion for insert with check (en_seleccion(seleccion_id, 'evaluar') and puede_ver_jugador(jugador_id)
  and exists (select 1 from pertenencia p where p.jugador_id = cita_observacion.jugador_id and p.seleccion_id = cita_observacion.seleccion_id and p.hasta is null));
create policy cita_edit on cita_observacion for update using (en_seleccion(seleccion_id, 'evaluar') and puede_ver_jugador(jugador_id))
  with check (en_seleccion(seleccion_id, 'evaluar'));

create function cita_quitar_texto() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update cita_observacion set lugar = null, nota = null where jugador_id = new.id;
  return new;
end $$;
create trigger jugador_quitar_cita after update of anonimizado_en on jugador for each row when (new.anonimizado_en is not null) execute function cita_quitar_texto();

-- Qué se decidió, quién lo hace y para cuándo. Lo ve la selección; lo escribe quien puede editar sesiones.
create table acuerdo (
  id uuid primary key default gen_random_uuid(),
  seleccion_id text not null references seleccion,
  fecha date not null default current_date,
  texto text not null check (length(trim(texto)) between 1 and 300),
  responsable text check (length(responsable) <= 80),
  para date,
  creado_por uuid references perfil default auth.uid(), creado_en timestamptz not null default now(),
  hecho_en timestamptz, borrado_en timestamptz
);
alter table acuerdo enable row level security;
revoke all on acuerdo from authenticated, anon;
grant select on acuerdo to authenticated;
grant insert (seleccion_id, texto, responsable, para) on acuerdo to authenticated;
grant update (texto, responsable, para, hecho_en, borrado_en) on acuerdo to authenticated;
create policy acuerdo_ver on acuerdo for select using (acceso_datos_menores() and ve_seleccion(seleccion_id));
create policy acuerdo_alta on acuerdo for insert with check (en_seleccion(seleccion_id, 'sesiones:editar'));
create policy acuerdo_edit on acuerdo for update using (en_seleccion(seleccion_id, 'sesiones:editar')) with check (en_seleccion(seleccion_id, 'sesiones:editar'));

-- La exportación de datos de un jugador (RGPD) incluye también sus estadísticas de partido y las visitas para observarle (también las quitadas).
alter function exportar_jugador(uuid) rename to _exportar_jugador_asistencia;
create function exportar_jugador(jid uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb := _exportar_jugador_asistencia(jid);          -- comprueba que es administración
begin
  return r || jsonb_build_object(
    'partidos', coalesce((select jsonb_agg(to_jsonb(pj) || jsonb_build_object('fecha', p.fecha, 'rival', rv.nombre))
                            from partido_jugador pj join partido p on p.id = pj.partido_id left join rival rv on rv.id = p.rival_id where pj.jugador_id = jid), '[]'),
    'visitas_observacion', coalesce((select jsonb_agg(to_jsonb(c)) from cita_observacion c where c.jugador_id = jid), '[]'));
end $$;

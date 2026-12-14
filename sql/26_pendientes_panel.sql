-- FíoGal · «qué tengo pendiente» y panel de coordinación (v0.29). Probado en local (PGlite); NO en Supabase real.
-- El panel solo da recuentos por categoría: ni nombres, ni textos, ni puntuaciones.

-- Última vez que se anotó algo de un jugador en una selección (observación o evaluación). Interna.
create function _ultima_observacion(jid uuid, sel text) returns date language sql stable security definer set search_path = public as $$
  select greatest((select max(fecha) from observacion where jugador_id = jid and seleccion_id = sel and borrado_en is null),
                  (select max(fecha) from evaluacion where jugador_id = jid and seleccion_id = sel)) $$;

create function pendientes() returns table (tipo text, seleccion_id text, jugador_id uuid, texto text, fecha date)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not acceso_datos_menores() then raise exception 'permission denied'; end if;
  return query
  with mias as (select s.id from seleccion s where en_seleccion(s.id) or es_admin())
  select 'plazo', l.seleccion_id, null::uuid, 'Lista ' || case l.tipo when 'definitiva' then 'definitiva' else 'de preinscripción' end, l.fecha_limite
    from lista_campeonato l where l.seleccion_id in (select id from mias) and l.fecha_limite between current_date - 14 and current_date + 60
  union all
  select 'plazo', c.seleccion_id, null::uuid, case when c.publicada_en is null then 'Sin publicar: ' else 'Faltan respuestas: ' end || e.titulo,
         coalesce(c.responder_antes, e.inicio::date)
    from convocatoria c join evento e on e.id = c.evento_id
   where c.seleccion_id in (select id from mias) and c.borrado_en is null and e.inicio >= now()
     and (c.publicada_en is null or exists (select 1 from convocado d where d.convocatoria_id = c.id and d.estado = 'convocado'))
  union all
  select 'documento', l.seleccion_id, j.jugador_id, 'Documento original sin revisar', l.fecha_limite
    from lista_jugador j join lista_campeonato l on l.id = j.lista_id
   where l.seleccion_id in (select id from mias) and not j.documento_original_verificado and puede_ver_jugador(j.jugador_id)
     and (l.fecha_limite is null or l.fecha_limite >= current_date - 14)
  union all
  select 'observar', p.seleccion_id, p.jugador_id,
         coalesce('Sin observar desde el ' || to_char(_ultima_observacion(p.jugador_id, p.seleccion_id), 'DD-MM-YYYY'), 'Nunca observado'),
         _ultima_observacion(p.jugador_id, p.seleccion_id)
    from pertenencia p where p.hasta is null and p.seleccion_id in (select id from mias)
     and (en_seleccion(p.seleccion_id, 'evaluar:ver') or es_admin()) and puede_ver_jugador(p.jugador_id)
     and coalesce(_ultima_observacion(p.jugador_id, p.seleccion_id), '1900-01-01') < current_date - interval '2 months';
end $$;

create function panel_categorias() returns table (seleccion_id text, nombre text, jugadores int, sin_observar int, sesiones int, asistencia int, contenidos int, convocatorias int, documentos int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not acceso_datos_menores() then raise exception 'permission denied'; end if;
  return query
  select s.id, s.nombre,
    (select count(*)::int from pertenencia p where p.seleccion_id = s.id and p.hasta is null),
    (select count(*)::int from pertenencia p where p.seleccion_id = s.id and p.hasta is null
        and coalesce(_ultima_observacion(p.jugador_id, s.id), '1900-01-01') < current_date - interval '2 months'),
    (select count(*)::int from sesion x join evento e on e.id = x.evento_id where x.seleccion_id = s.id and x.borrado_en is null and e.inicio between now() - interval '90 days' and now()),
    (select round(100.0 * count(*) filter (where a.estado = 'presente') / nullif(count(*), 0))::int
       from asistencia a join sesion x on x.id = a.sesion_id join evento e on e.id = x.evento_id where x.seleccion_id = s.id and x.borrado_en is null and e.inicio >= now() - interval '90 days'),
    (select count(distinct c.contenido_id)::int from sesion_contenido c join sesion x on x.id = c.sesion_id join evento e on e.id = x.evento_id
      where x.seleccion_id = s.id and x.borrado_en is null and e.inicio between now() - interval '90 days' and now()),
    (select count(*)::int from convocatoria c join evento e on e.id = c.evento_id where c.seleccion_id = s.id and c.borrado_en is null and e.inicio >= now()),
    (select count(*)::int from lista_jugador j join lista_campeonato l on l.id = j.lista_id where l.seleccion_id = s.id and not j.documento_original_verificado)
  from seleccion s where ve_seleccion(s.id) order by s.orden;
end $$;

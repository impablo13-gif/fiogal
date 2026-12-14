-- FíoGal · alta de jugadores por fichero con aviso de duplicados (v0.30). Probado en local (PGlite); NO en Supabase real.
-- El fichero se lee en el navegador; aquí llegan filas {nombre, apellidos, nacimiento, club, localidad, posicion, dorsal}.

create function _normaliza_nombre(t text) returns text language sql immutable as $$
  select regexp_replace(translate(lower(trim(coalesce(t, ''))), 'áéíóúàèìòùäëïöüâêîôûñç', 'aeiouaeiouaeiouaeiounc'), '\s+', ' ', 'g') $$;

-- Mismo nombre, apellidos y fecha. De un jugador que el usuario no ve solo dice que existe. Cada consulta queda auditada
-- (permite comprobar si un menor concreto está dado de alta: por eso exige permiso de alta y un máximo de filas).
create function posibles_duplicados(p_sel text, p_filas jsonb) returns table (fila int, detalle text) language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not (en_seleccion(p_sel, 'jugadores:editar') or es_admin()) then raise exception 'permission denied'; end if;
  if jsonb_array_length(p_filas) > 200 then raise exception 'máximo 200 jugadores por fichero'; end if;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'COMPROBAR', 'jugador', p_sel, jsonb_build_object('filas', jsonb_array_length(p_filas)));
  return query
  select f.i::int, case when puede_ver_jugador(j.id) then 'ya está dado de alta' else 'consta en otra selección: pide a administración el traspaso' end
    from jsonb_array_elements(p_filas) with ordinality as f(v, i)
    join jugador j on _normaliza_nombre(j.nombre) = _normaliza_nombre(f.v ->> 'nombre') and _normaliza_nombre(j.apellidos) = _normaliza_nombre(f.v ->> 'apellidos')
                  and j.nacimiento = (f.v ->> 'nacimiento')::date;
end $$;

-- Alta con las reglas del propio usuario (security invoker). Todo o nada.
create function importar_jugadores(p_sel text, p_filas jsonb) returns int language plpgsql security invoker set search_path = public as $$
declare v jsonb; jid uuid; temp text; n int := 0;
begin
  if jsonb_array_length(p_filas) > 200 then raise exception 'máximo 200 jugadores por fichero'; end if;
  select id into temp from temporada where actual limit 1;
  for v in select * from jsonb_array_elements(p_filas) loop
    jid := gen_random_uuid();
    insert into jugador (id, nombre, apellidos, nacimiento, club_actual, localidad, demarcacion_principal, porta)
      values (jid, trim(v ->> 'nombre'), trim(v ->> 'apellidos'), (v ->> 'nacimiento')::date, nullif(trim(v ->> 'club'), ''), nullif(trim(v ->> 'localidad'), ''),
              nullif(trim(v ->> 'posicion'), ''), coalesce(lower(trim(v ->> 'posicion')) = 'portero', false));
    insert into pertenencia (jugador_id, seleccion_id, temporada_id, estado) values (jid, p_sel, temp, 'observado');
    if nullif(v ->> 'dorsal', '') is not null then
      insert into dorsal_jugador (jugador_id, seleccion_id, temporada_id, dorsal) values (jid, p_sel, temp, (v ->> 'dorsal')::int);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

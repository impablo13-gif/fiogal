-- FíoGal · observación rápida de jugadores (v0.25). Probado en local (PGlite); NO en Supabase real.
-- Una frase con etiqueta, fecha, partido y autor. Sin nota numérica: FíoGal no puntúa ni ordena a menores.
-- Lectura SOLO por leer_observaciones() (queda registrada). Lo leen el autor, el seleccionador y el ayudante de la selección y administración;
-- la coordinación no lee el texto. Borrado recuperable: nada se elimina salvo supresión de datos (RGPD).

create table observacion (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugador,
  seleccion_id text not null references seleccion,
  temporada_id text not null references temporada,
  autor_id uuid not null default auth.uid() references perfil,
  fecha date not null default current_date,
  partido text check (length(partido) <= 80),
  etiqueta text not null check (etiqueta in ('tecnica','tactica','decision','actitud','equipo','otro')),
  texto text not null check (length(trim(texto)) between 1 and 300),
  clip_url text check (length(clip_url) <= 500),
  creado_en timestamptz not null default now(),
  borrado_en timestamptz
);
create index observacion_jugador on observacion (jugador_id, fecha desc);

create function observacion_reglas() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if texto_sensible(new.texto) or texto_sensible(new.partido) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  if not exists (select 1 from pertenencia p where p.jugador_id = new.jugador_id and p.seleccion_id = new.seleccion_id and p.hasta is null) then
    raise exception 'el jugador no tiene pertenencia vigente en esa selección';
  end if;
  if new.clip_url is not null then
    if not url_dominio_ok(new.clip_url) then raise exception 'dominio no autorizado para enlaces de vídeo'; end if;
    if not consentimiento_vigente(new.jugador_id, 'consentimiento_imagen') then
      raise exception 'no hay consentimiento de imagen vigente para este jugador: no se puede asociar vídeo ni imagen';
    end if;
  end if;
  return new;
end $$;
create trigger observacion_reglas_t before insert on observacion for each row execute function observacion_reglas();

alter table observacion enable row level security;
revoke all on observacion from authenticated, anon;
grant insert (id, jugador_id, seleccion_id, temporada_id, fecha, partido, etiqueta, texto, clip_url) on observacion to authenticated;
create policy obs_alta on observacion for insert with check (
  autor_id = auth.uid() and en_seleccion(seleccion_id, 'evaluar') and puede_ver_jugador(jugador_id));

create function observacion_visible(o observacion) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and compromiso_ok() and puede_ver_jugador(o.jugador_id)
       and (o.autor_id = auth.uid() or es_admin() or en_seleccion(o.seleccion_id, 'evaluar:ver')) $$;

alter table acceso drop constraint acceso_ambito_check;
alter table acceso add constraint acceso_ambito_check check (ambito in ('ficha','evaluaciones','exportacion','consulta_registro','listado','estadisticas','informes','observaciones'));

create function leer_observaciones(jid uuid)
returns table (id uuid, seleccion_id text, fecha date, partido text, etiqueta text, texto text, clip_url text, autor text, mia boolean, borrado_en timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query select o.id, o.seleccion_id, o.fecha, o.partido, o.etiqueta, o.texto, o.clip_url, p.nombre, o.autor_id = auth.uid(), o.borrado_en
    from observacion o join perfil p on p.id = o.autor_id
    where o.jugador_id = jid and observacion_visible(o)
      and (o.borrado_en is null or o.autor_id = auth.uid() or es_admin())     -- la papelera es de quien escribió
    order by o.fecha desc, o.creado_en desc;
  if found then perform _log_acceso(jid, 'observaciones'); end if;
end $$;

-- Mandar a la papelera o recuperar. Solo quien la escribió (o administración).
create function borrar_observacion(oid uuid, p_restaurar boolean default false) returns void language plpgsql security definer set search_path = public as $$
begin
  update observacion o set borrado_en = case when p_restaurar then null else now() end
    where o.id = oid and (o.autor_id = auth.uid() or es_admin()) and observacion_visible(o);
  if not found then raise exception 'permission denied'; end if;
end $$;

-- ============ Supresión y exportación (RGPD): las observaciones también ============
-- Se redefinen enteras las funciones de 06/07; de paso, el borrado total incluye seguimiento y dorsal (antes fallaba por clave ajena).
create or replace function _aplicar_supresiones() returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; s record;
begin
  for s in select * from supresion order by en loop
    if s.tipo = 'jugador_seudonimizar' then
      update jugador set nombre = '[seudonimizado]', apellidos = '[seudonimizado]', nacimiento = date_trunc('year', nacimiento)::date,
             club_actual = null, localidad = null, perfil_juego = null, demarcacion_principal = null, demarcaciones_sec = null, pierna = null,
             anonimizado_en = coalesce(anonimizado_en, now())
        where id = s.jugador_id;
      update evaluacion set observacion = null, evidencia_url = null, aspectos_mejora = null, proximo_objetivo = null where jugador_id = s.jugador_id;
      update observacion set texto = '[suprimido]', partido = null, clip_url = null where jugador_id = s.jugador_id;
      update seguimiento set nota = null where jugador_id = s.jugador_id;
      delete from convocado_nota where jugador_id = s.jugador_id;
      update lista_jugador set club = '[suprimido]', club_matriz = null, club_nivel = null where jugador_id = s.jugador_id;
      update consentimiento set evidencia_ref = '[suprimida]' where jugador_id = s.jugador_id;          -- se conserva la constancia, no la referencia al original
    elsif s.tipo = 'jugador_borrar' then
      delete from observacion where jugador_id = s.jugador_id;
      delete from seguimiento where jugador_id = s.jugador_id;
      delete from seguimiento_personal where jugador_id = s.jugador_id;
      delete from dorsal_jugador where jugador_id = s.jugador_id;
      delete from lista_jugador where jugador_id = s.jugador_id;
      delete from convocado where jugador_id = s.jugador_id;
      delete from evaluacion where jugador_id = s.jugador_id;
      delete from consentimiento where jugador_id = s.jugador_id;
      delete from pertenencia where jugador_id = s.jugador_id;
      delete from jugador where id = s.jugador_id;
    else
      update evaluacion set observacion = null, evidencia_url = null, aspectos_mejora = null, proximo_objetivo = null where id = s.evaluacion_id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function _aplicar_supresiones from public, anon, authenticated;

create or replace function exportar_jugador(jid uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if not compromiso_ok() then raise exception 'compromiso del personal no aceptado'; end if;
  if not exists (select 1 from jugador where id = jid) then raise exception 'jugador inexistente'; end if;
  r := jsonb_build_object(
    'jugador',       (select to_jsonb(j) from jugador j where j.id = jid),
    'pertenencias',  coalesce((select jsonb_agg(to_jsonb(p)) from pertenencia p where p.jugador_id = jid), '[]'),
    'evaluaciones',  coalesce((select jsonb_agg(to_jsonb(e)) from evaluacion e where e.jugador_id = jid), '[]'),
    'observaciones', coalesce((select jsonb_agg(to_jsonb(o)) from observacion o where o.jugador_id = jid), '[]'),
    'seguimiento',   coalesce((select jsonb_agg(to_jsonb(s)) from seguimiento s where s.jugador_id = jid), '[]'),
    'convocatorias', coalesce((select jsonb_agg(to_jsonb(c)) from convocado c where c.jugador_id = jid), '[]'),
    'notas_convocatoria', coalesce((select jsonb_agg(to_jsonb(n)) from convocado_nota n where n.jugador_id = jid), '[]'),
    'consentimientos', coalesce((select jsonb_agg(to_jsonb(c)) from consentimiento c where c.jugador_id = jid), '[]'),
    'listas',        coalesce((select jsonb_agg(to_jsonb(l)) from lista_jugador l where l.jugador_id = jid), '[]'));
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'EXPORTAR', 'jugador', jid::text, '{}');
  perform _log_acceso(jid, 'exportacion');
  return r;
end $$;

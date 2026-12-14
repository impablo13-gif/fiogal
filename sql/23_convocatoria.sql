-- FíoGal · convocatoria completa (v0.26). Probado en local (PGlite); NO en Supabase real.
-- Sobre convocatoria/convocado (migración 01): publicación que congela la lista, respuestas, incumplimientos y borrado recuperable.
-- El mensaje a los clubes lo compone la aplicación para copiarlo: la plataforma no envía nada.

alter table convocatoria
  add column publicada_en timestamptz,
  add column responder_antes date,
  add column borrado_en timestamptz;
alter table convocado add column respuesta_en timestamptz;
revoke delete on convocatoria from authenticated;                                   -- papelera, no borrado
revoke update on convocatoria from authenticated;
grant update (evento_id, responder_antes, borrado_en) on convocatoria to authenticated;   -- publicar y reabrir solo por función

create function convocatoria_nace_borrador() returns trigger language plpgsql as $$
begin
  if current_user = 'authenticated' then new.publicada_en := null; new.version := 1; end if;
  return new;
end $$;
create trigger convocatoria_borrador before insert on convocatoria for each row execute function convocatoria_nace_borrador();

-- Publicada = lista cerrada: no entra ni sale nadie; solo se apunta la respuesta. current_user distingue a la aplicación de la supresión de datos (RGPD).
create function convocado_reglas() returns trigger language plpgsql as $$
declare c convocatoria;
begin
  if tg_op = 'UPDATE' and new.estado is distinct from old.estado then new.respuesta_en := now(); end if;
  if current_user = 'authenticated' then
    select * into c from convocatoria where id = case when tg_op = 'DELETE' then old.convocatoria_id else new.convocatoria_id end;
    if c.borrado_en is not null then raise exception 'la convocatoria está en la papelera'; end if;
    if tg_op <> 'UPDATE' and c.publicada_en is not null then raise exception 'convocatoria publicada: reábrela para cambiar la lista'; end if;
    if tg_op = 'UPDATE' and (new.jugador_id <> old.jugador_id or new.convocatoria_id <> old.convocatoria_id) then raise exception 'permission denied'; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger convocado_reglas_t before insert or update or delete on convocado for each row execute function convocado_reglas();

create function evento_sin_salud() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.titulo) or texto_sensible(new.lugar) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  return new;
end $$;
create trigger evento_texto_sensible before insert or update on evento for each row execute function evento_sin_salud();

-- Quién incumple y por qué. Cubre a los jugadores vigentes de la selección (para verlo ANTES de elegir) y a los ya convocados.
-- nivel 'bloquea' impide publicar; 'aviso' no. jugador_id null = afecta a la convocatoria entera. No inventa normativa.
create function incumplimientos(cid uuid) returns table (jugador_id uuid, nivel text, motivo text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare c convocatoria; e evento; temp text; lim record; cupo jsonb;
begin
  select * into c from convocatoria where id = cid;
  if not found or not ve_seleccion(c.seleccion_id) then raise exception 'permission denied'; end if;
  select * into e from evento where id = c.evento_id;
  select id into temp from temporada where actual limit 1;
  select * into lim from anio_limite_edad(c.seleccion_id, temp);

  return query
  with afectados as (
    select p.jugador_id as jid from pertenencia p where p.seleccion_id = c.seleccion_id and p.hasta is null
    union select d.jugador_id from convocado d where d.convocatoria_id = cid)
  select a.jid, 'bloquea', 'ya no pertenece a la selección' from afectados a
    where not exists (select 1 from pertenencia p where p.jugador_id = a.jid and p.seleccion_id = c.seleccion_id and p.hasta is null)
  union all
  select a.jid, case when lim.origen = 'confirmado' then 'bloquea' else 'aviso' end,
         'fuera de edad: nacido en ' || extract(year from j.nacimiento)::int || ', mínimo ' || lim.anio || case when lim.origen = 'confirmado' then '' else ' (supuesto, sin bases confirmadas)' end
    from afectados a join jugador j on j.id = a.jid where extract(year from j.nacimiento) < lim.anio
  union all
  select a.jid, 'aviso', 'coincide con «' || e2.titulo || '»'
    from afectados a join convocado d on d.jugador_id = a.jid join convocatoria c2 on c2.id = d.convocatoria_id join evento e2 on e2.id = c2.evento_id
    where c2.id <> cid and c2.borrado_en is null and d.estado <> 'no_disponible'
      and tstzrange(e2.inicio, coalesce(e2.fin, e2.inicio + interval '2 hours')) && tstzrange(e.inicio, coalesce(e.fin, e.inicio + interval '2 hours'));

  select n.parametros->'cupo_club'->c.seleccion_id into cupo from normativa_temporada n
    where n.temporada_id = temp and n.estado = 'vigente' order by n.verificado_en desc nulls last limit 1;
  if cupo is null or jsonb_typeof(cupo) <> 'number' then
    return query select null::uuid, 'aviso', 'cupo por club sin comprobar: no hay normativa cargada que lo fije para esta categoría';
  else
    return query
    select d.jugador_id, 'aviso', 'su club supera el cupo de ' || (cupo #>> '{}') || ' (' || j.club_actual || ')'
      from convocado d join jugador j on j.id = d.jugador_id
     where d.convocatoria_id = cid and j.club_actual in (
       select j2.club_actual from convocado d2 join jugador j2 on j2.id = d2.jugador_id where d2.convocatoria_id = cid group by j2.club_actual having count(*) > (cupo #>> '{}')::int);
  end if;
end $$;

create function publicar_convocatoria(cid uuid) returns void language plpgsql security definer set search_path = public as $$
declare c convocatoria; mal int;
begin
  select * into c from convocatoria where id = cid for update;
  if not found or not en_seleccion(c.seleccion_id, 'convocar') then raise exception 'permission denied'; end if;
  if c.borrado_en is not null then raise exception 'la convocatoria está en la papelera'; end if;
  if c.publicada_en is not null then raise exception 'ya está publicada'; end if;
  if not exists (select 1 from convocado where convocatoria_id = cid) then raise exception 'no hay jugadores convocados'; end if;
  select count(*) into mal from incumplimientos(cid) i join convocado d on d.convocatoria_id = cid and d.jugador_id = i.jugador_id where i.nivel = 'bloquea';
  if mal > 0 then raise exception 'no se puede publicar: % incumplimientos que bloquean', mal; end if;
  update convocatoria set publicada_en = now() where id = cid;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'PUBLICAR', 'convocatoria', cid::text, jsonb_build_object('version', c.version));
end $$;

create function reabrir_convocatoria(cid uuid) returns void language plpgsql security definer set search_path = public as $$
declare c convocatoria;
begin
  select * into c from convocatoria where id = cid for update;
  if not found or not en_seleccion(c.seleccion_id, 'convocar') then raise exception 'permission denied'; end if;
  update convocatoria set publicada_en = null, version = version + 1 where id = cid and publicada_en is not null;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'REABRIR', 'convocatoria', cid::text, jsonb_build_object('version', c.version));
end $$;

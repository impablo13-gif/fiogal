-- FíoGal · calendario único y coincidencias (v0.28). Probado en local (PGlite); NO en Supabase real.

alter table evento add column borrado_en timestamptz;
revoke delete on evento from authenticated;                                    -- papelera, no borrado

-- La convocatoria o la sesión que va a la papelera (o vuelve) arrastra su evento.
create function evento_sigue_papelera() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.borrado_en is distinct from old.borrado_en then update evento set borrado_en = new.borrado_en where id = new.evento_id; end if;
  return new;
end $$;
create trigger convocatoria_papelera after update on convocatoria for each row execute function evento_sigue_papelera();
create trigger sesion_papelera after update on sesion for each row execute function evento_sigue_papelera();

-- Solapes de los eventos que el usuario ve. De lo que no ve (otra selección) solo se dice que existe, sin título ni nombres.
create function coincidencias() returns table (evento_id uuid, motivo text) language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not acceso_datos_menores() then raise exception 'permission denied'; end if;
  return query
  with todos as (
    select e.id, e.seleccion_id, e.titulo, lower(trim(e.lugar)) as lugar, tstzrange(e.inicio, greatest(coalesce(e.fin, e.inicio + interval '2 hours'), e.inicio + interval '1 minute')) as tramo,
           (e.seleccion_id is null or ve_seleccion(e.seleccion_id)) as visible
      from evento e where e.borrado_en is null and e.inicio >= now() - interval '1 day'),
  jug as (
    select c.evento_id as eid, d.jugador_id from convocatoria c join convocado d on d.convocatoria_id = c.id where c.borrado_en is null and d.estado <> 'no_disponible'),
  pares as (
    select a.id, a.seleccion_id as sa, b.seleccion_id as sb, b.titulo, b.visible, a.lugar = b.lugar as mismo_lugar,
           (select count(*)::int from jug x join jug y on y.jugador_id = x.jugador_id where x.eid = a.id and y.eid = b.id) as comunes
      from todos a join todos b on b.id <> a.id and b.tramo && a.tramo where a.visible)
  select p.id, case
      when p.comunes > 0 then p.comunes || case when p.comunes = 1 then ' jugador convocado también en ' else ' jugadores convocados también en ' end
                              || case when p.visible then '«' || p.titulo || '»' else 'un compromiso de otra selección' end
      when p.sa is not distinct from p.sb then 'la misma selección tiene «' || p.titulo || '»'
      when p.sa is null or p.sb is null then 'coincide con «' || p.titulo || '»'
      else 'mismo lugar que «' || p.titulo || '»' end
    from pares p
   where p.comunes > 0 or (p.visible and (p.sa is not distinct from p.sb or p.sa is null or p.sb is null or p.mismo_lugar));
end $$;

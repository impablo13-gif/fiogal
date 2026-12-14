-- FíoGal · cambiar fecha, hora o lugar de un evento sin descuadrar lo que cuelga de él. Probado en local (PGlite); NO en Supabase real.
create function evento_movido() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.inicio, new.fin, new.lugar) is not distinct from (old.inicio, old.fin, old.lugar) then return new; end if;
  if exists (select 1 from convocatoria c where c.evento_id = new.id and c.publicada_en is not null and c.borrado_en is null) then
    raise exception 'La convocatoria está publicada: reábrela antes de cambiar fecha, hora o lugar.';
  end if;
  if new.fin < new.inicio then raise exception 'El final no puede ser anterior al inicio.'; end if;
  if new.inicio is distinct from old.inicio then
    update partido set fecha = (new.inicio at time zone 'Europe/Madrid')::date where evento_id = new.id;
  end if;
  if new.fin is not null then
    update sesion set duracion_min = greatest(1, round(extract(epoch from new.fin - new.inicio) / 60))::int where evento_id = new.id;
  end if;
  return new;
end $$;
revoke execute on function evento_movido from public, anon, authenticated;
create trigger evento_movido before update of inicio, fin, lugar on evento for each row execute function evento_movido();

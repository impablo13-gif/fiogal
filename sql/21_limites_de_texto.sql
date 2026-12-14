-- FíoGal · límites de longitud en el texto libre que aún no los tenía (v0.21).
-- Origen: auditoría integral del 05-11-2026 (auditoria/08_Auditoria_Integral_FioGal.md). Probado en local (PGlite); NO en Supabase real.
-- 1) Se comprobó con una prueba empírica que estas columnas aceptaban 100 000 caracteres: el texto libre sin tope es un riesgo de abuso, de coste y de volcado de datos.
--    Los topes son holgados para el uso real; las columnas ya limitadas (evaluación, scouting, ABP, plan de partido, seguimiento…) no se tocan.
-- (Los índices en claves foráneas se propusieron y NO se incluyen: una medición con 8 000 jugadores no mostró mejora, ver auditoría, hallazgo de rendimiento.)

do $$
declare x record;
begin
  for x in select * from (values
    ('jugador','nombre',80), ('jugador','apellidos',120), ('jugador','club_actual',120), ('jugador','localidad',80),
    ('jugador','demarcacion_principal',40), ('jugador','perfil_juego',600), ('jugador','pierna',20),
    ('perfil','nombre',120), ('perfil','cargo',120), ('perfil','titulacion',160),
    ('seleccion','nombre',60), ('temporada','nombre',40), ('evaluacion','dimension',80),
    ('sesion','objetivo_principal',300),
    ('tarea','nombre',160), ('tarea','objetivo',600), ('tarea','contenidos_txt',1500), ('tarea','n_jugadores',80), ('tarea','espacio',160), ('tarea','material',400),
    ('tarea','desarrollo',3000), ('tarea','consignas',1500), ('tarea','normas_provocacion',1500), ('tarea','variantes',1500), ('tarea','progresiones',1500),
    ('tarea','errores_previstos',1500), ('tarea','correcciones',1500), ('tarea','compromiso_motor',300), ('tarea','recuperacion',300),
    ('contenido_metodologico','titulo',200), ('contenido_metodologico','descripcion',2000), ('contenido_metodologico','referencia',500),
    ('evento','titulo',160), ('evento','lugar',160), ('evento','recurrencia',120),
    ('convocatoria','notas',500), ('seleccion_etapa','nota',500),
    ('incidente_seguridad','descripcion',4000), ('incidente_seguridad','datos_afectados',1000), ('incidente_seguridad','medidas',2000)
  ) v(tabla, col, max)
  loop
    execute format('alter table %I add constraint %I check (%I is null or length(%I) <= %s)', x.tabla, 'lim_' || x.tabla || '_' || x.col, x.col, x.col, x.max);
  end loop;
end $$;

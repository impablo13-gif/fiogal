-- FíoGal · datos SINTÉTICOS para el proyecto de pruebas. Ejecutar DESPUÉS de crear los usuarios en Authentication → Users.
-- Busca los usuarios por correo (los id los genera Supabase). Correos ficticios de ejemplo; cámbialos si usaste otros.
-- Roles: admin, coord (coordinación + auditor), s12 y s14 (seleccionadores), fis12 y ana12 (cuerpo técnico Sub-12 sin 'jugadores:editar').

insert into temporada values ('2026-27','2026-27',true) on conflict do nothing;
insert into seleccion values ('sub10','Sub-10',1),('sub12','Sub-12',2),('sub14','Sub-14',3),('sub16','Sub-16',4),('sub19','Sub-19',5) on conflict do nothing;
-- Rama femenina: las mismas cinco categorías que la masculina.
insert into seleccion (id, nombre, orden, rama) values ('sub10f','Sub-10 F',6,'femenina'),('sub12f','Sub-12 F',7,'femenina'),('sub14f','Sub-14 F',8,'femenina'),('sub16f','Sub-16 F',9,'femenina'),('sub19f','Sub-19 F',10,'femenina') on conflict do nothing;

insert into perfil (id, nombre, es_admin, ve_global, es_auditor, activo)
select u.id, x.nombre, x.es_admin, x.ve_global, x.es_auditor, true
  from (values ('admin@example.com','Admin Demo',true,false,false), ('coord@example.com','Coordinación Demo',false,true,true),
               ('s12@example.com','Seleccionador12 Demo',false,false,false), ('s14@example.com','Seleccionador14 Demo',false,false,false),
               ('fis12@example.com','Físico12 Demo',false,false,false), ('ana12@example.com','Analista12 Demo',false,false,false)) x(email,nombre,es_admin,ve_global,es_auditor)
  join auth.users u on u.email = x.email
on conflict (id) do nothing;

insert into miembro (usuario_id, seleccion_id, rol_tecnico, permisos)
select u.id, x.sel, x.rol, x.permisos
  from (values ('s12@example.com','sub12','seleccionador','{}'::text[]), ('s14@example.com','sub14','seleccionador','{}'::text[]),
               ('fis12@example.com','sub12','preparador_fisico','{}'::text[]), ('ana12@example.com','sub12','analista','{}'::text[])) x(email,sel,rol,permisos)
  join auth.users u on u.email = x.email
on conflict do nothing;

-- Jugadores ficticios (nombres evidentemente falsos)
insert into jugador (nombre, apellidos, nacimiento, creado_por)
select 'Jugador', 'Demo ' || g, date '2014-01-01' + (g * 17), (select id from auth.users where email = 's12@example.com')
  from generate_series(1, 6) g;
insert into pertenencia (jugador_id, seleccion_id, temporada_id, estado)
select id, 'sub12', '2026-27', 'convocable' from jugador where apellidos like 'Demo %' and nacimiento < '2014-06-01';
insert into pertenencia (jugador_id, seleccion_id, temporada_id, estado)
select id, 'sub14', '2026-27', 'convocable' from jugador where apellidos like 'Demo %' and nacimiento >= '2014-06-01';

-- Ejemplo de grupos de trabajo (ABP y modelo de juego): la coordinación de pruebas forma parte de ambos. Desde la aplicación el alta se hace con admin_grupo_alta(); aquí se inserta directo porque el editor SQL no tiene sesión de administración.
insert into grupo_trabajo (usuario_id, ambito)
select u.id, a from auth.users u, (values ('abp'),('mdj')) g(a) where u.email = 'coord@example.com' on conflict do nothing;

select 'perfiles' as creado, count(*) from perfil union all select 'miembros', count(*) from miembro union all select 'jugadores', count(*) from jugador;

-- FíoGal · migraciones 01, 02, 04, 05, 06, 07, 08, 09, 11, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 99 en orden, para pegar en el editor SQL de Supabase (proyecto de PRUEBAS con datos sintéticos).
-- Generado automáticamente; no editar a mano (editar los archivos numerados y regenerar). Después: declarar_entorno_sintetico.sql y, opcional, 12_semilla_catalogo_mdj.sql (catálogo del modelo de juego).
-- IMPORTANTE: el proyecto nace CERRADO (sin fila `entorno`). Para trabajar con datos sintéticos, ejecutar `declarar_entorno_sintetico.sql`.



-- =====================================================================
-- 01_esquema_y_rls.sql
-- =====================================================================
-- Plataforma Selecciones Gallegas FS · esquema núcleo (PostgreSQL / Supabase) · v0.2
-- Estado: probado en local (PGlite) con db-tests/. NO ejecutado aún en Supabase.
-- Principios: un jugador = un id; historial append-only; permisos en la capa de datos (RLS) en TODAS las tablas.
-- (gen_random_uuid() es nativo desde PostgreSQL 13: no hace falta pgcrypto)

-- ============ Catálogos ============
create table temporada (id text primary key, nombre text not null, actual boolean default false);  -- '2026-27'
create table seleccion (
  id text primary key,                       -- 'sub10'..'sub19'
  nombre text not null, orden int not null,
  rama text not null default 'masculina' check (rama in ('masculina','femenina'))   -- el id es libre (p. ej. 'sub14', 'sub14f'); la rama separa los permisos
);
create table seleccion_temporada (
  seleccion_id text references seleccion, temporada_id text references temporada,
  estado_competicion text not null default 'pendiente'
     check (estado_competicion in ('sin_campeonato','pendiente','confirmado')),
  fuente_estado text,                         -- obligatoria si no es 'pendiente'
  primary key (seleccion_id, temporada_id),
  check (estado_competicion = 'pendiente' or fuente_estado is not null)
);

-- ============ Usuarios y roles ============
create table perfil (
  id uuid primary key references auth.users on delete cascade,
  nombre text not null, cargo text, activo boolean not null default true,
  es_admin boolean not null default false, ve_global boolean not null default false,  -- coordinación
  ramas text[] not null default '{masculina,femenina}' check (ramas <@ array['masculina','femenina'] and cardinality(ramas) >= 1),   -- ramas que ve la coordinación
  rol_comun text check (rol_comun in ('preparador_fisico'))   -- personal común a todas las selecciones
);
create table miembro (                         -- cuerpo técnico por selección
  usuario_id uuid references perfil, seleccion_id text references seleccion,
  rol_tecnico text not null,                   -- seleccionador|ayudante|preparador_fisico|analista|colaborador (comprobado en la migración 11)
  permisos text[] not null default '{}',       -- ej. {'jugadores:editar','evaluar','convocar','sesiones:editar','calendario:editar'}
  primary key (usuario_id, seleccion_id)
);

-- ============ Funciones de permiso (única fuente de verdad) ============
create function activo() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select activo from perfil where id = auth.uid()), false) $$;
create function es_admin() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select es_admin and activo from perfil where id = auth.uid()), false) $$;
create function ve_global() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select (ve_global or es_admin) and activo from perfil where id = auth.uid()), false) $$;
-- perm = null: basta ser miembro activo. El seleccionador principal tiene todos los permisos de su selección.
create function en_seleccion(sel text, perm text default null) returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from miembro m join perfil p on p.id = m.usuario_id
       where m.usuario_id = auth.uid() and m.seleccion_id = sel and p.activo
         and (perm is null or perm = any(m.permisos) or m.rol_tecnico = 'seleccionador')) $$;

-- Ver una selección: su personal, o la coordinación global limitada a las ramas que tenga asignadas (administración, todas).
create function ve_seleccion(sel text) returns boolean language sql stable security definer set search_path = public as
  $$ select en_seleccion(sel) or (ve_global() and (es_admin() or exists (
       select 1 from seleccion s join perfil p on p.id = auth.uid() where s.id = sel and s.rama = any(p.ramas)))) $$;

-- ============ Visibilidad genérica ============
create type visibilidad as enum ('privado','usuarios','seleccion','selecciones','todas','plataforma');

-- ============ Jugadores (identidad única) ============
create table jugador (
  id uuid primary key default gen_random_uuid(),
  nombre text not null, apellidos text not null,
  nacimiento date not null,                    -- el mes se usa para detectar sesgo de edad relativa
  club_actual text, localidad text,
  porta boolean not null default false,
  demarcacion_principal text, demarcaciones_sec text[], perfil_juego text, pierna text,
  doble_practica_futbol boolean,               -- hipótesis metodológica, dato opcional
  creado_por uuid references perfil default auth.uid(), creado_en timestamptz default now()
);
create table pertenencia (                     -- historial federativo: NO se edita; solo se cierra (hasta) y se abre otra fila
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugador, seleccion_id text not null references seleccion,
  temporada_id text not null references temporada,
  estado text not null check (estado in ('observado','seguimiento','convocable','baja')),
  desde date not null default current_date, hasta date,
  registrado_por uuid references perfil default auth.uid()
);
-- Decisión (02-11-2026): la plataforma NO almacena datos de salud ni lesiones. El riesgo jurídico supera su valor deportivo.
-- Disponibilidad = solo el estado de la convocatoria (no_disponible), sin motivo médico.

-- Visibilidad de un jugador: security definer para evitar recursión de RLS entre jugador y pertenencia.
-- Ve al jugador quien lo creó (para poder darlo de alta y asignarlo), la coordinación global, o un miembro
-- de cualquier selección a la que el jugador haya pertenecido (antecedentes, también tras cambiar de categoría).
create function puede_ver_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and (
       ve_global()
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid())
       or exists (select 1 from pertenencia p where p.jugador_id = jid and en_seleccion(p.seleccion_id))) $$;
-- Editar datos básicos: solo con pertenencia vigente (hasta is null) en una selección con permiso.
create function puede_editar_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and (es_admin()
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid())
       or exists (select 1 from pertenencia p where p.jugador_id = jid and p.hasta is null and en_seleccion(p.seleccion_id,'jugadores:editar'))) $$;

-- ============ Evaluación (append-only) ============
create table evaluacion (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugador, seleccion_id text not null references seleccion,
  temporada_id text not null references temporada,
  evaluador_id uuid not null references perfil default auth.uid(),
  fecha date not null default current_date,
  contexto text not null check (contexto in ('tarea','juego_reducido','partido','otro')),
  dimension text not null,                     -- ref. a contenido_metodologico.codigo
  nivel smallint check (nivel between 0 and 4),  -- escala de dominio de 04_Curriculo
  observacion text, evidencia_url text, aspectos_mejora text, proximo_objetivo text,
  corrige_a uuid references evaluacion,        -- correcciones = nueva fila, no UPDATE
  visibilidad visibilidad not null default 'seleccion',
  compartida_con text[] default '{}',          -- selecciones (visibilidad 'selecciones')
  compartida_usuarios uuid[] default '{}'      -- usuarios concretos (visibilidad 'usuarios')
);

-- ============ Metodología ============
create table contenido_metodologico (
  id uuid primary key default gen_random_uuid(), codigo text unique not null,
  padre_id uuid references contenido_metodologico,
  nivel text not null check (nivel in ('modelo','principio','subprincipio','comportamiento','concepto')),
  titulo text not null, descripcion text,
  estado text not null default 'propuesta' check (estado in ('comun','adaptacion','propuesta','pendiente_validacion')),
  autor_id uuid references perfil default auth.uid(), referencia text
);
create table progresion (                      -- qué se espera por categoría
  contenido_id uuid references contenido_metodologico, seleccion_id text references seleccion,
  situacion text check (situacion in ('introducir','trabajar','consolidar','evaluar')),
  nivel_esperado smallint check (nivel_esperado between 0 and 4),
  primary key (contenido_id, seleccion_id)
);

-- ============ Operativa ============
create table evento (
  id uuid primary key default gen_random_uuid(),
  seleccion_id text references seleccion,      -- null = evento federativo
  tipo text not null check (tipo in ('concentracion','entrenamiento','partido','campeonato','viaje','reunion','entrega','otro')),
  titulo text not null, inicio timestamptz not null, fin timestamptz, lugar text,
  confirmado boolean not null default false,   -- la cuenta atrás solo se muestra si true y tipo = campeonato
  recurrencia text, creado_por uuid references perfil default auth.uid()
);
create table convocatoria (
  id uuid primary key default gen_random_uuid(), evento_id uuid references evento,
  seleccion_id text not null references seleccion, version int not null default 1, notas text,
  creado_por uuid references perfil default auth.uid()
);
create table convocado (
  convocatoria_id uuid references convocatoria, jugador_id uuid references jugador,
  estado text not null default 'convocado' check (estado in ('convocado','confirmado','no_disponible','ausente','presente','reserva')),
  justificacion text, primary key (convocatoria_id, jugador_id)
);
create table sesion (
  id uuid primary key default gen_random_uuid(), evento_id uuid references evento,
  seleccion_id text not null references seleccion, objetivo_principal text, duracion_min int,
  plan jsonb default '[]', registro_posterior jsonb,        -- qué se hizo / logrado / a retomar
  visibilidad visibilidad not null default 'seleccion', autor_id uuid references perfil default auth.uid()
);
create table sesion_contenido (sesion_id uuid references sesion, contenido_id uuid references contenido_metodologico, primary key (sesion_id, contenido_id));

create table auditoria (
  id bigserial primary key, usuario_id uuid, accion text not null, tabla text, registro text,
  detalle jsonb, en timestamptz default now()
);

-- Registro de acciones administrativas (se escribe solo desde este trigger, que se ejecuta como propietario).
create function auditar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into auditoria (usuario_id, accion, tabla, registro, detalle)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce((to_jsonb(new)->>'id'), (to_jsonb(new)->>'usuario_id'), (to_jsonb(old)->>'id'), (to_jsonb(old)->>'usuario_id')),
          jsonb_build_object('antes', to_jsonb(old), 'despues', to_jsonb(new)));
  return coalesce(new, old);
end $$;
create trigger aud_perfil  after insert or update or delete on perfil  for each row execute function auditar();
create trigger aud_miembro after insert or update or delete on miembro for each row execute function auditar();

-- ============ Privilegios de columna (además de RLS) ============
revoke all on auditoria from authenticated;                      -- solo lectura vía política admin; escritura solo por trigger
grant select on auditoria to authenticated;
revoke update on perfil from authenticated;
grant update (nombre, cargo) on perfil to authenticated;          -- es_admin/ve_global/activo solo cambian vía admin_actualizar_perfil()
revoke update on pertenencia from authenticated;
grant update (hasta) on pertenencia to authenticated;             -- el historial solo se cierra
revoke update, delete on evaluacion from authenticated;           -- append-only a nivel de privilegios y de políticas
revoke delete on perfil, jugador, pertenencia from authenticated;

-- Administración de perfiles: única vía para cambiar privilegios.
create function admin_actualizar_perfil(uid uuid, p_es_admin boolean, p_ve_global boolean, p_activo boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  update perfil set es_admin = p_es_admin, ve_global = p_ve_global, activo = p_activo where id = uid;
end $$;
revoke execute on function admin_actualizar_perfil from public, anon;
grant execute on function admin_actualizar_perfil to authenticated;

-- ============ RLS en TODAS las tablas ============
alter table temporada enable row level security;           alter table seleccion enable row level security;
alter table seleccion_temporada enable row level security; alter table perfil enable row level security;
alter table miembro enable row level security;             alter table jugador enable row level security;
alter table pertenencia enable row level security;
alter table evaluacion enable row level security;          alter table contenido_metodologico enable row level security;
alter table progresion enable row level security;          alter table evento enable row level security;
alter table convocatoria enable row level security;        alter table convocado enable row level security;
alter table sesion enable row level security;              alter table sesion_contenido enable row level security;
alter table auditoria enable row level security;

-- Catálogos: lectura para usuarios activos; escritura solo administración.
create policy temporada_ver on temporada for select using (activo());
create policy temporada_adm on temporada for all using (es_admin()) with check (es_admin());
create policy seleccion_ver on seleccion for select using (activo());
create policy seleccion_adm on seleccion for all using (es_admin()) with check (es_admin());
create policy selt_ver on seleccion_temporada for select using (activo());
create policy selt_adm on seleccion_temporada for all using (es_admin()) with check (es_admin());

-- Perfiles y miembros: cada cual ve lo suyo y a sus compañeros de selección; global y admin ven todo.
create policy perfil_ver on perfil for select using (
  id = auth.uid() or ve_global()
  or exists (select 1 from miembro m where m.usuario_id = perfil.id and en_seleccion(m.seleccion_id)));
create policy perfil_propio on perfil for update using (id = auth.uid()) with check (id = auth.uid());   -- solo nombre/cargo (privilegio de columna)
create policy perfil_alta on perfil for insert with check (es_admin());
create policy miembro_ver on miembro for select using (usuario_id = auth.uid() or ve_seleccion(seleccion_id));
create policy miembro_adm on miembro for all using (es_admin()) with check (es_admin());

-- Jugadores
-- creado_por se comprueba sobre la propia fila: una función STABLE no ve la fila que se inserta en la misma sentencia (INSERT ... RETURNING).
create policy jugador_ver on jugador for select using (creado_por = auth.uid() or puede_ver_jugador(id));
create policy jugador_alta on jugador for insert with check (activo() and (es_admin() or exists (select 1 from miembro where usuario_id = auth.uid())));
create policy jugador_edit on jugador for update using (puede_editar_jugador(id)) with check (puede_editar_jugador(id));
create policy pert_ver on pertenencia for select using (puede_ver_jugador(jugador_id));
create policy pert_alta on pertenencia for insert with check (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar'));
create policy pert_cerrar on pertenencia for update using (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar'));

-- Evaluaciones: el autor siempre; el resto según visibilidad. Sin UPDATE ni DELETE (append-only).
create policy eval_ver on evaluacion for select using (activo() and (
  evaluador_id = auth.uid() or es_admin()
  or (visibilidad = 'seleccion'   and en_seleccion(seleccion_id, 'evaluar:ver'))
  or (visibilidad = 'selecciones' and exists (select 1 from miembro m where m.usuario_id = auth.uid() and m.seleccion_id = any(compartida_con)))
  or (visibilidad = 'usuarios'    and auth.uid() = any(compartida_usuarios))
  or visibilidad in ('todas','plataforma')));
create policy eval_alta on evaluacion for insert with check (
  evaluador_id = auth.uid() and en_seleccion(seleccion_id, 'evaluar') and puede_ver_jugador(jugador_id));


-- Metodología: lectura general; propuestas por cualquier miembro; estado 'comun' solo administración.
create policy cont_ver on contenido_metodologico for select using (activo());
create policy cont_alta on contenido_metodologico for insert with check (
  activo() and (es_admin() or (autor_id = auth.uid() and estado <> 'comun' and exists (select 1 from miembro where usuario_id = auth.uid()))));
create policy cont_edit on contenido_metodologico for update using (es_admin() or autor_id = auth.uid())
  with check (es_admin() or (autor_id = auth.uid() and estado <> 'comun'));
create policy prog_ver on progresion for select using (activo());
create policy prog_adm on progresion for all using (es_admin()) with check (es_admin());

-- Calendario: federativo (seleccion_id null) lo ven todos los activos y solo lo edita administración.
create policy evento_ver on evento for select using (activo() and (seleccion_id is null or ve_seleccion(seleccion_id)));
create policy evento_edit on evento for all using (es_admin() or (seleccion_id is not null and en_seleccion(seleccion_id, 'calendario:editar')))
  with check (es_admin() or (seleccion_id is not null and en_seleccion(seleccion_id, 'calendario:editar')));

-- Convocatorias y asistencia
create policy conv_ver on convocatoria for select using (ve_seleccion(seleccion_id));
create policy conv_edit on convocatoria for all using (en_seleccion(seleccion_id, 'convocar'))
  with check (en_seleccion(seleccion_id, 'convocar'));
create policy convd_ver on convocado for select using (exists (select 1 from convocatoria c where c.id = convocatoria_id));
create policy convd_edit on convocado for all
  using (exists (select 1 from convocatoria c where c.id = convocatoria_id and en_seleccion(c.seleccion_id, 'convocar')))
  with check (exists (select 1 from convocatoria c where c.id = convocatoria_id and en_seleccion(c.seleccion_id, 'convocar')) and puede_ver_jugador(jugador_id));

-- Sesiones
create policy sesion_ver on sesion for select using (activo() and (
  autor_id = auth.uid() or es_admin()
  or (visibilidad = 'seleccion' and en_seleccion(seleccion_id)) or visibilidad in ('todas','plataforma')));
create policy sesion_edit on sesion for all using (en_seleccion(seleccion_id, 'sesiones:editar'))
  with check (en_seleccion(seleccion_id, 'sesiones:editar') and autor_id = auth.uid());
create policy sescont_ver on sesion_contenido for select using (exists (select 1 from sesion s where s.id = sesion_id));
create policy sescont_edit on sesion_contenido for all
  using (exists (select 1 from sesion s where s.id = sesion_id and en_seleccion(s.seleccion_id, 'sesiones:editar')))
  with check (exists (select 1 from sesion s where s.id = sesion_id and en_seleccion(s.seleccion_id, 'sesiones:editar')));

create policy aud_ver on auditoria for select using (es_admin());


-- =====================================================================
-- 02_normativa_listas_tareas.sql
-- =====================================================================
-- Plataforma Selecciones Gallegas FS · migración 02 · v0.3
-- Añade: normativa por temporada, listas de campeonato con validadores, etapas RFEF, titulación del técnico, biblioteca de tareas.
-- Origen de los requisitos: Metodologia_Selecciones/14_Contraste_Apuntes_NacionalAB_y_Bases_CESA.md (bases CESA FS 2025/26, apuntes Nacional B).
-- Estado: probado en local (PGlite). NO ejecutado aún en Supabase.

-- ============ Normativa por temporada (las bases cambian cada año: nada cableado) ============
create table normativa_temporada (
  id uuid primary key default gen_random_uuid(),
  temporada_id text not null references temporada,
  ambito text not null,                         -- 'cesa_fs', 'rfgf_fs_base', ...
  documento text not null,                      -- p. ej. 'Circular 46 RFEF, mod. 15-12-2025'
  fuente text,                                  -- url o ruta de la copia
  estado text not null default 'no_publicada' check (estado in ('vigente','no_publicada','sustituida')),
  parametros jsonb not null default '{}',       -- cupos, plazos, tiempos, titulación mínima...
  verificado_en date,
  unique (temporada_id, ambito, documento)
);

-- ============ Etapas RFEF (vocabulario de las fichas de tarea de Nacional B) ============
create table etapa (
  id text primary key,                          -- 'iniciacion','desarrollo','tecnificacion','perfeccionamiento'
  orden int not null, nombre text not null,
  orientacion_pedagogica text, fuente text
);
create table seleccion_etapa (                  -- la correspondencia con las categorías NO viene en los apuntes: la valida administración
  seleccion_id text references seleccion, etapa_id text references etapa,
  validado boolean not null default false, nota text,
  primary key (seleccion_id, etapa_id)
);

-- ============ Perfil técnico: titulación y datos reservados ============
alter table perfil add column titulacion text;   -- 'nivel_basico','nivel_1','nacional_b','grado_medio','nacional_a',...
create table perfil_privado (                    -- solo el propio usuario y administración
  usuario_id uuid primary key references perfil,
  cert_delitos_sexuales_hasta date                -- solo la fecha de validez; el certificado no se almacena
);

-- ============ Listas de campeonato ============
-- Se guarda una "foto" del club de cada jugador en la lista (la RFEF pide club, y el cupo depende del nivel del club).
-- No se almacena DNI/pasaporte (minimización de datos): solo si se verificó el original.
create table lista_campeonato (
  id uuid primary key default gen_random_uuid(),
  seleccion_id text not null references seleccion, temporada_id text not null references temporada,
  normativa_id uuid references normativa_temporada,
  tipo text not null check (tipo in ('preinscripcion','definitiva')),
  fecha_limite date, creado_por uuid references perfil default auth.uid()
);
create table lista_jugador (
  lista_id uuid references lista_campeonato on delete cascade, jugador_id uuid references jugador,
  club text not null, club_matriz text, club_nivel text,        -- club_nivel: 'primera' | 'otros' (cupo Sub-16)
  documento_original_verificado boolean not null default false,
  primary key (lista_id, jugador_id)
);

-- ============ Biblioteca de tareas (campos de la ficha RFEF + errores previstos) ============
create table tarea (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  tipo text check (tipo in ('fisica','tecnica','tactica','integrada','cognitiva','juego_real','simplificado','modificado','condicionado')),
  objetivo text not null, contenidos_txt text,
  etapa_desde text references etapa,
  n_jugadores text, espacio text, material text, duracion_min int,
  desarrollo text, consignas text, normas_provocacion text, variantes text, progresiones text,
  errores_previstos text, correcciones text,                      -- se anticipan por escrito (Nacional B, diseño de tareas, fase 3)
  oposicion text check (oposicion in ('sin','pasiva','activa','condicionada')),
  compromiso_motor text, recuperacion text, video_url text,
  seleccion_id text references seleccion,                          -- selección propietaria (null = personal)
  visibilidad visibilidad not null default 'privado',
  compartida_con text[] default '{}',
  autor_id uuid not null references perfil default auth.uid(), creado_en timestamptz default now()
);
create table tarea_contenido (tarea_id uuid references tarea on delete cascade, contenido_id uuid references contenido_metodologico, primary key (tarea_id, contenido_id));
create table sesion_tarea (sesion_id uuid references sesion on delete cascade, tarea_id uuid references tarea, orden int not null, duracion_min int, primary key (sesion_id, tarea_id, orden));

-- ============ Validador de listas (SECURITY INVOKER: solo ve lo que el usuario puede ver) ============
-- Reglas leídas de normativa_temporada.parametros. Si falta un parámetro, la regla devuelve 'sin_parametro' (no inventa).
create function validar_lista(lid uuid) returns table (regla text, estado text, detalle text)
language plpgsql stable security invoker set search_path = public as $$
declare
  l lista_campeonato; p jsonb; n int; cupo int; cat text; permitido int[]; titulos jsonb; mal text;
begin
  select * into l from lista_campeonato where id = lid;
  if not found then regla := 'lista'; estado := 'error'; detalle := 'lista no encontrada o sin acceso'; return next; return; end if;
  select parametros into p from normativa_temporada where id = l.normativa_id;
  select count(*) into n from lista_jugador where lista_id = lid;
  cat := l.seleccion_id;

  -- 1) tamaño
  regla := 'tamano';
  if p is null then estado := 'sin_parametro'; detalle := 'lista sin normativa asociada';
  elsif l.tipo = 'preinscripcion' then
    if p ? 'preinscritos' then estado := case when n = (p->>'preinscritos')::int then 'ok' else 'error' end; detalle := n || ' de ' || (p->>'preinscritos') || ' preinscritos';
    else estado := 'sin_parametro'; detalle := 'falta preinscritos'; end if;
  else
    if p ? 'lista_definitiva' then
      select array_agg(x::int) into permitido from jsonb_array_elements_text(p->'lista_definitiva') x;
      estado := case when n = any(permitido) then 'ok' else 'error' end; detalle := n || ' jugadores; permitidos: ' || array_to_string(permitido, ' o ');
    else estado := 'sin_parametro'; detalle := 'falta lista_definitiva'; end if;
  end if; return next;

  -- 2) cupo por club (el primer portero de cada club no cuenta; filiales cuentan con su matriz)
  regla := 'cupo_club';
  if p is null or p->'cupo_club' is null or not (p->'cupo_club' ? cat) then estado := 'sin_parametro'; detalle := 'sin cupo definido para ' || cat;
  else
    cupo := case when jsonb_typeof(p->'cupo_club'->cat) = 'object'
                 then null else (p->'cupo_club'->>cat)::int end;
    select string_agg(club_ref || ' (' || cuenta || '>' || tope || ')', '; ') into mal from (
      select club_ref, count(*) as cuenta,
             coalesce(cupo, case when bool_or(club_nivel = 'primera') then (p->'cupo_club'->cat->>'primera')::int else (p->'cupo_club'->cat->>'otros')::int end) as tope
      from (
        select coalesce(lj.club_matriz, lj.club) as club_ref, lj.club_nivel,
               j.porta, row_number() over (partition by coalesce(lj.club_matriz, lj.club), j.porta order by lj.jugador_id) as rn
        from lista_jugador lj join jugador j on j.id = lj.jugador_id where lj.lista_id = lid
      ) q
      where not (porta and rn = 1)
      group by club_ref
    ) r where cuenta > tope;
    estado := case when mal is null then 'ok' else 'error' end; detalle := coalesce(mal, 'ningún club supera el cupo');
  end if; return next;

  -- 3) titulación mínima de seleccionador y ayudante
  regla := 'titulacion_tecnicos';
  if p is null or not (p ? 'titulacion_minima') then estado := 'sin_parametro'; detalle := 'falta titulacion_minima';
  else
    titulos := p->'titulacion_minima';
    select string_agg(pf.nombre || ' (' || coalesce(pf.titulacion, 'sin titulación') || ')', '; ') into mal
    from miembro m join perfil pf on pf.id = m.usuario_id
    where m.seleccion_id = l.seleccion_id and m.rol_tecnico in ('seleccionador','ayudante') and pf.activo
      and (pf.titulacion is null or not titulos ? pf.titulacion);
    estado := case when mal is null then 'ok' else 'error' end; detalle := coalesce('incumplen: ' || mal, 'cumplen la titulación mínima');
  end if; return next;

  -- 4) documentación original verificada
  regla := 'documento_original';
  select count(*) into n from lista_jugador where lista_id = lid and not documento_original_verificado;
  estado := case when n = 0 then 'ok' else 'pendiente' end; detalle := n || ' sin verificar'; return next;
end $$;

-- ============ Privilegios y RLS ============
alter table normativa_temporada enable row level security;  alter table etapa enable row level security;
alter table seleccion_etapa enable row level security;      alter table perfil_privado enable row level security;
alter table lista_campeonato enable row level security;     alter table lista_jugador enable row level security;
alter table tarea enable row level security;                alter table tarea_contenido enable row level security;
alter table sesion_tarea enable row level security;

create policy norm_ver on normativa_temporada for select using (activo());
create policy norm_adm on normativa_temporada for all using (es_admin()) with check (es_admin());
create policy etapa_ver on etapa for select using (activo());
create policy etapa_adm on etapa for all using (es_admin()) with check (es_admin());
create policy seletapa_ver on seleccion_etapa for select using (activo());
create policy seletapa_adm on seleccion_etapa for all using (es_admin()) with check (es_admin());
create policy privado_ver on perfil_privado for select using (usuario_id = auth.uid() or es_admin());
create policy privado_adm on perfil_privado for all using (es_admin() or usuario_id = auth.uid()) with check (es_admin() or usuario_id = auth.uid());

revoke update on perfil from authenticated;
grant update (nombre, cargo, titulacion) on perfil to authenticated;   -- sustituye al grant de la migración 01

create policy lista_ver on lista_campeonato for select using (ve_seleccion(seleccion_id));
create policy lista_edit on lista_campeonato for all using (en_seleccion(seleccion_id, 'convocar')) with check (en_seleccion(seleccion_id, 'convocar'));
create policy listaj_ver on lista_jugador for select using (exists (select 1 from lista_campeonato l where l.id = lista_id));
create policy listaj_edit on lista_jugador for all
  using (exists (select 1 from lista_campeonato l where l.id = lista_id and en_seleccion(l.seleccion_id, 'convocar')))
  with check (exists (select 1 from lista_campeonato l where l.id = lista_id and en_seleccion(l.seleccion_id, 'convocar')) and puede_ver_jugador(jugador_id));

-- Tareas: privadas por defecto; el autor decide; las demás visibilidades como el resto de contenidos.
create policy tarea_ver on tarea for select using (activo() and (
  autor_id = auth.uid() or es_admin()
  or (visibilidad = 'seleccion' and seleccion_id is not null and en_seleccion(seleccion_id))
  or (visibilidad = 'selecciones' and exists (select 1 from miembro m where m.usuario_id = auth.uid() and m.seleccion_id = any(compartida_con)))
  or visibilidad in ('todas','plataforma')));
create policy tarea_alta on tarea for insert with check (activo() and autor_id = auth.uid() and exists (select 1 from miembro where usuario_id = auth.uid()));
create policy tarea_edit on tarea for update using (autor_id = auth.uid()) with check (autor_id = auth.uid());
create policy tarea_borra on tarea for delete using (autor_id = auth.uid() or es_admin());
create policy tcont_ver on tarea_contenido for select using (exists (select 1 from tarea t where t.id = tarea_id));
create policy tcont_edit on tarea_contenido for all using (exists (select 1 from tarea t where t.id = tarea_id and t.autor_id = auth.uid()))
  with check (exists (select 1 from tarea t where t.id = tarea_id and t.autor_id = auth.uid()));
create policy sestarea_ver on sesion_tarea for select using (exists (select 1 from sesion s where s.id = sesion_id));
create policy sestarea_edit on sesion_tarea for all
  using (exists (select 1 from sesion s where s.id = sesion_id and en_seleccion(s.seleccion_id, 'sesiones:editar')))
  with check (exists (select 1 from sesion s where s.id = sesion_id and en_seleccion(s.seleccion_id, 'sesiones:editar'))
              and exists (select 1 from tarea t where t.id = tarea_id));


-- =====================================================================
-- 04_proteccion_datos.sql
-- =====================================================================
-- FíoGal · protección de datos (v0.4). Probado en local (PGlite). NO ejecutado en Supabase real.
-- No es asesoramiento jurídico: implementa mecanismos técnicos; plazos, bases jurídicas y alcance los decide el responsable (ver 01_Proteccion_de_datos_checklist.md).

-- ============ 1. Catálogo de permisos (código versionado, no datos) ============
-- Los permisos que usan las políticas RLS. Un permiso con errata (p. ej. 'evaluar ') dejaría de funcionar sin avisar.
create function catalogo_permisos() returns text[] language sql immutable as
  $$ select array['jugadores:editar','evaluar','evaluar:ver','calendario:editar','convocar','sesiones:editar'] $$;
-- Permisos que da cada rol técnico por sí mismo (se suman a los de `miembro.permisos`). PROPUESTA a validar por la entidad:
-- el seleccionador tiene todos; el ayudante, todo salvo convocar y editar fichas de jugadores; el preparador físico, solo sesiones.
create function permisos_base_rol(rol text) returns text[] language sql immutable as $$
  select case rol
    when 'seleccionador' then catalogo_permisos()
    when 'ayudante' then array['evaluar','evaluar:ver','sesiones:editar','calendario:editar','partidos:editar','informes:editar','abp:editar','mdj:editar']
    when 'preparador_fisico' then array['sesiones:editar']
    else '{}'::text[] end $$;
create function miembro_validar_permisos() returns trigger language plpgsql as $$
begin
  if not (new.permisos <@ catalogo_permisos()) then
    raise exception 'permiso desconocido: %', (select string_agg(p, ', ') from unnest(new.permisos) p where p <> all(catalogo_permisos()));
  end if;
  return new;
end $$;
create trigger miembro_permisos before insert or update on miembro for each row execute function miembro_validar_permisos();

-- ============ 1b. Correcciones de la revisión de privacidad ============
-- (a) El creador de un jugador lo veía y editaba PARA SIEMPRE, aunque lo desactivaran o el jugador pasara a otra selección.
--     Ahora solo conserva acceso mientras el jugador no tiene ninguna pertenencia (el instante entre el alta y la asignación).
create function sin_pertenencia(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select not exists (select 1 from pertenencia where jugador_id = jid) $$;
create or replace function puede_ver_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and (
       ve_global()
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid() and sin_pertenencia(jid))
       or exists (select 1 from pertenencia p where p.jugador_id = jid and en_seleccion(p.seleccion_id))) $$;
create or replace function puede_editar_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and (es_admin()
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid() and sin_pertenencia(jid))
       or exists (select 1 from pertenencia p where p.jugador_id = jid and p.hasta is null and en_seleccion(p.seleccion_id,'jugadores:editar'))) $$;
drop policy jugador_ver on jugador;
create policy jugador_ver on jugador for select using (activo() and ((creado_por = auth.uid() and sin_pertenencia(id)) or puede_ver_jugador(id)));

-- (b) Una evaluación 'todas', 'plataforma', 'usuarios' o 'selecciones' la veía cualquiera aunque no pudiera ver al jugador.
--     Ahora hace falta poder ver al jugador (el autor y administración conservan su acceso).
drop policy eval_ver on evaluacion;
create policy eval_ver on evaluacion for select using (activo() and (
  evaluador_id = auth.uid() or es_admin()
  or (puede_ver_jugador(jugador_id) and (
        (visibilidad = 'seleccion'   and en_seleccion(seleccion_id, 'evaluar:ver'))
     or (visibilidad = 'selecciones' and exists (select 1 from miembro m where m.usuario_id = auth.uid() and m.seleccion_id = any(compartida_con)))
     or (visibilidad = 'usuarios'    and auth.uid() = any(compartida_usuarios))
     or visibilidad in ('todas','plataforma')))));

-- (c) `convocado.justificacion` era un campo libre visible para la coordinación global, que NO debe ver motivos médicos
--     (p. ej. "lesión de rodilla"). Pasa a una tabla visible solo para el cuerpo técnico de esa selección con permiso de convocar.
--     La plataforma no almacena datos de salud: no escribir motivos médicos en esta nota.
alter table convocado drop column justificacion;
create table convocado_nota (
  convocatoria_id uuid not null, jugador_id uuid not null, nota text not null,
  primary key (convocatoria_id, jugador_id),
  foreign key (convocatoria_id, jugador_id) references convocado on delete cascade
);
alter table convocado_nota enable row level security;
create policy convnota_all on convocado_nota for all
  using (exists (select 1 from convocatoria c where c.id = convocatoria_id and en_seleccion(c.seleccion_id, 'convocar')))
  with check (exists (select 1 from convocatoria c where c.id = convocatoria_id and en_seleccion(c.seleccion_id, 'convocar')) and puede_ver_jugador(jugador_id));

-- ============ 2. Supresión controlada (derecho de supresión / rectificación) ============
-- Las evaluaciones y la auditoría son de solo adición; la supresión es la ÚNICA excepción, solo por administración,
-- con traza. El registro `supresion` NO tiene claves foráneas ni datos personales (solo uuids): debe poder
-- sobrevivir a una restauración de una copia anterior, que de otro modo "resucitaría" lo suprimido.
-- No escribir datos personales en `motivo`.
alter table jugador add column anonimizado_en timestamptz;
create table supresion (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('jugador_anonimizar','jugador_borrar','texto_evaluacion')),
  jugador_id uuid, evaluacion_id uuid,
  motivo text not null,
  ejecutada_por uuid, en timestamptz not null default now(),
  check ((tipo like 'jugador_%' and jugador_id is not null) or (tipo = 'texto_evaluacion' and evaluacion_id is not null))
);

-- Idempotente. Interna: la llaman suprimir_*() y el procedimiento de restauración. No se concede a usuarios.
create function _aplicar_supresiones() returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; s record;
begin
  for s in select * from supresion order by en loop
    if s.tipo = 'jugador_anonimizar' then
      -- Elimina identificadores directos. Conserva año de nacimiento, portero y datos técnicos para estadística agregada.
      -- Esto NO garantiza anonimato estricto (año + selección + temporada pueden reidentificar en grupos pequeños): decisión del DPD.
      update jugador set nombre = '[anonimizado]', apellidos = '[anonimizado]', nacimiento = date_trunc('year', nacimiento)::date,
             club_actual = null, localidad = null, perfil_juego = null, anonimizado_en = coalesce(anonimizado_en, now())
        where id = s.jugador_id;
      update evaluacion set observacion = null, evidencia_url = null, aspectos_mejora = null, proximo_objetivo = null where jugador_id = s.jugador_id;
      delete from convocado_nota where jugador_id = s.jugador_id;
    elsif s.tipo = 'jugador_borrar' then
      delete from lista_jugador where jugador_id = s.jugador_id;
      delete from convocado where jugador_id = s.jugador_id;
      delete from evaluacion where jugador_id = s.jugador_id;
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

create function suprimir_jugador(jid uuid, modo text, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if modo not in ('anonimizar','borrar') then raise exception 'modo no válido: usar anonimizar o borrar'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'el motivo es obligatorio'; end if;
  if not exists (select 1 from jugador where id = jid) then raise exception 'jugador inexistente'; end if;
  insert into supresion (tipo, jugador_id, motivo, ejecutada_por) values ('jugador_' || modo, jid, p_motivo, auth.uid());
  perform _aplicar_supresiones();
  insert into auditoria (usuario_id, accion, tabla, registro, detalle)
    values (auth.uid(), 'SUPRIMIR', 'jugador', jid::text, jsonb_build_object('modo', modo, 'motivo', p_motivo));
end $$;

-- Rectificación de una evaluación: lo normal es una fila nueva (corrige_a). Si el texto contiene datos que deben desaparecer, se vacía.
create function suprimir_texto_evaluacion(eid uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'el motivo es obligatorio'; end if;
  if not exists (select 1 from evaluacion where id = eid) then raise exception 'evaluación inexistente'; end if;
  insert into supresion (tipo, evaluacion_id, motivo, ejecutada_por) values ('texto_evaluacion', eid, p_motivo, auth.uid());
  perform _aplicar_supresiones();
  insert into auditoria (usuario_id, accion, tabla, registro, detalle)
    values (auth.uid(), 'SUPRIMIR', 'evaluacion', eid::text, jsonb_build_object('motivo', p_motivo));
end $$;
revoke execute on function suprimir_jugador, suprimir_texto_evaluacion from public, anon;
grant execute on function suprimir_jugador, suprimir_texto_evaluacion to authenticated;

-- ============ 3. Exportación por jugador (derecho de acceso / portabilidad) ============
-- Solo administración. Incluye evaluaciones privadas: si debe omitirse algo de la entrega, lo decide el DPD.
create function exportar_jugador(jid uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if not exists (select 1 from jugador where id = jid) then raise exception 'jugador inexistente'; end if;
  r := jsonb_build_object(
    'jugador',       (select to_jsonb(j) from jugador j where j.id = jid),
    'pertenencias',  coalesce((select jsonb_agg(to_jsonb(p)) from pertenencia p where p.jugador_id = jid), '[]'),
    'evaluaciones',  coalesce((select jsonb_agg(to_jsonb(e)) from evaluacion e where e.jugador_id = jid), '[]'),
    'convocatorias', coalesce((select jsonb_agg(to_jsonb(c)) from convocado c where c.jugador_id = jid), '[]'),
    'notas_convocatoria', coalesce((select jsonb_agg(to_jsonb(n)) from convocado_nota n where n.jugador_id = jid), '[]'),
    'listas',        coalesce((select jsonb_agg(to_jsonb(l)) from lista_jugador l where l.jugador_id = jid), '[]'));
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'EXPORTAR', 'jugador', jid::text, '{}');
  return r;
end $$;
revoke execute on function exportar_jugador from public, anon;
grant execute on function exportar_jugador to authenticated;

-- ============ 4. Plazos de conservación ============
-- Sin valores por defecto: los plazos los fija el responsable (con su asesor). `validada` solo puede ser true con plazo y fuente.
create table politica_conservacion (
  tipo_dato text primary key,                -- p. ej. 'evaluacion', 'convocatoria', 'acceso', 'jugador_inactivo'
  meses int check (meses > 0), fuente text, validada boolean not null default false,
  check (not validada or (meses is not null and fuente is not null))
);

-- ============ 5. Incidentes de seguridad (brechas) ============
-- Para registrar y poder demostrar cuándo se detectó y a quién se avisó. Los plazos legales de notificación los marca el asesor.
create table incidente_seguridad (
  id uuid primary key default gen_random_uuid(),
  detectado_en timestamptz not null, descripcion text not null,
  datos_afectados text, personas_afectadas int, medidas text,
  notificada_autoridad_en timestamptz, notificados_afectados_en timestamptz,
  registrado_por uuid references perfil default auth.uid(), creado_en timestamptz not null default now()
);

-- ============ Privilegios y RLS ============
alter table supresion enable row level security;
alter table politica_conservacion enable row level security;
alter table incidente_seguridad enable row level security;
revoke all on supresion from authenticated;
grant select on supresion to authenticated;
revoke delete on incidente_seguridad, politica_conservacion from authenticated;
create policy supresion_ver on supresion for select using (es_admin());
create policy conserv_ver on politica_conservacion for select using (activo());
create policy conserv_adm on politica_conservacion for all using (es_admin()) with check (es_admin());
create policy incidente_adm on incidente_seguridad for all using (es_admin()) with check (es_admin());

-- ============ Defensa en profundidad: el rol anónimo no toca nada ============
-- La clave 'anon' de Supabase es pública (va en el frontend). Aunque RLS ya devuelve filas vacías, se retiran también los
-- privilegios: así una política mal escrita en el futuro no puede abrir datos de menores a quien no ha iniciado sesión.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function _aplicar_supresiones from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;


-- =====================================================================
-- 05_registro_accesos_y_consentimientos.sql
-- =====================================================================
-- FíoGal · registro de lecturas, documentos legales, consentimientos y compromiso del personal (v0.5)
-- Probado en local (PGlite). NO ejecutado en Supabase real. No es asesoramiento jurídico: la entidad decide qué documentos
-- publica y con qué base jurídica; esto solo da los mecanismos técnicos (constancia, bloqueos, trazabilidad).

-- ============ 1. Auditor y registro de lecturas ============
-- Quién ha leído datos de menores. Discreto: ningún usuario normal lo ve ni sabe cómo consultarlo; solo administración y
-- auditoría, y cada consulta del propio registro queda registrada. Inalterable: nadie tiene privilegio de UPDATE ni DELETE.
alter table perfil add column es_auditor boolean not null default false;
create function es_auditor() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select es_auditor and activo from perfil where id = auth.uid()), false) $$;
create function admin_asignar_auditor(uid uuid, valor boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  update perfil set es_auditor = valor where id = uid;       -- el trigger aud_perfil lo deja en la auditoría
end $$;

create table acceso (
  id bigserial primary key,
  usuario_id uuid not null,                  -- sin FK: debe sobrevivir a bajas de cuentas y a restauraciones
  jugador_id uuid,                           -- sin FK: sobrevive a un borrado del jugador (solo queda el uuid)
  ambito text not null check (ambito in ('ficha','evaluaciones','exportacion','consulta_registro')),
  en timestamptz not null default now()
);
create index acceso_jugador on acceso (jugador_id, en);
create index acceso_usuario on acceso (usuario_id, en);
alter table acceso enable row level security;
revoke all on acceso from authenticated, anon;      -- sin políticas: solo las funciones de abajo (propietario) escriben y leen

-- Interna. Para 'ficha' y 'evaluaciones' no repite el mismo (usuario, jugador, ámbito) durante 15 min (evita ruido al navegar).
create function _log_acceso(jid uuid, p_ambito text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_ambito in ('ficha','evaluaciones') and exists (
       select 1 from acceso where usuario_id = auth.uid() and jugador_id is not distinct from jid and ambito = p_ambito
          and en > now() - interval '15 minutes') then return; end if;
  insert into acceso (usuario_id, jugador_id, ambito) values (auth.uid(), jid, p_ambito);
end $$;

-- La aplicación la llama al abrir la ficha de un jugador. LIMITE CONOCIDO: la ficha (datos de identidad) se lee con SELECT
-- directo sobre `jugador`; este registro depende de que el cliente llame a la función, así que quien use el token a mano puede
-- saltárselo. Las evaluaciones, en cambio, solo se leen por `leer_evaluaciones` y el registro es obligatorio (ver abajo).
create function registrar_acceso(jid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not puede_ver_jugador(jid) then raise exception 'sin acceso'; end if;
  perform _log_acceso(jid, 'ficha');
end $$;

-- Consulta del registro (admin o auditor). Cada consulta se registra a su vez.
create function consultar_accesos(p_jugador uuid default null, p_usuario uuid default null,
                                  p_desde timestamptz default now() - interval '30 days', p_hasta timestamptz default now())
returns table (id bigint, en timestamptz, usuario_id uuid, usuario text, jugador_id uuid, jugador text, ambito text)
language plpgsql security definer set search_path = public as $$
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  perform _log_acceso(p_jugador, 'consulta_registro');
  return query
    select a.id, a.en, a.usuario_id, p.nombre, a.jugador_id, j.nombre || ' ' || j.apellidos, a.ambito
      from acceso a left join perfil p on p.id = a.usuario_id left join jugador j on j.id = a.jugador_id
     where (p_jugador is null or a.jugador_id = p_jugador) and (p_usuario is null or a.usuario_id = p_usuario)
       and a.en between p_desde and p_hasta
     order by a.en desc limit 1000;
end $$;

-- ============ 2. Documentos legales, aviso/consentimiento de familias y compromiso del personal ============
-- El texto vive fuera de la base (carpeta legal/, versionado); aquí solo su huella, versión y aprobación.
create table documento_legal (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('aviso_privacidad','informacion_menores','consentimiento_imagen','compromiso_personal')),
  version int not null, titulo text not null, sha256 text not null,
  aprobado_por text, aprobado_en date, vigente_desde date,         -- solo vigente si está aprobado (por el DPD/asesor/responsable)
  unique (tipo, version),
  check ((aprobado_por is null and aprobado_en is null and vigente_desde is null)
      or (aprobado_por is not null and aprobado_en is not null and vigente_desde is not null))
);
create function documento_inmutable() returns trigger language plpgsql as $$
begin
  if old.aprobado_por is not null then raise exception 'un documento aprobado no se modifica ni se borra: publicar una versión nueva'; end if;
  return coalesce(new, old);
end $$;
create trigger documento_inmutable before update or delete on documento_legal for each row execute function documento_inmutable();

create function documento_vigente(p_tipo text) returns uuid language sql stable security definer set search_path = public as
  $$ select id from documento_legal where tipo = p_tipo and aprobado_por is not null and vigente_desde <= current_date order by version desc limit 1 $$;

create function aprobar_documento(did uuid, p_aprobado_por text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if coalesce(trim(p_aprobado_por), '') = '' then raise exception 'indicar quién aprueba'; end if;
  update documento_legal set aprobado_por = p_aprobado_por, aprobado_en = current_date, vigente_desde = current_date where id = did;
  if not found then raise exception 'documento inexistente'; end if;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'APROBAR', 'documento_legal', did::text, jsonb_build_object('por', p_aprobado_por));
end $$;

-- Constancia por jugador: informado / consentimiento otorgado o denegado. NO se guarda el documento firmado ni el DNI del
-- tutor: solo una referencia (`evidencia_ref`) al original que custodia la entidad. El consentimiento se revoca con una función.
create table consentimiento (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugador, documento_id uuid not null references documento_legal,
  resultado text not null check (resultado in ('informado','otorgado','denegado')),
  otorgante text not null check (otorgante in ('madre_padre_tutor','jugador_14_o_mas')),
  evidencia_ref text, fecha date not null default current_date, revocado_en date,
  creado_en timestamptz not null default now(), registrado_por uuid references perfil default auth.uid()
);
create index consentimiento_jugador on consentimiento (jugador_id);

create table aceptacion_documento (          -- el personal acepta el compromiso vigente (y las versiones nuevas)
  usuario_id uuid not null references perfil, documento_id uuid not null references documento_legal,
  en timestamptz not null default now(), primary key (usuario_id, documento_id)
);
create function aceptar_documento(did uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not activo() then raise exception 'cuenta no activa'; end if;
  if not exists (select 1 from documento_legal where id = did and aprobado_por is not null and vigente_desde <= current_date) then
    raise exception 'el documento no está vigente'; end if;
  insert into aceptacion_documento (usuario_id, documento_id) values (auth.uid(), did) on conflict do nothing;
end $$;

-- Consentimiento vigente = el último registro del jugador para ese tipo es 'otorgado', de un documento aprobado y sin revocar.
-- Se considera válido para cualquier versión aprobada: si una versión nueva cambia las finalidades, la entidad debe recoger uno nuevo.
create function consentimiento_vigente(jid uuid, p_tipo text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.resultado = 'otorgado' and c.revocado_en is null
                     from consentimiento c join documento_legal d on d.id = c.documento_id
                    where c.jugador_id = jid and d.tipo = p_tipo and d.aprobado_por is not null
                    order by c.creado_en desc limit 1), false) $$;

create function revocar_consentimiento(cid uuid) returns void language plpgsql security definer set search_path = public as $$
declare jid uuid;
begin
  select jugador_id into jid from consentimiento where id = cid;
  if jid is null then raise exception 'consentimiento inexistente'; end if;
  if not puede_editar_jugador(jid) then raise exception 'sin permiso'; end if;
  update consentimiento set revocado_en = current_date where id = cid and revocado_en is null;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'REVOCAR', 'consentimiento', cid::text, '{}');
end $$;

-- Avisos pendientes para la interfaz: documentos vigentes de información que aún no constan como entregados a ese jugador.
create function avisos_pendientes(jid uuid) returns setof text language plpgsql stable security definer set search_path = public as $$
begin
  if not puede_ver_jugador(jid) then raise exception 'sin acceso'; end if;
  return query select t from unnest(array['aviso_privacidad','informacion_menores']) t
    where documento_vigente(t) is not null
      and not exists (select 1 from consentimiento c join documento_legal d on d.id = c.documento_id
                       where c.jugador_id = jid and d.tipo = t and c.resultado in ('informado','otorgado') and c.revocado_en is null);
end $$;

-- El enlace a vídeo/imagen de un menor solo se admite con consentimiento de imagen vigente.
create function evaluacion_exige_consentimiento_imagen() returns trigger language plpgsql as $$
begin
  if new.evidencia_url is not null and not consentimiento_vigente(new.jugador_id, 'consentimiento_imagen') then
    raise exception 'no hay consentimiento de imagen vigente para este jugador: no se puede asociar vídeo ni imagen';
  end if;
  return new;
end $$;
create trigger eval_consentimiento_imagen before insert on evaluacion for each row execute function evaluacion_exige_consentimiento_imagen();

-- ============ 3. Modo datos reales: solo se activa si se cumple lo exigible ============
-- Mientras no se active, la plataforma funciona en modo sintético (sin exigir aceptación del compromiso). Se activa una vez y
-- no hay función para desactivarlo. Los valores se guardan como filas, sin valores por defecto en la migración.
create table configuracion (clave text primary key, valor text not null);
alter table configuracion enable row level security;
revoke all on configuracion from authenticated, anon;
grant select on configuracion to authenticated;
create policy config_ver on configuracion for select using (es_admin() or es_auditor());

create function admin_fijar_configuracion(p_clave text, p_valor text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if p_clave not in ('responsable_tratamiento','contacto_proteccion_datos') then raise exception 'clave no permitida'; end if;
  if coalesce(trim(p_valor), '') = '' then raise exception 'valor vacío'; end if;
  insert into configuracion values (p_clave, p_valor) on conflict (clave) do update set valor = excluded.valor;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'CONFIGURAR', 'configuracion', p_clave, '{}');
end $$;

create function datos_reales_activos() returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from configuracion where clave = 'datos_reales' and valor = 'true') $$;

create function estado_cumplimiento() returns table (requisito text, cumple boolean) language plpgsql stable security definer set search_path = public as $$
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  return query
    select 'documento vigente: ' || t, documento_vigente(t) is not null
      from unnest(array['aviso_privacidad','informacion_menores','consentimiento_imagen','compromiso_personal']) t
    union all select 'responsable del tratamiento definido', exists (select 1 from configuracion where clave = 'responsable_tratamiento')
    union all select 'contacto de protección de datos definido', exists (select 1 from configuracion where clave = 'contacto_proteccion_datos')
    union all select 'plazo de conservación validado: ' || t,
                     exists (select 1 from politica_conservacion where tipo_dato = t and validada)
      from unnest(array['evaluacion','convocatoria','acceso']) t
    union all select 'al menos un auditor activo designado', exists (select 1 from perfil where es_auditor and activo);
end $$;

create function activar_datos_reales() returns void language plpgsql security definer set search_path = public as $$
declare faltan text;
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  select string_agg(requisito, '; ') into faltan from estado_cumplimiento() where not cumple;
  if faltan is not null then raise exception 'no se puede activar el modo de datos reales. Falta: %', faltan; end if;
  insert into configuracion values ('datos_reales','true') on conflict (clave) do update set valor = 'true';
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'ACTIVAR', 'configuracion', 'datos_reales', '{}');
end $$;

-- En modo real, nadie ve ni edita datos de menores sin haber aceptado el compromiso vigente del personal.
create function compromiso_ok() returns boolean language sql stable security definer set search_path = public as $$
  select not datos_reales_activos()
      or exists (select 1 from aceptacion_documento a where a.usuario_id = auth.uid() and a.documento_id = documento_vigente('compromiso_personal')) $$;

create or replace function puede_ver_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and compromiso_ok() and (
       ve_global()
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid() and sin_pertenencia(jid))
       or exists (select 1 from pertenencia p where p.jugador_id = jid and en_seleccion(p.seleccion_id))) $$;
create or replace function puede_editar_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and compromiso_ok() and (es_admin()
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid() and sin_pertenencia(jid))
       or exists (select 1 from pertenencia p where p.jugador_id = jid and p.hasta is null and en_seleccion(p.seleccion_id,'jugadores:editar'))) $$;
drop policy jugador_ver on jugador;
create policy jugador_ver on jugador for select using (activo() and compromiso_ok() and ((creado_por = auth.uid() and sin_pertenencia(id)) or puede_ver_jugador(id)));

-- ============ 4. Las evaluaciones solo se leen por una función que deja registro ============
create function evaluacion_visible(e evaluacion) returns boolean language sql stable security definer set search_path = public as $$
  select activo() and compromiso_ok() and (
    e.evaluador_id = auth.uid() or es_admin()
    or (puede_ver_jugador(e.jugador_id) and (
          (e.visibilidad = 'seleccion'   and en_seleccion(e.seleccion_id, 'evaluar:ver'))
       or (e.visibilidad = 'selecciones' and exists (select 1 from miembro m where m.usuario_id = auth.uid() and m.seleccion_id = any(e.compartida_con)))
       or (e.visibilidad = 'usuarios'    and auth.uid() = any(e.compartida_usuarios))
       or e.visibilidad in ('todas','plataforma')))) $$;
drop policy eval_ver on evaluacion;
create policy eval_ver on evaluacion for select using (evaluacion_visible(evaluacion));
revoke select on evaluacion from authenticated;      -- lectura directa cerrada: toda lectura pasa por leer_evaluaciones()

create function leer_evaluaciones(jid uuid) returns setof evaluacion language plpgsql security definer set search_path = public as $$
begin
  return query select e.* from evaluacion e where e.jugador_id = jid and evaluacion_visible(e) order by e.fecha desc, e.id;
  if found then perform _log_acceso(jid, 'evaluaciones'); end if;     -- solo se registra si realmente se devolvió algo
end $$;

-- ============ 5. Supresión y exportación ampliadas a las tablas nuevas ============
create or replace function _aplicar_supresiones() returns int language plpgsql security definer set search_path = public as $$
declare n int := 0; s record;
begin
  for s in select * from supresion order by en loop
    if s.tipo = 'jugador_anonimizar' then
      update jugador set nombre = '[anonimizado]', apellidos = '[anonimizado]', nacimiento = date_trunc('year', nacimiento)::date,
             club_actual = null, localidad = null, perfil_juego = null, anonimizado_en = coalesce(anonimizado_en, now())
        where id = s.jugador_id;
      update evaluacion set observacion = null, evidencia_url = null, aspectos_mejora = null, proximo_objetivo = null where jugador_id = s.jugador_id;
      delete from convocado_nota where jugador_id = s.jugador_id;
      update consentimiento set evidencia_ref = null where jugador_id = s.jugador_id;     -- se conserva la constancia, no la referencia al original
    elsif s.tipo = 'jugador_borrar' then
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
  if not exists (select 1 from jugador where id = jid) then raise exception 'jugador inexistente'; end if;
  r := jsonb_build_object(
    'jugador',       (select to_jsonb(j) from jugador j where j.id = jid),
    'pertenencias',  coalesce((select jsonb_agg(to_jsonb(p)) from pertenencia p where p.jugador_id = jid), '[]'),
    'evaluaciones',  coalesce((select jsonb_agg(to_jsonb(e)) from evaluacion e where e.jugador_id = jid), '[]'),
    'convocatorias', coalesce((select jsonb_agg(to_jsonb(c)) from convocado c where c.jugador_id = jid), '[]'),
    'notas_convocatoria', coalesce((select jsonb_agg(to_jsonb(n)) from convocado_nota n where n.jugador_id = jid), '[]'),
    'consentimientos', coalesce((select jsonb_agg(to_jsonb(c)) from consentimiento c where c.jugador_id = jid), '[]'),
    'listas',        coalesce((select jsonb_agg(to_jsonb(l)) from lista_jugador l where l.jugador_id = jid), '[]'));
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'EXPORTAR', 'jugador', jid::text, '{}');
  perform _log_acceso(jid, 'exportacion');
  return r;
end $$;

-- ============ Privilegios y RLS de las tablas nuevas ============
alter table documento_legal enable row level security;
alter table consentimiento enable row level security;
alter table aceptacion_documento enable row level security;
revoke all on consentimiento, aceptacion_documento from authenticated;
grant select, insert on consentimiento to authenticated;           -- sin UPDATE/DELETE: la revocación va por función
grant select on aceptacion_documento to authenticated;             -- el alta va por aceptar_documento()
revoke delete on documento_legal from authenticated;
create policy doclegal_ver on documento_legal for select using (activo());
create policy doclegal_adm on documento_legal for all using (es_admin()) with check (es_admin());
create policy consent_ver on consentimiento for select using (puede_ver_jugador(jugador_id));
create policy consent_alta on consentimiento for insert with check (puede_editar_jugador(jugador_id) and registrado_por = auth.uid());
create policy acept_ver on aceptacion_documento for select using (usuario_id = auth.uid() or es_admin() or es_auditor());

-- Funciones: ninguna para el rol anónimo; las internas, tampoco para usuarios.
revoke execute on function _log_acceso, admin_asignar_auditor, registrar_acceso, consultar_accesos, aprobar_documento, aceptar_documento,
  revocar_consentimiento, avisos_pendientes, admin_fijar_configuracion, activar_datos_reales, estado_cumplimiento, leer_evaluaciones,
  es_auditor, documento_vigente, consentimiento_vigente, datos_reales_activos, compromiso_ok, evaluacion_visible
  from public, anon;
revoke execute on function _log_acceso from authenticated;
grant execute on function admin_asignar_auditor, registrar_acceso, consultar_accesos, aprobar_documento, aceptar_documento,
  revocar_consentimiento, avisos_pendientes, admin_fijar_configuracion, activar_datos_reales, estado_cumplimiento, leer_evaluaciones,
  es_auditor, documento_vigente, consentimiento_vigente, datos_reales_activos, compromiso_ok, evaluacion_visible to authenticated;


-- =====================================================================
-- 06_correcciones_auditoria_bloque_a.sql
-- =====================================================================
-- FíoGal · correcciones de la auditoría (bloque A) · v0.6
-- Ver auditoria/01_Informe_Auditoria_Privacidad_y_Menores_v1.md. Probado en local (PGlite); NO en Supabase real.

-- ============ H-03 · Cerrado por defecto: el entorno sintético hay que declararlo ============
-- Antes: sin la fila `datos_reales` el sistema funcionaba abierto. Ahora: sin fila `entorno`, o con 'real', se exige el compromiso.
-- 'sintetico' solo lo escribe el propietario de la base en entornos de desarrollo (los usuarios no tienen privilegios sobre `configuracion`).
create or replace function entorno_sintetico() returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from configuracion where clave = 'entorno' and valor = 'sintetico') $$;
create or replace function datos_reales_activos() returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from configuracion where clave = 'entorno' and valor = 'real') $$;
create or replace function compromiso_ok() returns boolean language sql stable security definer set search_path = public as $$
  select entorno_sintetico()
      or exists (select 1 from aceptacion_documento a where a.usuario_id = auth.uid() and a.documento_id = documento_vigente('compromiso_personal')) $$;
create or replace function activar_datos_reales() returns void language plpgsql security definer set search_path = public as $$
declare faltan text;
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  select string_agg(requisito, '; ') into faltan from estado_cumplimiento() where not cumple;
  if faltan is not null then raise exception 'no se puede activar el modo de datos reales. Falta: %', faltan; end if;
  insert into configuracion values ('entorno','real') on conflict (clave) do update set valor = 'real';
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'ACTIVAR', 'configuracion', 'entorno', '{}');
end $$;

-- ============ H-02 · Puerta única para todo lo que toca datos de menores ============
create function acceso_datos_menores() returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and compromiso_ok() $$;
-- Todas las políticas por selección (convocatorias, convocados, notas, listas, sesiones, tareas…) pasan por estas dos funciones:
create or replace function en_seleccion(sel text, perm text default null) returns boolean language sql stable security definer set search_path = public as
  $$ select compromiso_ok() and exists (select 1 from miembro m join perfil p on p.id = m.usuario_id
       where m.usuario_id = auth.uid() and m.seleccion_id = sel and p.activo
         and (perm is null or perm = any(m.permisos) or perm = any(permisos_base_rol(m.rol_tecnico)))) $$;
create or replace function ve_global() returns boolean language sql stable security definer set search_path = public as
  $$ select compromiso_ok() and coalesce((select (ve_global or es_admin) and activo from perfil where id = auth.uid()), false) $$;
-- Rutas que usaban es_admin()/autor sin pasar por las anteriores:
drop policy sesion_ver on sesion;
create policy sesion_ver on sesion for select using (acceso_datos_menores() and (
  autor_id = auth.uid() or es_admin()
  or (visibilidad = 'seleccion' and en_seleccion(seleccion_id)) or visibilidad in ('todas','plataforma')));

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
    'convocatorias', coalesce((select jsonb_agg(to_jsonb(c)) from convocado c where c.jugador_id = jid), '[]'),
    'notas_convocatoria', coalesce((select jsonb_agg(to_jsonb(n)) from convocado_nota n where n.jugador_id = jid), '[]'),
    'consentimientos', coalesce((select jsonb_agg(to_jsonb(c)) from consentimiento c where c.jugador_id = jid), '[]'),
    'listas',        coalesce((select jsonb_agg(to_jsonb(l)) from lista_jugador l where l.jugador_id = jid), '[]'));
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'EXPORTAR', 'jugador', jid::text, '{}');
  perform _log_acceso(jid, 'exportacion');
  return r;
end $$;

-- ============ H-01 · Nadie añade a su selección a un jugador que no puede ver ============
drop policy pert_alta on pertenencia;
create policy pert_alta on pertenencia for insert with check (acceso_datos_menores() and (
  es_admin() or (en_seleccion(seleccion_id, 'jugadores:editar') and puede_ver_jugador(jugador_id))));

-- El traslado entre selecciones lo inicia la selección de ORIGEN (o administración): cierra su pertenencia y abre la de destino.
-- La selección de destino no puede "tirar" de un jugador que no ve.
create function traspasar_jugador(jid uuid, a_sel text, p_temporada text, p_estado text default 'seguimiento') returns void
language plpgsql security definer set search_path = public as $$
declare cerradas int;
begin
  if not acceso_datos_menores() then raise exception 'sin acceso'; end if;
  if p_estado not in ('observado','seguimiento','convocable','baja') then raise exception 'estado no válido'; end if;
  if not exists (select 1 from seleccion where id = a_sel) or not exists (select 1 from temporada where id = p_temporada) then
    raise exception 'selección o temporada inexistente'; end if;
  if not (es_admin() or exists (select 1 from pertenencia p where p.jugador_id = jid and p.hasta is null and en_seleccion(p.seleccion_id, 'jugadores:editar'))) then
    raise exception 'sin permiso para traspasar a este jugador'; end if;
  update pertenencia set hasta = current_date
   where jugador_id = jid and hasta is null and seleccion_id <> a_sel and (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar'));
  get diagnostics cerradas = row_count;
  if not exists (select 1 from pertenencia where jugador_id = jid and hasta is null and seleccion_id = a_sel) then
    insert into pertenencia (jugador_id, seleccion_id, temporada_id, estado) values (jid, a_sel, p_temporada, p_estado);
  end if;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle)
    values (auth.uid(), 'TRASPASO', 'pertenencia', jid::text, jsonb_build_object('a', a_sel, 'cerradas', cerradas));
end $$;

-- ============ H-09 / H-10 · Identidad del menor solo se lee por funciones que registran ============
-- SELECT sobre `jugador` solo para `id` y `porta` (lo necesitan las políticas y el validador de listas). Nombre, apellidos,
-- nacimiento, club y localidad solo salen por ver_jugador()/listar_jugadores(), que dejan registro. Las columnas de control
-- (creado_por, creado_en, anonimizado_en) dejan de ser escribibles por los usuarios.
revoke select, insert, update on jugador from authenticated;
grant select (id, porta) on jugador to authenticated;
grant insert (id, nombre, apellidos, nacimiento, club_actual, localidad, porta, demarcacion_principal, demarcaciones_sec, perfil_juego, pierna, doble_practica_futbol) on jugador to authenticated;
grant update (nombre, apellidos, nacimiento, club_actual, localidad, porta, demarcacion_principal, demarcaciones_sec, perfil_juego, pierna, doble_practica_futbol) on jugador to authenticated;

alter table acceso add column n int;
alter table acceso drop constraint acceso_ambito_check;
alter table acceso add constraint acceso_ambito_check check (ambito in ('ficha','evaluaciones','exportacion','consulta_registro','listado'));

create function _log_listado(p_n int) returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from acceso where usuario_id = auth.uid() and ambito = 'listado' and n = p_n and en > now() - interval '15 minutes') then return; end if;
  insert into acceso (usuario_id, jugador_id, ambito, n) values (auth.uid(), null, 'listado', p_n);
end $$;

create function ver_jugador(jid uuid) returns setof jugador language plpgsql security definer set search_path = public as $$
begin
  if not puede_ver_jugador(jid) then return; end if;          -- sin error: no revela si el uuid existe
  return query select * from jugador where id = jid;
  perform _log_acceso(jid, 'ficha');
end $$;

create function listar_jugadores(p_seleccion text default null) returns setof jugador language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from jugador j where puede_ver_jugador(j.id)
     and (p_seleccion is null or exists (select 1 from pertenencia p where p.jugador_id = j.id and p.seleccion_id = p_seleccion and p.hasta is null));
  if n = 0 then return; end if;
  return query select j.* from jugador j where puede_ver_jugador(j.id)
     and (p_seleccion is null or exists (select 1 from pertenencia p where p.jugador_id = j.id and p.seleccion_id = p_seleccion and p.hasta is null))
     order by j.apellidos, j.nombre;
  perform _log_listado(n);
end $$;

-- Consulta del registro con recuento de listados (cambia el tipo devuelto: se recrea) y puerta del compromiso.
drop function consultar_accesos(uuid, uuid, timestamptz, timestamptz);
create function consultar_accesos(p_jugador uuid default null, p_usuario uuid default null,
                                  p_desde timestamptz default now() - interval '30 days', p_hasta timestamptz default now())
returns table (id bigint, en timestamptz, usuario_id uuid, usuario text, jugador_id uuid, jugador text, ambito text, n int)
language plpgsql security definer set search_path = public as $$
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  if not compromiso_ok() then raise exception 'compromiso del personal no aceptado'; end if;
  perform _log_acceso(p_jugador, 'consulta_registro');
  return query
    select a.id, a.en, a.usuario_id, p.nombre, a.jugador_id, j.nombre || ' ' || j.apellidos, a.ambito, a.n
      from acceso a left join perfil p on p.id = a.usuario_id left join jugador j on j.id = a.jugador_id
     where (p_jugador is null or a.jugador_id = p_jugador) and (p_usuario is null or a.usuario_id = p_usuario)
       and a.en between p_desde and p_hasta
     order by a.en desc limit 1000;
end $$;

-- Alerta por volumen: quién ha leído muchos jugadores distintos (o listados grandes) en la ventana.
-- Los valores por defecto (24 h, 50) son técnicos y ajustables, NO un umbral legal.
create function anomalias_acceso(p_horas int default 24, p_umbral int default 50)
returns table (usuario_id uuid, usuario text, jugadores_distintos bigint, listado_maximo int)
language plpgsql security definer set search_path = public as $$
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  if not compromiso_ok() then raise exception 'compromiso del personal no aceptado'; end if;
  perform _log_acceso(null, 'consulta_registro');
  return query
    select a.usuario_id, p.nombre, count(distinct a.jugador_id), max(a.n)
      from acceso a left join perfil p on p.id = a.usuario_id
     where a.en > now() - make_interval(hours => p_horas) and a.ambito in ('ficha','evaluaciones','exportacion','listado')
     group by a.usuario_id, p.nombre
    having count(distinct a.jugador_id) >= p_umbral or coalesce(max(a.n), 0) >= p_umbral
     order by 3 desc;
end $$;

-- ============ H-05 · Enlaces de vídeo: solo https y solo dominios autorizados ============
-- Lista de dominios vacía = ningún enlace admitido (cerrado por defecto). Los enlaces deben ser privados (con acceso restringido o caducidad):
-- eso no se puede comprobar desde la base y debe garantizarlo el servicio de alojamiento.
create table dominio_permitido (
  dominio text primary key check (dominio = lower(dominio) and dominio ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$'),
  añadido_por uuid default auth.uid(), en timestamptz not null default now()
);
alter table dominio_permitido enable row level security;
revoke delete on dominio_permitido from authenticated;
create policy dominio_ver on dominio_permitido for select using (activo());
create policy dominio_adm on dominio_permitido for all using (es_admin()) with check (es_admin());

alter table evaluacion add constraint evidencia_url_formato check (evidencia_url is null or (
  length(evidencia_url) <= 2048
  and evidencia_url ~* '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?(/[^[:space:]<>"''\\]*)?$'));

create function evaluacion_url_dominio() returns trigger language plpgsql as $$
declare host text;
begin
  if new.evidencia_url is not null then
    host := lower(substring(new.evidencia_url from '^https://([^/:?#]+)'));
    if not exists (select 1 from dominio_permitido d where host = d.dominio or host like '%.' || d.dominio) then
      raise exception 'dominio no autorizado para enlaces de vídeo o imagen';
    end if;
  end if;
  return new;
end $$;
create trigger eval_url_dominio before insert on evaluacion for each row execute function evaluacion_url_dominio();

-- ============ Privilegios de las funciones nuevas ============
revoke execute on function entorno_sintetico, acceso_datos_menores, traspasar_jugador, ver_jugador, listar_jugadores, anomalias_acceso,
  consultar_accesos, _log_listado, exportar_jugador, activar_datos_reales from public, anon;
revoke execute on function _log_listado from authenticated;
grant execute on function entorno_sintetico, acceso_datos_menores, traspasar_jugador, ver_jugador, listar_jugadores, anomalias_acceso,
  consultar_accesos, exportar_jugador, activar_datos_reales to authenticated;


-- =====================================================================
-- 07_correcciones_auditoria_bloque_b.sql
-- =====================================================================
-- FíoGal · correcciones de la auditoría (bloque B) · v0.7
-- Ver auditoria/01_Informe_Auditoria_Privacidad_y_Menores_v1.md §3. Probado en local (PGlite); NO en Supabase real.

-- ============ H-04 · Los privilegios (admin, coordinación, auditor) no son visibles para los compañeros ============
-- Antes un compañero de selección podía leer es_admin / ve_global / es_auditor de otro miembro.
revoke select on perfil from authenticated;
grant select (id, nombre, cargo, titulacion, activo) on perfil to authenticated;

create function mi_perfil() returns table (id uuid, nombre text, cargo text, titulacion text, activo boolean, es_admin boolean, ve_global boolean, es_auditor boolean)
language sql stable security definer set search_path = public as
  $$ select p.id, p.nombre, p.cargo, p.titulacion, p.activo, p.es_admin, p.ve_global, p.es_auditor from perfil p where p.id = auth.uid() $$;
create function admin_listar_perfiles() returns table (id uuid, nombre text, cargo text, titulacion text, activo boolean, es_admin boolean, ve_global boolean, es_auditor boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  return query select p.id, p.nombre, p.cargo, p.titulacion, p.activo, p.es_admin, p.ve_global, p.es_auditor from perfil p order by p.nombre;
end $$;

-- ============ H-06 · Una corrección solo puede enlazar con una evaluación del mismo jugador que el autor puede ver ============
-- Mismo mensaje para "no existe", "es de otro jugador" y "no la ves": no sirve de oráculo de existencia.
create function evaluacion_valida_correccion() returns trigger language plpgsql security definer set search_path = public as $$
declare e evaluacion;
begin
  if new.corrige_a is not null then
    select * into e from evaluacion where id = new.corrige_a;
    if not found or e.jugador_id <> new.jugador_id or not evaluacion_visible(e) then raise exception 'corrección no válida'; end if;
  end if;
  return new;
end $$;
create trigger eval_correccion before insert on evaluacion for each row execute function evaluacion_valida_correccion();

-- ============ H-07 · "Anonimizar" pasa a llamarse seudonimización y elimina más cuasi-identificadores ============
-- Conserva: año de nacimiento, indicador de portero y niveles técnicos. Mientras existan pertenencias (selección, temporada) y el id,
-- NO es anonimato estricto. Para una solicitud de supresión, el modo por defecto recomendado es 'borrar'.
create function motivos_supresion() returns text[] language sql immutable as
  $$ select array['solicitud_titular','solicitud_representante','fin_de_finalidad','plazo_de_conservacion','orden_de_autoridad','error_de_alta'] $$;
alter table supresion drop constraint supresion_tipo_check;
update supresion set tipo = 'jugador_seudonimizar' where tipo = 'jugador_anonimizar';
alter table supresion add constraint supresion_tipo_check check (tipo in ('jugador_seudonimizar','jugador_borrar','texto_evaluacion'));
alter table supresion add constraint supresion_motivo_codigo check (motivo = any (motivos_supresion()));    -- sin texto libre: no puede contener datos personales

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
      delete from convocado_nota where jugador_id = s.jugador_id;
      update lista_jugador set club = '[suprimido]', club_matriz = null, club_nivel = null where jugador_id = s.jugador_id;
      update consentimiento set evidencia_ref = '[suprimida]' where jugador_id = s.jugador_id;          -- se conserva la constancia, no la referencia al original
    elsif s.tipo = 'jugador_borrar' then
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

create or replace function suprimir_jugador(jid uuid, modo text, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if modo = 'anonimizar' then raise exception 'modo retirado: usar seudonimizar (no es anonimato estricto) o borrar'; end if;
  if modo not in ('seudonimizar','borrar') then raise exception 'modo no válido: usar seudonimizar o borrar'; end if;
  if p_motivo is null or p_motivo <> all (motivos_supresion()) then raise exception 'motivo no válido: usar uno de %', array_to_string(motivos_supresion(), ', '); end if;
  if not exists (select 1 from jugador where id = jid) then raise exception 'jugador inexistente'; end if;
  insert into supresion (tipo, jugador_id, motivo, ejecutada_por) values ('jugador_' || modo, jid, p_motivo, auth.uid());
  perform _aplicar_supresiones();
  insert into auditoria (usuario_id, accion, tabla, registro, detalle)
    values (auth.uid(), 'SUPRIMIR', 'jugador', jid::text, jsonb_build_object('modo', modo, 'motivo', p_motivo));
end $$;

create or replace function suprimir_texto_evaluacion(eid uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if p_motivo is null or p_motivo <> all (motivos_supresion()) then raise exception 'motivo no válido: usar uno de %', array_to_string(motivos_supresion(), ', '); end if;
  if not exists (select 1 from evaluacion where id = eid) then raise exception 'evaluación inexistente'; end if;
  insert into supresion (tipo, evaluacion_id, motivo, ejecutada_por) values ('texto_evaluacion', eid, p_motivo, auth.uid());
  perform _aplicar_supresiones();
  insert into auditoria (usuario_id, accion, tabla, registro, detalle)
    values (auth.uid(), 'SUPRIMIR', 'evaluacion', eid::text, jsonb_build_object('motivo', p_motivo));
end $$;

-- ============ H-08 · Las funciones auxiliares ya no sirven de oráculo sobre menores ajenos ============
-- sin_pertenencia pasa a un esquema que la API de Supabase no expone (por defecto solo expone 'public'): las políticas la siguen usando,
-- pero un usuario ya no puede llamarla por RPC para comprobar si un uuid existe. consentimiento_vigente (más abajo) se queda en
-- public, pero solo responde sobre jugadores que el usuario puede ver.
create schema privado;
grant usage on schema privado to authenticated;
alter function sin_pertenencia(uuid) set schema privado;
grant execute on function privado.sin_pertenencia(uuid) to authenticated;
revoke execute on function privado.sin_pertenencia(uuid) from public, anon;
create or replace function puede_ver_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and compromiso_ok() and (
       (ve_global() and (es_admin() or exists (select 1 from pertenencia pe join seleccion s on s.id = pe.seleccion_id join perfil pf on pf.id = auth.uid()
                                                where pe.jugador_id = jid and s.rama = any(pf.ramas))))
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid() and privado.sin_pertenencia(jid))
       or exists (select 1 from pertenencia p where p.jugador_id = jid and en_seleccion(p.seleccion_id))) $$;
create or replace function puede_editar_jugador(jid uuid) returns boolean language sql stable security definer set search_path = public as
  $$ select activo() and compromiso_ok() and (es_admin()
       or exists (select 1 from jugador j where j.id = jid and j.creado_por = auth.uid() and privado.sin_pertenencia(jid))
       or exists (select 1 from pertenencia p where p.jugador_id = jid and p.hasta is null and en_seleccion(p.seleccion_id,'jugadores:editar'))) $$;

-- ============ H-16 · El consentimiento otorgado exige doble control (quien lo registra no lo verifica) ============
alter table consentimiento add column verificado_por uuid, add column verificado_en timestamptz;
revoke insert on consentimiento from authenticated;
grant insert (jugador_id, documento_id, resultado, otorgante, evidencia_ref, fecha, registrado_por) on consentimiento to authenticated;
drop policy consent_alta on consentimiento;
create policy consent_alta on consentimiento for insert with check (
  puede_editar_jugador(jugador_id) and registrado_por = auth.uid()
  and (resultado = 'informado' or coalesce(trim(evidencia_ref), '') <> ''));         -- consentimiento o denegación: obligatoria la referencia al original

create function verificar_consentimiento(cid uuid) returns void language plpgsql security definer set search_path = public as $$
declare c consentimiento;
begin
  select * into c from consentimiento where id = cid;
  if not found then raise exception 'consentimiento inexistente'; end if;
  if not puede_editar_jugador(c.jugador_id) then raise exception 'sin permiso'; end if;
  if c.registrado_por = auth.uid() then raise exception 'lo debe verificar una persona distinta de quien lo registró'; end if;
  if c.resultado = 'informado' then raise exception 'solo se verifican consentimientos otorgados o denegados'; end if;
  update consentimiento set verificado_por = auth.uid(), verificado_en = now() where id = cid and verificado_por is null;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'VERIFICAR', 'consentimiento', cid::text, '{}');
end $$;

-- Vigente = último registro 'otorgado', verificado, de un documento aprobado, sin revocar. Y solo responde sobre jugadores que el usuario ve (H-08).
create or replace function consentimiento_vigente(jid uuid, p_tipo text) returns boolean language sql stable security definer set search_path = public as $$
  select puede_ver_jugador(jid) and coalesce((select c.resultado = 'otorgado' and c.revocado_en is null and c.verificado_por is not null
                     from consentimiento c join documento_legal d on d.id = c.documento_id
                    where c.jugador_id = jid and d.tipo = p_tipo and d.aprobado_por is not null
                    order by c.creado_en desc limit 1), false) $$;

-- ============ H-17 · El documento guarda su texto y la huella se calcula, no se declara ============
alter table documento_legal add column texto text;
create function documento_fija_huella() returns trigger language plpgsql as $$
begin
  if new.texto is null or length(trim(new.texto)) = 0 then raise exception 'el documento debe incluir su texto'; end if;
  new.sha256 := encode(sha256(convert_to(new.texto, 'UTF8')), 'hex');
  return new;
end $$;
create trigger documento_huella before insert or update on documento_legal for each row execute function documento_fija_huella();

-- ============ H-13 · Texto libre: límites y bloqueo de términos de salud ============
-- Heurística de apoyo, NO una garantía: detecta términos evidentes (con o sin tilde) para evitar el descuido; no detecta sinónimos ni errores.
create function texto_sensible(t text) returns boolean language sql immutable as $$
  select coalesce(translate(lower(t), 'áéíóúü', 'aeiouu') ~
    '\m(lesion[a-z]*|dolor(es)?|molestias?|fractur[a-z]*|esguince|desgarr[a-z]*|tendinitis|operacion|operad[oa]s?|cirugia|enferm[a-z]*|diagnostic[a-z]*|medicacion|medicament[a-z]*|alergi[a-z]*|asma|diabet[a-z]*|epilep[a-z]*|tdah|autis[a-z]*|depresi[a-z]*|ansiedad|psicolog[a-z]*|psiquiatr[a-z]*|discapacidad|covid|medic[oa]s?|baja medica)\M', false) $$;
-- Los límites son técnicos y ajustables.
alter table evaluacion add constraint eval_longitud check (length(observacion) <= 1000 and length(aspectos_mejora) <= 500 and length(proximo_objetivo) <= 500);
alter table convocado_nota add constraint nota_longitud check (length(nota) <= 300);
alter table sesion add constraint sesion_longitud check (length(plan::text) <= 20000 and length(registro_posterior::text) <= 20000);

create function eval_sin_salud() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.observacion) or texto_sensible(new.aspectos_mejora) or texto_sensible(new.proximo_objetivo) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  return new;
end $$;
create function nota_sin_salud() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.nota) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  return new;
end $$;
create function sesion_sin_salud() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.plan::text) or texto_sensible(new.registro_posterior::text) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  return new;
end $$;
create trigger eval_texto_sensible before insert on evaluacion for each row execute function eval_sin_salud();
create trigger nota_texto_sensible before insert or update on convocado_nota for each row execute function nota_sin_salud();
create trigger sesion_texto_sensible before insert or update on sesion for each row execute function sesion_sin_salud();

-- ============ H-14 · Una sesión compartida no incluye el registro de lo ocurrido y solo la ve el personal ============
create function sesion_compartida_sin_registro() returns trigger language plpgsql as $$
begin
  if new.visibilidad in ('todas','plataforma') and new.registro_posterior is not null then
    raise exception 'una sesión compartida con otras selecciones no puede incluir el registro posterior (lo ocurrido en la sesión)';
  end if;
  return new;
end $$;
create trigger sesion_regla_compartida before insert or update on sesion for each row execute function sesion_compartida_sin_registro();
drop policy sesion_ver on sesion;
create policy sesion_ver on sesion for select using (acceso_datos_menores() and (
  autor_id = auth.uid() or es_admin()
  or (visibilidad = 'seleccion' and en_seleccion(seleccion_id))
  or (visibilidad in ('todas','plataforma') and (ve_global() or exists (select 1 from miembro m where m.usuario_id = auth.uid())))));

-- ============ Privilegios de las funciones nuevas ============
revoke execute on function mi_perfil, admin_listar_perfiles, verificar_consentimiento, suprimir_jugador, suprimir_texto_evaluacion, motivos_supresion
  from public, anon;
grant execute on function mi_perfil, admin_listar_perfiles, verificar_consentimiento, suprimir_jugador, suprimir_texto_evaluacion, motivos_supresion
  to authenticated;


-- =====================================================================
-- 08_seguridad_operativa_bloque_c.sql
-- =====================================================================
-- FíoGal · seguridad operativa (bloque C de la auditoría) · v0.8
-- Probado en local (PGlite); NO en Supabase real. Lo que depende de la configuración del proveedor (límite de intentos de acceso,
-- caducidad de sesión, MFA disponible) NO se puede imponer desde aquí: ver auditoria/05_lista_verificacion_supabase.md.

-- ============ MFA exigida a los roles con más alcance (y opcionalmente a todo el personal) ============
-- Usa la reclamación `aal` del JWT (nivel de aseguramiento de la autenticación; 'aal2' = segundo factor verificado), según la
-- documentación de Supabase Auth. NO verificado con tokens reales. En entorno sintético no se exige.
create function mfa_ok() returns boolean language sql stable security definer set search_path = public as
  $$ select entorno_sintetico() or coalesce(auth.jwt() ->> 'aal', '') = 'aal2' $$;
create function mfa_todos() returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from configuracion where clave = 'mfa_todo_el_personal' and valor = 'true') $$;

create or replace function es_admin() returns boolean language sql stable security definer set search_path = public as
  $$ select mfa_ok() and coalesce((select es_admin and activo from perfil where id = auth.uid()), false) $$;
create or replace function es_auditor() returns boolean language sql stable security definer set search_path = public as
  $$ select mfa_ok() and coalesce((select es_auditor and activo from perfil where id = auth.uid()), false) $$;
create or replace function ve_global() returns boolean language sql stable security definer set search_path = public as
  $$ select mfa_ok() and compromiso_ok() and coalesce((select (ve_global or es_admin) and activo from perfil where id = auth.uid()), false) $$;
create or replace function compromiso_ok() returns boolean language sql stable security definer set search_path = public as $$
  select entorno_sintetico()
      or (exists (select 1 from aceptacion_documento a where a.usuario_id = auth.uid() and a.documento_id = documento_vigente('compromiso_personal'))
          and (not mfa_todos() or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')) $$;

-- Claves de configuración que puede fijar administración (se amplían con las del bloque C)
create or replace function admin_fijar_configuracion(p_clave text, p_valor text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if p_clave not in ('responsable_tratamiento','contacto_proteccion_datos','limite_lecturas_hora','mfa_todo_el_personal') then raise exception 'clave no permitida'; end if;
  if coalesce(trim(p_valor), '') = '' then raise exception 'valor vacío'; end if;
  if p_clave = 'limite_lecturas_hora' and (p_valor !~ '^[0-9]{2,5}$' or p_valor::int < 10) then raise exception 'limite_lecturas_hora: entero entre 10 y 99999'; end if;
  if p_clave = 'mfa_todo_el_personal' and p_valor not in ('true','false') then raise exception 'mfa_todo_el_personal: true o false'; end if;
  insert into configuracion values (p_clave, p_valor) on conflict (clave) do update set valor = excluded.valor;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'CONFIGURAR', 'configuracion', p_clave, '{}');
end $$;

-- ============ Freno de lecturas por usuario y hora ============
-- Corta la extracción masiva por las funciones de lectura (ver_jugador, listar_jugadores, leer_evaluaciones). El valor por defecto
-- (300/hora) es técnico y ajustable con admin_fijar_configuracion('limite_lecturas_hora', ...); NO es un umbral legal.
-- Límite conocido: la excepción deshace la transacción, así que el intento bloqueado no queda en `acceso`; lo registra el proveedor.
create function limite_lecturas_hora() returns int language sql stable security definer set search_path = public as
  $$ select coalesce((select valor::int from configuracion where clave = 'limite_lecturas_hora'), 300) $$;
create function _control_volumen(p_n int, jid uuid default null, p_ambito text default null) returns void language plpgsql security definer set search_path = public as $$
declare usado int;
begin
  -- releer la misma ficha dentro de la ventana de 15 min no consume cupo (tampoco queda registrado de nuevo)
  if jid is not null and exists (select 1 from acceso where usuario_id = auth.uid() and jugador_id = jid and ambito = p_ambito and en > now() - interval '15 minutes') then return; end if;
  select coalesce(sum(case when ambito = 'listado' then n else 1 end), 0) into usado
    from acceso where usuario_id = auth.uid() and en > now() - interval '1 hour' and ambito in ('ficha','evaluaciones','listado');
  if usado + p_n > limite_lecturas_hora() then raise exception 'límite de lecturas por hora alcanzado'; end if;
end $$;

create or replace function ver_jugador(jid uuid) returns setof jugador language plpgsql security definer set search_path = public as $$
begin
  if not puede_ver_jugador(jid) then return; end if;
  perform _control_volumen(1, jid, 'ficha');
  return query select * from jugador where id = jid;
  perform _log_acceso(jid, 'ficha');
end $$;
create or replace function listar_jugadores(p_seleccion text default null) returns setof jugador language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(*) into n from jugador j where puede_ver_jugador(j.id)
     and (p_seleccion is null or exists (select 1 from pertenencia p where p.jugador_id = j.id and p.seleccion_id = p_seleccion and p.hasta is null));
  if n = 0 then return; end if;
  perform _control_volumen(n);
  return query select j.* from jugador j where puede_ver_jugador(j.id)
     and (p_seleccion is null or exists (select 1 from pertenencia p where p.jugador_id = j.id and p.seleccion_id = p_seleccion and p.hasta is null))
     order by j.apellidos, j.nombre;
  perform _log_listado(n);
end $$;
create or replace function leer_evaluaciones(jid uuid) returns setof evaluacion language plpgsql security definer set search_path = public as $$
begin
  perform _control_volumen(1, jid, 'evaluaciones');
  return query select e.* from evaluacion e where e.jugador_id = jid and evaluacion_visible(e) order by e.fecha desc, e.id;
  if found then perform _log_acceso(jid, 'evaluaciones'); end if;
end $$;

-- ============ Revisión periódica de accesos, pruebas de restauración y formación ============
create table revision_accesos (
  id uuid primary key default gen_random_uuid(),
  revisado_por uuid not null, desde date not null, hasta date not null,
  resultado text not null check (resultado in ('sin_incidencias','con_incidencias')),
  incidencias int not null default 0 check (incidencias >= 0),
  creado_en timestamptz not null default now(),
  check (hasta >= desde), check ((resultado = 'sin_incidencias') = (incidencias = 0))
);
create table prueba_restauracion (
  id uuid primary key default gen_random_uuid(),
  realizada_por uuid not null, resultado text not null check (resultado in ('correcta','fallida')),
  referencia text,                                  -- identificador del informe de la prueba (sin datos personales)
  creado_en timestamptz not null default now()
);
create table formacion_personal (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references perfil,
  tema text not null check (tema in ('proteccion_datos','proteccion_menores','seguridad_basica')),
  version int not null default 1, fecha date not null default current_date,
  registrado_por uuid not null, creado_en timestamptz not null default now()
);
alter table revision_accesos enable row level security;
alter table prueba_restauracion enable row level security;
alter table formacion_personal enable row level security;
revoke all on revision_accesos, prueba_restauracion, formacion_personal from authenticated;
grant select on revision_accesos, prueba_restauracion, formacion_personal to authenticated;       -- alta solo por funciones
create policy revacc_ver on revision_accesos for select using (es_admin() or es_auditor());
create policy pruebares_ver on prueba_restauracion for select using (es_admin() or es_auditor());
create policy formacion_ver on formacion_personal for select using (usuario_id = auth.uid() or es_admin() or es_auditor());

create function registrar_revision_accesos(p_desde date, p_hasta date, p_resultado text, p_incidencias int default 0) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  insert into revision_accesos (revisado_por, desde, hasta, resultado, incidencias) values (auth.uid(), p_desde, p_hasta, p_resultado, p_incidencias);
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'REVISAR', 'acceso', p_desde::text || '/' || p_hasta::text, jsonb_build_object('resultado', p_resultado));
end $$;
create function registrar_prueba_restauracion(p_resultado text, p_referencia text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  insert into prueba_restauracion (realizada_por, resultado, referencia) values (auth.uid(), p_resultado, p_referencia);
end $$;
create function registrar_formacion(uid uuid, p_tema text, p_version int default 1) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  insert into formacion_personal (usuario_id, tema, version, registrado_por) values (uid, p_tema, p_version, auth.uid());
end $$;

-- Panel de alertas operativas (admin o auditor). Los plazos (35 / 100 / 365 días, 7 días) son técnicos y ajustables, no legales.
create function alertas_operativas() returns table (codigo text, gravedad text, valor int, mensaje text)
language plpgsql stable security definer set search_path = public as $$
declare vig uuid := documento_vigente('compromiso_personal'); v int;
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  if not exists (select 1 from perfil where es_auditor and activo) then
    return query select 'sin_auditor', 'alta', 0, 'No hay ningún auditor activo designado'; end if;
  if not exists (select 1 from revision_accesos where creado_en > now() - interval '35 days') then
    return query select 'revision_accesos_vencida', 'alta', 0, 'Sin revisión del registro de accesos en los últimos 35 días'; end if;
  if not exists (select 1 from prueba_restauracion where resultado = 'correcta' and creado_en > now() - interval '100 days') then
    return query select 'prueba_restauracion_vencida', 'media', 0, 'Sin prueba de restauración correcta en los últimos 100 días'; end if;
  if vig is not null then
    select count(*) into v from perfil p where p.activo and exists (select 1 from miembro m where m.usuario_id = p.id)
       and not exists (select 1 from aceptacion_documento a where a.usuario_id = p.id and a.documento_id = vig);
    if v > 0 then return query select 'compromiso_sin_aceptar', 'media', v, 'Personal activo que no ha aceptado el compromiso vigente'; end if;
  end if;
  select count(*) into v from consentimiento where resultado = 'otorgado' and verificado_por is null and creado_en < now() - interval '7 days';
  if v > 0 then return query select 'consentimientos_sin_verificar', 'media', v, 'Consentimientos otorgados sin verificar desde hace más de 7 días'; end if;
  select count(*) into v from perfil p where p.activo and exists (select 1 from miembro m where m.usuario_id = p.id)
     and not exists (select 1 from formacion_personal f where f.usuario_id = p.id and f.tema = 'proteccion_datos' and f.fecha > current_date - 365);
  if v > 0 then return query select 'formacion_vencida', 'media', v, 'Personal activo sin formación en protección de datos en los últimos 365 días'; end if;
  if not entorno_sintetico() and not datos_reales_activos() then
    return query select 'entorno_sin_activar', 'info', 0, 'Entorno no declarado: la plataforma está cerrada para el personal'; end if;
end $$;

revoke execute on function mfa_ok, mfa_todos, limite_lecturas_hora, _control_volumen, registrar_revision_accesos, registrar_prueba_restauracion,
  registrar_formacion, alertas_operativas, admin_fijar_configuracion, ver_jugador, listar_jugadores, leer_evaluaciones from public, anon;
revoke execute on function _control_volumen from authenticated;
grant execute on function mfa_ok, mfa_todos, limite_lecturas_hora, registrar_revision_accesos, registrar_prueba_restauracion,
  registrar_formacion, alertas_operativas, admin_fijar_configuracion, ver_jugador, listar_jugadores, leer_evaluaciones to authenticated;


-- =====================================================================
-- 09_secciones_futbol_sala.sql
-- =====================================================================
-- FíoGal · secciones de fútbol sala: partidos y estadísticas, rivales y scouting, informes, ABP (catálogo vacío para el grupo de trabajo),
-- porteros e importación de calendarios · v0.9. Probado en local (PGlite); NO en Supabase real.
-- Principios: los datos sobre menores se leen solo por funciones que dejan registro; todo pasa por la puerta del compromiso y la MFA;
-- el texto libre tiene límites y bloqueo de términos de salud; no se guardan datos personales de jugadores RIVALES (también son menores).

-- ============ Permisos nuevos y ámbitos de registro ============
create or replace function catalogo_permisos() returns text[] language sql immutable as
  $$ select array['jugadores:editar','evaluar','evaluar:ver','calendario:editar','convocar','sesiones:editar','partidos:editar','informes:editar','abp:editar','mdj:editar'] $$;
alter table acceso drop constraint acceso_ambito_check;
alter table acceso add constraint acceso_ambito_check check (ambito in ('ficha','evaluaciones','exportacion','consulta_registro','listado','estadisticas','informes'));

-- El freno de lecturas y las alertas pasan a contar también estadísticas e informes.
create or replace function _control_volumen(p_n int, jid uuid default null, p_ambito text default null) returns void language plpgsql security definer set search_path = public as $$
declare usado int;
begin
  if jid is not null and exists (select 1 from acceso where usuario_id = auth.uid() and jugador_id = jid and ambito = p_ambito and en > now() - interval '15 minutes') then return; end if;
  select coalesce(sum(case when ambito = 'listado' then n else 1 end), 0) into usado
    from acceso where usuario_id = auth.uid() and en > now() - interval '1 hour' and ambito in ('ficha','evaluaciones','listado','estadisticas','informes');
  if usado + p_n > limite_lecturas_hora() then raise exception 'límite de lecturas por hora alcanzado'; end if;
end $$;
revoke execute on function _control_volumen from public, anon, authenticated;
create or replace function anomalias_acceso(p_horas int default 24, p_umbral int default 50)
returns table (usuario_id uuid, usuario text, jugadores_distintos bigint, listado_maximo int)
language plpgsql security definer set search_path = public as $$
begin
  if not (es_admin() or es_auditor()) then raise exception 'solo administración o auditoría'; end if;
  if not compromiso_ok() then raise exception 'compromiso del personal no aceptado'; end if;
  perform _log_acceso(null, 'consulta_registro');
  return query
    select a.usuario_id, p.nombre, count(distinct a.jugador_id), max(a.n)
      from acceso a left join perfil p on p.id = a.usuario_id
     where a.en > now() - make_interval(hours => p_horas) and a.ambito in ('ficha','evaluaciones','exportacion','listado','estadisticas','informes')
     group by a.usuario_id, p.nombre
    having count(distinct a.jugador_id) >= p_umbral or coalesce(max(a.n), 0) >= p_umbral
     order by 3 desc;
end $$;
grant execute on function anomalias_acceso to authenticated;
revoke execute on function anomalias_acceso from public, anon;

-- ============ Ayudas ============
-- Personal (con un permiso concreto o seleccionador de alguna selección) que ha pasado la puerta del compromiso/MFA.
create function personal_con(perm text) returns boolean language sql stable security definer set search_path = public as $$
  select acceso_datos_menores() and exists (select 1 from miembro m join perfil p on p.id = m.usuario_id
    where m.usuario_id = auth.uid() and p.activo and (perm is null or perm = any(m.permisos) or perm = any(permisos_base_rol(m.rol_tecnico)))) $$;
create function es_personal() returns boolean language sql stable security definer set search_path = public as
  $$ select ve_global() or personal_con(null) $$;
-- Dorsales y números de jugadores rivales (menores): se rechazan en el texto de scouting. Heurística, no garantía.
create function texto_con_dorsal(t text) returns boolean language sql immutable as $$
  select coalesce(translate(lower(t), 'áéíóú', 'aeiou') ~ '(#\s*[0-9]{1,2}|\m(dorsal|dorsales|numero|nro)\s*[0-9]{1,2}\M)', false) $$;

-- ============ 1. Rivales y scouting (solo información COLECTIVA) ============
create table rival (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 2 and 80) unique,
  creado_por uuid references perfil default auth.uid(), creado_en timestamptz not null default now()
);

-- ============ 2. Partidos y estadísticas ============
create table partido (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid references evento, seleccion_id text not null references seleccion, temporada_id text not null references temporada,
  rival_id uuid references rival, competicion text check (length(competicion) <= 80), fecha date not null, local boolean,
  estado text not null default 'programado' check (estado in ('programado','jugado','suspendido')),
  goles_favor int check (goles_favor >= 0), goles_contra int check (goles_contra >= 0),
  resumen text check (length(resumen) <= 600),
  creado_por uuid references perfil default auth.uid(), creado_en timestamptz not null default now(),
  check (estado = 'jugado' or (goles_favor is null and goles_contra is null))
);
create table partido_jugador (
  partido_id uuid not null references partido on delete cascade, jugador_id uuid not null references jugador,
  titular boolean not null default false, minutos int check (minutos between 0 and 60),
  goles int not null default 0 check (goles >= 0), asistencias int not null default 0 check (asistencias >= 0),
  faltas int not null default 0 check (faltas >= 0), amarillas int not null default 0 check (amarillas >= 0), rojas int not null default 0 check (rojas >= 0),
  primary key (partido_id, jugador_id)
);
create table scouting_rival (
  id uuid primary key default gen_random_uuid(),
  rival_id uuid not null references rival, seleccion_id text not null references seleccion, partido_id uuid references partido,
  fecha date not null default current_date,
  sistema text check (sistema in ('2-2','3-1','4-0','otro')), defensa text check (defensa in ('individual','zonal','mixta','alternativa')),
  usa_portero_jugador boolean,
  abp_observadas text check (length(abp_observadas) <= 600), fortalezas text check (length(fortalezas) <= 500), debilidades text check (length(debilidades) <= 500),
  creado_por uuid references perfil default auth.uid(), creado_en timestamptz not null default now()
);

-- ============ 3. Informes ============
create table informe (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('individual','colectivo','partido','temporada')),
  seleccion_id text not null references seleccion, temporada_id text not null references temporada,
  jugador_id uuid references jugador, partido_id uuid references partido,
  titulo text not null default 'Informe' check (length(trim(titulo)) between 3 and 120),
  periodo_desde date, periodo_hasta date,
  secciones jsonb not null default '[]' check (jsonb_typeof(secciones) = 'array' and length(secciones::text) <= 20000),
  estado text not null default 'borrador' check (estado in ('borrador','cerrado')),
  autor_id uuid not null references perfil default auth.uid(), creado_en timestamptz not null default now(), cerrado_en timestamptz,
  check ((tipo = 'individual') = (jugador_id is not null)), check ((tipo = 'partido') = (partido_id is not null)),
  check (periodo_hasta is null or periodo_desde is null or periodo_hasta >= periodo_desde)
);

-- ============ 4. ABP: catálogo PREPARADO y vacío; el grupo de trabajo decide qué jugadas se incorporan ============
-- No se carga ninguna jugada. Las familias y los campos salen de 03_Modelo_ABP.md (v0.2, Nacional A/B): situaciones con lectura de la
-- defensa y funciones que ROTAN (sin especializar roles pronto). Flujo: propuesta (cualquiera con 'abp:editar') → decisión del grupo
-- (aprobada / retirada) registrada por coordinación o administración con la referencia al acta.
create table abp_jugada (
  id uuid primary key default gen_random_uuid(),
  familia text not null check (familia in ('saque_banda','esquina','falta','saque_centro','saque_porteria','portero_jugador','defensa_abp')),
  nombre text not null check (length(trim(nombre)) between 3 and 80),
  descripcion text check (length(descripcion) <= 1000),
  objetivo text check (objetivo in ('conservar','progresar','finalizar')),
  lectura_defensa text[] not null default '{}' check (lectura_defensa <@ array['individual','zonal','mixta','alternativa']),
  selecciones text[] not null default '{}' check (selecciones <@ array['sub10','sub12','sub14','sub16','sub19','sub10f','sub12f','sub14f','sub16f','sub19f']),   -- las categorías femeninas son las mismas (sufijo f)
  nivel text check (nivel in ('N1','N2','N3','N4','N5','N6')),
  funciones jsonb not null default '[]' check (jsonb_typeof(funciones) = 'array' and jsonb_array_length(funciones) <= 8 and length(funciones::text) <= 3000),
  video_url text check (video_url is null or (length(video_url) <= 2048 and video_url ~* '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?(/[^[:space:]<>"''\\]*)?$')),
  video_sin_menores boolean not null default false,   -- quien lo añade confirma que NO aparecen menores identificables (o que hay consentimiento de imagen)
  variantes text check (length(variantes) <= 600), errores_previstos text check (length(errores_previstos) <= 600), correcciones text check (length(correcciones) <= 600),
  estado text not null default 'propuesta' check (estado in ('propuesta','aprobada','retirada')),
  propuesta_por uuid references perfil default auth.uid(), propuesta_en timestamptz not null default now(),
  decidida_por uuid references perfil, decidida_en timestamptz, acta_ref text check (length(acta_ref) <= 120),
  sustituye_a uuid references abp_jugada,
  check (video_url is null or video_sin_menores),
  check (estado = 'propuesta' or (decidida_por is not null and decidida_en is not null and coalesce(trim(acta_ref), '') <> ''))
);

-- ============ 5. Importación de calendarios ============
create table importacion_calendario (
  id uuid primary key default gen_random_uuid(),
  seleccion_id text not null references seleccion, fuente text not null check (length(fuente) between 3 and 120),
  recibidos int not null, creados int not null, duplicados int not null,
  creado_por uuid references perfil default auth.uid(), creado_en timestamptz not null default now()
);

-- ============ Reglas de contenido (triggers) ============
create function partido_sin_salud() returns trigger language plpgsql as $$
begin if texto_sensible(new.resumen) then raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if; return new; end $$;
create trigger partido_texto_sensible before insert or update on partido for each row execute function partido_sin_salud();

create function scouting_reglas() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.abp_observadas) or texto_sensible(new.fortalezas) or texto_sensible(new.debilidades) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  if texto_con_dorsal(new.abp_observadas) or texto_con_dorsal(new.fortalezas) or texto_con_dorsal(new.debilidades) then
    raise exception 'no se registran dorsales ni números de jugadores rivales (son menores): describe al equipo, no a las personas'; end if;
  return new;
end $$;
create trigger scouting_texto_sensible before insert or update on scouting_rival for each row execute function scouting_reglas();

-- Informe: título automático si es individual (evita nombres en el título); secciones con forma y sin salud; cerrado = inmutable.
create function informe_reglas() returns trigger language plpgsql as $$
declare s jsonb;
begin
  if tg_op = 'UPDATE' and old.estado = 'cerrado' then raise exception 'un informe cerrado no se modifica'; end if;
  if new.tipo = 'individual' then new.titulo := 'Informe individual ' || new.temporada_id; end if;
  for s in select * from jsonb_array_elements(new.secciones) loop
    if jsonb_typeof(s) <> 'object' or coalesce(length(s ->> 'titulo'), 0) not between 1 and 80 or coalesce(length(s ->> 'texto'), 0) > 1500 then
      raise exception 'cada sección debe tener título (1–80 caracteres) y texto (hasta 1500)'; end if;
  end loop;
  if texto_sensible(new.titulo) or texto_sensible(new.secciones::text) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  return new;
end $$;
create trigger informe_texto_sensible before insert or update on informe for each row execute function informe_reglas();
create function informe_no_borrar_cerrado() returns trigger language plpgsql as $$
begin if old.estado = 'cerrado' then raise exception 'un informe cerrado no se borra'; end if; return old; end $$;
create trigger informe_borrado before delete on informe for each row execute function informe_no_borrar_cerrado();

-- Dominio de un enlace de vídeo: solo los autorizados por administración (lista vacía = ninguno)
create function url_dominio_ok(p_url text) returns boolean language sql stable security definer set search_path = public as
  $$ select p_url is null or exists (select 1 from dominio_permitido d where lower(substring(p_url from '^https://([^/:?#]+)')) = d.dominio or lower(substring(p_url from '^https://([^/:?#]+)')) like '%.' || d.dominio) $$;
create function abp_reglas() returns trigger language plpgsql as $$
begin
  if new.video_url is not null and not url_dominio_ok(new.video_url) then raise exception 'dominio no autorizado para enlaces de vídeo'; end if;
  if texto_sensible(new.descripcion) or texto_sensible(new.variantes) or texto_sensible(new.errores_previstos) or texto_sensible(new.correcciones) or texto_sensible(new.funciones::text) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  if tg_op = 'UPDATE' and old.estado <> 'propuesta' and (new.familia, new.nombre, new.descripcion, new.objetivo, new.lectura_defensa, new.selecciones, new.nivel, new.funciones, new.video_url, new.variantes, new.errores_previstos, new.correcciones)
       is distinct from (old.familia, old.nombre, old.descripcion, old.objetivo, old.lectura_defensa, old.selecciones, old.nivel, old.funciones, old.video_url, old.variantes, old.errores_previstos, old.correcciones) then
    raise exception 'una jugada decidida no se edita: propón una nueva versión (sustituye_a)'; end if;
  return new;
end $$;
create trigger abp_texto_sensible before insert or update on abp_jugada for each row execute function abp_reglas();

-- ============ Privilegios y RLS ============
alter table rival enable row level security; alter table partido enable row level security; alter table partido_jugador enable row level security;
alter table scouting_rival enable row level security; alter table informe enable row level security; alter table abp_jugada enable row level security;
alter table importacion_calendario enable row level security;

-- Rivales y scouting (colectivo)
create policy rival_ver on rival for select using (es_personal());
create policy rival_alta on rival for insert with check (personal_con('partidos:editar'));
create policy scout_ver on scouting_rival for select using (ve_seleccion(seleccion_id));
create policy scout_edit on scouting_rival for all using (en_seleccion(seleccion_id, 'partidos:editar')) with check (en_seleccion(seleccion_id, 'partidos:editar') and creado_por = auth.uid());
revoke delete on rival, scouting_rival from authenticated;

-- Partidos (datos del equipo) y estadísticas (datos del menor: lectura solo por función)
create policy partido_ver on partido for select using (ve_seleccion(seleccion_id));
create policy partido_edit on partido for all using (en_seleccion(seleccion_id, 'partidos:editar')) with check (en_seleccion(seleccion_id, 'partidos:editar'));
create policy pj_edit on partido_jugador for all
  using (exists (select 1 from partido p where p.id = partido_id and en_seleccion(p.seleccion_id, 'partidos:editar')))
  with check (exists (select 1 from partido p where p.id = partido_id and en_seleccion(p.seleccion_id, 'partidos:editar')) and puede_ver_jugador(jugador_id));
revoke select on partido_jugador from authenticated;
grant select (partido_id, jugador_id) on partido_jugador to authenticated;       -- las estadísticas solo salen por leer_estadisticas_jugador()
revoke delete on partido from authenticated;

-- Informes: metadatos por consulta directa (sin jugador ni contenido); contenido solo por función con registro
create function informe_visible(i informe) returns boolean language sql stable security definer set search_path = public as $$
  select acceso_datos_menores() and (
    i.autor_id = auth.uid()
    or (i.tipo = 'individual' and en_seleccion(i.seleccion_id, 'informes:editar') and puede_ver_jugador(i.jugador_id))
    or (i.tipo <> 'individual' and ve_seleccion(i.seleccion_id))) $$;
create policy informe_ver on informe for select using (informe_visible(informe));
create policy informe_alta on informe for insert with check (
  en_seleccion(seleccion_id, 'informes:editar') and autor_id = auth.uid() and estado = 'borrador' and (jugador_id is null or puede_ver_jugador(jugador_id)));
create policy informe_edit on informe for update using (autor_id = auth.uid() and estado = 'borrador') with check (autor_id = auth.uid() and estado = 'borrador');
create policy informe_borra on informe for delete using (autor_id = auth.uid() and estado = 'borrador');
revoke select, insert, update on informe from authenticated;
grant select (id, tipo, seleccion_id, temporada_id, partido_id, titulo, periodo_desde, periodo_hasta, estado, autor_id, creado_en, cerrado_en) on informe to authenticated;
grant insert (tipo, seleccion_id, temporada_id, jugador_id, partido_id, titulo, periodo_desde, periodo_hasta, secciones) on informe to authenticated;
grant update (titulo, periodo_desde, periodo_hasta, secciones) on informe to authenticated;
grant delete on informe to authenticated;

-- ABP
create policy abp_ver on abp_jugada for select using (es_personal());
create policy abp_alta on abp_jugada for insert with check (personal_con('abp:editar') and propuesta_por = auth.uid() and estado = 'propuesta');
create policy abp_edit on abp_jugada for update using (propuesta_por = auth.uid() and estado = 'propuesta') with check (propuesta_por = auth.uid() and estado = 'propuesta');
revoke insert, update, delete on abp_jugada from authenticated;
grant insert (familia, nombre, descripcion, objetivo, lectura_defensa, selecciones, nivel, funciones, video_url, video_sin_menores, variantes, errores_previstos, correcciones, sustituye_a) on abp_jugada to authenticated;
grant update (nombre, descripcion, objetivo, lectura_defensa, selecciones, nivel, funciones, video_url, video_sin_menores, variantes, errores_previstos, correcciones) on abp_jugada to authenticated;

-- Importaciones: solo lectura para quien edita el calendario; el alta es por función
create policy imp_ver on importacion_calendario for select using (en_seleccion(seleccion_id, 'calendario:editar') or es_admin());
revoke insert, update, delete on importacion_calendario from authenticated;

-- ============ Funciones ============
-- Estadísticas de un jugador (datos de un menor: puerta, freno y registro)
create function leer_estadisticas_jugador(jid uuid)
returns table (partido_id uuid, fecha date, rival text, competicion text, seleccion_id text, titular boolean, minutos int, goles int, asistencias int,
               faltas int, amarillas int, rojas int)
language plpgsql security definer set search_path = public as $$
begin
  if not puede_ver_jugador(jid) then return; end if;
  perform _control_volumen(1, jid, 'estadisticas');
  return query select p.id, p.fecha, r.nombre, p.competicion, p.seleccion_id, pj.titular, pj.minutos, pj.goles, pj.asistencias, pj.faltas, pj.amarillas, pj.rojas
                 from partido_jugador pj join partido p on p.id = pj.partido_id left join rival r on r.id = p.rival_id
                where pj.jugador_id = jid and ve_seleccion(p.seleccion_id) order by p.fecha desc;
  if found then perform _log_acceso(jid, 'estadisticas'); end if;
end $$;

-- Comparativa de jugadores de una selección, disponible en todas las categorías (decisión del usuario, 03-11-2026: el rendimiento exige comparar).
-- Solo ids: los nombres salen de listar_jugadores(); cada consulta queda registrada.
create function estadisticas_seleccion(p_sel text)
returns table (jugador_id uuid, partidos bigint, minutos bigint, goles bigint, asistencias bigint, faltas bigint)
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not ve_seleccion(p_sel) then return; end if;
  select count(distinct pj.jugador_id) into n from partido_jugador pj join partido p on p.id = pj.partido_id where p.seleccion_id = p_sel and puede_ver_jugador(pj.jugador_id);
  if n = 0 then return; end if;
  perform _control_volumen(n);
  return query select pj.jugador_id, count(*), coalesce(sum(pj.minutos), 0), coalesce(sum(pj.goles), 0), coalesce(sum(pj.asistencias), 0), coalesce(sum(pj.faltas), 0)
                 from partido_jugador pj join partido p on p.id = pj.partido_id
                where p.seleccion_id = p_sel and puede_ver_jugador(pj.jugador_id) group by pj.jugador_id order by 4 desc;
  perform _log_listado(n);
end $$;

-- Resultados del equipo (sin datos personales; disponible en todas las categorías)
create function estadisticas_equipo(p_sel text)
returns table (jugados bigint, ganados bigint, empatados bigint, perdidos bigint, goles_favor bigint, goles_contra bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not ve_seleccion(p_sel) then return; end if;
  return query select count(*), count(*) filter (where p.goles_favor > p.goles_contra), count(*) filter (where p.goles_favor = p.goles_contra),
                      count(*) filter (where p.goles_favor < p.goles_contra), coalesce(sum(p.goles_favor), 0), coalesce(sum(p.goles_contra), 0)
                 from partido p where p.seleccion_id = p_sel and p.estado = 'jugado';
end $$;

-- Informes: contenido solo por función (registra si es individual)
create function leer_informe(iid uuid) returns setof informe language plpgsql security definer set search_path = public as $$
declare i informe;
begin
  select * into i from informe where id = iid;
  if not found or not informe_visible(i) then return; end if;
  if i.jugador_id is not null then perform _control_volumen(1, i.jugador_id, 'informes'); end if;
  return next i;
  if i.jugador_id is not null then perform _log_acceso(i.jugador_id, 'informes'); end if;
end $$;
create function leer_informes_jugador(jid uuid) returns setof informe language plpgsql security definer set search_path = public as $$
begin
  if not puede_ver_jugador(jid) then return; end if;
  perform _control_volumen(1, jid, 'informes');
  return query select i.* from informe i where i.jugador_id = jid and informe_visible(i) order by i.creado_en desc;
  if found then perform _log_acceso(jid, 'informes'); end if;
end $$;
create function cerrar_informe(iid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from informe where id = iid and autor_id = auth.uid() and estado = 'borrador') or not acceso_datos_menores() then
    raise exception 'solo el autor puede cerrar un informe en borrador'; end if;
  update informe set estado = 'cerrado', cerrado_en = now() where id = iid;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'CERRAR', 'informe', iid::text, '{}');
end $$;

-- ABP: decisión del grupo de trabajo de ABP (la registra un miembro del grupo, con referencia al acta)
create function decidir_abp(jid uuid, p_estado text, p_acta_ref text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_grupo('abp') then raise exception 'la decisión la registra el grupo de trabajo de ABP'; end if;
  if p_estado not in ('aprobada','retirada') then raise exception 'estado no válido: aprobada o retirada'; end if;
  if coalesce(trim(p_acta_ref), '') = '' then raise exception 'indica la referencia al acta del grupo de trabajo'; end if;
  if p_estado = 'aprobada' and not exists (select 1 from abp_jugada where id = jid and estado = 'propuesta') then raise exception 'solo se aprueba una propuesta'; end if;
  if p_estado = 'retirada' and not exists (select 1 from abp_jugada where id = jid and estado in ('propuesta','aprobada')) then raise exception 'la jugada no existe o ya está retirada'; end if;
  update abp_jugada set estado = p_estado, decidida_por = auth.uid(), decidida_en = now(), acta_ref = p_acta_ref where id = jid;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'DECIDIR', 'abp_jugada', jid::text, jsonb_build_object('estado', p_estado, 'acta', p_acta_ref));
end $$;

-- Importar eventos (calendario oficial en JSON; la lectura de .ics/.csv la hace la aplicación). Todo o nada; entran sin confirmar.
create function importar_eventos(p_sel text, p_fuente text, p_eventos jsonb) returns table (creados int, duplicados int)
language plpgsql security definer set search_path = public as $$
declare e jsonb; i int := 0; c int := 0; d int := 0; v_ini timestamptz; v_fin timestamptz; v_tipo text; v_titulo text;
begin
  if not (es_admin() or en_seleccion(p_sel, 'calendario:editar')) then raise exception 'sin permiso para editar el calendario de esta selección'; end if;
  if jsonb_typeof(p_eventos) <> 'array' then raise exception 'se esperaba una lista de eventos'; end if;
  if jsonb_array_length(p_eventos) > 500 then raise exception 'máximo 500 eventos por importación'; end if;
  if p_fuente is null or length(p_fuente) not between 3 and 120 then raise exception 'indica la fuente (3–120 caracteres)'; end if;
  for e in select * from jsonb_array_elements(p_eventos) loop
    i := i + 1;
    v_titulo := e ->> 'titulo'; v_tipo := coalesce(e ->> 'tipo', 'otro');
    if v_titulo is null or length(trim(v_titulo)) not between 3 and 120 then raise exception 'evento %: título de 3 a 120 caracteres', i; end if;
    if texto_sensible(v_titulo) or texto_sensible(e ->> 'lugar') then raise exception 'evento %: el texto parece contener datos de salud o similares', i; end if;
    if v_tipo not in ('concentracion','entrenamiento','partido','campeonato','viaje','reunion','entrega','otro') then raise exception 'evento %: tipo no válido', i; end if;
    if length(coalesce(e ->> 'lugar', '')) > 120 then raise exception 'evento %: lugar de hasta 120 caracteres', i; end if;
    begin v_ini := (e ->> 'inicio')::timestamptz; v_fin := (e ->> 'fin')::timestamptz;
    exception when others then raise exception 'evento %: fecha u hora no válida', i; end;
    if v_ini is null then raise exception 'evento %: falta la fecha de inicio', i; end if;
    if v_fin is not null and v_fin < v_ini then raise exception 'evento %: el fin es anterior al inicio', i; end if;
    if exists (select 1 from evento v where v.seleccion_id = p_sel and v.titulo = v_titulo and v.inicio = v_ini) then d := d + 1;
    else insert into evento (seleccion_id, tipo, titulo, inicio, fin, lugar, confirmado) values (p_sel, v_tipo, v_titulo, v_ini, v_fin, e ->> 'lugar', false); c := c + 1; end if;
  end loop;
  insert into importacion_calendario (seleccion_id, fuente, recibidos, creados, duplicados) values (p_sel, p_fuente, i, c, d);
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'IMPORTAR', 'evento', p_sel, jsonb_build_object('fuente', p_fuente, 'creados', c));
  return query select c, d;
end $$;

revoke execute on function url_dominio_ok, personal_con, es_personal, texto_con_dorsal, informe_visible, leer_estadisticas_jugador, estadisticas_seleccion, estadisticas_equipo,
  leer_informe, leer_informes_jugador, cerrar_informe, decidir_abp, importar_eventos from public, anon;
grant execute on function url_dominio_ok, personal_con, es_personal, texto_con_dorsal, informe_visible, leer_estadisticas_jugador, estadisticas_seleccion, estadisticas_equipo,
  leer_informe, leer_informes_jugador, cerrar_informe, decidir_abp, importar_eventos to authenticated;


-- =====================================================================
-- 11_roles_mdj_plan_partido.sql
-- =====================================================================
-- FíoGal · roles técnicos, personal común, catálogo del Modelo de Juego (MDJ) y plan de partido · v0.11
-- Probado en local (PGlite); NO en Supabase real. Las ramas (masculina/femenina) están en la migración 01 (`seleccion.rama`, `perfil.ramas`).

-- ============ Roles técnicos ============
-- Cuerpo técnico: seleccionador y ayudante. Preparador físico: no hay uno por selección; se asigna uno COMÚN a todas (abajo).
-- `analista` y `colaborador` se mantienen como roles sin permisos propios (se les dan permisos sueltos en `miembro.permisos`).
alter table miembro add constraint rol_tecnico_valido check (rol_tecnico in ('seleccionador','ayudante','preparador_fisico','analista','colaborador'));

-- Personal común: se da de alta en TODAS las selecciones (también en las que se creen después).
create function admin_asignar_comun(uid uuid, p_rol text default 'preparador_fisico') returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if p_rol <> 'preparador_fisico' then raise exception 'rol común no válido'; end if;
  if not exists (select 1 from perfil where id = uid) then raise exception 'usuario inexistente'; end if;
  update perfil set rol_comun = p_rol where id = uid;
  insert into miembro (usuario_id, seleccion_id, rol_tecnico, permisos) select uid, s.id, p_rol, '{}' from seleccion s on conflict do nothing;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'ASIGNAR_COMUN', 'perfil', uid::text, jsonb_build_object('rol', p_rol));
end $$;
create function admin_quitar_comun(uid uuid) returns void language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  select rol_comun into r from perfil where id = uid;
  if r is null then return; end if;
  delete from miembro where usuario_id = uid and rol_tecnico = r;
  update perfil set rol_comun = null where id = uid;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'QUITAR_COMUN', 'perfil', uid::text, jsonb_build_object('rol', r));
end $$;
create function seleccion_nueva_personal_comun() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into miembro (usuario_id, seleccion_id, rol_tecnico, permisos) select p.id, new.id, p.rol_comun, '{}' from perfil p where p.rol_comun is not null on conflict do nothing;
  return new;
end $$;
create trigger seleccion_comun after insert on seleccion for each row execute function seleccion_nueva_personal_comun();

-- ============ Catálogo de opciones del Modelo de Juego y decisiones de cada selección ============
-- La plataforma ofrece un catálogo de POSIBILIDADES (semilla `12_semilla_catalogo_mdj.sql`, con fuente y «pendiente de validación»).
-- Los grupos de trabajo pueden crear opciones propias y cada selección registra qué adopta, estudia o descarta.
create table mdj_opcion (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique default ('GRP.' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  categoria text not null check (categoria in ('proceso','momento','individual','grupal2_of','grupal3_of','grupal2_df','grupal3_df','sistema','defensa','transicion','especial','referencia')),
  grupo text check (length(grupo) <= 80),
  titulo text not null check (length(trim(titulo)) between 3 and 120),
  descripcion text check (length(descripcion) <= 600),
  fuente text not null check (length(trim(fuente)) between 3 and 300),
  origen text not null default 'grupo' check (origen in ('catalogo','grupo')),
  estado text not null default 'pendiente_validacion' check (estado in ('pendiente_validacion','validada','retirada')),
  autor_id uuid references perfil default auth.uid(), creado_en timestamptz not null default now(),
  validada_por uuid references perfil, validada_en timestamptz, acta_ref text check (length(acta_ref) <= 120),
  check (estado = 'pendiente_validacion' or (validada_por is not null and validada_en is not null and coalesce(trim(acta_ref), '') <> ''))
);
create table mdj_seleccion (
  id uuid primary key default gen_random_uuid(),
  seleccion_id text not null references seleccion, temporada_id text not null references temporada,
  opcion_id uuid not null references mdj_opcion,
  decision text not null check (decision in ('adoptada','en_estudio','descartada')),
  nota text check (length(nota) <= 600),                               -- cómo se concreta en esta selección
  decidido_por uuid references perfil default auth.uid(), decidido_en timestamptz not null default now(),
  unique (seleccion_id, temporada_id, opcion_id)
);

-- ============ Plan de partido ============
-- Plantilla de secciones propuesta por el desarrollador; el cuerpo técnico la adapta. Sin nombres de jugadores: los quintetos
-- se describen por funciones (p. ej. «portero + cierre + 2 alas + pívot»). Las jugadas de ABP elegidas deben estar APROBADAS.
create table plan_partido (
  id uuid primary key default gen_random_uuid(),
  partido_id uuid not null unique references partido on delete cascade,
  seleccion_id text not null references seleccion,
  secciones jsonb not null default '{}' check (jsonb_typeof(secciones) = 'object' and length(secciones::text) <= 30000),
  opciones_mdj uuid[] not null default '{}', abp_ids uuid[] not null default '{}',
  estado text not null default 'borrador' check (estado in ('borrador','cerrado')),
  autor_id uuid not null references perfil default auth.uid(), creado_en timestamptz not null default now(), cerrado_en timestamptz
);
create function plan_claves() returns text[] language sql immutable as
  $$ select array['contexto','rival','objetivos','ataque','defensa','transiciones','abp','situaciones_especiales','quintetos','tiempos_y_faltas','ajustes','mensajes','post'] $$;

-- ============ Reglas de contenido ============
create function mdj_opcion_reglas() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.titulo) or texto_sensible(new.descripcion) or texto_sensible(new.grupo) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  if tg_op = 'UPDATE' and old.origen = 'catalogo' and (new.categoria, new.grupo, new.titulo, new.descripcion, new.fuente, new.codigo)
       is distinct from (old.categoria, old.grupo, old.titulo, old.descripcion, old.fuente, old.codigo) then
    raise exception 'las opciones del catálogo no se editan: crea una opción propia del grupo'; end if;
  if tg_op = 'UPDATE' and old.estado <> 'pendiente_validacion' and (new.categoria, new.grupo, new.titulo, new.descripcion, new.fuente)
       is distinct from (old.categoria, old.grupo, old.titulo, old.descripcion, old.fuente) then
    raise exception 'una opción ya validada no se edita: crea una nueva'; end if;
  return new;
end $$;
create trigger mdj_opcion_texto before insert or update on mdj_opcion for each row execute function mdj_opcion_reglas();
create function mdj_seleccion_reglas() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.nota) then raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  return new;
end $$;
create trigger mdj_seleccion_texto before insert or update on mdj_seleccion for each row execute function mdj_seleccion_reglas();

create function plan_reglas() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; v jsonb; mal uuid;
begin
  if tg_op = 'UPDATE' and old.estado = 'cerrado' then raise exception 'un plan de partido cerrado no se modifica'; end if;
  if not exists (select 1 from partido p where p.id = new.partido_id and p.seleccion_id = new.seleccion_id) then raise exception 'el partido no pertenece a esa selección'; end if;
  for k, v in select * from jsonb_each(new.secciones) loop
    if k <> all (plan_claves()) then raise exception 'sección no válida: % (válidas: %)', k, array_to_string(plan_claves(), ', '); end if;
    if jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 1500 then raise exception 'la sección % debe ser un texto de hasta 1500 caracteres', k; end if;
  end loop;
  if texto_sensible(new.secciones::text) then raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  select x into mal from unnest(new.opciones_mdj) x where not exists (select 1 from mdj_opcion o where o.id = x) limit 1;
  if mal is not null then raise exception 'opción de modelo de juego inexistente'; end if;
  select x into mal from unnest(new.abp_ids) x where not exists (select 1 from abp_jugada a where a.id = x and a.estado = 'aprobada') limit 1;
  if mal is not null then raise exception 'solo se pueden elegir jugadas de ABP aprobadas'; end if;
  return new;
end $$;
create trigger plan_partido_reglas before insert or update on plan_partido for each row execute function plan_reglas();
create function plan_no_borrar_cerrado() returns trigger language plpgsql as $$
begin if old.estado = 'cerrado' then raise exception 'un plan de partido cerrado no se borra'; end if; return old; end $$;
create trigger plan_partido_borrado before delete on plan_partido for each row execute function plan_no_borrar_cerrado();

-- ============ Privilegios y RLS ============
alter table mdj_opcion enable row level security; alter table mdj_seleccion enable row level security; alter table plan_partido enable row level security;
create policy mdj_op_ver on mdj_opcion for select using (es_personal());
create policy mdj_op_alta on mdj_opcion for insert with check (personal_con('mdj:editar') and autor_id = auth.uid() and origen = 'grupo' and estado = 'pendiente_validacion');
create policy mdj_op_edit on mdj_opcion for update using (autor_id = auth.uid() and origen = 'grupo' and estado = 'pendiente_validacion') with check (autor_id = auth.uid() and origen = 'grupo' and estado = 'pendiente_validacion');
revoke insert, update, delete on mdj_opcion from authenticated;
grant insert (categoria, grupo, titulo, descripcion, fuente) on mdj_opcion to authenticated;
grant update (grupo, titulo, descripcion, fuente) on mdj_opcion to authenticated;

create policy mdj_sel_ver on mdj_seleccion for select using (ve_seleccion(seleccion_id));
create policy mdj_sel_edit on mdj_seleccion for all using (en_seleccion(seleccion_id, 'mdj:editar'))
  with check (en_seleccion(seleccion_id, 'mdj:editar') and decidido_por = auth.uid());

create policy plan_ver on plan_partido for select using (ve_seleccion(seleccion_id));
create policy plan_alta on plan_partido for insert with check (en_seleccion(seleccion_id, 'partidos:editar') and autor_id = auth.uid() and estado = 'borrador');
create policy plan_edit on plan_partido for update using (autor_id = auth.uid() and estado = 'borrador') with check (autor_id = auth.uid() and estado = 'borrador');
create policy plan_borra on plan_partido for delete using (autor_id = auth.uid() and estado = 'borrador');
revoke insert, update on plan_partido from authenticated;
grant insert (partido_id, seleccion_id, secciones, opciones_mdj, abp_ids) on plan_partido to authenticated;
grant update (secciones, opciones_mdj, abp_ids) on plan_partido to authenticated;

-- ============ Funciones ============
-- Validación de una opción del catálogo o del grupo: coordinación o administración, con la referencia al acta.
create function validar_mdj(oid uuid, p_estado text, p_acta_ref text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_grupo('mdj') then raise exception 'la validación la registra el grupo de trabajo del modelo de juego'; end if;
  if p_estado not in ('validada','retirada') then raise exception 'estado no válido: validada o retirada'; end if;
  if coalesce(trim(p_acta_ref), '') = '' then raise exception 'indica la referencia al acta del grupo de trabajo'; end if;
  update mdj_opcion set estado = p_estado, validada_por = auth.uid(), validada_en = now(), acta_ref = p_acta_ref where id = oid;
  if not found then raise exception 'opción inexistente'; end if;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'VALIDAR', 'mdj_opcion', oid::text, jsonb_build_object('estado', p_estado, 'acta', p_acta_ref));
end $$;
create function cerrar_plan_partido(pid uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not acceso_datos_menores() or not exists (select 1 from plan_partido where id = pid and autor_id = auth.uid() and estado = 'borrador') then
    raise exception 'solo el autor puede cerrar un plan en borrador'; end if;
  update plan_partido set estado = 'cerrado', cerrado_en = now() where id = pid;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'CERRAR', 'plan_partido', pid::text, '{}');
end $$;

revoke execute on function admin_asignar_comun, admin_quitar_comun, validar_mdj, cerrar_plan_partido, plan_claves from public, anon;
grant execute on function admin_asignar_comun, admin_quitar_comun, validar_mdj, cerrar_plan_partido, plan_claves to authenticated;


-- =====================================================================
-- 13_grupos_de_trabajo.sql
-- =====================================================================
-- FíoGal · grupos de trabajo (v0.13). Probado en local (PGlite); NO en Supabase real.
-- El ABP y el Modelo de Juego los deciden los GRUPOS DE TRABAJO: sus miembros proponen, crean y registran la decisión (con la referencia al acta).
-- Administración solo gestiona quién forma cada grupo (queda en la auditoría); no decide el contenido. Un grupo vacío no puede decidir nada.
-- Los miembros de un grupo pueden ser personas que no estén en ninguna selección (expertos).

create table grupo_trabajo (
  usuario_id uuid not null references perfil,
  ambito text not null check (ambito in ('abp','mdj','metodologia')),
  desde timestamptz not null default now(), anadido_por uuid default auth.uid(),
  primary key (usuario_id, ambito)
);
alter table grupo_trabajo enable row level security;
revoke insert, update, delete on grupo_trabajo from authenticated;       -- el alta y la baja van por funciones de administración

create function es_grupo(p_ambito text) returns boolean language sql stable security definer set search_path = public as $$
  select acceso_datos_menores() and exists (select 1 from grupo_trabajo g join perfil p on p.id = g.usuario_id
    where g.usuario_id = auth.uid() and g.ambito = p_ambito and p.activo) $$;
create function en_algun_grupo() returns boolean language sql stable security definer set search_path = public as $$
  select acceso_datos_menores() and exists (select 1 from grupo_trabajo g join perfil p on p.id = g.usuario_id where g.usuario_id = auth.uid() and p.activo) $$;

-- Quien está en un grupo puede ver los catálogos aunque no pertenezca a ninguna selección.
create or replace function es_personal() returns boolean language sql stable security definer set search_path = public as
  $$ select ve_global() or personal_con(null) or en_algun_grupo() $$;

create policy grupo_ver on grupo_trabajo for select using (acceso_datos_menores() and (es_admin() or usuario_id = auth.uid() or es_personal()));

-- Proponer jugadas de ABP y crear opciones del modelo de juego: quien tiene el permiso en su selección O forma parte del grupo.
drop policy abp_alta on abp_jugada;
create policy abp_alta on abp_jugada for insert with check ((personal_con('abp:editar') or es_grupo('abp')) and propuesta_por = auth.uid() and estado = 'propuesta');
drop policy mdj_op_alta on mdj_opcion;
create policy mdj_op_alta on mdj_opcion for insert with check ((personal_con('mdj:editar') or es_grupo('mdj')) and autor_id = auth.uid() and origen = 'grupo' and estado = 'pendiente_validacion');

create function admin_grupo_alta(uid uuid, p_ambito text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  if not exists (select 1 from perfil where id = uid and activo) then raise exception 'usuario inexistente o inactivo'; end if;
  insert into grupo_trabajo (usuario_id, ambito) values (uid, p_ambito) on conflict do nothing;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'GRUPO_ALTA', 'grupo_trabajo', uid::text, jsonb_build_object('ambito', p_ambito));
end $$;
create function admin_grupo_baja(uid uuid, p_ambito text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_admin() then raise exception 'solo administración'; end if;
  delete from grupo_trabajo where usuario_id = uid and ambito = p_ambito;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'GRUPO_BAJA', 'grupo_trabajo', uid::text, jsonb_build_object('ambito', p_ambito));
end $$;

revoke execute on function es_grupo, en_algun_grupo, admin_grupo_alta, admin_grupo_baja from public, anon;
grant execute on function es_grupo, en_algun_grupo, admin_grupo_alta, admin_grupo_baja to authenticated;


-- =====================================================================
-- 14_grupos_crean_situaciones.sql
-- =====================================================================
-- FíoGal · el grupo de trabajo crea y decide en el servidor las situaciones de Metodología, Modelo de juego y ABP (v0.16). Probado en local (PGlite); NO en Supabase real.
-- ABP (abp_jugada) y Modelo de juego (mdj_opcion) ya se crean y deciden por grupo (migraciones 09, 11 y 13). Aquí se iguala la Metodología:
-- los contenidos metodológicos los propone y decide el grupo de trabajo de «metodologia», con la referencia al acta. Administración no decide.

alter table contenido_metodologico drop constraint contenido_metodologico_estado_check;
alter table contenido_metodologico add constraint contenido_metodologico_estado_check
  check (estado in ('comun','adaptacion','propuesta','pendiente_validacion','retirada'));
alter table contenido_metodologico
  add column acta_ref text check (length(acta_ref) <= 120),
  add column decidida_por uuid references perfil, add column decidida_en timestamptz,
  add column creado_en timestamptz not null default now();
alter table contenido_metodologico add constraint contenido_decision_con_acta
  check (estado in ('propuesta','pendiente_validacion') or estado = 'adaptacion' or (decidida_por is not null and decidida_en is not null and coalesce(trim(acta_ref), '') <> '') or autor_id is null);

drop policy cont_alta on contenido_metodologico;
create policy cont_alta on contenido_metodologico for insert with check
  (es_grupo('metodologia') and autor_id = auth.uid() and estado = 'propuesta' and acta_ref is null and decidida_por is null);
drop policy cont_edit on contenido_metodologico;
create policy cont_edit on contenido_metodologico for update using (autor_id = auth.uid() and estado = 'propuesta')
  with check (autor_id = auth.uid() and estado = 'propuesta' and acta_ref is null and decidida_por is null);

-- Decisión del grupo (única vía para pasar a 'comun' o 'retirada'): exige el acta y deja rastro en la auditoría.
create function decidir_contenido(cid uuid, p_estado text, p_acta_ref text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not es_grupo('metodologia') then raise exception 'la decisión la registra el grupo de trabajo de metodología'; end if;
  if p_estado not in ('comun','retirada') then raise exception 'estado no válido: comun o retirada'; end if;
  if coalesce(trim(p_acta_ref), '') = '' then raise exception 'indica la referencia al acta del grupo de trabajo'; end if;
  update contenido_metodologico set estado = p_estado, decidida_por = auth.uid(), decidida_en = now(), acta_ref = p_acta_ref
   where id = cid and estado in ('propuesta','pendiente_validacion','adaptacion','comun');
  if not found then raise exception 'contenido inexistente o ya retirado'; end if;
  insert into auditoria (usuario_id, accion, tabla, registro, detalle) values (auth.uid(), 'DECIDIR', 'contenido_metodologico', cid::text, jsonb_build_object('estado', p_estado, 'acta', p_acta_ref));
end $$;

revoke execute on function decidir_contenido from public, anon;
grant execute on function decidir_contenido to authenticated;


-- =====================================================================
-- 15_plan_y_scouting_ampliados.sql
-- =====================================================================
-- FíoGal · plan de partido y scouting ampliados (v0.17). Probado en local (PGlite); NO en Supabase real.
-- Scouting: la ficha del rival se estructura por momentos del juego (siempre información COLECTIVA; sin nombres, dorsales ni salud).
-- Plan de partido: cinco secciones más (lista previa, individualidades, banquillo, plan B y guion de descanso).
-- Individualidades: decisión del usuario (03-11-2026). Se describen por función (pívot, cierre, ala…) o por dorsal, NUNCA con nombre ni datos de salud; los menores rivales no se identifican fuera del partido.

alter table scouting_rival
  add column fuente_observacion text check (fuente_observacion in ('video','presencial','estadisticas','otra')),
  add column altura_defensa text check (altura_defensa in ('alta','media','baja')),
  add column salida_presion text check (length(salida_presion) <= 500),
  add column ataque_posicional text check (length(ataque_posicional) <= 500),
  add column transicion_ofensiva text check (length(transicion_ofensiva) <= 500),
  add column transicion_defensiva text check (length(transicion_defensiva) <= 500),
  add column abp_defensivas text check (length(abp_defensivas) <= 600),
  add column portero_jugador_uso text check (length(portero_jugador_uso) <= 400),
  add column ritmo_y_gestion text check (length(ritmo_y_gestion) <= 400),
  add column recomendaciones text check (length(recomendaciones) <= 600),
  add column individualidades text check (length(individualidades) <= 800);   -- por FUNCIÓN o dorsal, sin nombres, sin salud (única columna donde se admite el dorsal)

create or replace function scouting_reglas() returns trigger language plpgsql as $$
declare t text := concat_ws(' ', new.abp_observadas, new.fortalezas, new.debilidades, new.salida_presion, new.ataque_posicional, new.transicion_ofensiva,
                            new.transicion_defensiva, new.abp_defensivas, new.portero_jugador_uso, new.ritmo_y_gestion, new.recomendaciones, new.individualidades);
begin
  if texto_sensible(t) then raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  if texto_con_dorsal(new.abp_observadas) or texto_con_dorsal(new.fortalezas) or texto_con_dorsal(new.debilidades) or texto_con_dorsal(new.salida_presion)
     or texto_con_dorsal(new.ataque_posicional) or texto_con_dorsal(new.transicion_ofensiva) or texto_con_dorsal(new.transicion_defensiva) or texto_con_dorsal(new.abp_defensivas)
     or texto_con_dorsal(new.portero_jugador_uso) or texto_con_dorsal(new.ritmo_y_gestion) or texto_con_dorsal(new.recomendaciones) then
    raise exception 'no se registran dorsales ni números de jugadores rivales (son menores): describe al equipo, no a las personas'; end if;
  return new;
end $$;

create or replace function plan_claves() returns text[] language sql immutable as
  $$ select array['contexto','checklist','rival','objetivos','ataque','defensa','transiciones','abp','situaciones_especiales','quintetos','individualidades','tiempos_y_faltas','banquillo','ajustes','plan_b','mensajes','descanso','post'] $$;


-- =====================================================================
-- 16_seguimiento_jugadores.sql
-- =====================================================================
-- FíoGal · base de datos de jugadores: seguimiento (v0.19). Probado en local (PGlite); NO en Supabase real.
-- Dos cosas distintas:
--  1) ESTADO de seguimiento federativo (detectado … histórico): historial append-only por jugador, selección y temporada. Lo ve la selección que lo registra
--     (y coordinación/administración); no se edita ni se borra: un cambio es una fila nueva. La nota es opcional, breve y sin datos de salud.
--  2) «Sigo a este jugador»: marcador PERSONAL de cada usuario. Solo lo ve su dueño (ni administración).
-- No sustituye al criterio de los profesionales: es un registro, no una clasificación automática de talento.

create table seguimiento (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugador,
  seleccion_id text not null references seleccion,
  temporada_id text not null references temporada,
  estado text not null check (estado in ('detectado','observacion','prioritario','evaluado','preseleccionado','convocado','desarrollo','historico')),
  nota text check (length(nota) <= 500),
  registrado_por uuid not null default auth.uid() references perfil,
  en timestamptz not null default now()
);
create index seguimiento_jugador on seguimiento (jugador_id, seleccion_id, temporada_id, en desc);
create index seguimiento_estado on seguimiento (seleccion_id, temporada_id, estado);

create table seguimiento_personal (
  usuario_id uuid not null default auth.uid() references perfil,
  jugador_id uuid not null references jugador,
  desde timestamptz not null default now(),
  primary key (usuario_id, jugador_id)
);

-- Reglas: sin salud; solo sobre un jugador con pertenencia vigente en esa selección (no se "adopta" a jugadores de otras selecciones).
create function seguimiento_reglas() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if texto_sensible(new.nota) then raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos'; end if;
  if not exists (select 1 from pertenencia p where p.jugador_id = new.jugador_id and p.seleccion_id = new.seleccion_id and p.hasta is null) then
    raise exception 'el jugador no tiene pertenencia vigente en esa selección';
  end if;
  return new;
end $$;
create trigger seguimiento_reglas_t before insert on seguimiento for each row execute function seguimiento_reglas();
create trigger aud_seguimiento after insert on seguimiento for each row execute function auditar();

-- Estado vigente: la última fila por jugador, selección y temporada (con los permisos de quien consulta).
create view seguimiento_actual with (security_invoker = true) as
  select distinct on (jugador_id, seleccion_id, temporada_id) id, jugador_id, seleccion_id, temporada_id, estado, nota, registrado_por, en
  from seguimiento order by jugador_id, seleccion_id, temporada_id, en desc, id desc;

alter table seguimiento enable row level security;
alter table seguimiento_personal enable row level security;

create policy seg_ver on seguimiento for select using (activo() and (es_admin() or ve_global() or en_seleccion(seleccion_id)));
create policy seg_alta on seguimiento for insert with check (activo() and registrado_por = auth.uid() and (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar')));
create policy segp_ver on seguimiento_personal for select using (activo() and usuario_id = auth.uid());
create policy segp_alta on seguimiento_personal for insert with check (activo() and usuario_id = auth.uid() and puede_ver_jugador(jugador_id));
create policy segp_baja on seguimiento_personal for delete using (activo() and usuario_id = auth.uid());

-- Privilegios: seguimiento solo se lee e inserta (sin update ni delete, ni siquiera administración).
revoke all on seguimiento, seguimiento_actual, seguimiento_personal from authenticated, anon;
grant select on seguimiento, seguimiento_actual, seguimiento_personal to authenticated;
grant insert (jugador_id, seleccion_id, temporada_id, estado, nota) on seguimiento to authenticated;
grant insert (jugador_id) on seguimiento_personal to authenticated;
grant delete on seguimiento_personal to authenticated;


-- =====================================================================
-- 17_porteros.sql
-- =====================================================================
-- FíoGal · porteros (v0.18): estadísticas específicas del portero y lectura con registro. Sin datos de salud.
-- Decisión del usuario (03-11-2026): se reincorpora la sección de porteros siguiendo el encargo (§7.12 y §17).
-- Diseño: se reutilizan `partido_jugador` (mismos permisos y mismo freno de lecturas) y `evaluacion` (dimensiones = nodos POR.* de la semilla 17).
-- Los campos son recuentos introducidos por el cuerpo técnico (no hay medición automática).

alter table partido_jugador
  add column tiros_a_puerta_recibidos int check (tiros_a_puerta_recibidos >= 0),
  add column paradas int check (paradas >= 0),
  add column goles_encajados int check (goles_encajados >= 0),
  add column minutos_portero_jugador int check (minutos_portero_jugador between 0 and 60),   -- minutos jugando como jugador de campo extra (portero-jugador)
  add constraint pj_portero_coherente check (paradas is null or tiros_a_puerta_recibidos is null or paradas <= tiros_a_puerta_recibidos);

-- Solo los porteros (jugador.porta) pueden llevar estas estadísticas.
create function _pj_solo_portero() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.tiros_a_puerta_recibidos is not null or new.paradas is not null or new.goles_encajados is not null or new.minutos_portero_jugador is not null)
     and not coalesce((select porta from jugador where id = new.jugador_id), false) then
    raise exception 'las estadísticas de portero solo se registran para jugadores marcados como porteros';
  end if;
  return new;
end $$;
create trigger pj_solo_portero before insert or update on partido_jugador for each row execute function _pj_solo_portero();

-- Estadísticas de un portero (datos de un menor: puerta, freno y registro, igual que leer_estadisticas_jugador)
create function leer_estadisticas_portero(jid uuid)
returns table (partido_id uuid, fecha date, rival text, competicion text, seleccion_id text, minutos int,
               tiros_a_puerta_recibidos int, paradas int, goles_encajados int, minutos_portero_jugador int)
language plpgsql security definer set search_path = public as $$
begin
  if not puede_ver_jugador(jid) then return; end if;
  if not coalesce((select porta from jugador where id = jid), false) then return; end if;
  perform _control_volumen(1, jid, 'estadisticas');
  return query select p.id, p.fecha, r.nombre, p.competicion, p.seleccion_id, pj.minutos, pj.tiros_a_puerta_recibidos, pj.paradas, pj.goles_encajados, pj.minutos_portero_jugador
                 from partido_jugador pj join partido p on p.id = pj.partido_id left join rival r on r.id = p.rival_id
                where pj.jugador_id = jid and ve_seleccion(p.seleccion_id) order by p.fecha desc;
  if found then perform _log_acceso(jid, 'estadisticas'); end if;
end $$;


-- =====================================================================
-- 19_limite_edad.sql
-- =====================================================================
-- FíoGal · límite de edad por competición (v0.23). Probado en local (PGlite); NO en Supabase real.
-- Sub-N (o U-N) significa «Under N»: jugadores MENORES de N años. Cada competición fija un año de nacimiento mínimo («nacidos en ese año o después»).
-- Ese año lo indica el usuario al leer las bases de cada campeonato; mientras no exista, se usa el SUPUESTO «año en que termina la temporada − N» (la competición se juega en ese año: 2026-27 → 2027; decisión del usuario, 04-11-2026).
-- Se guarda con su origen (supuesto | confirmado) y, si está confirmado, con la fuente. Historial append-only: un cambio es una fila nueva.
-- Referencia de contraste (no es dato de esta base): el reglamento UEFA U-19 Futsal 2026/27 (art. 27.03) fija «nacidos el 1-1-2008 o después» = año de la fase final (2027) − 19, que coincide con el supuesto.

create table limite_edad (
  id uuid primary key default gen_random_uuid(),
  seleccion_id text not null references seleccion,
  temporada_id text not null references temporada,
  competicion text not null check (length(competicion) between 3 and 120),
  anio_nacimiento_min int not null check (anio_nacimiento_min between 1990 and 2040),
  origen text not null check (origen in ('supuesto','confirmado')),
  fuente text check (length(fuente) <= 300),
  registrado_por uuid not null default auth.uid() references perfil,
  en timestamptz not null default now(),
  check (origen = 'supuesto' or length(coalesce(fuente, '')) >= 3)    -- un límite confirmado exige citar la fuente (bases, circular, artículo)
);
create index limite_edad_clave on limite_edad (seleccion_id, temporada_id, competicion, en desc);

create view limite_edad_actual with (security_invoker = true) as
  select distinct on (seleccion_id, temporada_id, competicion) id, seleccion_id, temporada_id, competicion, anio_nacimiento_min, origen, fuente, registrado_por, en
  from limite_edad order by seleccion_id, temporada_id, competicion, en desc, id desc;

alter table limite_edad enable row level security;
create policy lim_ver on limite_edad for select using (activo() and (es_admin() or ve_global() or en_seleccion(seleccion_id)));
create policy lim_alta on limite_edad for insert with check (activo() and registrado_por = auth.uid() and (es_admin() or ve_global()));   -- lo fijan administración y coordinación
create trigger aud_limite_edad after insert on limite_edad for each row execute function auditar();

revoke all on limite_edad, limite_edad_actual from authenticated, anon;
grant select on limite_edad, limite_edad_actual to authenticated;
grant insert (seleccion_id, temporada_id, competicion, anio_nacimiento_min, origen, fuente) on limite_edad to authenticated;

-- Límite de referencia de una selección en una temporada: el último registrado; si no hay ninguno, el supuesto «año en que termina la temporada − N» (2026-27 → 2027 − N).
create function anio_limite_edad(p_seleccion text, p_temporada text)
returns table (anio int, origen text, competicion text, fuente text) language plpgsql stable as $$
declare n int := nullif(substring(p_seleccion from '^(?:sub|u)(\d+)'), '')::int; a int := nullif(substring(p_temporada from '^(\d{4})'), '')::int + 1;   -- año en que termina la temporada
begin
  return query select l.anio_nacimiento_min, l.origen, l.competicion, l.fuente from limite_edad_actual l
    where l.seleccion_id = p_seleccion and l.temporada_id = p_temporada order by l.en desc limit 1;
  if found then return; end if;
  if n is null or a is null then return; end if;
  return query select a - n, 'supuesto_por_defecto'::text, null::text, null::text;
end $$;


-- =====================================================================
-- 20_dorsal_jugador.sql
-- =====================================================================
-- FíoGal · dorsal de cada jugador por selección y temporada (v0.24). Probado en local (PGlite); NO en Supabase real.
-- Sirve para vincular las estadísticas de un informe de partido (que identifica a los jugadores solo por su DORSAL) con el expediente del jugador.
-- El informe no se guarda aquí: solo la correspondencia dorsal ↔ jugador. Un dorsal no puede estar en uso por dos jugadores de la misma selección y temporada.
-- Lo asigna quien tiene permiso `jugadores:editar` en esa selección (o administración); lo ve quien pertenece a la selección, coordinación y administración.

create table dorsal_jugador (
  jugador_id uuid not null references jugador,
  seleccion_id text not null references seleccion,
  temporada_id text not null references temporada,
  dorsal int not null check (dorsal between 0 and 99),
  registrado_por uuid not null default auth.uid() references perfil,
  en timestamptz not null default now(),
  primary key (seleccion_id, temporada_id, jugador_id),
  -- diferida: permite intercambiar dos dorsales dentro de una misma transacción
  constraint dorsal_unico unique (seleccion_id, temporada_id, dorsal) deferrable initially deferred
);

create function dorsal_reglas() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pertenencia p where p.jugador_id = new.jugador_id and p.seleccion_id = new.seleccion_id and p.hasta is null) then
    raise exception 'el jugador no tiene pertenencia vigente en esa selección';
  end if;
  return new;
end $$;
create trigger dorsal_reglas_t before insert on dorsal_jugador for each row execute function dorsal_reglas();
create trigger aud_dorsal after insert or update or delete on dorsal_jugador for each row execute function auditar();

alter table dorsal_jugador enable row level security;
create policy dor_ver on dorsal_jugador for select using (activo() and (es_admin() or ve_global() or en_seleccion(seleccion_id)));
create policy dor_alta on dorsal_jugador for insert with check (activo() and registrado_por = auth.uid() and (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar')));
create policy dor_mod on dorsal_jugador for update using (activo() and (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar')))
  with check (activo() and (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar')));
create policy dor_baja on dorsal_jugador for delete using (activo() and (es_admin() or en_seleccion(seleccion_id, 'jugadores:editar')));

revoke all on dorsal_jugador from authenticated, anon;
grant select on dorsal_jugador to authenticated;
grant insert (jugador_id, seleccion_id, temporada_id, dorsal) on dorsal_jugador to authenticated;
grant update (dorsal) on dorsal_jugador to authenticated;      -- solo se cambia el número; no se reasigna a otro jugador ni a otra selección
grant delete on dorsal_jugador to authenticated;


-- =====================================================================
-- 21_limites_de_texto.sql
-- =====================================================================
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


-- =====================================================================
-- 22_observaciones.sql
-- =====================================================================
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


-- =====================================================================
-- 23_convocatoria.sql
-- =====================================================================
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


-- =====================================================================
-- 24_asistencia.sql
-- =====================================================================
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


-- =====================================================================
-- 25_calendario.sql
-- =====================================================================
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


-- =====================================================================
-- 26_pendientes_panel.sql
-- =====================================================================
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


-- =====================================================================
-- 27_importar_jugadores.sql
-- =====================================================================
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


-- =====================================================================
-- 28_recordatorios.sql
-- =====================================================================
-- FíoGal · recordatorios personales (v0.31). Probado en local (PGlite); NO en Supabase real.
-- Las «tareas pendientes» de cada persona: solo las ve quien las escribe (tampoco administración). La tabla `tarea` es otra cosa (ejercicios de entrenamiento).

create table recordatorio (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references perfil,
  texto text not null check (length(trim(texto)) between 1 and 200),
  fecha date,
  creado_en timestamptz not null default now(),
  hecho_en timestamptz,
  borrado_en timestamptz
);
create function recordatorio_sin_salud() returns trigger language plpgsql as $$
begin
  if texto_sensible(new.texto) then
    raise exception 'el texto parece contener datos de salud o similares: FíoGal no los almacena. Reformúlalo sin ellos';
  end if;
  return new;
end $$;
create trigger recordatorio_texto_sensible before insert or update on recordatorio for each row execute function recordatorio_sin_salud();

alter table recordatorio enable row level security;
revoke all on recordatorio from authenticated, anon;
grant select on recordatorio to authenticated;
grant insert (texto, fecha) on recordatorio to authenticated;
grant update (hecho_en, borrado_en) on recordatorio to authenticated;
create policy rec_propio on recordatorio for all using (usuario_id = auth.uid() and acceso_datos_menores()) with check (usuario_id = auth.uid() and acceso_datos_menores());


-- =====================================================================
-- 29_motivo_asistencia.sql
-- =====================================================================
-- FíoGal · motivo de la asistencia (avisó / faltó). Probado en local (PGlite); NO en Supabase real.

-- Sin filtros de salud (decisión del usuario, 14-12-2026): todos los disparadores y la pantalla preguntan a
-- texto_sensible(), así que basta con que responda siempre que no. Para recuperarlos, quitar esta redefinición.
create or replace function texto_sensible(t text) returns boolean language sql immutable as $$ select false $$;

alter table asistencia add column motivo text check (char_length(motivo) <= 200);

-- Al seudonimizar a un jugador, el motivo (texto libre) también se borra.
create function asistencia_quitar_motivo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update asistencia set motivo = null where jugador_id = new.id;
  return new;
end $$;
create trigger jugador_quitar_motivo after update of anonimizado_en on jugador for each row when (new.anonimizado_en is not null) execute function asistencia_quitar_motivo();


-- =====================================================================
-- 30_biblioteca_tareas.sql
-- =====================================================================
-- FíoGal · biblioteca de tareas de la sesión. Probado en local (PGlite); NO en Supabase real.
-- Reutiliza la tabla `tarea` (02), con sus permisos: la ve la selección, solo la cambia o la borra quien la creó.

alter table tarea add column plan jsonb check (char_length(plan::text) <= 2000);   -- bloque y zonas de la pista


-- =====================================================================
-- 31_partidos_agenda_acuerdos.sql
-- =====================================================================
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


-- =====================================================================
-- 32_calendario_editar.sql
-- =====================================================================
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


-- =====================================================================
-- 99_barrido_privilegios_funciones.sql
-- =====================================================================
-- FíoGal · barrido de privilegios de funciones (v0.99). EJECUTAR SIEMPRE EL ÚLTIMO (por eso se llama 99).
-- Motivo: en PostgreSQL toda función nueva nace ejecutable por PUBLIC y `alter default privileges ... in schema public` NO lo evita
-- (el comentario de la migración 04 sobre esto era incorrecto). Este barrido deja el estado correcto con independencia de lo que se haya creado antes.
-- Regla: el rol anónimo no ejecuta nada en public; los usuarios autenticados ejecutan lo necesario menos las funciones internas (prefijo `_`).
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like '\_%' escape '\' loop
    execute format('revoke execute on function %s from authenticated', f.firma);
  end loop;
end $$;

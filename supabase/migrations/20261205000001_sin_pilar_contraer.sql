-- Sin pilar, paso 3 de 3 ("contraer"). El código en producción ya no manda ni lee ningún pilar; aquí se borra lo que
-- quedaba en la base: columnas, vistas con pilar, firmas con p_pilar, private.pilares_actuales(), los consecutivos por
-- pilar y el tipo public.pilar. Va después de 20261204000002_eliminar_usuario (reescribe ordenes_antes y eliminar_usuario
-- sin pilar). Además:
--   * Índice para la llave plan_equipos_tenant_id_id_plan_fkey.
--   * Políticas permisivas duplicadas unidas, sin cambiar quién puede qué (aviso de rendimiento de Supabase).
--   * Los respaldos private.respaldo_* conservan sus datos: sus columnas de pilar pasan a texto para poder borrar el tipo.
--   * La vista vieja zz_old2_v_ordenes_detalle (sin datos propios) se borra porque lee las columnas que se quitan.
--   * Las líneas de dorsales y los parámetros p_id_linea no se tocan.

-- 1. Vistas y firmas viejas ------------------------------------------------------------------------------------------

drop view public.zz_old2_v_ordenes_detalle;
drop view public.v_ordenes_detalle;
drop view public.v_programa;
drop view public.v_plan_equipos;
drop view public.v_disponibilidad_almacen;

drop function public.indicadores(public.pilar, uuid, uuid, timestamptz, timestamptz, uuid);
drop function public.resumen_ordenes(public.pilar);
drop function public.tendencia_ordenes(text, integer, public.pilar);
drop function public.top_fallas(public.pilar, uuid, timestamptz, timestamptz, integer);
drop function public.distribucion_origen(public.pilar, uuid, timestamptz, timestamptz);
drop function public.resumen_programa(public.pilar, date, date, uuid, uuid);
drop function public.cargar_programa_anual(public.pilar, jsonb);
drop function public.simular_programa_anual(public.pilar, jsonb);
drop function public.importar_historial_fallas(public.pilar, jsonb);
drop function private.bitacora_carga(public.pilar, jsonb);
drop function private.siguiente_folio(uuid, public.pilar);
drop function private.pilares_actuales();

-- 2. Columnas e índices con pilar (los índices caen con su columna) --------------------------------------------------

alter table public.equipos drop column tipo_pilar;
alter table public.ordenes_mantenimiento drop column pilar;
alter table public.planes_mantenimiento drop column pilar;
alter table public.programa_mantenimiento drop column pilar;
alter table public.bitacora drop column pilar;
alter table public.modos_falla drop column pilares;
alter table public.origenes_falla drop column pilares;
alter table public.usuarios_perfiles drop column pilares;
alter table public.tenants drop column pilares_activos;
drop table private.folio_secuencias; -- reemplazada por private.folio_empresa (paso 1)

-- Equivalentes sin pilar de los índices que sí usan las consultas.
create index ordenes_tenant_ingreso_idx on public.ordenes_mantenimiento (tenant_id, fecha_ingreso desc);
create index ordenes_tenant_estatus_idx on public.ordenes_mantenimiento (tenant_id, estatus_orden);
create index programa_fecha_idx on public.programa_mantenimiento (tenant_id, fecha_programada);
create index programa_original_idx on public.programa_mantenimiento (tenant_id, fecha_original) where fecha_original is not null;
-- Llave foránea sin índice (aviso de Supabase).
create index plan_equipos_plan_idx on public.plan_equipos (tenant_id, id_plan);

-- 3. Vistas sin pilar (mismas columnas y orden, sin la de pilar) -----------------------------------------------------

create view public.v_ordenes_detalle with (security_invoker = true) as
select o.id_orden, o.tenant_id, o.folio_ticket, o.id_equipo, o.id_linea, o.id_almacen, o.id_origen, o.prioridad,
  o.solicitante_id, o.solicitante_nombre, o.solicitante_correo, o.recibe_nombre, o.asignado_a, o.descripcion_falla,
  o.estatus_orden, o.fecha_ingreso, o.fecha_asignacion, o.fecha_inicio, o.fecha_cierre, o.tiempo_paro_horas,
  o.tiempo_respuesta_horas, o.notas_cierre, o.motivo_cancelacion, o.creado_por, o.cerrado_por, o.fecha_creacion, o.id_modo,
  f.nombre as nombre_origen,
  m.nombre as nombre_modo,
  coalesce(e.nombre_equipo, fe.nombre_equipo) as nombre_equipo,
  coalesce(e.sap_id, fe.sap_id) as sap_id,
  coalesce(e.clave_id, fe.clave_id) as clave_id,
  coalesce(e.estatus, fe.estatus) as estatus_equipo,
  a.nombre_almacen,
  l.nombre_linea,
  u.nombre as nombre_asignado,
  t.zona_horaria,
  o.estatus_orden in ('pendiente', 'asignada', 'en_proceso') as abierta,
  case when o.estatus_orden in ('pendiente', 'asignada', 'en_proceso')
    then round(extract(epoch from now() - o.fecha_ingreso) / 3600.0, 2)
    else o.tiempo_paro_horas end as horas_transcurridas,
  coalesce(e.serie, fe.serie) as serie
from public.ordenes_mantenimiento o
join public.tenants t on t.id = o.tenant_id
left join public.origenes_falla f on f.id_origen = o.id_origen
left join public.modos_falla m on m.id_modo = o.id_modo
left join public.equipos e on e.id_equipo = o.id_equipo
-- equipo trasladado a una planta que la persona no ve: la ficha mínima (security definer, misma empresa)
left join lateral (
  select x.nombre_equipo, x.sap_id, x.clave_id, x.estatus, x.serie
  from private.ficha_equipo(o.id_equipo) x
  where e.id_equipo is null and o.id_equipo is not null) fe on true
left join public.almacenes a on a.id_almacen = o.id_almacen
left join public.lineas_dorsales l on l.id_linea = o.id_linea
left join public.usuarios_perfiles u on u.id = o.asignado_a;

create view public.v_programa with (security_invoker = true) as
select pm.id, pm.tenant_id, pm.id_plan, pm.id_equipo, pm.fecha_programada, pm.fecha_original,
  coalesce(pm.fecha_original, pm.fecha_programada) as fecha_plan,
  pm.estatus, pm.id_responsable, u.nombre as responsable, pm.fecha_realizada, pm.motivo, pm.origen,
  pm.actualizado_por, pm.actualizado_en,
  e.nombre_equipo, e.sap_id, e.clave_id, e.categoria, e.id_almacen, a.nombre_almacen,
  p.nombre as plan, p.cada_dias,
  pm.estatus not in ('completado', 'no_realizado')
    and pm.fecha_programada < date_trunc('week', (now() at time zone 'America/Mexico_City'))::date as vencido,
  pm.estatus = 'completado'
    and pm.fecha_realizada <= date_trunc('week', coalesce(pm.fecha_original, pm.fecha_programada)::timestamptz)::date + 6 as a_tiempo
from public.programa_mantenimiento pm
join public.equipos e on e.id_equipo = pm.id_equipo
join public.planes_mantenimiento p on p.id_plan = pm.id_plan
left join public.almacenes a on a.id_almacen = e.id_almacen
left join public.usuarios_perfiles u on u.id = pm.id_responsable
where e.estatus <> 'baja';

create view public.v_plan_equipos with (security_invoker = true) as
select pe.id, pe.tenant_id, pe.id_plan, p.nombre as plan, p.cada_dias, p.activo,
  pe.id_equipo, e.nombre_equipo, e.sap_id, e.id_almacen, a.nombre_almacen, pe.ultimo_servicio, pe.fecha_asignacion,
  coalesce(pe.ultimo_servicio, pe.fecha_asignacion) + p.cada_dias as proximo,
  coalesce(pe.ultimo_servicio, pe.fecha_asignacion) + p.cada_dias
    - (now() at time zone 'America/Mexico_City')::date as dias_restantes,
  p.tipo, e.serie
from public.plan_equipos pe
join public.planes_mantenimiento p on p.id_plan = pe.id_plan
join public.equipos e on e.id_equipo = pe.id_equipo
left join public.almacenes a on a.id_almacen = e.id_almacen
where e.estatus <> 'baja';

-- Una fila por planta (antes, una por planta y pilar).
create view public.v_disponibilidad_almacen with (security_invoker = true) as
select a.tenant_id, a.id_almacen, a.nombre_almacen,
  count(e.id_equipo) filter (where e.estatus <> 'baja') as total_equipos,
  count(e.id_equipo) filter (where e.estatus = 'en_paro') as equipos_parados,
  count(e.id_equipo) filter (where e.estatus = 'activo') as equipos_disponibles,
  case when count(e.id_equipo) filter (where e.estatus <> 'baja') = 0 then null::numeric
    else round(100.0 * count(e.id_equipo) filter (where e.estatus = 'activo')::numeric
               / count(e.id_equipo) filter (where e.estatus <> 'baja')::numeric, 1) end as pct_disponibilidad
from public.almacenes a
join public.equipos e on e.id_almacen = a.id_almacen
where a.activo
group by a.tenant_id, a.id_almacen, a.nombre_almacen;

revoke all on public.v_ordenes_detalle, public.v_programa, public.v_plan_equipos, public.v_disponibilidad_almacen
  from public, anon, authenticated;
grant select on public.v_ordenes_detalle, public.v_programa, public.v_plan_equipos, public.v_disponibilidad_almacen
  to authenticated;

-- 4. Funciones privadas ----------------------------------------------------------------------------------------------

create function private.siguiente_folio(p_tenant uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
begin
  insert into private.folio_empresa (tenant_id, ultimo) values (p_tenant, 1)
  on conflict (tenant_id) do update set ultimo = private.folio_empresa.ultimo + 1
  returning ultimo into v_n;
  return 'OT-' || lpad(v_n::text, 5, '0');
end;
$$;
revoke all on function private.siguiente_folio(uuid) from public, anon, authenticated;

create function private.bitacora_carga(p_resumen jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_despues, usuario_id)
  values ((select private.tenant_actual()), 'equipos', gen_random_uuid(), 'importacion', p_resumen, (select auth.uid()))
$$;
revoke all on function private.bitacora_carga(jsonb) from public, anon;
grant execute on function private.bitacora_carga(jsonb) to authenticated;

create or replace function private.ordenes_antes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_almacen uuid;
  v_uid uuid := (select auth.uid());
begin
  if new.id_equipo is not null then
    select e.id_almacen into v_almacen
    from public.equipos e where e.tenant_id = new.tenant_id and e.id_equipo = new.id_equipo;
  end if;

  if tg_op = 'INSERT' and coalesce(current_setting('factory.importando', true), '') = '1'
     and (select private.tiene_rol('{admin}')) then
    new.folio_ticket := coalesce(nullif(upper(trim(coalesce(new.folio_ticket, ''))), ''),
                                 private.siguiente_folio(new.tenant_id));
    new.creado_por := coalesce(v_uid, new.creado_por);
    new.importada := true;
    if new.estatus_orden not in ('cerrada') then
      new.estatus_orden := 'pendiente';
      new.fecha_cierre := null;
    end if;
    if new.id_almacen is null then new.id_almacen := v_almacen; end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.folio_ticket := nullif(upper(trim(coalesce(new.folio_ticket, ''))), '');
    if new.folio_ticket is null then
      new.folio_ticket := private.siguiente_folio(new.tenant_id);
    end if;
    new.creado_por := coalesce(v_uid, new.creado_por);
    new.solicitante_id := coalesce(new.solicitante_id, v_uid);
    new.cerrado_por := null;
    new.fecha_cierre := null;
    new.importada := false;
    if (select private.rol_actual()) = 'operaciones' then
      new.estatus_orden := 'pendiente';
      new.asignado_a := null;
      new.fecha_asignacion := null;
      new.fecha_inicio := null;
    elsif new.estatus_orden in ('cerrada', 'cancelada') then
      new.estatus_orden := 'pendiente';
    end if;
  elsif coalesce(current_setting('factory.borrando_usuario', true), '') = '1' and (select private.tiene_rol('{admin}')) then
    -- Quitar a una persona: se respeta el cambio tal como viene (referencias en blanco).
    new.tenant_id := old.tenant_id;
    new.id_orden := old.id_orden;
    return new;
  else
    new.tenant_id      := old.tenant_id;
    new.id_orden       := old.id_orden;
    new.folio_ticket   := old.folio_ticket;
    new.creado_por     := old.creado_por;
    new.solicitante_id := old.solicitante_id;
    new.fecha_creacion := old.fecha_creacion;
    new.importada      := old.importada;
    new.ref_externa    := old.ref_externa;
    if old.estatus_orden in ('cerrada', 'cancelada') and new.estatus_orden = old.estatus_orden
       and not (select private.tiene_rol('{admin,supervisor}')) then
      raise exception 'La orden ya está %; solo un supervisor puede modificarla', old.estatus_orden using errcode = '42501';
    end if;
  end if;

  if new.id_almacen is null then new.id_almacen := v_almacen; end if;

  if new.estatus_orden is distinct from (case when tg_op = 'UPDATE' then old.estatus_orden end) then
    case new.estatus_orden
      when 'asignada'   then new.fecha_asignacion := coalesce(new.fecha_asignacion, now());
      when 'en_proceso' then
        new.fecha_asignacion := coalesce(new.fecha_asignacion, now());
        new.fecha_inicio := coalesce(new.fecha_inicio, now());
      when 'cerrada' then
        new.fecha_cierre := coalesce(new.fecha_cierre, now());
        new.fecha_inicio := coalesce(new.fecha_inicio, new.fecha_asignacion, new.fecha_cierre);
        new.cerrado_por := v_uid;
      when 'pendiente' then
        new.fecha_cierre := null; new.cerrado_por := null;
      else null;
    end case;
  end if;
  if new.estatus_orden not in ('cerrada') then
    new.fecha_cierre := null;
  end if;
  return new;
end;
$$;

create or replace function private.registrar_bitacora()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_fila    jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_antes   jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_campo   text  := case tg_table_name when 'ordenes_mantenimiento' then 'estatus_orden' else 'estatus' end;
  v_accion  text;
begin
  if coalesce(current_setting('factory.carga_masiva', true), '') = '1' and (select private.tiene_rol('{admin}')) then
    return null;
  end if;
  if tg_op = 'INSERT' then v_accion := 'alta';
  elsif tg_op = 'DELETE' then v_accion := 'eliminacion';
  elsif (v_fila ->> v_campo) is distinct from (v_antes ->> v_campo) then
    v_accion := case v_fila ->> v_campo
      when 'asignada' then 'asignacion' when 'en_proceso' then 'inicio' when 'cerrada' then 'cierre'
      when 'cancelada' then 'cancelacion' when 'pendiente' then 'reapertura'
      when 'en_paro' then 'paro' when 'activo' then 'liberacion' when 'baja' then 'baja' else 'edicion' end;
  else v_accion := 'edicion';
  end if;

  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_antes, datos_despues, usuario_id)
  values (
    (v_fila ->> 'tenant_id')::uuid,
    tg_table_name,
    coalesce(v_fila ->> 'id_orden', v_fila ->> 'id_equipo')::uuid,
    v_accion,
    v_antes,
    case when tg_op = 'DELETE' then null else v_fila end,
    (select auth.uid())
  );
  return null;
end;
$$;

create or replace function private.bitacora_programa()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_fila   public.programa_mantenimiento := case when tg_op = 'DELETE' then old else new end;
  v_equipo text;
  v_accion text;
begin
  if coalesce(current_setting('factory.carga_masiva', true), '') = '1' and (select private.tiene_rol('{admin}')) then
    return null;
  end if;
  if tg_op = 'UPDATE' and (new.estatus, new.fecha_programada, new.fecha_original, new.fecha_realizada, new.id_responsable, new.motivo)
       is not distinct from (old.estatus, old.fecha_programada, old.fecha_original, old.fecha_realizada, old.id_responsable, old.motivo) then
    return null;
  end if;

  select e.nombre_equipo into v_equipo from public.equipos e where e.tenant_id = v_fila.tenant_id and e.id_equipo = v_fila.id_equipo;
  if tg_op = 'DELETE' then v_accion := 'eliminacion';
  elsif new.estatus is distinct from old.estatus then
    v_accion := case new.estatus
      when 'asignado' then 'asignacion' when 'en_ejecucion' then 'inicio' when 'completado' then 'cierre'
      when 'reprogramado' then 'reprogramacion' when 'no_realizado' then 'no_realizado' when 'programado' then 'reapertura'
      else 'edicion' end;
  elsif new.id_responsable is distinct from old.id_responsable then v_accion := 'asignacion';
  else v_accion := 'edicion';
  end if;

  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_antes, datos_despues, usuario_id)
  values (
    v_fila.tenant_id, 'programa_mantenimiento', v_fila.id, v_accion,
    jsonb_build_object('nombre_equipo', v_equipo, 'id_plan', old.id_plan, 'estatus', old.estatus,
      'fecha_programada', old.fecha_programada, 'fecha_original', old.fecha_original, 'fecha_realizada', old.fecha_realizada,
      'id_responsable', old.id_responsable, 'motivo', old.motivo),
    case when tg_op = 'DELETE' then null else jsonb_build_object('nombre_equipo', v_equipo, 'id_plan', new.id_plan,
      'estatus', new.estatus, 'fecha_programada', new.fecha_programada, 'fecha_original', new.fecha_original,
      'fecha_realizada', new.fecha_realizada, 'id_responsable', new.id_responsable, 'motivo', new.motivo) end,
    (select auth.uid())
  );
  return null;
end;
$$;

-- Alta de usuario: ya no lee pilares de app_metadata.
create or replace function private.nuevo_usuario_auth()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := nullif(new.raw_app_meta_data ->> 'tenant_id', '')::uuid;
begin
  if v_tenant is not null then
    insert into public.usuarios_perfiles (id, tenant_id, nombre, correo, rol)
    values (
      new.id, v_tenant,
      coalesce(nullif(new.raw_user_meta_data ->> 'nombre', ''), split_part(new.email, '@', 1)),
      new.email,
      coalesce(nullif(new.raw_app_meta_data ->> 'rol', ''), 'tecnico')::public.rol_usuario
    )
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

-- Empresas nuevas: modos y orígenes de falla de toda la empresa.
create or replace function private.sembrar_origenes(p_tenant uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.origenes_falla (tenant_id, nombre, orden) values
    (p_tenant, 'Desgaste natural',        10),
    (p_tenant, 'Mala operación',          20),
    (p_tenant, 'Desgaste forzado',        30),
    (p_tenant, 'Falta de mantenimiento',  40),
    (p_tenant, 'Diseño',                  50),
    (p_tenant, 'Error humano',            60),
    (p_tenant, 'Agente externo',          70)
  on conflict do nothing;
  insert into public.modos_falla (tenant_id, nombre, orden) values
    (p_tenant, 'Ruedas / llantas',            10),
    (p_tenant, 'Sistema hidráulico',          20),
    (p_tenant, 'Batería / cargador',          30),
    (p_tenant, 'Frenos',                      40),
    (p_tenant, 'Tracción / transmisión',      50),
    (p_tenant, 'Mástil / horquillas',         60),
    (p_tenant, 'Banda / rodillos',            70),
    (p_tenant, 'Motor / reductor',            80),
    (p_tenant, 'Sensores / fotoceldas',       90),
    (p_tenant, 'Control / PLC',               100),
    (p_tenant, 'Estructura / guardas',        110),
    (p_tenant, 'Respaldo de energía',         120),
    (p_tenant, 'Climatización',               130),
    (p_tenant, 'Hidráulico / sanitario',      140),
    (p_tenant, 'Obra civil / estructura',     150),
    (p_tenant, 'Puertas / andenes',           160),
    (p_tenant, 'Iluminación',                 170),
    (p_tenant, 'Sistema eléctrico',           180),
    (p_tenant, 'Otro',                        999)
  on conflict do nothing;
$$;

create or replace function private.vaciar_planta(p_id uuid, p_nombre text, p_eliminar boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_nombre text;
  v_resumen jsonb;
begin
  if v_tenant is null or not (select private.tiene_rol('{admin}')) then
    raise exception 'Solo el administrador puede hacer esto' using errcode = '42501';
  end if;
  select a.nombre_almacen into v_nombre from public.almacenes a where a.id_almacen = p_id and a.tenant_id = v_tenant for update;
  if v_nombre is null then raise exception 'La planta no existe' using errcode = '22023'; end if;
  if p_nombre is null or btrim(p_nombre) <> v_nombre then
    raise exception 'Escribe el nombre de la planta tal como aparece para confirmar' using errcode = '22023';
  end if;

  v_resumen := public.resumen_planta(p_id);
  perform set_config('factory.carga_masiva', '1', true);

  delete from public.ordenes_mantenimiento o
   where o.tenant_id = v_tenant
     and (o.id_almacen = p_id
          or o.id_equipo in (select e.id_equipo from public.equipos e where e.tenant_id = v_tenant and e.id_almacen = p_id));
  delete from public.equipos e where e.tenant_id = v_tenant and e.id_almacen = p_id;
  if p_eliminar then
    delete from public.almacenes a where a.tenant_id = v_tenant and a.id_almacen = p_id;
  end if;

  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_antes, datos_despues, usuario_id)
  values (v_tenant, 'almacenes', p_id, case when p_eliminar then 'eliminacion' else 'vaciado' end,
          v_resumen, null, (select auth.uid()));
  return v_resumen;
end;
$$;

-- 5. Funciones públicas sin p_pilar (mismos nombres de parámetros que usa el código) --------------------------------

create or replace function public.eliminar_usuario(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant   uuid := (select private.tenant_actual());
  v_yo       uuid := (select auth.uid());
  v_u        public.usuarios_perfiles;
  v_ordenes  integer;
  v_abiertas integer;
  v_programa integer;
begin
  if v_tenant is null or not (select private.tiene_rol('{admin}')) then
    raise exception 'Solo el administrador puede eliminar usuarios' using errcode = '42501';
  end if;
  if p_id = v_yo then raise exception 'No puedes eliminarte a ti mismo' using errcode = '22023'; end if;
  select * into v_u from public.usuarios_perfiles where id = p_id and tenant_id = v_tenant for update;
  if not found then raise exception 'El usuario no existe' using errcode = '22023'; end if;
  if v_u.rol = 'admin' and v_u.activo
     and (select count(*) from public.usuarios_perfiles where tenant_id = v_tenant and rol = 'admin' and activo) <= 1 then
    raise exception 'No puedes eliminar al único administrador' using errcode = '22023';
  end if;

  select count(*), count(*) filter (where asignado_a = p_id and estatus_orden in ('asignada', 'en_proceso'))
    into v_ordenes, v_abiertas
    from public.ordenes_mantenimiento
   where tenant_id = v_tenant and p_id in (asignado_a, creado_por, cerrado_por, solicitante_id);
  select count(*) into v_programa from public.programa_mantenimiento where tenant_id = v_tenant and id_responsable = p_id;

  -- Una sola entrada en la bitácora en lugar de una por orden.
  perform set_config('factory.borrando_usuario', '1', true);
  perform set_config('factory.carga_masiva', '1', true);

  update public.ordenes_mantenimiento
     set estatus_orden = 'pendiente', asignado_a = null, fecha_asignacion = null, fecha_inicio = null
   where tenant_id = v_tenant and asignado_a = p_id and estatus_orden in ('asignada', 'en_proceso');
  update public.ordenes_mantenimiento set asignado_a = null where tenant_id = v_tenant and asignado_a = p_id;
  update public.ordenes_mantenimiento set cerrado_por = null where tenant_id = v_tenant and cerrado_por = p_id;
  update public.ordenes_mantenimiento set creado_por = null where tenant_id = v_tenant and creado_por = p_id;
  update public.ordenes_mantenimiento set solicitante_id = null where tenant_id = v_tenant and solicitante_id = p_id;
  update public.programa_mantenimiento
     set id_responsable = null, estatus = case when estatus in ('asignado', 'en_ejecucion') then 'programado' else estatus end
   where tenant_id = v_tenant and id_responsable = p_id;
  delete from public.usuarios_perfiles where tenant_id = v_tenant and id = p_id;

  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_antes, datos_despues, usuario_id)
  values (v_tenant, 'usuarios_perfiles', p_id, 'eliminacion',
          jsonb_build_object('nombre', v_u.nombre, 'correo', v_u.correo, 'rol', v_u.rol,
                             'ordenes_ligadas', v_ordenes, 'ordenes_abiertas_a_pendiente', v_abiertas, 'servicios_programa', v_programa),
          null, v_yo);
  return jsonb_build_object('nombre', v_u.nombre, 'ordenes', v_ordenes, 'abiertas', v_abiertas, 'programa', v_programa);
end;
$$;

create function public.resumen_ordenes()
returns table (abiertas bigint, pendientes bigint, en_proceso bigint, cerradas bigint, ingresos_hoy bigint,
  cierres_hoy bigint, mttr_horas numeric, abierta_mas_antigua timestamptz)
language sql stable set search_path = '' as $$
  select
    count(*) filter (where o.estatus_orden in ('pendiente', 'asignada', 'en_proceso')),
    count(*) filter (where o.estatus_orden = 'pendiente'),
    count(*) filter (where o.estatus_orden = 'en_proceso'),
    count(*) filter (where o.estatus_orden = 'cerrada'),
    count(*) filter (where (o.fecha_ingreso at time zone t.zona_horaria)::date = (now() at time zone t.zona_horaria)::date),
    count(*) filter (where (o.fecha_cierre at time zone t.zona_horaria)::date = (now() at time zone t.zona_horaria)::date),
    round(avg(o.tiempo_paro_horas) filter (where o.estatus_orden = 'cerrada'), 2),
    min(o.fecha_ingreso) filter (where o.estatus_orden in ('pendiente', 'asignada', 'en_proceso'))
  from (select * from public.tenants limit 1) t
  left join public.ordenes_mantenimiento o on o.tenant_id = t.id
$$;

create function public.tendencia_ordenes(p_grano text default 'semana', p_periodos integer default 12)
returns table (periodo date, ingresadas bigint, cerradas bigint)
language sql stable set search_path = '' as $$
  with cfg as (
    select case p_grano when 'mes' then 'month' when 'anio' then 'year' else 'week' end as g,
           (select zona_horaria from public.tenants limit 1) as tz
  ),
  ord as (select * from public.ordenes_mantenimiento o),
  serie as (
    select generate_series(
      date_trunc((select g from cfg), (now() at time zone (select tz from cfg)))
        - ((greatest(p_periodos, 1) - 1) || ' ' || (select g from cfg))::interval,
      date_trunc((select g from cfg), (now() at time zone (select tz from cfg))),
      ('1 ' || (select g from cfg))::interval
    )::date as periodo
  ),
  ing as (select date_trunc((select g from cfg), o.fecha_ingreso at time zone (select tz from cfg))::date as periodo, count(*) n from ord o group by 1),
  cie as (select date_trunc((select g from cfg), o.fecha_cierre at time zone (select tz from cfg))::date as periodo, count(*) n
          from ord o where o.fecha_cierre is not null group by 1)
  select s.periodo, coalesce(i.n, 0), coalesce(c.n, 0)
  from serie s left join ing i on i.periodo = s.periodo left join cie c on c.periodo = s.periodo
  order by s.periodo
$$;

create function public.distribucion_origen(p_id_linea uuid default null, p_desde timestamptz default null,
  p_hasta timestamptz default null)
returns table (id_origen uuid, nombre text, fallas bigint, pct numeric, horas_paro numeric)
language sql stable set search_path = '' as $$
  with ord as (
    select o.* from public.ordenes_mantenimiento o
    where o.estatus_orden <> 'cancelada'
      and (p_id_linea is null or o.id_linea = p_id_linea)
      and (p_desde is null or o.fecha_ingreso >= p_desde)
      and (p_hasta is null or o.fecha_ingreso < p_hasta)
  ),
  total as (select count(*)::numeric as n from ord)
  select o.id_origen, coalesce(f.nombre, 'Sin clasificar'), count(*),
    round(100.0 * count(*) / nullif((select n from total), 0), 1),
    round(coalesce(sum(o.tiempo_paro_horas), 0)::numeric, 1)
  from ord o left join public.origenes_falla f on f.id_origen = o.id_origen
  group by o.id_origen, f.nombre
  order by count(*) desc
$$;

create function public.indicadores(p_id_linea uuid default null, p_id_equipo uuid default null,
  p_desde timestamptz default null, p_hasta timestamptz default null, p_id_almacen uuid default null)
returns table (activos_evaluados integer, ingresos bigint, cerradas bigint, en_paro bigint, horas_periodo numeric,
  horas_base numeric, horas_paro numeric, horas_paro_cerradas numeric, horas_operativas numeric, mttr_horas numeric,
  mtbf_horas numeric, disponibilidad_pct numeric, meta_mttr_horas numeric, meta_mtbf_horas numeric,
  meta_disponibilidad_pct numeric)
language sql stable set search_path = '' as $$
  with ord as (
    select o.* from public.ordenes_mantenimiento o
    where o.estatus_orden <> 'cancelada'
      and (p_id_linea is null or o.id_linea = p_id_linea)
      and (p_id_equipo is null or o.id_equipo = p_id_equipo)
      and (p_id_almacen is null or o.id_almacen = p_id_almacen)
  ),
  ventana as (
    select coalesce(p_desde, (select min(fecha_ingreso) from ord), now()) as desde,
           least(coalesce(p_hasta, now()), now()) as hasta
  ),
  activos as (
    select case when p_id_equipo is not null then 1 else
      (select count(*) from public.equipos e
        where e.estatus <> 'baja'
          and (p_id_linea is null or e.id_linea = p_id_linea)
          and (p_id_almacen is null or e.id_almacen = p_id_almacen))::integer end as n
  ),
  en_ventana as (
    select o.*, greatest(0, extract(epoch from (
      least(coalesce(o.fecha_cierre, now()), v.hasta) - greatest(o.fecha_ingreso, v.desde))) / 3600.0) as paro_h
    from ord o, ventana v
    where o.fecha_ingreso < v.hasta and coalesce(o.fecha_cierre, now()) > v.desde
  ),
  calc as (
    select (select n from activos) as n,
      greatest(extract(epoch from (v.hasta - v.desde)) / 3600.0, 0) as h_periodo,
      (select count(*) from en_ventana where fecha_ingreso >= v.desde) as ingresos,
      (select count(*) from en_ventana where estatus_orden = 'cerrada' and fecha_cierre <= v.hasta) as cerradas,
      (select count(*) from ord where estatus_orden in ('pendiente', 'asignada', 'en_proceso')) as en_paro,
      coalesce((select sum(paro_h) from en_ventana), 0) as paro,
      coalesce((select sum(tiempo_paro_horas) from en_ventana where estatus_orden = 'cerrada' and fecha_cierre <= v.hasta), 0) as paro_cerr
    from ventana v
  )
  select c.n, c.ingresos, c.cerradas, c.en_paro,
    round(c.h_periodo::numeric, 1), round((c.n * c.h_periodo)::numeric, 1),
    round(c.paro::numeric, 1), round(c.paro_cerr::numeric, 1),
    round(greatest(c.n * c.h_periodo - c.paro, 0)::numeric, 1),
    case when c.cerradas > 0 then round((c.paro_cerr / c.cerradas)::numeric, 2) end,
    case when c.ingresos > 0 then round((greatest(c.n * c.h_periodo - c.paro, 0) / c.ingresos)::numeric, 2) end,
    case when c.n * c.h_periodo > 0 then round((100.0 * greatest(c.n * c.h_periodo - c.paro, 0) / (c.n * c.h_periodo))::numeric, 1) end,
    t.meta_mttr_horas, t.meta_mtbf_horas, t.meta_disponibilidad_pct
  from calc c cross join lateral (select * from public.tenants limit 1) t
$$;

create function public.top_fallas(p_id_linea uuid default null, p_desde timestamptz default null,
  p_hasta timestamptz default null, p_limite integer default 5)
returns table (id_equipo uuid, id_linea uuid, nombre text, sap_id text, nombre_linea text, fallas bigint, pct numeric,
  horas_paro numeric)
language sql stable set search_path = '' as $$
  with ord as (
    select o.* from public.ordenes_mantenimiento o
    where o.estatus_orden <> 'cancelada'
      and (p_id_linea is null or o.id_linea = p_id_linea)
      and (p_desde is null or o.fecha_ingreso >= p_desde)
      and (p_hasta is null or o.fecha_ingreso < p_hasta)
  ),
  total as (select count(*)::numeric as n from ord)
  select o.id_equipo,
    case when o.id_equipo is null then o.id_linea end,
    coalesce(e.nombre_equipo, l.nombre_linea, 'Sin activo'),
    e.sap_id,
    coalesce(le.nombre_linea, l.nombre_linea),
    count(*),
    round(100.0 * count(*) / nullif((select n from total), 0), 1),
    round(coalesce(sum(o.tiempo_paro_horas), 0)::numeric, 1)
  from ord o
  left join public.equipos e on e.id_equipo = o.id_equipo
  left join public.lineas_dorsales le on le.id_linea = e.id_linea
  left join public.lineas_dorsales l on l.id_linea = o.id_linea
  group by o.id_equipo, case when o.id_equipo is null then o.id_linea end, e.nombre_equipo, l.nombre_linea, e.sap_id, le.nombre_linea
  order by count(*) desc, 8 desc
  limit greatest(p_limite, 1)
$$;

-- Sin p_desde / p_hasta: el año en curso.
create function public.resumen_programa(p_desde date default null, p_hasta date default null,
  p_almacen uuid default null, p_responsable uuid default null)
returns jsonb language sql stable set search_path = '' as $$
  with hoy as (
    select (now() at time zone 'America/Mexico_City')::date as d,
           date_trunc('week', (now() at time zone 'America/Mexico_City'))::date as lunes,
           date_trunc('month', (now() at time zone 'America/Mexico_City'))::date as mes,
           date_trunc('year', (now() at time zone 'America/Mexico_City'))::date as anio
  ), rg as (
    select coalesce(p_desde, h.anio) as desde, coalesce(p_hasta, (h.anio + interval '1 year')::date - 1) as hasta from hoy h
  ), r as (
    select e.id_almacen, pm.id_responsable, pm.estatus, pm.fecha_original, pm.fecha_realizada, x.fecha_plan,
           x.fecha_plan between rg.desde and rg.hasta as en_periodo,
           (x.fecha_plan between rg.desde and rg.hasta and x.fecha_plan <= h.d) as a_la_fecha,
           (pm.estatus not in ('completado', 'no_realizado') and pm.fecha_programada < h.lunes) as vencido
    from public.programa_mantenimiento pm
    cross join lateral (select coalesce(pm.fecha_original, pm.fecha_programada) as fecha_plan) x
    join public.equipos e on e.tenant_id = pm.tenant_id and e.id_equipo = pm.id_equipo
    cross join hoy h
    cross join rg
    where pm.tenant_id = (select private.tenant_actual())
      and e.estatus <> 'baja'
      and (p_almacen is null or e.id_almacen = p_almacen)
      and (p_responsable is null or pm.id_responsable = p_responsable)
      and (   (pm.fecha_original is null and pm.fecha_programada between rg.desde and rg.hasta)
           or (pm.fecha_original between rg.desde and rg.hasta)
           or (pm.estatus not in ('completado', 'no_realizado')
               and pm.fecha_programada < date_trunc('week', (now() at time zone 'America/Mexico_City'))::date))
  ), m as (
    select r.id_almacen, r.id_responsable,
           grouping(r.id_almacen) as g_alm, grouping(r.id_responsable) as g_resp,
           count(*) filter (where r.a_la_fecha) as programados,
           count(*) filter (where r.a_la_fecha and r.estatus = 'completado') as completados,
           count(*) filter (where r.a_la_fecha and r.estatus = 'completado'
                              and r.fecha_realizada <= date_trunc('week', r.fecha_plan)::date + 6) as a_tiempo,
           count(*) filter (where r.vencido) as vencidos,
           count(*) filter (where r.a_la_fecha and r.fecha_original is not null) as reprogramados,
           count(*) filter (where r.a_la_fecha and r.estatus = 'no_realizado') as no_realizados,
           count(*) filter (where r.en_periodo) as total
    from r
    group by grouping sets ((), (r.id_almacen), (r.id_responsable))
  ), avance as (
    select count(*) filter (where pm.fecha_programada between h.lunes and h.lunes + 6) as semana_total,
           count(*) filter (where pm.fecha_programada between h.lunes and h.lunes + 6 and pm.estatus = 'completado') as semana_completados,
           count(*) filter (where pm.fecha_programada >= h.mes and pm.fecha_programada < (h.mes + interval '1 month')::date) as mes_total,
           count(*) filter (where pm.fecha_programada >= h.mes and pm.fecha_programada < (h.mes + interval '1 month')::date
                              and pm.estatus = 'completado') as mes_completados
    from public.programa_mantenimiento pm
    join public.equipos e on e.tenant_id = pm.tenant_id and e.id_equipo = pm.id_equipo
    cross join hoy h
    where pm.tenant_id = (select private.tenant_actual())
      and e.estatus <> 'baja'
      and (p_almacen is null or e.id_almacen = p_almacen)
      and (p_responsable is null or pm.id_responsable = p_responsable)
      and pm.fecha_programada >= least(date_trunc('week', (now() at time zone 'America/Mexico_City'))::date,
                                       date_trunc('month', (now() at time zone 'America/Mexico_City'))::date)
      and pm.fecha_programada <= greatest(date_trunc('week', (now() at time zone 'America/Mexico_City'))::date + 6,
                                          (date_trunc('month', (now() at time zone 'America/Mexico_City')) + interval '1 month')::date)
  )
  select jsonb_build_object(
    'hoy', (select d from hoy),
    'totales', coalesce((select to_jsonb(x) - '{id_almacen,id_responsable,g_alm,g_resp}'::text[]
                         from m x where x.g_alm = 1 and x.g_resp = 1), '{}'::jsonb),
    'por_almacen', coalesce((select jsonb_agg((to_jsonb(x) - '{id_responsable,g_alm,g_resp}'::text[])
                                              || jsonb_build_object('nombre_almacen', a.nombre_almacen) order by a.nombre_almacen)
                             from m x left join public.almacenes a on a.id_almacen = x.id_almacen
                             where x.g_alm = 0), '[]'::jsonb),
    'por_responsable', coalesce((select jsonb_agg((to_jsonb(x) - '{id_almacen,g_alm,g_resp}'::text[])
                                                  || jsonb_build_object('responsable', u.nombre) order by u.nombre nulls first)
                                 from m x left join public.usuarios_perfiles u on u.id = x.id_responsable
                                 where x.g_resp = 0), '[]'::jsonb),
    'semana', (select jsonb_build_object('total', a.semana_total, 'completados', a.semana_completados) from avance a),
    'mes', (select jsonb_build_object('total', a.mes_total, 'completados', a.mes_completados) from avance a)
  )
$$;

-- Carga del programa: el equipo se busca por SAP o clave en la empresa y por nombre dentro de su planta; solo se
-- crean los que faltan. Los planes son de la empresa y se empatan por nombre.
create function public.cargar_programa_anual(p_datos jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ids jsonb;
  v_ins int; v_upd int; v_planes int; v_asig int; v_fichas int; v_prog int;
  v_resumen jsonb;
begin
  if not (select private.tiene_rol('{admin}')) then
    raise exception 'Solo el administrador puede cargar el programa anual' using errcode = '42501';
  end if;
  if jsonb_typeof(p_datos -> 'activos') is distinct from 'array' or jsonb_array_length(p_datos -> 'activos') = 0 then
    raise exception 'El programa no trae activos';
  end if;
  if jsonb_array_length(p_datos -> 'activos') > 20000 then
    raise exception 'Demasiados activos para una sola carga';
  end if;
  if p_datos ? 'programa' and jsonb_typeof(p_datos -> 'programa') is distinct from 'array' then
    raise exception 'Las fechas programadas no tienen el formato esperado';
  end if;
  if jsonb_array_length(coalesce(p_datos -> 'programa', '[]'::jsonb)) > 100000 then
    raise exception 'Demasiadas fechas programadas para una sola carga';
  end if;
  perform set_config('factory.carga_masiva', '1', true);

  with a as materialized (
    select x.i, x.alm, nullif(trim(x.sap), '') as sap,
           coalesce(nullif(left(trim(x.clave), 40), ''), case when x.cons is not null then 'EQ-' || x.cons end) as clave,
           trim(x.nombre) as nombre, x.cat, gen_random_uuid() as nuevo
    from jsonb_to_recordset(p_datos -> 'activos') as x(i int, alm uuid, sap text, cons int, clave text, nombre text, cat text)
  ), m as materialized (
    select a.*,
      coalesce(
        (select e.id_equipo from public.equipos e where a.sap is not null and e.sap_id = a.sap),
        (select e.id_equipo from public.equipos e where a.clave is not null and e.clave_id = a.clave),
        (select e.id_equipo from public.equipos e
          where e.id_almacen = a.alm and lower(e.nombre_equipo) = lower(a.nombre) limit 1)
      ) as existente
    from a
  ), ins as (
    insert into public.equipos (id_equipo, id_almacen, sap_id, clave_id, nombre_equipo, categoria)
    select m.nuevo, m.alm, m.sap, m.clave, m.nombre, m.cat
    from m where m.existente is null
    returning 1
  ), upd as (
    update public.equipos e
    set nombre_equipo = m.nombre, categoria = m.cat, id_almacen = m.alm, clave_id = coalesce(m.clave, e.clave_id)
    from m where e.id_equipo = m.existente
    returning 1
  )
  select jsonb_object_agg(m.i::text, coalesce(m.existente, m.nuevo)), (select count(*) from ins), (select count(*) from upd)
  into v_ids, v_ins, v_upd
  from m;

  with p as (
    select distinct on (lower(trim(x.n))) trim(x.n) as nombre, x.d as cada, nullif(trim(x.t), '') as tareas
    from jsonb_to_recordset(coalesce(p_datos -> 'planes', '[]'::jsonb)) as x(n text, d int, t text)
    where length(trim(x.n)) between 2 and 80 and x.d between 1 and 3650
  ), ins as (
    insert into public.planes_mantenimiento (nombre, tipo, cada_dias, tareas)
    select p.nombre, 'preventivo', p.cada, p.tareas from p
    on conflict (tenant_id, (lower(trim(both from nombre)))) do nothing
    returning 1
  )
  select count(*) into v_planes from ins;

  with x as (
    select (v_ids ->> r.i::text)::uuid as id_equipo, lower(trim(r.n)) as plan, r.f as desde
    from jsonb_to_recordset(coalesce(p_datos -> 'asignaciones', '[]'::jsonb)) as r(i int, n text, f date)
  ), ins as (
    insert into public.plan_equipos (id_plan, id_equipo, fecha_asignacion)
    select pm.id_plan, x.id_equipo, coalesce(x.desde, (now() at time zone 'America/Mexico_City')::date)
    from x join public.planes_mantenimiento pm on lower(trim(pm.nombre)) = x.plan
    where x.id_equipo is not null
    on conflict (id_plan, id_equipo) do nothing
    returning 1
  )
  select count(*) into v_asig from ins;

  with r as (
    select distinct (v_ids ->> x.i::text)::uuid as id_equipo, lower(trim(x.n)) as plan, x.f
    from jsonb_to_recordset(coalesce(p_datos -> 'programa', '[]'::jsonb)) as x(i int, n text, f date)
    where x.f between date '2000-01-01' and date '2100-12-31'
  ), ins as (
    insert into public.programa_mantenimiento (id_plan, id_equipo, fecha_programada, origen)
    select pe.id_plan, pe.id_equipo, r.f, 'programa-anual'
    from r
    join public.planes_mantenimiento pm on lower(trim(pm.nombre)) = r.plan
    join public.plan_equipos pe on pe.id_plan = pm.id_plan and pe.id_equipo = r.id_equipo
    where not exists (
      select 1 from public.programa_mantenimiento g
      where g.tenant_id = pe.tenant_id and g.id_plan = pe.id_plan and g.id_equipo = pe.id_equipo and g.fecha_original = r.f)
    on conflict (tenant_id, id_plan, id_equipo, fecha_programada) do nothing
    returning 1
  )
  select count(*) into v_prog from ins;

  with f as (
    select x.alm, x.ficha from jsonb_to_recordset(coalesce(p_datos -> 'fichas', '[]'::jsonb)) as x(alm uuid, ficha jsonb)
  ), upd as (
    -- lo capturado a mano (ficha.manual = ["andenes", "pasillos", …]) no se pisa; el archivo nunca marca 'manual'
    update public.almacenes a set ficha = coalesce(a.ficha, '{}'::jsonb) || case
        when jsonb_typeof(a.ficha -> 'manual') = 'array' and jsonb_array_length(a.ficha -> 'manual') > 0
          then (f.ficha - 'manual') - (array(select jsonb_array_elements_text(a.ficha -> 'manual')) || array['fuente', 'actualizado'])
        else f.ficha - 'manual'
      end
    from f where a.id_almacen = f.alm
    returning 1
  )
  select count(*) into v_fichas from upd;

  v_resumen := jsonb_build_object(
    'archivo', p_datos ->> 'archivo', 'equipos_nuevos', v_ins, 'equipos_actualizados', v_upd,
    'planes_nuevos', v_planes, 'asignaciones_nuevas', v_asig, 'programadas_nuevas', v_prog, 'fichas', v_fichas);
  perform private.bitacora_carga(v_resumen);
  return v_resumen;
end;
$$;

create function public.simular_programa_anual(p_datos jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_antes jsonb; v_existentes int;
  v_res jsonb; v_total int; v_cambios jsonb; v_agenda jsonb; v_por jsonb; v_programa jsonb;
begin
  if not (select private.tiene_rol('{admin}')) then
    raise exception 'Solo el administrador puede cargar el programa anual' using errcode = '42501';
  end if;

  select coalesce(jsonb_object_agg(e.id_equipo::text, jsonb_build_object('n', e.nombre_equipo, 'c', e.categoria, 'a', e.id_almacen)), '{}'::jsonb), count(*)
  into v_antes, v_existentes
  from public.equipos e;

  begin
    v_res := public.cargar_programa_anual(p_datos);

    with c as (
      select e.sap_id as sap, e.clave_id as clave, b.value ->> 'n' as nombre_antes, e.nombre_equipo as nombre,
             b.value ->> 'c' as cat_antes, e.categoria as cat, aa.nombre_almacen as alm_antes, an.nombre_almacen as alm
      from jsonb_each(v_antes) b
      join public.equipos e on e.id_equipo = (b.key)::uuid
      left join public.almacenes aa on aa.id_almacen = (b.value ->> 'a')::uuid
      left join public.almacenes an on an.id_almacen = e.id_almacen
      where e.nombre_equipo is distinct from b.value ->> 'n' or e.categoria is distinct from b.value ->> 'c'
         or e.id_almacen::text is distinct from b.value ->> 'a'
    )
    select (select count(*) from c),
           coalesce((select jsonb_agg(to_jsonb(x)) from (select * from c order by c.alm_antes, c.nombre_antes limit 300) x), '[]'::jsonb),
           (select jsonb_build_object('nombre', count(*) filter (where c.nombre is distinct from c.nombre_antes),
                                      'categoria', count(*) filter (where c.cat is distinct from c.cat_antes),
                                      'almacen', count(*) filter (where c.alm is distinct from c.alm_antes)) from c)
    into v_total, v_cambios, v_por;

    select jsonb_build_object(
      'vencidos', count(*) filter (where v.dias_restantes < 0),
      'proximos_30', count(*) filter (where v.dias_restantes between 0 and 30),
      'despues', count(*) filter (where v.dias_restantes > 30))
    into v_agenda
    from public.v_plan_equipos v where v.cada_dias is not null;

    select jsonb_build_object(
      'total', coalesce(sum(k.n), 0), 'desde', min(k.desde), 'hasta', max(k.hasta),
      'por_mes', coalesce(jsonb_object_agg(k.mes, k.n order by k.mes) filter (where k.mes is not null), '{}'::jsonb))
    into v_programa
    from (
      select to_char(g.fecha_programada, 'YYYY-MM') as mes, count(*) as n, min(g.fecha_programada) as desde, max(g.fecha_programada) as hasta
      from public.programa_mantenimiento g group by 1
    ) k;

    raise exception using errcode = 'FA001', message = 'simulacion';
  exception when sqlstate 'FA001' then
    null; -- todo lo de arriba se deshace; las variables conservan lo medido
  end;

  return v_res || jsonb_build_object('existentes_antes', v_existentes, 'cambios_total', v_total, 'cambios_por', v_por,
                                     'cambios', v_cambios, 'agenda', v_agenda, 'programa', v_programa);
end;
$$;

create function public.importar_historial_fallas(p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_total int := coalesce(jsonb_array_length(p_filas), 0);
  v_ins int;
  v_sin_clasificar uuid;
begin
  if v_tenant is null or not (select private.tiene_rol('{admin}')) then
    raise exception 'Solo el administrador puede importar historial' using errcode = '42501';
  end if;
  if v_total > 1000 then
    raise exception 'Máximo 1000 filas por bloque' using errcode = '22023';
  end if;

  perform set_config('factory.importando', '1', true);

  if exists (select 1 from jsonb_array_elements(p_filas) x
             where coalesce(x ->> 'id_origen', '') = '' and coalesce(x ->> 'fecha_cierre', '') <> '') then
    select id_origen into v_sin_clasificar from public.origenes_falla
    where tenant_id = v_tenant and nombre = 'Sin clasificar';
    if v_sin_clasificar is null then
      insert into public.origenes_falla (tenant_id, nombre, orden, activo)
      values (v_tenant, 'Sin clasificar', 999, false)
      returning id_origen into v_sin_clasificar;
    end if;
  end if;

  with f as (
    select * from jsonb_to_recordset(p_filas) as x(
      ref text, id_equipo uuid, id_almacen uuid, id_origen uuid, id_modo uuid,
      descripcion text, solicitante text, recibe text, fecha_ingreso timestamptz, fecha_cierre timestamptz)
  ), unicas as (
    select distinct on (coalesce(nullif(trim(f.ref), ''), gen_random_uuid()::text)) f.* from f
    where nullif(trim(f.ref), '') is null or not exists (
      select 1 from public.ordenes_mantenimiento o where o.tenant_id = v_tenant and o.ref_externa = trim(f.ref))
  ), validas as (
    select f.* from unicas f
    join public.equipos e on e.tenant_id = v_tenant and e.id_equipo = f.id_equipo
    where f.fecha_ingreso is not null
      and (f.fecha_cierre is null or f.fecha_cierre >= f.fecha_ingreso)
      and (f.id_almacen is null or exists (select 1 from public.almacenes a where a.tenant_id = v_tenant and a.id_almacen = f.id_almacen))
      and (f.id_origen is null or exists (select 1 from public.origenes_falla o where o.tenant_id = v_tenant and o.id_origen = f.id_origen))
      and (f.id_modo is null or exists (select 1 from public.modos_falla m where m.tenant_id = v_tenant and m.id_modo = f.id_modo))
      and (f.fecha_cierre is not null or not exists (
        select 1 from public.ordenes_mantenimiento o
        where o.tenant_id = v_tenant and o.id_equipo = f.id_equipo and o.estatus_orden in ('pendiente', 'asignada', 'en_proceso')))
    order by f.fecha_ingreso
  ), ins as (
    insert into public.ordenes_mantenimiento (
      tenant_id, folio_ticket, id_equipo, id_almacen, id_origen, id_modo,
      solicitante_nombre, recibe_nombre, descripcion_falla, estatus_orden, fecha_ingreso, fecha_cierre,
      ref_externa, importada, notas_cierre)
    select v_tenant, '', v.id_equipo, v.id_almacen,
      case when v.fecha_cierre is null then v.id_origen else coalesce(v.id_origen, v_sin_clasificar) end, v.id_modo,
      coalesce(nullif(trim(v.solicitante), ''), 'Sin dato'), nullif(trim(v.recibe), ''),
      coalesce(nullif(trim(v.descripcion), ''), 'Sin descripción'),
      case when v.fecha_cierre is null then 'pendiente'::public.estatus_orden else 'cerrada'::public.estatus_orden end,
      v.fecha_ingreso, v.fecha_cierre, nullif(trim(v.ref), ''), true,
      case when v.fecha_cierre is not null then 'Importada del historial' end
    from validas v
    on conflict (tenant_id, ref_externa) where ref_externa is not null do nothing
    returning 1
  )
  select count(*) into v_ins from ins;

  perform set_config('factory.importando', '', true);
  return jsonb_build_object('insertadas', v_ins, 'omitidas', v_total - v_ins);
end;
$$;

revoke execute on function public.eliminar_usuario(uuid) from public, anon;
revoke execute on function public.resumen_ordenes() from public, anon;
revoke execute on function public.tendencia_ordenes(text, integer) from public, anon;
revoke execute on function public.distribucion_origen(uuid, timestamptz, timestamptz) from public, anon;
revoke execute on function public.indicadores(uuid, uuid, timestamptz, timestamptz, uuid) from public, anon;
revoke execute on function public.top_fallas(uuid, timestamptz, timestamptz, integer) from public, anon;
revoke execute on function public.resumen_programa(date, date, uuid, uuid) from public, anon;
revoke execute on function public.cargar_programa_anual(jsonb) from public, anon;
revoke execute on function public.simular_programa_anual(jsonb) from public, anon;
revoke execute on function public.importar_historial_fallas(jsonb) from public, anon;
grant execute on function public.eliminar_usuario(uuid) to authenticated;
grant execute on function public.resumen_ordenes() to authenticated;
grant execute on function public.tendencia_ordenes(text, integer) to authenticated;
grant execute on function public.distribucion_origen(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.indicadores(uuid, uuid, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.top_fallas(uuid, timestamptz, timestamptz, integer) to authenticated;
grant execute on function public.resumen_programa(date, date, uuid, uuid) to authenticated;
grant execute on function public.cargar_programa_anual(jsonb) to authenticated;
grant execute on function public.simular_programa_anual(jsonb) to authenticated;
grant execute on function public.importar_historial_fallas(jsonb) to authenticated;

-- 6. Políticas: una sola permisiva por tabla, rol y acción (mismas condiciones) --------------------------------------
-- Antes, la política "escribir" (for all) también aplicaba a SELECT; su condición ya estaba contenida en la de lectura.

drop policy plan_equipos_escribir on public.plan_equipos;
create policy plan_equipos_insert on public.plan_equipos for insert to authenticated
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')));
create policy plan_equipos_update on public.plan_equipos for update to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')))
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')));
create policy plan_equipos_delete on public.plan_equipos for delete to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')));

drop policy planes_escribir on public.planes_mantenimiento;
create policy planes_insert on public.planes_mantenimiento for insert to authenticated
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')));
create policy planes_update on public.planes_mantenimiento for update to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')))
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')));
create policy planes_delete on public.planes_mantenimiento for delete to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')));

drop policy usuarios_almacenes_escribir on public.usuarios_almacenes;
create policy usuarios_almacenes_insert on public.usuarios_almacenes for insert to authenticated
  with check (
    tenant_id = (select private.tenant_actual())
    and ((select private.almacenes_propios()) is null or almacen_id = any ((select private.almacenes_propios())::uuid[]))
    and exists (select 1 from public.almacenes a
                where a.id_almacen = usuarios_almacenes.almacen_id and a.tenant_id = (select private.tenant_actual()))
    and exists (select 1 from public.usuarios_perfiles u
                where u.id = usuarios_almacenes.usuario_id and u.tenant_id = (select private.tenant_actual())
                  and u.id <> (select auth.uid()) and u.rol = any ((select private.roles_que_otorgo())::public.rol_usuario[])));
create policy usuarios_almacenes_update on public.usuarios_almacenes for update to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and ((select private.almacenes_propios()) is null or almacen_id = any ((select private.almacenes_propios())::uuid[]))
    and exists (select 1 from public.usuarios_perfiles u
                where u.id = usuarios_almacenes.usuario_id and u.tenant_id = (select private.tenant_actual())
                  and u.id <> (select auth.uid()) and u.rol = any ((select private.roles_que_otorgo())::public.rol_usuario[])))
  with check (
    tenant_id = (select private.tenant_actual())
    and ((select private.almacenes_propios()) is null or almacen_id = any ((select private.almacenes_propios())::uuid[]))
    and exists (select 1 from public.almacenes a
                where a.id_almacen = usuarios_almacenes.almacen_id and a.tenant_id = (select private.tenant_actual()))
    and exists (select 1 from public.usuarios_perfiles u
                where u.id = usuarios_almacenes.usuario_id and u.tenant_id = (select private.tenant_actual())
                  and u.id <> (select auth.uid()) and u.rol = any ((select private.roles_que_otorgo())::public.rol_usuario[])));
create policy usuarios_almacenes_delete on public.usuarios_almacenes for delete to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and ((select private.almacenes_propios()) is null or almacen_id = any ((select private.almacenes_propios())::uuid[]))
    and exists (select 1 from public.usuarios_perfiles u
                where u.id = usuarios_almacenes.usuario_id and u.tenant_id = (select private.tenant_actual())
                  and u.id <> (select auth.uid()) and u.rol = any ((select private.roles_que_otorgo())::public.rol_usuario[])));

-- Perfiles: el admin edita a cualquiera de su empresa; los demás, por jerarquía (a otros, con roles que otorgan).
drop policy perfiles_update on public.usuarios_perfiles;
drop policy perfiles_update_jerarquia on public.usuarios_perfiles;
create policy perfiles_update on public.usuarios_perfiles for update to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'))
         or (id <> (select auth.uid()) and rol = any ((select private.roles_que_otorgo())::public.rol_usuario[]))))
  with check (
    tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'))
         or rol = any ((select private.roles_que_otorgo())::public.rol_usuario[])));

-- 7. Respaldos: sus columnas de pilar pasan a texto (mismos valores) y se borra el tipo -----------------------------

do $$
declare
  r record;
begin
  for r in
    select c.relname, a.attname, t.typname
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_type t on t.oid = a.atttypid
    where n.nspname = 'private' and c.relkind = 'r' and c.relname like 'respaldo\_%'
      and a.attnum > 0 and not a.attisdropped
      and a.atttypid in ('public.pilar'::regtype, 'public.pilar[]'::regtype)
  loop
    execute format('alter table private.%I alter column %I type %s using %I::%s',
                   r.relname, r.attname,
                   case when r.typname = '_pilar' then 'text[]' else 'text' end,
                   r.attname,
                   case when r.typname = '_pilar' then 'text[]' else 'text' end);
  end loop;
end;
$$;

drop type public.pilar;

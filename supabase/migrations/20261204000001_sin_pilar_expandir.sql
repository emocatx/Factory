-- Sin pilar, paso 1 de 3 ("expandir"). La planta (almacén) queda como único eje; el pilar deja de limitar.
-- Compatible con el código actual (sigue mandando pilar) y con el código nuevo (ya no lo manda):
--   * Las columnas de pilar pasan a opcionales; no se borra nada (eso es el paso 3, "contraer").
--   * Cada función pública con p_pilar lo recibe con default null; null significa "todos". Misma firma, sin sobrecargas.
--   * Las vistas no cambian: conservan sus columnas (pilar puede salir null).
--   * pilares_actuales() devuelve todos los pilares a cualquier usuario activo; las políticas quedan por empresa,
--     rol y planta (almacenes_actuales()).
--   * Un solo consecutivo de folios por empresa: los nuevos son OT-00001…, continuando desde el máximo actual;
--     los folios viejos (MOV-…) se conservan.
--   * Las líneas de dorsales quedan sin uso: la orden siempre lleva equipo. La tabla lineas_dorsales no se borra.
--   * Modos y orígenes de falla y planes son de toda la empresa (nombre de plan único por empresa).

-- 1. Columnas de pilar opcionales --------------------------------------------------------------------------------

alter table public.equipos alter column tipo_pilar drop not null;
alter table public.ordenes_mantenimiento alter column pilar drop not null;
alter table public.planes_mantenimiento alter column pilar drop not null;
alter table public.programa_mantenimiento alter column pilar drop not null;
-- El código nuevo ya no escribe pilares de usuario ni de empresa: opcionales, con su default de siempre.
alter table public.usuarios_perfiles alter column pilares drop not null;
alter table public.tenants alter column pilares_activos drop not null;

-- 2. Reglas de la orden: siempre con equipo (mismos nombres, para que `traducir` las siga reconociendo) -----------

alter table public.ordenes_mantenimiento drop constraint orden_destino_valido;
alter table public.ordenes_mantenimiento add constraint orden_destino_valido check (id_equipo is not null);
alter table public.ordenes_mantenimiento drop constraint orden_cierre_completo;
alter table public.ordenes_mantenimiento add constraint orden_cierre_completo
  check (estatus_orden <> 'cerrada' or (fecha_cierre is not null and id_origen is not null));

-- 3. Nombre de plan único por empresa (la tabla está vacía; mismo nombre de índice para `traducir`) --------------

drop index public.planes_nombre_unq;
create unique index planes_nombre_unq on public.planes_mantenimiento (tenant_id, lower(trim(both from nombre)));

-- 4. Pilares: todos para cualquier usuario activo ----------------------------------------------------------------

create or replace function private.pilares_actuales()
returns public.pilar[] language sql stable security definer set search_path = '' as $$
  select '{moviles,dorsales,criticos,infraestructura}'::public.pilar[]
  from public.usuarios_perfiles p where p.id = (select auth.uid()) and p.activo
$$;

-- 5. Folio: un consecutivo por empresa con prefijo OT ------------------------------------------------------------

create table private.folio_empresa (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  ultimo integer not null
);
alter table private.folio_empresa enable row level security; -- solo la usa siguiente_folio (security definer)
revoke all on private.folio_empresa from public, anon, authenticated;

-- Arranca en el máximo actual: el mayor consecutivo de cualquier pilar y el mayor número de folio ya usado.
insert into private.folio_empresa (tenant_id, ultimo)
select x.tenant_id, max(x.n)
from (
  select s.tenant_id, s.ultimo as n from private.folio_secuencias s
  union all
  select o.tenant_id, substring(o.folio_ticket from '-(\d{1,9})$')::integer
  from public.ordenes_mantenimiento o where o.folio_ticket ~ '^[A-Z]{2,3}-\d{1,9}$'
) x
group by x.tenant_id;

-- p_pilar ya no cuenta: se conserva en la firma para no romper a quien lo pase.
create or replace function private.siguiente_folio(p_tenant uuid, p_pilar public.pilar default null)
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
revoke all on function private.siguiente_folio(uuid, public.pilar) from public, anon, authenticated;

-- 6. Trigger de órdenes: sin exigir pilar ni línea; el pilar (si lo hay) se hereda del equipo --------------------

create or replace function private.ordenes_antes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_almacen uuid;
  v_pilar public.pilar;
  v_uid uuid := (select auth.uid());
begin
  if new.id_equipo is not null then
    select e.id_almacen, e.tipo_pilar into v_almacen, v_pilar
    from public.equipos e where e.tenant_id = new.tenant_id and e.id_equipo = new.id_equipo;
  end if;

  if tg_op = 'INSERT' and coalesce(current_setting('factory.importando', true), '') = '1'
     and (select private.tiene_rol('{admin}')) then
    new.folio_ticket := coalesce(nullif(upper(trim(coalesce(new.folio_ticket, ''))), ''),
                                 private.siguiente_folio(new.tenant_id));
    new.pilar := coalesce(new.pilar, v_pilar);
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
    new.pilar := coalesce(new.pilar, v_pilar);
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
  else
    new.tenant_id      := old.tenant_id;
    new.id_orden       := old.id_orden;
    new.pilar          := old.pilar;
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

-- 7. Políticas: empresa, rol y planta; el pilar ya no limita ----------------------------------------------------

drop policy bitacora_select on public.bitacora;
create policy bitacora_select on public.bitacora for select to authenticated
  using (tenant_id = (select private.tenant_actual()));

drop policy ordenes_insert on public.ordenes_mantenimiento;
create policy ordenes_insert on public.ordenes_mantenimiento for insert to authenticated
  with check (
    tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,tecnico,operaciones}'))
    and (id_almacen is null or (select private.almacenes_actuales()) is null
         or id_almacen = any ((select private.almacenes_actuales())::uuid[])));

drop policy ordenes_select on public.ordenes_mantenimiento;
create policy ordenes_select on public.ordenes_mantenimiento for select to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and (id_almacen is null or (select private.almacenes_actuales()) is null
         or id_almacen = any ((select private.almacenes_actuales())::uuid[])));

drop policy ordenes_update on public.ordenes_mantenimiento;
create policy ordenes_update on public.ordenes_mantenimiento for update to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,tecnico}'))
    and (id_almacen is null or (select private.almacenes_actuales()) is null
         or id_almacen = any ((select private.almacenes_actuales())::uuid[])))
  with check (
    tenant_id = (select private.tenant_actual())
    and (id_almacen is null or (select private.almacenes_actuales()) is null
         or id_almacen = any ((select private.almacenes_actuales())::uuid[])));

drop policy planes_escribir on public.planes_mantenimiento;
create policy planes_escribir on public.planes_mantenimiento for all to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')))
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor,coordinador}')));

drop policy planes_select on public.planes_mantenimiento;
create policy planes_select on public.planes_mantenimiento for select to authenticated
  using (tenant_id = (select private.tenant_actual()));

drop policy programa_select on public.programa_mantenimiento;
create policy programa_select on public.programa_mantenimiento for select to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and ((select private.almacenes_actuales()) is null or exists (
      select 1 from public.equipos e
      where e.id_equipo = programa_mantenimiento.id_equipo
        and e.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));

drop policy programa_delete on public.programa_mantenimiento;
create policy programa_delete on public.programa_mantenimiento for delete to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin}'))
    and ((select private.almacenes_actuales()) is null or exists (
      select 1 from public.equipos e
      where e.id_equipo = programa_mantenimiento.id_equipo
        and e.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));

drop policy programa_insert on public.programa_mantenimiento;
create policy programa_insert on public.programa_mantenimiento for insert to authenticated
  with check (
    tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin}'))
    and estatus = 'programado' and id_responsable is null and fecha_realizada is null and fecha_original is null
    and exists (select 1 from public.planes_mantenimiento p
                where p.tenant_id = programa_mantenimiento.tenant_id and p.id_plan = programa_mantenimiento.id_plan)
    and exists (select 1 from public.equipos e
                where e.tenant_id = programa_mantenimiento.tenant_id and e.id_equipo = programa_mantenimiento.id_equipo
                  and ((select private.almacenes_actuales()) is null
                       or e.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));

-- Jerarquía: sin la condición de pilares (que ya siempre se cumplía); queda empresa + roles que otorga.
drop policy perfiles_update_jerarquia on public.usuarios_perfiles;
create policy perfiles_update_jerarquia on public.usuarios_perfiles for update to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and id <> (select auth.uid())
    and rol = any ((select private.roles_que_otorgo())::public.rol_usuario[]))
  with check (
    tenant_id = (select private.tenant_actual())
    and rol = any ((select private.roles_que_otorgo())::public.rol_usuario[]));

-- 8. Funciones privadas que filtraban por pilar -----------------------------------------------------------------

create or replace function private.asignar_programa(p_ids uuid[], p_responsable uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tenant  uuid := (select private.tenant_actual());
  v_alm     uuid[] := (select private.almacenes_actuales());
  v_resp    public.usuarios_perfiles;
  v_alcance boolean;
  v_n       integer;
begin
  if v_tenant is null or not (select private.tiene_rol('{admin,supervisor,coordinador}')) then
    raise exception 'No tienes permiso para asignar el programa' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Elige al menos un servicio' using errcode = '22023'; end if;
  if cardinality(p_ids) > 2000 then raise exception 'Demasiados servicios en una sola asignación' using errcode = '22023'; end if;

  select u.* into v_resp from public.usuarios_perfiles u
  where u.id = p_responsable and u.tenant_id = v_tenant and u.activo and u.rol in ('tecnico', 'supervisor');
  if v_resp.id is null then
    raise exception 'El responsable debe ser un técnico o supervisor activo de la empresa' using errcode = '22023';
  end if;
  select coalesce(t.alcance_por_almacen, false) into v_alcance from public.tenants t where t.id = v_tenant;

  update public.programa_mantenimiento pm
  set id_responsable = v_resp.id, estatus = 'asignado'
  from public.equipos e
  where pm.id = any (p_ids)
    and pm.tenant_id = v_tenant
    and e.tenant_id = v_tenant and e.id_equipo = pm.id_equipo
    and (v_alm is null or e.id_almacen = any (v_alm))
    and (not v_alcance or v_resp.todos_almacenes or exists (
      select 1 from public.usuarios_almacenes ua
      where ua.usuario_id = v_resp.id and ua.almacen_id = e.id_almacen and (ua.vigente_hasta is null or ua.vigente_hasta >= current_date)))
    and pm.estatus in ('programado', 'reprogramado', 'asignado');
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'Ninguno de esos servicios se puede asignar a esa persona' using errcode = 'FA002';
  end if;
  return v_n;
end;
$$;

create or replace function private.cambiar_estatus_programa(p_ids uuid[], p_estatus text, p_fecha date, p_motivo text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_tenant  uuid := (select private.tenant_actual());
  v_rol     public.rol_usuario := (select private.rol_actual());
  v_alm     uuid[] := (select private.almacenes_actuales());
  v_hoy     date := (now() at time zone 'America/Mexico_City')::date;
  v_editor  boolean;
  v_atras   integer;
  v_adelante integer;
  v_motivo  text := nullif(trim(p_motivo), '');
  v_fecha   date;
  v_n       integer;
begin
  if v_tenant is null or v_rol is null or v_rol not in ('admin', 'supervisor', 'coordinador', 'tecnico') then
    raise exception 'No tienes permiso para cambiar el programa' using errcode = '42501';
  end if;
  v_editor := v_rol in ('admin', 'supervisor', 'coordinador');
  v_atras := case when v_editor then 90 else 7 end;
  v_adelante := case when v_editor then 366 else 30 end;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Elige al menos un servicio' using errcode = '22023'; end if;
  if cardinality(p_ids) > 2000 then raise exception 'Demasiados servicios en un solo cambio' using errcode = '22023'; end if;
  if p_estatus is null or p_estatus not in ('programado', 'en_ejecucion', 'completado', 'reprogramado', 'no_realizado') then
    raise exception 'Estatus inválido' using errcode = '22023';
  end if;
  if p_estatus = 'programado' and not v_editor then
    raise exception 'Solo un supervisor, coordinador o administrador puede regresar un servicio a programado' using errcode = '42501';
  end if;
  if length(v_motivo) > 300 then raise exception 'El motivo es demasiado largo (máximo 300 caracteres)' using errcode = '22023'; end if;

  if p_estatus = 'completado' then
    v_fecha := coalesce(p_fecha, v_hoy);
    if v_fecha > v_hoy then raise exception 'La fecha de realización no puede ser futura' using errcode = '22023'; end if;
    if v_fecha < v_hoy - v_atras then
      raise exception 'La fecha de realización no puede ser de hace más de % días', v_atras using errcode = '22023';
    end if;
  elsif p_estatus = 'reprogramado' then
    if p_fecha is null then raise exception 'Indica la nueva fecha' using errcode = '22023'; end if;
    if p_fecha < v_hoy then raise exception 'La nueva fecha no puede ser anterior a hoy' using errcode = '22023'; end if;
    if p_fecha > v_hoy + v_adelante then
      raise exception 'La nueva fecha no puede ser a más de % días', v_adelante using errcode = '22023';
    end if;
    if v_motivo is null then raise exception 'Indica el motivo de la reprogramación' using errcode = '22023'; end if;
  elsif p_estatus = 'no_realizado' and v_motivo is null then
    raise exception 'Indica por qué no se realizó' using errcode = '22023';
  end if;

  with f as (
    select pm.id
    from public.programa_mantenimiento pm
    join public.equipos e on e.tenant_id = pm.tenant_id and e.id_equipo = pm.id_equipo
    where pm.id = any (p_ids)
      and pm.tenant_id = v_tenant
      and (v_alm is null or e.id_almacen = any (v_alm))
      and (v_editor or (pm.id_responsable = v_uid and pm.estatus in ('asignado', 'en_ejecucion', 'reprogramado')))
    for update of pm
  ), u as (
    update public.programa_mantenimiento pm set
      estatus          = p_estatus,
      fecha_realizada  = case when p_estatus = 'completado' then v_fecha end,
      fecha_original   = case when p_estatus = 'reprogramado' then coalesce(pm.fecha_original, pm.fecha_programada) else pm.fecha_original end,
      fecha_programada = case when p_estatus = 'reprogramado' then p_fecha else pm.fecha_programada end,
      motivo           = case when p_estatus in ('reprogramado', 'no_realizado') then v_motivo else coalesce(v_motivo, pm.motivo) end,
      id_responsable   = case when p_estatus = 'programado' then null else pm.id_responsable end
    from f
    where pm.id = f.id
    returning pm.tenant_id, pm.id_plan, pm.id_equipo
  ), pe as (
    update public.plan_equipos x
    set ultimo_servicio = greatest(x.ultimo_servicio, v_fecha)
    from (select distinct u.tenant_id, u.id_plan, u.id_equipo from u) d
    where p_estatus = 'completado'
      and x.tenant_id = d.tenant_id and x.id_plan = d.id_plan and x.id_equipo = d.id_equipo
    returning 1
  )
  select count(*) into v_n from u;

  if v_n = 0 then
    raise exception 'No puedes cambiar estos servicios' using errcode = 'FA002';
  end if;
  return v_n;
end;
$$;

-- Alta de usuario: los pilares en app_metadata son opcionales (si no vienen o no son lista, el default de la columna).
create or replace function private.nuevo_usuario_auth()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := nullif(new.raw_app_meta_data ->> 'tenant_id', '')::uuid;
  v_n integer;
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
    get diagnostics v_n = row_count;
    if v_n > 0 and jsonb_typeof(new.raw_app_meta_data -> 'pilares') = 'array' then
      update public.usuarios_perfiles p
      set pilares = (select array_agg(x::public.pilar) from jsonb_array_elements_text(new.raw_app_meta_data -> 'pilares') x)
      where p.id = new.id and jsonb_array_length(new.raw_app_meta_data -> 'pilares') > 0;
    end if;
  end if;
  return new;
end;
$$;

-- Empresas nuevas: modos de falla de toda la empresa (sin pilar).
create or replace function private.sembrar_origenes(p_tenant uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.origenes_falla (tenant_id, nombre, pilares, orden) values
    (p_tenant, 'Desgaste natural',        null, 10),
    (p_tenant, 'Mala operación',          null, 20),
    (p_tenant, 'Desgaste forzado',        null, 30),
    (p_tenant, 'Falta de mantenimiento',  null, 40),
    (p_tenant, 'Diseño',                  null, 50),
    (p_tenant, 'Error humano',            null, 60),
    (p_tenant, 'Agente externo',          null, 70)
  on conflict do nothing;
  insert into public.modos_falla (tenant_id, nombre, pilares, orden) values
    (p_tenant, 'Ruedas / llantas',            null, 10),
    (p_tenant, 'Sistema hidráulico',          null, 20),
    (p_tenant, 'Batería / cargador',          null, 30),
    (p_tenant, 'Frenos',                      null, 40),
    (p_tenant, 'Tracción / transmisión',      null, 50),
    (p_tenant, 'Mástil / horquillas',         null, 60),
    (p_tenant, 'Banda / rodillos',            null, 70),
    (p_tenant, 'Motor / reductor',            null, 80),
    (p_tenant, 'Sensores / fotoceldas',       null, 90),
    (p_tenant, 'Control / PLC',               null, 100),
    (p_tenant, 'Estructura / guardas',        null, 110),
    (p_tenant, 'Respaldo de energía',         null, 120),
    (p_tenant, 'Climatización',               null, 130),
    (p_tenant, 'Hidráulico / sanitario',      null, 140),
    (p_tenant, 'Obra civil / estructura',     null, 150),
    (p_tenant, 'Puertas / andenes',           null, 160),
    (p_tenant, 'Iluminación',                 null, 170),
    (p_tenant, 'Sistema eléctrico',           null, 180),
    (p_tenant, 'Otro',                        null, 999)
  on conflict do nothing;
$$;

-- 9. Funciones públicas: p_pilar default null (null = todos) ----------------------------------------------------

create or replace function public.cancelar_orden(p_id_orden uuid, p_motivo text)
returns public.ordenes_mantenimiento language plpgsql security definer set search_path = '' as $$
declare
  v public.ordenes_mantenimiento;
  v_uid uuid := (select auth.uid());
  v_rol public.rol_usuario := (select private.rol_actual());
  v_alm uuid[] := (select private.almacenes_actuales());
begin
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo de cancelación'; end if;
  update public.ordenes_mantenimiento o
  set estatus_orden = 'cancelada', motivo_cancelacion = trim(p_motivo)
  where o.id_orden = p_id_orden
    and o.tenant_id = (select private.tenant_actual())
    and (o.id_almacen is null or v_alm is null or o.id_almacen = any (v_alm))
    and o.estatus_orden in ('pendiente', 'asignada', 'en_proceso')
    and (v_rol in ('admin', 'supervisor', 'coordinador') or (o.solicitante_id = v_uid and o.estatus_orden = 'pendiente'))
  returning * into v;
  if v.id_orden is null then raise exception 'No puedes cancelar esta orden'; end if;
  return v;
end;
$$;

create or replace function public.distribucion_origen(p_pilar public.pilar default null, p_id_linea uuid default null,
  p_desde timestamptz default null, p_hasta timestamptz default null)
returns table (id_origen uuid, nombre text, fallas bigint, pct numeric, horas_paro numeric)
language sql stable set search_path = '' as $$
  with ord as (
    select o.* from public.ordenes_mantenimiento o
    where (p_pilar is null or o.pilar = p_pilar) and o.estatus_orden <> 'cancelada'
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

create or replace function public.indicadores(p_pilar public.pilar default null, p_id_linea uuid default null,
  p_id_equipo uuid default null, p_desde timestamptz default null, p_hasta timestamptz default null,
  p_id_almacen uuid default null)
returns table (activos_evaluados integer, ingresos bigint, cerradas bigint, en_paro bigint, horas_periodo numeric,
  horas_base numeric, horas_paro numeric, horas_paro_cerradas numeric, horas_operativas numeric, mttr_horas numeric,
  mtbf_horas numeric, disponibilidad_pct numeric, meta_mttr_horas numeric, meta_mtbf_horas numeric,
  meta_disponibilidad_pct numeric)
language sql stable set search_path = '' as $$
  with ord as (
    select o.* from public.ordenes_mantenimiento o
    where (p_pilar is null or o.pilar = p_pilar) and o.estatus_orden <> 'cancelada'
      and (p_id_linea is null or o.id_linea = p_id_linea)
      and (p_id_equipo is null or o.id_equipo = p_id_equipo)
      and (p_id_almacen is null or o.id_almacen = p_id_almacen)
  ),
  ventana as (
    select coalesce(p_desde, (select min(fecha_ingreso) from ord), now()) as desde,
           least(coalesce(p_hasta, now()), now()) as hasta
  ),
  activos as (
    select case when p_id_equipo is not null then 1 else greatest(
      (select count(*) from public.equipos e
        where (p_pilar is null or e.tipo_pilar = p_pilar) and e.estatus <> 'baja'
          and (p_id_linea is null or e.id_linea = p_id_linea)
          and (p_id_almacen is null or e.id_almacen = p_id_almacen))::integer,
      case when p_pilar = 'dorsales' and p_id_almacen is null then
        (select count(*) from public.lineas_dorsales l where l.activo and (p_id_linea is null or l.id_linea = p_id_linea))::integer
      else 0 end) end as n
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

create or replace function public.top_fallas(p_pilar public.pilar default null, p_id_linea uuid default null,
  p_desde timestamptz default null, p_hasta timestamptz default null, p_limite integer default 5)
returns table (id_equipo uuid, id_linea uuid, nombre text, sap_id text, nombre_linea text, fallas bigint, pct numeric,
  horas_paro numeric)
language sql stable set search_path = '' as $$
  with ord as (
    select o.* from public.ordenes_mantenimiento o
    where (p_pilar is null or o.pilar = p_pilar) and o.estatus_orden <> 'cancelada'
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

-- p_desde / p_hasta reciben default (requisito de Postgres al dar default a p_pilar); sin ellos, el año en curso.
create or replace function public.resumen_programa(p_pilar public.pilar default null, p_desde date default null,
  p_hasta date default null, p_almacen uuid default null, p_responsable uuid default null)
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
      and (p_pilar is null or pm.pilar = p_pilar)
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
      and (p_pilar is null or pm.pilar = p_pilar)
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

-- Carga del programa. Con p_pilar null: el equipo se busca por SAP o clave en toda la empresa (son únicos por
-- empresa) y por nombre dentro de su planta, sin mirar el pilar; solo se crean los que faltan (sin pilar).
-- Los planes son de la empresa: se empatan por nombre sin importar el pilar.
create or replace function public.cargar_programa_anual(p_pilar public.pilar default null, p_datos jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ids jsonb;
  v_ins int; v_upd int; v_ajeno int; v_planes int; v_asig int; v_fichas int; v_prog int;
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
           coalesce(nullif(left(trim(x.clave), 40), ''),
                    case when x.cons is not null then coalesce(upper(left(p_pilar::text, 3)), 'EQ') || '-' || x.cons end) as clave,
           trim(x.nombre) as nombre, x.cat, gen_random_uuid() as nuevo
    from jsonb_to_recordset(p_datos -> 'activos') as x(i int, alm uuid, sap text, cons int, clave text, nombre text, cat text)
  ), m as materialized (
    select a.*,
      coalesce(
        (select e.id_equipo from public.equipos e
          where a.sap is not null and e.sap_id = a.sap and (p_pilar is null or e.tipo_pilar = p_pilar)),
        (select e.id_equipo from public.equipos e
          where a.clave is not null and e.clave_id = a.clave and (p_pilar is null or e.tipo_pilar = p_pilar)),
        (select e.id_equipo from public.equipos e
          where (p_pilar is null or e.tipo_pilar = p_pilar) and e.id_almacen = a.alm
            and lower(e.nombre_equipo) = lower(a.nombre) limit 1)
      ) as existente,
      (p_pilar is not null and a.sap is not null
        and exists (select 1 from public.equipos e where e.sap_id = a.sap and e.tipo_pilar is distinct from p_pilar)) as sap_ajeno
    from a
  ), ins as (
    insert into public.equipos (id_equipo, id_almacen, sap_id, clave_id, nombre_equipo, tipo_pilar, categoria)
    select m.nuevo, m.alm, case when m.sap_ajeno then null else m.sap end, m.clave, m.nombre, p_pilar, m.cat
    from m where m.existente is null
    returning 1
  ), upd as (
    update public.equipos e
    set nombre_equipo = m.nombre, categoria = m.cat, id_almacen = m.alm, clave_id = coalesce(m.clave, e.clave_id)
    from m where e.id_equipo = m.existente
    returning 1
  )
  select jsonb_object_agg(m.i::text, coalesce(m.existente, m.nuevo)), (select count(*) from ins), (select count(*) from upd),
         count(*) filter (where m.sap_ajeno)
  into v_ids, v_ins, v_upd, v_ajeno
  from m;

  with p as (
    select distinct on (lower(trim(x.n))) trim(x.n) as nombre, x.d as cada, nullif(trim(x.t), '') as tareas
    from jsonb_to_recordset(coalesce(p_datos -> 'planes', '[]'::jsonb)) as x(n text, d int, t text)
    where length(trim(x.n)) between 2 and 80 and x.d between 1 and 3650
  ), ins as (
    insert into public.planes_mantenimiento (pilar, nombre, tipo, cada_dias, tareas)
    select p_pilar, p.nombre, 'preventivo', p.cada, p.tareas from p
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
    insert into public.programa_mantenimiento (pilar, id_plan, id_equipo, fecha_programada, origen)
    select p_pilar, pe.id_plan, pe.id_equipo, r.f, 'programa-anual'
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
    'archivo', p_datos ->> 'archivo', 'equipos_nuevos', v_ins, 'equipos_actualizados', v_upd, 'sap_en_otro_pilar', v_ajeno,
    'planes_nuevos', v_planes, 'asignaciones_nuevas', v_asig, 'programadas_nuevas', v_prog, 'fichas', v_fichas);
  perform private.bitacora_carga(p_pilar, v_resumen);
  return v_resumen;
end;
$$;

create or replace function public.simular_programa_anual(p_pilar public.pilar default null, p_datos jsonb default null)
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
  from public.equipos e where p_pilar is null or e.tipo_pilar = p_pilar;

  begin
    v_res := public.cargar_programa_anual(p_pilar, p_datos);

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
    from public.v_plan_equipos v where (p_pilar is null or v.pilar = p_pilar) and v.cada_dias is not null;

    select jsonb_build_object(
      'total', coalesce(sum(k.n), 0), 'desde', min(k.desde), 'hasta', max(k.hasta),
      'por_mes', coalesce(jsonb_object_agg(k.mes, k.n order by k.mes) filter (where k.mes is not null), '{}'::jsonb))
    into v_programa
    from (
      select to_char(g.fecha_programada, 'YYYY-MM') as mes, count(*) as n, min(g.fecha_programada) as desde, max(g.fecha_programada) as hasta
      from public.programa_mantenimiento g where p_pilar is null or g.pilar = p_pilar group by 1
    ) k;

    raise exception using errcode = 'FA001', message = 'simulacion';
  exception when sqlstate 'FA001' then
    null; -- todo lo de arriba se deshace; las variables conservan lo medido
  end;

  return v_res || jsonb_build_object('existentes_antes', v_existentes, 'cambios_total', v_total, 'cambios_por', v_por,
                                     'cambios', v_cambios, 'agenda', v_agenda, 'programa', v_programa);
end;
$$;

-- Historial: con p_pilar null acepta equipos de cualquier pilar de la empresa; la orden hereda el pilar del equipo.
create or replace function public.importar_historial_fallas(p_pilar public.pilar default null, p_filas jsonb default null)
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
    select f.*, e.tipo_pilar as pilar_equipo from unicas f
    join public.equipos e on e.tenant_id = v_tenant and e.id_equipo = f.id_equipo
                         and (p_pilar is null or e.tipo_pilar = p_pilar)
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
      tenant_id, pilar, folio_ticket, id_equipo, id_almacen, id_origen, id_modo,
      solicitante_nombre, recibe_nombre, descripcion_falla, estatus_orden, fecha_ingreso, fecha_cierre,
      ref_externa, importada, notas_cierre)
    select v_tenant, coalesce(p_pilar, v.pilar_equipo), '', v.id_equipo, v.id_almacen,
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

-- 10. Permisos de las funciones públicas tocadas (create or replace los conserva; se reafirman) -----------------

revoke execute on function public.cancelar_orden(uuid, text) from public, anon;
revoke execute on function public.distribucion_origen(public.pilar, uuid, timestamptz, timestamptz) from public, anon;
revoke execute on function public.indicadores(public.pilar, uuid, uuid, timestamptz, timestamptz, uuid) from public, anon;
revoke execute on function public.top_fallas(public.pilar, uuid, timestamptz, timestamptz, integer) from public, anon;
revoke execute on function public.resumen_programa(public.pilar, date, date, uuid, uuid) from public, anon;
revoke execute on function public.cargar_programa_anual(public.pilar, jsonb) from public, anon;
revoke execute on function public.simular_programa_anual(public.pilar, jsonb) from public, anon;
revoke execute on function public.importar_historial_fallas(public.pilar, jsonb) from public, anon;
grant execute on function public.cancelar_orden(uuid, text) to authenticated;
grant execute on function public.distribucion_origen(public.pilar, uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.indicadores(public.pilar, uuid, uuid, timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.top_fallas(public.pilar, uuid, timestamptz, timestamptz, integer) to authenticated;
grant execute on function public.resumen_programa(public.pilar, date, date, uuid, uuid) to authenticated;
grant execute on function public.cargar_programa_anual(public.pilar, jsonb) to authenticated;
grant execute on function public.simular_programa_anual(public.pilar, jsonb) to authenticated;
grant execute on function public.importar_historial_fallas(public.pilar, jsonb) to authenticated;

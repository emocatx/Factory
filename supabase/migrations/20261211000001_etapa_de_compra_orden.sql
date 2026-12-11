-- Etapa de compra de las órdenes correctivas (docs/producto.md, "Proceso de órdenes correctivas").
--
-- · Selector libre, no flujo: la persona elige en qué etapa va la compra y se pueden saltar etapas
--   (SolPed · liberación coordinación · gerente · dirección · SolPed manual · OC emitida · entregado).
-- · Se guardan el número de SolPed y el de orden de compra (captura manual; hoy no hay conexión con SAP), el monto
--   estimado, la fecha de entrega comprometida y la real, y si se ejecutó antes de comprar (regularización pendiente).
-- · Cada cambio de etapa queda en orden_etapas_compra (solo se agrega); de ahí salen los tiempos de entrega de
--   refacciones por orden (v_orden_compra_tiempos) y por planta (v_compra_tiempos_planta).
-- · Solo se escribe con actualizar_compra_orden (admin, supervisor, coordinador). El cambio también queda en la
--   bitácora general por el disparador ordenes_bitacora (acción "edicion").

-- 1. Columnas en la orden ─────────────────────────────────────────────────────────────────────────
alter table public.ordenes_mantenimiento
  add column etapa_compra text constraint ordenes_etapa_compra_valida check (etapa_compra in (
    'solped', 'lib_coordinacion', 'lib_gerente', 'lib_direccion', 'lib_solped_manual', 'oc_emitida', 'entregado')),
  add column solped_numero text constraint ordenes_solped_numero_largo check (length(solped_numero) between 1 and 40),
  add column oc_numero text constraint ordenes_oc_numero_largo check (length(oc_numero) between 1 and 40),
  add column monto_estimado numeric(14,2) constraint ordenes_monto_estimado_positivo check (monto_estimado >= 0),
  add column fecha_entrega_comprometida date,
  add column fecha_entrega_real date,
  add column regularizacion_pendiente boolean not null default false;

-- 2. Historial de etapas (solo se agrega) ─────────────────────────────────────────────────────────
create table public.orden_etapas_compra (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null default private.tenant_actual() references public.tenants(id) on delete cascade,
  id_orden      uuid not null references public.ordenes_mantenimiento(id_orden) on delete cascade,
  etapa         text not null check (etapa in (
    'solped', 'lib_coordinacion', 'lib_gerente', 'lib_direccion', 'lib_solped_manual', 'oc_emitida', 'entregado')),
  solped_numero text,
  oc_numero     text,
  usuario_id    uuid,
  fecha         timestamptz not null default now()
);
create index orden_etapas_compra_orden_idx on public.orden_etapas_compra (id_orden, fecha);
create index orden_etapas_compra_tenant_idx on public.orden_etapas_compra (tenant_id, fecha);

alter table public.orden_etapas_compra enable row level security;
-- Lectura: lo que ya se ve de la orden (la RLS de ordenes_mantenimiento decide empresa y planta). Sin escritura directa.
create policy orden_etapas_compra_select on public.orden_etapas_compra for select to authenticated using (
  tenant_id = (select private.tenant_actual())
  and exists (select 1 from public.ordenes_mantenimiento o where o.id_orden = orden_etapas_compra.id_orden)
);
revoke all on public.orden_etapas_compra from public, anon, authenticated;
grant select on public.orden_etapas_compra to authenticated;

-- 3. Los datos de compra solo cambian con actualizar_compra_orden ─────────────────────────────────
-- La RLS de ordenes_mantenimiento deja editar a técnicos; este disparador cierra la vía directa para las columnas de
-- compra. Sin sesión (service_role, mantenimiento de la base) no se restringe.
create or replace function private.ordenes_compra()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('factory.compra_orden', true), '') = 'si' or (select auth.uid()) is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.etapa_compra := null;
    new.solped_numero := null;
    new.oc_numero := null;
    new.monto_estimado := null;
    new.fecha_entrega_comprometida := null;
    new.fecha_entrega_real := null;
    new.regularizacion_pendiente := false;
  elsif (new.etapa_compra, new.solped_numero, new.oc_numero, new.monto_estimado, new.fecha_entrega_comprometida,
         new.fecha_entrega_real, new.regularizacion_pendiente)
        is distinct from
        (old.etapa_compra, old.solped_numero, old.oc_numero, old.monto_estimado, old.fecha_entrega_comprometida,
         old.fecha_entrega_real, old.regularizacion_pendiente) then
    raise exception 'La compra de la orden se actualiza desde su etapa de compra' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.ordenes_compra() from public;

create trigger ordenes_compra before insert or update on public.ordenes_mantenimiento
  for each row execute function private.ordenes_compra();

-- 4. Actualizar la compra ─────────────────────────────────────────────────────────────────────────
-- Parámetros nulos o vacíos conservan lo guardado (un número capturado no se borra, solo se corrige por otro).
-- SolPed y liberaciones piden número de SolPed; OC emitida y entregado piden número de OC. Entregado pone la fecha
-- real en hoy si no viene; salir de entregado la quita. Solo órdenes abiertas, de la empresa y de las plantas de quien llama.
create or replace function private.actualizar_compra_orden(
  p_id_orden uuid, p_etapa text, p_solped text, p_oc text, p_monto numeric,
  p_fecha_comprometida date, p_fecha_entrega date, p_regularizacion boolean)
returns public.ordenes_mantenimiento language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_tenant  uuid := (select private.tenant_actual());
  v_alm     uuid[] := (select private.almacenes_actuales());
  v_etapa   text := nullif(lower(trim(p_etapa)), '');
  v_solped  text := nullif(trim(p_solped), '');
  v_oc      text := nullif(trim(p_oc), '');
  v_hoy     date;
  v_entrega date;
  v_o       public.ordenes_mantenimiento;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador}')) then
    raise exception 'No tienes permiso para actualizar la compra de la orden' using errcode = '42501';
  end if;
  if v_etapa is not null and v_etapa not in ('solped', 'lib_coordinacion', 'lib_gerente', 'lib_direccion',
                                            'lib_solped_manual', 'oc_emitida', 'entregado') then
    raise exception 'La etapa de compra no es válida' using errcode = '22023';
  end if;
  if length(v_solped) > 40 then
    raise exception 'El número de SolPed es demasiado largo (máximo 40 caracteres)' using errcode = '22023';
  end if;
  if length(v_oc) > 40 then
    raise exception 'El número de orden de compra es demasiado largo (máximo 40 caracteres)' using errcode = '22023';
  end if;
  if p_monto < 0 then raise exception 'El monto estimado no puede ser negativo' using errcode = '22023'; end if;
  if p_monto >= 1e12 then raise exception 'El monto estimado es demasiado grande' using errcode = '22023'; end if;

  select o.* into v_o
  from public.ordenes_mantenimiento o
  where o.id_orden = p_id_orden and o.tenant_id = v_tenant
    and (o.id_almacen is null or v_alm is null or o.id_almacen = any (v_alm))
  for update;
  if v_o.id_orden is null then raise exception 'No se encontró la orden' using errcode = 'FA002'; end if;
  if v_o.estatus_orden in ('cerrada', 'cancelada') then
    raise exception 'La orden ya está %; su compra ya no se actualiza', v_o.estatus_orden using errcode = '22023';
  end if;

  select (now() at time zone coalesce(t.zona_horaria, 'America/Mexico_City'))::date into v_hoy
  from public.tenants t where t.id = v_tenant;

  v_etapa  := coalesce(v_etapa, v_o.etapa_compra);
  v_solped := coalesce(v_solped, v_o.solped_numero);
  v_oc     := coalesce(v_oc, v_o.oc_numero);

  if v_etapa in ('solped', 'lib_coordinacion', 'lib_gerente', 'lib_direccion', 'lib_solped_manual') and v_solped is null then
    raise exception 'Captura el número de SolPed para esta etapa' using errcode = '22023';
  end if;
  if v_etapa in ('oc_emitida', 'entregado') and v_oc is null then
    raise exception 'Captura el número de orden de compra para esta etapa' using errcode = '22023';
  end if;

  if v_etapa = 'entregado' then
    v_entrega := coalesce(p_fecha_entrega, v_o.fecha_entrega_real, v_hoy);
    if v_entrega > v_hoy then raise exception 'La fecha de entrega no puede ser futura' using errcode = '22023'; end if;
  elsif p_fecha_entrega is not null then
    raise exception 'La fecha de entrega se registra al marcar la etapa Entregado' using errcode = '22023';
  else
    v_entrega := null;
  end if;

  perform set_config('factory.compra_orden', 'si', true);
  update public.ordenes_mantenimiento o
  set etapa_compra               = v_etapa,
      solped_numero              = v_solped,
      oc_numero                  = v_oc,
      monto_estimado             = coalesce(p_monto, o.monto_estimado),
      fecha_entrega_comprometida = coalesce(p_fecha_comprometida, o.fecha_entrega_comprometida),
      fecha_entrega_real         = v_entrega,
      regularizacion_pendiente   = coalesce(p_regularizacion, o.regularizacion_pendiente)
  where o.id_orden = v_o.id_orden
  returning o.* into v_o;
  perform set_config('factory.compra_orden', 'no', true);

  if v_etapa is distinct from (select x.etapa_compra from public.orden_etapas_compra x
                               where x.id_orden = v_o.id_orden order by x.fecha desc, x.id desc limit 1)
     and v_etapa is not null then
    insert into public.orden_etapas_compra (tenant_id, id_orden, etapa, solped_numero, oc_numero, usuario_id)
    values (v_tenant, v_o.id_orden, v_etapa, v_solped, v_oc, v_uid);
  end if;
  return v_o;
end;
$$;
revoke all on function private.actualizar_compra_orden(uuid, text, text, text, numeric, date, date, boolean) from public, anon;
grant execute on function private.actualizar_compra_orden(uuid, text, text, text, numeric, date, date, boolean) to authenticated;

create or replace function public.actualizar_compra_orden(
  p_id_orden uuid, p_etapa text default null, p_solped text default null, p_oc text default null,
  p_monto numeric default null, p_fecha_comprometida date default null, p_fecha_entrega date default null,
  p_regularizacion boolean default null)
returns public.ordenes_mantenimiento language sql set search_path = '' as $$
  select private.actualizar_compra_orden(p_id_orden, p_etapa, p_solped, p_oc, p_monto, p_fecha_comprometida,
                                         p_fecha_entrega, p_regularizacion)
$$;
revoke all on function public.actualizar_compra_orden(uuid, text, text, text, numeric, date, date, boolean) from public, anon;
grant execute on function public.actualizar_compra_orden(uuid, text, text, text, numeric, date, date, boolean) to authenticated;

-- 5. Tiempos por orden ────────────────────────────────────────────────────────────────────────────
-- Días en calendario de la empresa. SolPed = primera vez en SolPed o alguna liberación; OC = primera vez en OC emitida;
-- entrega = fecha_entrega_real. Si se saltó una etapa, su tiempo queda nulo. Valores negativos = se capturó después
-- (regularización). dias_en_etapa: desde el último cambio de etapa, mientras no esté entregado.
create view public.v_orden_compra_tiempos with (security_invoker = true) as
with h as (
  select x.id_orden,
         min(x.fecha) filter (where x.etapa in ('solped', 'lib_coordinacion', 'lib_gerente', 'lib_direccion',
                                                'lib_solped_manual')) as solped_en,
         min(x.fecha) filter (where x.etapa = 'oc_emitida') as oc_en,
         max(x.fecha) as ultimo_cambio
  from public.orden_etapas_compra x
  group by x.id_orden
), b as (
  select o.id_orden, o.tenant_id, o.folio_ticket, o.id_equipo, o.id_almacen, o.estatus_orden, o.etapa_compra,
         o.solped_numero, o.oc_numero, o.monto_estimado, o.fecha_entrega_comprometida, o.fecha_entrega_real,
         o.regularizacion_pendiente,
         (h.solped_en at time zone coalesce(t.zona_horaria, 'America/Mexico_City'))::date as fecha_solped,
         (h.oc_en at time zone coalesce(t.zona_horaria, 'America/Mexico_City'))::date as fecha_oc,
         (h.ultimo_cambio at time zone coalesce(t.zona_horaria, 'America/Mexico_City'))::date as fecha_ultimo_cambio,
         (now() at time zone coalesce(t.zona_horaria, 'America/Mexico_City'))::date as hoy
  from public.ordenes_mantenimiento o
  join public.tenants t on t.id = o.tenant_id
  left join h on h.id_orden = o.id_orden
  where o.etapa_compra is not null
)
select b.id_orden, b.tenant_id, b.folio_ticket, b.id_equipo, b.id_almacen, a.nombre_almacen, b.estatus_orden,
       b.etapa_compra, b.solped_numero, b.oc_numero, b.monto_estimado, b.fecha_entrega_comprometida,
       b.fecha_entrega_real, b.regularizacion_pendiente, b.fecha_solped, b.fecha_oc,
       b.fecha_oc - b.fecha_solped as dias_solped_a_oc,
       b.fecha_entrega_real - b.fecha_oc as dias_oc_a_entrega,
       b.fecha_entrega_real - b.fecha_solped as dias_solped_a_entrega,
       case when b.etapa_compra <> 'entregado' then b.hoy - b.fecha_ultimo_cambio end as dias_en_etapa,
       b.fecha_entrega_real - b.fecha_entrega_comprometida as dias_retraso_entrega
from b
left join public.almacenes a on a.id_almacen = b.id_almacen;

-- 6. Tiempos por planta ───────────────────────────────────────────────────────────────────────────
-- Promedios solo con valores de 0 o más (los negativos son capturas posteriores). en_espera: órdenes abiertas
-- con compra sin entregar.
create view public.v_compra_tiempos_planta with (security_invoker = true) as
select v.tenant_id, v.id_almacen, v.nombre_almacen,
       count(*)::int as ordenes_con_compra,
       count(*) filter (where v.etapa_compra = 'entregado')::int as entregadas,
       count(*) filter (where v.etapa_compra <> 'entregado' and v.estatus_orden not in ('cerrada', 'cancelada'))::int as en_espera,
       round(avg(v.dias_solped_a_oc) filter (where v.dias_solped_a_oc >= 0), 1) as prom_dias_solped_a_oc,
       round(avg(v.dias_oc_a_entrega) filter (where v.dias_oc_a_entrega >= 0), 1) as prom_dias_oc_a_entrega,
       round(avg(v.dias_solped_a_entrega) filter (where v.dias_solped_a_entrega >= 0), 1) as prom_dias_solped_a_entrega,
       max(v.dias_en_etapa) filter (where v.estatus_orden not in ('cerrada', 'cancelada')) as max_dias_esperando,
       count(*) filter (where v.dias_retraso_entrega > 0)::int as entregas_tarde,
       count(*) filter (where v.regularizacion_pendiente)::int as por_regularizar
from public.v_orden_compra_tiempos v
group by v.tenant_id, v.id_almacen, v.nombre_almacen;

revoke all on public.v_orden_compra_tiempos, public.v_compra_tiempos_planta from public, anon, authenticated;
grant select on public.v_orden_compra_tiempos, public.v_compra_tiempos_planta to authenticated;

-- 7. Detalle de órdenes con la compra ─────────────────────────────────────────────────────────────
-- Mismas columnas que antes; las de compra van al final (create or replace view no permite moverlas).
create or replace view public.v_ordenes_detalle with (security_invoker = true) as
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
  coalesce(e.serie, fe.serie) as serie,
  o.etapa_compra, o.solped_numero, o.oc_numero, o.monto_estimado, o.fecha_entrega_comprometida,
  o.fecha_entrega_real, o.regularizacion_pendiente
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

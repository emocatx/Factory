-- Etapas de compra nuevas (reemplazan a las de 20261211000001). El seguimiento de una compra corre así:
--   cotizacion → solped_proceso → solped_colocada (pide número de SolPed) → oc_proceso → oc_colocada (pide número de OC)
--   → entrega_proceso → entregada (pone la fecha real de entrega); con la refacción entregada se procede a reparar.
-- Sigue siendo un selector libre: se pueden saltar etapas. Se quitan las liberaciones (coordinación, gerente, dirección, SolPed manual).
-- Antes de cambiar nada se comprueba que ninguna orden ni historial tenga una etapa vieja (al aplicarla no había ninguna).

do $$
begin
  if exists (select 1 from public.ordenes_mantenimiento where etapa_compra is not null)
     or exists (select 1 from public.orden_etapas_compra) then
    raise exception 'Hay órdenes con etapa de compra; hay que migrarlas antes de cambiar las etapas';
  end if;
end $$;

-- 1. Las etapas válidas, en la orden y en su historial ────────────────────────────────────
alter table public.ordenes_mantenimiento drop constraint ordenes_etapa_compra_valida;
alter table public.ordenes_mantenimiento add constraint ordenes_etapa_compra_valida check (etapa_compra in (
  'cotizacion', 'solped_proceso', 'solped_colocada', 'oc_proceso', 'oc_colocada', 'entrega_proceso', 'entregada'));

do $$
declare v_c text;
begin
  select c.conname into v_c from pg_constraint c
  where c.conrelid = 'public.orden_etapas_compra'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%oc_emitida%';
  if v_c is not null then execute format('alter table public.orden_etapas_compra drop constraint %I', v_c); end if;
end $$;
alter table public.orden_etapas_compra add constraint orden_etapas_compra_etapa_valida check (etapa in (
  'cotizacion', 'solped_proceso', 'solped_colocada', 'oc_proceso', 'oc_colocada', 'entrega_proceso', 'entregada'));

-- 2. Actualizar la compra ─────────────────────────────────────────────────────────────
-- Parámetros nulos o vacíos conservan lo guardado. SolPed colocada pide el número de SolPed; OC colocada, En proceso de
-- entrega y Entregada piden el de orden de compra. Entregada pone la fecha real en hoy si no viene; salir de ella la quita.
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
  v_previa  text;
  v_o       public.ordenes_mantenimiento;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador}')) then
    raise exception 'No tienes permiso para actualizar la compra de la orden' using errcode = '42501';
  end if;
  if v_etapa is not null and v_etapa not in ('cotizacion', 'solped_proceso', 'solped_colocada', 'oc_proceso',
                                            'oc_colocada', 'entrega_proceso', 'entregada') then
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

  v_previa := v_o.etapa_compra;
  v_etapa  := coalesce(v_etapa, v_o.etapa_compra);
  v_solped := coalesce(v_solped, v_o.solped_numero);
  v_oc     := coalesce(v_oc, v_o.oc_numero);

  if v_etapa = 'solped_colocada' and v_solped is null then
    raise exception 'Captura el número de SolPed para esta etapa' using errcode = '22023';
  end if;
  if v_etapa in ('oc_colocada', 'entrega_proceso', 'entregada') and v_oc is null then
    raise exception 'Captura el número de orden de compra para esta etapa' using errcode = '22023';
  end if;

  if v_etapa = 'entregada' then
    v_entrega := coalesce(p_fecha_entrega, v_o.fecha_entrega_real, v_hoy);
    if v_entrega > v_hoy then raise exception 'La fecha de entrega no puede ser futura' using errcode = '22023'; end if;
  elsif p_fecha_entrega is not null then
    raise exception 'La fecha de entrega se registra al marcar la etapa Entregada' using errcode = '22023';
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

  if v_etapa is not null and v_etapa is distinct from v_previa then
    insert into public.orden_etapas_compra (tenant_id, id_orden, etapa, solped_numero, oc_numero, usuario_id)
    values (v_tenant, v_o.id_orden, v_etapa, v_solped, v_oc, v_uid);
  end if;
  return v_o;
end;
$$;
revoke all on function private.actualizar_compra_orden(uuid, text, text, text, numeric, date, date, boolean) from public, anon;
grant execute on function private.actualizar_compra_orden(uuid, text, text, text, numeric, date, date, boolean) to authenticated;

-- 3. Tiempos por orden y por planta ─────────────────────────────────────────────────────
-- Mismas columnas que antes. SolPed = primera vez en SolPed colocada; OC = primera vez en OC colocada; entrega = fecha real.
-- Si se saltó una etapa, su tiempo queda nulo.
create or replace view public.v_orden_compra_tiempos with (security_invoker = true) as
with h as (
  select x.id_orden,
         min(x.fecha) filter (where x.etapa = 'solped_colocada') as solped_en,
         min(x.fecha) filter (where x.etapa = 'oc_colocada') as oc_en,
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
       case when b.etapa_compra <> 'entregada' then b.hoy - b.fecha_ultimo_cambio end as dias_en_etapa,
       b.fecha_entrega_real - b.fecha_entrega_comprometida as dias_retraso_entrega
from b
left join public.almacenes a on a.id_almacen = b.id_almacen;

create or replace view public.v_compra_tiempos_planta with (security_invoker = true) as
select v.tenant_id, v.id_almacen, v.nombre_almacen,
       count(*)::int as ordenes_con_compra,
       count(*) filter (where v.etapa_compra = 'entregada')::int as entregadas,
       count(*) filter (where v.etapa_compra <> 'entregada' and v.estatus_orden not in ('cerrada', 'cancelada'))::int as en_espera,
       round(avg(v.dias_solped_a_oc) filter (where v.dias_solped_a_oc >= 0), 1) as prom_dias_solped_a_oc,
       round(avg(v.dias_oc_a_entrega) filter (where v.dias_oc_a_entrega >= 0), 1) as prom_dias_oc_a_entrega,
       round(avg(v.dias_solped_a_entrega) filter (where v.dias_solped_a_entrega >= 0), 1) as prom_dias_solped_a_entrega,
       max(v.dias_en_etapa) filter (where v.estatus_orden not in ('cerrada', 'cancelada')) as max_dias_esperando,
       count(*) filter (where v.dias_retraso_entrega > 0)::int as entregas_tarde,
       count(*) filter (where v.regularizacion_pendiente)::int as por_regularizar
from public.v_orden_compra_tiempos v
group by v.tenant_id, v.id_almacen, v.nombre_almacen;

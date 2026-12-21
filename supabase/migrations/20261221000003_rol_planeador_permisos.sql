-- =====================================================================
-- Planeador: da seguimiento al plan preventivo y a su cierre, y lleva la compra de insumos y servicios.
-- Requiere 20261221000002_rol_planeador_enum.sql ya aplicada.
--
-- No necesita políticas nuevas. La lectura del plan (plan_equipos, planes_mantenimiento, programa_mantenimiento),
-- de las órdenes, de los indicadores y del almacén (materiales, materiales_bodega, bodegas, movimientos_refaccion)
-- se resuelve por empresa y plantas asignadas, sin lista de roles; las vistas son security_invoker.
-- Todo lo que escribe (asignar, iniciar, cerrar, cancelar, programa, movimientos, materiales, plantas, equipos,
-- catálogos, configuración) lleva una lista de roles en la que el planeador no está: queda fuera sin tocar nada.
-- Alcance: las plantas que el administrador le asigne, o todas si le marca "todos los almacenes".
-- =====================================================================

-- 1. Solo el administrador otorga el rol de planeador (igual que el de almacenista); el planeador no otorga ninguno.
-- Debe coincidir con rolesQueOtorga() en lib/catalogos.ts.
create or replace function private.roles_que_otorgo()
returns public.rol_usuario[]
language sql
stable
security definer
set search_path = ''
as $$
  select (case (select private.rol_actual())::text
    when 'admin' then '{admin,gerente,coordinador,planeador,supervisor,tecnico,operaciones,almacenista,lector}'::text[]
    when 'gerente' then '{coordinador,supervisor,tecnico,operaciones,lector}'::text[]
    when 'coordinador' then '{supervisor,tecnico,operaciones,lector}'::text[]
    when 'supervisor' then '{tecnico,operaciones}'::text[]
    else '{}'::text[]
  end)::public.rol_usuario[]
$$;
revoke all on function private.roles_que_otorgo() from public, anon;
grant execute on function private.roles_que_otorgo() to authenticated;

-- 2. El planeador actualiza la compra de las órdenes. Es la función de 20261217000002 con un solo cambio: su rol en la
-- lista. Solo toca las columnas de compra; no puede asignar, mover el estatus ni cerrar la orden.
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
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador,planeador}')) then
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

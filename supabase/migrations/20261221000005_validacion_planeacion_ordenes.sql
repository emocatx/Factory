-- =====================================================================
-- Validación de planeación de las órdenes cerradas: el planeador (o el administrador) revisa que el trabajo se
-- entregó y lo deja registrado con quién y cuándo. Va en su propia tabla para no tocar la orden cerrada (sus
-- triggers bloquean cambios de quien no es supervisor) ni la vista v_ordenes_detalle.
-- =====================================================================

create table public.validaciones_orden (
  id_orden    uuid primary key references public.ordenes_mantenimiento (id_orden) on delete cascade,
  tenant_id   uuid not null default private.tenant_actual() references public.tenants (id),
  validada_por uuid not null,
  validada_en timestamptz not null default now(),
  nota        text check (nota is null or length(nota) <= 300)
);
create index validaciones_orden_tenant_idx on public.validaciones_orden (tenant_id, validada_en desc);

alter table public.validaciones_orden enable row level security;
-- Se ve lo mismo que la orden (la política de órdenes ya filtra por empresa y plantas). Nadie escribe directo.
create policy validaciones_orden_select on public.validaciones_orden for select to authenticated
  using (tenant_id = (select private.tenant_actual())
    and exists (select 1 from public.ordenes_mantenimiento o where o.id_orden = validaciones_orden.id_orden));
revoke all on public.validaciones_orden from public, anon, authenticated;
grant select on public.validaciones_orden to authenticated;

-- Validar una orden cerrada. Solo administrador y planeador; solo órdenes cerradas de sus plantas.
create or replace function private.validar_orden(p_id_orden uuid, p_nota text)
returns public.validaciones_orden language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_tenant uuid := (select private.tenant_actual());
  v_alm    uuid[] := (select private.almacenes_actuales());
  v_nota   text := nullif(trim(p_nota), '');
  v_o      public.ordenes_mantenimiento;
  v_r      public.validaciones_orden;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,planeador}')) then
    raise exception 'No tienes permiso para validar órdenes' using errcode = '42501';
  end if;
  if length(v_nota) > 300 then
    raise exception 'La nota es demasiado larga (máximo 300 caracteres)' using errcode = '22023';
  end if;
  select o.* into v_o from public.ordenes_mantenimiento o
  where o.id_orden = p_id_orden and o.tenant_id = v_tenant
    and (o.id_almacen is null or v_alm is null or o.id_almacen = any (v_alm));
  if v_o.id_orden is null then raise exception 'No se encontró la orden' using errcode = 'FA002'; end if;
  if v_o.estatus_orden <> 'cerrada' then
    raise exception 'Solo se validan órdenes cerradas' using errcode = '22023';
  end if;
  insert into public.validaciones_orden (id_orden, tenant_id, validada_por, nota)
  values (v_o.id_orden, v_tenant, v_uid, v_nota)
  on conflict (id_orden) do nothing
  returning * into v_r;
  if v_r.id_orden is null then raise exception 'La orden ya está validada' using errcode = '23505'; end if;
  return v_r;
end;
$$;
revoke all on function private.validar_orden(uuid, text) from public, anon;
grant execute on function private.validar_orden(uuid, text) to authenticated;

create or replace function public.validar_orden(p_id_orden uuid, p_nota text default null)
returns public.validaciones_orden language sql set search_path = '' as $$
  select * from private.validar_orden(p_id_orden, p_nota)
$$;
revoke all on function public.validar_orden(uuid, text) from public, anon;
grant execute on function public.validar_orden(uuid, text) to authenticated;

-- Quitar una validación puesta por error: solo el administrador.
create or replace function private.quitar_validacion_orden(p_id_orden uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin}')) then
    raise exception 'Solo el administrador quita una validación' using errcode = '42501';
  end if;
  delete from public.validaciones_orden where id_orden = p_id_orden and tenant_id = v_tenant;
end;
$$;
revoke all on function private.quitar_validacion_orden(uuid) from public, anon;
grant execute on function private.quitar_validacion_orden(uuid) to authenticated;

create or replace function public.quitar_validacion_orden(p_id_orden uuid)
returns void language sql set search_path = '' as $$
  select private.quitar_validacion_orden(p_id_orden)
$$;
revoke all on function public.quitar_validacion_orden(uuid) from public, anon;
grant execute on function public.quitar_validacion_orden(uuid) to authenticated;

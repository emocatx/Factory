-- =====================================================================
-- Varios técnicos en una orden. Al cerrar, quienes participaron quedan registrados y cada uno cuenta el mismo
-- tiempo de la orden (de inicio a cierre; se calcula en pantalla, no se guarda aparte).
-- =====================================================================

create table public.orden_tecnicos (
  id_orden    uuid not null references public.ordenes_mantenimiento (id_orden) on delete cascade,
  usuario_id  uuid not null,
  tenant_id   uuid not null default private.tenant_actual() references public.tenants (id),
  agregado_por uuid,
  agregado_en timestamptz not null default now(),
  -- Se elige una vez al cerrar y vale para todos los que participaron.
  tipo_tiempo text not null default 'normal' check (tipo_tiempo in ('normal', 'extra')),
  primary key (id_orden, usuario_id)
);
create index orden_tecnicos_tenant_idx on public.orden_tecnicos (tenant_id, usuario_id);

alter table public.orden_tecnicos enable row level security;
-- Se ve lo mismo que la orden (su política ya filtra por empresa y plantas). Nadie escribe directo.
create policy orden_tecnicos_select on public.orden_tecnicos for select to authenticated
  using (tenant_id = (select private.tenant_actual())
    and exists (select 1 from public.ordenes_mantenimiento o where o.id_orden = orden_tecnicos.id_orden));
revoke all on public.orden_tecnicos from public, anon, authenticated;
grant select on public.orden_tecnicos to authenticated;

-- Deja registrado quién participó en la orden (reemplaza la lista anterior). De 1 a 6 personas activas de la empresa.
-- Lo hacen el administrador y el supervisor; el técnico solo en una orden asignada a él. La orden no puede estar cancelada.
create or replace function private.registrar_tecnicos_orden(p_id_orden uuid, p_usuarios uuid[], p_tipo text default 'normal')
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_tenant uuid := (select private.tenant_actual());
  v_alm    uuid[] := (select private.almacenes_actuales());
  v_o      public.ordenes_mantenimiento;
  v_ids    uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(p_usuarios, '{}')) as x);
  v_validos integer;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,tecnico}')) then
    raise exception 'No tienes permiso para registrar a los técnicos de la orden' using errcode = '42501';
  end if;
  if cardinality(v_ids) = 0 then raise exception 'Elige al menos un técnico' using errcode = '22023'; end if;
  if coalesce(p_tipo, 'normal') not in ('normal', 'extra') then raise exception 'El tipo de tiempo es normal o extra' using errcode = '22023'; end if;
  if cardinality(v_ids) > 6 then raise exception 'Máximo 6 personas por orden' using errcode = '22023'; end if;

  select o.* into v_o from public.ordenes_mantenimiento o
  where o.id_orden = p_id_orden and o.tenant_id = v_tenant
    and (o.id_almacen is null or v_alm is null or o.id_almacen = any (v_alm));
  if v_o.id_orden is null then raise exception 'No se encontró la orden' using errcode = 'FA002'; end if;
  if v_o.estatus_orden = 'cancelada' then raise exception 'La orden está cancelada' using errcode = '22023'; end if;
  if (select private.rol_actual())::text = 'tecnico' and v_o.asignado_a is distinct from v_uid then
    raise exception 'Solo registras a los técnicos de una orden asignada a ti' using errcode = '42501';
  end if;

  select count(*) into v_validos from public.usuarios_perfiles u
  where u.id = any (v_ids) and u.tenant_id = v_tenant and u.activo and u.rol in ('tecnico', 'supervisor', 'admin');
  if v_validos <> cardinality(v_ids) then
    raise exception 'Todos deben ser técnicos o supervisores activos de la empresa' using errcode = '22023';
  end if;

  delete from public.orden_tecnicos where id_orden = v_o.id_orden and tenant_id = v_tenant;
  insert into public.orden_tecnicos (id_orden, usuario_id, tenant_id, agregado_por, tipo_tiempo)
  select v_o.id_orden, x, v_tenant, v_uid, coalesce(p_tipo, 'normal') from unnest(v_ids) as x;
  return cardinality(v_ids);
end;
$$;
revoke all on function private.registrar_tecnicos_orden(uuid, uuid[], text) from public, anon;
grant execute on function private.registrar_tecnicos_orden(uuid, uuid[], text) to authenticated;

create or replace function public.registrar_tecnicos_orden(p_id_orden uuid, p_usuarios uuid[], p_tipo text default 'normal')
returns integer language sql set search_path = '' as $$
  select private.registrar_tecnicos_orden(p_id_orden, p_usuarios, p_tipo)
$$;
revoke all on function public.registrar_tecnicos_orden(uuid, uuid[], text) from public, anon;
grant execute on function public.registrar_tecnicos_orden(uuid, uuid[], text) to authenticated;

-- Una orden no se cierra si no se inició: así el tiempo de atención (inicio a cierre) siempre cuenta.
-- Solo vigila el cambio de estatus a cerrada en una orden que no estaba en proceso; las órdenes que se importan
-- ya cerradas entran por INSERT y no pasan por aquí.
create or replace function private.ordenes_cierre_iniciada()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.estatus_orden = 'cerrada' and old.estatus_orden is distinct from 'cerrada'
     and old.estatus_orden is distinct from 'en_proceso'
     and coalesce(current_setting('factory.carga_masiva', true), '') <> '1'
     and coalesce(current_setting('factory.importando', true), '') <> '1' then
    raise exception 'Inicia la atención de la orden antes de cerrarla' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.ordenes_cierre_iniciada() from public, anon;
create trigger ordenes_cierre_iniciada before update on public.ordenes_mantenimiento
  for each row execute function private.ordenes_cierre_iniciada();

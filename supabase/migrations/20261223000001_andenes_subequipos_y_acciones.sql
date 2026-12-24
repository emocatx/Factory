-- =====================================================================
-- Andenes con subequipos y "Acciones por hacer".
-- El andén es un solo equipo (un QR); dentro lleva sus componentes: cortina metálica, cortina de aire,
-- gancho de retención y rampa niveladora. Un componente puede estar instalado, dañado o faltar ("no lo tiene").
-- Las órdenes pueden señalar a qué componente se le dio mantenimiento. Lo dañado o faltante abre una
-- acción por hacer (cotizar, comprar, valorar, reparar, refacción) que ven solo Planeación, supervisión y coordinación.
-- =====================================================================

create table public.subequipos (
  id_subequipo  uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null default private.tenant_actual() references public.tenants (id),
  id_equipo     uuid not null references public.equipos (id_equipo) on delete cascade,
  tipo          text not null check (tipo in ('cortina_metalica', 'cortina_aire', 'gancho', 'rampa', 'otro')),
  nombre        text not null,
  sap_id        text,
  serie         text,
  marca         text,
  modelo        text,
  estado        text not null default 'instalado' check (estado in ('instalado', 'danado', 'falta')),
  nota          text,
  actualizado_por uuid,
  actualizado_en  timestamptz not null default now(),
  unique (id_equipo, tipo)
);
create index subequipos_tenant_idx on public.subequipos (tenant_id, id_equipo);
create unique index subequipos_sap_unq on public.subequipos (tenant_id, sap_id) where sap_id is not null;

alter table public.subequipos enable row level security;
-- Se ve lo mismo que el equipo (su política ya filtra por empresa y plantas).
create policy subequipos_select on public.subequipos for select to authenticated
  using (tenant_id = (select private.tenant_actual())
    and exists (select 1 from public.equipos e where e.id_equipo = subequipos.id_equipo));
revoke all on public.subequipos from public, anon, authenticated;
grant select on public.subequipos to authenticated;

-- A qué componentes se refiere una orden (hasta 4: un andén tiene cuatro). Opcional.
create table public.orden_subequipos (
  id_orden     uuid not null references public.ordenes_mantenimiento (id_orden) on delete cascade,
  id_subequipo uuid not null references public.subequipos (id_subequipo) on delete cascade,
  tenant_id    uuid not null default private.tenant_actual() references public.tenants (id),
  primary key (id_orden, id_subequipo)
);
create index orden_subequipos_sub_idx on public.orden_subequipos (id_subequipo);
alter table public.orden_subequipos enable row level security;
create policy orden_subequipos_select on public.orden_subequipos for select to authenticated
  using (tenant_id = (select private.tenant_actual())
    and exists (select 1 from public.ordenes_mantenimiento o where o.id_orden = orden_subequipos.id_orden));
revoke all on public.orden_subequipos from public, anon, authenticated;
grant select on public.orden_subequipos to authenticated;

-- Deja anotados los componentes de la orden (reemplaza la lista). Máximo 4, todos del equipo de la orden.
create or replace function private.registrar_subequipos_orden(p_id_orden uuid, p_subequipos uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_alm    uuid[] := (select private.almacenes_actuales());
  v_o      public.ordenes_mantenimiento;
  v_ids    uuid[] := (select coalesce(array_agg(distinct x), '{}') from unnest(coalesce(p_subequipos, '{}')) as x);
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador,tecnico,operaciones}')) then
    raise exception 'No tienes permiso para anotar los componentes de la orden' using errcode = '42501';
  end if;
  if cardinality(v_ids) > 4 then raise exception 'Máximo 4 componentes por orden' using errcode = '22023'; end if;
  select o.* into v_o from public.ordenes_mantenimiento o
  where o.id_orden = p_id_orden and o.tenant_id = v_tenant
    and (o.id_almacen is null or v_alm is null or o.id_almacen = any (v_alm));
  if v_o.id_orden is null then raise exception 'No se encontró la orden' using errcode = 'FA002'; end if;
  if (select count(*) from public.subequipos s where s.id_subequipo = any (v_ids) and s.id_equipo = v_o.id_equipo and s.tenant_id = v_tenant) <> cardinality(v_ids) then
    raise exception 'Los componentes no son del equipo de la orden' using errcode = '22023';
  end if;
  delete from public.orden_subequipos where id_orden = v_o.id_orden;
  insert into public.orden_subequipos (id_orden, id_subequipo, tenant_id) select v_o.id_orden, x, v_tenant from unnest(v_ids) as x;
  return cardinality(v_ids);
end;
$$;
revoke all on function private.registrar_subequipos_orden(uuid, uuid[]) from public, anon;
grant execute on function private.registrar_subequipos_orden(uuid, uuid[]) to authenticated;
create or replace function public.registrar_subequipos_orden(p_id_orden uuid, p_subequipos uuid[])
returns integer language sql set search_path = '' as $$
  select private.registrar_subequipos_orden(p_id_orden, p_subequipos)
$$;
revoke all on function public.registrar_subequipos_orden(uuid, uuid[]) from public, anon;
grant execute on function public.registrar_subequipos_orden(uuid, uuid[]) to authenticated;

create table public.acciones_pendientes (
  id_accion     uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null default private.tenant_actual() references public.tenants (id),
  id_almacen    uuid references public.almacenes (id_almacen),
  id_equipo     uuid not null references public.equipos (id_equipo) on delete cascade,
  id_subequipo  uuid references public.subequipos (id_subequipo) on delete cascade,
  tipo          text not null check (tipo in ('cotizar', 'comprar', 'valorar', 'reparar', 'refaccion')),
  detalle       text,
  estado        text not null default 'abierta' check (estado in ('abierta', 'en_proceso', 'resuelta', 'cancelada')),
  id_orden      uuid references public.ordenes_mantenimiento (id_orden) on delete set null,
  creada_por    uuid,
  creada_en     timestamptz not null default now(),
  resuelta_por  uuid,
  resuelta_en   timestamptz,
  constraint acciones_detalle_largo check (detalle is null or char_length(detalle) <= 1000)
);
create index acciones_tenant_estado_idx on public.acciones_pendientes (tenant_id, estado, creada_en desc);
-- Una sola acción abierta por componente y tipo.
create unique index acciones_abierta_unq on public.acciones_pendientes (id_subequipo, tipo)
  where id_subequipo is not null and estado in ('abierta', 'en_proceso');

alter table public.acciones_pendientes enable row level security;
create policy acciones_select on public.acciones_pendientes for select to authenticated
  using (tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol_texto('{admin,supervisor,coordinador,planeador}'))
    and ((select private.almacenes_actuales()) is null or id_almacen = any ((select private.almacenes_actuales())::uuid[])));
revoke all on public.acciones_pendientes from public, anon, authenticated;
grant select on public.acciones_pendientes to authenticated;

create view public.v_acciones_pendientes with (security_invoker = true) as
select a.id_accion, a.tenant_id, a.id_almacen, al.nombre_almacen, a.id_equipo, e.nombre_equipo, e.sap_id as sap_equipo,
       a.id_subequipo, s.nombre as nombre_subequipo, s.tipo as tipo_subequipo, s.estado as estado_subequipo,
       a.tipo, a.detalle, a.estado, a.id_orden, o.folio_ticket, a.creada_por, a.creada_en, a.resuelta_en
from public.acciones_pendientes a
join public.equipos e on e.id_equipo = a.id_equipo
left join public.almacenes al on al.id_almacen = a.id_almacen
left join public.subequipos s on s.id_subequipo = a.id_subequipo
left join public.ordenes_mantenimiento o on o.id_orden = a.id_orden;
revoke all on public.v_acciones_pendientes from public, anon;
grant select on public.v_acciones_pendientes to authenticated;

-- Cambia el estado de un componente. Si queda dañado o faltante abre sola su acción por hacer
-- (valorar lo dañado, cotizar lo que falta). Lo hacen administrador, supervisor, coordinador, planeador y técnico.
create or replace function private.marcar_subequipo(p_id_subequipo uuid, p_estado text, p_nota text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_tenant uuid := (select private.tenant_actual());
  v_s      public.subequipos;
  v_e      public.equipos;
  v_id     uuid;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador,planeador,tecnico}')) then
    raise exception 'No tienes permiso para actualizar los componentes del equipo' using errcode = '42501';
  end if;
  if p_estado not in ('instalado', 'danado', 'falta') then
    raise exception 'El estado es instalado, dañado o falta' using errcode = '22023';
  end if;
  if char_length(coalesce(p_nota, '')) > 500 then raise exception 'La nota es muy larga (máximo 500)' using errcode = '22023'; end if;

  select s.* into v_s from public.subequipos s
  where s.id_subequipo = p_id_subequipo and s.tenant_id = v_tenant
    and exists (select 1 from public.equipos e where e.id_equipo = s.id_equipo);
  if v_s.id_subequipo is null then raise exception 'No se encontró el componente' using errcode = 'FA002'; end if;
  select e.* into v_e from public.equipos e where e.id_equipo = v_s.id_equipo;

  update public.subequipos
     set estado = p_estado, nota = nullif(btrim(coalesce(p_nota, '')), ''), actualizado_por = v_uid, actualizado_en = now()
   where id_subequipo = v_s.id_subequipo;

  if p_estado in ('danado', 'falta') then
    insert into public.acciones_pendientes (tenant_id, id_almacen, id_equipo, id_subequipo, tipo, detalle, creada_por)
    values (v_tenant, v_e.id_almacen, v_e.id_equipo, v_s.id_subequipo,
            case p_estado when 'falta' then 'cotizar' else 'valorar' end,
            case p_estado when 'falta' then 'El andén no tiene este componente.' else 'Componente dañado.' end
              || coalesce(' ' || nullif(btrim(coalesce(p_nota, '')), ''), ''), v_uid)
    on conflict do nothing
    returning id_accion into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function private.marcar_subequipo(uuid, text, text) from public, anon;
grant execute on function private.marcar_subequipo(uuid, text, text) to authenticated;

create or replace function public.marcar_subequipo(p_id_subequipo uuid, p_estado text, p_nota text default null)
returns uuid language sql set search_path = '' as $$
  select private.marcar_subequipo(p_id_subequipo, p_estado, p_nota)
$$;
revoke all on function public.marcar_subequipo(uuid, text, text) from public, anon;
grant execute on function public.marcar_subequipo(uuid, text, text) to authenticated;

-- Abre una acción por hacer a mano. Solo administrador, supervisor, coordinador y planeador.
create or replace function private.crear_accion_pendiente(p_id_equipo uuid, p_id_subequipo uuid, p_tipo text, p_detalle text default null, p_id_orden uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_tenant uuid := (select private.tenant_actual());
  v_alm    uuid[] := (select private.almacenes_actuales());
  v_e      public.equipos;
  v_id     uuid;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador,planeador}')) then
    raise exception 'No tienes permiso para abrir acciones por hacer' using errcode = '42501';
  end if;
  if p_tipo not in ('cotizar', 'comprar', 'valorar', 'reparar', 'refaccion') then
    raise exception 'Tipo de acción inválido' using errcode = '22023';
  end if;
  if char_length(coalesce(p_detalle, '')) > 1000 then raise exception 'El detalle es muy largo (máximo 1000)' using errcode = '22023'; end if;

  select e.* into v_e from public.equipos e
  where e.id_equipo = p_id_equipo and e.tenant_id = v_tenant and (v_alm is null or e.id_almacen = any (v_alm));
  if v_e.id_equipo is null then raise exception 'No se encontró el equipo' using errcode = 'FA002'; end if;
  if p_id_subequipo is not null and not exists
     (select 1 from public.subequipos s where s.id_subequipo = p_id_subequipo and s.id_equipo = v_e.id_equipo and s.tenant_id = v_tenant) then
    raise exception 'El componente no es de este equipo' using errcode = '22023';
  end if;
  if p_id_orden is not null and not exists
     (select 1 from public.ordenes_mantenimiento o where o.id_orden = p_id_orden and o.tenant_id = v_tenant and o.id_equipo = v_e.id_equipo) then
    raise exception 'La orden no es de este equipo' using errcode = '22023';
  end if;

  insert into public.acciones_pendientes (tenant_id, id_almacen, id_equipo, id_subequipo, tipo, detalle, id_orden, creada_por)
  values (v_tenant, v_e.id_almacen, v_e.id_equipo, p_id_subequipo, p_tipo, nullif(btrim(coalesce(p_detalle, '')), ''), p_id_orden, v_uid)
  returning id_accion into v_id;
  return v_id;
end;
$$;
revoke all on function private.crear_accion_pendiente(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function private.crear_accion_pendiente(uuid, uuid, text, text, uuid) to authenticated;

create or replace function public.crear_accion_pendiente(p_id_equipo uuid, p_id_subequipo uuid, p_tipo text, p_detalle text default null, p_id_orden uuid default null)
returns uuid language sql set search_path = '' as $$
  select private.crear_accion_pendiente(p_id_equipo, p_id_subequipo, p_tipo, p_detalle, p_id_orden)
$$;
revoke all on function public.crear_accion_pendiente(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.crear_accion_pendiente(uuid, uuid, text, text, uuid) to authenticated;

-- Avanza una acción: en proceso, resuelta o cancelada. Al resolver una compra, reparación o refacción
-- el componente vuelve a quedar instalado.
create or replace function private.avanzar_accion_pendiente(p_id_accion uuid, p_estado text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_tenant uuid := (select private.tenant_actual());
  v_alm    uuid[] := (select private.almacenes_actuales());
  v_a      public.acciones_pendientes;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador,planeador}')) then
    raise exception 'No tienes permiso para actualizar acciones por hacer' using errcode = '42501';
  end if;
  if p_estado not in ('en_proceso', 'resuelta', 'cancelada') then
    raise exception 'El estado es en proceso, resuelta o cancelada' using errcode = '22023';
  end if;
  select a.* into v_a from public.acciones_pendientes a
  where a.id_accion = p_id_accion and a.tenant_id = v_tenant and (v_alm is null or a.id_almacen = any (v_alm));
  if v_a.id_accion is null then raise exception 'No se encontró la acción' using errcode = 'FA002'; end if;
  if v_a.estado in ('resuelta', 'cancelada') then raise exception 'La acción ya está cerrada' using errcode = '22023'; end if;

  update public.acciones_pendientes
     set estado = p_estado,
         resuelta_por = case when p_estado = 'en_proceso' then null else v_uid end,
         resuelta_en  = case when p_estado = 'en_proceso' then null else now() end
   where id_accion = v_a.id_accion;

  if p_estado = 'resuelta' and v_a.id_subequipo is not null and v_a.tipo in ('comprar', 'reparar', 'refaccion') then
    update public.subequipos set estado = 'instalado', actualizado_por = v_uid, actualizado_en = now()
    where id_subequipo = v_a.id_subequipo;
  end if;
end;
$$;
revoke all on function private.avanzar_accion_pendiente(uuid, text) from public, anon;
grant execute on function private.avanzar_accion_pendiente(uuid, text) to authenticated;

create or replace function public.avanzar_accion_pendiente(p_id_accion uuid, p_estado text)
returns void language sql set search_path = '' as $$
  select private.avanzar_accion_pendiente(p_id_accion, p_estado)
$$;
revoke all on function public.avanzar_accion_pendiente(uuid, text) from public, anon;
grant execute on function public.avanzar_accion_pendiente(uuid, text) to authenticated;

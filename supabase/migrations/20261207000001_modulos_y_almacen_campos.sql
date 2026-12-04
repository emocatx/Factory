-- Módulos por empresa (Factory Warehouse se activa aparte de Mantenimiento) y los campos que le faltan al almacén
-- para igualar la app de Power Apps: clasificación ABC, moneda y la persona que recibe, entrega o devuelve.
--
-- tenant_modulos dice qué módulos tiene cada empresa: 'activo', 'prueba' (con fecha de vencimiento) o 'apagado'.
-- Un módulo vencido o apagado conserva sus datos pero no deja leer ni escribir. Solo se cambia desde SQL o desde un
-- panel de superadministrador (no hay política de escritura para authenticated). Al aplicar esta migración todas las
-- empresas existentes quedan con los dos módulos activos.

create table public.tenant_modulos (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  modulo    text not null check (modulo in ('mantenimiento', 'almacen')),
  estado    text not null default 'activo' check (estado in ('activo', 'prueba', 'apagado')),
  vence_en  date,
  creado_en timestamptz not null default now(),
  primary key (tenant_id, modulo),
  check (estado = 'prueba' or vence_en is null)
);
alter table public.tenant_modulos enable row level security;
create policy tenant_modulos_select on public.tenant_modulos for select to authenticated
  using (tenant_id = (select private.tenant_actual()));
revoke all on public.tenant_modulos from public, anon, authenticated;
grant select on public.tenant_modulos to authenticated;

insert into public.tenant_modulos (tenant_id, modulo, estado)
select t.id, m.modulo, 'activo' from public.tenants t cross join (values ('mantenimiento'), ('almacen')) m(modulo)
on conflict do nothing;

-- Toda empresa nueva arranca con Mantenimiento activo y 30 días de prueba del almacén.
create or replace function private.modulos_de_empresa_nueva()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.tenant_modulos (tenant_id, modulo, estado, vence_en)
  values (new.id, 'mantenimiento', 'activo', null),
         (new.id, 'almacen', 'prueba', current_date + 30)
  on conflict do nothing;
  return null;
end;
$$;
revoke all on function private.modulos_de_empresa_nueva() from public, anon, authenticated;
create trigger tenants_modulos after insert on public.tenants
  for each row execute function private.modulos_de_empresa_nueva();

-- ¿La empresa del usuario tiene el módulo vigente? (activo, o en prueba sin vencer)
create or replace function private.modulo_activo(p_modulo text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select m.estado = 'activo' or (m.estado = 'prueba' and (m.vence_en is null or m.vence_en >= current_date))
                   from public.tenant_modulos m
                   where m.tenant_id = (select private.tenant_actual()) and m.modulo = p_modulo), false)
$$;
revoke all on function private.modulo_activo(text) from public, anon;
grant execute on function private.modulo_activo(text) to authenticated;

-- Candado de datos: sin el módulo del almacén no se escribe en sus tablas, ni siquiera con las funciones de carga
-- (los triggers corren también dentro de las funciones security definer). Solo insert y update: borrar no es una
-- escritura del usuario (eliminar una planta se lleva su bodega) y los movimientos no se borran.
create or replace function private.exigir_modulo_almacen()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- La bodega de una planta nueva la crea otro trigger (profundidad 2): no depende del módulo.
  if tg_table_name = 'bodegas' and tg_op = 'INSERT' and pg_trigger_depth() > 1 then
    return new;
  end if;
  if not (select private.modulo_activo('almacen')) then
    raise exception 'El módulo de almacén no está activo para esta empresa' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.exigir_modulo_almacen() from public, anon, authenticated;
create trigger bodegas_modulo before insert or update on public.bodegas
  for each row execute function private.exigir_modulo_almacen();
create trigger materiales_modulo before insert or update on public.materiales
  for each row execute function private.exigir_modulo_almacen();
create trigger movimientos_refaccion_modulo before insert on public.movimientos_refaccion
  for each row execute function private.exigir_modulo_almacen();

-- Lectura: sin el módulo vigente las tablas del almacén no devuelven filas.
drop policy bodegas_select on public.bodegas;
create policy bodegas_select on public.bodegas for select to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.modulo_activo('almacen'))
         and ((select private.almacenes_actuales()) is null or id_almacen = any ((select private.almacenes_actuales())::uuid[])));
drop policy materiales_select on public.materiales;
create policy materiales_select on public.materiales for select to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.modulo_activo('almacen')));
drop policy movimientos_refaccion_select on public.movimientos_refaccion;
create policy movimientos_refaccion_select on public.movimientos_refaccion for select to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.modulo_activo('almacen'))
         and ((select private.almacenes_actuales()) is null
              or exists (select 1 from public.bodegas b
                         where b.tenant_id = movimientos_refaccion.tenant_id and b.id_bodega = movimientos_refaccion.id_bodega
                           and b.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));

-- ---------------------------------------------------------------------------------------------------------------
-- Campos nuevos
-- ---------------------------------------------------------------------------------------------------------------

alter table public.materiales
  add column clasificacion text not null default 'C' check (clasificacion in ('A', 'B', 'C')),
  add column moneda text not null default 'MXN' check (moneda ~ '^[A-Z]{3}$');
-- Quién recibe (entrada), a quién se entregó (salida) o quién devuelve (devolución). Texto libre: puede ser una
-- persona o un área que no tiene usuario. La factura de ingreso y el folio de salida o devolución van en `referencia`.
alter table public.movimientos_refaccion add column persona text check (char_length(persona) <= 80);

-- Existencias con los campos nuevos al final (create or replace solo permite agregar columnas al final).
create or replace view public.v_existencias with (security_invoker = true) as
select b.id_bodega, b.nombre as nombre_bodega, b.id_almacen, a.nombre_almacen,
       m.id_material, m.clave, m.descripcion, m.unidad, m.categoria, m.ubicacion,
       s.existencia, m.minimo, m.maximo, m.costo_unitario,
       round(s.existencia * m.costo_unitario, 2) as valor,
       (m.minimo > 0 and s.existencia <= m.minimo) as bajo_minimo,
       s.ultimo_movimiento, m.activo as material_activo,
       m.clasificacion, m.moneda
from (select x.tenant_id, x.id_bodega, x.id_material, sum(x.cantidad) as existencia, max(x.fecha) as ultimo_movimiento
      from public.movimientos_refaccion x group by x.tenant_id, x.id_bodega, x.id_material) s
join public.bodegas b on b.tenant_id = s.tenant_id and b.id_bodega = s.id_bodega
join public.materiales m on m.tenant_id = s.tenant_id and m.id_material = s.id_material
join public.almacenes a on a.tenant_id = b.tenant_id and a.id_almacen = b.id_almacen;

-- ---------------------------------------------------------------------------------------------------------------
-- registrar_movimiento_refaccion con la persona (recibe / entrega / devuelve). La firma anterior se retira.
-- ---------------------------------------------------------------------------------------------------------------

drop function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text);

create or replace function public.registrar_movimiento_refaccion(
  p_id_bodega uuid, p_id_material uuid, p_tipo text, p_cantidad numeric,
  p_id_orden uuid default null, p_id_equipo uuid default null,
  p_referencia text default null, p_nota text default null, p_persona text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant     uuid := (select private.tenant_actual());
  v_almacen    uuid;
  v_costo      numeric;
  v_mat_activo boolean;
  v_cant       numeric;
  v_exist      numeric;
  v_o_almacen  uuid;
  v_o_equipo   uuid;
  v_id         uuid;
  v_ref        text := nullif(btrim(coalesce(p_referencia, '')), '');
  v_nota       text := nullif(btrim(coalesce(p_nota, '')), '');
  v_persona    text := nullif(btrim(coalesce(p_persona, '')), '');
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,supervisor,coordinador,almacenista}')) then
    raise exception 'No tienes permiso para registrar movimientos de refacciones' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('entrada', 'salida', 'ajuste', 'devolucion') then
    raise exception 'Tipo de movimiento no válido' using errcode = '22023';
  end if;
  v_cant := round(p_cantidad, 3);
  if v_cant is null or v_cant = 0 or abs(v_cant) >= 1e11 then
    raise exception 'Escribe una cantidad válida' using errcode = '22023';
  end if;
  if p_tipo <> 'ajuste' and v_cant < 0 then
    raise exception 'La cantidad va en positivo; el tipo de movimiento le da el signo' using errcode = '22023';
  end if;
  if char_length(v_ref) > 80 or char_length(v_nota) > 500 or char_length(v_persona) > 80 then
    raise exception 'La referencia y la persona admiten 80 caracteres y la nota 500' using errcode = '22023';
  end if;
  if (p_id_orden is not null or p_id_equipo is not null) and p_tipo not in ('salida', 'devolucion') then
    raise exception 'Solo las salidas y devoluciones se ligan a una orden o a un equipo' using errcode = '22023';
  end if;

  v_almacen := private.bodega_permitida(p_id_bodega);

  select m.costo_unitario, m.activo into v_costo, v_mat_activo
  from public.materiales m where m.tenant_id = v_tenant and m.id_material = p_id_material
  for update;  -- un movimiento a la vez por material: la existencia no queda negativa por dos salidas simultáneas
  if v_costo is null then
    raise exception 'El material no existe' using errcode = '22023';
  end if;
  if not v_mat_activo then
    raise exception 'El material está desactivado' using errcode = '22023';
  end if;

  if p_id_orden is not null then
    select coalesce(o.id_almacen, e.id_almacen), o.id_equipo into v_o_almacen, v_o_equipo
    from public.ordenes_mantenimiento o
    left join public.equipos e on e.tenant_id = o.tenant_id and e.id_equipo = o.id_equipo
    where o.tenant_id = v_tenant and o.id_orden = p_id_orden;
    if not found then
      raise exception 'La orden no existe' using errcode = '22023';
    end if;
    if v_o_almacen is distinct from v_almacen then
      raise exception 'La orden es de otra planta: usa la bodega de su planta' using errcode = '22023';
    end if;
    if p_id_equipo is null then
      p_id_equipo := v_o_equipo;
    elsif v_o_equipo is not null and v_o_equipo <> p_id_equipo then
      raise exception 'El equipo no es el de la orden' using errcode = '22023';
    end if;
  end if;
  if p_id_equipo is not null
     and not exists (select 1 from public.equipos e where e.tenant_id = v_tenant and e.id_equipo = p_id_equipo) then
    raise exception 'El equipo no existe' using errcode = '22023';
  end if;

  v_cant := case p_tipo when 'salida' then -abs(v_cant) when 'ajuste' then v_cant else abs(v_cant) end;
  select coalesce(sum(x.cantidad), 0) into v_exist
  from public.movimientos_refaccion x
  where x.tenant_id = v_tenant and x.id_bodega = p_id_bodega and x.id_material = p_id_material;
  if v_exist + v_cant < 0 then
    if p_tipo = 'ajuste' then
      raise exception 'El ajuste dejaría la existencia negativa: hay % y quieres restar %', trim_scale(v_exist), trim_scale(-v_cant)
        using errcode = '22023';
    end if;
    raise exception 'Existencia insuficiente: hay % y quieres sacar %', trim_scale(v_exist), trim_scale(-v_cant)
      using errcode = '22023';
  end if;

  insert into public.movimientos_refaccion (tenant_id, id_bodega, id_material, tipo, cantidad, costo_unitario,
                                            id_orden, id_equipo, referencia, nota, persona, usuario_id)
  values (v_tenant, p_id_bodega, p_id_material, p_tipo, v_cant, v_costo,
          p_id_orden, p_id_equipo, v_ref, v_nota, v_persona, (select auth.uid()))
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'cantidad', v_cant, 'costo_unitario', v_costo,
                            'existencia', v_exist + v_cant);
end;
$$;
revoke all on function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text, text) from public, anon;
grant execute on function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text, text) to authenticated;

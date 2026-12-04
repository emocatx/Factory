-- Plantas: eliminar una planta y vaciar sus equipos (solo admin, con el nombre de la planta como confirmación).
-- La planta es el almacén. Borra lo que cuelga de ella: órdenes, equipos (con sus planes y programa en cascada) y,
-- al eliminar, las asignaciones de personas. Las órdenes se borran por almacén y por equipo, porque una orden puede
-- tener el almacén de una planta y el equipo de otra, y la base no deja borrar un equipo con órdenes.
-- Simular antes de borrar: resumen_planta cuenta lo que se llevaría cada una, sin tocar nada.

create or replace function public.resumen_planta(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_nombre text;
begin
  if v_tenant is null or not (select private.tiene_rol('{admin}')) then
    raise exception 'Solo el administrador puede ver esto' using errcode = '42501';
  end if;
  select a.nombre_almacen into v_nombre from public.almacenes a where a.id_almacen = p_id and a.tenant_id = v_tenant;
  if v_nombre is null then raise exception 'La planta no existe' using errcode = '22023'; end if;

  return jsonb_build_object(
    'nombre', v_nombre,
    'equipos', (select count(*) from public.equipos e where e.tenant_id = v_tenant and e.id_almacen = p_id),
    'ordenes', (select count(*) from public.ordenes_mantenimiento o
                where o.tenant_id = v_tenant and (o.id_almacen = p_id
                  or o.id_equipo in (select e.id_equipo from public.equipos e where e.tenant_id = v_tenant and e.id_almacen = p_id))),
    'planes_asignados', (select count(*) from public.plan_equipos x join public.equipos e on e.tenant_id = x.tenant_id and e.id_equipo = x.id_equipo
                         where e.tenant_id = v_tenant and e.id_almacen = p_id),
    'programa', (select count(*) from public.programa_mantenimiento x join public.equipos e on e.tenant_id = x.tenant_id and e.id_equipo = x.id_equipo
                 where e.tenant_id = v_tenant and e.id_almacen = p_id),
    'personas', (select count(*) from public.usuarios_almacenes ua where ua.tenant_id = v_tenant and ua.almacen_id = p_id)
  );
end;
$$;

-- Borra equipos y órdenes de la planta y deja UN registro en la bitácora (no uno por fila).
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
  -- Un solo registro de bitácora en lugar de uno por fila (mismo mecanismo que la carga del programa).
  perform set_config('factory.carga_masiva', '1', true);

  delete from public.ordenes_mantenimiento o
   where o.tenant_id = v_tenant
     and (o.id_almacen = p_id
          or o.id_equipo in (select e.id_equipo from public.equipos e where e.tenant_id = v_tenant and e.id_almacen = p_id));
  delete from public.equipos e where e.tenant_id = v_tenant and e.id_almacen = p_id;
  if p_eliminar then
    delete from public.almacenes a where a.tenant_id = v_tenant and a.id_almacen = p_id;
  end if;

  insert into public.bitacora (tenant_id, pilar, tabla, registro_id, accion, datos_antes, datos_despues, usuario_id)
  values (v_tenant, null, 'almacenes', p_id, case when p_eliminar then 'eliminacion' else 'vaciado' end,
          v_resumen, null, (select auth.uid()));
  return v_resumen;
end;
$$;

create or replace function public.eliminar_planta(p_id uuid, p_nombre text)
returns jsonb language sql security definer set search_path = '' as $$
  select private.vaciar_planta(p_id, p_nombre, true)
$$;

create or replace function public.vaciar_planta(p_id uuid, p_nombre text)
returns jsonb language sql security definer set search_path = '' as $$
  select private.vaciar_planta(p_id, p_nombre, false)
$$;

revoke all on function private.vaciar_planta(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.resumen_planta(uuid) from public, anon;
revoke execute on function public.eliminar_planta(uuid, text) from public, anon;
revoke execute on function public.vaciar_planta(uuid, text) from public, anon;
grant execute on function public.resumen_planta(uuid) to authenticated;
grant execute on function public.eliminar_planta(uuid, text) to authenticated;
grant execute on function public.vaciar_planta(uuid, text) to authenticated;

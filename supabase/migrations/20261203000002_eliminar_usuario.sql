-- Eliminar una persona de la organización (solo admin). Sus órdenes y servicios del programa se quedan en el
-- historial sin su nombre; lo abierto a su cargo vuelve a pendiente / programado sin responsable. La cuenta de acceso
-- (auth.users) la borra después la acción del servidor con la clave de servicio.
-- Por qué una función: el borrado directo falla, porque ordenes_antes() restaura creado_por y solicitante_id y
-- bloquea los cambios a órdenes cerradas. Con la marca factory.borrando_usuario, y solo siendo admin, deja pasar el
-- cambio que quita las referencias a la persona.

create or replace function private.ordenes_antes()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_linea uuid;
  v_almacen uuid;
  v_pilar public.pilar;
  v_uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' and coalesce(current_setting('factory.importando', true), '') = '1'
     and (select private.tiene_rol('{admin}')) then
    new.folio_ticket := coalesce(nullif(upper(trim(coalesce(new.folio_ticket, ''))), ''),
                                 private.siguiente_folio(new.tenant_id, new.pilar));
    new.creado_por := coalesce(v_uid, new.creado_por);
    new.importada := true;
    if new.estatus_orden not in ('cerrada') then
      new.estatus_orden := 'pendiente';
      new.fecha_cierre := null;
    end if;
    if new.id_equipo is not null and new.id_almacen is null then
      select e.id_almacen into new.id_almacen
      from public.equipos e where e.tenant_id = new.tenant_id and e.id_equipo = new.id_equipo;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.folio_ticket := nullif(upper(trim(coalesce(new.folio_ticket, ''))), '');
    if new.folio_ticket is null then
      new.folio_ticket := private.siguiente_folio(new.tenant_id, new.pilar);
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

  if new.id_equipo is not null then
    select e.id_linea, e.id_almacen, e.tipo_pilar into v_linea, v_almacen, v_pilar
    from public.equipos e where e.tenant_id = new.tenant_id and e.id_equipo = new.id_equipo;
    if v_pilar is not null and v_pilar <> new.pilar then
      raise exception 'El equipo pertenece a otro pilar' using errcode = '23514';
    end if;
    if new.pilar = 'dorsales' then
      if new.id_linea is null then new.id_linea := v_linea;
      elsif v_linea is not null and v_linea <> new.id_linea then
        raise exception 'El equipo no pertenece a la línea seleccionada' using errcode = '23514';
      end if;
    end if;
    if new.id_almacen is null then new.id_almacen := v_almacen; end if;
  end if;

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

  insert into public.bitacora (tenant_id, pilar, tabla, registro_id, accion, datos_antes, datos_despues, usuario_id)
  values (v_tenant, null, 'usuarios_perfiles', p_id, 'eliminacion',
          jsonb_build_object('nombre', v_u.nombre, 'correo', v_u.correo, 'rol', v_u.rol,
                             'ordenes_ligadas', v_ordenes, 'ordenes_abiertas_a_pendiente', v_abiertas, 'servicios_programa', v_programa),
          null, v_yo);
  return jsonb_build_object('nombre', v_u.nombre, 'ordenes', v_ordenes, 'abiertas', v_abiertas, 'programa', v_programa);
end;
$$;

revoke execute on function public.eliminar_usuario(uuid) from public, anon;
grant execute on function public.eliminar_usuario(uuid) to authenticated;

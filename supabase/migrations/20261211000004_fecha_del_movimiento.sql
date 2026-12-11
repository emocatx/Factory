-- Fecha del movimiento de refacciones: una entrada (o salida, devolución) se puede capturar con la fecha en que
-- ocurrió, de hasta 30 días atrás y nunca futura (para todos los roles; el almacenista lo controla).
--
-- · movimientos_refaccion.fecha guarda la fecha del movimiento; capturado_en, cuándo se capturó de verdad
--   (null en lo anterior: se capturó en su fecha).
-- · La existencia es la suma de todos los movimientos, así que no depende de la fecha; el costo es el vigente.
-- · registrar_movimiento_refaccion gana p_fecha (date, opcional). La versión anterior se reemplaza.
alter table public.movimientos_refaccion add column capturado_en timestamptz;

drop function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text, text, text);

create or replace function public.registrar_movimiento_refaccion(
  p_id_bodega uuid, p_id_material uuid, p_tipo text, p_cantidad numeric,
  p_id_orden uuid default null, p_id_equipo uuid default null, p_referencia text default null,
  p_nota text default null, p_persona text default null, p_destino text default null, p_fecha date default null)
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
  v_destino    text := nullif(btrim(coalesce(p_destino, '')), '');
  v_hoy        date := (now() at time zone 'America/Mexico_City')::date;
  v_fecha      timestamptz := now();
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
  if v_destino is not null then
    if v_destino not in ('general', 'epp', 'limpieza', 'inmueble', 'oficina', 'instalaciones') then
      raise exception 'Destino no válido' using errcode = '22023';
    end if;
    if p_tipo <> 'salida' then
      raise exception 'Solo las salidas llevan destino' using errcode = '22023';
    end if;
    if p_id_orden is not null or p_id_equipo is not null then
      raise exception 'Una salida va a un equipo, a una orden o a un destino, no a varios' using errcode = '22023';
    end if;
  end if;
  if p_fecha is not null and p_fecha <> v_hoy then
    if p_tipo = 'ajuste' then
      raise exception 'Un ajuste se registra con la fecha de hoy' using errcode = '22023';
    end if;
    if p_fecha > v_hoy then
      raise exception 'La fecha del movimiento no puede ser futura' using errcode = '22023';
    end if;
    if p_fecha < v_hoy - 30 then
      raise exception 'La fecha del movimiento no puede ser de hace más de 30 días' using errcode = '22023';
    end if;
    v_fecha := (p_fecha::timestamp + time '12:00') at time zone 'America/Mexico_City';
  end if;

  v_almacen := private.bodega_permitida(p_id_bodega);

  select m.costo_unitario, m.activo into v_costo, v_mat_activo
  from public.materiales m where m.tenant_id = v_tenant and m.id_material = p_id_material
  for update;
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
                                            id_orden, id_equipo, referencia, nota, persona, destino, usuario_id, fecha, capturado_en)
  values (v_tenant, p_id_bodega, p_id_material, p_tipo, v_cant, v_costo,
          p_id_orden, p_id_equipo, v_ref, v_nota, v_persona, v_destino, (select auth.uid()), v_fecha, now())
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'cantidad', v_cant, 'costo_unitario', v_costo,
                            'existencia', v_exist + v_cant);
end;
$$;

revoke all on function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text, text, text, date) from public, anon;
grant execute on function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text, text, text, date) to authenticated;

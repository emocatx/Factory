-- Bitácora por planta: quien tiene alcance por planta (técnicos, supervisores, almacenistas con plantas asignadas)
-- solo ve los movimientos de sus plantas. Admin, gerente y "todas las plantas" (almacenes_actuales() = null) ven todo.
--
-- Cómo se sabe la planta de cada evento:
--   equipos y órdenes  → id_almacen guardado en el evento, o que el equipo del evento sea visible hoy para la persona
--   almacenes          → el propio registro
--   programa           → que la fila del programa sea visible para la persona
--   materiales         → catálogo común: lo ven todos
--   personas y demás   → solo quien ve todas las plantas
--
-- Sin funciones nuevas: los "exists" pasan por el RLS de equipos y programa_mantenimiento, que ya filtra por planta.
-- (select private.almacenes_actuales()) se calcula una vez por consulta, no por fila.

drop policy bitacora_select on public.bitacora;
create policy bitacora_select on public.bitacora for select to authenticated
  using (
    tenant_id = (select private.tenant_actual())
    and (
      (select private.almacenes_actuales()) is null
      or (tabla in ('equipos', 'ordenes_mantenimiento') and (
        (coalesce(datos_despues, datos_antes) ->> 'id_almacen')::uuid = any ((select private.almacenes_actuales())::uuid[])
        or exists (
          select 1 from public.equipos e
          where e.id_equipo = (coalesce(datos_despues, datos_antes) ->> 'id_equipo')::uuid)))
      or (tabla = 'almacenes' and registro_id = any ((select private.almacenes_actuales())::uuid[]))
      or (tabla = 'programa_mantenimiento' and exists (
        select 1 from public.programa_mantenimiento x where x.id = registro_id))
      or tabla = 'materiales'
    )
  );

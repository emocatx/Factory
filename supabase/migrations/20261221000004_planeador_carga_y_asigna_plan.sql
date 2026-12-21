-- =====================================================================
-- Planeador: carga el plan de mantenimiento (Excel) y asigna sus servicios a los técnicos.
-- Requiere 20261221000002 y 20261221000003 ya aplicadas.
--
-- cargar_programa_anual y simular_programa_anual corren con los permisos de quien las llama (RLS): para que el
-- planeador pueda cargar, sus escrituras en equipos, almacenes (ficha de la nave) y programa_mantenimiento se
-- permiten SOLO dentro de una carga masiva (la función pone factory.carga_masiva = 1 dentro de su transacción).
-- Fuera de la carga, el planeador no puede crear ni editar equipos, plantas ni fechas del programa.
-- Planes y asignaciones de plan (planes_mantenimiento, plan_equipos): puede crear y editar, no borrar.
-- =====================================================================

-- ¿Estamos dentro de una carga masiva? (la pone la propia función de carga, solo dura la transacción)
create or replace function private.en_carga_masiva()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(current_setting('factory.carga_masiva', true), '') = '1'
$$;
revoke all on function private.en_carga_masiva() from public, anon;
grant execute on function private.en_carga_masiva() to authenticated;

-- Equipos: el administrador siempre; el planeador solo dentro de una carga del plan.
drop policy equipos_insert on public.equipos;
create policy equipos_insert on public.equipos for insert to authenticated
  with check (tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'::public.rol_usuario[]))
      or ((select private.tiene_rol('{planeador}'::public.rol_usuario[])) and (select private.en_carga_masiva()))));

drop policy equipos_update on public.equipos;
create policy equipos_update on public.equipos for update to authenticated
  using (tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'::public.rol_usuario[]))
      or ((select private.tiene_rol('{planeador}'::public.rol_usuario[])) and (select private.en_carga_masiva()))))
  with check (tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'::public.rol_usuario[]))
      or ((select private.tiene_rol('{planeador}'::public.rol_usuario[])) and (select private.en_carga_masiva()))));

-- Fichas de las naves que trae el archivo (andenes, pasillos): mismo criterio.
drop policy almacenes_update on public.almacenes;
create policy almacenes_update on public.almacenes for update to authenticated
  using (tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'::public.rol_usuario[]))
      or ((select private.tiene_rol('{planeador}'::public.rol_usuario[])) and (select private.en_carga_masiva()))))
  with check (tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'::public.rol_usuario[]))
      or ((select private.tiene_rol('{planeador}'::public.rol_usuario[])) and (select private.en_carga_masiva()))));

-- Fechas del programa: solo se insertan servicios nuevos, sin responsable ni estatus avanzado (igual que antes).
drop policy programa_insert on public.programa_mantenimiento;
create policy programa_insert on public.programa_mantenimiento for insert to authenticated
  with check (tenant_id = (select private.tenant_actual())
    and ((select private.tiene_rol('{admin}'::public.rol_usuario[]))
      or ((select private.tiene_rol('{planeador}'::public.rol_usuario[])) and (select private.en_carga_masiva())))
    and estatus = 'programado' and id_responsable is null and fecha_realizada is null and fecha_original is null
    and exists (select 1 from public.planes_mantenimiento p
      where p.tenant_id = programa_mantenimiento.tenant_id and p.id_plan = programa_mantenimiento.id_plan)
    and exists (select 1 from public.equipos e
      where e.tenant_id = programa_mantenimiento.tenant_id and e.id_equipo = programa_mantenimiento.id_equipo
        and ((select private.almacenes_actuales()) is null
          or e.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));

-- Planes y asignaciones de plan: el planeador crea y edita (no borra).
drop policy planes_insert on public.planes_mantenimiento;
create policy planes_insert on public.planes_mantenimiento for insert to authenticated
  with check (tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,planeador}'::public.rol_usuario[])));
drop policy planes_update on public.planes_mantenimiento;
create policy planes_update on public.planes_mantenimiento for update to authenticated
  using (tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,planeador}'::public.rol_usuario[])))
  with check (tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,planeador}'::public.rol_usuario[])));
drop policy plan_equipos_insert on public.plan_equipos;
create policy plan_equipos_insert on public.plan_equipos for insert to authenticated
  with check (tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,planeador}'::public.rol_usuario[])));
drop policy plan_equipos_update on public.plan_equipos;
create policy plan_equipos_update on public.plan_equipos for update to authenticated
  using (tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,planeador}'::public.rol_usuario[])))
  with check (tenant_id = (select private.tenant_actual())
    and (select private.tiene_rol('{admin,supervisor,coordinador,planeador}'::public.rol_usuario[])));

-- Las tres funciones conservan su cuerpo: solo cambia la lista de roles de su revisión de permiso.
-- (Se parchan desde su definición vigente; si el texto esperado no está, la migración se detiene.)
do $$
declare
  v_def text;
  v_nuevo text;
begin
  foreach v_def in array array['public.cargar_programa_anual(jsonb)', 'public.simular_programa_anual(jsonb)'] loop
    v_nuevo := pg_get_functiondef(v_def::regprocedure);
    if position('tiene_rol(''{admin}'')' in v_nuevo) = 0 then
      raise exception 'No se encontró la revisión de rol esperada en %', v_def;
    end if;
    v_nuevo := replace(v_nuevo, 'tiene_rol(''{admin}'')', 'tiene_rol(''{admin,planeador}'')');
    v_nuevo := replace(v_nuevo, 'Solo el administrador puede', 'Solo el administrador y el planeador pueden');
    execute v_nuevo;
  end loop;

  v_def := pg_get_functiondef('private.asignar_programa(uuid[], uuid)'::regprocedure);
  if position('tiene_rol(''{admin,supervisor,coordinador}'')' in v_def) = 0 then
    raise exception 'No se encontró la revisión de rol esperada en private.asignar_programa';
  end if;
  execute replace(v_def, 'tiene_rol(''{admin,supervisor,coordinador}'')', 'tiene_rol(''{admin,supervisor,coordinador,planeador}'')');
end;
$$;

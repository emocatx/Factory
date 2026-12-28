-- Actualizar el plan de mantenimiento: volver a subir el archivo reemplaza solo lo pendiente.
--
-- cargar_programa_anual solo agregaba: una fecha que cambiaba en el archivo quedaba dos veces y la vieja salía vencida.
-- Con p_datos ->> 'modo' = 'actualizar' se compara el archivo con lo programado y:
--   · no se toca lo completado, lo no realizado, lo que está en ejecución ni lo vencido;
--   · lo pendiente de hoy en adelante se mueve a la fecha nueva (conserva a su responsable), se quita o se agrega;
--   · solo entran las plantas, categorías y años que trae el archivo: subir montacargas no toca los andenes, y subir
--     el plan 2027 no toca lo pendiente de 2026;
--   · los equipos que no vienen en el archivo salen del programa solo con p_datos -> 'quitar_ausentes' = true.
-- Sin «modo» se comporta igual que antes. simular_programa_anual no cambia: corre esta carga y la deshace.

create or replace function private.actualizar_pendientes(p_datos jsonb, p_ids jsonb)
returns jsonb language plpgsql security definer set search_path = ''
-- El planificador no sabe cuántas filas trae el JSON y compararía todas contra todas: con miles de fechas, 10 veces más lento
set enable_nestloop = off as $$
declare
  v_tenant  uuid := (select private.tenant_actual());
  v_alm     uuid[] := (select private.almacenes_actuales());
  v_hoy     date := (now() at time zone 'America/Mexico_City')::date;
  v_quitar  boolean := coalesce((p_datos ->> 'quitar_ausentes')::boolean, false);
  v_masiva  text := coalesce(current_setting('factory.carga_masiva', true), '');
  v_archivo uuid[];
  v_anios   jsonb;
  v_pe      uuid[];
  v_planes  int; v_fuera int; v_vencidas int; v_hechas int; v_asig int;
  v_r       jsonb;
begin
  if v_tenant is null or not (select private.tiene_rol('{admin,planeador}')) then
    raise exception 'Solo el administrador y el planeador pueden cargar el programa anual' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_datos -> 'programa', '[]'::jsonb)) = 0 then
    return jsonb_build_object('programadas_nuevas', 0);
  end if;

  -- Equipos del archivo que son de la empresa y están al alcance de la persona
  select coalesce(array_agg(e.id_equipo), '{}') into v_archivo
  from public.equipos e
  where e.tenant_id = v_tenant and (v_alm is null or e.id_almacen = any (v_alm))
    and e.id_equipo in (select j.value::uuid from jsonb_each_text(p_ids) j);

  -- Lo que describe el archivo: planta, categoría y año. Nada fuera de esto se mueve ni se quita.
  -- «habia» = ya existía programa ahí; si no, es la primera carga y también entran las fechas ya pasadas.
  select coalesce(jsonb_agg(jsonb_build_object('alm', k.id_almacen, 'cat', k.cat, 'anio', k.anio, 'habia', exists (
      select 1 from public.programa_mantenimiento g
      join public.equipos e2 on e2.tenant_id = g.tenant_id and e2.id_equipo = g.id_equipo
      where g.tenant_id = v_tenant and g.origen = 'programa-anual'
        and e2.id_almacen = k.id_almacen and coalesce(e2.categoria, '') = k.cat
        and extract(year from coalesce(g.fecha_original, g.fecha_programada))::int = k.anio))), '[]'::jsonb)
  into v_anios
  from (
    select distinct e.id_almacen, coalesce(e.categoria, '') as cat, extract(year from x.f)::int as anio
    from jsonb_to_recordset(p_datos -> 'programa') as x(i int, n text, f date)
    join public.equipos e on e.id_equipo = (p_ids ->> x.i::text)::uuid
    where e.id_equipo = any (v_archivo) and x.f between date '2000-01-01' and date '2100-12-31'
  ) k;

  -- Nadie puede iniciar ni reasignar estos servicios mientras se comparan
  perform 1 from public.programa_mantenimiento g
  join public.equipos e on e.tenant_id = g.tenant_id and e.id_equipo = g.id_equipo
  where g.tenant_id = v_tenant and g.fecha_programada >= v_hoy
    and e.id_almacen in (select a.alm from jsonb_to_recordset(v_anios) as a(alm uuid))
  for update of g;

  -- Frecuencia y tareas del plan. Lo escrito a mano en Factory no se cambia por la nota automática de códigos SAP.
  update public.planes_mantenimiento pm
  set cada_dias = p.d,
      tareas = case when p.t is null or (p.t like 'Códigos de plan SAP:%' and coalesce(pm.tareas, '') <> ''
                                         and pm.tareas not like 'Códigos de plan SAP:%') then pm.tareas else p.t end
  from (
    select distinct on (lower(trim(x.n))) lower(trim(x.n)) as nombre, x.d, nullif(trim(x.t), '') as t
    from jsonb_to_recordset(coalesce(p_datos -> 'planes', '[]'::jsonb)) as x(n text, d int, t text)
    where x.d between 1 and 3650
  ) p
  where pm.tenant_id = v_tenant and pm.tipo = 'preventivo' and lower(trim(pm.nombre)) = p.nombre
    and (pm.cada_dias is distinct from p.d
         or (p.t is not null and pm.tareas is distinct from p.t
             and (p.t not like 'Códigos de plan SAP:%' or coalesce(pm.tareas, '') = '' or pm.tareas like 'Códigos de plan SAP:%')));
  get diagnostics v_planes = row_count;

  -- Sin servicio registrado, el próximo se cuenta desde la asignación: se pone al día con el archivo
  update public.plan_equipos pe
  set fecha_asignacion = x.f
  from jsonb_to_recordset(coalesce(p_datos -> 'asignaciones', '[]'::jsonb)) as x(i int, n text, f date), public.planes_mantenimiento pm
  where pm.tenant_id = v_tenant and lower(trim(pm.nombre)) = lower(trim(x.n))
    and pe.tenant_id = v_tenant and pe.id_plan = pm.id_plan and pe.id_equipo = (p_ids ->> x.i::text)::uuid
    and pe.id_equipo = any (v_archivo) and pe.ultimo_servicio is null
    and x.f is not null and pe.fecha_asignacion <> x.f;

  -- Asignaciones que ya no están en el archivo (solo las que nacieron de un programa); se quitan al final
  select coalesce(array_agg(pe.id), '{}') into v_pe
  from public.plan_equipos pe
  join public.equipos e on e.tenant_id = pe.tenant_id and e.id_equipo = pe.id_equipo
  where pe.tenant_id = v_tenant
    and (v_quitar or pe.id_equipo = any (v_archivo))
    and exists (select 1 from jsonb_to_recordset(v_anios) as a(alm uuid, cat text)
                where a.alm = e.id_almacen and a.cat = coalesce(e.categoria, ''))
    and exists (select 1 from public.programa_mantenimiento g
                where g.tenant_id = v_tenant and g.id_plan = pe.id_plan and g.id_equipo = pe.id_equipo and g.origen = 'programa-anual')
    and not exists (
      select 1 from jsonb_to_recordset(coalesce(p_datos -> 'asignaciones', '[]'::jsonb)) as x(i int, n text)
      join public.planes_mantenimiento pm on pm.tenant_id = v_tenant and lower(trim(pm.nombre)) = lower(trim(x.n))
      where pm.id_plan = pe.id_plan and (p_ids ->> x.i::text)::uuid = pe.id_equipo);

  -- Lo que no se toca, para decirlo en la vista previa
  select count(*) filter (where g.estatus in ('completado', 'en_ejecucion', 'no_realizado')),
         count(*) filter (where g.estatus in ('programado', 'asignado', 'reprogramado')
                            and least(g.fecha_programada, coalesce(g.fecha_original, g.fecha_programada)) < v_hoy),
         count(distinct g.id_equipo) filter (where g.estatus in ('programado', 'asignado', 'reprogramado') and g.origen = 'programa-anual'
                            and least(g.fecha_programada, coalesce(g.fecha_original, g.fecha_programada)) >= v_hoy
                            and not g.id_equipo = any (v_archivo))
  into v_hechas, v_vencidas, v_fuera
  from public.programa_mantenimiento g
  join public.equipos e on e.tenant_id = g.tenant_id and e.id_equipo = g.id_equipo
  join jsonb_to_recordset(v_anios) as a(alm uuid, cat text, anio int)
    on a.alm = e.id_almacen and a.cat = coalesce(e.categoria, '')
   and a.anio = extract(year from coalesce(g.fecha_original, g.fecha_programada))::int
  where g.tenant_id = v_tenant and (v_alm is null or e.id_almacen = any (v_alm));

  -- Cada servicio movido o quitado deja su renglón en la bitácora, también cuando carga el administrador
  perform set_config('factory.carga_masiva', '', true);

  with anios as materialized (
    select a.* from jsonb_to_recordset(v_anios) as a(alm uuid, cat text, anio int, habia boolean)
  ), arch as materialized (
    select distinct pm.id_plan, e.id_equipo, x.f, a.habia, coalesce(pm.cada_dias, 1) as cada
    from jsonb_to_recordset(p_datos -> 'programa') as x(i int, n text, f date)
    join public.equipos e on e.id_equipo = (p_ids ->> x.i::text)::uuid and e.id_equipo = any (v_archivo)
    join public.planes_mantenimiento pm on pm.tenant_id = v_tenant and lower(trim(pm.nombre)) = lower(trim(x.n))
    join public.plan_equipos pe on pe.tenant_id = v_tenant and pe.id_plan = pm.id_plan and pe.id_equipo = e.id_equipo
    join anios a on a.alm = e.id_almacen and a.cat = coalesce(e.categoria, '') and a.anio = extract(year from x.f)::int
  ), g as materialized (
    select pm.id, pm.id_plan, pm.id_equipo, pm.estatus, pm.origen, pm.fecha_programada as fp,
           coalesce(pm.fecha_original, pm.fecha_programada) as fo, pm.id_responsable,
           exists (select 1 from anios a where a.alm = e.id_almacen and a.cat = coalesce(e.categoria, '')
                     and a.anio = extract(year from coalesce(pm.fecha_original, pm.fecha_programada))::int) as en_alcance
    from public.programa_mantenimiento pm
    join public.equipos e on e.tenant_id = pm.tenant_id and e.id_equipo = pm.id_equipo
    where pm.tenant_id = v_tenant and (v_alm is null or e.id_almacen = any (v_alm))
      and e.id_almacen in (select a.alm from anios a)
  ), libres as materialized (  -- fechas del archivo que todavía no tienen servicio
    select a.* from arch a
    where not exists (select 1 from g where g.id_plan = a.id_plan and g.id_equipo = a.id_equipo and g.fp = a.f)
      and not exists (select 1 from g where g.id_plan = a.id_plan and g.id_equipo = a.id_equipo and g.fo = a.f)
  ), sueltas as materialized (  -- servicios cuya fecha ya no viene en el archivo
    select g.* from g
    where g.en_alcance
      and not exists (select 1 from arch a where a.id_plan = g.id_plan and a.id_equipo = g.id_equipo and a.f = g.fp)
      and not exists (select 1 from arch a where a.id_plan = g.id_plan and a.id_equipo = g.id_equipo and a.f = g.fo)
  ), cubiertas as (  -- el servicio ya se hizo (o se está haciendo) y el archivo solo le cambió el día: no se programa otra vez
    select distinct c.id_plan, c.id_equipo, c.f
    from sueltas s
    cross join lateral (
      select l.id_plan, l.id_equipo, l.f from libres l
      where l.id_plan = s.id_plan and l.id_equipo = s.id_equipo and abs(l.f - s.fo) * 2 <= l.cada
        and extract(year from l.f) = extract(year from s.fo)
      order by abs(l.f - s.fo), l.f limit 1) c
    where s.estatus in ('completado', 'en_ejecucion')
  ), nuevas as materialized (
    select l.*, row_number() over (partition by l.id_plan, l.id_equipo, l.f >= v_hoy order by l.f) as k
    from libres l
    where (l.f >= v_hoy or not l.habia)
      and not exists (select 1 from cubiertas c where c.id_plan = l.id_plan and c.id_equipo = l.id_equipo and c.f = l.f)
  ), sobran as materialized (
    select s.*, row_number() over (partition by s.id_plan, s.id_equipo order by s.fp, s.id) as k
    from sueltas s
    where s.estatus in ('programado', 'asignado', 'reprogramado') and s.origen = 'programa-anual'
      and s.fp >= v_hoy and s.fo >= v_hoy
      and (v_quitar or s.id_equipo = any (v_archivo))
  ), cruce as materialized (
    select s.id, coalesce(s.id_plan, n.id_plan) as id_plan, coalesce(s.id_equipo, n.id_equipo) as id_equipo,
           s.fp as antes, n.f as ahora, s.id_responsable
    from sobran s
    full join (select * from nuevas where f >= v_hoy) n on n.id_plan = s.id_plan and n.id_equipo = s.id_equipo and n.k = s.k
    union all
    select null, n.id_plan, n.id_equipo, null, n.f, null from nuevas n where n.f < v_hoy
  ), mov as (
    update public.programa_mantenimiento pm
    set fecha_programada = c.ahora, fecha_original = null, motivo = null,
        estatus = case when pm.id_responsable is null then 'programado' else 'asignado' end
    from cruce c where pm.id = c.id and c.ahora is not null
    returning 1
  ), del as (
    delete from public.programa_mantenimiento pm using cruce c
    where pm.id = c.id and c.ahora is null
    returning 1
  ), ins as (
    insert into public.programa_mantenimiento (tenant_id, id_plan, id_equipo, fecha_programada, origen)
    select v_tenant, c.id_plan, c.id_equipo, c.ahora, 'programa-anual' from cruce c where c.id is null
    returning 1
  )
  select jsonb_build_object(
    'programadas_nuevas', (select count(*) from ins),
    'movidas', (select count(*) from mov),
    'quitadas', (select count(*) from del),
    'movidas_con_responsable', (select count(*) from cruce c where c.id is not null and c.ahora is not null and c.id_responsable is not null),
    'quitadas_con_responsable', (select count(*) from cruce c where c.id is not null and c.ahora is null and c.id_responsable is not null),
    'cambios_programa', coalesce((
      select jsonb_agg(jsonb_build_object('equipo', t.nombre_equipo, 'plan', t.nombre, 'antes', t.antes, 'ahora', t.ahora) order by t.o)
      from (
        select e.nombre_equipo, pm.nombre, c.antes, c.ahora,
               row_number() over (order by c.ahora is not null, e.nombre_equipo, coalesce(c.antes, c.ahora)) as o
        from cruce c
        join public.equipos e on e.id_equipo = c.id_equipo
        join public.planes_mantenimiento pm on pm.id_plan = c.id_plan
        where c.id is not null
        order by o limit 300) t), '[]'::jsonb))
  into v_r;

  -- Con algo todavía abierto (vencido o en ejecución) la asignación se queda hasta que se cierre
  delete from public.plan_equipos pe
  where pe.id = any (v_pe) and pe.tenant_id = v_tenant
    and not exists (select 1 from public.programa_mantenimiento g
                    where g.tenant_id = v_tenant and g.id_plan = pe.id_plan and g.id_equipo = pe.id_equipo
                      and g.estatus in ('programado', 'asignado', 'reprogramado', 'en_ejecucion'));
  get diagnostics v_asig = row_count;

  perform set_config('factory.carga_masiva', v_masiva, true);
  return v_r || jsonb_build_object('planes_cambiados', v_planes, 'asignaciones_quitadas', v_asig, 'equipos_ausentes', v_fuera,
                                   'cerradas_intactas', v_hechas, 'vencidas_intactas', v_vencidas);
end;
$$;
revoke all on function private.actualizar_pendientes(jsonb, jsonb) from public, anon;
grant execute on function private.actualizar_pendientes(jsonb, jsonb) to authenticated;

-- Igual que la vigente, con el modo «actualizar» en el paso de las fechas programadas.
create or replace function public.cargar_programa_anual(p_datos jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ids jsonb;
  v_ins int; v_upd int; v_planes int; v_asig int; v_fichas int; v_prog int;
  v_resumen jsonb;
  v_act jsonb := '{}'::jsonb;
begin
  if not (select private.tiene_rol('{admin,planeador}')) then
    raise exception 'Solo el administrador y el planeador pueden cargar el programa anual' using errcode = '42501';
  end if;
  if jsonb_typeof(p_datos -> 'activos') is distinct from 'array' or jsonb_array_length(p_datos -> 'activos') = 0 then
    raise exception 'El programa no trae activos';
  end if;
  if jsonb_array_length(p_datos -> 'activos') > 20000 then
    raise exception 'Demasiados activos para una sola carga';
  end if;
  if p_datos ? 'programa' and jsonb_typeof(p_datos -> 'programa') is distinct from 'array' then
    raise exception 'Las fechas programadas no tienen el formato esperado';
  end if;
  if jsonb_array_length(coalesce(p_datos -> 'programa', '[]'::jsonb)) > 100000 then
    raise exception 'Demasiadas fechas programadas para una sola carga';
  end if;
  perform set_config('factory.carga_masiva', '1', true);

  with a as materialized (
    select x.i, x.alm, nullif(trim(x.sap), '') as sap,
           coalesce(nullif(left(trim(x.clave), 40), ''), case when x.cons is not null then 'EQ-' || x.cons end) as clave,
           trim(x.nombre) as nombre, x.cat, gen_random_uuid() as nuevo
    from jsonb_to_recordset(p_datos -> 'activos') as x(i int, alm uuid, sap text, cons int, clave text, nombre text, cat text)
  ), m as materialized (
    select a.*,
      coalesce(
        (select e.id_equipo from public.equipos e where a.sap is not null and e.sap_id = a.sap),
        (select e.id_equipo from public.equipos e where a.clave is not null and e.clave_id = a.clave),
        (select e.id_equipo from public.equipos e
          where e.id_almacen = a.alm and lower(e.nombre_equipo) = lower(a.nombre) limit 1)
      ) as existente
    from a
  ), ins as (
    insert into public.equipos (id_equipo, id_almacen, sap_id, clave_id, nombre_equipo, categoria)
    select m.nuevo, m.alm, m.sap, m.clave, m.nombre, m.cat
    from m where m.existente is null
    returning 1
  ), upd as (
    update public.equipos e
    set nombre_equipo = m.nombre, categoria = m.cat, id_almacen = m.alm, clave_id = coalesce(m.clave, e.clave_id)
    from m where e.id_equipo = m.existente
    returning 1
  )
  select jsonb_object_agg(m.i::text, coalesce(m.existente, m.nuevo)), (select count(*) from ins), (select count(*) from upd)
  into v_ids, v_ins, v_upd
  from m;

  with p as (
    select distinct on (lower(trim(x.n))) trim(x.n) as nombre, x.d as cada, nullif(trim(x.t), '') as tareas
    from jsonb_to_recordset(coalesce(p_datos -> 'planes', '[]'::jsonb)) as x(n text, d int, t text)
    where length(trim(x.n)) between 2 and 80 and x.d between 1 and 3650
  ), ins as (
    insert into public.planes_mantenimiento (nombre, tipo, cada_dias, tareas)
    select p.nombre, 'preventivo', p.cada, p.tareas from p
    on conflict (tenant_id, (lower(trim(both from nombre)))) do nothing
    returning 1
  )
  select count(*) into v_planes from ins;

  with x as (
    select (v_ids ->> r.i::text)::uuid as id_equipo, lower(trim(r.n)) as plan, r.f as desde
    from jsonb_to_recordset(coalesce(p_datos -> 'asignaciones', '[]'::jsonb)) as r(i int, n text, f date)
  ), ins as (
    insert into public.plan_equipos (id_plan, id_equipo, fecha_asignacion)
    select pm.id_plan, x.id_equipo, coalesce(x.desde, (now() at time zone 'America/Mexico_City')::date)
    from x join public.planes_mantenimiento pm on lower(trim(pm.nombre)) = x.plan
    where x.id_equipo is not null
    on conflict (id_plan, id_equipo) do nothing
    returning 1
  )
  select count(*) into v_asig from ins;

  if p_datos ->> 'modo' = 'actualizar' then
    v_act := private.actualizar_pendientes(p_datos, v_ids);
    v_prog := (v_act ->> 'programadas_nuevas')::int;
  else
    with r as (
      select distinct (v_ids ->> x.i::text)::uuid as id_equipo, lower(trim(x.n)) as plan, x.f
      from jsonb_to_recordset(coalesce(p_datos -> 'programa', '[]'::jsonb)) as x(i int, n text, f date)
      where x.f between date '2000-01-01' and date '2100-12-31'
    ), ins as (
      insert into public.programa_mantenimiento (id_plan, id_equipo, fecha_programada, origen)
      select pe.id_plan, pe.id_equipo, r.f, 'programa-anual'
      from r
      join public.planes_mantenimiento pm on lower(trim(pm.nombre)) = r.plan
      join public.plan_equipos pe on pe.id_plan = pm.id_plan and pe.id_equipo = r.id_equipo
      where not exists (
        select 1 from public.programa_mantenimiento g
        where g.tenant_id = pe.tenant_id and g.id_plan = pe.id_plan and g.id_equipo = pe.id_equipo and g.fecha_original = r.f)
      on conflict (tenant_id, id_plan, id_equipo, fecha_programada) do nothing
      returning 1
    )
    select count(*) into v_prog from ins;
  end if;

  with f as (
    select x.alm, x.ficha from jsonb_to_recordset(coalesce(p_datos -> 'fichas', '[]'::jsonb)) as x(alm uuid, ficha jsonb)
  ), upd as (
    -- lo capturado a mano (ficha.manual = ["andenes", "pasillos", …]) no se pisa; el archivo nunca marca 'manual'
    update public.almacenes a set ficha = coalesce(a.ficha, '{}'::jsonb) || case
        when jsonb_typeof(a.ficha -> 'manual') = 'array' and jsonb_array_length(a.ficha -> 'manual') > 0
          then (f.ficha - 'manual') - (array(select jsonb_array_elements_text(a.ficha -> 'manual')) || array['fuente', 'actualizado'])
        else f.ficha - 'manual'
      end
    from f where a.id_almacen = f.alm
    returning 1
  )
  select count(*) into v_fichas from upd;

  v_resumen := jsonb_build_object(
    'archivo', p_datos ->> 'archivo', 'equipos_nuevos', v_ins, 'equipos_actualizados', v_upd,
    'planes_nuevos', v_planes, 'asignaciones_nuevas', v_asig, 'programadas_nuevas', v_prog, 'fichas', v_fichas) || (v_act - 'cambios_programa');
  perform private.bitacora_carga(v_resumen);
  -- el detalle fecha por fecha es para la vista previa; a la bitácora solo va el resumen
  return v_resumen || jsonb_build_object('cambios_programa', coalesce(v_act -> 'cambios_programa', '[]'::jsonb));
end;
$$;
revoke all on function public.cargar_programa_anual(jsonb) from public, anon;
grant execute on function public.cargar_programa_anual(jsonb) to authenticated;

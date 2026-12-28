-- Resumen de planes por año: cuánto va hecho, atrasado, en ejecución o pendiente, y qué hace un proveedor.
--
-- 1. equipos.mantto_externo: el servicio lo hace un proveedor. Sale de la célula E del CABLOMTO o de la columna
--    «Ejecuta» de la plantilla Factory; un archivo sin ese dato no cambia lo que ya estaba.
-- 2. v_programa gana «proveedor» y «situacion», calculadas en un solo lugar: el resumen las cuenta y la lista filtra
--    por ellas, así la cifra que se toca siempre cuadra con lo que se abre.
-- 3. resumen_planes: conteos por año, parte (equipos o inmueble), quién lo hace y situación. Respeta la RLS.

alter table public.equipos add column mantto_externo boolean not null default false;
comment on column public.equipos.mantto_externo is 'El mantenimiento lo hace un proveedor (célula E del programa anual)';

-- Las columnas nuevas van al final (create or replace view no permite mover las que ya existen).
create or replace view public.v_programa with (security_invoker = true) as
 select pm.id,
    pm.tenant_id,
    pm.id_plan,
    pm.id_equipo,
    pm.fecha_programada,
    pm.fecha_original,
    coalesce(pm.fecha_original, pm.fecha_programada) as fecha_plan,
    pm.estatus,
    pm.id_responsable,
    u.nombre as responsable,
    pm.fecha_realizada,
    pm.motivo,
    pm.origen,
    pm.actualizado_por,
    pm.actualizado_en,
    e.nombre_equipo,
    e.sap_id,
    e.clave_id,
    e.categoria,
    e.id_almacen,
    a.nombre_almacen,
    p.nombre as plan,
    p.cada_dias,
    ((pm.estatus <> all (array['completado'::text, 'no_realizado'::text])) and (pm.fecha_programada < (date_trunc('week'::text, (now() at time zone 'America/Mexico_City'::text)))::date)) as vencido,
    ((pm.estatus = 'completado'::text) and (pm.fecha_realizada <= ((date_trunc('week'::text, (coalesce(pm.fecha_original, pm.fecha_programada))::timestamp with time zone))::date + 6))) as a_tiempo,
    pm.iniciado_en,
    pm.terminado_en,
    (e.mantto_externo or p.tipo = 'proveedor') as proveedor,
    case
      when pm.estatus = 'completado' then 'hecho'
      when pm.estatus = 'en_ejecucion' then 'en_ejecucion'
      when pm.estatus = 'no_realizado' then 'detalle'
      when pm.fecha_programada < (date_trunc('week', now() at time zone 'America/Mexico_City'))::date then 'atrasado'
      when pm.estatus = 'reprogramado' then 'detalle'
      else 'pendiente'
    end as situacion
   from public.programa_mantenimiento pm
     join public.equipos e on e.id_equipo = pm.id_equipo
     join public.planes_mantenimiento p on p.id_plan = pm.id_plan
     left join public.almacenes a on a.id_almacen = e.id_almacen
     left join public.usuarios_perfiles u on u.id = pm.id_responsable
  where e.estatus <> 'baja'::public.estatus_equipo;

create function public.resumen_planes(p_almacen uuid default null)
returns table (anio integer, inmueble boolean, proveedor boolean, situacion text, total bigint, a_la_fecha bigint, semana bigint)
language sql stable set search_path = '' as $$
  with h as (select (now() at time zone 'America/Mexico_City')::date as hoy)
  select extract(year from v.fecha_plan)::integer, private.es_inmueble(v.categoria), v.proveedor, v.situacion, count(*),
         count(*) filter (where v.fecha_plan <= h.hoy),
         count(*) filter (where v.fecha_programada between date_trunc('week', h.hoy)::date and date_trunc('week', h.hoy)::date + 6)
  from public.v_programa v cross join h
  where p_almacen is null or v.id_almacen = p_almacen
  group by 1, 2, 3, 4
$$;
revoke all on function public.resumen_planes(uuid) from public, anon;
grant execute on function public.resumen_planes(uuid) to authenticated;

-- La carga del programa guarda quién hace el servicio («ext»). Se parcha desde su definición vigente; si el texto
-- esperado no está, la migración se detiene.
do $$
declare
  v_def text := pg_get_functiondef('public.cargar_programa_anual(jsonb)'::regprocedure);
  v_par text[];
begin
  foreach v_par slice 1 in array array[
    ['x.cat, gen_random_uuid() as nuevo', 'x.cat, x.ext, gen_random_uuid() as nuevo'],
    ['nombre text, cat text)', 'nombre text, cat text, ext boolean)'],
    ['clave_id, nombre_equipo, categoria)', 'clave_id, nombre_equipo, categoria, mantto_externo)'],
    ['m.clave, m.nombre, m.cat', 'm.clave, m.nombre, m.cat, coalesce(m.ext, false)'],
    ['clave_id = coalesce(m.clave, e.clave_id)', 'clave_id = coalesce(m.clave, e.clave_id), mantto_externo = coalesce(m.ext, e.mantto_externo)']
  ] loop
    if (length(v_def) - length(replace(v_def, v_par[1], ''))) / length(v_par[1]) <> 1 then
      raise exception 'cargar_programa_anual no tiene una sola vez el texto esperado: %', v_par[1];
    end if;
    v_def := replace(v_def, v_par[1], v_par[2]);
  end loop;
  execute v_def;
end;
$$;

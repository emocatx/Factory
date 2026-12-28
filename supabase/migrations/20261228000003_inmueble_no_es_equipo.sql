-- Los trabajos de inmueble del plan (oficinas, baños, muros, pintura…) se programan como cualquier servicio, pero no son
-- equipos: no cuentan en la disponibilidad ni en los indicadores. Los distingue su categoría; la lista debe coincidir
-- con CATEGORIAS_INMUEBLE en lib/inmueble.ts.

create or replace function private.es_inmueble(p_categoria text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_categoria in ('taller', 'vestidor', 'bano', 'comedor', 'oficina', 'area', 'estructura', 'balizamiento',
                                  'exterior', 'jardineria', 'limpieza', 'pintura', 'servicio'), false)
$$;
revoke all on function private.es_inmueble(text) from public, anon;
grant execute on function private.es_inmueble(text) to authenticated, service_role;

create or replace view public.v_disponibilidad_almacen with (security_invoker = true) as
 SELECT a.tenant_id,
    a.id_almacen,
    a.nombre_almacen,
    count(e.id_equipo) FILTER (WHERE (e.estatus <> 'baja'::estatus_equipo)) AS total_equipos,
    count(e.id_equipo) FILTER (WHERE (e.estatus = 'en_paro'::estatus_equipo)) AS equipos_parados,
    count(e.id_equipo) FILTER (WHERE (e.estatus = 'activo'::estatus_equipo)) AS equipos_disponibles,
        CASE
            WHEN (count(e.id_equipo) FILTER (WHERE (e.estatus <> 'baja'::estatus_equipo)) = 0) THEN NULL::numeric
            ELSE round(((100.0 * (count(e.id_equipo) FILTER (WHERE (e.estatus = 'activo'::estatus_equipo)))::numeric) / (count(e.id_equipo) FILTER (WHERE (e.estatus <> 'baja'::estatus_equipo)))::numeric), 1)
        END AS pct_disponibilidad
   FROM (almacenes a
     JOIN equipos e ON ((e.id_almacen = a.id_almacen) AND NOT private.es_inmueble(e.categoria)))
  WHERE a.activo
  GROUP BY a.tenant_id, a.id_almacen, a.nombre_almacen;

-- Igual que la vigente; los activos evaluados ya no incluyen inmueble
CREATE OR REPLACE FUNCTION public.indicadores(p_id_linea uuid DEFAULT NULL::uuid, p_id_equipo uuid DEFAULT NULL::uuid, p_desde timestamp with time zone DEFAULT NULL::timestamp with time zone, p_hasta timestamp with time zone DEFAULT NULL::timestamp with time zone, p_id_almacen uuid DEFAULT NULL::uuid)
 RETURNS TABLE(activos_evaluados integer, ingresos bigint, cerradas bigint, en_paro bigint, horas_periodo numeric, horas_base numeric, horas_paro numeric, horas_paro_cerradas numeric, horas_operativas numeric, mttr_horas numeric, mtbf_horas numeric, disponibilidad_pct numeric, meta_mttr_horas numeric, meta_mtbf_horas numeric, meta_disponibilidad_pct numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with ord as (
    select o.* from public.ordenes_mantenimiento o
    where o.estatus_orden <> 'cancelada'
      and (p_id_linea is null or o.id_linea = p_id_linea)
      and (p_id_equipo is null or o.id_equipo = p_id_equipo)
      and (p_id_almacen is null or o.id_almacen = p_id_almacen)
  ),
  ventana as (
    select coalesce(p_desde, (select min(fecha_ingreso) from ord), now()) as desde,
           least(coalesce(p_hasta, now()), now()) as hasta
  ),
  activos as (
    select case when p_id_equipo is not null then 1 else
      (select count(*) from public.equipos e
        where e.estatus <> 'baja' and not private.es_inmueble(e.categoria)
          and (p_id_linea is null or e.id_linea = p_id_linea)
          and (p_id_almacen is null or e.id_almacen = p_id_almacen))::integer end as n
  ),
  en_ventana as (
    select o.*, greatest(0, extract(epoch from (
      least(coalesce(o.fecha_cierre, now()), v.hasta) - greatest(o.fecha_ingreso, v.desde))) / 3600.0) as paro_h
    from ord o, ventana v
    where o.fecha_ingreso < v.hasta and coalesce(o.fecha_cierre, now()) > v.desde
  ),
  calc as (
    select (select n from activos) as n,
      greatest(extract(epoch from (v.hasta - v.desde)) / 3600.0, 0) as h_periodo,
      (select count(*) from en_ventana where fecha_ingreso >= v.desde) as ingresos,
      (select count(*) from en_ventana where estatus_orden = 'cerrada' and fecha_cierre <= v.hasta) as cerradas,
      (select count(*) from ord where estatus_orden in ('pendiente', 'asignada', 'en_proceso')) as en_paro,
      coalesce((select sum(paro_h) from en_ventana), 0) as paro,
      coalesce((select sum(tiempo_paro_horas) from en_ventana where estatus_orden = 'cerrada' and fecha_cierre <= v.hasta), 0) as paro_cerr
    from ventana v
  )
  select c.n, c.ingresos, c.cerradas, c.en_paro,
    round(c.h_periodo::numeric, 1), round((c.n * c.h_periodo)::numeric, 1),
    round(c.paro::numeric, 1), round(c.paro_cerr::numeric, 1),
    round(greatest(c.n * c.h_periodo - c.paro, 0)::numeric, 1),
    case when c.cerradas > 0 then round((c.paro_cerr / c.cerradas)::numeric, 2) end,
    case when c.ingresos > 0 then round((greatest(c.n * c.h_periodo - c.paro, 0) / c.ingresos)::numeric, 2) end,
    case when c.n * c.h_periodo > 0 then round((100.0 * greatest(c.n * c.h_periodo - c.paro, 0) / (c.n * c.h_periodo))::numeric, 1) end,
    t.meta_mttr_horas, t.meta_mtbf_horas, t.meta_disponibilidad_pct
  from calc c cross join lateral (select * from public.tenants limit 1) t
$function$;

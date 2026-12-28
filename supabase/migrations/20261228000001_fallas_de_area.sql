-- =====================================================================
-- Factory · Fallas de área (sin equipo)
-- Una orden puede ser de un EQUIPO o de un ÁREA de la planta (Oficinas de RH,
-- Comedor, Despacho, Mesa de control…). El catálogo de áreas es de la empresa
-- (como las causas y los sistemas); la planta ya la lleva la orden.
-- Un área no se "detiene": puede tener varias órdenes abiertas a la vez.
-- =====================================================================

create table public.areas_falla (
  id_area         uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null default private.tenant_actual() references public.tenants (id) on delete cascade,
  nombre          text not null check (length(trim(nombre)) > 0),
  orden           integer not null default 100,
  activo          boolean not null default true,
  fecha_creacion  timestamptz not null default now(),
  unique (tenant_id, nombre),
  unique (tenant_id, id_area)
);
create index areas_falla_tenant_idx on public.areas_falla (tenant_id, activo, orden);
create trigger areas_falla_tenant_inmutable before update on public.areas_falla for each row execute function private.tenant_inmutable();

alter table public.areas_falla enable row level security;
create policy areas_falla_select on public.areas_falla for select to authenticated
  using (tenant_id = (select private.tenant_actual()));
create policy areas_falla_insert on public.areas_falla for insert to authenticated
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor}')));
create policy areas_falla_update on public.areas_falla for update to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin,supervisor}')))
  with check (tenant_id = (select private.tenant_actual()));
create policy areas_falla_delete on public.areas_falla for delete to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol('{admin}')));
revoke all on public.areas_falla from anon;
grant select, insert, update, delete on public.areas_falla to authenticated;

-- Áreas de partida para cada empresa que ya existe; el admin agrega las demás en Configuración.
insert into public.areas_falla (tenant_id, nombre, orden)
select t.id, a.nombre, a.orden
from public.tenants t
cross join (values
  ('Oficinas',                      10),
  ('Salas de juntas y capacitación', 20),
  ('Sanitarios y vestidores',       30),
  ('Comedor y cocineta',            40),
  ('Mesa de control, despacho y recepción', 50),
  ('Sistemas y SITE',               60),
  ('Archivo, insumos y almacén de limpieza', 70),
  ('Taller y áreas técnicas',       80),
  ('Lobby, pasillos y módulos de servicio', 90),
  ('Muros y exteriores',            100),
  ('Luminarias',                    110),
  ('Pisos, juntas y grietas del almacén', 120),
  ('Racks y estructura de almacenaje', 130)
) as a(nombre, orden)
on conflict do nothing;

-- La orden apunta a un equipo o a un área, nunca a los dos ni a ninguno.
alter table public.ordenes_mantenimiento add column id_area uuid;
alter table public.ordenes_mantenimiento
  add constraint ordenes_area_fk foreign key (tenant_id, id_area) references public.areas_falla (tenant_id, id_area) on delete restrict;
create index ordenes_area_idx on public.ordenes_mantenimiento (tenant_id, id_area) where id_area is not null;
alter table public.ordenes_mantenimiento drop constraint orden_destino_valido;
alter table public.ordenes_mantenimiento
  add constraint orden_destino_valido check ((id_equipo is not null) <> (id_area is not null));
-- Sin equipo, la planta no se deduce: una orden de área siempre lleva su planta.
alter table public.ordenes_mantenimiento
  add constraint orden_area_con_planta check (id_area is null or id_almacen is not null);

-- La vista de órdenes muestra el área donde antes iba el equipo; `nombre_area` e `id_area` permiten distinguirlas.
create or replace view public.v_ordenes_detalle with (security_invoker = true) as
 SELECT o.id_orden,
    o.tenant_id,
    o.folio_ticket,
    o.id_equipo,
    o.id_linea,
    o.id_almacen,
    o.id_origen,
    o.prioridad,
    o.solicitante_id,
    o.solicitante_nombre,
    o.solicitante_correo,
    o.recibe_nombre,
    o.asignado_a,
    o.descripcion_falla,
    o.estatus_orden,
    o.fecha_ingreso,
    o.fecha_asignacion,
    o.fecha_inicio,
    o.fecha_cierre,
    o.tiempo_paro_horas,
    o.tiempo_respuesta_horas,
    o.notas_cierre,
    o.motivo_cancelacion,
    o.creado_por,
    o.cerrado_por,
    o.fecha_creacion,
    o.id_modo,
    f.nombre AS nombre_origen,
    m.nombre AS nombre_modo,
    COALESCE(e.nombre_equipo, fe.nombre_equipo, ar.nombre) AS nombre_equipo,
    COALESCE(e.sap_id, fe.sap_id) AS sap_id,
    COALESCE(e.clave_id, fe.clave_id) AS clave_id,
    COALESCE(e.estatus, fe.estatus) AS estatus_equipo,
    a.nombre_almacen,
    l.nombre_linea,
    u.nombre AS nombre_asignado,
    t.zona_horaria,
    o.estatus_orden = ANY (ARRAY['pendiente'::estatus_orden, 'asignada'::estatus_orden, 'en_proceso'::estatus_orden]) AS abierta,
        CASE
            WHEN o.estatus_orden = ANY (ARRAY['pendiente'::estatus_orden, 'asignada'::estatus_orden, 'en_proceso'::estatus_orden]) THEN round(EXTRACT(epoch FROM now() - o.fecha_ingreso) / 3600.0, 2)
            ELSE o.tiempo_paro_horas
        END AS horas_transcurridas,
    COALESCE(e.serie, fe.serie) AS serie,
    o.etapa_compra,
    o.solped_numero,
    o.oc_numero,
    o.monto_estimado,
    o.fecha_entrega_comprometida,
    o.fecha_entrega_real,
    o.regularizacion_pendiente,
    o.id_area,
    ar.nombre AS nombre_area
   FROM ordenes_mantenimiento o
     JOIN tenants t ON t.id = o.tenant_id
     LEFT JOIN origenes_falla f ON f.id_origen = o.id_origen
     LEFT JOIN modos_falla m ON m.id_modo = o.id_modo
     LEFT JOIN equipos e ON e.id_equipo = o.id_equipo
     LEFT JOIN areas_falla ar ON ar.id_area = o.id_area
     LEFT JOIN LATERAL ( SELECT x.nombre_equipo,
            x.sap_id,
            x.clave_id,
            x.estatus,
            x.serie
           FROM private.ficha_equipo(o.id_equipo) x(id_equipo, tenant_id, id_almacen, id_linea, sap_id, clave_id, nombre_equipo, estatus, fecha_creacion, serie, propiedad, modelo, fabricante, proveedor, categoria, codigo_qr)
          WHERE e.id_equipo IS NULL AND o.id_equipo IS NOT NULL) fe ON true
     LEFT JOIN almacenes a ON a.id_almacen = o.id_almacen
     LEFT JOIN lineas_dorsales l ON l.id_linea = o.id_linea
     LEFT JOIN usuarios_perfiles u ON u.id = o.asignado_a;

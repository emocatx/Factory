-- Sistemas de falla: el catálogo de componentes (modos_falla) pasa a los 14 sistemas del manual de clasificación.
-- No se borra nada: los componentes que ya existen se renombran (sus órdenes conservan el vínculo), se agregan
-- los nuevos y los que se funden en otro (Frenos, Tracción / transmisión, Respaldo de energía) se desactivan.
-- Es idempotente: correrla otra vez no cambia nada. La relación sistema <-> tipo de equipo vive en el código (lib/sistemas.ts).

update public.modos_falla set nombre = 'Rodado y frenos'              where nombre = 'Ruedas / llantas';
update public.modos_falla set nombre = 'Hidráulico'                   where nombre = 'Sistema hidráulico';
update public.modos_falla set nombre = 'Eléctrico'                    where nombre = 'Sistema eléctrico';
update public.modos_falla set nombre = 'Motriz y transmisión'         where nombre = 'Motor / reductor';
update public.modos_falla set nombre = 'Control y sensores'           where nombre = 'Control / PLC';
update public.modos_falla set nombre = 'Energía y baterías'           where nombre = 'Batería / cargador';
update public.modos_falla set nombre = 'Elevación'                    where nombre = 'Mástil / horquillas';
update public.modos_falla set nombre = 'Cierres y puertas'            where nombre = 'Puertas / andenes';
update public.modos_falla set nombre = 'Climatización y ventilación'  where nombre = 'Climatización';
update public.modos_falla set nombre = 'Hidrosanitario y bombeo'      where nombre = 'Hidráulico / sanitario';
update public.modos_falla set nombre = 'Obra civil y mobiliario'      where nombre = 'Obra civil / estructura';

insert into public.modos_falla (tenant_id, nombre, orden)
select t.id, v.nombre, v.orden
from public.tenants t
cross join (values ('Neumático', 40), ('Estructura y soldadura', 90)) as v (nombre, orden)
on conflict do nothing;

update public.modos_falla set activo = false
where nombre in ('Frenos', 'Tracción / transmisión', 'Respaldo de energía');

update public.modos_falla m set orden = v.orden
from (values
  ('Eléctrico', 10), ('Control y sensores', 20), ('Hidráulico', 30), ('Neumático', 40), ('Motriz y transmisión', 50),
  ('Elevación', 60), ('Energía y baterías', 70), ('Rodado y frenos', 80), ('Estructura y soldadura', 90),
  ('Cierres y puertas', 100), ('Climatización y ventilación', 110), ('Hidrosanitario y bombeo', 120),
  ('Obra civil y mobiliario', 130), ('Iluminación', 140), ('Otro', 999)
) as v (nombre, orden)
where m.nombre = v.nombre;

-- Las empresas nuevas nacen con los mismos 14 sistemas.
create or replace function private.sembrar_origenes(p_tenant uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.origenes_falla (tenant_id, nombre, orden) values
    (p_tenant, 'Desgaste natural',        10),
    (p_tenant, 'Mala operación',          20),
    (p_tenant, 'Desgaste forzado',        30),
    (p_tenant, 'Falta de mantenimiento',  40),
    (p_tenant, 'Diseño',                  50),
    (p_tenant, 'Error humano',            60),
    (p_tenant, 'Agente externo',          70)
  on conflict do nothing;
  insert into public.modos_falla (tenant_id, nombre, orden) values
    (p_tenant, 'Eléctrico',                     10),
    (p_tenant, 'Control y sensores',            20),
    (p_tenant, 'Hidráulico',                    30),
    (p_tenant, 'Neumático',                     40),
    (p_tenant, 'Motriz y transmisión',          50),
    (p_tenant, 'Elevación',                     60),
    (p_tenant, 'Energía y baterías',            70),
    (p_tenant, 'Rodado y frenos',               80),
    (p_tenant, 'Estructura y soldadura',        90),
    (p_tenant, 'Cierres y puertas',             100),
    (p_tenant, 'Climatización y ventilación',   110),
    (p_tenant, 'Hidrosanitario y bombeo',       120),
    (p_tenant, 'Obra civil y mobiliario',       130),
    (p_tenant, 'Iluminación',                   140),
    (p_tenant, 'Otro',                          999)
  on conflict do nothing;
$$;

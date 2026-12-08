-- Mínimo, máximo, ubicación y clasificación ABC por planta, y carga del inventario global (Global_Inventoryx + Kardex).
-- Un material es uno solo para toda la empresa (tabla materiales); cada planta guarda aparte sus propios valores
-- (materiales_bodega). Los valores de materiales siguen como respaldo para las plantas sin configuración propia.

-- ---------------------------------------------------------------------------------------------------------------
-- Configuración del material en la bodega de cada planta
-- ---------------------------------------------------------------------------------------------------------------

create table public.materiales_bodega (
  tenant_id     uuid not null default private.tenant_actual() references public.tenants(id) on delete cascade,
  id_bodega     uuid not null,
  id_material   uuid not null,
  minimo        numeric(14,3) not null default 0 check (minimo >= 0),
  maximo        numeric(14,3) check (maximo is null or maximo >= minimo),
  ubicacion     text check (char_length(ubicacion) <= 80),
  clasificacion text not null default 'C' check (clasificacion in ('A', 'B', 'C')),
  primary key (tenant_id, id_bodega, id_material),
  foreign key (tenant_id, id_bodega) references public.bodegas(tenant_id, id_bodega) on delete cascade,
  foreign key (tenant_id, id_material) references public.materiales(tenant_id, id_material) on delete cascade
);
create index materiales_bodega_material on public.materiales_bodega (tenant_id, id_material);

create trigger materiales_bodega_tenant_inmutable before update on public.materiales_bodega
  for each row execute function private.tenant_inmutable();
create trigger materiales_bodega_modulo before insert or update on public.materiales_bodega
  for each row execute function private.exigir_modulo_almacen();
create trigger materiales_bodega_bitacora after insert or update or delete on public.materiales_bodega
  for each row execute function private.bitacora_refacciones();

alter table public.materiales_bodega enable row level security;

create policy materiales_bodega_select on public.materiales_bodega for select to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.modulo_activo('almacen'))
         and exists (select 1 from public.bodegas b
                     where b.tenant_id = materiales_bodega.tenant_id and b.id_bodega = materiales_bodega.id_bodega
                       and ((select private.almacenes_actuales()) is null
                            or b.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));
create policy materiales_bodega_insert on public.materiales_bodega for insert to authenticated
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol_texto('{admin,almacenista}'))
              and exists (select 1 from public.bodegas b
                          where b.tenant_id = materiales_bodega.tenant_id and b.id_bodega = materiales_bodega.id_bodega
                            and ((select private.almacenes_actuales()) is null
                                 or b.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));
create policy materiales_bodega_update on public.materiales_bodega for update to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol_texto('{admin,almacenista}'))
         and exists (select 1 from public.bodegas b
                     where b.tenant_id = materiales_bodega.tenant_id and b.id_bodega = materiales_bodega.id_bodega
                       and ((select private.almacenes_actuales()) is null
                            or b.id_almacen = any ((select private.almacenes_actuales())::uuid[]))))
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol_texto('{admin,almacenista}')));

revoke all on public.materiales_bodega from public, anon, authenticated;
grant select, insert, update on public.materiales_bodega to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Existencias: lo de la planta manda sobre lo del catálogo, y un material configurado en una planta aparece aunque
-- todavía no tenga movimientos (con existencia 0).
-- ---------------------------------------------------------------------------------------------------------------

create or replace view public.v_existencias with (security_invoker = true) as
select b.id_bodega, b.nombre as nombre_bodega, b.id_almacen, a.nombre_almacen,
       m.id_material, m.clave, m.descripcion, m.unidad, m.categoria, coalesce(mb.ubicacion, m.ubicacion) as ubicacion,
       coalesce(s.existencia, 0) as existencia, coalesce(mb.minimo, m.minimo) as minimo, coalesce(mb.maximo, m.maximo) as maximo,
       m.costo_unitario,
       round(coalesce(s.existencia, 0) * m.costo_unitario, 2) as valor,
       (coalesce(mb.minimo, m.minimo) > 0 and coalesce(s.existencia, 0) <= coalesce(mb.minimo, m.minimo)) as bajo_minimo,
       s.ultimo_movimiento, m.activo as material_activo,
       coalesce(mb.clasificacion, m.clasificacion) as clasificacion, m.moneda
from (select x.tenant_id, x.id_bodega, x.id_material from public.movimientos_refaccion x
      union
      select y.tenant_id, y.id_bodega, y.id_material from public.materiales_bodega y) k
join public.bodegas b on b.tenant_id = k.tenant_id and b.id_bodega = k.id_bodega
join public.materiales m on m.tenant_id = k.tenant_id and m.id_material = k.id_material
join public.almacenes a on a.tenant_id = b.tenant_id and a.id_almacen = b.id_almacen
left join public.materiales_bodega mb
  on mb.tenant_id = k.tenant_id and mb.id_bodega = k.id_bodega and mb.id_material = k.id_material
left join (select z.tenant_id, z.id_bodega, z.id_material, sum(z.cantidad) as existencia, max(z.fecha) as ultimo_movimiento
           from public.movimientos_refaccion z group by z.tenant_id, z.id_bodega, z.id_material) s
  on s.tenant_id = k.tenant_id and s.id_bodega = k.id_bodega and s.id_material = k.id_material;

-- ---------------------------------------------------------------------------------------------------------------
-- Editar la configuración de un material en una planta
-- ---------------------------------------------------------------------------------------------------------------

create or replace function public.guardar_config_material(
  p_id_bodega uuid, p_id_material uuid, p_minimo numeric, p_maximo numeric, p_ubicacion text, p_clasificacion text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,almacenista}')) then
    raise exception 'Solo el administrador o el almacenista editan materiales' using errcode = '42501';
  end if;
  perform private.bodega_permitida(p_id_bodega);
  if not exists (select 1 from public.materiales m where m.tenant_id = v_tenant and m.id_material = p_id_material) then
    raise exception 'El material no existe' using errcode = '22023';
  end if;
  if p_minimo is null or p_minimo < 0 or p_minimo >= 1e11 or (p_maximo is not null and (p_maximo < p_minimo or p_maximo >= 1e11)) then
    raise exception 'Mínimo y máximo no son válidos (el máximo no puede ser menor que el mínimo)' using errcode = '22023';
  end if;
  if p_clasificacion not in ('A', 'B', 'C') then
    raise exception 'La clasificación es A, B o C' using errcode = '22023';
  end if;
  insert into public.materiales_bodega (tenant_id, id_bodega, id_material, minimo, maximo, ubicacion, clasificacion)
  values (v_tenant, p_id_bodega, p_id_material, p_minimo, p_maximo, nullif(btrim(p_ubicacion), ''), p_clasificacion)
  on conflict (tenant_id, id_bodega, id_material)
  do update set minimo = excluded.minimo, maximo = excluded.maximo, ubicacion = excluded.ubicacion,
                clasificacion = excluded.clasificacion;
end;
$$;
revoke all on function public.guardar_config_material(uuid, uuid, numeric, numeric, text, text) from public, anon;
grant execute on function public.guardar_config_material(uuid, uuid, numeric, numeric, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Carga del inventario global: Global_Inventoryx (una fila por planta y material) + Kardex (entradas y salidas).
-- p_filas:        [{planta, clave, descripcion, unidad, categoria, costo, moneda, minimo, maximo, ubicacion,
--                   clasificacion, existencia}]
-- p_movimientos:  [{planta, clave, tipo ('entrada'|'salida'), cantidad (positiva), fecha, referencia, persona}]
-- La planta se empata por nombre sin espacios ("CDN1" = "CDN 1"); las que no existen en el sistema se ignoran y se
-- cuentan. Un material es uno solo por clave: si ya existe se completa lo que le falte y no se pisa lo capturado; si
-- hay varias plantas con datos distintos se toma el más común (en descripción, el más largo si empatan).
-- Cada planta recibe sus mínimo, máximo, ubicación y clasificación. Los movimientos del Kardex se guardan como
-- historial y, por cada planta y material, un movimiento 'inicial' (o 'ajuste' si sobra) deja la existencia igual a la
-- del Global. Solo entra en plantas sin movimientos: una carga repetida no duplica nada.
-- ---------------------------------------------------------------------------------------------------------------

create or replace function public.importar_inventario_global(p_filas jsonb, p_movimientos jsonb, p_fecha_inicial date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant     uuid := (select private.tenant_actual());
  v_zona       text;
  v_errores    text[];
  v_ignoradas  jsonb;
  v_ignoradas_mov jsonb;
  v_nuevos     integer;
  v_existian   integer;
  v_config     integer;
  v_max_malos  integer;
  v_movs       integer;
  v_sin_mat    integer;
  v_iniciales  integer;
  v_ajustes    integer;
  v_valor      numeric;
  v_fecha_ini  timestamptz;
  v_b          uuid;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,almacenista}')) then
    raise exception 'Solo el administrador o el almacenista cargan inventario' using errcode = '42501';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'No hay filas de inventario para cargar' using errcode = '22023';
  end if;
  if jsonb_array_length(p_filas) > 8000 then
    raise exception 'Máximo 8000 filas de inventario por carga' using errcode = '22023';
  end if;
  if p_movimientos is not null and (jsonb_typeof(p_movimientos) <> 'array' or jsonb_array_length(p_movimientos) > 20000) then
    raise exception 'Máximo 20000 movimientos por carga' using errcode = '22023';
  end if;
  select t.zona_horaria into v_zona from public.tenants t where t.id = v_tenant;

  -- Bodega de cada planta, con el nombre sin espacios para empatar "CDN1" con "CDN 1".
  create temp table _ig_pl on commit drop as
  select b.id_bodega, upper(regexp_replace(a.nombre_almacen, '\s', '', 'g')) as nombre
  from public.bodegas b
  join public.almacenes a on a.tenant_id = b.tenant_id and a.id_almacen = b.id_almacen
  where b.tenant_id = v_tenant and b.activo and a.activo and lower(b.nombre) = 'refacciones';

  create temp table _ig_f on commit drop as
  select upper(regexp_replace(btrim(r.planta), '\s', '', 'g')) as planta, nullif(btrim(r.clave), '') as clave,
         nullif(btrim(r.descripcion), '') as descripcion, nullif(btrim(r.unidad), '') as unidad,
         nullif(btrim(r.categoria), '') as categoria, r.costo, coalesce(nullif(btrim(r.moneda), ''), 'MXN') as moneda,
         r.minimo, r.maximo, nullif(btrim(r.ubicacion), '') as ubicacion,
         coalesce(nullif(btrim(r.clasificacion), ''), 'C') as clasificacion, r.existencia
  from jsonb_to_recordset(p_filas) as r(planta text, clave text, descripcion text, unidad text, categoria text,
                                        costo numeric, moneda text, minimo numeric, maximo numeric, ubicacion text,
                                        clasificacion text, existencia numeric);

  select coalesce(jsonb_object_agg(x.planta, x.c), '{}'::jsonb) into v_ignoradas
  from (select f.planta, count(*) as c from _ig_f f where not exists (select 1 from _ig_pl p where p.nombre = f.planta)
        group by f.planta) x;
  delete from _ig_f f where not exists (select 1 from _ig_pl p where p.nombre = f.planta);
  if not exists (select 1 from _ig_f) then
    raise exception 'Ninguna fila es de una planta que exista en el sistema (revisa los nombres: CDN1, CDN2…)' using errcode = '22023';
  end if;

  -- Validación (mismos criterios que las otras cargas).
  select array_agg(m order by m) into v_errores from (
    select distinct case
      when f.clave is null then 'hay una fila sin clave (' || f.planta || ')'
      when char_length(f.clave) > 60 then 'la clave ' || f.clave || ' pasa de 60 caracteres'
      when f.descripcion is null then f.planta || ' ' || f.clave || ': falta la descripción'
      when char_length(f.descripcion) > 300 then f.planta || ' ' || f.clave || ': la descripción pasa de 300 caracteres'
      when char_length(f.unidad) > 20 then f.planta || ' ' || f.clave || ': la unidad pasa de 20 caracteres'
      when char_length(f.categoria) > 80 or char_length(f.ubicacion) > 80 then f.planta || ' ' || f.clave || ': categoría o ubicación pasan de 80 caracteres'
      when f.costo is not null and (f.costo < 0 or f.costo >= 1e10) then f.planta || ' ' || f.clave || ': el costo no es válido'
      when f.minimo is not null and (f.minimo < 0 or f.minimo >= 1e11) then f.planta || ' ' || f.clave || ': el mínimo no es válido'
      when f.maximo is not null and (f.maximo < 0 or f.maximo >= 1e11) then f.planta || ' ' || f.clave || ': el máximo no es válido'
      when f.existencia is not null and (f.existencia < 0 or f.existencia >= 1e11) then f.planta || ' ' || f.clave || ': la existencia no es válida'
      when f.clasificacion not in ('A', 'B', 'C') then f.planta || ' ' || f.clave || ': la clasificación es A, B o C'
      when f.moneda !~ '^[A-Z]{3}$' then f.planta || ' ' || f.clave || ': la moneda debe ser de 3 letras (MXN)'
    end as m
    from _ig_f f
    union
    select 'la clave ' || x.clave || ' viene repetida en ' || x.planta
    from (select g.planta, g.clave from _ig_f g where g.clave is not null group by g.planta, lower(g.clave), g.clave
          having count(*) > 1) x
  ) q where m is not null;
  if v_errores is not null then
    raise exception 'La carga tiene % error(es). %', cardinality(v_errores), array_to_string(v_errores[1:10], '; ')
      using errcode = '22023', detail = array_to_json(v_errores)::text;
  end if;

  -- Cada planta se carga una sola vez: el Kardex y la existencia inicial no se pueden duplicar.
  if exists (select 1 from public.movimientos_refaccion x where x.tenant_id = v_tenant
             and x.id_bodega in (select p.id_bodega from _ig_pl p where p.nombre in (select f.planta from _ig_f f))) then
    raise exception 'Alguna de esas plantas ya tiene movimientos. La carga inicial solo entra en plantas vacías' using errcode = '22023';
  end if;
  for v_b in select p.id_bodega from _ig_pl p where p.nombre in (select f.planta from _ig_f f) loop
    perform private.bodega_permitida(v_b);
  end loop;

  perform set_config('factory.carga_masiva', '1', true);

  -- Catálogo: un material por clave, con el dato más común entre las plantas.
  create temp table _ig_c on commit drop as
  with base as (select lower(f.clave) as lk, f.clave, f.descripcion, f.unidad, f.categoria, f.costo, f.moneda from _ig_f f),
  d as (select distinct on (lk) lk, descripcion from
          (select lk, descripcion, count(*) c from base where descripcion is not null group by lk, descripcion) z
        order by lk, c desc, char_length(descripcion) desc, descripcion),
  u as (select distinct on (lk) lk, unidad from
          (select lk, lower(unidad) as unidad, count(*) c from base where unidad is not null group by lk, lower(unidad)) z
        order by lk, c desc, unidad),
  k as (select distinct on (lk) lk, categoria from
          (select lk, categoria, count(*) c from base where categoria is not null group by lk, categoria) z
        order by lk, c desc, categoria),
  s as (select distinct on (lk) lk, costo from
          (select lk, costo, count(*) c from base where costo is not null group by lk, costo) z
        order by lk, c desc, costo desc),
  mo as (select distinct on (lk) lk, moneda from
          (select lk, moneda, count(*) c from base group by lk, moneda) z order by lk, c desc, moneda),
  cl as (select distinct on (lk) lk, clasificacion from
          (select lower(f.clave) lk, f.clasificacion, count(*) c from _ig_f f group by 1, 2) z
         order by lk, c desc, clasificacion)
  select d.lk, (select b.clave from base b where b.lk = d.lk limit 1) as clave, d.descripcion,
         coalesce(u.unidad, 'pza') as unidad, k.categoria, coalesce(s.costo, 0) as costo, mo.moneda, cl.clasificacion
  from d left join u using (lk) left join k using (lk) left join s using (lk) left join mo using (lk) left join cl using (lk);

  select count(*) into v_existian from _ig_c c
  where exists (select 1 from public.materiales m where m.tenant_id = v_tenant and lower(m.clave) = c.lk);

  -- Los que ya existen se completan sin pisar lo capturado.
  update public.materiales m set
    categoria = coalesce(m.categoria, c.categoria),
    costo_unitario = case when m.costo_unitario = 0 then c.costo else m.costo_unitario end
  from _ig_c c
  where m.tenant_id = v_tenant and lower(m.clave) = c.lk
    and ((m.categoria is null and c.categoria is not null) or (m.costo_unitario = 0 and c.costo > 0));

  insert into public.materiales (tenant_id, clave, descripcion, unidad, costo_unitario, categoria, clasificacion, moneda)
  select v_tenant, c.clave, c.descripcion, c.unidad, c.costo, c.categoria, c.clasificacion, c.moneda
  from _ig_c c
  where not exists (select 1 from public.materiales m where m.tenant_id = v_tenant and lower(m.clave) = c.lk);
  get diagnostics v_nuevos = row_count;

  -- Configuración de cada planta (si el máximo queda por debajo del mínimo se descarta el máximo).
  select count(*) into v_max_malos from _ig_f f where f.maximo is not null and f.maximo < coalesce(f.minimo, 0);
  insert into public.materiales_bodega (tenant_id, id_bodega, id_material, minimo, maximo, ubicacion, clasificacion)
  select v_tenant, p.id_bodega, m.id_material, coalesce(f.minimo, 0),
         case when f.maximo >= coalesce(f.minimo, 0) then f.maximo end, f.ubicacion, f.clasificacion
  from _ig_f f
  join _ig_pl p on p.nombre = f.planta
  join public.materiales m on m.tenant_id = v_tenant and lower(m.clave) = lower(f.clave)
  on conflict (tenant_id, id_bodega, id_material)
  do update set minimo = excluded.minimo, maximo = excluded.maximo, ubicacion = excluded.ubicacion,
                clasificacion = excluded.clasificacion;
  get diagnostics v_config = row_count;

  -- Movimientos del Kardex (historial).
  create temp table _ig_m on commit drop as
  select upper(regexp_replace(btrim(r.planta), '\s', '', 'g')) as planta, lower(btrim(r.clave)) as lk, r.tipo, r.cantidad, r.fecha,
         left(nullif(btrim(r.referencia), ''), 80) as referencia, left(nullif(btrim(r.persona), ''), 80) as persona
  from jsonb_to_recordset(coalesce(p_movimientos, '[]'::jsonb)) as r(planta text, clave text, tipo text, cantidad numeric,
                                                                  fecha date, referencia text, persona text);
  if exists (select 1 from _ig_m x where x.tipo not in ('entrada', 'salida') or x.cantidad is null or x.cantidad <= 0
                                      or x.cantidad >= 1e11 or x.fecha is null) then
    raise exception 'Algún movimiento del Kardex trae tipo, cantidad o fecha inválidos' using errcode = '22023';
  end if;
  select coalesce(jsonb_object_agg(x.planta, x.c), '{}'::jsonb) into v_ignoradas_mov
  from (select m.planta, count(*) as c from _ig_m m where not exists (select 1 from _ig_pl p where p.nombre = m.planta)
        group by m.planta) x;
  select count(*) into v_sin_mat from _ig_m m
  where exists (select 1 from _ig_pl p where p.nombre = m.planta)
    and not exists (select 1 from public.materiales t where t.tenant_id = v_tenant and lower(t.clave) = m.lk);

  insert into public.movimientos_refaccion (tenant_id, id_bodega, id_material, tipo, cantidad, costo_unitario, referencia,
                                            nota, persona, usuario_id, fecha)
  select v_tenant, p.id_bodega, t.id_material, m.tipo, case when m.tipo = 'salida' then -m.cantidad else m.cantidad end,
         coalesce((select f.costo from _ig_f f where f.planta = m.planta and lower(f.clave) = m.lk limit 1), t.costo_unitario, 0),
         m.referencia, 'Kardex', m.persona, (select auth.uid()), ((m.fecha + time '12:00') at time zone v_zona)
  from _ig_m m
  join _ig_pl p on p.nombre = m.planta
  join public.materiales t on t.tenant_id = v_tenant and lower(t.clave) = m.lk;
  get diagnostics v_movs = row_count;

  -- Existencia: un movimiento por planta y material deja la suma igual a la del Global.
  v_fecha_ini := case when p_fecha_inicial is null then now() else ((p_fecha_inicial + time '12:00') at time zone v_zona) end;
  with dif as (
    select p.id_bodega, t.id_material, round(f.existencia, 3) - coalesce(n.suma, 0) as delta,
           coalesce(f.costo, t.costo_unitario, 0) as costo
    from _ig_f f
    join _ig_pl p on p.nombre = f.planta
    join public.materiales t on t.tenant_id = v_tenant and lower(t.clave) = lower(f.clave)
    left join (select x.id_bodega, x.id_material, sum(x.cantidad) as suma from public.movimientos_refaccion x
               where x.tenant_id = v_tenant group by x.id_bodega, x.id_material) n
      on n.id_bodega = p.id_bodega and n.id_material = t.id_material
    where f.existencia is not null
  ), ins as (
    insert into public.movimientos_refaccion (tenant_id, id_bodega, id_material, tipo, cantidad, costo_unitario, nota, usuario_id, fecha)
    select v_tenant, d.id_bodega, d.id_material, case when d.delta > 0 then 'inicial' else 'ajuste' end, d.delta, d.costo,
           case when d.delta > 0 then 'Carga inicial (Global_Inventoryx)'
                else 'Ajuste de carga: el Kardex suma más que la existencia del Global' end,
           (select auth.uid()), v_fecha_ini
    from dif d where d.delta <> 0
    returning tipo
  )
  select count(*) filter (where tipo = 'inicial'), count(*) filter (where tipo = 'ajuste') into v_iniciales, v_ajustes from ins;

  select coalesce(round(sum(e.existencia * e.costo_unitario), 2), 0) into v_valor
  from public.v_existencias e where e.id_bodega in (select p.id_bodega from _ig_pl p where p.nombre in (select f.planta from _ig_f f));

  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_despues, usuario_id)
  values (v_tenant, 'materiales', gen_random_uuid(), 'importacion',
          jsonb_build_object('origen', 'inventario_global', 'materiales_nuevos', v_nuevos, 'materiales_existentes', v_existian,
                             'configuraciones', v_config, 'movimientos', v_movs, 'iniciales', v_iniciales, 'ajustes', v_ajustes),
          (select auth.uid()));
  perform set_config('factory.carga_masiva', '', true);

  return jsonb_build_object(
    'filas', (select count(*) from _ig_f), 'materiales_nuevos', v_nuevos, 'materiales_existentes', v_existian,
    'configuraciones', v_config, 'maximos_descartados', v_max_malos, 'movimientos_kardex', v_movs,
    'movimientos_sin_material', v_sin_mat, 'iniciales', v_iniciales, 'ajustes', v_ajustes, 'valor_inventario', v_valor,
    'plantas_ignoradas', v_ignoradas, 'movimientos_ignorados', v_ignoradas_mov);
end;
$$;

-- Simulación: corre la carga, mide y la deshace (patrón de simular_importar_existencias).
create or replace function public.simular_importar_inventario_global(p_filas jsonb, p_movimientos jsonb, p_fecha_inicial date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_res jsonb;
begin
  begin
    v_res := public.importar_inventario_global(p_filas, p_movimientos, p_fecha_inicial);
    raise exception using errcode = 'FA001', message = 'simulacion';
  exception when sqlstate 'FA001' then
    null;
  end;
  return v_res || jsonb_build_object('simulacion', true);
end;
$$;

revoke all on function public.importar_inventario_global(jsonb, jsonb, date) from public, anon;
revoke all on function public.simular_importar_inventario_global(jsonb, jsonb, date) from public, anon;
grant execute on function public.importar_inventario_global(jsonb, jsonb, date) to authenticated;
grant execute on function public.simular_importar_inventario_global(jsonb, jsonb, date) to authenticated;

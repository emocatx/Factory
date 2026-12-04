-- Almacén de refacciones, fase 1: materiales (catálogo de la empresa), bodegas (una por planta), movimientos
-- (inmutables) y existencias calculadas, con carga por Excel y su simulación. Factory registra entradas, salidas y
-- costos; no sustituye el inventario de SAP. Todo se filtra por planta con private.almacenes_actuales().
--
-- Rol nuevo `almacenista`. Un valor nuevo de enum no se puede usar en la misma transacción en que se agrega
-- ("unsafe use of new value"), y esta migración corre en una sola transacción. Por eso aquí nada convierte el texto
-- 'almacenista' a public.rol_usuario: las políticas y funciones comparan el rol como texto con
-- private.tiene_rol_texto(), y roles_que_otorgo() convierte su lista hasta que se ejecuta.
-- No usa el pilar en nada: funciona antes y después de 20261205000001_sin_pilar_contraer.sql.

alter type public.rol_usuario add value if not exists 'almacenista' after 'operaciones';

-- Igual que private.tiene_rol(), pero con los roles como texto (sirve para roles recién agregados al enum).
create or replace function private.tiene_rol_texto(p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.rol_actual())::text = any (p_roles), false)
$$;
revoke all on function private.tiene_rol_texto(text[]) from public, anon;
grant execute on function private.tiene_rol_texto(text[]) to authenticated;

-- El admin otorga también el rol de almacenista; gerente, coordinador y supervisor no.
-- Debe coincidir con rolesQueOtorga() en lib/catalogos.ts.
create or replace function private.roles_que_otorgo()
returns public.rol_usuario[]
language sql
stable
security definer
set search_path = ''
as $$
  select (case (select private.rol_actual())::text
    when 'admin' then '{admin,gerente,coordinador,supervisor,tecnico,operaciones,almacenista,lector}'::text[]
    when 'gerente' then '{coordinador,supervisor,tecnico,operaciones,lector}'::text[]
    when 'coordinador' then '{supervisor,tecnico,operaciones,lector}'::text[]
    when 'supervisor' then '{tecnico,operaciones}'::text[]
    else '{}'::text[]
  end)::public.rol_usuario[]
$$;
revoke all on function private.roles_que_otorgo() from public, anon;
grant execute on function private.roles_que_otorgo() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------------------------------------------

-- Bodega de refacciones de una planta. Se desactiva, no se borra; si se elimina la planta se va con ella
-- (salvo que tenga movimientos: entonces la base no deja eliminar la planta y el historial se conserva).
create table public.bodegas (
  id_bodega  uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null default private.tenant_actual() references public.tenants(id) on delete cascade,
  id_almacen uuid not null,
  nombre     text not null default 'Refacciones' check (btrim(nombre) <> '' and char_length(nombre) <= 80),
  activo     boolean not null default true,
  creado_en  timestamptz not null default now(),
  unique (tenant_id, id_bodega),
  foreign key (tenant_id, id_almacen) references public.almacenes(tenant_id, id_almacen) on delete cascade
);
create unique index bodegas_planta_nombre_unq on public.bodegas (tenant_id, id_almacen, lower(nombre));

-- Catálogo de materiales de toda la empresa (clave SAP o código propio).
create table public.materiales (
  id_material    uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null default private.tenant_actual() references public.tenants(id) on delete cascade,
  clave          text not null check (clave = btrim(clave) and clave <> '' and char_length(clave) <= 60),
  descripcion    text not null check (btrim(descripcion) <> '' and char_length(descripcion) <= 300),
  unidad         text not null default 'pza' check (btrim(unidad) <> '' and char_length(unidad) <= 20),
  costo_unitario numeric(14,4) not null default 0 check (costo_unitario >= 0),
  minimo         numeric(14,3) not null default 0 check (minimo >= 0),
  maximo         numeric(14,3) check (maximo is null or maximo >= minimo),
  categoria      text check (char_length(categoria) <= 80),
  ubicacion      text check (char_length(ubicacion) <= 80),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  unique (tenant_id, id_material)
);
create unique index materiales_clave_unq on public.materiales (tenant_id, lower(clave));

-- Movimientos: el único registro de existencias (la existencia es la suma). Inmutables: no hay políticas de
-- insert, update ni delete; solo se escriben con las funciones de abajo. La cantidad lleva signo.
create table public.movimientos_refaccion (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  id_bodega      uuid not null,
  id_material    uuid not null,
  tipo           text not null check (tipo in ('inicial', 'entrada', 'salida', 'ajuste', 'devolucion')),
  cantidad       numeric(14,3) not null,
  costo_unitario numeric(14,4) not null check (costo_unitario >= 0),
  id_orden       uuid references public.ordenes_mantenimiento(id_orden) on delete set null,
  id_equipo      uuid,
  referencia     text check (char_length(referencia) <= 80),
  nota           text check (char_length(nota) <= 500),
  usuario_id     uuid,
  fecha          timestamptz not null default now(),
  constraint movimientos_refaccion_signo check (
    (tipo in ('inicial', 'entrada', 'devolucion') and cantidad > 0)
    or (tipo = 'salida' and cantidad < 0)
    or (tipo = 'ajuste' and cantidad <> 0)),
  foreign key (tenant_id, id_bodega) references public.bodegas(tenant_id, id_bodega),
  foreign key (tenant_id, id_material) references public.materiales(tenant_id, id_material),
  foreign key (tenant_id, id_equipo) references public.equipos(tenant_id, id_equipo) on delete set null (id_equipo),
  foreign key (tenant_id, usuario_id) references public.usuarios_perfiles(tenant_id, id) on delete set null (usuario_id)
);
create index movimientos_refaccion_bodega_material on public.movimientos_refaccion (tenant_id, id_bodega, id_material);
create index movimientos_refaccion_material on public.movimientos_refaccion (tenant_id, id_material);
create index movimientos_refaccion_fecha on public.movimientos_refaccion (tenant_id, fecha desc);
create index movimientos_refaccion_orden on public.movimientos_refaccion (id_orden);
create index movimientos_refaccion_equipo on public.movimientos_refaccion (tenant_id, id_equipo);
create index movimientos_refaccion_usuario on public.movimientos_refaccion (tenant_id, usuario_id);

-- Una bodega por planta existente (antes de crear el trigger de bitácora: la siembra no se registra).
insert into public.bodegas (tenant_id, id_almacen, nombre, activo)
select a.tenant_id, a.id_almacen, 'Refacciones', a.activo from public.almacenes a
on conflict do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------------------------

-- Cada planta nueva recibe su bodega (cubre la pantalla de Configuración y los importadores).
create or replace function private.bodega_de_planta()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.bodegas (tenant_id, id_almacen, nombre)
  values (new.tenant_id, new.id_almacen, 'Refacciones')
  on conflict do nothing;
  return null;
end;
$$;
revoke all on function private.bodega_de_planta() from public, anon, authenticated;
create trigger almacenes_bodega after insert on public.almacenes
  for each row execute function private.bodega_de_planta();

-- La empresa y la planta de una bodega no cambian.
create or replace function private.bodega_inmutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.tenant_id := old.tenant_id;
  new.id_almacen := old.id_almacen;
  return new;
end;
$$;
revoke all on function private.bodega_inmutable() from public, anon, authenticated;
create trigger bodegas_inmutable before update on public.bodegas
  for each row execute function private.bodega_inmutable();
create trigger materiales_tenant_inmutable before update on public.materiales
  for each row execute function private.tenant_inmutable();

-- Bitácora de bodegas y materiales (los movimientos son su propio registro). Las cargas dejan un solo registro.
create or replace function private.bitacora_refacciones()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_fila   jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_antes  jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_accion text;
begin
  if coalesce(current_setting('factory.carga_masiva', true), '') = '1'
     and (select private.tiene_rol_texto('{admin,almacenista}')) then
    return null;
  end if;
  if tg_op = 'UPDATE' and v_fila = v_antes then
    return null;
  end if;
  v_accion := case
    when tg_op = 'INSERT' then 'alta'
    when tg_op = 'DELETE' then 'eliminacion'
    when (v_antes ->> 'activo')::boolean and not (v_fila ->> 'activo')::boolean then 'baja'
    else 'edicion' end;
  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_antes, datos_despues, usuario_id)
  values ((v_fila ->> 'tenant_id')::uuid, tg_table_name,
          coalesce(v_fila ->> 'id_material', v_fila ->> 'id_bodega')::uuid, v_accion, v_antes,
          case when tg_op = 'DELETE' then null else v_fila end, (select auth.uid()));
  return null;
end;
$$;
revoke all on function private.bitacora_refacciones() from public, anon, authenticated;
create trigger bodegas_bitacora after insert or update or delete on public.bodegas
  for each row execute function private.bitacora_refacciones();
create trigger materiales_bitacora after insert or update or delete on public.materiales
  for each row execute function private.bitacora_refacciones();

-- ---------------------------------------------------------------------------------------------------------------
-- RLS y permisos
-- ---------------------------------------------------------------------------------------------------------------

alter table public.bodegas enable row level security;
alter table public.materiales enable row level security;
alter table public.movimientos_refaccion enable row level security;

create policy bodegas_select on public.bodegas for select to authenticated
  using (tenant_id = (select private.tenant_actual())
         and ((select private.almacenes_actuales()) is null or id_almacen = any ((select private.almacenes_actuales())::uuid[])));
create policy bodegas_insert on public.bodegas for insert to authenticated
  with check (tenant_id = (select private.tenant_actual())
              and (select private.tiene_rol_texto('{admin,almacenista}'))
              and ((select private.almacenes_actuales()) is null or id_almacen = any ((select private.almacenes_actuales())::uuid[])));
create policy bodegas_update on public.bodegas for update to authenticated
  using (tenant_id = (select private.tenant_actual())
         and (select private.tiene_rol_texto('{admin,almacenista}'))
         and ((select private.almacenes_actuales()) is null or id_almacen = any ((select private.almacenes_actuales())::uuid[])))
  with check (tenant_id = (select private.tenant_actual())
              and (select private.tiene_rol_texto('{admin,almacenista}'))
              and ((select private.almacenes_actuales()) is null or id_almacen = any ((select private.almacenes_actuales())::uuid[])));

create policy materiales_select on public.materiales for select to authenticated
  using (tenant_id = (select private.tenant_actual()));
create policy materiales_insert on public.materiales for insert to authenticated
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol_texto('{admin,almacenista}')));
create policy materiales_update on public.materiales for update to authenticated
  using (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol_texto('{admin,almacenista}')))
  with check (tenant_id = (select private.tenant_actual()) and (select private.tiene_rol_texto('{admin,almacenista}')));

create policy movimientos_refaccion_select on public.movimientos_refaccion for select to authenticated
  using (tenant_id = (select private.tenant_actual())
         and ((select private.almacenes_actuales()) is null
              or exists (select 1 from public.bodegas b
                         where b.tenant_id = movimientos_refaccion.tenant_id and b.id_bodega = movimientos_refaccion.id_bodega
                           and b.id_almacen = any ((select private.almacenes_actuales())::uuid[]))));

revoke all on public.bodegas, public.materiales, public.movimientos_refaccion from public, anon, authenticated;
grant select, insert, update on public.bodegas, public.materiales to authenticated;
grant select on public.movimientos_refaccion to authenticated;

-- Existencia por bodega y material: solo pares con al menos un movimiento. security_invoker: aplica la RLS de
-- quien consulta (empresa y planta).
create view public.v_existencias with (security_invoker = true) as
select b.id_bodega, b.nombre as nombre_bodega, b.id_almacen, a.nombre_almacen,
       m.id_material, m.clave, m.descripcion, m.unidad, m.categoria, m.ubicacion,
       s.existencia, m.minimo, m.maximo, m.costo_unitario,
       round(s.existencia * m.costo_unitario, 2) as valor,
       (m.minimo > 0 and s.existencia <= m.minimo) as bajo_minimo,
       s.ultimo_movimiento, m.activo as material_activo
from (select x.tenant_id, x.id_bodega, x.id_material, sum(x.cantidad) as existencia, max(x.fecha) as ultimo_movimiento
      from public.movimientos_refaccion x group by x.tenant_id, x.id_bodega, x.id_material) s
join public.bodegas b on b.tenant_id = s.tenant_id and b.id_bodega = s.id_bodega
join public.materiales m on m.tenant_id = s.tenant_id and m.id_material = s.id_material
join public.almacenes a on a.tenant_id = b.tenant_id and a.id_almacen = b.id_almacen;
revoke all on public.v_existencias from public, anon, authenticated;
grant select on public.v_existencias to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Funciones
-- ---------------------------------------------------------------------------------------------------------------

-- Bodega visible y activa para quien la usa; devuelve su planta.
create or replace function private.bodega_permitida(p_id_bodega uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant  uuid := (select private.tenant_actual());
  v_alcance uuid[] := (select private.almacenes_actuales());
  v_almacen uuid;
  v_activa  boolean;
begin
  select b.id_almacen, b.activo into v_almacen, v_activa
  from public.bodegas b where b.tenant_id = v_tenant and b.id_bodega = p_id_bodega;
  if v_almacen is null then
    raise exception 'La bodega no existe' using errcode = '22023';
  end if;
  if v_alcance is not null and not (v_almacen = any (v_alcance)) then
    raise exception 'No tienes acceso a la bodega de esa planta' using errcode = '42501';
  end if;
  if not v_activa then
    raise exception 'La bodega está desactivada' using errcode = '22023';
  end if;
  return v_almacen;
end;
$$;
revoke all on function private.bodega_permitida(uuid) from public, anon, authenticated;

-- Texto a número (acepta 12, 12.5, -3); null si viene vacío; 'x' marca un valor que no es número.
create or replace function private.numero_de_texto(p text)
returns numeric language sql immutable set search_path = '' as $$
  select case when nullif(btrim(p), '') is null then null
              when btrim(p) ~ '^-?[0-9]+(\.[0-9]+)?$' then btrim(p)::numeric
              else 'NaN'::numeric end
$$;
revoke all on function private.numero_de_texto(text) from public, anon, authenticated;

-- Registra un movimiento. La cantidad entra positiva y el tipo le da el signo; en un ajuste la cantidad es la
-- diferencia con signo (+ suma, - resta). Copia el costo unitario vigente del material. Devuelve la existencia nueva.
create or replace function public.registrar_movimiento_refaccion(
  p_id_bodega uuid, p_id_material uuid, p_tipo text, p_cantidad numeric,
  p_id_orden uuid default null, p_id_equipo uuid default null,
  p_referencia text default null, p_nota text default null)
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
  if char_length(v_ref) > 80 or char_length(v_nota) > 500 then
    raise exception 'La referencia admite 80 caracteres y la nota 500' using errcode = '22023';
  end if;
  if (p_id_orden is not null or p_id_equipo is not null) and p_tipo not in ('salida', 'devolucion') then
    raise exception 'Solo las salidas y devoluciones se ligan a una orden o a un equipo' using errcode = '22023';
  end if;

  v_almacen := private.bodega_permitida(p_id_bodega);

  select m.costo_unitario, m.activo into v_costo, v_mat_activo
  from public.materiales m where m.tenant_id = v_tenant and m.id_material = p_id_material
  for update;  -- un movimiento a la vez por material: la existencia no queda negativa por dos salidas simultáneas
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
                                            id_orden, id_equipo, referencia, nota, usuario_id)
  values (v_tenant, p_id_bodega, p_id_material, p_tipo, v_cant, v_costo,
          p_id_orden, p_id_equipo, v_ref, v_nota, (select auth.uid()))
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'cantidad', v_cant, 'costo_unitario', v_costo,
                            'existencia', v_exist + v_cant);
end;
$$;

-- Carga del catálogo de materiales: alta o actualización por clave. Lo que no viene en la fila no cambia.
-- Filas: {clave, descripcion, unidad, costo_unitario, minimo, maximo, categoria, ubicacion}. Todo o nada.
create or replace function public.importar_materiales(p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant  uuid := (select private.tenant_actual());
  v_filas   jsonb;
  v_errores text[];
  v_ins     integer;
  v_act     integer;
  v_total   integer;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,almacenista}')) then
    raise exception 'Solo el administrador o el almacenista cargan materiales' using errcode = '42501';
  end if;
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'No hay filas para cargar' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_filas);
  if v_total > 5000 then
    raise exception 'Máximo 5000 filas por carga' using errcode = '22023';
  end if;

  select jsonb_agg(jsonb_build_object(
           'n', x.n, 'clave', nullif(btrim(x.e ->> 'clave'), ''),
           'descripcion', nullif(btrim(x.e ->> 'descripcion'), ''), 'unidad', nullif(btrim(x.e ->> 'unidad'), ''),
           'costo', private.numero_de_texto(x.e ->> 'costo_unitario'), 'minimo', private.numero_de_texto(x.e ->> 'minimo'),
           'maximo', private.numero_de_texto(x.e ->> 'maximo'),
           'categoria', nullif(btrim(x.e ->> 'categoria'), ''), 'ubicacion', nullif(btrim(x.e ->> 'ubicacion'), '')))
  into v_filas
  from jsonb_array_elements(p_filas) with ordinality x(e, n);

  with f as (
    select r.*, m.id_material, m.minimo as min_antes, m.maximo as max_antes
    from jsonb_to_recordset(v_filas) r(n int, clave text, descripcion text, unidad text, costo numeric, minimo numeric,
                                       maximo numeric, categoria text, ubicacion text)
    left join public.materiales m on m.tenant_id = v_tenant and lower(m.clave) = lower(r.clave)
  ), e as (
    select f.n, case
      when f.clave is null then 'falta la clave'
      when char_length(f.clave) > 60 then 'la clave pasa de 60 caracteres'
      when f.id_material is null and f.descripcion is null then 'falta la descripción (el material es nuevo)'
      when char_length(f.descripcion) > 300 then 'la descripción pasa de 300 caracteres'
      when char_length(f.unidad) > 20 then 'la unidad pasa de 20 caracteres'
      when char_length(f.categoria) > 80 or char_length(f.ubicacion) > 80 then 'categoría o ubicación pasan de 80 caracteres'
      when f.costo = 'NaN' or f.costo < 0 or f.costo >= 1e10 then 'el costo no es un número válido'
      when f.minimo = 'NaN' or f.minimo < 0 or f.minimo >= 1e11 then 'el mínimo no es un número válido'
      when f.maximo = 'NaN' or f.maximo < 0 or f.maximo >= 1e11 then 'el máximo no es un número válido'
      when coalesce(f.maximo, f.max_antes) < coalesce(f.minimo, f.min_antes, 0) then 'el máximo es menor que el mínimo'
      when count(*) over (partition by lower(f.clave)) > 1 then 'la clave ' || f.clave || ' viene repetida'
    end as motivo
    from f
  )
  select array_agg('Fila ' || e.n || ': ' || e.motivo order by e.n) into v_errores from e where e.motivo is not null;
  if v_errores is not null then
    raise exception 'La carga tiene % error(es). %', cardinality(v_errores), array_to_string(v_errores[1:10], '; ')
      using errcode = '22023', detail = array_to_json(v_errores)::text;
  end if;

  perform set_config('factory.carga_masiva', '1', true);

  update public.materiales m set
    descripcion = coalesce(f.descripcion, m.descripcion), unidad = coalesce(f.unidad, m.unidad),
    costo_unitario = coalesce(f.costo, m.costo_unitario), minimo = coalesce(f.minimo, m.minimo),
    maximo = coalesce(f.maximo, m.maximo), categoria = coalesce(f.categoria, m.categoria),
    ubicacion = coalesce(f.ubicacion, m.ubicacion), activo = true
  from jsonb_to_recordset(v_filas) f(clave text, descripcion text, unidad text, costo numeric, minimo numeric,
                                     maximo numeric, categoria text, ubicacion text)
  where m.tenant_id = v_tenant and lower(m.clave) = lower(f.clave)
    and (m.descripcion, m.unidad, m.costo_unitario, m.minimo, m.maximo, m.categoria, m.ubicacion, m.activo)
        is distinct from
        (coalesce(f.descripcion, m.descripcion), coalesce(f.unidad, m.unidad), coalesce(f.costo, m.costo_unitario),
         coalesce(f.minimo, m.minimo), coalesce(f.maximo, m.maximo), coalesce(f.categoria, m.categoria),
         coalesce(f.ubicacion, m.ubicacion), true);
  get diagnostics v_act = row_count;

  insert into public.materiales (tenant_id, clave, descripcion, unidad, costo_unitario, minimo, maximo, categoria, ubicacion)
  select v_tenant, f.clave, f.descripcion, coalesce(f.unidad, 'pza'), coalesce(f.costo, 0), coalesce(f.minimo, 0),
         f.maximo, f.categoria, f.ubicacion
  from jsonb_to_recordset(v_filas) f(clave text, descripcion text, unidad text, costo numeric, minimo numeric,
                                     maximo numeric, categoria text, ubicacion text)
  where not exists (select 1 from public.materiales m where m.tenant_id = v_tenant and lower(m.clave) = lower(f.clave));
  get diagnostics v_ins = row_count;

  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_despues, usuario_id)
  values (v_tenant, 'materiales', gen_random_uuid(), 'importacion',
          jsonb_build_object('filas', v_total, 'insertados', v_ins, 'actualizados', v_act), (select auth.uid()));
  perform set_config('factory.carga_masiva', '', true);

  return jsonb_build_object('filas', v_total, 'insertados', v_ins, 'actualizados', v_act,
                            'sin_cambio', v_total - v_ins - v_act);
end;
$$;

-- Carga de existencias de una bodega: filas {clave, cantidad, descripcion?, unidad?, costo_unitario?}.
-- La cantidad es la existencia que debe quedar. Sin movimientos previos se registra 'inicial' (nuevos); si ya hay,
-- un 'ajuste' por la diferencia (cambian). Un material que no existe se crea si la fila trae descripción; si no,
-- su clave va a no_encontrados y la fila no se carga. Una fila con datos malos detiene toda la carga.
create or replace function public.importar_existencias(p_id_bodega uuid, p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant   uuid := (select private.tenant_actual());
  v_filas    jsonb;
  v_errores  text[];
  v_total    integer;
  v_creados  integer;
  v_res      jsonb;
  v_cambios  jsonb;
  v_faltan   jsonb;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,almacenista}')) then
    raise exception 'Solo el administrador o el almacenista cargan existencias' using errcode = '42501';
  end if;
  perform private.bodega_permitida(p_id_bodega);
  if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'No hay filas para cargar' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_filas);
  if v_total > 5000 then
    raise exception 'Máximo 5000 filas por carga' using errcode = '22023';
  end if;

  select jsonb_agg(jsonb_build_object(
           'n', x.n, 'clave', nullif(btrim(x.e ->> 'clave'), ''),
           'cantidad', private.numero_de_texto(x.e ->> 'cantidad'),
           'descripcion', nullif(btrim(x.e ->> 'descripcion'), ''), 'unidad', nullif(btrim(x.e ->> 'unidad'), ''),
           'costo', private.numero_de_texto(x.e ->> 'costo_unitario')))
  into v_filas
  from jsonb_array_elements(p_filas) with ordinality x(e, n);

  with f as (
    select r.*, m.id_material
    from jsonb_to_recordset(v_filas) r(n int, clave text, cantidad numeric, descripcion text, unidad text, costo numeric)
    left join public.materiales m on m.tenant_id = v_tenant and lower(m.clave) = lower(r.clave)
  ), e as (
    select f.n, case
      when f.clave is null then 'falta la clave'
      when char_length(f.clave) > 60 then 'la clave pasa de 60 caracteres'
      when f.cantidad is null then 'falta la cantidad'
      when f.cantidad = 'NaN' or f.cantidad < 0 or f.cantidad >= 1e11 then 'la cantidad no es un número válido (0 o más)'
      when f.id_material is null and (char_length(f.descripcion) > 300 or char_length(f.unidad) > 20)
        then 'descripción o unidad demasiado largas'
      when f.id_material is null and (f.costo = 'NaN' or f.costo < 0 or f.costo >= 1e10) then 'el costo no es un número válido'
      when count(*) over (partition by lower(f.clave)) > 1 then 'la clave ' || f.clave || ' viene repetida'
    end as motivo
    from f
  )
  select array_agg('Fila ' || e.n || ': ' || e.motivo order by e.n) into v_errores from e where e.motivo is not null;
  if v_errores is not null then
    raise exception 'La carga tiene % error(es). %', cardinality(v_errores), array_to_string(v_errores[1:10], '; ')
      using errcode = '22023', detail = array_to_json(v_errores)::text;
  end if;

  perform set_config('factory.carga_masiva', '1', true);

  insert into public.materiales (tenant_id, clave, descripcion, unidad, costo_unitario)
  select v_tenant, f.clave, f.descripcion, coalesce(f.unidad, 'pza'), coalesce(f.costo, 0)
  from jsonb_to_recordset(v_filas) f(clave text, descripcion text, unidad text, costo numeric)
  where f.descripcion is not null
    and not exists (select 1 from public.materiales m where m.tenant_id = v_tenant and lower(m.clave) = lower(f.clave));
  get diagnostics v_creados = row_count;

  -- Bloquea los materiales de la carga: nadie mueve su existencia mientras se calcula la diferencia.
  perform 1 from public.materiales m
  where m.tenant_id = v_tenant
    and lower(m.clave) in (select lower(f.clave) from jsonb_to_recordset(v_filas) f(clave text))
  for update;

  with c as (
    select f.n, m.clave, m.descripcion, m.id_material, m.costo_unitario, f.cantidad, coalesce(s.existencia, 0) as antes, s.movs
    from jsonb_to_recordset(v_filas) f(n int, clave text, cantidad numeric)
    join public.materiales m on m.tenant_id = v_tenant and lower(m.clave) = lower(f.clave)
    cross join lateral (
      select sum(x.cantidad) as existencia, count(*) as movs from public.movimientos_refaccion x
      where x.tenant_id = v_tenant and x.id_bodega = p_id_bodega and x.id_material = m.id_material) s
  ), ins as (
    insert into public.movimientos_refaccion (tenant_id, id_bodega, id_material, tipo, cantidad, costo_unitario, nota, usuario_id)
    select v_tenant, p_id_bodega, c.id_material, case when c.movs = 0 then 'inicial' else 'ajuste' end,
           round(c.cantidad, 3) - c.antes, c.costo_unitario, 'Carga de existencias', (select auth.uid())
    from c where round(c.cantidad, 3) <> c.antes
    returning tipo, cantidad, costo_unitario
  )
  select jsonb_build_object(
           'nuevos', (select count(*) from ins where ins.tipo = 'inicial'),
           'cambian', (select count(*) from ins where ins.tipo = 'ajuste'),
           'ajustados', (select count(*) from ins),
           'sin_cambio', (select count(*) from c where round(c.cantidad, 3) = c.antes),
           'valor_cambio', (select coalesce(round(sum(ins.cantidad * ins.costo_unitario), 2), 0) from ins)),
         (select coalesce(jsonb_agg(jsonb_build_object('clave', k.clave, 'descripcion', k.descripcion, 'antes', k.antes,
                                                       'despues', round(k.cantidad, 3)) order by k.n), '[]'::jsonb)
          from (select * from c where round(c.cantidad, 3) <> c.antes order by c.n limit 300) k)
  into v_res, v_cambios;

  select coalesce(jsonb_agg(f.clave order by f.n), '[]'::jsonb) into v_faltan
  from jsonb_to_recordset(v_filas) f(n int, clave text)
  where not exists (select 1 from public.materiales m where m.tenant_id = v_tenant and lower(m.clave) = lower(f.clave));

  insert into public.bitacora (tenant_id, tabla, registro_id, accion, datos_despues, usuario_id)
  values (v_tenant, 'bodegas', p_id_bodega, 'importacion',
          v_res || jsonb_build_object('filas', v_total, 'materiales_creados', v_creados,
                                      'no_encontrados', jsonb_array_length(v_faltan)), (select auth.uid()));
  perform set_config('factory.carga_masiva', '', true);

  return v_res || jsonb_build_object('total_filas', v_total, 'materiales_creados', v_creados, 'no_encontrados', v_faltan,
                                     'filas', v_cambios);
end;
$$;

-- Simulación de la carga de existencias: corre la carga, mide y la deshace (patrón de simular_programa_anual).
-- Los errores de validación salen igual que en la carga real.
create or replace function public.simular_importar_existencias(p_id_bodega uuid, p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_res jsonb;
begin
  begin
    v_res := public.importar_existencias(p_id_bodega, p_filas);
    raise exception using errcode = 'FA001', message = 'simulacion';
  exception when sqlstate 'FA001' then
    null; -- todo lo de arriba se deshace; v_res conserva lo medido
  end;
  return v_res || jsonb_build_object('simulacion', true);
end;
$$;

revoke all on function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text) from public, anon;
revoke all on function public.importar_materiales(jsonb) from public, anon;
revoke all on function public.importar_existencias(uuid, jsonb) from public, anon;
revoke all on function public.simular_importar_existencias(uuid, jsonb) from public, anon;
grant execute on function public.registrar_movimiento_refaccion(uuid, uuid, text, numeric, uuid, uuid, text, text) to authenticated;
grant execute on function public.importar_materiales(jsonb) to authenticated;
grant execute on function public.importar_existencias(uuid, jsonb) to authenticated;
grant execute on function public.simular_importar_existencias(uuid, jsonb) to authenticated;

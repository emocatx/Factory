-- =====================================================================
-- Hojas de ruta del mantenimiento preventivo. Una plantilla por tipo de equipo y periodo (2M, 3M, 6M, 12M): la
-- misma sirve para todos los equipos de ese tipo (p. ej. todos los montacargas HS). La del periodo mayor ya incluye
-- las tareas de los menores, así que de cada visita se imprime una sola hoja.
-- La hoja se guarda como datos (sistemas, actividades, materiales) y se dibuja al imprimir con los datos del equipo.
-- Cada impresión recibe un folio consecutivo por empresa (HRMP-000123), para que el papel firmado se pueda ligar
-- después al servicio que confirma planeación.
-- =====================================================================

create table public.hojas_ruta (
  id_hoja        uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null default private.tenant_actual() references public.tenants (id) on delete cascade,
  tipo_equipo    text not null check (length(trim(tipo_equipo)) between 1 and 80),
  -- A qué equipos aplica: su categoría y, si hace falta separar (montacargas HS / HP), un patrón sobre el nombre.
  categoria      text not null check (length(trim(categoria)) between 1 and 60),
  patron_nombre  text check (patron_nombre is null or length(patron_nombre) <= 80),
  periodo        text not null check (periodo in ('2M', '3M', '6M', '12M')),
  titulo         text not null check (length(trim(titulo)) between 1 and 80),
  imagen         text check (imagen is null or (imagen ~ '^/hojas-ruta/[a-z0-9-]+\.png$')),
  contenido      jsonb not null check (jsonb_typeof(contenido) = 'object' and jsonb_typeof(contenido -> 'sistemas') = 'array'),
  version        integer not null default 1,
  activa         boolean not null default true,
  actualizada_en timestamptz not null default now(),
  actualizada_por uuid,
  unique (tenant_id, tipo_equipo, periodo)
);
create index hojas_ruta_categoria_idx on public.hojas_ruta (tenant_id, categoria, periodo);

create table public.folios_hoja_ruta (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  ultimo    integer not null default 0
);

create table public.hojas_ruta_impresas (
  id_impresion  uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null default private.tenant_actual() references public.tenants (id) on delete cascade,
  folio         integer not null,
  id_hoja       uuid not null references public.hojas_ruta (id_hoja),
  id_equipo     uuid not null references public.equipos (id_equipo),
  fecha_servicio date,
  version_hoja  integer not null,
  impresa_por   uuid not null,
  impresa_en    timestamptz not null default now(),
  unique (tenant_id, folio)
);
create index hojas_ruta_impresas_equipo_idx on public.hojas_ruta_impresas (tenant_id, id_equipo, impresa_en desc);

alter table public.hojas_ruta enable row level security;
alter table public.folios_hoja_ruta enable row level security;
alter table public.hojas_ruta_impresas enable row level security;

-- Todos los de la empresa leen las hojas; nadie escribe directo (solo las funciones de abajo).
create policy hojas_ruta_select on public.hojas_ruta for select to authenticated
  using (tenant_id = (select private.tenant_actual()));
create policy hojas_ruta_impresas_select on public.hojas_ruta_impresas for select to authenticated
  using (tenant_id = (select private.tenant_actual()));
revoke all on public.hojas_ruta, public.folios_hoja_ruta, public.hojas_ruta_impresas from public, anon, authenticated;
grant select on public.hojas_ruta, public.hojas_ruta_impresas to authenticated;

-- Crear o reemplazar la hoja de un tipo de equipo y periodo. Administrador y planeador.
create or replace function private.guardar_hoja_ruta(
  p_tipo_equipo text, p_categoria text, p_patron text, p_periodo text, p_titulo text, p_imagen text, p_contenido jsonb)
returns public.hojas_ruta language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_r public.hojas_ruta;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,planeador}')) then
    raise exception 'No tienes permiso para cambiar las hojas de ruta' using errcode = '42501';
  end if;
  if p_patron is not null and length(trim(p_patron)) > 0 then
    begin perform '' ~ p_patron; exception when others then
      raise exception 'El patrón del nombre no es válido' using errcode = '22023';
    end;
  end if;
  insert into public.hojas_ruta as h (tenant_id, tipo_equipo, categoria, patron_nombre, periodo, titulo, imagen, contenido, actualizada_por)
  values (v_tenant, trim(p_tipo_equipo), lower(trim(p_categoria)), nullif(trim(p_patron), ''), p_periodo, trim(p_titulo),
          nullif(trim(p_imagen), ''), p_contenido, (select auth.uid()))
  on conflict (tenant_id, tipo_equipo, periodo) do update set
    categoria = excluded.categoria, patron_nombre = excluded.patron_nombre, titulo = excluded.titulo,
    imagen = excluded.imagen, contenido = excluded.contenido, version = h.version + 1, activa = true,
    actualizada_en = now(), actualizada_por = excluded.actualizada_por
  returning * into v_r;
  return v_r;
end;
$$;
revoke all on function private.guardar_hoja_ruta(text, text, text, text, text, text, jsonb) from public, anon;
grant execute on function private.guardar_hoja_ruta(text, text, text, text, text, text, jsonb) to authenticated;

create or replace function public.guardar_hoja_ruta(
  p_tipo_equipo text, p_categoria text, p_patron text, p_periodo text, p_titulo text, p_imagen text, p_contenido jsonb)
returns public.hojas_ruta language sql set search_path = '' as $$
  select * from private.guardar_hoja_ruta(p_tipo_equipo, p_categoria, p_patron, p_periodo, p_titulo, p_imagen, p_contenido)
$$;
revoke all on function public.guardar_hoja_ruta(text, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.guardar_hoja_ruta(text, text, text, text, text, text, jsonb) to authenticated;

-- Imprimir: reserva el siguiente folio de la empresa y lo deja ligado a la hoja, al equipo y a la fecha del servicio.
create or replace function private.imprimir_hoja_ruta(p_id_hoja uuid, p_id_equipo uuid, p_fecha date)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_alm uuid[] := (select private.almacenes_actuales());
  v_hoja public.hojas_ruta;
  v_eq uuid;
  v_folio integer;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin,planeador,supervisor,coordinador}')) then
    raise exception 'No tienes permiso para imprimir hojas de ruta' using errcode = '42501';
  end if;
  select h.* into v_hoja from public.hojas_ruta h where h.id_hoja = p_id_hoja and h.tenant_id = v_tenant and h.activa;
  if v_hoja.id_hoja is null then raise exception 'No se encontró la hoja de ruta' using errcode = 'FA002'; end if;
  select e.id_equipo into v_eq from public.equipos e
  where e.id_equipo = p_id_equipo and e.tenant_id = v_tenant
    and (e.id_almacen is null or v_alm is null or e.id_almacen = any (v_alm));
  if v_eq is null then raise exception 'No se encontró el equipo' using errcode = 'FA002'; end if;
  insert into public.folios_hoja_ruta (tenant_id, ultimo) values (v_tenant, 1)
  on conflict (tenant_id) do update set ultimo = public.folios_hoja_ruta.ultimo + 1
  returning ultimo into v_folio;
  insert into public.hojas_ruta_impresas (tenant_id, folio, id_hoja, id_equipo, fecha_servicio, version_hoja, impresa_por)
  values (v_tenant, v_folio, v_hoja.id_hoja, v_eq, p_fecha, v_hoja.version, (select auth.uid()));
  return v_folio;
end;
$$;
revoke all on function private.imprimir_hoja_ruta(uuid, uuid, date) from public, anon;
grant execute on function private.imprimir_hoja_ruta(uuid, uuid, date) to authenticated;

create or replace function public.imprimir_hoja_ruta(p_id_hoja uuid, p_id_equipo uuid, p_fecha date default null)
returns integer language sql set search_path = '' as $$
  select private.imprimir_hoja_ruta(p_id_hoja, p_id_equipo, p_fecha)
$$;
revoke all on function public.imprimir_hoja_ruta(uuid, uuid, date) from public, anon;
grant execute on function public.imprimir_hoja_ruta(uuid, uuid, date) to authenticated;

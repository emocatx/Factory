-- Servicio preventivo en campo: se inicia y se termina desde el celular (QR del equipo).
--
-- · Un mantenimiento lo hacen de 2 a 4 personas; al terminarlo se registran todas (terminar_servicio) y quedan en
--   programa_ejecutores. Cualquiera de ellas puede cerrar y anotar a las demás; un técnico solo cierra si está
--   entre las personas anotadas. Admin, supervisor y coordinador cierran también (anotan a quien lo hizo).
-- · programa_mantenimiento guarda cuándo se inició y cuándo se terminó; de ahí salen las horas por persona
--   (vista v_programa_horas). Iniciar sigue siendo cambiar_estatus_programa(en_ejecucion).
-- · Un técnico ya no completa un servicio con cambiar_estatus_programa: solo con terminar_servicio (equipo de
--   trabajo). Los editores conservan el cierre directo (captura de servicios pasados, correcciones).

-- 1. Inicio y fin ─────────────────────────────────────────────────────────────────────────────────
alter table public.programa_mantenimiento
  add column iniciado_en  timestamptz,
  add column terminado_en timestamptz;

-- 2. Quiénes lo hicieron ──────────────────────────────────────────────────────────────────────────
create table public.programa_ejecutores (
  tenant_id   uuid not null default private.tenant_actual() references public.tenants(id) on delete cascade,
  id_programa uuid not null references public.programa_mantenimiento(id) on delete cascade,
  usuario_id  uuid not null,
  primary key (id_programa, usuario_id),
  foreign key (tenant_id, usuario_id) references public.usuarios_perfiles (tenant_id, id)
);
create index programa_ejecutores_usuario_idx on public.programa_ejecutores (tenant_id, usuario_id);

alter table public.programa_ejecutores enable row level security;
-- Lectura: lo que ya se ve del programa (la RLS de programa_mantenimiento decide). Sin escritura directa.
create policy programa_ejecutores_select on public.programa_ejecutores for select to authenticated using (
  tenant_id = (select private.tenant_actual())
  and exists (select 1 from public.programa_mantenimiento pm where pm.id = programa_ejecutores.id_programa)
);
grant select on public.programa_ejecutores to authenticated;

-- 3. Sellos de inicio y fin; el técnico no completa por la vía directa ────────────────────────────
create or replace function private.programa_campo()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.estatus = 'en_ejecucion' and old.estatus is distinct from 'en_ejecucion' then
    new.iniciado_en := now();
    new.terminado_en := null;
  end if;
  if new.estatus = 'completado' and old.estatus is distinct from 'completado' then
    if (select private.rol_actual()) = 'tecnico' and coalesce(current_setting('factory.cierre_equipo', true), '') <> 'si' then
      raise exception 'Un técnico termina el servicio con su equipo de trabajo, desde el QR del equipo' using errcode = '22023';
    end if;
    new.terminado_en := now();
  end if;
  if new.estatus in ('programado', 'asignado', 'reprogramado', 'no_realizado') and old.estatus = 'en_ejecucion' then
    new.iniciado_en := null;
  end if;
  return new;
end;
$$;
revoke all on function private.programa_campo() from public;

create trigger programa_campo before update on public.programa_mantenimiento
  for each row execute function private.programa_campo();

-- 4. Terminar con el equipo de trabajo ────────────────────────────────────────────────────────────
-- p_personas: de 2 a 4 técnicos, supervisores o coordinadores activos de la empresa. Quien no es editor debe
-- estar entre ellas. Solo se termina lo que está en ejecución y dentro del alcance de almacenes de quien llama.
create or replace function private.terminar_servicio(p_id uuid, p_personas uuid[], p_nota text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := (select auth.uid());
  v_tenant  uuid := (select private.tenant_actual());
  v_rol     public.rol_usuario := (select private.rol_actual());
  v_alm     uuid[] := (select private.almacenes_actuales());
  v_hoy     date := (now() at time zone 'America/Mexico_City')::date;
  v_nota    text := nullif(trim(p_nota), '');
  v_pers    uuid[];
  v_pm      public.programa_mantenimiento;
begin
  if v_tenant is null or v_rol is null or v_rol not in ('admin', 'supervisor', 'coordinador', 'tecnico') then
    raise exception 'No tienes permiso para terminar servicios' using errcode = '42501';
  end if;
  if length(v_nota) > 300 then raise exception 'La nota es demasiado larga (máximo 300 caracteres)' using errcode = '22023'; end if;

  select array_agg(distinct x) into v_pers from unnest(p_personas) x where x is not null;
  if coalesce(cardinality(v_pers), 0) < 2 then
    raise exception 'El mantenimiento se registra con al menos 2 personas' using errcode = '22023';
  end if;
  if cardinality(v_pers) > 4 then
    raise exception 'Máximo 4 personas por mantenimiento' using errcode = '22023';
  end if;
  if v_rol = 'tecnico' and not (v_uid = any (v_pers)) then
    raise exception 'Tú debes estar entre las personas que hicieron el mantenimiento' using errcode = '22023';
  end if;
  if (select count(*) from public.usuarios_perfiles u
      where u.id = any (v_pers) and u.tenant_id = v_tenant and u.activo and u.rol in ('tecnico', 'supervisor', 'coordinador'))
     <> cardinality(v_pers) then
    raise exception 'Todas deben ser técnicos o supervisores activos de la empresa' using errcode = '22023';
  end if;

  select pm.* into v_pm
  from public.programa_mantenimiento pm
  join public.equipos e on e.tenant_id = pm.tenant_id and e.id_equipo = pm.id_equipo
  where pm.id = p_id and pm.tenant_id = v_tenant and (v_alm is null or e.id_almacen = any (v_alm))
  for update of pm;
  if v_pm.id is null then raise exception 'No se encontró el servicio' using errcode = 'FA002'; end if;
  if v_pm.estatus <> 'en_ejecucion' then
    raise exception 'El servicio debe estar en ejecución para terminarlo' using errcode = '22023';
  end if;

  perform set_config('factory.cierre_equipo', 'si', true);
  update public.programa_mantenimiento
  set estatus = 'completado', fecha_realizada = v_hoy, motivo = coalesce(v_nota, motivo)
  where id = p_id;
  perform set_config('factory.cierre_equipo', 'no', true);

  delete from public.programa_ejecutores where id_programa = p_id;
  insert into public.programa_ejecutores (tenant_id, id_programa, usuario_id)
  select v_tenant, p_id, x from unnest(v_pers) x;

  update public.plan_equipos x
  set ultimo_servicio = greatest(x.ultimo_servicio, v_hoy)
  where x.tenant_id = v_tenant and x.id_plan = v_pm.id_plan and x.id_equipo = v_pm.id_equipo;
end;
$$;

revoke all on function private.terminar_servicio(uuid, uuid[], text) from public, anon;
grant execute on function private.terminar_servicio(uuid, uuid[], text) to authenticated;

create or replace function public.terminar_servicio(p_id uuid, p_personas uuid[], p_nota text default null)
returns void language sql set search_path = '' as $$
  select private.terminar_servicio(p_id, p_personas, p_nota)
$$;
revoke all on function public.terminar_servicio(uuid, uuid[], text) from public, anon;
grant execute on function public.terminar_servicio(uuid, uuid[], text) to authenticated;

-- 5. Horas por persona ────────────────────────────────────────────────────────────────────────────
-- Tiempo corrido entre iniciar y terminar, por cada persona anotada. security_invoker: aplica la RLS de quien consulta.
create view public.v_programa_horas with (security_invoker = true) as
select pe.tenant_id, pe.id_programa, pe.usuario_id, u.nombre,
       pm.id_equipo, pm.id_plan, pm.fecha_realizada, pm.iniciado_en, pm.terminado_en,
       round((extract(epoch from (pm.terminado_en - pm.iniciado_en)) / 3600)::numeric, 2) as horas
from public.programa_ejecutores pe
join public.programa_mantenimiento pm on pm.id = pe.id_programa
join public.usuarios_perfiles u on u.id = pe.usuario_id
where pm.estatus = 'completado' and pm.iniciado_en is not null and pm.terminado_en is not null;
grant select on public.v_programa_horas to authenticated;

-- 6. v_programa con inicio y fin ──────────────────────────────────────────────────────────────────
-- Las columnas nuevas van al final (create or replace view no permite mover las que ya existen).
create or replace view public.v_programa with (security_invoker = true) as
 SELECT pm.id,
    pm.tenant_id,
    pm.id_plan,
    pm.id_equipo,
    pm.fecha_programada,
    pm.fecha_original,
    COALESCE(pm.fecha_original, pm.fecha_programada) AS fecha_plan,
    pm.estatus,
    pm.id_responsable,
    u.nombre AS responsable,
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
    p.nombre AS plan,
    p.cada_dias,
    ((pm.estatus <> ALL (ARRAY['completado'::text, 'no_realizado'::text])) AND (pm.fecha_programada < (date_trunc('week'::text, (now() AT TIME ZONE 'America/Mexico_City'::text)))::date)) AS vencido,
    ((pm.estatus = 'completado'::text) AND (pm.fecha_realizada <= ((date_trunc('week'::text, (COALESCE(pm.fecha_original, pm.fecha_programada))::timestamp with time zone))::date + 6))) AS a_tiempo,
    pm.iniciado_en,
    pm.terminado_en
   FROM ((((programa_mantenimiento pm
     JOIN equipos e ON ((e.id_equipo = pm.id_equipo)))
     JOIN planes_mantenimiento p ON ((p.id_plan = pm.id_plan)))
     LEFT JOIN almacenes a ON ((a.id_almacen = e.id_almacen)))
     LEFT JOIN usuarios_perfiles u ON ((u.id = pm.id_responsable)))
  WHERE (e.estatus <> 'baja'::estatus_equipo);

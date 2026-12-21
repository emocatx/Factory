-- Avisos nativos en el celular (notificaciones push de la app instalada).
--
-- · push_suscripciones: el dispositivo de cada persona (dirección de envío del navegador y sus claves). Cada quien ve,
--   crea y borra solo las suyas.
-- · push_preferencias: qué avisos quiere recibir cada persona (todos activos por omisión).
-- · destinatarios_push(evento, ref): a quién se le manda un aviso. Lo llama el servidor cuando ocurre el evento; la
--   función decide los destinatarios (no los elige quien llama) y deja fuera a quien lo causó. Eventos: orden_cerrada,
--   orden_asignada, minimo, prueba (solo a uno mismo).
-- · quitar_suscripcion_push(endpoint): borra una dirección que el navegador ya no acepta (la app se desinstaló).

create table public.push_suscripciones (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null default private.tenant_actual() references public.tenants(id) on delete cascade,
  usuario_id  uuid not null default auth.uid(),
  endpoint    text not null unique check (char_length(endpoint) <= 1000),
  p256dh      text not null check (char_length(p256dh) <= 200),
  auth        text not null check (char_length(auth) <= 100),
  agente      text check (char_length(agente) <= 200),
  creada_en   timestamptz not null default now(),
  foreign key (tenant_id, usuario_id) references public.usuarios_perfiles (tenant_id, id) on delete cascade
);
create index push_suscripciones_usuario_idx on public.push_suscripciones (tenant_id, usuario_id);
alter table public.push_suscripciones enable row level security;
create policy push_suscripciones_select on public.push_suscripciones for select to authenticated
  using (tenant_id = (select private.tenant_actual()) and usuario_id = (select auth.uid()));
create policy push_suscripciones_insert on public.push_suscripciones for insert to authenticated
  with check (tenant_id = (select private.tenant_actual()) and usuario_id = (select auth.uid()));
create policy push_suscripciones_delete on public.push_suscripciones for delete to authenticated
  using (tenant_id = (select private.tenant_actual()) and usuario_id = (select auth.uid()));
grant select, insert, delete on public.push_suscripciones to authenticated;

create table public.push_preferencias (
  usuario_id     uuid primary key default auth.uid(),
  tenant_id      uuid not null default private.tenant_actual() references public.tenants(id) on delete cascade,
  orden_cerrada  boolean not null default true,
  orden_asignada boolean not null default true,
  minimo         boolean not null default true,
  foreign key (tenant_id, usuario_id) references public.usuarios_perfiles (tenant_id, id) on delete cascade
);
alter table public.push_preferencias enable row level security;
create policy push_preferencias_select on public.push_preferencias for select to authenticated
  using (tenant_id = (select private.tenant_actual()) and usuario_id = (select auth.uid()));
create policy push_preferencias_insert on public.push_preferencias for insert to authenticated
  with check (tenant_id = (select private.tenant_actual()) and usuario_id = (select auth.uid()));
create policy push_preferencias_update on public.push_preferencias for update to authenticated
  using (tenant_id = (select private.tenant_actual()) and usuario_id = (select auth.uid()))
  with check (tenant_id = (select private.tenant_actual()) and usuario_id = (select auth.uid()));
grant select, insert, update on public.push_preferencias to authenticated;

create or replace function public.destinatarios_push(p_evento text, p_ref uuid default null)
returns table (endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_uid    uuid := (select auth.uid());
  v_orden  public.ordenes_mantenimiento;
begin
  if v_tenant is null or v_uid is null then
    raise exception 'No tienes permiso para enviar avisos' using errcode = '42501';
  end if;
  if p_evento not in ('orden_cerrada', 'orden_asignada', 'minimo', 'prueba') then
    raise exception 'Evento no válido' using errcode = '22023';
  end if;

  if p_evento = 'prueba' then
    return query select s.endpoint, s.p256dh, s.auth from public.push_suscripciones s
      where s.tenant_id = v_tenant and s.usuario_id = v_uid;
    return;
  end if;

  if p_evento in ('orden_cerrada', 'orden_asignada') then
    select o.* into v_orden from public.ordenes_mantenimiento o where o.id_orden = p_ref and o.tenant_id = v_tenant;
    if v_orden.id_orden is null then raise exception 'La orden no existe' using errcode = '22023'; end if;
  end if;

  return query
    select s.endpoint, s.p256dh, s.auth
    from public.push_suscripciones s
    join public.usuarios_perfiles u on u.tenant_id = s.tenant_id and u.id = s.usuario_id and u.activo
    left join public.push_preferencias p on p.usuario_id = s.usuario_id
    where s.tenant_id = v_tenant
      and s.usuario_id <> v_uid
      and case p_evento
        when 'orden_cerrada' then
          coalesce(p.orden_cerrada, true)
          and (s.usuario_id = v_orden.solicitante_id or u.rol in ('admin', 'supervisor', 'coordinador'))
        when 'orden_asignada' then
          coalesce(p.orden_asignada, true) and s.usuario_id = v_orden.asignado_a
        when 'minimo' then
          coalesce(p.minimo, true) and u.rol in ('admin', 'almacenista')
        else false
      end;
end;
$$;
revoke all on function public.destinatarios_push(text, uuid) from public, anon;
grant execute on function public.destinatarios_push(text, uuid) to authenticated;

create or replace function public.quitar_suscripcion_push(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_suscripciones
  where endpoint = p_endpoint and tenant_id = (select private.tenant_actual())
$$;
revoke all on function public.quitar_suscripcion_push(text) from public, anon;
grant execute on function public.quitar_suscripcion_push(text) to authenticated;

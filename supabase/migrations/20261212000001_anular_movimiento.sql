-- Anular un movimiento de refacciones capturado por error (solo administrador).
--
-- · Nada se borra: se crea el movimiento contrario (tipo ajuste, con id_anula apuntando al original) y el original
--   queda marcado (anulado_en, anulado_por, motivo_anulacion). La existencia es la suma de todos los movimientos, así
--   que vuelve sola a lo que era; los indicadores dejan fuera el original y su contrario.
-- · No se anula un movimiento ya anulado, uno que anula a otro, ni la existencia inicial. Si revertirlo dejaría la
--   existencia negativa (porque ya se sacó material), no se deja: hay que corregir primero lo posterior.
alter table public.movimientos_refaccion
  add column anulado_en       timestamptz,
  add column anulado_por      uuid,
  add column motivo_anulacion text check (char_length(motivo_anulacion) <= 300),
  add column id_anula         uuid references public.movimientos_refaccion (id);
create unique index movimientos_refaccion_anula_unq on public.movimientos_refaccion (id_anula) where id_anula is not null;

create or replace function public.anular_movimiento_refaccion(p_id uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := (select private.tenant_actual());
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_mov    public.movimientos_refaccion;
  v_exist  numeric;
  v_id     uuid;
begin
  if v_tenant is null or not (select private.tiene_rol_texto('{admin}')) then
    raise exception 'Solo el administrador puede anular movimientos' using errcode = '42501';
  end if;
  if v_motivo is null then raise exception 'Escribe el motivo de la anulación' using errcode = '22023'; end if;
  if char_length(v_motivo) > 300 then raise exception 'El motivo admite 300 caracteres' using errcode = '22023'; end if;

  select m.* into v_mov from public.movimientos_refaccion m
  where m.id = p_id and m.tenant_id = v_tenant for update;
  if v_mov.id is null then raise exception 'El movimiento no existe' using errcode = '22023'; end if;
  perform private.bodega_permitida(v_mov.id_bodega);
  if v_mov.anulado_en is not null then raise exception 'Ese movimiento ya está anulado' using errcode = '22023'; end if;
  if v_mov.id_anula is not null then raise exception 'Un movimiento de anulación no se puede anular' using errcode = '22023'; end if;
  if v_mov.tipo = 'inicial' then raise exception 'La existencia inicial no se anula; corrígela con un conteo' using errcode = '22023'; end if;

  select coalesce(sum(x.cantidad), 0) into v_exist
  from public.movimientos_refaccion x
  where x.tenant_id = v_tenant and x.id_bodega = v_mov.id_bodega and x.id_material = v_mov.id_material;
  if v_exist - v_mov.cantidad < 0 then
    raise exception 'No se puede anular: la existencia quedaría negativa (hay % y se revertirían %). Corrige primero los movimientos posteriores',
      trim_scale(v_exist), trim_scale(v_mov.cantidad) using errcode = '22023';
  end if;

  insert into public.movimientos_refaccion (tenant_id, id_bodega, id_material, tipo, cantidad, costo_unitario,
                                            nota, usuario_id, id_anula, capturado_en)
  values (v_tenant, v_mov.id_bodega, v_mov.id_material, 'ajuste', -v_mov.cantidad, v_mov.costo_unitario,
          left('Anulación: ' || v_motivo, 500), (select auth.uid()), v_mov.id, now())
  returning id into v_id;

  update public.movimientos_refaccion
  set anulado_en = now(), anulado_por = (select auth.uid()), motivo_anulacion = v_motivo
  where id = v_mov.id;

  return jsonb_build_object('id', v_id, 'existencia', v_exist - v_mov.cantidad);
end;
$$;
revoke all on function public.anular_movimiento_refaccion(uuid, text) from public, anon;
grant execute on function public.anular_movimiento_refaccion(uuid, text) to authenticated;

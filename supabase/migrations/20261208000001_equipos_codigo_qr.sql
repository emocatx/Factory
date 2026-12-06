-- Código corto por equipo para el QR de la etiqueta: 8 caracteres sin ambiguos (sin 0/O, 1/I/L), al azar y sin orden.
-- El QR apunta a /e/<codigo>; la imagen no se guarda, se genera al vuelo. El código es único en todo el sistema
-- (la liga no lleva empresa) y no es secreto: para abrirla hace falta iniciar sesión y la RLS decide qué se ve.

create or replace function private.codigo_corto()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..8 loop
      c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1);
    end loop;
    -- security definer: ve todas las empresas, así que el código no se repite entre ellas.
    exit when not exists (select 1 from public.equipos where codigo_qr = c);
  end loop;
  return c;
end;
$$;

revoke all on function private.codigo_corto() from public;
grant execute on function private.codigo_corto() to authenticated;

alter table public.equipos add column codigo_qr text default private.codigo_corto();

-- Los equipos que ya existen reciben su código (un código distinto por fila).
update public.equipos set codigo_qr = private.codigo_corto() where codigo_qr is null;

alter table public.equipos alter column codigo_qr set not null;
create unique index equipos_codigo_qr_unq on public.equipos (codigo_qr);

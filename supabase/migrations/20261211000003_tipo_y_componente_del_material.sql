-- Tipo de equipo y componente en la ficha del material.
--
-- · tipo_equipo: la categoría de equipo a la que aplica una refacción (la misma clave que equipos.categoria, p. ej.
--   'anden', 'montacargas'). La salida solo ofrece los equipos de ese tipo (y fabricante, si lo trae).
-- · componente: la parte del equipo a la que va (rampa niveladora, gancho de retención, cortina de aire…). El
--   mantenimiento es uno solo por equipo; el componente permite repartir el gasto de refacciones dentro de él.
-- Ambos son opcionales: vacío = aplica a cualquier equipo / sin componente.
alter table public.materiales
  add column tipo_equipo text check (char_length(tipo_equipo) <= 40),
  add column componente  text check (char_length(componente) <= 80);

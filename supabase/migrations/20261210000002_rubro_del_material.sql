-- Rubro del material: a qué clase de gasto pertenece. Lo edita el almacenista en la ficha del material y manda en la
-- salida: una refacción de equipo pide el equipo; EPP, limpieza, inmueble u oficina no lo piden y su gasto se mide por rubro.
-- `para_equipos` (opcional) es el fabricante al que aplica la refacción (CROWN, HYSTER…): la salida solo ofrece
-- los equipos de ese fabricante. Reemplaza, con el tiempo, a la categoría de texto libre.

alter table public.materiales
  add column rubro text check (rubro in ('equipo', 'epp', 'limpieza', 'inmueble', 'oficina')),
  add column para_equipos text check (char_length(para_equipos) <= 80);

-- Solo las columnas: el relleno desde la categoría (Equipos Móviles → equipo, Limpieza → limpieza, EPP → epp) no puede
-- correr aquí porque el candado del módulo de almacén exige la sesión de una empresa; sin rubro, un material se
-- comporta como refacción de equipo y el almacenista lo clasifica en su ficha.

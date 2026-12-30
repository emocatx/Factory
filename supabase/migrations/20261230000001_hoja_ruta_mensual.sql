-- Hojas de ruta mensuales: la revisión e inspección de racks es de periodo 1M. Solo amplía los periodos permitidos.
alter table public.hojas_ruta drop constraint hojas_ruta_periodo_check;
alter table public.hojas_ruta add constraint hojas_ruta_periodo_check check (periodo in ('1M', '2M', '3M', '6M', '12M'));

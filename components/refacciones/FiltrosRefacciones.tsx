"use client";

import Link from "next/link";
import { Desplegable } from "@/components/Desplegable";
import { FormFiltros } from "@/components/FormFiltros";
import { TIPOS_MOVIMIENTO, type VistaRefacciones } from "@/lib/refacciones";

/**
 * Filtros de Refacciones en la URL (se aplican sin recargar): planta en todas las vistas; búsqueda en todas;
 * tipo de movimiento en Movimientos y estado (bajo mínimo) en Existencias.
 */
export function FiltrosRefacciones({ vista, almacen, plantas, q, tipo, estado }: {
  vista: VistaRefacciones;
  almacen: string;
  plantas: { id: string; nombre: string }[];
  q: string;
  tipo: string;
  estado: string;
}) {
  const hay = !!(q || tipo || estado);
  return (
    // relative z-30: sin esto las tarjetas de abajo tapan la lista desplegable (ver BarraFiltros).
    <FormFiltros className="relative z-30 mb-6 flex flex-wrap items-center gap-2">
      <input type="hidden" name="vista" value={vista} />
      {plantas.length > 0 && (
        <Desplegable key={`planta-${almacen}`} id="f-planta" name="almacen" etiqueta="Planta" compacto autoEnviar defaultValue={almacen} className="max-w-[300px]"
          opciones={[{ valor: "", etiqueta: "Todas" }, ...plantas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))]} />
      )}
      {vista === "movimientos" && (
        <Desplegable key={`tipo-${tipo}`} id="f-tipo" name="tipo" etiqueta="Tipo" compacto autoEnviar defaultValue={tipo}
          opciones={[{ valor: "", etiqueta: "Todos" }, ...TIPOS_MOVIMIENTO.map((t) => ({ valor: t.valor, etiqueta: t.etiqueta }))]} />
      )}
      {vista === "existencias" && (
        <Desplegable key={`estado-${estado}`} id="f-estado" name="estado" etiqueta="Estado" compacto autoEnviar defaultValue={estado}
          opciones={[{ valor: "", etiqueta: "Todos" }, { valor: "bajo", etiqueta: "Bajo mínimo" }]} />
      )}
      <input key={q} name="q" defaultValue={q} aria-label="Buscar material" placeholder="Buscar clave o descripción" maxLength={80}
        className="campo min-h-10 w-full rounded-full border-borde bg-panel px-4 text-[15px] sm:w-72" />
      <button className="sr-only">Aplicar</button>
      {hay && <Link href={`?${new URLSearchParams({ vista, ...(almacen ? { almacen } : {}) })}`} className="enlace px-2 text-sm">Quitar filtros</Link>}
    </FormFiltros>
  );
}

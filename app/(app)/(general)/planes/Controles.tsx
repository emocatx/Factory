"use client";

import { useState, useTransition } from "react";
import { Desplegable } from "@/components/Desplegable";
import { OPCIONES_PARTE, type ParteDelPlan } from "@/lib/inmueble";
import { FormFiltros } from "@/components/FormFiltros";
import { marcarHecho } from "./acciones";

/** Planta y parte del plan (completo, equipos o inmueble): se aplica al elegir, sin recargar, y conserva lo de `fijos`. */
export function SelectorAlmacen({ valor, parte, fijos, opciones }: {
  valor: string;
  parte: ParteDelPlan;
  /** Otros parámetros de la dirección que no se pierden al filtrar (vista, año, situación…). */
  fijos: Record<string, string>;
  opciones: { valor: string; etiqueta: string }[];
}) {
  return (
    <FormFiltros className="relative z-30 flex flex-wrap items-center gap-2">
      {Object.entries(fijos).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <Desplegable key={valor} id="planes-almacen" name="almacen" etiqueta="Planta" compacto autoEnviar defaultValue={valor} opciones={opciones} />
      <Desplegable key={`p${parte}`} id="planes-parte" name="parte" etiqueta="Plan" compacto autoEnviar defaultValue={parte} opciones={OPCIONES_PARTE} />
      <button className="sr-only">Aplicar</button>
    </FormFiltros>
  );
}

/** Marca como hechos los servicios de una entrada de la semana: el último servicio pasa a hoy y el siguiente se recorre. */
export function BotonHecho({ ids }: { ids: string[] }) {
  const [pend, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <button type="button" disabled={pend} title={error ?? `Marcar ${ids.length} como hecho hoy`}
      onClick={() => start(async () => { const r = await marcarHecho(ids); setError(r.ok ? undefined : r.mensaje); })}
      className={`chip cursor-pointer ${error ? "bg-paro-suave text-paro-texto" : "bg-panel-2 text-tinta hover:bg-ok-suave hover:text-ok-texto"}`}>
      {pend ? "Guardando…" : error ? "Error" : "Hecho"}
    </button>
  );
}

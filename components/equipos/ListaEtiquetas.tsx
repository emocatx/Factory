"use client";

import { useMemo, useState } from "react";
import { EtiquetaClic } from "@/components/EtiquetaClic";
import { ImprimirEtiquetas } from "@/components/ImprimirEtiquetas";
import { Qr } from "@/components/Qr";
import { Vacio } from "@/components/ui";
import type { DatosEtiqueta } from "@/lib/zpl";

export type EtiquetaEquipo = {
  id: string; nombre: string; planta: string; sap: string | null; serie: string | null; codigo: string; datos: DatosEtiqueta;
};

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Etiquetas QR de una planta o de un equipo, con buscador que filtra al escribir. Lo que se imprime es lo que se ve:
 * al buscar "LI 197" la hoja (o la Zebra) lleva solo esa etiqueta.
 */
export function ListaEtiquetas({ etiquetas }: { etiquetas: EtiquetaEquipo[] }) {
  const [q, setQ] = useState("");
  const visibles = useMemo(() => {
    const palabras = normal(q).split(/\s+/).filter(Boolean);
    if (!palabras.length) return etiquetas;
    return etiquetas.filter((e) => {
      const t = normal(`${e.nombre} ${e.sap ?? ""} ${e.serie ?? ""} ${e.codigo}`);
      return palabras.every((p) => t.includes(p));
    });
  }, [etiquetas, q]);

  return (
    <>
      <div className="no-imprimir mb-4 flex flex-wrap items-center gap-2">
        <label className="min-w-0 flex-1 basis-full sm:basis-72">
          <span className="sr-only">Buscar etiqueta por nombre, SAP, serie o código</span>
          <input type="search" value={q} onChange={(ev) => setQ(ev.target.value)} className="campo min-h-11"
            placeholder="Buscar por nombre, SAP o serie" />
        </label>
        <p className="text-[15px] text-suave" aria-live="polite">
          <span className="text-[17px] font-semibold tabular-nums text-tinta">{visibles.length.toLocaleString("es-MX")}</span>
          {q.trim() ? ` de ${etiquetas.length.toLocaleString("es-MX")}` : ""} {visibles.length === 1 ? "etiqueta" : "etiquetas"}
        </p>
        {visibles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <ImprimirEtiquetas cuantas={visibles.length} etiquetas={visibles.map((e) => e.datos)} />
          </div>
        )}
      </div>

      {visibles.length === 0 ? (
        <div className="no-imprimir">
          <Vacio titulo="Sin coincidencias"
            accion={<button type="button" className="btn-sec min-h-11" onClick={() => setQ("")}>Quitar búsqueda</button>}>
            Ninguna etiqueta coincide con «{q.trim()}».
          </Vacio>
        </div>
      ) : (
        <div className="hoja-etiquetas grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibles.map((e) => (
            <EtiquetaClic key={e.id} titulo={`Etiqueta ${e.nombre}`} datos={e.datos} descargas={[
              { href: `/e/${e.codigo}/qr?formato=png&fondo=transparente`, texto: "PNG sin fondo" },
              { href: `/e/${e.codigo}/qr?formato=png`, texto: "PNG fondo blanco" },
              { href: `/e/${e.codigo}/qr?fondo=transparente`, texto: "SVG sin fondo" },
            ]}>
              <Qr texto={e.datos.url} titulo={`QR de ${e.nombre}`} className="h-28 w-28 shrink-0 rounded-[10px]" />
              <div className="min-w-0">
                <p className="etq-titulo text-[15px] font-semibold leading-tight">{e.nombre}</p>
                <p className="etq-chico mt-1 text-[13px] text-suave">{e.planta}</p>
                {e.sap && <p className="font-mono text-[13px]">SAP {e.sap}</p>}
                {e.serie && <p className="font-mono text-[13px]">Serie {e.serie}</p>}
                <p className="etq-fuerte mt-1 font-mono text-[13px] font-semibold tracking-widest">{e.codigo}</p>
              </div>
            </EtiquetaClic>
          ))}
        </div>
      )}
    </>
  );
}

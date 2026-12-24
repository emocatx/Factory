"use client";

import { useState, useTransition } from "react";
import type { HojaRuta } from "@/lib/hojasRuta";
import { folioTexto } from "@/lib/hojasRuta";
import { reservarFolio } from "../acciones";
import { HojaImpresa, type EquipoHoja } from "./HojaImpresa";

/**
 * Vista previa de la hoja con el botón de imprimir. Al imprimir se reserva el folio (uno por impresión) y se abre
 * el cuadro de impresión del navegador; si ya se reservó, reimprime con el mismo folio.
 */
export function HojaConFolio({ hoja, equipo, idEquipo, fecha, puedeImprimir }: {
  hoja: HojaRuta; equipo: EquipoHoja; idEquipo: string; fecha: string; puedeImprimir: boolean;
}) {
  const [folio, setFolio] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const [pend, iniciar] = useTransition();

  function imprimir() {
    setError(undefined);
    if (folio) { window.print(); return; }
    iniciar(async () => {
      const r = await reservarFolio(hoja.id_hoja, idEquipo, fecha);
      if (!r.ok || !r.folio) { setError(r.mensaje); return; }
      setFolio(r.folio);
      // Espera a que la hoja ya muestre el folio antes de abrir la impresión.
      requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    });
  }

  return (
    <>
      <div className="no-imprimir mb-5 flex flex-wrap items-center gap-3">
        {puedeImprimir ? (
          <button type="button" onClick={imprimir} disabled={pend} className="btn-primario">
            {pend ? "Asignando folio…" : folio ? "Volver a imprimir" : "Imprimir hoja"}
          </button>
        ) : <p className="text-[14px] text-suave">Tu rol puede ver la hoja, pero no imprimirla.</p>}
        {puedeImprimir && !folio && <button type="button" onClick={() => window.print()} className="btn-sec">Imprimir de prueba (sin folio)</button>}
        {folio && <span className="chip bg-ok-suave text-ok-texto">Folio {folioTexto(folio)}</span>}
        {error && <p role="alert" className="text-[14px] text-paro-texto">{error}</p>}
        {!folio && puedeImprimir && <p className="text-[13px] text-suave">«Imprimir hoja» reserva un folio nuevo; la de prueba sale sin folio y no gasta ninguno.</p>}
      </div>
      <div className="overflow-x-auto print:overflow-visible"><HojaImpresa hoja={hoja} equipo={equipo} fecha={fecha} folio={folio} /></div>
    </>
  );
}

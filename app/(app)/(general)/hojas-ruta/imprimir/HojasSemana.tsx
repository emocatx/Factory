"use client";

import { useState, useTransition } from "react";
import { folioTexto, MAX_FOLIOS, type HojaRuta } from "@/lib/hojasRuta";
import { reservarFolios } from "../acciones";
import { HojaImpresa, type EquipoHoja } from "./HojaImpresa";

export type Impresion = { hoja: HojaRuta; equipo: EquipoHoja; idEquipo: string; fecha: string; folio: number | null };
const clave = (x: { hoja: HojaRuta; idEquipo: string; fecha: string }) => `${x.hoja.id_hoja}|${x.idEquipo}|${x.fecha}`;

/**
 * Todas las hojas de la semana, una por equipo. Al imprimir se reservan los folios que falten, por partes; las que ya
 * se habían impreso conservan el suyo. Si algo falla a la mitad, lo reservado queda y al reintentar sigue donde iba.
 */
export function HojasSemana({ impresiones, puedeImprimir }: { impresiones: Impresion[]; puedeImprimir: boolean }) {
  const [folios, setFolios] = useState<Record<string, number>>(() =>
    Object.fromEntries(impresiones.filter((x) => x.folio !== null).map((x) => [clave(x), x.folio!])));
  const [error, setError] = useState<string>();
  const [pend, iniciar] = useTransition();
  const faltan = impresiones.filter((x) => !folios[clave(x)]);
  const n = impresiones.length;
  const numeros = Object.values(folios);

  function imprimir() {
    setError(undefined);
    if (!faltan.length) { window.print(); return; }
    iniciar(async () => {
      for (let i = 0; i < faltan.length; i += MAX_FOLIOS) {
        const parte = faltan.slice(i, i + MAX_FOLIOS);
        const r = await reservarFolios(parte.map((x) => ({ hoja: x.hoja.id_hoja, equipo: x.idEquipo, fecha: x.fecha })));
        setFolios((f) => ({ ...f, ...Object.fromEntries(r.folios.map((folio, k) => [clave(parte[k]), folio])) }));
        if (!r.ok) { setError(r.mensaje); return; }
      }
      // Espera a que las hojas ya muestren su folio antes de abrir la impresión.
      requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    });
  }

  return (
    <>
      <div className="no-imprimir mb-5 flex flex-wrap items-center gap-3">
        {puedeImprimir ? (
          <>
            <button type="button" onClick={imprimir} disabled={pend} className="btn-primario">
              {pend ? "Asignando folios…" : faltan.length ? `Imprimir ${n} hoja${n === 1 ? "" : "s"}` : "Volver a imprimir"}
            </button>
            {faltan.length === n && <button type="button" onClick={() => window.print()} disabled={pend} className="btn-sec">Imprimir de prueba (sin folio)</button>}
          </>
        ) : <p className="text-[14px] text-suave">Tu rol puede ver las hojas, pero no imprimirlas.</p>}
        {numeros.length > 0 && (
          <span className="chip bg-ok-suave text-ok-texto">
            {numeros.length === 1 ? `Folio ${folioTexto(numeros[0])}` : `Folios ${folioTexto(Math.min(...numeros))} a ${folioTexto(Math.max(...numeros))}`}
          </span>
        )}
        {error && <p role="alert" className="text-[14px] text-paro-texto">{error}</p>}
        {puedeImprimir && faltan.length > 0 && !error && (
          <p className="text-[13px] text-suave">Cada hoja lleva su folio. Si la vuelves a imprimir, conserva el mismo.</p>
        )}
      </div>
      <div className="overflow-x-auto print:overflow-visible">
        <div className="hojas-ruta space-y-6 print:space-y-0">
          {impresiones.map((x) => <HojaImpresa key={clave(x)} hoja={x.hoja} equipo={x.equipo} fecha={x.fecha} folio={folios[clave(x)] ?? null} />)}
        </div>
      </div>
    </>
  );
}

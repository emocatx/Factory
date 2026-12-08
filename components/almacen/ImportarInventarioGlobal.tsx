"use client";

import { useState, useTransition } from "react";
import { Aviso } from "@/components/ui";
import { armarCarga, armarCargaTablas, tablasDePlantilla, type CargaGlobal, type ResumenCarga } from "@/lib/inventarioGlobal";
import { leerPlantillaInventario, plantillaInventarioXlsx } from "@/lib/plantillaInventario";
import { cantidad, dinero, type ResultadoRefacciones } from "@/lib/refacciones";
import { importarInventarioGlobal, simularInventarioGlobal, type ResumenInventarioGlobal } from "@/app/(app)/almacen/acciones";

type Armado = { carga: CargaGlobal; resumen: ResumenCarga };

/**
 * Carga del inventario global desde Global_Inventoryx.csv y Kardex.csv. Se leen en el navegador, se muestra qué plantas
 * entran, se simula en la base (corre y se deshace) y solo después se confirma.
 */
export function ImportarInventarioGlobal({ plantas }: { plantas: string[] }) {
  const [textoGlobal, setTextoGlobal] = useState<string>();
  const [textoKardex, setTextoKardex] = useState<string>();
  const [error, setError] = useState<string>();
  const [armado, setArmado] = useState<Armado | null>(null);
  const [sim, setSim] = useState<(ResultadoRefacciones & { simulacion?: ResumenInventarioGlobal }) | null>(null);
  const [res, setRes] = useState<(ResultadoRefacciones & { resultado?: ResumenInventarioGlobal }) | null>(null);
  const [pend, start] = useTransition();

  function recalcular(g: string | undefined, k: string | undefined) {
    setSim(null); setRes(null); setError(undefined); setArmado(null);
    if (!g || !k) return;
    const r = armarCarga(g, k, plantas);
    if (!r.ok) setError(r.mensaje);
    else setArmado({ carga: r.carga, resumen: r.resumen });
  }
  async function leer(a: File | undefined, cual: "global" | "kardex") {
    if (!a) return;
    const t = await a.text();
    if (cual === "global") { setTextoGlobal(t); recalcular(t, textoKardex); }
    else { setTextoKardex(t); recalcular(textoGlobal, t); }
  }

  async function leerPlantilla(a: File | undefined) {
    setSim(null); setRes(null); setError(undefined); setArmado(null);
    if (!a) return;
    try {
      const libro = await leerPlantillaInventario(a);
      if (!libro) { setError("Sube la plantilla de Factory en .xlsx (debe traer la hoja Inventario)."); return; }
      const t = tablasDePlantilla(libro.inv, libro.mov);
      if (typeof t === "string") { setError(t); return; }
      const r = armarCargaTablas(t.tg, t.tk, plantas);
      if (!r.ok) setError(r.mensaje);
      else setArmado({ carga: r.carga, resumen: r.resumen });
    } catch {
      setError("No se pudo leer el archivo. Revisa que sea la plantilla en .xlsx y que no esté protegido.");
    }
  }
  function descargar() {
    const url = URL.createObjectURL(plantillaInventarioXlsx(plantas));
    const a = document.createElement("a");
    a.href = url; a.download = "plantilla-inventario-factory.xlsx"; a.click();
    URL.revokeObjectURL(url);
  }

  const simular = () => start(async () => { setRes(null); setSim(await simularInventarioGlobal(armado!.carga)); });
  const confirmar = () => start(async () => {
    const r = await importarInventarioGlobal(armado!.carga);
    setRes(r); setSim(null);
    if (r.ok) setArmado(null);
  });

  const s = sim?.simulacion ?? res?.resultado;
  const ignoradas = armado ? Object.entries(armado.resumen.ignoradas) : [];

  return (
    <div className="space-y-4">
      <section className="caja-panel p-5 lg:p-6">
        <h2 className="text-[20px] font-semibold">1. Descarga la plantilla y llénala</h2>
        <p className="mt-1 text-[14px] text-suave">
          Un material es uno solo para toda la empresa: la misma clave en cada planta. Cada planta lleva su existencia, mínimo, máximo y ubicación.
          Lo mínimo es planta, clave, descripción y existencia; el historial de movimientos es opcional.
        </p>
        <button type="button" onClick={descargar} className="btn-sec mt-4 min-h-11">Descargar plantilla de Excel</button>

        <h2 className="mt-6 text-[20px] font-semibold">2. Sube el archivo lleno</h2>
        <label className="mt-3 block">
          <span className="etiqueta">Plantilla de Factory (.xlsx)</span>
          <input type="file" accept=".xlsx" onChange={(e) => leerPlantilla(e.target.files?.[0])}
            className="campo cursor-pointer file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-papel file:px-4 file:py-1.5 file:text-[14px] file:font-medium" />
        </label>
        <p className="mt-2 text-[13px] text-suave">Plantas que existen en el sistema: {plantas.join(", ") || "ninguna"}. Las demás filas se ignoran.</p>

        <details className="mt-5 rounded-[14px] bg-papel px-4 py-3">
          <summary className="cursor-pointer text-[15px] font-medium">¿Tienes los archivos Global_Inventoryx y Kardex?</summary>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="etiqueta">Inventario global (Global_Inventoryx.csv)</span>
              <input type="file" accept=".csv,.txt" onChange={(e) => leer(e.target.files?.[0], "global")}
                className="campo cursor-pointer file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-panel file:px-4 file:py-1.5 file:text-[14px] file:font-medium" />
            </label>
            <label className="block">
              <span className="etiqueta">Kardex (Kardex.csv)</span>
              <input type="file" accept=".csv,.txt" onChange={(e) => leer(e.target.files?.[0], "kardex")}
                className="campo cursor-pointer file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-panel file:px-4 file:py-1.5 file:text-[14px] file:font-medium" />
            </label>
          </div>
        </details>
        {error && <div className="mt-4"><Aviso tono="paro">{error}</Aviso></div>}
      </section>

      {armado && (
        <section className="entrar caja-panel p-5 lg:p-6">
          <h2 className="text-[20px] font-semibold">3. Lo que se va a cargar</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[360px] text-[15px]">
              <thead className="text-left text-[14px] text-suave">
                <tr><th className="py-2 pr-4 font-medium">Planta</th><th className="py-2 pr-4 text-right font-medium">Materiales</th><th className="py-2 text-right font-medium">Movimientos del Kardex</th></tr>
              </thead>
              <tbody>
                {armado.resumen.porPlanta.map((p) => (
                  <tr key={p.planta} className="odd:bg-papel/60">
                    <td className="py-2 pr-4 font-medium">{p.planta}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{p.filas.toLocaleString("es-MX")}</td>
                    <td className="py-2 text-right tabular-nums">{p.movimientos.toLocaleString("es-MX")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ignoradas.length > 0 && (
            <p className="mt-3 text-[14px] text-suave">
              Se ignoran por no existir en el sistema: {ignoradas.map(([p, n]) => `${p} (${n.toLocaleString("es-MX")})`).join(", ")}.
            </p>
          )}
          {armado.resumen.avisos.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] text-alerta-texto">{armado.resumen.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
          )}
          {armado.resumen.cuadre.cuadran + armado.resumen.cuadre.noCuadran > 0 && (
            <p className="mt-3 text-[14px]">
              Kardex contra inventario: <strong>{armado.resumen.cuadre.cuadran.toLocaleString("es-MX")}</strong> materiales cuadran
              (sus movimientos suman la existencia) y <strong>{armado.resumen.cuadre.noCuadran.toLocaleString("es-MX")}</strong> no;
              {" "}{armado.resumen.cuadre.sinKardex.toLocaleString("es-MX")} no tienen movimientos. Los que cuadran son la referencia confiable.
            </p>
          )}
          {armado.resumen.cuadre.ejemplos.length > 0 && (
            <details className="mt-2 rounded-[14px] bg-papel px-4 py-3">
              <summary className="cursor-pointer text-[14px] font-medium">Ver los primeros {armado.resumen.cuadre.ejemplos.length} que no cuadran</summary>
              <ul className="mt-2 space-y-1 text-[14px] tabular-nums">
                {armado.resumen.cuadre.ejemplos.map((e) => <li key={e.planta + e.clave}>{e.planta} · {e.clave}: inventario {e.existencia}, Kardex {e.kardex}</li>)}
              </ul>
            </details>
          )}
          {armado.resumen.maxBajos.length > 0 && (
            <details className="mt-2 rounded-[14px] bg-papel px-4 py-3">
              <summary className="cursor-pointer text-[14px] font-medium">Ver las {armado.resumen.maxBajos.length} filas con máximo por debajo del mínimo</summary>
              <ul className="mt-2 space-y-1 text-[14px] tabular-nums">
                {armado.resumen.maxBajos.map((e) => <li key={e.planta + e.clave}>{e.planta} · {e.clave}: mínimo {e.minimo}, máximo {e.maximo}</li>)}
              </ul>
            </details>
          )}
          <p className="mt-3 text-[14px] text-suave">
            El Kardex se guarda como historial y se agrega un movimiento inicial por material para que la existencia de cada planta quede igual a la del inventario global.
            Una planta con movimientos ya registrados no se puede cargar otra vez.
          </p>
        </section>
      )}

      {s && (
        <section className="entrar caja-panel p-5 lg:p-6" aria-live="polite">
          <h2 className="text-[20px] font-semibold">{res?.ok ? "Resultado" : "4. Así quedaría"}</h2>
          <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Materiales nuevos", s.materiales_nuevos], ["Ya existían (se completan)", s.materiales_existentes],
              ["Configuraciones por planta", s.configuraciones], ["Movimientos del Kardex", s.movimientos_kardex],
              ["Existencias iniciales", s.iniciales], ["Ajustes", s.ajustes],
            ].map(([t, n]) => (
              <div key={t as string}><dt className="text-[13px] text-suave">{t}</dt><dd className="text-[22px] font-semibold tabular-nums">{cantidad(n as number)}</dd></div>
            ))}
            <div><dt className="text-[13px] text-suave">Valor del inventario</dt><dd className="text-[22px] font-semibold tabular-nums">{dinero(s.valor_inventario)}</dd></div>
          </dl>
          {s.maximos_descartados > 0 && <p className="mt-3 text-[14px] text-alerta-texto">{s.maximos_descartados} máximo(s) quedaban por debajo del mínimo y se descartan.</p>}
          {s.movimientos_sin_material > 0 && <p className="mt-1 text-[14px] text-alerta-texto">{s.movimientos_sin_material} movimiento(s) no tienen material en el catálogo y se omiten.</p>}
        </section>
      )}

      {sim && !sim.ok && <Aviso tono="paro">{sim.mensaje}</Aviso>}
      {res && <Aviso tono={res.ok ? "ok" : "paro"}>{res.mensaje}</Aviso>}

      <div className="flex flex-wrap gap-2">
        {sim?.ok ? (
          <>
            <button type="button" className="btn-primario min-h-11" disabled={pend} aria-busy={pend} onClick={confirmar}>{pend ? "Cargando…" : "Cargar inventario"}</button>
            <button type="button" className="btn-sec min-h-11" disabled={pend} onClick={simular}>Simular de nuevo</button>
          </>
        ) : (
          <button type="button" className="btn-primario min-h-11" disabled={pend || !armado} aria-busy={pend} onClick={simular}>{pend ? "Simulando…" : "Simular carga"}</button>
        )}
      </div>
    </div>
  );
}

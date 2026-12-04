"use client";

import { useMemo, useState, useTransition } from "react";
import { Aviso } from "@/components/ui";
import { aFilas, leerArchivoTabla, partirTexto } from "@/lib/tabla";
import { COLUMNAS_EXISTENCIAS, COLUMNAS_MATERIALES, plantillaExistenciasXlsx, plantillaMaterialesXlsx } from "@/lib/plantillasRefacciones";
import { cantidad, leerNumero, LIMITES, normalizarClave, type ResultadoRefacciones, type SimulacionExistencias } from "@/lib/refacciones";
import { importarExistencias, importarMateriales, simularExistencias } from "@/app/(app)/(general)/refacciones/acciones";

type Fila = Record<string, string>;
const VISTA_PREVIA = 100;

/**
 * Carga masiva por Excel del almacén (pegando celdas o subiendo .xlsx/.csv). Materiales: avisa cuántos son nuevos
 * y cuántos se actualizan. Existencias: pide a la base una simulación (corre la carga y la deshace) y solo deja
 * confirmar después de ver qué existencias quedarían.
 */
export function ImportarRefacciones({ tipo, bodega, claves }: {
  tipo: "materiales" | "existencias";
  /** Solo existencias: la bodega de la planta elegida (null = sin planta). */
  bodega?: { id: string; nombre: string } | null;
  /** Claves del catálogo (normalizadas), para distinguir nuevos de existentes. */
  claves: string[];
}) {
  const esMat = tipo === "materiales";
  const columnas = esMat ? COLUMNAS_MATERIALES : COLUMNAS_EXISTENCIAS;
  const conocidas = useMemo(() => new Set(claves), [claves]);
  const [modo, setModo] = useState<"pegar" | "archivo">("pegar");
  const [texto, setTexto] = useState("");
  const [filas, setFilas] = useState<Fila[]>([]);
  const [errorArchivo, setErrorArchivo] = useState<string>();
  const [sim, setSim] = useState<(ResultadoRefacciones & { simulacion?: SimulacionExistencias }) | null>(null);
  const [res, setRes] = useState<ResultadoRefacciones | null>(null);
  const [pend, start] = useTransition();

  const revisar = (f: Fila, i: number, todas: Fila[]): string | null => {
    if (!f.clave?.trim()) return "Falta la clave";
    if (f.clave.trim().length > LIMITES.clave) return "Clave demasiado larga";
    const k = normalizarClave(f.clave);
    if (todas.findIndex((x) => normalizarClave(x.clave) === k) !== i) return "Clave repetida en la lista";
    if (esMat) {
      if (!f.descripcion?.trim()) return "Falta la descripción";
      for (const [campo, nombre] of [["costo_unitario", "costo"], ["minimo", "mínimo"], ["maximo", "máximo"]] as const) {
        const n = leerNumero(f[campo]);
        if (n !== null && (!Number.isFinite(n) || n < 0)) return `El ${nombre} no es un número válido`;
      }
      const mi = leerNumero(f.minimo), ma = leerNumero(f.maximo);
      if (mi !== null && ma !== null && ma < mi) return "El máximo es menor que el mínimo";
    } else {
      const n = leerNumero(f.cantidad);
      if (n === null || !Number.isFinite(n) || n < 0) return "La cantidad no es válida";
      if (!conocidas.has(k)) return "No existe en Materiales; se omite";
    }
    return null;
  };
  const errores = useMemo(() => filas.map((f, i) => revisar(f, i, filas)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filas, conocidas, esMat]);
  const validas = filas.filter((_, i) => !errores[i]);
  const nuevos = esMat ? validas.filter((f) => !conocidas.has(normalizarClave(f.clave))).length : 0;
  const sinBodega = !esMat && !bodega;

  function reiniciar() { setSim(null); setRes(null); }
  function desdeTexto(t: string) { setTexto(t); reiniciar(); setFilas(aFilas(partirTexto(t), columnas)); }
  async function desdeArchivo(a: File | undefined) {
    reiniciar(); setErrorArchivo(undefined); setFilas([]);
    if (!a) return;
    try {
      const tabla = await leerArchivoTabla(a);
      if (!tabla) setErrorArchivo("Usa un archivo .xlsx o .csv. Si es .xls viejo, guárdalo como .xlsx o copia y pega las celdas.");
      else setFilas(aFilas(tabla, columnas));
    } catch {
      setErrorArchivo("No se pudo leer el archivo. Revisa que no esté protegido o copia y pega las celdas.");
    }
  }
  function descargar() {
    const url = URL.createObjectURL(esMat ? plantillaMaterialesXlsx() : plantillaExistenciasXlsx());
    const a = document.createElement("a");
    a.href = url; a.download = esMat ? "plantilla-materiales.xlsx" : "plantilla-existencias.xlsx"; a.click();
    URL.revokeObjectURL(url);
  }

  const simular = () => start(async () => { setRes(null); setSim(await simularExistencias(bodega!.id, validas)); });
  const confirmar = () => start(async () => {
    const r = esMat ? await importarMateriales(validas) : await importarExistencias(bodega!.id, validas);
    setRes(r); setSim(null);
    if (r.ok) { setFilas([]); setTexto(""); }
  });

  const s = sim?.simulacion;
  const titulo = esMat ? "Carga masiva de materiales" : "Carga de existencias";
  const ayuda = esMat
    ? "Pega desde Excel o sube un .xlsx / .csv (sirve el reporte MM60 de SAP). Si la clave ya existe, el material se actualiza."
    : `Una fila por material (sirve el reporte MB52 de SAP)${bodega ? ` para ${bodega.nombre}` : ""}. Antes de guardar se simula y verás qué quedaría.`;

  return (
    <details className="caja-panel group mb-6 overflow-hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
        <span>
          <span className="block text-[17px] font-semibold">{titulo}</span>
          <span className="block text-[14px] text-suave">{ayuda}</span>
        </span>
        <span aria-hidden="true" className="text-suave transition-transform group-open:rotate-180">⌄</span>
      </summary>

      <div className="space-y-4 border-t border-papel px-5 py-5">
        {sinBodega && <Aviso tono="alerta">Elige una planta en el filtro de arriba para cargar sus existencias.</Aviso>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="radiogroup" aria-label="Origen de los datos" className="inline-flex rounded-full bg-papel p-1 text-[14px]">
            {([["pegar", "Pegar desde Excel"], ["archivo", "Subir archivo"]] as const).map(([v, t]) => (
              <button key={v} type="button" role="radio" aria-checked={modo === v} onClick={() => { setModo(v); setFilas([]); reiniciar(); }}
                className={`min-h-10 cursor-pointer rounded-full px-4 ${modo === v ? "bg-tinta font-medium text-sobre-tinta" : "text-tinta hover:bg-panel-2"}`}>{t}</button>
            ))}
          </div>
          <button type="button" onClick={descargar} className="enlace min-h-10 cursor-pointer text-[14px]">Descargar plantilla de Excel ›</button>
        </div>

        <p className="text-[14px] text-suave">
          Columnas: {columnas.map((c, i) => <span key={c.clave}>{i > 0 && ", "}<strong className="font-medium text-tinta">{c.etiqueta}</strong>{c.requerida ? "" : " (opcional)"}</span>)}.
          {" "}Puede llevar encabezados o no (en ese caso, en ese orden).
        </p>

        {modo === "pegar" ? (
          <label className="block">
            <span className="sr-only">Datos pegados</span>
            <textarea value={texto} onChange={(e) => desdeTexto(e.target.value)} rows={6} className="campo font-mono text-[14px]"
              placeholder={[columnas.map((c) => c.etiqueta).join("\t"), columnas.map((c) => c.ejemplo ?? "").join("\t")].join("\n")} />
          </label>
        ) : (
          <label className="block">
            <span className="etiqueta">Archivo .xlsx o .csv</span>
            <input type="file" accept=".xlsx,.csv,.txt,.tsv" onChange={(e) => desdeArchivo(e.target.files?.[0])}
              className="campo cursor-pointer file:mr-4 file:cursor-pointer file:rounded-full file:border-0 file:bg-papel file:px-4 file:py-1.5 file:text-[14px] file:font-medium" />
            {errorArchivo && <span role="alert" className="mt-1 block text-sm text-paro-texto">{errorArchivo}</span>}
          </label>
        )}

        {filas.length > LIMITES.filas && <Aviso tono="paro">El archivo trae {filas.length.toLocaleString("es-MX")} filas; el máximo por carga es {LIMITES.filas.toLocaleString("es-MX")}. Divídelo en partes.</Aviso>}

        {filas.length > 0 && (
          <div>
            <p className="mb-2 text-[15px]">
              <strong className="font-semibold">{validas.length}</strong> listas
              {esMat && validas.length > 0 && <span> ({nuevos} nuevos, {validas.length - nuevos} se actualizan)</span>}
              {filas.length - validas.length > 0 && <span className="text-alerta-texto"> · {filas.length - validas.length} con observación (no se importan)</span>}
            </p>
            <div className="max-h-80 overflow-auto rounded-[14px] bg-papel">
              <table className="w-full min-w-[520px] text-[14px]">
                <thead className="sticky top-0 bg-papel text-left text-suave">
                  <tr>
                    <th className="px-3 py-2 font-medium">#</th>
                    {columnas.map((c) => <th key={c.clave} className="px-3 py-2 font-medium">{c.etiqueta}</th>)}
                    <th className="px-3 py-2 font-medium">Revisión</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.slice(0, VISTA_PREVIA).map((f, i) => (
                    <tr key={i} className={errores[i] ? "bg-alerta-suave/60" : "odd:bg-panel/60"}>
                      <td className="px-3 py-1.5 tabular-nums text-suave">{i + 1}</td>
                      {columnas.map((c) => <td key={c.clave} className="px-3 py-1.5">{f[c.clave] || <span className="text-suave">—</span>}</td>)}
                      <td className={`px-3 py-1.5 ${errores[i] ? "text-alerta-texto" : "text-ok-texto"}`}>{errores[i] ?? "OK"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filas.length > VISTA_PREVIA && <p className="mt-1 text-[13px] text-suave">Se muestran las primeras {VISTA_PREVIA} de {filas.length}; se importan todas las válidas.</p>}
          </div>
        )}

        {s && (
          <div className="rounded-[14px] bg-papel p-4">
            <p className="text-[15px] font-semibold">Así quedaría {bodega?.nombre}</p>
            <p className="mt-1 text-[15px]">
              <strong className="tabular-nums">{s.nuevos ?? 0}</strong> con existencia nueva · <strong className="tabular-nums">{s.cambian ?? 0}</strong> cambian · <strong className="tabular-nums">{s.sin_cambio ?? 0}</strong> sin cambio
              {(s.no_encontrados?.length ?? 0) > 0 && <span className="text-alerta-texto"> · {s.no_encontrados!.length} claves no existen en Materiales</span>}
            </p>
            {(s.filas?.length ?? 0) > 0 && (
              <div className="mt-3 max-h-60 overflow-auto rounded-[12px] bg-panel">
                <table className="w-full min-w-[420px] text-[14px]">
                  <thead className="sticky top-0 bg-panel text-left text-suave">
                    <tr><th className="px-3 py-2 font-medium">Material</th><th className="px-3 py-2 text-right font-medium">Antes</th><th className="px-3 py-2 text-right font-medium">Después</th></tr>
                  </thead>
                  <tbody>
                    {s.filas!.slice(0, 50).map((x) => (
                      <tr key={x.clave} className="odd:bg-papel/60">
                        <td className="px-3 py-1.5"><span className="font-mono">{x.clave}</span>{x.descripcion && <span className="text-suave"> · {x.descripcion}</span>}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{cantidad(x.antes)}</td>
                        <td className="px-3 py-1.5 text-right font-medium tabular-nums">{cantidad(x.despues)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(s.filas?.length ?? 0) > 50 && <p className="mt-1 text-[13px] text-suave">Se muestran los primeros 50 cambios de {s.filas!.length}.</p>}
          </div>
        )}
        {sim && !sim.ok && <Aviso tono="paro">{sim.mensaje}</Aviso>}

        {res && (
          <div role={res.ok ? "status" : "alert"} className={`rounded-[14px] px-4 py-3 text-[15px] ${res.ok ? "bg-ok-suave text-ok-texto" : "bg-paro-suave text-paro-texto"}`}>
            <p>{res.mensaje}</p>
            {res.detalle && res.detalle.length > 0 && <ul className="mt-2 max-h-40 list-disc overflow-auto pl-5 text-[14px]">{res.detalle.map((d, i) => <li key={i}>{d}</li>)}</ul>}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {esMat || sim?.ok ? (
            <button type="button" className="btn-primario" disabled={pend || validas.length === 0 || filas.length > LIMITES.filas || sinBodega} aria-busy={pend} onClick={confirmar}>
              {pend ? "Importando…" : esMat ? `Importar ${validas.length || ""}`.trim() : `Confirmar carga de ${validas.length}`}
            </button>
          ) : (
            <button type="button" className="btn-sec" disabled={pend || validas.length === 0 || filas.length > LIMITES.filas || sinBodega} aria-busy={pend} onClick={simular}>
              {pend ? "Simulando…" : "Simular carga"}
            </button>
          )}
        </div>
      </div>
    </details>
  );
}

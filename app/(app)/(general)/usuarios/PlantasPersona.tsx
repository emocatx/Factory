"use client";

import { useState, useTransition } from "react";
import { Aviso } from "@/components/ui";
import { Dialogo } from "@/components/refacciones/Dialogo";
import { asignarPlantas } from "./actions";

type Planta = { id: string; nombre: string };

/** Qué plantas ve una persona: botón con el resumen y ventana para elegirlas (solo admin). */
export function PlantasPersona({ id, nombre, plantas, asignadas, todas: todasInicial }: {
  id: string; nombre: string; plantas: Planta[]; asignadas: string[]; todas: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [todas, setTodas] = useState(todasInicial);
  const [elegidas, setElegidas] = useState<Set<string>>(new Set(asignadas));
  const [filtro, setFiltro] = useState("");
  const [error, setError] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [pend, start] = useTransition();
  const nombres = plantas.filter((p) => asignadas.includes(p.id)).map((p) => p.nombre);
  const resumen = todasInicial ? "Todas" : nombres.length === 0 ? "Sin planta" : nombres.length <= 2 ? nombres.join(", ") : `${nombres.length} plantas`;
  const t = filtro.trim().toLowerCase();
  const visibles = t ? plantas.filter((p) => p.nombre.toLowerCase().includes(t)) : plantas;

  function abrir() {
    setTodas(todasInicial); setElegidas(new Set(asignadas)); setFiltro(""); setError(undefined); setAviso(undefined); setAbierto(true);
  }

  function alternar(pid: string) {
    setElegidas((s) => { const n = new Set(s); if (n.has(pid)) n.delete(pid); else n.add(pid); return n; });
  }

  function guardar() {
    setError(undefined);
    start(async () => {
      const r = await asignarPlantas(id, todas, [...elegidas]);
      if (!r.ok) { setError(r.mensaje); return; }
      setAviso(r.mensaje);
      setAbierto(false);
    });
  }

  return (
    <>
      <button type="button" onClick={abrir} aria-label={`Plantas de ${nombre}: ${resumen}`}
        className={`btn-sec min-h-11 max-w-full justify-start px-4 text-[14px] ${!todasInicial && nombres.length === 0 ? "text-alerta-texto" : ""}`}>
        <span className="text-suave">Plantas</span><span className="truncate font-semibold">{resumen}</span>
      </button>
      {aviso && <span role="status" className="sr-only">{aviso}</span>}
      <Dialogo abierto={abierto} alCerrar={() => setAbierto(false)} titulo={`Plantas de ${nombre}`}>
        <div className="space-y-4">
          <p className="text-[14px] text-suave">Solo verá los equipos, órdenes, planes y almacén de las plantas que elijas.</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] bg-papel px-4 text-[15px] font-medium">
            <input type="checkbox" className="h-5 w-5" checked={todas} onChange={(e) => setTodas(e.target.checked)} />
            Todas las plantas
          </label>
          {!todas && (
            <>
              <input type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} className="campo min-h-11" placeholder="Buscar planta" aria-label="Buscar planta" />
              <ul className="max-h-72 overflow-y-auto rounded-[14px] bg-papel py-1">
                {visibles.map((p) => (
                  <li key={p.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 text-[15px] hover:bg-panel-2">
                      <input type="checkbox" className="h-5 w-5" checked={elegidas.has(p.id)} onChange={() => alternar(p.id)} />
                      {p.nombre}
                    </label>
                  </li>
                ))}
                {visibles.length === 0 && <li className="px-4 py-3 text-[14px] text-suave">Sin coincidencias.</li>}
              </ul>
              <p className="text-[13px] text-suave">{elegidas.size === 0 ? "Sin planta: no verá datos de ninguna." : `${elegidas.size} ${elegidas.size === 1 ? "planta elegida" : "plantas elegidas"}.`}</p>
            </>
          )}
          {error && <Aviso tono="paro">{error}</Aviso>}
          <div className="sticky -bottom-5 -mx-5 -mb-5 flex justify-end gap-2 bg-panel px-5 pb-5 pt-3">
            <button type="button" className="btn-sec min-h-11" onClick={() => setAbierto(false)}>Cancelar</button>
            <button type="button" className="btn-primario min-h-11 flex-1 sm:flex-none" disabled={pend} aria-busy={pend} onClick={guardar}>
              {pend ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      </Dialogo>
    </>
  );
}

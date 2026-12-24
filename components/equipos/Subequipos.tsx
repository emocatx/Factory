"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Segmentado } from "@/components/ui";
import { marcarSubequipo } from "@/app/(app)/e/[codigo]/acciones";

export type SubequipoFila = {
  id: string;
  nombre: string;
  sap_id: string | null;
  serie: string | null;
  estado: "instalado" | "danado" | "falta";
  nota: string | null;
  /** Acción por hacer abierta de este componente (solo la ven Planeación, supervisión y coordinación). */
  accion?: string | null;
};

const ESTADO = {
  instalado: { t: "Instalado", clase: "bg-ok-suave text-ok-texto" },
  danado: { t: "Dañado", clase: "bg-paro-suave text-paro-texto" },
  falta: { t: "No lo tiene", clase: "bg-alerta-suave text-alerta-texto" },
} as const;

/**
 * Los componentes de un andén (cortina metálica, cortina de aire, gancho, rampa). Cada uno muestra su estado;
 * desde aquí se reporta una falla de ese componente o se anota que está dañado o que el andén no lo tiene.
 */
export function Subequipos({ equipo, filas, puedeFalla, puedeMarcar }: {
  equipo: string;
  filas: SubequipoFila[];
  puedeFalla: boolean;
  puedeMarcar: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<string | null>(null);
  const [estado, setEstado] = useState<SubequipoFila["estado"]>("danado");
  const [nota, setNota] = useState("");
  const [pendiente, guardar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function abrir(f: SubequipoFila) {
    setError(null);
    setAbierto(abierto === f.id ? null : f.id);
    setEstado(f.estado === "instalado" ? "danado" : f.estado);
    setNota(f.nota ?? "");
  }
  function enviar(id: string) {
    setError(null);
    guardar(async () => {
      const r = await marcarSubequipo(id, estado, nota);
      if (!r.ok) { setError(r.error); return; }
      setAbierto(null);
      router.refresh();
    });
  }

  return (
    <ul className="caja-panel divide-y divide-papel">
      {filas.map((f) => (
        <li key={f.id} className="px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="text-[15px] font-medium">{f.nombre} <span className={`chip ml-1 ${ESTADO[f.estado].clase}`}>{ESTADO[f.estado].t}</span></p>
              <p className="text-[14px] text-suave">
                {[f.sap_id && `SAP ${f.sap_id}`, f.serie && `Serie ${f.serie}`].filter(Boolean).join(" · ") || "Sin SAP ni serie"}
              </p>
              {f.nota && <p className="mt-1 text-[14px]">{f.nota}</p>}
              {f.accion && <p className="mt-1 text-[13px] text-alerta-texto">Acción por hacer: {f.accion}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {puedeFalla && (
                <Link href={`/registro?equipo=${equipo}&sub=${f.id}`} className="btn-sec min-h-10 px-3.5 text-[14px]">Reportar falla</Link>
              )}
              {puedeMarcar && (
                <button type="button" onClick={() => abrir(f)} aria-expanded={abierto === f.id} className="btn-sec min-h-10 px-3.5 text-[14px]">
                  {abierto === f.id ? "Cerrar" : "Cambiar estado"}
                </button>
              )}
            </div>
          </div>

          {abierto === f.id && (
            <div className="abrir mt-4 space-y-3 rounded-caja bg-papel p-4">
              <Segmentado etiqueta="Estado del componente" fondo="bg-panel" actual={estado} alElegir={(v) => setEstado(v as SubequipoFila["estado"])}
                opciones={[{ v: "instalado", t: "Instalado" }, { v: "danado", t: "Dañado" }, { v: "falta", t: "No lo tiene" }]} />
              <label className="block">
                <span className="etiqueta">Nota (opcional)</span>
                <textarea rows={2} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} className="campo" placeholder="Qué se observó" />
              </label>
              {estado !== "instalado" && (
                <p className="text-[14px] text-suave">Al guardar se abre una acción por hacer ({estado === "falta" ? "cotizar" : "valorar"}) para Planeación.</p>
              )}
              {error && <Aviso tono="paro">{error}</Aviso>}
              <button type="button" onClick={() => enviar(f.id)} disabled={pendiente} className="btn-sec min-h-11 w-full sm:w-auto">
                {pendiente ? "Guardando…" : "Guardar estado"}
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/ui";
import { avanzarAccion } from "@/app/(app)/e/[codigo]/acciones";

export type FilaAccion = {
  id: string;
  almacen: string | null;
  equipo: string;
  componente: string | null;
  tipo: string;
  detalle: string | null;
  estado: string;
  orden: string | null;
  desde: string;
  hasta: string | null;
};

const TIPO: Record<string, string> = { cotizar: "Cotizar", comprar: "Comprar", valorar: "Valorar", reparar: "Reparar", refaccion: "Refacción" };
const ESTADO: Record<string, { t: string; clase: string }> = {
  abierta: { t: "Abierta", clase: "bg-alerta-suave text-alerta-texto" },
  en_proceso: { t: "En proceso", clase: "bg-panel-2 text-tinta" },
  resuelta: { t: "Resuelta", clase: "bg-ok-suave text-ok-texto" },
  cancelada: { t: "Cancelada", clase: "bg-panel-2 text-suave" },
};

export function ListaAcciones({ filas, cerradas }: { filas: FilaAccion[]; cerradas: boolean }) {
  const router = useRouter();
  const [pendiente, aplicar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function avanzar(id: string, estado: string) {
    setError(null);
    aplicar(async () => {
      const r = await avanzarAccion(id, estado);
      if (!r.ok) { setError(r.error); return; }
      router.refresh();
    });
  }

  return (
    <div className="entrar space-y-3">
      {error && <Aviso tono="paro">{error}</Aviso>}
      <ul className="caja-panel divide-y divide-papel">
        {filas.map((f) => (
          <li key={f.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-5 py-4">
            <div className="min-w-0">
              <p className="text-[15px] font-medium">
                {TIPO[f.tipo] ?? f.tipo}: {f.componente ? `${f.componente} · ` : ""}{f.equipo}
                <span className={`chip ml-2 ${ESTADO[f.estado]?.clase ?? ""}`}>{ESTADO[f.estado]?.t ?? f.estado}</span>
              </p>
              <p className="text-[14px] text-suave">
                {[f.almacen, `Desde el ${f.desde}`, f.hasta && `Cerrada el ${f.hasta}`, f.orden && `Orden ${f.orden}`].filter(Boolean).join(" · ")}
              </p>
              {f.detalle && <p className="mt-1 text-[14px]">{f.detalle}</p>}
            </div>
            {!cerradas && (
              <div className="flex flex-wrap gap-2">
                {f.estado === "abierta" && (
                  <button type="button" disabled={pendiente} onClick={() => avanzar(f.id, "en_proceso")} className="btn-sec min-h-10 px-3.5 text-[14px]">Poner en proceso</button>
                )}
                <button type="button" disabled={pendiente} onClick={() => avanzar(f.id, "resuelta")} className="btn-sec min-h-10 px-3.5 text-[14px]">Resolver</button>
                <button type="button" disabled={pendiente} onClick={() => avanzar(f.id, "cancelada")} className="btn-sec min-h-10 px-3.5 text-[14px]">Cancelar</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

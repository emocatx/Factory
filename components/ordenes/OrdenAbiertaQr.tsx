"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso, ChipEstado, ChipPrioridad } from "@/components/ui";
import { fechaHora, horas } from "@/lib/formato";
import type { Modo, OrdenDetalle, Origen } from "@/lib/tipos";
import { concluirOrden, iniciarOrden, type Resultado } from "@/app/(app)/(general)/acciones";
import { FormCerrar } from "@/app/(app)/(general)/(ordenes)/ordenes/PanelOrdenes";

/**
 * Lo que se hace con la orden abierta de un equipo al escanear su QR: iniciar la atención y, al terminar, liberar el
 * equipo con los mismos datos de siempre (qué falló, por qué, cuándo y qué se hizo). Quien no atiende solo la ve.
 */
export function OrdenAbiertaQr({ o, origenes, modos, atiende, zona, personas, yo }: {
  o: OrdenDetalle; origenes: Origen[]; modos: Modo[]; atiende: boolean; zona: string;
  personas?: { id: string; nombre: string }[]; yo?: string;
}) {
  const router = useRouter();
  const [pend, start] = useTransition();
  const [res, setRes] = useState<Resultado | null>(null);
  const [cerrando, setCerrando] = useState(false);
  const enProceso = o.estatus_orden === "en_proceso";

  function correr(fn: () => Promise<Resultado>, alTerminar: () => void) {
    setRes(null);
    start(async () => {
      const r = await fn();
      setRes(r);
      if (r.ok) alTerminar();
    });
  }

  return (
    <section className="caja-panel entrar mb-5 p-5" aria-label="Orden abierta del equipo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[20px] font-semibold">Orden abierta <span className="folio">{o.folio_ticket}</span></h2>
        <span className="flex gap-1.5"><ChipEstado e={o.estatus_orden} /><ChipPrioridad p={o.prioridad} /></span>
      </div>
      <p className="mt-1 text-[14px] text-suave">
        Ingresó {fechaHora(o.fecha_ingreso, zona)} · lleva {horas(o.horas_transcurridas)} detenido{o.nombre_asignado ? ` · asignada a ${o.nombre_asignado}` : ""}
      </p>
      <p className="mt-3 whitespace-pre-wrap text-[15px]">{o.descripcion_falla}</p>

      {res && <div className="mt-4"><Aviso tono={res.ok ? "ok" : "paro"}>{res.ok ? res.mensaje : res.error}</Aviso></div>}

      {atiende && !cerrando && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {!enProceso && (
            <button type="button" disabled={pend} className="btn-primario min-h-12 sm:min-w-56"
              onClick={() => correr(() => iniciarOrden(o.id_orden), () => router.refresh())}>
              {pend ? "Iniciando…" : "Iniciar atención"}
            </button>
          )}
          {enProceso && (
            <button type="button" className="btn-primario min-h-12 sm:min-w-56" onClick={() => { setRes(null); setCerrando(true); }}>
              Liberar equipo
            </button>
          )}
        </div>
      )}
      {atiende && cerrando && (
        <div className="mt-4 rounded-caja bg-papel p-4">
          <FormCerrar o={o} origenes={origenes} modos={modos} personas={personas} yo={yo} pend={pend} res={res}
            onCancelar={() => setCerrando(false)}
            onEnviar={(d) => correr(() => concluirOrden(o.id_orden, d), () => { setCerrando(false); setTimeout(() => router.refresh(), 1800); })} />
        </div>
      )}
      {!atiende && <p className="mt-4 text-[14px] text-suave">Mantenimiento ya tiene esta orden. Se libera cuando la cierre quien la atiende.</p>}
    </section>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Aviso } from "@/components/ui";
import { Dialogo } from "./Dialogo";
import { anularMovimiento } from "@/app/(app)/almacen/acciones";

/** Anular un movimiento capturado por error (solo administrador): pide el motivo y crea el movimiento contrario. */
export function AnularMovimiento({ id, descripcion }: { id: string; descripcion: string }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string>();
  const [pendiente, iniciar] = useTransition();

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    iniciar(async () => {
      const r = await anularMovimiento(id, motivo);
      if (!r.ok) { setError(r.mensaje); return; }
      setAbierto(false);
      setMotivo("");
    });
  }

  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className="btn-sec min-h-10 px-3 text-[14px]">Anular</button>
      <Dialogo abierto={abierto} alCerrar={() => { setAbierto(false); setError(undefined); }} titulo="Anular movimiento">
        <form onSubmit={enviar} className="space-y-4">
          <p className="text-[15px]">
            Se anula <span className="font-semibold">{descripcion}</span>: la existencia vuelve a lo que era y el movimiento queda marcado
            como anulado en el historial. No se borra nada.
          </p>
          <label className="block">
            <span className="etiqueta">Motivo (obligatorio)</span>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={300} required className="campo"
              placeholder="Ej. Entrada capturada por error, factura repetida" />
          </label>
          {error && <Aviso tono="paro">{error}</Aviso>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setAbierto(false)} className="btn-sec min-h-11">Cancelar</button>
            <button className="btn-peligro min-h-11" disabled={pendiente || !motivo.trim()}>{pendiente ? "Anulando…" : "Anular movimiento"}</button>
          </div>
        </form>
      </Dialogo>
    </>
  );
}

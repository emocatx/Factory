"use client";

import { useState, useTransition } from "react";
import { quitarValidacionOrden, validarOrden } from "../../acciones";

/** Botón de planeación en Cerradas: valida la orden, o (solo el administrador) quita la validación. */
export function ValidarOrden({ id, validada, puedeQuitar }: { id: string; validada: boolean; puedeQuitar: boolean }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState("");
  if (validada && !puedeQuitar) return null;
  return (
    <div className="mt-2">
      <button type="button" disabled={pendiente} className="btn-sec min-h-10 px-4 text-[14px]"
        onClick={() => iniciar(async () => {
          const r = await (validada ? quitarValidacionOrden(id) : validarOrden(id));
          setError(r.ok ? "" : r.error);
        })}>
        {pendiente ? "Guardando…" : validada ? "Quitar validación" : "Validar"}
      </button>
      {error && <p role="alert" className="mt-1 max-w-[14rem] text-[13px] text-paro-texto">{error}</p>}
    </div>
  );
}

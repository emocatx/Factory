"use client";

import { useEffect, useId, useRef } from "react";

/**
 * Ventana modal con <dialog> nativo (foco atrapado y Esc de serie, sin librerías). Se abre y cierra con `abierto`;
 * cerrarla con Esc o tocando fuera avisa por `alCerrar`.
 */
export function Dialogo({ abierto, alCerrar, titulo, children }: {
  abierto: boolean; alCerrar: () => void; titulo: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog ref={ref} aria-labelledby={idTitulo} onClose={alCerrar}
      onMouseDown={(e) => { if (e.target === ref.current) alCerrar(); }}
      className="m-auto max-h-[92dvh] w-[calc(100%-24px)] max-w-lg overflow-y-auto rounded-caja bg-panel p-5 text-tinta shadow-[0_8px_40px_rgb(0_0_0/0.25)] backdrop:bg-tinta/40">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id={idTitulo} className="text-[20px] font-semibold">{titulo}</h2>
        <button type="button" onClick={alCerrar} aria-label="Cerrar" className="btn-sec min-h-10 w-10 shrink-0 px-0 text-[20px]">×</button>
      </div>
      {abierto && children}
    </dialog>
  );
}

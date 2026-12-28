"use client";

import { useEffect, useId, useRef } from "react";

/**
 * Ventana modal con <dialog> nativo (foco atrapado y Esc de serie, sin librerías). Se abre y cierra con `abierto`;
 * cerrarla con Esc o tocando fuera avisa por `alCerrar`. En celular sale como hoja desde abajo (el pulgar alcanza
 * el pie); en escritorio, centrada.
 */
export function Dialogo({ abierto, alCerrar, titulo, ancho, children }: {
  abierto: boolean; alCerrar: () => void; titulo: string; children: React.ReactNode;
  /** Para tablas y formularios de varias columnas. */
  ancho?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  /** Hubo captura: un toque fuera ya no la cierra (se perdería lo escrito); Cancelar, × y Esc sí. */
  const sucio = useRef(false);
  const idTitulo = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) { sucio.current = false; d.showModal(); }
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog ref={ref} aria-labelledby={idTitulo} onClose={alCerrar} onInput={() => { sucio.current = true; }}
      onMouseDown={(e) => { if (e.target === ref.current && !sucio.current) alCerrar(); }}
      className={`entrar mx-auto mb-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-[24px] bg-panel p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-tinta shadow-[0_8px_40px_rgb(0_0_0/0.25)] backdrop:bg-tinta/40 sm:m-auto sm:w-[calc(100%-24px)] ${ancho ? "sm:max-w-5xl" : "sm:max-w-lg"} sm:rounded-caja sm:pb-5`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id={idTitulo} className="text-[20px] font-semibold">{titulo}</h2>
        <button type="button" onClick={alCerrar} aria-label="Cerrar" className="btn-sec min-h-10 w-10 shrink-0 px-0 text-[20px]">×</button>
      </div>
      {abierto && children}
    </dialog>
  );
}

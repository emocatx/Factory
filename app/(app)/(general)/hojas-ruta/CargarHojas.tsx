"use client";

import { useRef, useState, useTransition } from "react";
import { cargarHojasArchivo, cargarHojasIniciales } from "./acciones";

/** Cargar las hojas iniciales o reemplazar hojas con un archivo (solo administrador y planeador). */
export function CargarHojas({ hayHojas }: { hayHojas: boolean }) {
  const [pend, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string }>();
  const archivo = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={pend} className={hayHojas ? "btn-sec" : "btn-primario"}
        onClick={() => iniciar(async () => { const r = await cargarHojasIniciales(); setMsg({ ok: r.ok, texto: r.mensaje }); })}>
        {pend ? "Cargando…" : "Cargar hojas de CDN2"}
      </button>
      <form className="contents" onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        iniciar(async () => { const r = await cargarHojasArchivo(datos); setMsg({ ok: r.ok, texto: r.mensaje }); if (r.ok && archivo.current) archivo.current.value = ""; });
      }}>
        <label className="btn-sec cursor-pointer">
          Elegir archivo
          <input ref={archivo} type="file" name="archivo" accept="application/json,.json" className="sr-only" required />
        </label>
        <button disabled={pend} className="btn-sec">Reemplazar con el archivo</button>
      </form>
      {msg && <p role="status" className={`text-[14px] ${msg.ok ? "text-ok-texto" : "text-paro-texto"}`}>{msg.texto}</p>}
    </div>
  );
}

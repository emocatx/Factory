"use client";

// Eliminar a una persona (solo admin): pide confirmar y explica qué pasa con su historial.
import { useState, useTransition } from "react";
import { eliminarUsuario } from "./actions";

export function EliminarUsuario({ id, nombre }: { id: string; nombre: string }) {
  const [confirmando, setConfirmando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [trabajando, iniciar] = useTransition();

  function borrar() {
    setMsg(null);
    iniciar(async () => {
      const r = await eliminarUsuario(id).catch(() => ({ ok: false, mensaje: "No se pudo eliminar. Revisa tu conexión." }));
      setMsg({ ok: r.ok, texto: r.mensaje });
      if (r.ok) setConfirmando(false);
    });
  }

  return (
    <div className="mt-2">
      {!confirmando ? (
        <button type="button" onClick={() => { setConfirmando(true); setMsg(null); }} className="enlace inline-flex min-h-10 cursor-pointer items-center text-[13px] text-paro-texto">
          Eliminar usuario…
        </button>
      ) : (
        <div className="entrar space-y-2 rounded-[12px] bg-panel p-3 text-[14px]">
          <p>
            ¿Eliminar a <strong>{nombre}</strong>? Pierde su acceso y sus asignaciones. Sus órdenes se quedan en el historial sin su nombre;
            lo que tenga abierto vuelve a pendiente. No se puede deshacer.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={borrar} disabled={trabajando} aria-busy={trabajando} className="btn-peligro min-h-10 px-4 text-[14px] disabled:opacity-60">
              {trabajando ? "Eliminando…" : "Sí, eliminar"}
            </button>
            <button type="button" onClick={() => setConfirmando(false)} disabled={trabajando} className="btn-sec min-h-10 px-4 text-[14px]">Cancelar</button>
          </div>
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-1 text-[13px] ${msg.ok ? "text-ok-texto" : "text-paro-texto"}`}>{msg.texto}</p>}
    </div>
  );
}

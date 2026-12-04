"use client";

// Eliminar una planta o vaciar sus equipos (solo admin). Primero muestra lo que se llevaría y pide escribir el nombre.
import { useState, useTransition } from "react";
import { borrarPlanta, resumenPlanta, type ResumenPlanta } from "./acciones";

export function BorrarPlanta({ id, nombre }: { id: string; nombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const [resumen, setResumen] = useState<ResumenPlanta | null>(null);
  const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [trabajando, iniciar] = useTransition();
  const n = (x: number) => x.toLocaleString("es-MX");
  const confirmado = texto.trim() === nombre;

  function abrir() {
    if (abierto) { setAbierto(false); return; }
    setAbierto(true); setMsg(null); setTexto(""); setResumen(null);
    iniciar(async () => {
      const r = await resumenPlanta(id).catch(() => ({ ok: false as const, mensaje: "No se pudo calcular. Revisa tu conexión." }));
      if (r.ok) setResumen(r.resumen); else setMsg({ ok: false, texto: r.mensaje });
    });
  }

  function borrar(eliminar: boolean) {
    setMsg(null);
    iniciar(async () => {
      const r = await borrarPlanta(id, texto, eliminar).catch(() => ({ ok: false, mensaje: "No se pudo borrar. Revisa tu conexión." }));
      setMsg({ ok: r.ok, texto: r.mensaje });
      if (r.ok) { setAbierto(false); setTexto(""); }
    });
  }

  return (
    <div className="w-full">
      <button type="button" onClick={abrir} aria-expanded={abierto} aria-controls={`borrar-${id}`}
        className="enlace inline-flex min-h-10 cursor-pointer items-center text-[13px] text-paro-texto">
        {abierto ? "Cancelar" : "Eliminar o vaciar…"}
      </button>
      {msg && !abierto && <p role="status" className={`text-[13px] ${msg.ok ? "text-ok-texto" : "text-paro-texto"}`}>{msg.texto}</p>}
      {abierto && (
        <div id={`borrar-${id}`} className="entrar mt-2 space-y-3 rounded-[12px] bg-panel p-3 text-[14px]">
          {resumen ? (
            <p>
              Se borrarían <strong>{n(resumen.equipos)} equipos</strong> y <strong>{n(resumen.ordenes)} órdenes</strong>
              {" "}({n(resumen.planes_asignados)} planes asignados y {n(resumen.programa)} servicios del programa). No se puede deshacer.
            </p>
          ) : !msg && <p className="text-suave">Calculando…</p>}
          <label className="block">
            <span className="etiqueta">Escribe «{nombre}» para confirmar</span>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" className="campo min-h-10" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!resumen || !confirmado || trabajando} onClick={() => borrar(false)} className="btn-sec min-h-10 px-4 text-[14px] disabled:opacity-60">
              Vaciar equipos
            </button>
            <button type="button" disabled={!resumen || !confirmado || trabajando} onClick={() => borrar(true)} className="btn-peligro min-h-10 px-4 text-[14px] disabled:opacity-60">
              Eliminar planta
            </button>
          </div>
          <p className="text-[13px] text-suave">Vaciar deja la planta sin equipos ni órdenes para volver a cargarlos; eliminar también quita la planta y a su gente asignada.</p>
          {msg && <p role="alert" className="text-[13px] text-paro-texto">{msg.texto}</p>}
        </div>
      )}
    </div>
  );
}

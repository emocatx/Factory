"use client";

import { useState, useTransition } from "react";
import { ajustarAConteo } from "@/app/(app)/almacen/acciones";

const fmt = (n: number) => n.toLocaleString("es-MX");

/**
 * "Hay ahora 9 pza en la planta" con un conteo a la mano: si al etiquetar se cuentan 15, se captura aquí y la
 * existencia se corrige en la base (queda un ajuste en el kardex), sin abrir otra pantalla.
 */
export function ContarExistencia({ idBodega, idMaterial, cantidad, unidad, puedeAjustar, alActualizar }: {
  idBodega: string; idMaterial: string; cantidad: number; unidad: string; puedeAjustar: boolean;
  /** Existencia ya corregida, para proponer esas copias. */
  alActualizar?: (nueva: number) => void;
}) {
  const [actual, setActual] = useState(cantidad);
  const [abierto, setAbierto] = useState(false);
  const [conteo, setConteo] = useState("");
  const [nota, setNota] = useState("");
  const [pend, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string }>();

  const n = conteo.trim() === "" ? null : Number(conteo.replace(",", "."));
  const valido = n !== null && Number.isFinite(n) && n >= 0;
  const dif = valido ? Math.round((n - actual) * 1000) / 1000 : null;

  function guardar() {
    if (!valido) return;
    setMsg(undefined);
    iniciar(async () => {
      const r = await ajustarAConteo({ id_bodega: idBodega, id_material: idMaterial, conteo, nota });
      if (!r.ok) { setMsg({ ok: false, texto: r.mensaje }); return; }
      const nueva = typeof r.existencia === "number" ? r.existencia : n;
      setActual(nueva); alActualizar?.(nueva); setAbierto(false); setConteo(""); setNota("");
      setMsg({ ok: true, texto: dif === 0 ? "El conteo coincide; no hubo nada que ajustar." : `Existencia corregida: ahora hay ${fmt(nueva)} ${unidad}.` });
    });
  }

  return (
    <div className="mb-3">
      <p className="text-[15px] text-suave">
        Hay ahora <span className="font-semibold tabular-nums text-tinta">{fmt(actual)}</span> {unidad} en la planta.
        {puedeAjustar && !abierto && (
          <button type="button" onClick={() => { setAbierto(true); setMsg(undefined); }} className="enlace ml-2 min-h-10 align-baseline text-[15px] font-medium">
            ¿Contaste otra cantidad?
          </button>
        )}
      </p>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-1 text-[14px] ${msg.ok ? "text-ok-texto" : "text-paro-texto"}`}>{msg.texto}</p>}
      {abierto && (
        <div className="mt-2 space-y-3 rounded-caja border border-borde p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="conteo-fisico" className="mb-1 block text-[13px] text-suave">Conté ({unidad})</label>
              <input id="conteo-fisico" className="campo min-h-10 w-28 text-center tabular-nums" inputMode="decimal" autoFocus value={conteo}
                onChange={(e) => setConteo(e.target.value.replace(/[^\d.,]/g, "").slice(0, 10))} aria-invalid={conteo !== "" && !valido} />
            </div>
            {dif !== null && (
              <p className={`pb-2 text-[15px] font-semibold tabular-nums ${dif === 0 ? "text-suave" : dif > 0 ? "text-ok-texto" : "text-alerta-texto"}`}>
                {dif === 0 ? "Sin diferencia" : `Diferencia: ${dif > 0 ? "+" : ""}${fmt(dif)}`}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="conteo-nota" className="mb-1 block text-[13px] text-suave">Motivo (opcional)</label>
            <input id="conteo-nota" className="campo min-h-10 w-full" maxLength={200} placeholder="Conteo físico al etiquetar" value={nota} onChange={(e) => setNota(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={guardar} disabled={!valido || pend} className="btn-sec min-h-11">{pend ? "Guardando…" : "Guardar conteo"}</button>
            <button type="button" onClick={() => setAbierto(false)} disabled={pend} className="btn-sec min-h-11">Cancelar</button>
            <span className="text-[13px] text-suave">Se corrige la existencia y queda un ajuste en el kardex.</span>
          </div>
        </div>
      )}
    </div>
  );
}

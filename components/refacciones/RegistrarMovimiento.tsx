"use client";

import { useMemo, useState, useTransition } from "react";
import { Desplegable } from "@/components/Desplegable";
import { Aviso } from "@/components/ui";
import { Dialogo } from "./Dialogo";
import { registrarMovimiento } from "@/app/(app)/(general)/refacciones/acciones";
import { LIMITES, TIPOS_REGISTRABLES } from "@/lib/refacciones";

export type MaterialOpcion = { id: string; clave: string; descripcion: string; unidad: string };

/**
 * Acción principal de Refacciones: abre el formulario de movimiento de la planta elegida.
 * Sin planta elegida (vista "Todas") queda deshabilitado y dice por qué.
 */
export function RegistrarMovimiento({ bodega, motivo, materiales, ordenes, equipos }: {
  bodega: { id: string; nombre: string } | null;
  /** Por qué no se puede registrar (sin planta, sin bodega…); null si se puede. */
  motivo: string | null;
  materiales: MaterialOpcion[];
  ordenes: { id: string; folio: string; equipo: string | null }[];
  equipos: { id: string; nombre: string; sap: string | null }[];
}) {
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState("salida");
  const [material, setMaterial] = useState("");
  const [orden, setOrden] = useState("");
  const [equipo, setEquipo] = useState("");
  const [error, setError] = useState<string>();
  const [hecho, setHecho] = useState<string>();
  const [pend, start] = useTransition();

  const unidad = useMemo(() => materiales.find((m) => m.id === material)?.unidad ?? "", [materiales, material]);
  const ayuda = TIPOS_REGISTRABLES.find((t) => t.valor === tipo)?.ayuda;

  function cerrar() { setAbierto(false); setError(undefined); }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bodega) return;
    const f = new FormData(e.currentTarget);
    setError(undefined);
    start(async () => {
      const r = await registrarMovimiento({
        id_bodega: bodega.id, id_material: material, tipo, cantidad: String(f.get("cantidad") ?? ""),
        id_orden: orden, id_equipo: equipo, referencia: String(f.get("referencia") ?? ""), nota: String(f.get("nota") ?? ""),
      });
      if (!r.ok) { setError(r.mensaje); return; }
      setHecho(r.mensaje);
      setMaterial(""); setOrden(""); setEquipo("");
      cerrar();
    });
  }

  return (
    <>
      <button type="button" className="btn-primario min-h-10 px-5 text-[15px]" disabled={!!motivo} title={motivo ?? undefined}
        onClick={() => { setHecho(undefined); setAbierto(true); }}>
        Registrar movimiento
      </button>
      {hecho && <span role="status" className="chip bg-ok-suave text-ok-texto">{hecho}</span>}
      <Dialogo abierto={abierto} alCerrar={cerrar} titulo={`Registrar movimiento${bodega ? ` · ${bodega.nombre}` : ""}`}>
        <form onSubmit={enviar} className="space-y-4">
          <div>
            <label htmlFor="mov-tipo" className="etiqueta">Tipo</label>
            <Desplegable id="mov-tipo" value={tipo} onChange={setTipo}
              opciones={TIPOS_REGISTRABLES.map((t) => ({ valor: t.valor, etiqueta: t.etiqueta, detalle: t.ayuda }))} />
            {ayuda && <p className="mt-1 text-[13px] text-suave">{ayuda}</p>}
          </div>
          <div>
            <label htmlFor="mov-material" className="etiqueta">Material</label>
            <Desplegable id="mov-material" value={material} onChange={setMaterial} required buscar placeholder="Busca por clave o descripción"
              opciones={materiales.map((m) => ({ valor: m.id, etiqueta: m.descripcion, detalle: `${m.clave} · ${m.unidad}` }))} />
          </div>
          <label className="block">
            <span className="etiqueta">Cantidad{unidad ? ` (${unidad})` : ""}{tipo === "ajuste" ? " · con signo: −2 resta, 3 suma" : ""}</span>
            <input name="cantidad" required inputMode="decimal" autoComplete="off" maxLength={14} className="campo tabular-nums" placeholder="0" />
          </label>
          {tipo === "salida" && (
            <>
              <div>
                <label htmlFor="mov-orden" className="etiqueta">Orden (opcional)</label>
                <Desplegable id="mov-orden" value={orden} onChange={setOrden} buscar placeholder="Sin orden"
                  opciones={[{ valor: "", etiqueta: "Sin orden" }, ...ordenes.map((o) => ({ valor: o.id, etiqueta: o.folio, detalle: o.equipo ?? undefined }))]} />
              </div>
              <div>
                <label htmlFor="mov-equipo" className="etiqueta">Equipo (opcional)</label>
                <Desplegable id="mov-equipo" value={equipo} onChange={setEquipo} buscar placeholder="Sin equipo"
                  opciones={[{ valor: "", etiqueta: "Sin equipo" }, ...equipos.map((x) => ({ valor: x.id, etiqueta: x.nombre, detalle: x.sap ? `SAP ${x.sap}` : undefined }))]} />
              </div>
            </>
          )}
          <label className="block">
            <span className="etiqueta">Referencia (vale, pedido o documento de SAP)</span>
            <input name="referencia" maxLength={LIMITES.referencia} autoComplete="off" className="campo font-mono" />
          </label>
          <label className="block">
            <span className="etiqueta">Nota{tipo === "ajuste" ? " (obligatoria: motivo del ajuste)" : " (opcional)"}</span>
            <textarea name="nota" rows={2} maxLength={LIMITES.nota} required={tipo === "ajuste"} className="campo" />
          </label>
          {error && <Aviso tono="paro">{error}</Aviso>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-sec" onClick={cerrar}>Cancelar</button>
            <button className="btn-primario" disabled={pend || !material} aria-busy={pend}>{pend ? "Guardando…" : "Registrar"}</button>
          </div>
        </form>
      </Dialogo>
    </>
  );
}

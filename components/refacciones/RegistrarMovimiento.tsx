"use client";

import { useMemo, useState, useTransition } from "react";
import { Desplegable } from "@/components/Desplegable";
import { Aviso } from "@/components/ui";
import { Dialogo } from "./Dialogo";
import { registrarMovimiento } from "@/app/(app)/almacen/acciones";
import { LIMITES, TIPOS_REGISTRABLES } from "@/lib/refacciones";

export type MaterialOpcion = { id: string; clave: string; descripcion: string; unidad: string };

/**
 * Acción principal de Refacciones: abre el formulario de movimiento de la planta elegida.
 * Sin planta elegida (vista "Todas") queda deshabilitado y dice por qué.
 */
export function RegistrarMovimiento({ bodega, motivo, materiales, ordenes, equipos, tipoFijo, abiertoFuera, alCerrarFuera, materialInicial }: {
  bodega: { id: string; nombre: string } | null;
  /** Por qué no se puede registrar (sin planta, sin bodega…); null si se puede. */
  motivo: string | null;
  materiales: MaterialOpcion[];
  ordenes: { id: string; folio: string; equipo: string | null }[];
  equipos: { id: string; nombre: string; sap: string | null }[];
  /** Transacciones: el tipo ya viene elegido (Entrada, Salida o Devolución) y la ventana la abre una tarjeta de afuera. */
  tipoFijo?: string;
  abiertoFuera?: boolean;
  alCerrarFuera?: () => void;
  /** Llega del QR de la refacción: el material ya viene elegido. */
  materialInicial?: string;
}) {
  const [abiertoPropio, setAbierto] = useState(false);
  const controlado = abiertoFuera !== undefined;
  const abierto = controlado ? abiertoFuera : abiertoPropio;
  const [tipoElegido, setTipo] = useState("salida");
  const tipo = tipoFijo ?? tipoElegido;
  const [material, setMaterial] = useState(materialInicial ?? "");
  const [orden, setOrden] = useState("");
  const [equipo, setEquipo] = useState("");
  const [error, setError] = useState<string>();
  const [hecho, setHecho] = useState<string>();
  const [pend, start] = useTransition();

  const unidad = useMemo(() => materiales.find((m) => m.id === material)?.unidad ?? "", [materiales, material]);
  const ayuda = TIPOS_REGISTRABLES.find((t) => t.valor === tipo)?.ayuda;

  function cerrar() { setAbierto(false); setError(undefined); alCerrarFuera?.(); }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bodega) return;
    const f = new FormData(e.currentTarget);
    setError(undefined);
    start(async () => {
      const r = await registrarMovimiento({
        id_bodega: bodega.id, id_material: material, tipo, cantidad: String(f.get("cantidad") ?? ""),
        id_orden: orden, id_equipo: equipo, referencia: String(f.get("referencia") ?? ""), nota: String(f.get("nota") ?? ""),
        persona: String(f.get("persona") ?? ""),
      });
      if (!r.ok) { setError(r.mensaje); return; }
      setHecho(r.mensaje);
      setMaterial(""); setOrden(""); setEquipo("");
      cerrar();
    });
  }

  const etiquetaTipo = TIPOS_REGISTRABLES.find((t) => t.valor === tipo)?.etiqueta ?? "movimiento";
  // Rótulos de factura, folio y persona según el movimiento (como en la app de almacén original).
  const rotulos = tipo === "entrada" ? { ref: "Factura de ingreso", persona: "Quién recibe" }
    : tipo === "salida" ? { ref: "Folio de salida", persona: "A quién se entregó" }
    : tipo === "devolucion" ? { ref: "Folio de devolución", persona: "Quién devuelve" }
    : { ref: "Referencia (vale, pedido o documento de SAP)", persona: "" };

  return (
    <>
      {!controlado && (
        <>
          <button type="button" className="btn-primario min-h-10 px-5 text-[15px]" disabled={!!motivo} title={motivo ?? undefined}
            onClick={() => { setHecho(undefined); setAbierto(true); }}>
            Registrar movimiento
          </button>
          {hecho && <span role="status" className="chip bg-ok-suave text-ok-texto">{hecho}</span>}
        </>
      )}
      <Dialogo abierto={abierto} alCerrar={cerrar} titulo={tipoFijo ? `${etiquetaTipo}${bodega ? ` · ${bodega.nombre}` : ""}` : `Registrar movimiento${bodega ? ` · ${bodega.nombre}` : ""}`}>
        <form onSubmit={enviar} className="space-y-4">
          {motivo && <Aviso tono="alerta">{motivo}</Aviso>}
          {!tipoFijo && (
            <div>
              <label htmlFor="mov-tipo" className="etiqueta">Tipo</label>
              <Desplegable id="mov-tipo" value={tipo} onChange={setTipo}
                opciones={TIPOS_REGISTRABLES.map((t) => ({ valor: t.valor, etiqueta: t.etiqueta, detalle: t.ayuda }))} />
              {ayuda && <p className="mt-1 text-[13px] text-suave">{ayuda}</p>}
            </div>
          )}
          <div>
            <label htmlFor="mov-material" className="etiqueta">Material</label>
            <Desplegable id="mov-material" value={material} onChange={setMaterial} required buscar placeholder="Busca por clave o descripción"
              opciones={materiales.map((m) => ({ valor: m.id, etiqueta: m.descripcion, detalle: `${m.clave} · ${m.unidad}` }))} />
          </div>
          <label className="block">
            <span className="etiqueta">Cantidad{unidad ? ` (${unidad})` : ""}{tipo === "ajuste" ? " · con signo: −2 resta, 3 suma" : ""}</span>
            <input name="cantidad" required inputMode="decimal" autoComplete="off" maxLength={14} className="campo tabular-nums" placeholder="0" />
          </label>
          {(tipo === "salida" || tipo === "devolucion") && (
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
            <span className="etiqueta">{rotulos.ref}</span>
            <input name="referencia" maxLength={LIMITES.referencia} autoComplete="off" className="campo font-mono" />
          </label>
          {rotulos.persona && (
            <label className="block">
              <span className="etiqueta">{rotulos.persona}</span>
              <input name="persona" maxLength={80} autoComplete="off" className="campo" placeholder="Nombre o área" />
            </label>
          )}
          <label className="block">
            <span className="etiqueta">Nota{tipo === "ajuste" ? " (obligatoria: motivo del ajuste)" : " (opcional)"}</span>
            <textarea name="nota" rows={2} maxLength={LIMITES.nota} required={tipo === "ajuste"} className="campo" />
          </label>
          {error && <Aviso tono="paro">{error}</Aviso>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-sec" onClick={cerrar}>Cancelar</button>
            <button className="btn-primario" disabled={pend || !material || !!motivo} aria-busy={pend}>{pend ? "Guardando…" : tipoFijo ? `Registrar ${etiquetaTipo.toLowerCase()}` : "Registrar"}</button>
          </div>
        </form>
      </Dialogo>
    </>
  );
}

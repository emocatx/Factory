"use client";

import { useState } from "react";
import { TarjetaAccion } from "./TarjetaAccion";
import { IcConteo, IcDevolucion, IcEntrada, IcSalida } from "./Iconos";
import { RegistrarMovimiento, type MaterialOpcion } from "@/components/refacciones/RegistrarMovimiento";

export type TipoTarjeta = "entrada" | "salida" | "devolucion" | "conteo";

/**
 * Entrada, Salida, Devolución y Conteo: cuatro tarjetas que abren el mismo formulario con el tipo ya elegido. Al
 * guardar, la confirmación (con lo que queda) se queda a la vista arriba de las tarjetas.
 */
export function AccionesTransaccion({ bodega, motivo, materiales, ordenes, equipos, inicial, usuario }: {
  bodega: { id: string; nombre: string } | null;
  motivo: string | null;
  materiales: MaterialOpcion[];
  ordenes: { id: string; folio: string; equipo: string | null }[];
  equipos: { id: string; nombre: string; sap: string | null; fabricante: string | null; categoria: string | null }[];
  /** Desde el QR de una refacción: la ventana abre sola con el tipo y el material elegidos. */
  inicial?: { tipo: TipoTarjeta; material: string } | null;
  usuario?: string;
}) {
  const [tipo, setTipo] = useState<TipoTarjeta | null>(inicial?.tipo ?? null);
  const [hecho, setHecho] = useState<string>();
  const abrir = (t: TipoTarjeta) => { setHecho(undefined); setTipo(t); };
  return (
    <>
      {hecho && (
        <p role="status" className="entrar mb-4 rounded-[14px] bg-ok-suave px-4 py-3 text-[15px] font-medium text-ok-texto">{hecho}</p>
      )}
      <section aria-label="Registrar movimiento" className="entrar entrar-2 mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TarjetaAccion tono="ok" icono={<IcEntrada />} titulo="Entrada" texto="Selecciona piezas y captura la factura de ingreso." onClick={() => abrir("entrada")} deshabilitada={!!motivo} />
        <TarjetaAccion tono="paro" icono={<IcSalida />} titulo="Salida" texto="Captura a quién se entregó y el folio de salida." signo="−" onClick={() => abrir("salida")} deshabilitada={!!motivo} />
        <TarjetaAccion tono="azul" icono={<IcDevolucion />} titulo="Devolución" texto="Registra piezas devueltas al almacén con responsable y folio." onClick={() => abrir("devolucion")} deshabilitada={!!motivo} />
        <TarjetaAccion tono="alerta" icono={<IcConteo />} titulo="Conteo" texto="Captura lo contado; la diferencia queda como ajuste." signo="±" onClick={() => abrir("conteo")} deshabilitada={!!motivo} />
      </section>
      {motivo && <p className="mb-4 text-[14px] text-suave">{motivo}</p>}
      {tipo && (
        <RegistrarMovimiento key={tipo} bodega={bodega} motivo={motivo} materiales={materiales} ordenes={ordenes} equipos={equipos}
          tipoFijo={tipo} abiertoFuera={true} alCerrarFuera={() => setTipo(null)} usuario={usuario} alRegistrar={setHecho}
          materialInicial={inicial?.tipo === tipo ? inicial.material : undefined} />
      )}
    </>
  );
}

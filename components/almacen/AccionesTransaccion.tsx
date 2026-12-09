"use client";

import { useState } from "react";
import { TarjetaAccion } from "./TarjetaAccion";
import { IcDevolucion, IcEntrada, IcSalida } from "./Iconos";
import { RegistrarMovimiento, type MaterialOpcion } from "@/components/refacciones/RegistrarMovimiento";

export type TipoTarjeta = "entrada" | "salida" | "devolucion";

/** Entrada, Salida y Devolución: tres tarjetas que abren el mismo formulario con el tipo ya elegido. */
export function AccionesTransaccion({ bodega, motivo, materiales, ordenes, equipos, inicial }: {
  bodega: { id: string; nombre: string } | null;
  motivo: string | null;
  materiales: MaterialOpcion[];
  ordenes: { id: string; folio: string; equipo: string | null }[];
  equipos: { id: string; nombre: string; sap: string | null }[];
  /** Desde el QR de una refacción: la ventana abre sola con el tipo y el material elegidos. */
  inicial?: { tipo: TipoTarjeta; material: string } | null;
}) {
  const [tipo, setTipo] = useState<TipoTarjeta | null>(inicial?.tipo ?? null);
  return (
    <>
      <section aria-label="Registrar movimiento" className="entrar entrar-2 mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <TarjetaAccion tono="ok" icono={<IcEntrada />} titulo="Entrada" texto="Selecciona piezas y captura la factura de ingreso." onClick={() => setTipo("entrada")} deshabilitada={!!motivo} />
        <TarjetaAccion tono="paro" icono={<IcSalida />} titulo="Salida" texto="Captura a quién se entregó y el folio de salida." signo="−" onClick={() => setTipo("salida")} deshabilitada={!!motivo} />
        <TarjetaAccion tono="azul" icono={<IcDevolucion />} titulo="Devolución" texto="Registra piezas devueltas al almacén con responsable y folio." onClick={() => setTipo("devolucion")} deshabilitada={!!motivo} />
      </section>
      {motivo && <p className="mb-4 text-[14px] text-suave">{motivo}</p>}
      {tipo && (
        <RegistrarMovimiento key={tipo} bodega={bodega} motivo={motivo} materiales={materiales} ordenes={ordenes} equipos={equipos}
          tipoFijo={tipo} abiertoFuera={true} alCerrarFuera={() => setTipo(null)}
          materialInicial={inicial?.tipo === tipo ? inicial.material : undefined} />
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialogo } from "@/components/refacciones/Dialogo";
import { MenuDesplegable } from "@/components/MenuDesplegable";
import { ImportarPrograma } from "@/components/importar/ImportarPrograma";
import type { MapeosGuardados } from "@/lib/plantillaFactory";
import type { PlanMantenimiento } from "@/lib/tipos";
import { cargarProgramaAnual, recordarImportacion, simularProgramaAnual, validarEquiposPrograma } from "./acciones";
import { AsignarEquipos, NuevoServicio, type DatosAsignar, type Sugerencia } from "./PanelPlanes";

export type Ventana = "subir" | "crear" | "asignar";
const TITULO: Record<Ventana, string> = {
  subir: "Subir o actualizar plan", crear: "Nuevo servicio", asignar: "Asignar equipos a un servicio",
};
const Abrir = createContext<(v: Ventana) => void>(() => {});

/**
 * Las tres acciones de Planes viven en ventanas: subir el Excel, crear un servicio a mano y asignarle equipos. Envuelve
 * la página para que cualquier botón (menú Opciones, tarjeta «Agregar plan», mensaje de lista vacía) abra la misma.
 */
export function VentanasPlanes({ editar, planear, planes, asignar, mapeos, sugerencia, sinSugerencia, children }: {
  editar: boolean;
  /** Puede subir el programa (administrador y planeador). */
  planear: boolean;
  planes: PlanMantenimiento[];
  asignar: DatosAsignar;
  mapeos: MapeosGuardados;
  sugerencia?: Sugerencia;
  /** A dónde ir al cerrar una sugerencia, para que el mismo enlace la vuelva a abrir. */
  sinSugerencia: string;
  children: React.ReactNode;
}) {
  const [abierta, setAbierta] = useState<Ventana | null>(sugerencia && editar ? "crear" : null);
  const router = useRouter();
  const cerrar = () => {
    setAbierta(null);
    if (sugerencia) router.replace(sinSugerencia, { scroll: false });
  };
  return (
    <Abrir.Provider value={setAbierta}>
      {children}
      {editar && (
        <Dialogo abierto={abierta !== null} alCerrar={cerrar} titulo={abierta ? TITULO[abierta] : ""} ancho={abierta !== "crear"}>
          {abierta === "subir" && planear && (
            <ImportarPrograma almacenes={asignar.almacenes.map((a) => ({ id: a.id_almacen, nombre: a.nombre_almacen }))} mapeos={mapeos}
              cargar={cargarProgramaAnual} simular={simularProgramaAnual} validar={validarEquiposPrograma} recordar={recordarImportacion} />
          )}
          {abierta === "crear" && <NuevoServicio sugerencia={sugerencia} asignar={() => setAbierta("asignar")} />}
          {abierta === "asignar" && <AsignarEquipos planes={planes} {...asignar} />}
        </Dialogo>
      )}
    </Abrir.Provider>
  );
}

/** Botón que abre una de las ventanas, desde cualquier parte de la página. */
export function BotonVentana({ ventana, className, children }: { ventana: Ventana; className?: string; children: React.ReactNode }) {
  const abrir = useContext(Abrir);
  return <button type="button" onClick={() => abrir(ventana)} className={className}>{children}</button>;
}

const FILA = "flex min-h-11 w-full cursor-pointer items-center rounded-[12px] px-3 text-left text-[15px] hover:bg-panel-2";

/** Todo lo que se hace con los planes, en un solo menú. */
export function MenuOpciones({ editar, planear }: { editar: boolean; planear: boolean }) {
  const abrir = useContext(Abrir);
  const accion = (v: Ventana, texto: string) => (
    <button type="button" className={FILA}
      onClick={(e) => { e.currentTarget.closest("details")!.open = false; abrir(v); }}>{texto}</button>
  );
  const descarga = (parte: string, texto: string) => (
    <a href={`/planes/excel?parte=${parte}`} download className={FILA} onClick={(e) => { e.currentTarget.closest("details")!.open = false; }}>{texto}</a>
  );
  return (
    <MenuDesplegable className="group relative">
      <summary className="btn-sec min-h-10 cursor-pointer list-none gap-2 px-4 text-[14px]">
        Opciones
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
          aria-hidden="true" className="transition-transform duration-150 group-open:rotate-180"><path d="M6 9l6 6 6-6" /></svg>
      </summary>
      <div className="absolute left-0 z-40 mt-2 w-72 origin-top-left rounded-[18px] bg-panel p-1.5 shadow-[0_16px_40px_rgb(17_18_20/0.18)] motion-safe:animate-[abrir_150ms_var(--ease-salida)]">
        {editar && (
          <>
            {planear && accion("subir", "Subir o actualizar plan")}
            {accion("crear", "Nuevo servicio a mano")}
            {accion("asignar", "Asignar equipos a un servicio")}
            <div className="mx-3 my-1.5 h-px bg-panel-2" aria-hidden="true" />
          </>
        )}
        {descarga("equipos", "Descargar Excel de equipos")}
        {descarga("inmueble", "Descargar Excel de inmueble")}
        <Link href="/hojas-ruta" className={FILA}>Hojas de ruta</Link>
      </div>
    </MenuDesplegable>
  );
}

import { redirect } from "next/navigation";
import Link from "next/link";
import { obtenerSesion } from "@/lib/sesion";
import { catalogos } from "@/lib/datos";
import { puedeAdministrar } from "@/lib/catalogos";
import { Encabezado } from "@/components/ui";
import { importarEquipos, importarHistorial } from "../acciones";
import { ImportarHistorial } from "@/components/importar/ImportarHistorial";
import { ImportarEquipos } from "@/components/importar/ImportarEquipos";

export const metadata = { title: "Importar equipos" };

/** Cargas de Excel de Equipos en su propia página: la lista diaria ya no las arrastra arriba. */
export default async function ImportarEquiposPagina() {
  const { perfil } = await obtenerSesion();
  if (!puedeAdministrar(perfil.rol)) redirect(`/ordenes`);
  const cat = await catalogos();
  return (
    <>
      <Link href="/equipos" className="enlace mb-2 inline-flex min-h-10 items-center text-[14px]">‹ Equipos</Link>
      <Encabezado titulo="Importar" sub="Carga el listado de equipos o el historial de fallas desde Excel o CSV." />
      <ImportarEquipos almacenes={cat.almacenes.map((a) => a.nombre_almacen)} importar={importarEquipos} />
      <ImportarHistorial
        equipos={cat.equipos.map((e) => ({ id: e.id_equipo, sap: e.sap_id, serie: e.serie, clave: e.clave_id, nombre: e.nombre_equipo, id_almacen: e.id_almacen }))}
        almacenes={cat.almacenes.map((a) => ({ id: a.id_almacen, nombre: a.nombre_almacen }))}
        origenes={cat.origenes.map((o) => ({ id: o.id_origen, nombre: o.nombre }))}
        modos={cat.modos.map((m) => ({ id: m.id_modo, nombre: m.nombre }))}
        importar={importarHistorial}
      />
    </>
  );
}

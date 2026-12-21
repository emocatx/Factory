import "server-only";
import { redirect } from "next/navigation";
import { exigirRol } from "./sesion";
import { catalogos } from "./datos";
import { esUuid } from "./filtros";
import { ROLES_ALMACEN_CONSULTA, puedeMoverAlmacen } from "./catalogos";

export type ParamsAlmacen = { almacen?: string; q?: string; vista?: string; tipo?: string; estado?: string; acceso?: string; material?: string; mov?: string; editar?: string };

/** Lo que toda pantalla del almacén necesita: sesión, plantas visibles, planta elegida (?almacen=) y búsqueda (?q=). */
export async function contextoAlmacen(params: Promise<ParamsAlmacen>, opciones: { requerirPlanta?: boolean } = {}) {
  const { perfil, tenant } = await exigirRol(ROLES_ALMACEN_CONSULTA);
  const f = await params;
  const cat = await catalogos({ equipos: false });
  const plantas = cat.almacenes.map((a) => ({ id: a.id_almacen, nombre: a.nombre_almacen }));
  // Con una sola planta visible (p. ej. el almacenista de una planta) se elige sola.
  const almacen = esUuid(f.almacen) && plantas.some((p) => p.id === f.almacen) ? f.almacen : plantas.length === 1 ? plantas[0].id : "";
  // Pidió una planta que no le corresponde: no se muestra nada de ella.
  const sinAcceso = esUuid(f.almacen) && !plantas.some((p) => p.id === f.almacen) || f.acceso === "no";
  if (opciones.requerirPlanta) {
    if (sinAcceso) redirect("/almacen?acceso=no");
    if (!almacen) redirect("/almacen");
  }
  const q = (f.q ?? "").trim().slice(0, 80);
  return { perfil, tenant, plantas, almacen, sinAcceso, q, f, editable: puedeMoverAlmacen(perfil.rol), nombrePlanta: plantas.find((p) => p.id === almacen)?.nombre };
}

/** ¿La búsqueda (?q=) coincide con la clave o la descripción? */
export const coincideBusqueda = (q: string) => {
  const t = q.toLowerCase();
  return (m: { clave: string; descripcion: string }) => !t || (m.clave + " " + m.descripcion).toLowerCase().includes(t);
};

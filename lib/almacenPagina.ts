import "server-only";
import { exigirRol } from "./sesion";
import { catalogos } from "./datos";
import { esUuid } from "./filtros";
import { ROLES_ALMACEN, puedeMoverAlmacen } from "./catalogos";

export type ParamsAlmacen = { almacen?: string; q?: string; vista?: string; tipo?: string; estado?: string };

/** Lo que toda pantalla del almacén necesita: sesión, plantas visibles, planta elegida (?almacen=) y búsqueda (?q=). */
export async function contextoAlmacen(params: Promise<ParamsAlmacen>) {
  const { perfil, tenant } = await exigirRol(ROLES_ALMACEN);
  const f = await params;
  const cat = await catalogos({ equipos: false });
  const plantas = cat.almacenes.map((a) => ({ id: a.id_almacen, nombre: a.nombre_almacen }));
  // Con una sola planta visible (p. ej. el almacenista de una planta) se elige sola.
  const almacen = esUuid(f.almacen) && plantas.some((p) => p.id === f.almacen) ? f.almacen : plantas.length === 1 ? plantas[0].id : "";
  const q = (f.q ?? "").trim().slice(0, 80);
  return { perfil, tenant, plantas, almacen, q, f, editable: puedeMoverAlmacen(perfil.rol), nombrePlanta: plantas.find((p) => p.id === almacen)?.nombre };
}

/** ¿La búsqueda (?q=) coincide con la clave o la descripción? */
export const coincideBusqueda = (q: string) => {
  const t = q.toLowerCase();
  return (m: { clave: string; descripcion: string }) => !t || (m.clave + " " + m.descripcion).toLowerCase().includes(t);
};

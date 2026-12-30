import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { SOLO_EQUIPOS } from "./inmueble";
import type { Almacen, AreaFalla, Equipo, Linea, Modo, Origen, Perfil, Persona } from "./tipos";

/** Error de una consulta de Supabase (PostgREST): mensaje y código de Postgres o de PostgREST. */
export type ErrorConsulta = { message: string; code?: string };

/**
 * Supabase entrega como máximo 1000 filas por consulta: junta todas las páginas.
 * Si una página falla devuelve lo que alcanzó a juntar y el error: quien decide con la lista completa
 * (cruces, altas) debe revisar `error` antes de usar `data`.
 */
export async function todasLasPaginas<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: ErrorConsulta | null }>,
  tam = 1000,
): Promise<{ data: T[]; error: ErrorConsulta | null }> {
  const todo: T[] = [];
  for (let desde = 0; desde < 100_000; desde += tam) {
    const { data, error } = await consulta(desde, desde + tam - 1);
    if (error) return { data: todo, error };
    if (!data) break;
    todo.push(...(data as T[]));
    if (data.length < tam) break;
  }
  return { data: todo, error: null };
}

/**
 * Catálogos que casi todas las pantallas necesitan.
 * `equipos: false` omite la lista de equipos (cientos de filas) en pantallas que no la usan.
 */
export const catalogos = ({ equipos = true }: { equipos?: boolean } = {}) => catalogosDe(equipos);

// Una sola lectura por petición: el layout, la barra lateral y la página piden los mismos catálogos.
const catalogosDe = cache(async (equipos: boolean) => {
  const supabase = await createClient();
  const [a, l, e, o, m, ar] = await Promise.all([
    supabase.from("almacenes").select("id_almacen, nombre_almacen, activo").eq("activo", true).order("nombre_almacen"),
    Promise.resolve({ data: [] as Linea[] }),
    !equipos ? Promise.resolve({ data: [] as Equipo[] }) : todasLasPaginas<Equipo>((desde, hasta) =>
      supabase
        .from("equipos")
        .select("id_equipo, id_almacen, id_linea, sap_id, serie, clave_id, nombre_equipo, categoria, estatus, propiedad, codigo_qr")
        .neq("estatus", "baja")
        .or(SOLO_EQUIPOS)
        .order("nombre_equipo")
        .order("id_equipo")
        .range(desde, hasta)),
    supabase.from("origenes_falla").select("id_origen, nombre, orden, activo").eq("activo", true).order("orden"),
    supabase.from("modos_falla").select("id_modo, nombre, orden, activo").eq("activo", true).order("orden"),
    // Si la tabla aún no existe, la consulta falla sin romper nada y la lista queda vacía.
    supabase.from("areas_falla").select("id_area, nombre, orden, activo").eq("activo", true).order("orden").order("nombre"),
  ]);
  const origenes = (o.data ?? []) as Origen[];
  const modos = (m.data ?? []) as Modo[];
  const areas = (ar.data ?? []) as AreaFalla[];
  return {
    areas,
    almacenes: (a.data ?? []) as Almacen[],
    lineas: (l.data ?? []) as Linea[],
    equipos: (e.data ?? []) as Equipo[],
    origenes,
    modos,
  };
});

/**
 * Personas que pueden atender órdenes (para asignar); la RLS limita a las de la empresa.
 * Cada una trae sus plantas asignadas (`almacenes`) y si trabaja en todas (`todos`: administradores, gerentes o con
 * «todos los almacenes»), para ofrecer en cada orden solo a las de su planta.
 */
export async function tecnicos() {
  const supabase = await createClient();
  const hoy = new Date().toISOString().slice(0, 10);
  const [p, a] = await Promise.all([
    supabase.from("usuarios_perfiles").select("id, tenant_id, nombre, correo, rol, activo, todos_almacenes")
      .in("rol", ["admin", "supervisor", "tecnico"]).eq("activo", true).order("nombre"),
    supabase.from("usuarios_almacenes").select("usuario_id, almacen_id").or(`vigente_hasta.is.null,vigente_hasta.gte.${hoy}`),
  ]);
  const plantas = new Map<string, string[]>();
  for (const r of (a.data ?? []) as { usuario_id: string; almacen_id: string }[]) plantas.set(r.usuario_id, [...(plantas.get(r.usuario_id) ?? []), r.almacen_id]);
  return ((p.data ?? []) as (Perfil & { todos_almacenes?: boolean })[]).map((x): Perfil & Persona => ({
    ...x, almacenes: plantas.get(x.id) ?? [], todos: x.rol === "admin" || !!x.todos_almacenes,
  }));
}

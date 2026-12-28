import "server-only";
import { createClient } from "./supabase/server";
import { todasLasPaginas, type ErrorConsulta } from "./datos";
import { esUuid } from "./filtros";
import { hoyMx } from "./planes";
import { filtroParte, type ParteDelPlan } from "./inmueble";
import {
  COLUMNAS_LISTA, COLUMNAS_SEMANA, ESTATUS_ABIERTOS, rangoSemana, semanaDe,
  type EstatusPrograma, type FilaLista, type FilaResumenPlanes, type ResumenPrograma, type ServicioSemana, type Situacion,
} from "./programa";
import type { Rol } from "./tipos";

const COLUMNAS = COLUMNAS_LISTA.join(", ");

/** responsable: id de la persona o "sin" (sin asignar). */
export type FiltrosPrograma = { almacen?: string; responsable?: string; estatus?: EstatusPrograma[]; parte?: ParteDelPlan };

/** Por qué no llegaron los datos: falta aplicar la migración del programa, o la consulta falló. */
export type FallaPrograma = "migracion" | "consulta";

/**
 * La tabla, la vista o la función no existen todavía (migración sin aplicar): PostgREST responde PGRST205 (tabla o
 * vista) o PGRST202 (función); Postgres, 42P01 / 42883.
 */
export const faltaMigracion = (e: ErrorConsulta | null | undefined) =>
  !!e && ["PGRST205", "PGRST202", "42P01", "42883"].includes(e.code ?? "");

const falla = (e: ErrorConsulta | null): FallaPrograma | null => (!e ? null : faltaMigracion(e) ? "migracion" : "consulta");

/** Filtros comunes de la lista (almacén, responsable con "sin" = sin asignar, y parte del plan). */
function filtrar<Q extends { eq(c: string, v: string): Q; is(c: string, v: null): Q; or(f: string): Q }>(q: Q, filtros: FiltrosPrograma): Q {
  if (esUuid(filtros.almacen)) q = q.eq("id_almacen", filtros.almacen);
  if (filtros.responsable === "sin") q = q.is("id_responsable", null);
  else if (esUuid(filtros.responsable)) q = q.eq("id_responsable", filtros.responsable);
  const parte = filtroParte(filtros.parte ?? "");
  if (parte) q = q.or(parte);
  return q;
}

/**
 * Servicios de una semana ISO (lunes a domingo) de la empresa, con la RLS de quien consulta (sus almacenes).
 * Filtra por fecha programada (la de hoy, ya reprogramada). Semana inválida → sin filas.
 */
export async function programaSemana(anio: number, semana: number, filtros: FiltrosPrograma = {}) {
  const rango = rangoSemana(anio, semana);
  if (!rango) return { desde: null, hasta: null, filas: [] as FilaLista[], error: null };
  const supabase = await createClient();
  const { data, error } = await todasLasPaginas<FilaLista>((desde, hasta) => {
    let q = filtrar(
      supabase.from("v_programa").select(COLUMNAS).gte("fecha_programada", rango.desde).lte("fecha_programada", rango.hasta),
      filtros,
    );
    if (filtros.estatus?.length) q = q.in("estatus", filtros.estatus);
    return q.order("fecha_programada").order("nombre_almacen").order("nombre_equipo").order("id").range(desde, hasta);
  });
  return { ...rango, filas: error ? [] : data, error: falla(error) };
}

/**
 * Vencidos: abiertos con fecha programada de una semana anterior a la actual, de cualquier año (los mismos que
 * cuenta resumen_programa). Los más viejos primero; `total` es cuántos hay aunque la lista se corte en `limite`.
 */
export async function programaVencidos(filtros: Omit<FiltrosPrograma, "estatus"> = {}, limite = 200) {
  const tope = Math.min(Math.max(Math.trunc(limite) || 1, 1), 1000);
  const hoy = semanaDe(hoyMx());
  const lunes = rangoSemana(hoy.anio, hoy.semana)!.desde;
  const { data, error, count } = await filtrar(
    (await createClient()).from("v_programa").select(COLUMNAS, { count: "exact" })
      .in("estatus", [...ESTATUS_ABIERTOS]).lt("fecha_programada", lunes),
    filtros,
  ).order("fecha_programada").order("nombre_almacen").order("nombre_equipo").order("id").limit(tope);
  if (error) return { filas: [] as FilaLista[], total: 0, error: falla(error) };
  return { filas: (data ?? []) as unknown as FilaLista[], total: count ?? 0, error: null };
}

/**
 * Métricas del programa entre dos fechas (por la fecha del programa) y avance de la semana y el mes actuales:
 * programados a la fecha, completados, a tiempo, vencidos (de cualquier año), reprogramados y no realizados, en
 * total, por almacén y por responsable. Los porcentajes salen con cumplimiento() / porcentaje() de lib/programa.ts.
 */
export async function resumenPrograma(
  desde: string, hasta: string, filtros: Omit<FiltrosPrograma, "estatus"> = {},
): Promise<{ resumen: ResumenPrograma | null; error: FallaPrograma | null }> {
  const { data, error } = await (await createClient()).rpc("resumen_programa", {
    p_desde: desde, p_hasta: hasta,
    p_almacen: esUuid(filtros.almacen) ? filtros.almacen : null,
    p_responsable: esUuid(filtros.responsable) ? filtros.responsable : null,
  });
  if (error) return { resumen: null, error: falla(error) };
  if (!data) return { resumen: null, error: "consulta" };
  return { resumen: data as ResumenPrograma, error: null };
}

/** Conteos de los planes por año (resumen_planes), de toda la empresa o de una planta. */
export async function resumenPlanes(almacen = ""): Promise<{ filas: FilaResumenPlanes[]; error: FallaPrograma | null }> {
  const { data, error } = await (await createClient()).rpc("resumen_planes", { p_almacen: esUuid(almacen) ? almacen : null });
  return { filas: error ? [] : ((data ?? []) as FilaResumenPlanes[]), error: falla(error) };
}

/**
 * Servicios de un año en una situación (lo que se abre al tocar el resumen): los más viejos primero, por la fecha del
 * programa. `total` es cuántos hay aunque la lista se corte en `limite`.
 */
export async function programaSituacion(
  f: { anio: number; situacion: Situacion | ""; almacen?: string; parte?: ParteDelPlan; proveedor?: boolean }, limite = 200,
) {
  let q = filtrar(
    (await createClient()).from("v_programa").select(COLUMNAS, { count: "exact" })
      .gte("fecha_plan", `${f.anio}-01-01`).lte("fecha_plan", `${f.anio}-12-31`),
    { almacen: f.almacen, parte: f.parte },
  );
  if (f.situacion) q = q.eq("situacion", f.situacion);
  if (f.proveedor !== undefined) q = q.eq("proveedor", f.proveedor);
  const { data, error, count } = await q.order("fecha_programada").order("nombre_almacen").order("nombre_equipo").order("id").limit(limite);
  if (error) return { filas: [] as FilaLista[], total: 0, error: falla(error) };
  return { filas: (data ?? []) as unknown as FilaLista[], total: count ?? 0, error: null };
}

type FiltrosSemana = Pick<FiltrosPrograma, "almacen" | "parte" | "estatus"> & { proveedor?: boolean };

/** Servicios de una semana ISO con lo necesario para saber qué hoja de ruta lleva cada equipo. */
export async function serviciosSemana({ anio, semana }: { anio: number; semana: number }, filtros: FiltrosSemana = {}) {
  const rango = rangoSemana(anio, semana)!;
  const supabase = await createClient();
  const { data, error } = await todasLasPaginas<ServicioSemana>((desde, hasta) => {
    let q = filtrar(
      supabase.from("v_programa").select(COLUMNAS_SEMANA.join(", ")).gte("fecha_programada", rango.desde).lte("fecha_programada", rango.hasta),
      { almacen: filtros.almacen, parte: filtros.parte },
    );
    if (filtros.estatus?.length) q = q.in("estatus", filtros.estatus);
    if (filtros.proveedor !== undefined) q = q.eq("proveedor", filtros.proveedor);
    return q.order("fecha_programada").order("nombre_almacen").order("nombre_equipo").order("id").range(desde, hasta);
  });
  return { filas: error ? [] : data, error: falla(error) };
}

/** Semana del primer servicio abierto a partir de una fecha; null si ya no hay. */
export async function siguienteSemana(desde: string, filtros: Omit<FiltrosSemana, "estatus"> = {}) {
  let q = filtrar(
    (await createClient()).from("v_programa").select(["fecha_programada"].join()).gte("fecha_programada", desde).in("estatus", [...ESTATUS_ABIERTOS]),
    { almacen: filtros.almacen, parte: filtros.parte },
  );
  if (filtros.proveedor !== undefined) q = q.eq("proveedor", filtros.proveedor);
  const { data } = await q.order("fecha_programada").limit(1);
  const primera = (data as unknown as { fecha_programada: string }[] | null)?.[0];
  return primera ? semanaDe(primera.fecha_programada) : null;
}

/** A quién se le puede asignar un servicio: técnicos y supervisores activos de la empresa (RLS). */
export async function responsablesPrograma() {
  const { data } = await (await createClient())
    .from("usuarios_perfiles")
    .select("id, nombre, rol")
    .in("rol", ["tecnico", "supervisor"])
    .eq("activo", true)
    .order("nombre");
  return (data ?? []) as { id: string; nombre: string; rol: Extract<Rol, "tecnico" | "supervisor"> }[];
}

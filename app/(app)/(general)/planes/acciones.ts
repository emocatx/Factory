"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { leerFecha } from "@/lib/historial";
import { hoyMx, TIPOS_PLAN } from "@/lib/planes";
import type { TipoPlan } from "@/lib/tipos";
import { ALMACENES_ELEGIDOS, type Campo, type MapeosGuardados } from "@/lib/plantillaFactory";
import { OMITIR, type Carga } from "@/lib/planAnual";
import { esUuid } from "@/lib/filtros";
import { todasLasPaginas } from "@/lib/datos";
import { validarEquipos, type EquipoFactory, type Validacion } from "@/lib/validarEquipos";

type Resultado = { ok: boolean; mensaje: string; detalle?: string[] };
const EDITORES = ["admin", "supervisor", "coordinador", "planeador"] as const;
/** "2026-10-01" o "01/10/2026" → "2026-10-01"; vacío → null; inválida → undefined. */
const fecha = (v: string | undefined) => (v?.trim() ? leerFecha(v, "dmy")?.slice(0, 10) : null);

function traducir(m: string) {
  if (m.includes("planes_nombre_unq")) return "Ya existe un plan con ese nombre.";
  if (m.includes("row-level security")) return "No tienes permiso para editar planes.";
  if (m.includes("planes_frecuencia")) return "Solo los planes de proveedor pueden ir sin frecuencia.";
  if (m.includes("equipos_clave_unq")) return "dos activos quedarían con la misma clave interna.";
  if (m.includes("equipos_sap_unq")) return "dos activos quedarían con el mismo número SAP.";
  if (m.includes("programa_mantenimiento") && m.includes("does not exist")) return "falta aplicar la migración del programa de mantenimiento.";
  if (m.includes("invalid input syntax for type date")) return "una fecha programada no es válida.";
  return m;
}

const esTipo = (t: string): t is TipoPlan => TIPOS_PLAN.some((x) => x.valor === t);

export async function crearPlan(d: { nombre: string; tipo: string; cada_dias: number | null; tareas: string }): Promise<Resultado> {
  await exigirRol([...EDITORES]);
  if (d.nombre.trim().length < 2) return { ok: false, mensaje: "Escribe el nombre del servicio." };
  const tipo = esTipo(d.tipo) ? d.tipo : "preventivo";
  if (d.cada_dias === null ? tipo !== "proveedor" : !Number.isInteger(d.cada_dias) || d.cada_dias < 1)
    return { ok: false, mensaje: "La frecuencia debe ser un número de días mayor a 0." };
  const { error } = await (await createClient()).from("planes_mantenimiento")
    .insert({ nombre: d.nombre.trim(), tipo, cada_dias: d.cada_dias, tareas: d.tareas.trim() || null });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath(`/planes`);
  return { ok: true, mensaje: `Plan "${d.nombre.trim()}" creado.` };
}

/** Asigna el plan a los equipos elegidos. Sin fecha, conserva el último servicio de los que ya lo tenían. */
export async function asignarPlan(idPlan: string, equipos: string[], ultimo: string): Promise<Resultado> {
  await exigirRol([...EDITORES]);
  if (!esUuid(idPlan) || !equipos.length || !equipos.every((e) => esUuid(e))) return { ok: false, mensaje: "Elige un plan y al menos un equipo." };
  const f = fecha(ultimo);
  if (f === undefined) return { ok: false, mensaje: "La fecha del último servicio no es válida." };
  const filas = equipos.map((id_equipo) => ({ id_plan: idPlan, id_equipo, ...(f ? { ultimo_servicio: f } : {}) }));
  const { error } = await (await createClient()).from("plan_equipos")
    .upsert(filas, { onConflict: "id_plan,id_equipo", ignoreDuplicates: !f });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath(`/planes`);
  return { ok: true, mensaje: `Plan asignado a ${equipos.length} equipo${equipos.length === 1 ? "" : "s"}.` };
}

/** Registra el servicio como hecho (último servicio = la fecha dada u hoy): el siguiente se recorre solo. */
export async function marcarHecho(ids: string[], fechaHecho?: string): Promise<Resultado> {
  await exigirRol([...EDITORES]);
  if (!ids.length || !ids.every((x) => esUuid(x))) return { ok: false, mensaje: "Nada que marcar." };
  const f = fechaHecho ? fecha(fechaHecho) : hoyMx();
  if (!f) return { ok: false, mensaje: "La fecha no es válida." };
  const { error } = await (await createClient()).from("plan_equipos").update({ ultimo_servicio: f }).in("id", ids);
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath(`/planes`);
  return { ok: true, mensaje: `${ids.length} servicio${ids.length === 1 ? "" : "s"} marcado${ids.length === 1 ? "" : "s"} como hecho${ids.length === 1 ? "" : "s"}.` };
}

export async function quitarPlan(idPlan: string, equipos: string[]): Promise<Resultado> {
  await exigirRol([...EDITORES]);
  if (!esUuid(idPlan) || !equipos.length || !equipos.every((e) => esUuid(e))) return { ok: false, mensaje: "Elige un plan y al menos un equipo." };
  const { error } = await (await createClient()).from("plan_equipos").delete().eq("id_plan", idPlan).in("id_equipo", equipos);
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath(`/planes`);
  return { ok: true, mensaje: `Plan quitado de ${equipos.length} equipo${equipos.length === 1 ? "" : "s"}.` };
}

export type ResumenCarga = {
  equipos_nuevos: number; equipos_actualizados: number;
  planes_nuevos: number; asignaciones_nuevas: number; fichas: number;
  /** Fechas del calendario guardadas en el programa (programa_mantenimiento). */
  programadas_nuevas: number;
  /** Al actualizar un plan ya cargado (private.actualizar_pendientes). Faltan si el archivo no trae fechas. */
  movidas?: number; quitadas?: number; movidas_con_responsable?: number; quitadas_con_responsable?: number;
  planes_cambiados?: number; asignaciones_quitadas?: number; equipos_ausentes?: number;
  cerradas_intactas?: number; vencidas_intactas?: number;
};
/** Un servicio pendiente que se mueve (ahora = fecha nueva) o se quita (ahora = null). */
export type CambioPrograma = { equipo: string; plan: string; antes: string; ahora: string | null };

/**
 * Carga el programa anual ya revisado en la vista previa (ver lib/planAnual.ts → armarCarga): equipos con su
 * categoría, planes, asignaciones desde la fecha del programa y fichas de almacén, todo en una transacción.
 * Volver a cargar el mismo archivo no duplica nada; con modo "actualizar", lo pendiente queda como el archivo y lo ya
 * hecho no se toca. Solo el administrador y el planeador.
 */
export async function cargarProgramaAnual(carga: Carga): Promise<Resultado & { resumen?: ResumenCarga }> {
  await exigirRol(["admin", "planeador"]);
  if (!Array.isArray(carga?.activos) || !carga.activos.length) return { ok: false, mensaje: "La carga no trae activos." };
  const { data, error } = await (await createClient()).rpc("cargar_programa_anual", { p_datos: carga });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath(`/planes`);
  revalidatePath(`/equipos`);
  const r = data as ResumenCarga;
  return {
    ok: true, resumen: r,
    mensaje: `Programa cargado: ${r.equipos_nuevos} equipos nuevos, ${r.equipos_actualizados} actualizados, ${r.planes_nuevos} planes nuevos, ${r.asignaciones_nuevas} asignaciones y ${r.programadas_nuevas ?? 0} fechas programadas.${r.movidas || r.quitadas ? ` De lo pendiente, ${r.movidas ?? 0} servicios cambiaron de fecha y ${r.quitadas ?? 0} se quitaron.` : ""}`,
  };
}

export type CambioEquipo = {
  sap: string | null; clave: string | null; nombre_antes: string; nombre: string;
  cat_antes: string | null; cat: string | null; alm_antes: string | null; alm: string | null;
};
export type Simulacion = ResumenCarga & {
  existentes_antes: number; cambios_total: number; cambios: CambioEquipo[];
  cambios_por: { nombre: number; categoria: number; almacen: number };
  agenda: { vencidos: number; proximos_30: number; despues: number };
  /** Cómo queda el programa después de la carga: total, primera y última fecha, fechas por mes ("2026-02"). */
  programa: { total: number; desde: string | null; hasta: string | null; por_mes: Record<string, number> };
  /** Hasta 300 servicios que se mueven o se quitan; primero los que se quitan. */
  cambios_programa?: CambioPrograma[];
};

/** Corre la carga completa en la base y la deshace: dice qué va a pasar sin guardar nada. */
export async function simularProgramaAnual(carga: Carga): Promise<Resultado & { simulacion?: Simulacion }> {
  await exigirRol(["admin", "planeador"]);
  if (!Array.isArray(carga?.activos) || !carga.activos.length) return { ok: false, mensaje: "La carga no trae activos." };
  const { data, error } = await (await createClient()).rpc("simular_programa_anual", { p_datos: carga });
  if (error) return { ok: false, mensaje: `La carga fallaría: ${traducir(error.message)}` };
  return { ok: true, mensaje: "Simulación lista.", simulacion: data as Simulacion };
}

/**
 * Valida los equipos del programa contra los que ya están en Factory (ver lib/validarEquipos.ts): cuáles coinciden,
 * cuáles cambian, cuáles son nuevos o parecen repetidos y cuáles de Factory no vienen en el archivo. Solo lee.
 */
export async function validarEquiposPrograma(activos: Carga["activos"]): Promise<Resultado & { validacion?: Validacion }> {
  await exigirRol(["admin", "planeador"]);
  if (!Array.isArray(activos) || !activos.length || activos.length > 20000) return { ok: false, mensaje: "La carga no trae activos." };
  if (activos.some((a) => !esUuid(a?.alm) || typeof a.nombre !== "string" || !Number.isInteger(a.i))) return { ok: false, mensaje: "La carga no tiene el formato esperado." };
  const supabase = await createClient();
  const { data, error } = await todasLasPaginas<{ id_equipo: string; id_almacen: string | null; sap_id: string | null; clave_id: string | null; nombre_equipo: string; categoria: string | null; estatus: string }>(
    (desde, hasta) => supabase.from("equipos").select("id_equipo, id_almacen, sap_id, clave_id, nombre_equipo, categoria, estatus").order("id_equipo").range(desde, hasta));
  if (error) return { ok: false, mensaje: `No se pudieron leer los equipos de Factory: ${traducir(error.message)}` };
  // historial: órdenes de Mantto por equipo
  const ordenes = await todasLasPaginas<{ id_equipo: string | null }>(
    (desde, hasta) => supabase.from("ordenes_mantenimiento").select("id_equipo").order("id_orden").range(desde, hasta));
  if (ordenes.error) return { ok: false, mensaje: `No se pudo leer el historial de órdenes: ${traducir(ordenes.error.message)}` };
  const porEquipo = new Map<string, number>();
  for (const o of ordenes.data) if (o.id_equipo) porEquipo.set(o.id_equipo, (porEquipo.get(o.id_equipo) ?? 0) + 1);
  const existentes: EquipoFactory[] = data.map((e) => ({
    id: e.id_equipo, alm: e.id_almacen, sap: e.sap_id, clave: e.clave_id, nombre: e.nombre_equipo, cat: e.categoria, estatus: e.estatus,
    ordenes: porEquipo.get(e.id_equipo) ?? 0,
  }));
  return { ok: true, mensaje: "Validación lista.", validacion: validarEquipos(activos, existentes) };
}

/**
 * Recuerda lo que la persona ya decidió en una importación, para la empresa: cómo se unen las columnas de ese
 * formato de Excel a la plantilla Factory (si era una tabla) y a qué almacén de Factory va cada almacén del archivo.
 * La próxima vez ya no se pregunta.
 */
export async function recordarImportacion(firma: string | null, mapeo: Partial<Record<Campo, string>> | null, almacenes: Record<string, string>): Promise<Resultado> {
  const { perfil } = await exigirRol(["admin", "planeador"]);
  // Los formatos recordados son de la empresa y solo el administrador los guarda; el planeador importa sin guardarlos.
  if (perfil.rol !== "admin") return { ok: true, mensaje: "Importación lista." };
  const columnas = Object.fromEntries(Object.entries(mapeo ?? {}).filter(([k, v]) => /^[a-zA-Z]{2,20}$/.test(k) && typeof v === "string" && v.length <= 80));
  const elegidos = Object.fromEntries(Object.entries(almacenes ?? {}).filter(([k, v]) => k.length <= 60 && (esUuid(v) || v === OMITIR)));
  if (firma && firma.length > 1500) return { ok: false, mensaje: "Formato inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("tenants").select("id, mapeos_importacion").single();
  if (error || !data) return { ok: false, mensaje: "No se pudo leer la configuración de la empresa." };
  const actual = (data.mapeos_importacion ?? {}) as MapeosGuardados;
  // los 20 formatos más recientes bastan; el más viejo se olvida
  const formatos = Object.entries(actual).filter(([k]) => k !== ALMACENES_ELEGIDOS && k !== firma).slice(firma ? -19 : -20);
  if (firma && Object.keys(columnas).length) formatos.push([firma, columnas]);
  const recordados = Object.entries({ ...actual[ALMACENES_ELEGIDOS], ...elegidos }).slice(-400);
  const { error: e2 } = await supabase.from("tenants")
    .update({ mapeos_importacion: Object.fromEntries([...formatos, [ALMACENES_ELEGIDOS, Object.fromEntries(recordados)]]) }).eq("id", data.id);
  return e2 ? { ok: false, mensaje: traducir(e2.message) } : { ok: true, mensaje: "Guardado para las próximas importaciones." };
}

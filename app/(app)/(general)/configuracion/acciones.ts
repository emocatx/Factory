"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { esPilar, PILARES } from "@/lib/catalogos";
import { esUuid } from "@/lib/filtros";
import { enteroFicha } from "@/lib/planAnual";
import { andenesQueOperan, compactarDistribucion } from "@/lib/distribucion";

function volver(msg: string, error = false, ancla = ""): never {
  revalidatePath("/", "layout");
  redirect(`/configuracion?${error ? "error" : "ok"}=${encodeURIComponent(msg)}${ancla ? `#${ancla}` : ""}`);
}
const traducir = (m: string) =>
  m.includes("duplicate key") ? "Ya existe un registro con ese nombre." :
  m.includes("row-level security") ? "No tienes permiso para esta acción." :
  m.includes("foreign key") ? "Está en uso; desactívalo en lugar de borrarlo." : m;

export async function crearAlmacen(form: FormData) {
  await exigirRol(["admin"]);
  const nombre = String(form.get("nombre") ?? "").trim();
  if (!nombre) volver("Escribe el nombre del almacén", true, "almacenes");
  const { error } = await (await createClient()).from("almacenes").insert({ nombre_almacen: nombre });
  volver(error ? traducir(error.message) : `Almacén ${nombre} creado`, !!error, "almacenes");
}

export async function crearLinea(form: FormData) {
  await exigirRol(["admin"]);
  const nombre = String(form.get("nombre") ?? "").trim();
  if (!nombre) volver("Escribe el nombre de la línea", true, "lineas");
  const { error } = await (await createClient()).from("lineas_dorsales").insert({ nombre_linea: nombre });
  volver(error ? traducir(error.message) : `Línea ${nombre} creada`, !!error, "lineas");
}

export async function crearOrigen(form: FormData) {
  await exigirRol(["admin"]);
  const nombre = String(form.get("nombre") ?? "").trim();
  const pilares = form.getAll("pilares").map(String).filter(esPilar);
  if (!nombre) volver("Escribe el nombre de la causa", true, "origenes");
  const { error } = await (await createClient()).from("origenes_falla").insert({ nombre, pilares: pilares.length >= PILARES.length || pilares.length === 0 ? null : pilares, orden: 100 });
  volver(error ? traducir(error.message) : `Causa "${nombre}" agregada`, !!error, "origenes");
}

export async function crearModo(form: FormData) {
  await exigirRol(["admin"]);
  const nombre = String(form.get("nombre") ?? "").trim();
  const pilares = form.getAll("pilares").map(String).filter(esPilar);
  if (!nombre) volver("Escribe el nombre del componente o modo de falla", true, "modos");
  const { error } = await (await createClient()).from("modos_falla").insert({ nombre, pilares: pilares.length >= PILARES.length || pilares.length === 0 ? null : pilares, orden: 100 });
  volver(error ? traducir(error.message) : `Componente "${nombre}" agregado`, !!error, "modos");
}

export async function alternarActivo(form: FormData) {
  await exigirRol(["admin"]);
  const tabla = String(form.get("tabla"));
  const id = String(form.get("id"));
  const activo = form.get("activo") === "1";
  const supabase = await createClient();
  const r =
    tabla === "almacenes" ? await supabase.from("almacenes").update({ activo: !activo }).eq("id_almacen", id) :
    tabla === "lineas" ? await supabase.from("lineas_dorsales").update({ activo: !activo }).eq("id_linea", id) :
    tabla === "modos" ? await supabase.from("modos_falla").update({ activo: !activo }).eq("id_modo", id) :
    await supabase.from("origenes_falla").update({ activo: !activo }).eq("id_origen", id);
  volver(r.error ? traducir(r.error.message) : activo ? "Desactivado" : "Activado", !!r.error, tabla);
}

export async function guardarMetas(form: FormData) {
  const { tenant } = await exigirRol(["admin"]);
  const num = (k: string) => {
    const v = String(form.get(k) ?? "").trim();
    return v === "" ? null : Number(v);
  };
  const mttr = num("meta_mttr_horas");
  const disp = num("meta_disponibilidad_pct");
  const mtbf = num("meta_mtbf_horas");
  const pilares = form.getAll("pilares_activos").map(String).filter(esPilar);
  if (mttr === null || mttr <= 0 || disp === null || disp <= 0 || disp > 100) volver("Revisa las metas: MTTR mayor a 0 y disponibilidad entre 0 y 100", true, "metas");
  if (!pilares.length) volver("Deja al menos un pilar activo", true, "metas");
  const { error } = await (await createClient()).from("tenants")
    .update({ meta_mttr_horas: mttr, meta_disponibilidad_pct: disp, meta_mtbf_horas: mtbf, pilares_activos: pilares })
    .eq("id", tenant.id);
  volver(error ? traducir(error.message) : "Metas y pilares guardados", !!error, "metas");
}

/** Alta masiva de almacenes. Omite los que ya existen (sin distinguir mayúsculas ni espacios). */
export async function importarAlmacenes(filas: Record<string, string>[]): Promise<{ ok: boolean; mensaje: string; detalle?: string[] }> {
  await exigirRol(["admin"]);
  const supabase = await createClient();
  const { data } = await supabase.from("almacenes").select("nombre_almacen");
  const clave = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const existentes = new Set((data ?? []).map((a) => clave(a.nombre_almacen as string)));
  const vistos = new Set<string>();
  const nuevos: { nombre_almacen: string }[] = [];
  const omitidos: string[] = [];
  for (const f of filas.slice(0, 2000)) {
    const nombre = String(f.nombre ?? "").trim().replace(/\s+/g, " ");
    if (!nombre) continue;
    const k = clave(nombre);
    if (existentes.has(k) || vistos.has(k)) { omitidos.push(nombre); continue; }
    vistos.add(k);
    nuevos.push({ nombre_almacen: nombre });
  }
  if (nuevos.length) {
    const { error } = await supabase.from("almacenes").insert(nuevos);
    if (error) return { ok: false, mensaje: traducir(error.message) };
  }
  revalidatePath("/", "layout");
  return {
    ok: true,
    mensaje: `${nuevos.length} almacén(es) creados${omitidos.length ? `, ${omitidos.length} ya existían y se omitieron` : ""}.`,
    detalle: omitidos.length ? omitidos.slice(0, 50).map((o) => `Ya existía: ${o}`) : undefined,
  };
}

/**
 * Guarda la distribución real de la nave (el JSON que deja el planeador desde el plano DXF o PDF) en
 * almacenes.ficha.distribucion, compacta y validada. También fija los andenes que operan como dato manual, para que
 * el programa anual no los pise. Solo admin (lo exige también la RLS de almacenes).
 */
export async function guardarDistribucionAlmacen(idAlmacen: string, texto: string): Promise<{ ok: boolean; mensaje: string }> {
  await exigirRol(["admin"]);
  if (!esUuid(idAlmacen)) return { ok: false, mensaje: "Almacén no válido." };
  if (typeof texto !== "string" || !texto.length || texto.length > 300_000) return { ok: false, mensaje: "El archivo está vacío o pesa más de 300 KB." };
  let crudo: unknown;
  try { crudo = JSON.parse(texto); } catch { return { ok: false, mensaje: "El archivo no es un JSON válido." }; }
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
  const r = compactarDistribucion(crudo, hoy);
  if ("error" in r) return { ok: false, mensaje: r.error };
  const andenes = andenesQueOperan(r.distribucion);

  const supabase = await createClient();
  const { data, error: e1 } = await supabase.from("almacenes").select("ficha, nombre_almacen").eq("id_almacen", idAlmacen).maybeSingle();
  if (e1) return { ok: false, mensaje: traducir(e1.message) };
  if (!data) return { ok: false, mensaje: "No se encontró el almacén." };
  const actual = data.ficha && typeof data.ficha === "object" && !Array.isArray(data.ficha) ? (data.ficha as Record<string, unknown>) : {};
  const previas = Array.isArray(actual.manual) ? actual.manual.filter((x): x is string => typeof x === "string") : [];
  const { error } = await supabase.from("almacenes")
    .update({ ficha: { ...actual, distribucion: r.distribucion, andenes, manual: [...new Set([...previas, "andenes", "distribucion"])], fuente: "manual", actualizado: hoy } })
    .eq("id_almacen", idAlmacen);
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/", "layout");
  const d = r.distribucion;
  return { ok: true, mensaje: `Distribución de ${data.nombre_almacen} guardada: nave de ${d.nave.largo} × ${d.nave.ancho} m, ${andenes} andenes y rampas, ${d.racks.length} bloques de racks y ${d.zonas.length} zonas.` };
}

/** Lo que se captura a mano de la ficha de un almacén (la nave en 3D se arma con esto). */
export type FichaManual = { andenes?: number; pasillos?: number; dosLados?: boolean };

/**
 * Guarda a mano andenes, pasillos y si los andenes van en los dos lados (Configuración o la revisión del importador).
 * Se mezcla sobre almacenes.ficha con fuente "manual", la fecha y ficha.manual = claves capturadas; el programa
 * anual ya no las pisa (migración 20261031000003_ficha_manual). Solo admin (lo exige también la RLS de almacenes).
 */
export async function guardarFichaAlmacen(idAlmacen: string, ficha: FichaManual): Promise<{ ok: boolean; mensaje: string }> {
  await exigirRol(["admin"]);
  if (!esUuid(idAlmacen)) return { ok: false, mensaje: "Almacén no válido." };
  const nueva: FichaManual = {};
  for (const k of ["andenes", "pasillos"] as const) {
    if (ficha?.[k] === undefined) continue;
    if (!enteroFicha(ficha[k])) return { ok: false, mensaje: `${k === "andenes" ? "Andenes" : "Pasillos"}: escribe un número entero de 0 a 500.` };
    nueva[k] = ficha[k];
  }
  if (ficha?.dosLados !== undefined) {
    if (typeof ficha.dosLados !== "boolean") return { ok: false, mensaje: "Indica si los andenes van en los dos lados." };
    nueva.dosLados = ficha.dosLados;
  }
  const claves = Object.keys(nueva);
  if (!claves.length) return { ok: false, mensaje: "No hay nada que guardar." };

  const supabase = await createClient();
  const { data, error: e1 } = await supabase.from("almacenes").select("ficha, nombre_almacen").eq("id_almacen", idAlmacen).maybeSingle();
  if (e1) return { ok: false, mensaje: traducir(e1.message) };
  if (!data) return { ok: false, mensaje: "No se encontró el almacén." };
  const actual = data.ficha && typeof data.ficha === "object" && !Array.isArray(data.ficha) ? (data.ficha as Record<string, unknown>) : {};
  const previas = Array.isArray(actual.manual) ? actual.manual.filter((x): x is string => typeof x === "string") : [];
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
  const { error } = await supabase.from("almacenes")
    .update({ ficha: { ...actual, ...nueva, manual: [...new Set([...previas, ...claves])], fuente: "manual", actualizado: hoy } })
    .eq("id_almacen", idAlmacen);
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, mensaje: `Ficha de ${data.nombre_almacen} guardada.` };
}

/** Lo que se llevaría borrar una planta o vaciar sus equipos. Solo cuenta, no cambia nada. */
export type ResumenPlanta = { nombre: string; equipos: number; ordenes: number; planes_asignados: number; programa: number; personas: number };

export async function resumenPlanta(idAlmacen: string): Promise<{ ok: true; resumen: ResumenPlanta } | { ok: false; mensaje: string }> {
  await exigirRol(["admin"]);
  if (!esUuid(idAlmacen)) return { ok: false, mensaje: "Planta no válida." };
  const { data, error } = await (await createClient()).rpc("resumen_planta", { p_id: idAlmacen });
  if (error || !data) return { ok: false, mensaje: error ? traducir(error.message) : "No se pudo calcular." };
  return { ok: true, resumen: data as ResumenPlanta };
}

/**
 * Elimina una planta (con sus equipos, órdenes, planes y programa) o solo vacía sus equipos y órdenes para volver a
 * cargarlos. Pide el nombre de la planta como confirmación; la base lo vuelve a validar y deja un registro en la bitácora.
 */
export async function borrarPlanta(idAlmacen: string, nombre: string, eliminar: boolean): Promise<{ ok: boolean; mensaje: string }> {
  await exigirRol(["admin"]);
  if (!esUuid(idAlmacen)) return { ok: false, mensaje: "Planta no válida." };
  if (typeof nombre !== "string" || !nombre.trim() || nombre.length > 200) return { ok: false, mensaje: "Escribe el nombre de la planta para confirmar." };
  const { data, error } = await (await createClient()).rpc(eliminar ? "eliminar_planta" : "vaciar_planta", { p_id: idAlmacen, p_nombre: nombre });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/", "layout");
  const r = data as ResumenPlanta;
  const n = (x: number, u: string) => `${x.toLocaleString("es-MX")} ${u}`;
  return { ok: true, mensaje: `${eliminar ? `Planta ${r.nombre} eliminada` : `Equipos de ${r.nombre} borrados`}: ${n(r.equipos, "equipos")} y ${n(r.ordenes, "órdenes")}.` };
}

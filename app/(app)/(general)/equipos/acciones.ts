"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { esUuid } from "@/lib/filtros";
import { todasLasPaginas } from "@/lib/datos";
import { leerPropiedad } from "@/lib/equipos";
import { categoriaDe } from "@/lib/planAnual";

export type ResultadoEquipo = { ok: boolean; mensaje: string };

const ABIERTAS = ["pendiente", "asignada", "en_proceso"];

function traducir(m: string) {
  if (m.includes("equipos_sap_unq")) return "Ya existe un equipo con ese número SAP.";
  if (m.includes("equipos_serie_unq")) return "Ya existe un equipo con esa serie.";
  if (m.includes("equipos_clave_unq")) return "Ya existe un equipo con esa clave.";
  if (m.includes("row-level security")) return "No tienes permiso para modificar equipos.";
  return m;
}

const corto = (v: unknown, max = 120) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
/** La marca sin la razón social ("EP EQUIPMENT Co., LTD." → "EP EQUIPMENT"): con ella se ligan las refacciones. */
const marca = (v: string | null) => v?.replace(/[\s,]+co\.?,?\s*ltd\.?$/i, "").trim().toUpperCase() || null;
/** Tipo de equipo deducido de la descripción (montacargas, transpaleta…); sin coincidencia no se toca. */
const tipoDe = (nombre: string) => {
  const c = categoriaDe(nombre);
  return c === "otro" ? {} : { categoria: c };
};

export type DatosEquipo = {
  nombre: string; sap_id: string; serie: string; propiedad: string;
  modelo: string; fabricante: string;
  /** Solo en el alta: en un equipo que ya existe la planta se cambia con "Cambiar de planta". */
  id_almacen?: string;
};

function limpiar(d: DatosEquipo) {
  return {
    nombre_equipo: corto(d.nombre),
    sap_id: corto(d.sap_id, 40) || null,
    serie: corto(d.serie, 80) || null,
    propiedad: leerPropiedad(d.propiedad) ?? "propio",
    modelo: corto(d.modelo) || null,
    fabricante: marca(corto(d.fabricante)),
    ...tipoDe(corto(d.nombre)),
  };
}

/** ¿Tiene órdenes abiertas? Un equipo con orden abierta no se da de baja hasta cerrarla. */
async function abiertasDe(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]) {
  const { count } = await supabase.from("ordenes_mantenimiento").select("id_orden", { count: "exact", head: true })
    .in("id_equipo", ids).in("estatus_orden", ABIERTAS);
  return count ?? 0;
}

/** Alta (sin id) o edición de los datos de un equipo desde la ventana de Equipos. */
export async function guardarEquipo(id: string | null, datos: DatosEquipo): Promise<ResultadoEquipo> {
  await exigirRol(["admin"]);
  if (id && !esUuid(id)) return { ok: false, mensaje: "Equipo inválido." };
  const fila = limpiar(datos);
  if (!fila.nombre_equipo) return { ok: false, mensaje: "Captura la descripción del equipo." };
  if (!id && !esUuid(datos.id_almacen)) return { ok: false, mensaje: "Elige la planta del equipo." };
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("equipos").update(fila).eq("id_equipo", id)
    : await supabase.from("equipos").insert({ ...fila, id_almacen: datos.id_almacen });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, mensaje: id ? `${fila.nombre_equipo}: datos actualizados.` : `${fila.nombre_equipo} dado de alta.` };
}

/**
 * Cambio de planta de uno o varios equipos (queda en la bitácora). Una orden abierta no lo impide: la regla de producto
 * es que la termina la planta de origen (docs/producto.md §5); la ventana solo avisa que conviene liberarla antes.
 */
export async function trasladarEquipos(ids: string[], destino: string): Promise<ResultadoEquipo> {
  await exigirRol(["admin"]);
  const validos = [...new Set(ids.filter(esUuid))].slice(0, 1000);
  if (!validos.length) return { ok: false, mensaje: "Selecciona al menos un equipo." };
  if (!esUuid(destino)) return { ok: false, mensaje: "Elige la planta destino." };
  const supabase = await createClient();
  const { error } = await supabase.from("equipos").update({ id_almacen: destino }).in("id_equipo", validos);
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, mensaje: validos.length === 1 ? "Equipo cambiado de planta." : `${validos.length} equipos cambiados de planta.` };
}

/** Baja o reactivación de un equipo. La baja no borra su historial; no procede con órdenes abiertas. */
export async function cambiarBaja(id: string, reactivar: boolean): Promise<ResultadoEquipo> {
  await exigirRol(["admin"]);
  if (!esUuid(id)) return { ok: false, mensaje: "Equipo inválido." };
  const supabase = await createClient();
  if (!reactivar && await abiertasDe(supabase, [id])) {
    return { ok: false, mensaje: "El equipo tiene órdenes abiertas: ciérralas antes de darlo de baja." };
  }
  const { error } = await supabase.from("equipos").update({ estatus: reactivar ? "activo" : "baja" }).eq("id_equipo", id);
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/", "layout");
  return { ok: true, mensaje: reactivar ? "Equipo reactivado." : "Equipo dado de baja; su historial se conserva." };
}

/** Celda vacía o error de Excel (#N/A, N/A, -) → null. */
const dato = (v: unknown) => {
  const t = String(v ?? "").trim().replace(/\s+/g, " ");
  return !t || /^(#.*|n\/?a|-+|sin dato)$/i.test(t) ? null : t;
};

type FilaEquipo = {
  nombre_equipo: string; sap_id: string | null; serie: string | null; clave_id: string | null; id_almacen: string;
  propiedad: string; modelo: string | null; fabricante: string | null; proveedor: string | null; categoria?: string | null;
};

/**
 * Carga masiva del listado de equipos. Cada fila se cruza por serie (siempre viene)
 * o, si no trae, por SAP: si el equipo ya existe se actualiza con lo que traiga la fila (así se le
 * pone el SAP cuando llega); si no, se da de alta. El almacén se indica por nombre y,
 * opcionalmente, se crean los que falten.
 */
export async function importarEquipos(
  filas: Record<string, string>[],
  crearAlmacenes: boolean,
): Promise<{ ok: boolean; mensaje: string; detalle?: string[] }> {
  await exigirRol(["admin"]);
  const supabase = await createClient();
  const clave = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

  type Existente = FilaEquipo & { id_equipo: string };
  const [{ data: alm }, { data: eqs, error: errorEqs }] = await Promise.all([
    supabase.from("almacenes").select("id_almacen, nombre_almacen"),
    todasLasPaginas<Existente>((d, h) => supabase.from("equipos")
      .select("id_equipo, nombre_equipo, sap_id, serie, clave_id, id_almacen, propiedad, modelo, fabricante, proveedor, categoria")
      .order("id_equipo").range(d, h)),
  ]);
  // Sin la lista completa de equipos no se puede saber cuáles ya existen (se duplicarían).
  if (errorEqs) return { ok: false, mensaje: "No se pudo leer la lista de equipos. Intenta de nuevo." };
  const almacenes = new Map((alm ?? []).map((a) => [clave(a.nombre_almacen as string), a.id_almacen as string]));
  const porSerie = new Map(eqs.filter((e) => e.serie).map((e) => [clave(e.serie!), e]));
  const porSap = new Map(eqs.filter((e) => e.sap_id).map((e) => [clave(e.sap_id!), e]));
  const porClave = new Map(eqs.filter((e) => e.clave_id).map((e) => [clave(e.clave_id!), e]));

  const lote = filas.slice(0, 2000);
  const faltan = [...new Set(lote.map((f) => dato(f.almacen)).filter((n): n is string => !!n && !almacenes.has(clave(n))))];
  if (faltan.length && crearAlmacenes) {
    const { data: creados, error } = await supabase.from("almacenes").insert(faltan.map((n) => ({ nombre_almacen: n }))).select("id_almacen, nombre_almacen");
    if (error) return { ok: false, mensaje: traducir(error.message) };
    (creados ?? []).forEach((a) => almacenes.set(clave(a.nombre_almacen as string), a.id_almacen as string));
  }

  const detalle: string[] = [];
  const nuevos: FilaEquipo[] = [];
  const cambios = new Map<string, Existente>();
  lote.forEach((f, i) => {
    const n = i + 1;
    const serie = dato(f.serie), sap = dato(f.sap), cl = dato(f.clave), a = dato(f.almacen), nombre = dato(f.nombre);
    const ya = (serie && porSerie.get(clave(serie))) || (sap && porSap.get(clave(sap))) || undefined;
    const ref = nombre ?? serie ?? sap ?? "";
    if (ya && cambios.has(ya.id_equipo)) { detalle.push(`Fila ${n} (${ref}): el equipo viene repetido en la lista; se omitió.`); return; }
    const idAlm = a ? almacenes.get(clave(a)) : undefined;
    if (a && !idAlm) { detalle.push(`Fila ${n} (${ref}): la planta "${a}" no existe.`); return; }
    if (!ya && (!nombre || !idAlm)) { detalle.push(`Fila ${n}: falta nombre o planta.`); return; }
    // El SAP o la clave no pueden ser de otro equipo.
    const otro = (m: Map<string, Existente>, v: string | null) => (v ? m.get(clave(v)) : undefined);
    const delSap = otro(porSap, sap), deClave = otro(porClave, cl);
    if (delSap && delSap !== ya) { detalle.push(`Fila ${n} (${ref}): el SAP ${sap} ya es de ${delSap.nombre_equipo}; se omitió.`); return; }
    if (deClave && deClave !== ya) { detalle.push(`Fila ${n} (${ref}): la clave ${cl} ya es de ${deClave.nombre_equipo}; se omitió.`); return; }
    if (!ya && serie && porSerie.has(clave(serie))) { detalle.push(`Fila ${n} (${ref}): la serie ${serie} viene repetida; se omitió.`); return; }

    const fila: FilaEquipo = {
      nombre_equipo: nombre ?? ya!.nombre_equipo,
      sap_id: sap ?? ya?.sap_id ?? null,
      serie: serie ?? ya?.serie ?? null,
      clave_id: cl ?? ya?.clave_id ?? null,
      id_almacen: idAlm ?? ya!.id_almacen,
      propiedad: leerPropiedad(f.propiedad) ?? ya?.propiedad ?? "propio",
      modelo: dato(f.modelo) ?? ya?.modelo ?? null,
      fabricante: marca(dato(f.fabricante)) ?? ya?.fabricante ?? null,
      proveedor: dato(f.proveedor) ?? ya?.proveedor ?? null,
    };
    fila.categoria = tipoDe(fila.nombre_equipo).categoria ?? ya?.categoria ?? null;
    const reg = { ...fila, id_equipo: ya?.id_equipo ?? "" };
    if (fila.sap_id) porSap.set(clave(fila.sap_id), ya ?? reg);
    if (fila.clave_id) porClave.set(clave(fila.clave_id), ya ?? reg);
    if (ya) cambios.set(ya.id_equipo, reg);
    else { if (fila.serie) porSerie.set(clave(fila.serie), reg); nuevos.push(fila); }
  });

  const actualizar = [...cambios.values()];
  for (let i = 0; i < actualizar.length; i += 500) {
    const { error } = await supabase.from("equipos").upsert(actualizar.slice(i, i + 500), { onConflict: "id_equipo" });
    if (error) return { ok: false, mensaje: `Se detuvo al actualizar el bloque ${i / 500 + 1}: ${traducir(error.message)}`, detalle };
  }
  for (let i = 0; i < nuevos.length; i += 500) {
    const { error } = await supabase.from("equipos").insert(nuevos.slice(i, i + 500));
    if (error) return { ok: false, mensaje: `Se detuvo en el bloque ${i / 500 + 1}: ${traducir(error.message)}`, detalle };
  }
  revalidatePath("/", "layout");
  const creadosAlm = crearAlmacenes && faltan.length ? ` y ${faltan.length} planta(s) nueva(s)` : "";
  return {
    ok: true,
    mensaje: `${nuevos.length} equipo(s) dados de alta, ${actualizar.length} actualizado(s)${creadosAlm}${detalle.length ? `; ${detalle.length} fila(s) omitidas` : ""}.`,
    detalle,
  };
}

export type FallaImport = {
  ref: string; id_equipo: string; id_almacen: string | null; id_origen: string | null; id_modo: string | null;
  descripcion: string; solicitante: string; recibe: string; fecha_ingreso: string; fecha_cierre: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidONull = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const fechaONull = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/**
 * Historial de fallas ya emparejado en el navegador. Se manda en bloques a la función
 * importar_historial_fallas, que valida equipo y catálogos dentro del tenant y omite repetidas.
 */
export async function importarHistorial(
  fallas: FallaImport[],
): Promise<{ ok: boolean; mensaje: string; insertadas: number; omitidas: number }> {
  await exigirRol(["admin"]);
  const limpias = fallas.slice(0, 1000).flatMap((f) => {
    const id_equipo = uuidONull(f.id_equipo);
    const fecha_ingreso = fechaONull(f.fecha_ingreso);
    if (!id_equipo || !fecha_ingreso) return [];
    return [{
      ref: texto(f.ref, 200), id_equipo, id_almacen: uuidONull(f.id_almacen), id_origen: uuidONull(f.id_origen), id_modo: uuidONull(f.id_modo),
      descripcion: texto(f.descripcion, 2000), solicitante: texto(f.solicitante, 200), recibe: texto(f.recibe, 200),
      fecha_ingreso, fecha_cierre: fechaONull(f.fecha_cierre),
    }];
  });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("importar_historial_fallas", { p_filas: limpias });
  if (error) return { ok: false, mensaje: traducir(error.message), insertadas: 0, omitidas: 0 };
  const r = data as { insertadas: number; omitidas: number };
  revalidatePath("/", "layout");
  return { ok: true, mensaje: "", insertadas: r.insertadas, omitidas: r.omitidas + (fallas.length - limpias.length) };
}

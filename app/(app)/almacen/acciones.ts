"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { ROLES_ALMACEN } from "@/lib/catalogos";
import { esUuid } from "@/lib/filtros";
import { esDestinoSalida, esRubro, esTipoMovimiento, leerNumero, LIMITES, type ResultadoRefacciones, type SimulacionExistencias } from "@/lib/refacciones";
import type { CargaGlobal } from "@/lib/inventarioGlobal";
import { CON_RENDER, type Categoria } from "@/lib/planAnual";
import { avisarDespues } from "@/lib/push";

const AVISO_MIGRACION = "El almacén de refacciones se activa al aplicar la migración.";

function traducir(m: string) {
  if (/PGRST20[25]|42P01|42883|could not find the (function|table)|does not exist/i.test(m)) return AVISO_MIGRACION;
  if (m.includes("row-level security") || m.includes("permission denied")) return "No tienes permiso para esta operación en el almacén.";
  if (/insuficiente|insufficient|negativ/i.test(m)) return "La existencia no alcanza para esa salida.";
  if (m.includes("materiales_clave") && m.includes("unq")) return "Ya existe un material con esa clave.";
  if (m.includes("violates check constraint")) return "Algún valor está fuera de rango. Revisa cantidades y costos.";
  if (m.includes("violates foreign key")) return "La planta, el material, la orden o el equipo ya no existe. Recarga la página.";
  return m;
}

const texto = (v: unknown, max: number) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const nulo = (v: string) => (v === "" ? null : v);

/** Número opcional: vacío → null; no numérico, negativo o fuera de límite → undefined (error de captura). */
function numeroOpcional(v: unknown, max: number): number | null | undefined {
  const n = leerNumero(v as string);
  if (n === null) return null;
  return Number.isFinite(n) && n >= 0 && n <= max ? n : undefined;
}

type FilaMaterial = {
  clave: string; descripcion: string; unidad: string; costo_unitario: number | null;
  minimo: number | null; maximo: number | null; categoria: string | null; ubicacion: string | null;
};

/** Valida una fila de material. Devuelve la fila limpia o el motivo del rechazo. */
function limpiarMaterial(f: Record<string, unknown>): FilaMaterial | string {
  const clave = texto(f.clave, LIMITES.clave);
  const descripcion = texto(f.descripcion, LIMITES.descripcion);
  const unidad = texto(f.unidad, LIMITES.unidad) || "PZA";
  if (!clave) return "Falta la clave";
  if (!descripcion) return "Falta la descripción";
  const costo = numeroOpcional(f.costo_unitario, LIMITES.costo);
  const minimo = numeroOpcional(f.minimo, LIMITES.cantidad);
  const maximo = numeroOpcional(f.maximo, LIMITES.cantidad);
  if (costo === undefined) return "El costo no es un número válido";
  if (minimo === undefined) return "El mínimo no es un número válido";
  if (maximo === undefined) return "El máximo no es un número válido";
  if (minimo !== null && maximo !== null && maximo < minimo) return "El máximo es menor que el mínimo";
  return {
    clave, descripcion, unidad, costo_unitario: costo, minimo, maximo,
    categoria: nulo(texto(f.categoria, LIMITES.texto)), ubicacion: nulo(texto(f.ubicacion, LIMITES.texto)),
  };
}

/**
 * Deja la existencia de una refacción en lo que se contó: calcula la diferencia contra lo que hay en el momento de
 * guardar y la registra como un ajuste con nota (queda en el kardex). Es el conteo físico que se hace al etiquetar.
 */
export async function ajustarAConteo(entrada: { id_bodega: string; id_material: string; conteo: string; nota?: string }): Promise<ResultadoRefacciones> {
  await exigirRol(ROLES_ALMACEN);
  if (!esUuid(entrada.id_bodega) || !esUuid(entrada.id_material)) return { ok: false, mensaje: "No se encontró la refacción en esa planta." };
  const conteo = leerNumero(entrada.conteo);
  if (conteo === null || !Number.isFinite(conteo) || conteo < 0 || conteo > LIMITES.cantidad) return { ok: false, mensaje: "Captura cuántas piezas contaste (cero o más)." };
  const { data } = await (await createClient()).from("v_existencias").select("existencia")
    .eq("id_bodega", entrada.id_bodega).eq("id_material", entrada.id_material).maybeSingle();
  if (!data) return { ok: false, mensaje: "No se encontró la refacción en esa planta." };
  const actual = Number((data as { existencia: unknown }).existencia ?? 0);
  const diferencia = Math.round((conteo - actual) * 1000) / 1000;
  if (diferencia === 0) return { ok: true, mensaje: "El conteo coincide con la existencia; no hay nada que ajustar.", existencia: actual };
  return registrarMovimiento({
    id_bodega: entrada.id_bodega, id_material: entrada.id_material, tipo: "ajuste", cantidad: String(diferencia),
    nota: texto(entrada.nota, LIMITES.nota) || "Conteo físico al etiquetar",
  });
}

/** Registra una entrada, salida, ajuste o devolución en la bodega de una planta (la función valida rol, empresa y planta). */
export async function registrarMovimiento(entrada: {
  id_bodega: string; id_material: string; tipo: string; cantidad: string;
  id_orden?: string; id_equipo?: string; referencia?: string; nota?: string; persona?: string;
  /** Salida que a propósito no es de un equipo ni de una orden: EPP, limpieza, inmueble, oficina, instalaciones o uso general. */
  destino?: string;
  /** Fecha en que ocurrió el movimiento (AAAA-MM-DD), hasta 30 días atrás; vacío = hoy. */
  fecha?: string;
}): Promise<ResultadoRefacciones> {
  await exigirRol(ROLES_ALMACEN);
  if (!esUuid(entrada.id_bodega)) return { ok: false, mensaje: "Elige una planta para registrar el movimiento." };
  if (!esUuid(entrada.id_material)) return { ok: false, mensaje: "Elige el material." };
  if (!esTipoMovimiento(entrada.tipo) || entrada.tipo === "inicial") return { ok: false, mensaje: "Tipo de movimiento inválido." };
  const cant = leerNumero(entrada.cantidad);
  if (cant === null || !Number.isFinite(cant) || cant === 0 || Math.abs(cant) > LIMITES.cantidad) return { ok: false, mensaje: "Captura una cantidad distinta de cero." };
  // Solo el ajuste admite negativos (diferencia contra el conteo físico); los demás llevan cantidad positiva y el tipo da el sentido.
  if (cant < 0 && entrada.tipo !== "ajuste") return { ok: false, mensaje: "La cantidad debe ser positiva; el tipo de movimiento define si suma o resta." };
  if (entrada.id_orden && !esUuid(entrada.id_orden)) return { ok: false, mensaje: "Orden inválida." };
  if (entrada.id_equipo && !esUuid(entrada.id_equipo)) return { ok: false, mensaje: "Equipo inválido." };
  if (entrada.destino && !esDestinoSalida(entrada.destino)) return { ok: false, mensaje: "Destino inválido." };
  const fecha = texto(entrada.fecha, 10);
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, mensaje: "La fecha no es válida." };
  const nota = texto(entrada.nota, LIMITES.nota);
  const persona = texto(entrada.persona, 80);
  if (entrada.tipo === "ajuste" && !nota) return { ok: false, mensaje: "Un ajuste lleva una nota con el motivo." };

  const supabase = await createClient();
  // El destino de una salida sin equipo ni orden lo manda el rubro del material (EPP, limpieza, inmueble, oficina);
  // una refacción de equipo (o un material sin clasificar) pide el equipo, o "sin equipo (taller)" a propósito.
  let destino: string | null = null;
  if (entrada.tipo === "salida" && !entrada.id_orden && !entrada.id_equipo) {
    const { data: mat } = await supabase.from("materiales").select("rubro").eq("id_material", entrada.id_material).maybeSingle();
    const rubro = (mat as { rubro: string | null } | null)?.rubro ?? null;
    // Sin clasificar (rubro vacío) no se exige equipo: sale como uso general hasta que se le ponga rubro.
    destino = rubro && rubro !== "equipo" ? rubro : entrada.destino === "general" || !rubro ? "general" : null;
    if (!destino) return { ok: false, mensaje: "Elige para qué equipo sale la refacción (o Sin equipo, taller)." };
  }
  const { data, error } = await supabase.rpc("registrar_movimiento_refaccion", {
    p_id_bodega: entrada.id_bodega,
    p_id_material: entrada.id_material,
    p_tipo: entrada.tipo,
    p_cantidad: cant,
    p_id_orden: entrada.id_orden || null,
    p_id_equipo: entrada.id_equipo || null,
    p_referencia: nulo(texto(entrada.referencia, LIMITES.referencia)),
    p_nota: nulo(nota),
    // La persona (quién recibe, a quién se entregó o quién devuelve) existe desde la migración de módulos.
    ...(persona ? { p_persona: persona } : {}),
    ...(destino ? { p_destino: destino } : {}),
    ...(fecha ? { p_fecha: fecha } : {}),
  });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/almacen", "layout");
  // La función devuelve la existencia que queda: la pantalla confirma "quedan X".
  const quedan = Number((data as { existencia?: unknown } | null)?.existencia);
  // Aviso nativo al almacén cuando una salida deja el material en su mínimo o por debajo (solo al cruzarlo, no en cada salida).
  if (entrada.tipo === "salida" && Number.isFinite(quedan)) {
    avisarDespues("minimo", entrada.id_material, async () => {
      const { data: x } = await (await createClient()).from("v_existencias").select("descripcion, unidad, nombre_almacen, minimo")
        .eq("id_bodega", entrada.id_bodega).eq("id_material", entrada.id_material).maybeSingle();
      const minimo = Number(x?.minimo ?? 0);
      if (!x || !(minimo > 0) || quedan > minimo || quedan + cant <= minimo) return null;
      return { titulo: "Alerta de mínimo", cuerpo: `${x.descripcion}: quedan ${quedan} ${x.unidad} en ${x.nombre_almacen}`, url: "/almacen/alertas", etiqueta: `minimo-${entrada.id_material}` };
    });
  }
  return { ok: true, mensaje: "Movimiento registrado.", ...(Number.isFinite(quedan) ? { existencia: quedan } : {}) };
}

/** Alta o edición de un material por clave (una fila a la misma función de la carga masiva). */
/** Anula un movimiento capturado por error: crea el contrario y marca el original. Solo el administrador. */
export async function anularMovimiento(id: string, motivo: string): Promise<ResultadoRefacciones> {
  await exigirRol(["admin"]);
  if (!esUuid(id)) return { ok: false, mensaje: "Movimiento inválido." };
  const m = texto(motivo, 300);
  if (!m) return { ok: false, mensaje: "Escribe el motivo de la anulación." };
  const { error } = await (await createClient()).rpc("anular_movimiento_refaccion", { p_id: id, p_motivo: m });
  if (error) {
    // Los mensajes de la función ya vienen en español y explican por qué no se puede.
    if (error.code === "22023" || error.code === "42501") return { ok: false, mensaje: error.message };
    return { ok: false, mensaje: traducir(error.message) };
  }
  revalidatePath("/almacen", "layout");
  return { ok: true, mensaje: "Movimiento anulado." };
}

/** Cambia la clave (SKU) de un material. Solo el administrador; el historial se conserva porque se liga por id, no por clave. */
export async function cambiarClaveMaterial(idMaterial: string, clave: string): Promise<ResultadoRefacciones> {
  await exigirRol(["admin"]);
  if (!esUuid(idMaterial)) return { ok: false, mensaje: "Material inválido." };
  const nueva = texto(clave, LIMITES.clave);
  if (!nueva) return { ok: false, mensaje: "Escribe la nueva clave." };
  if (/\s/.test(nueva)) return { ok: false, mensaje: "La clave no lleva espacios." };
  const { data, error } = await (await createClient()).from("materiales").update({ clave: nueva }).eq("id_material", idMaterial).select("id_material");
  if (error) {
    if (error.code === "23505") return { ok: false, mensaje: "Esa clave ya la usa otro material." };
    return { ok: false, mensaje: traducir(error.message) };
  }
  if (!data?.length) return { ok: false, mensaje: "No se pudo cambiar la clave." };
  revalidatePath("/almacen", "layout");
  return { ok: true, mensaje: `Clave cambiada a ${nueva}.` };
}

export async function guardarMaterial(entrada: Record<string, string>): Promise<ResultadoRefacciones> {
  await exigirRol(ROLES_ALMACEN);
  const fila = limpiarMaterial(entrada);
  if (typeof fila === "string") return { ok: false, mensaje: fila };
  const supabase = await createClient();
  const { data: antes } = await supabase.from("materiales").select("id_material, ubicacion").eq("clave", fila.clave).maybeSingle();
  const { error } = await supabase.rpc("importar_materiales", { p_filas: [fila] });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  // Rubro y fabricante al que aplica: no pasan por la carga masiva, se guardan aparte (vacío = sin clasificar).
  const rubro = texto(entrada.rubro, 20);
  if (rubro && !esRubro(rubro)) return { ok: false, mensaje: "Rubro inválido." };
  const tipo = texto(entrada.tipo_equipo, 40);
  if (tipo && !CON_RENDER.has(tipo as Categoria)) return { ok: false, mensaje: "Tipo de equipo inválido." };
  const { error: e2 } = await supabase.from("materiales").update({
    rubro: rubro || null, para_equipos: nulo(texto(entrada.para_equipos, 80)), tipo_equipo: tipo || null, componente: nulo(texto(entrada.componente, 80)),
  })
    .eq("clave", fila.clave);
  if (e2) return { ok: false, mensaje: traducir(e2.message) };
  // Las existencias muestran la ubicación de cada planta (materiales_bodega) por encima de la de la ficha: si la
  // ubicación cambió en la ficha, las plantas que tenían una propia la toman también (las demás ya usan la de la ficha).
  const nueva = fila.ubicacion ?? null;
  // Con una sola planta que tenga ubicación propia no hay a qué otra darle prioridad: también se alinea (arregla lo ya editado).
  if (antes) {
    const { data: propias } = await supabase.from("materiales_bodega").select("id_bodega").eq("id_material", antes.id_material).not("ubicacion", "is", null);
    if ((antes.ubicacion ?? null) !== nueva || (propias ?? []).length === 1) {
      const { error: e3 } = await supabase.from("materiales_bodega").update({ ubicacion: nueva }).eq("id_material", antes.id_material).not("ubicacion", "is", null);
      if (e3) return { ok: false, mensaje: traducir(e3.message) };
    }
  }
  revalidatePath("/almacen", "layout");
  return { ok: true, mensaje: `Material ${fila.clave} guardado.` };
}

/** Da de baja o reactiva un material (no se borra: conserva su historial de movimientos). */
export async function cambiarActivoMaterial(id: string, activo: boolean): Promise<ResultadoRefacciones> {
  await exigirRol(ROLES_ALMACEN);
  if (!esUuid(id)) return { ok: false, mensaje: "Material inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("materiales").update({ activo: !!activo }).eq("id_material", id);
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/almacen", "layout");
  return { ok: true, mensaje: activo ? "Material reactivado." : "Material dado de baja." };
}

/** Carga masiva del catálogo: la función inserta los claves nuevas y actualiza las que ya existen. */
export async function importarMateriales(filas: Record<string, string>[]): Promise<ResultadoRefacciones> {
  await exigirRol(ROLES_ALMACEN);
  if (!Array.isArray(filas) || filas.length === 0) return { ok: false, mensaje: "No hay filas para importar." };
  if (filas.length > LIMITES.filas) return { ok: false, mensaje: `Máximo ${LIMITES.filas} filas por carga; divide el archivo.` };
  const limpias: FilaMaterial[] = [];
  const detalle: string[] = [];
  const vistas = new Set<string>();
  filas.forEach((f, i) => {
    const r = limpiarMaterial(f);
    if (typeof r === "string") { detalle.push(`Fila ${i + 1}: ${r}.`); return; }
    const k = r.clave.toUpperCase();
    if (vistas.has(k)) { detalle.push(`Fila ${i + 1}: la clave ${r.clave} viene repetida; se omitió.`); return; }
    vistas.add(k);
    limpias.push(r);
  });
  if (!limpias.length) return { ok: false, mensaje: "Ninguna fila es válida.", detalle };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("importar_materiales", { p_filas: limpias });
  if (error) return { ok: false, mensaje: traducir(error.message), detalle };
  const r = (data ?? {}) as { insertados?: number; actualizados?: number };
  revalidatePath("/almacen", "layout");
  return {
    ok: true,
    mensaje: `${r.insertados ?? 0} material(es) nuevo(s), ${r.actualizados ?? 0} actualizado(s)${detalle.length ? `; ${detalle.length} fila(s) omitida(s)` : ""}.`,
    detalle,
  };
}

type FilaExistencia = { clave: string; cantidad: number };

function limpiarExistencias(filas: Record<string, string>[]) {
  const limpias: FilaExistencia[] = [];
  const detalle: string[] = [];
  const vistas = new Set<string>();
  filas.forEach((f, i) => {
    const clave = texto(f.clave, LIMITES.clave);
    const cantidad = leerNumero(f.cantidad);
    if (!clave) { detalle.push(`Fila ${i + 1}: falta la clave.`); return; }
    if (cantidad === null || !Number.isFinite(cantidad) || cantidad < 0 || cantidad > LIMITES.cantidad) { detalle.push(`Fila ${i + 1} (${clave}): la cantidad no es válida.`); return; }
    const k = clave.toUpperCase();
    if (vistas.has(k)) { detalle.push(`Fila ${i + 1}: la clave ${clave} viene repetida; se omitió.`); return; }
    vistas.add(k);
    limpias.push({ clave, cantidad });
  });
  return { limpias, detalle };
}

/** Prueba la carga de existencias en la base y la deshace: dice qué cambiaría antes de confirmar. */
export async function simularExistencias(
  idBodega: string, filas: Record<string, string>[],
): Promise<ResultadoRefacciones & { simulacion?: SimulacionExistencias }> {
  await exigirRol(ROLES_ALMACEN);
  if (!esUuid(idBodega)) return { ok: false, mensaje: "Elige una planta para cargar existencias." };
  if (!Array.isArray(filas) || filas.length === 0) return { ok: false, mensaje: "No hay filas para simular." };
  if (filas.length > LIMITES.filas) return { ok: false, mensaje: `Máximo ${LIMITES.filas} filas por carga; divide el archivo.` };
  const { limpias, detalle } = limpiarExistencias(filas);
  if (!limpias.length) return { ok: false, mensaje: "Ninguna fila es válida.", detalle };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("simular_importar_existencias", { p_id_bodega: idBodega, p_filas: limpias });
  if (error) return { ok: false, mensaje: traducir(error.message), detalle };
  return { ok: true, mensaje: "Simulación lista. No se guardó nada.", detalle, simulacion: (data ?? {}) as SimulacionExistencias };
}

/** Carga de existencias (conteo o reporte de SAP) en la bodega de una planta: la función registra los ajustes necesarios. */
export async function importarExistencias(idBodega: string, filas: Record<string, string>[]): Promise<ResultadoRefacciones> {
  await exigirRol(ROLES_ALMACEN);
  if (!esUuid(idBodega)) return { ok: false, mensaje: "Elige una planta para cargar existencias." };
  if (!Array.isArray(filas) || filas.length === 0) return { ok: false, mensaje: "No hay filas para importar." };
  if (filas.length > LIMITES.filas) return { ok: false, mensaje: `Máximo ${LIMITES.filas} filas por carga; divide el archivo.` };
  const { limpias, detalle } = limpiarExistencias(filas);
  if (!limpias.length) return { ok: false, mensaje: "Ninguna fila es válida.", detalle };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("importar_existencias", { p_id_bodega: idBodega, p_filas: limpias });
  if (error) return { ok: false, mensaje: traducir(error.message), detalle };
  const r = (data ?? {}) as { ajustados?: number; cambian?: number; no_encontrados?: string[] };
  const faltan = r.no_encontrados ?? [];
  revalidatePath("/almacen", "layout");
  return {
    ok: true,
    mensaje: `Existencias cargadas: ${r.ajustados ?? r.cambian ?? limpias.length - faltan.length} material(es)${faltan.length ? `; ${faltan.length} clave(s) no están en el catálogo` : ""}.`,
    detalle: [...detalle, ...faltan.map((c) => `La clave ${c} no existe en Materiales.`)],
  };
}

/** Lo que devuelve la carga del inventario global (y su simulación): conteos de lo que entra. */
export type ResumenInventarioGlobal = {
  filas: number; materiales_nuevos: number; materiales_existentes: number; configuraciones: number; maximos_descartados: number;
  movimientos_kardex: number; movimientos_sin_material: number; iniciales: number; ajustes: number; valor_inventario: number;
  plantas_ignoradas: Record<string, number>; movimientos_ignorados: Record<string, number>; simulacion?: boolean;
};

const num = (v: unknown, max: number): number | null | undefined => {
  if (v === null || v === undefined) return null;
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v < max ? v : undefined;
};
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Revisa la forma de la carga que llega del navegador (es entrada de fuera: no se confía en ella) y la deja limpia. */
function limpiarCargaGlobal(c: CargaGlobal): { filas: unknown[]; movimientos: unknown[]; fecha: string | null } | string {
  if (!c || !Array.isArray(c.filas) || !Array.isArray(c.movimientos)) return "La carga no es válida.";
  if (c.filas.length === 0) return "No hay filas de inventario para cargar.";
  if (c.filas.length > 8000) return "Máximo 8,000 filas de inventario por carga.";
  if (c.movimientos.length > 20000) return "Máximo 20,000 movimientos por carga.";
  const filas: unknown[] = [];
  for (const f of c.filas) {
    const clave = texto(f?.clave, 60), planta = texto(f?.planta, 80), descripcion = texto(f?.descripcion, 300);
    const costo = num(f?.costo, 1e10), minimo = num(f?.minimo, 1e11), maximo = num(f?.maximo, 1e11), existencia = num(f?.existencia, 1e11);
    if (!clave || !planta || !descripcion) return "Hay filas sin planta, clave o descripción.";
    if ([costo, minimo, maximo, existencia].includes(undefined)) return `La fila ${planta} ${clave} trae un número inválido.`;
    filas.push({
      planta, clave, descripcion, unidad: texto(f.unidad, 20) || "pza", categoria: nulo(texto(f.categoria, 80)), costo,
      moneda: /^[A-Z]{3}$/.test(String(f.moneda)) ? f.moneda : "MXN", minimo, maximo, ubicacion: nulo(texto(f.ubicacion, 80)),
      clasificacion: ["A", "B", "C"].includes(String(f.clasificacion)) ? f.clasificacion : "C", existencia,
    });
  }
  const movimientos: unknown[] = [];
  for (const m of c.movimientos) {
    const cant = num(m?.cantidad, 1e11);
    if ((m?.tipo !== "entrada" && m?.tipo !== "salida") || !cant || !FECHA.test(String(m.fecha)) || !texto(m.clave, 60) || !texto(m.planta, 80))
      return "Hay movimientos del Kardex con datos inválidos.";
    movimientos.push({ planta: texto(m.planta, 80), clave: texto(m.clave, 60), tipo: m.tipo, cantidad: cant, fecha: m.fecha,
      referencia: nulo(texto(m.referencia, 80)), persona: nulo(texto(m.persona, 80)) });
  }
  if (c.fechaInicial !== null && !FECHA.test(String(c.fechaInicial))) return "La fecha inicial no es válida.";
  return { filas, movimientos, fecha: c.fechaInicial };
}

/** Prueba la carga del inventario global en la base y la deshace: dice qué entraría antes de confirmar. */
export async function simularInventarioGlobal(carga: CargaGlobal): Promise<ResultadoRefacciones & { simulacion?: ResumenInventarioGlobal }> {
  await exigirRol(["admin"]);
  const l = limpiarCargaGlobal(carga);
  if (typeof l === "string") return { ok: false, mensaje: l };
  const { data, error } = await (await createClient()).rpc("simular_importar_inventario_global",
    { p_filas: l.filas, p_movimientos: l.movimientos, p_fecha_inicial: l.fecha });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  return { ok: true, mensaje: "Simulación lista. No se guardó nada.", simulacion: data as ResumenInventarioGlobal };
}

/** Carga el inventario global: catálogo único, datos por planta, historial del Kardex y existencia inicial. Solo el administrador. */
export async function importarInventarioGlobal(carga: CargaGlobal): Promise<ResultadoRefacciones & { resultado?: ResumenInventarioGlobal }> {
  await exigirRol(["admin"]);
  const l = limpiarCargaGlobal(carga);
  if (typeof l === "string") return { ok: false, mensaje: l };
  const { data, error } = await (await createClient()).rpc("importar_inventario_global",
    { p_filas: l.filas, p_movimientos: l.movimientos, p_fecha_inicial: l.fecha });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/almacen", "layout");
  const r = data as ResumenInventarioGlobal;
  return {
    ok: true, resultado: r,
    mensaje: `Inventario cargado: ${r.materiales_nuevos} material(es) nuevo(s), ${r.configuraciones} por planta y ${r.movimientos_kardex} movimientos del Kardex.`,
  };
}

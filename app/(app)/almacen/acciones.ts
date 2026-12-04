"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { ROLES_ALMACEN } from "@/lib/catalogos";
import { esUuid } from "@/lib/filtros";
import { esTipoMovimiento, leerNumero, LIMITES, type ResultadoRefacciones, type SimulacionExistencias } from "@/lib/refacciones";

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

/** Registra una entrada, salida, ajuste o devolución en la bodega de una planta (la función valida rol, empresa y planta). */
export async function registrarMovimiento(entrada: {
  id_bodega: string; id_material: string; tipo: string; cantidad: string;
  id_orden?: string; id_equipo?: string; referencia?: string; nota?: string; persona?: string;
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
  const nota = texto(entrada.nota, LIMITES.nota);
  const persona = texto(entrada.persona, 80);
  if (entrada.tipo === "ajuste" && !nota) return { ok: false, mensaje: "Un ajuste lleva una nota con el motivo." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("registrar_movimiento_refaccion", {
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
  });
  if (error) return { ok: false, mensaje: traducir(error.message) };
  revalidatePath("/almacen", "layout");
  return { ok: true, mensaje: "Movimiento registrado." };
}

/** Alta o edición de un material por clave (una fila a la misma función de la carga masiva). */
export async function guardarMaterial(entrada: Record<string, string>): Promise<ResultadoRefacciones> {
  await exigirRol(ROLES_ALMACEN);
  const fila = limpiarMaterial(entrada);
  if (typeof fila === "string") return { ok: false, mensaje: fila };
  const supabase = await createClient();
  const { error } = await supabase.rpc("importar_materiales", { p_filas: [fila] });
  if (error) return { ok: false, mensaje: traducir(error.message) };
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

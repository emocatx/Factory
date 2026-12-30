"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { esUuid } from "@/lib/filtros";
import { esPeriodo, MAX_FOLIOS, ROLES_IMPRIMEN, validarContenido, type HojaEntrada } from "@/lib/hojasRuta";
import inicial from "@/lib/hojasRutaInicial.json";

type Resultado = { ok: boolean; mensaje: string };
const MAX_ARCHIVO = 2_000_000;

/** Mensajes ya en español de las funciones de la base; lo demás, genérico. */
function traducir(e: { message?: string; code?: string }) {
  const m = e.message ?? "";
  if (e.code === "42501") return /row-level security|permission denied/i.test(m) || !m ? "No tienes permiso para esto." : m;
  if ((e.code === "22023" || e.code === "FA002") && m) return m;
  if (e.code === "23514") return "Algún dato de la hoja no cumple las reglas (periodo, nombre de imagen o largo de los textos).";
  return "No se pudo guardar. Intenta de nuevo; si sigue fallando, avisa al administrador.";
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Guarda cada hoja (crea o reemplaza la de ese tipo de equipo y periodo). Devuelve cuántas guardó. */
async function guardarLote(entradas: HojaEntrada[], soloFaltantes: boolean): Promise<Resultado> {
  const supabase = await createClient();
  let existentes = new Set<string>();
  if (soloFaltantes) {
    const { data } = await supabase.from("hojas_ruta").select("tipo_equipo, periodo");
    existentes = new Set((data ?? []).map((h) => `${h.tipo_equipo}|${h.periodo}`));
  }
  let guardadas = 0, omitidas = 0;
  for (const h of entradas) {
    if (soloFaltantes && existentes.has(`${h.tipo_equipo}|${h.periodo}`)) { omitidas++; continue; }
    const v = validarContenido(h.contenido);
    if (!v.ok) return { ok: false, mensaje: `${h.tipo_equipo} ${h.periodo}: ${v.error}` };
    const { error } = await supabase.rpc("guardar_hoja_ruta", {
      p_tipo_equipo: h.tipo_equipo, p_categoria: h.categoria, p_patron: h.patron_nombre, p_periodo: h.periodo,
      p_titulo: h.titulo, p_imagen: h.imagen, p_contenido: v.contenido,
    });
    if (error) return { ok: false, mensaje: `${h.tipo_equipo} ${h.periodo}: ${traducir(error)}` };
    guardadas++;
  }
  revalidatePath("/hojas-ruta");
  return {
    ok: true,
    mensaje: `${plural(guardadas, "hoja guardada", "hojas guardadas")}${omitidas ? `; ${plural(omitidas, "ya estaba", "ya estaban")} y no se tocó` : ""}.`,
  };
}

/** Carga las hojas de ruta de CDN2 que vienen con el sistema, solo las que aún no existen. */
export async function cargarHojasIniciales(): Promise<Resultado> {
  await exigirRol(["admin", "planeador"]);
  return guardarLote(inicial as HojaEntrada[], true);
}

/** Carga o reemplaza hojas desde un archivo JSON (lista de hojas con el mismo formato que las iniciales). */
export async function cargarHojasArchivo(formData: FormData): Promise<Resultado> {
  await exigirRol(["admin", "planeador"]);
  const f = formData.get("archivo");
  if (!(f instanceof File) || f.size === 0) return { ok: false, mensaje: "Elige el archivo de hojas." };
  if (f.size > MAX_ARCHIVO) return { ok: false, mensaje: "El archivo es demasiado grande (máximo 2 MB)." };
  let datos: unknown;
  try { datos = JSON.parse(await f.text()); } catch { return { ok: false, mensaje: "El archivo no es un JSON válido." }; }
  if (!Array.isArray(datos) || datos.length === 0 || datos.length > 60) return { ok: false, mensaje: "El archivo debe traer entre 1 y 60 hojas." };
  const entradas: HojaEntrada[] = [];
  for (const d of datos) {
    const h = d as Partial<HojaEntrada> | null;
    const t = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
    if (!h || !t(h.tipo_equipo, 80) || !t(h.categoria, 60) || !esPeriodo(h.periodo) || !t(h.titulo, 80)
      || !(h.patron_nombre == null || t(h.patron_nombre, 80)) || !(h.imagen == null || t(h.imagen, 80)))
      return { ok: false, mensaje: "Una hoja del archivo no trae tipo de equipo, categoría, periodo (1M, 2M, 3M, 6M o 12M) o título válidos." };
    entradas.push({ tipo_equipo: h.tipo_equipo!, categoria: h.categoria!, patron_nombre: h.patron_nombre ?? null, periodo: h.periodo,
      titulo: h.titulo!, imagen: h.imagen ?? null, contenido: h.contenido });
  }
  return guardarLote(entradas, false);
}

/** Reserva el folio de una hoja que se va a imprimir (queda ligado a la hoja, al equipo y a la fecha del servicio). */
export async function reservarFolio(idHoja: string, idEquipo: string, fecha: string): Promise<{ ok: boolean; mensaje: string; folio?: number }> {
  await exigirRol([...ROLES_IMPRIMEN]);
  if (!esUuid(idHoja) || !esUuid(idEquipo)) return { ok: false, mensaje: "Elige la hoja y el equipo." };
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null;
  const { data, error } = await (await createClient()).rpc("imprimir_hoja_ruta", { p_id_hoja: idHoja, p_id_equipo: idEquipo, p_fecha: dia });
  if (error) return { ok: false, mensaje: traducir(error) };
  return { ok: true, mensaje: "Folio asignado.", folio: Number(data) };
}

/**
 * Reserva los folios de varias hojas, en orden. Si una falla se detiene y devuelve los que sí quedaron, para no
 * gastarlos dos veces al reintentar.
 */
export async function reservarFolios(pedidos: { hoja: string; equipo: string; fecha: string }[]): Promise<{ ok: boolean; mensaje: string; folios: number[] }> {
  await exigirRol([...ROLES_IMPRIMEN]);
  const valido = (p: unknown) => {
    const x = p as { hoja?: unknown; equipo?: unknown; fecha?: unknown } | null;
    return !!x && typeof x.hoja === "string" && esUuid(x.hoja) && typeof x.equipo === "string" && esUuid(x.equipo)
      && typeof x.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.fecha);
  };
  if (!Array.isArray(pedidos) || !pedidos.length || pedidos.length > MAX_FOLIOS || !pedidos.every(valido))
    return { ok: false, mensaje: "La lista de hojas no es válida. Recarga la página.", folios: [] };
  const supabase = await createClient();
  const folios: number[] = [];
  for (const p of pedidos) {
    const { data, error } = await supabase.rpc("imprimir_hoja_ruta", { p_id_hoja: p.hoja, p_id_equipo: p.equipo, p_fecha: p.fecha });
    if (error) return { ok: false, mensaje: traducir(error), folios };
    folios.push(Number(data));
  }
  return { ok: true, mensaje: "Folios asignados.", folios };
}

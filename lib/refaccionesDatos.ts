import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { todasLasPaginas, type ErrorConsulta } from "./datos";
import { faltaMigracion } from "./programaDatos";
import { esUuid } from "./filtros";
import { ESTADOS_ABIERTOS } from "./catalogos";
import { esTipoMovimiento, type Bodega, type Existencia, type Material, type Movimiento, type MovimientoVista, type TipoMovimiento } from "./refacciones";

/** Por qué no llegaron los datos: falta aplicar la migración del almacén, o la consulta falló. */
export type FallaRefacciones = "migracion" | "consulta";
const falla = (e: ErrorConsulta | null | undefined): FallaRefacciones | null => (!e ? null : faltaMigracion(e) ? "migracion" : "consulta");

/** Cuántos movimientos recientes se muestran: la lista es de consulta rápida, no un historial completo. */
export const LIMITE_MOVIMIENTOS = 200;

const COLUMNAS_EXISTENCIA =
  "id_bodega, id_almacen, nombre_almacen, id_material, clave, descripcion, unidad, categoria, ubicacion, existencia, minimo, maximo, costo_unitario, valor, bajo_minimo";
const COLUMNAS_MATERIAL = "id_material, clave, descripcion, unidad, costo_unitario, minimo, maximo, categoria, ubicacion, activo, rubro, para_equipos, tipo_equipo, componente";

/**
 * Existencias por material de una planta (o de todas si no se elige: consolidado por bodega).
 * `almacen` debe venir ya validado con esUuid; cualquier otro valor se ignora.
 */
export async function existenciasDe(almacen?: string) {
  const supabase = await createClient();
  const { data, error } = await todasLasPaginas<Existencia>((d, h) => {
    let q = supabase.from("v_existencias").select(COLUMNAS_EXISTENCIA);
    if (esUuid(almacen)) q = q.eq("id_almacen", almacen);
    return q.order("clave").order("id_material").order("id_bodega").range(d, h);
  });
  // Por clave de menor a mayor como número (2 antes que 10; los números antes que las letras). Array.sort es estable.
  data.sort((a, b) => a.clave.localeCompare(b.clave, "es", { numeric: true }));
  return { existencias: data, falla: falla(error) };
}

/** Catálogo de materiales (todos, activos o no). Una sola lectura por petición: lo usan la página y el historial. */
export const materialesDe = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await todasLasPaginas<Material>((d, h) =>
    supabase.from("materiales").select(COLUMNAS_MATERIAL).order("clave").order("id_material").range(d, h));
  return { materiales: data, falla: falla(error) };
});

/** Bodega de una planta (una por planta). Sin bodega todavía → null. */
export async function bodegaDe(almacen: string) {
  if (!esUuid(almacen)) return { bodega: null as Bodega | null, falla: null };
  const supabase = await createClient();
  const { data, error } = await supabase.from("bodegas").select("id_bodega, id_almacen, nombre, activo")
    .eq("id_almacen", almacen).eq("activo", true).order("nombre").limit(1);
  return { bodega: ((data ?? [])[0] ?? null) as Bodega | null, falla: falla(error) };
}

/**
 * Últimos movimientos, más recientes primero, con nombres de material, planta, persona, orden y equipo.
 * Filtra por planta (vía sus bodegas), tipo y búsqueda de material (clave o descripción); todos los valores se validan aquí.
 */
export async function movimientosDe(f: { almacen?: string; tipo?: string; q?: string }) {
  const supabase = await createClient();
  const [bod, cat] = await Promise.all([
    supabase.from("bodegas").select("id_bodega, id_almacen, nombre, activo").order("nombre"),
    materialesDe(),
  ]);
  const mat = { data: cat.materiales };
  if (cat.falla) return { movimientos: [] as MovimientoVista[], falla: cat.falla };
  const error = bod.error;
  if (error) return { movimientos: [] as MovimientoVista[], falla: falla(error) };

  const bodegas = (bod.data ?? []) as Bodega[];
  const delAlmacen = esUuid(f.almacen) ? bodegas.filter((b) => b.id_almacen === f.almacen).map((b) => b.id_bodega) : null;
  if (delAlmacen && !delAlmacen.length) return { movimientos: [] as MovimientoVista[], falla: null };

  let q = supabase.from("movimientos_refaccion")
    .select("id, id_bodega, id_material, tipo, cantidad, costo_unitario, id_orden, id_equipo, referencia, nota, usuario_id, fecha, anulado_en, motivo_anulacion, id_anula");
  if (delAlmacen) q = q.in("id_bodega", delAlmacen);
  if (esTipoMovimiento(f.tipo)) q = q.eq("tipo", f.tipo as TipoMovimiento);
  const t = f.q?.trim().toLowerCase().slice(0, 80);
  if (t) {
    const ids = ((mat.data ?? []) as Material[]).filter((m) => (m.clave + " " + m.descripcion).toLowerCase().includes(t)).slice(0, 300).map((m) => m.id_material);
    if (!ids.length) return { movimientos: [] as MovimientoVista[], falla: null as FallaRefacciones | null };
    q = q.in("id_material", ids);
  }
  const { data, error: eMov } = await q.order("fecha", { ascending: false }).order("id", { ascending: false }).limit(LIMITE_MOVIMIENTOS);
  if (eMov) return { movimientos: [] as MovimientoVista[], falla: falla(eMov) };
  const movs = (data ?? []) as Movimiento[];

  const ids = (k: "usuario_id" | "id_orden" | "id_equipo") => [...new Set(movs.map((m) => m[k]).filter((v): v is string => esUuid(v ?? undefined)))];
  const [pers, ords, eqs, alms] = await Promise.all([
    ids("usuario_id").length ? supabase.from("usuarios_perfiles").select("id, nombre").in("id", ids("usuario_id")) : Promise.resolve({ data: [] }),
    ids("id_orden").length ? supabase.from("ordenes_mantenimiento").select("id_orden, folio_ticket").in("id_orden", ids("id_orden")) : Promise.resolve({ data: [] }),
    ids("id_equipo").length ? supabase.from("equipos").select("id_equipo, nombre_equipo").in("id_equipo", ids("id_equipo")) : Promise.resolve({ data: [] }),
    supabase.from("almacenes").select("id_almacen, nombre_almacen"),
  ]);
  const personas = new Map((pers.data ?? []).map((p) => [p.id as string, p.nombre as string]));
  const folios = new Map((ords.data ?? []).map((o) => [o.id_orden as string, o.folio_ticket as string]));
  const equipos = new Map((eqs.data ?? []).map((e) => [e.id_equipo as string, e.nombre_equipo as string]));
  const plantas = new Map((alms.data ?? []).map((a) => [a.id_almacen as string, a.nombre_almacen as string]));
  const materiales = new Map(((mat.data ?? []) as Material[]).map((m) => [m.id_material, m]));
  const plantaDeBodega = new Map(bodegas.map((b) => [b.id_bodega, plantas.get(b.id_almacen) ?? b.nombre]));

  const movimientos = movs.map((m): MovimientoVista => ({
    ...m,
    clave: materiales.get(m.id_material)?.clave ?? "—",
    descripcion: materiales.get(m.id_material)?.descripcion ?? "Material desconocido",
    unidad: materiales.get(m.id_material)?.unidad ?? "",
    planta: plantaDeBodega.get(m.id_bodega) ?? "—",
    persona: m.usuario_id ? personas.get(m.usuario_id) ?? null : null,
    folio_orden: m.id_orden ? folios.get(m.id_orden) ?? null : null,
    equipo: m.id_equipo ? equipos.get(m.id_equipo) ?? null : null,
  }));
  return { movimientos, falla: null as FallaRefacciones | null };
}

/** Órdenes abiertas y equipos de una planta, para el destino de una salida de material. */
/** Fabricantes de los equipos de la empresa (para decir a cuáles aplica una refacción), sin repetir y en orden. */
export async function fabricantesDe(): Promise<string[]> {
  const supabase = await createClient();
  const filas = await todasLasPaginas<{ id_equipo: string; fabricante: string | null }>((d, h) =>
    supabase.from("equipos").select("id_equipo, fabricante").not("fabricante", "is", null).order("id_equipo").range(d, h));
  return [...new Set(filas.data.map((x) => (x.fabricante ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
}

export async function destinosDe(almacen: string) {
  if (!esUuid(almacen)) return { ordenes: [], equipos: [] };
  const supabase = await createClient();
  const [e, o] = await Promise.all([
    todasLasPaginas<{ id_equipo: string; nombre_equipo: string; sap_id: string | null; fabricante: string | null; categoria: string | null }>((d, h) =>
      supabase.from("equipos").select("id_equipo, nombre_equipo, sap_id, fabricante, categoria").eq("id_almacen", almacen).neq("estatus", "baja")
        .order("nombre_equipo").order("id_equipo").range(d, h)),
    supabase.from("ordenes_mantenimiento").select("id_orden, folio_ticket, id_equipo, id_almacen")
      .in("estatus_orden", ESTADOS_ABIERTOS).order("folio_ticket", { ascending: false }).limit(500),
  ]);
  const equipos = e.data;
  const delaPlanta = new Set(equipos.map((x) => x.id_equipo));
  const nombre = new Map(equipos.map((x) => [x.id_equipo, x.nombre_equipo]));
  const ordenes = ((o.data ?? []) as { id_orden: string; folio_ticket: string; id_equipo: string | null; id_almacen: string | null }[])
    .filter((x) => x.id_almacen === almacen || (x.id_equipo && delaPlanta.has(x.id_equipo)))
    .map((x) => ({ id: x.id_orden, folio: x.folio_ticket, equipo: x.id_equipo ? nombre.get(x.id_equipo) ?? null : null }));
  return { ordenes, equipos: equipos.map((x) => ({ id: x.id_equipo, nombre: x.nombre_equipo, sap: x.sap_id, fabricante: x.fabricante, categoria: x.categoria })) };
}


/** Gasto en refacciones de un equipo: salidas menos devoluciones, a costo del movimiento. */
export type GastoEquipo = { importe: number; piezas: number; salidas: number; ultima: string };

/**
 * Gasto en refacciones por equipo en los últimos `dias` (de una planta o de todas las visibles). Las salidas sin
 * equipo (uso general y las cargadas antes de que se pidiera) quedan en `sinEquipo`.
 */
export async function gastoPorEquipo({ almacen, dias = 90 }: { almacen?: string; dias?: number } = {}) {
  const supabase = await createClient();
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  let ids: string[] | null = null;
  if (esUuid(almacen)) {
    const { data } = await supabase.from("bodegas").select("id_bodega").eq("id_almacen", almacen);
    ids = (data ?? []).map((b) => b.id_bodega as string);
  }
  const vacio = { porEquipo: new Map<string, GastoEquipo>(), sinEquipo: { importe: 0, piezas: 0, salidas: 0 }, falla: null as FallaRefacciones | null };
  if (ids && !ids.length) return vacio;
  const { data, error } = await todasLasPaginas<{ id: string; id_equipo: string | null; tipo: string; cantidad: number; costo_unitario: number | null; fecha: string }>((d, h) => {
    let q = supabase.from("movimientos_refaccion").select("id, id_equipo, tipo, cantidad, costo_unitario, fecha")
      .in("tipo", ["salida", "devolucion"]).is("anulado_en", null).gte("fecha", desde);
    if (ids) q = q.in("id_bodega", ids);
    return q.order("fecha").order("id").range(d, h);
  });
  if (error) return { ...vacio, falla: falla(error) };
  for (const m of data) {
    // La salida viene en negativo y la devolución en positivo: el gasto es lo que salió menos lo que regresó.
    const piezas = -Number(m.cantidad);
    const importe = piezas * Number(m.costo_unitario ?? 0);
    const esSalida = m.tipo === "salida";
    if (!m.id_equipo) {
      if (esSalida) { vacio.sinEquipo.importe += importe; vacio.sinEquipo.piezas += piezas; vacio.sinEquipo.salidas += 1; }
      continue;
    }
    const g = vacio.porEquipo.get(m.id_equipo) ?? { importe: 0, piezas: 0, salidas: 0, ultima: m.fecha };
    g.importe += importe; g.piezas += piezas; if (esSalida) g.salidas += 1;
    if (m.fecha > g.ultima) g.ultima = m.fecha;
    vacio.porEquipo.set(m.id_equipo, g);
  }
  return vacio;
}

/** Piezas que salieron por semana (lunes a domingo) en las últimas `semanas`, para la gráfica de consumo. */
export async function consumoSemanal(almacen: string | undefined, semanas = 12) {
  const supabase = await createClient();
  const hoy = new Date();
  const lunes = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() - ((hoy.getUTCDay() + 6) % 7)));
  const inicio = new Date(lunes.getTime() - (semanas - 1) * 7 * 86_400_000);
  let ids: string[] | null = null;
  if (esUuid(almacen)) {
    const { data } = await supabase.from("bodegas").select("id_bodega").eq("id_almacen", almacen);
    ids = (data ?? []).map((b) => b.id_bodega as string);
    if (!ids.length) return { semanas: [] as { desde: string; piezas: number; salidas: number }[], falla: null as FallaRefacciones | null };
  }
  const { data, error } = await todasLasPaginas<{ id: string; fecha: string; cantidad: number }>((d, h) => {
    let q = supabase.from("movimientos_refaccion").select("id, fecha, cantidad").eq("tipo", "salida").is("anulado_en", null).gte("fecha", inicio.toISOString());
    if (ids) q = q.in("id_bodega", ids);
    return q.order("fecha").order("id").range(d, h);
  });
  if (error) return { semanas: [], falla: falla(error) };
  const cubos = new Map<string, { piezas: number; salidas: number }>();
  for (let i = 0; i < semanas; i++) cubos.set(new Date(inicio.getTime() + i * 7 * 86_400_000).toISOString().slice(0, 10), { piezas: 0, salidas: 0 });
  for (const m of data) {
    const f = new Date(m.fecha);
    const l = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate() - ((f.getUTCDay() + 6) % 7))).toISOString().slice(0, 10);
    const c = cubos.get(l);
    if (c) { c.piezas += Math.abs(Number(m.cantidad)); c.salidas += 1; }
  }
  return { semanas: [...cubos].map(([desde, v]) => ({ desde, ...v })), falla: null as FallaRefacciones | null };
}



/**
 * Movimientos de los últimos días por planta: entradas, salidas, los de hoy y lo que más sale (por material).
 * Una sola lectura para el Resumen del almacén; la suma de todas las plantas se arma en quien la llama.
 */
export async function movimientosPorPlanta(zona: string, dias = 30) {
  const supabase = await createClient();
  const ahora = new Date();
  const desde = new Date(ahora.getTime() - dias * 86_400_000).toISOString();
  const partes = new Intl.DateTimeFormat("en-GB", { timeZone: zona, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(ahora);
  const n = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0) % 24;
  const medianoche = ahora.getTime() - ((n("hour") * 60 + n("minute")) * 60 + n("second")) * 1000;
  const [bod, mov] = await Promise.all([
    supabase.from("bodegas").select("id_bodega, id_almacen"),
    todasLasPaginas<{ id: string; id_bodega: string; id_material: string; tipo: string; cantidad: number; fecha: string }>((d, h) =>
      supabase.from("movimientos_refaccion").select("id, id_bodega, id_material, tipo, cantidad, fecha").is("anulado_en", null).is("id_anula", null).gte("fecha", desde)
        .order("fecha").order("id").range(d, h)),
  ]);
  const planta = new Map((bod.data ?? []).map((b) => [b.id_bodega as string, b.id_almacen as string]));
  type Acum = { entradas: number; movsEntradas: number; salidas: number; movsSalidas: number; hoy: number; porMaterial: Map<string, number> };
  const nuevo = (): Acum => ({ entradas: 0, movsEntradas: 0, salidas: 0, movsSalidas: 0, hoy: 0, porMaterial: new Map() });
  const porPlanta = new Map<string, Acum>();
  for (const m of mov.data) {
    const p = planta.get(m.id_bodega);
    if (!p) continue;
    const a = porPlanta.get(p) ?? nuevo();
    porPlanta.set(p, a);
    const piezas = Math.abs(Number(m.cantidad));
    if (new Date(m.fecha).getTime() >= medianoche) a.hoy += 1;
    if (m.tipo === "salida") { a.salidas += piezas; a.movsSalidas += 1; a.porMaterial.set(m.id_material, (a.porMaterial.get(m.id_material) ?? 0) + piezas); }
    else if (m.tipo === "entrada" || m.tipo === "devolucion") { a.entradas += piezas; a.movsEntradas += 1; }
  }
  return { porPlanta, falla: falla(bod.error ?? mov.error) };
}

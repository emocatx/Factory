import "server-only";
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
const COLUMNAS_MATERIAL = "id_material, clave, descripcion, unidad, costo_unitario, minimo, maximo, categoria, ubicacion, activo";

/**
 * Existencias por material de una planta (o de todas si no se elige: consolidado por bodega).
 * `almacen` debe venir ya validado con esUuid; cualquier otro valor se ignora.
 */
export async function existenciasDe(almacen?: string) {
  const supabase = await createClient();
  const { data, error } = await todasLasPaginas<Existencia>((d, h) => {
    let q = supabase.from("v_existencias").select(COLUMNAS_EXISTENCIA);
    if (esUuid(almacen)) q = q.eq("id_almacen", almacen);
    return q.order("descripcion").order("id_material").order("id_bodega").range(d, h);
  });
  return { existencias: data, falla: falla(error) };
}

/** Catálogo de materiales (todos, activos o no). */
export async function materialesDe() {
  const supabase = await createClient();
  const { data, error } = await todasLasPaginas<Material>((d, h) =>
    supabase.from("materiales").select(COLUMNAS_MATERIAL).order("clave").order("id_material").range(d, h));
  return { materiales: data, falla: falla(error) };
}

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
  const [bod, mat] = await Promise.all([
    supabase.from("bodegas").select("id_bodega, id_almacen, nombre, activo").order("nombre"),
    todasLasPaginas<Material>((d, h) => supabase.from("materiales").select("id_material, clave, descripcion, unidad").order("id_material").range(d, h)),
  ]);
  const error = bod.error ?? mat.error;
  if (error) return { movimientos: [] as MovimientoVista[], falla: falla(error) };

  const bodegas = (bod.data ?? []) as Bodega[];
  const delAlmacen = esUuid(f.almacen) ? bodegas.filter((b) => b.id_almacen === f.almacen).map((b) => b.id_bodega) : null;
  if (delAlmacen && !delAlmacen.length) return { movimientos: [] as MovimientoVista[], falla: null };

  let q = supabase.from("movimientos_refaccion")
    .select("id, id_bodega, id_material, tipo, cantidad, costo_unitario, id_orden, id_equipo, referencia, nota, usuario_id, fecha");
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
export async function destinosDe(almacen: string) {
  if (!esUuid(almacen)) return { ordenes: [], equipos: [] };
  const supabase = await createClient();
  const [e, o] = await Promise.all([
    todasLasPaginas<{ id_equipo: string; nombre_equipo: string; sap_id: string | null }>((d, h) =>
      supabase.from("equipos").select("id_equipo, nombre_equipo, sap_id").eq("id_almacen", almacen).neq("estatus", "baja")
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
  return { ordenes, equipos: equipos.map((x) => ({ id: x.id_equipo, nombre: x.nombre_equipo, sap: x.sap_id })) };
}

/** Movimientos registrados hoy (en la zona horaria de la empresa), de una planta o de todas. */
export async function movimientosHoy(zona: string, almacen?: string) {
  const supabase = await createClient();
  const ahora = new Date();
  // Medianoche local: se resta lo que lleva transcurrido el día en la zona de la empresa.
  const partes = new Intl.DateTimeFormat("en-GB", { timeZone: zona, hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(ahora);
  const n = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0) % 24;
  const desde = new Date(ahora.getTime() - ((n("hour") * 60 + n("minute")) * 60 + n("second")) * 1000);
  let ids: string[] | null = null;
  if (esUuid(almacen)) {
    const { data } = await supabase.from("bodegas").select("id_bodega").eq("id_almacen", almacen);
    ids = (data ?? []).map((b) => b.id_bodega as string);
    if (!ids.length) return { total: 0, falla: null as FallaRefacciones | null };
  }
  let q = supabase.from("movimientos_refaccion").select("id", { count: "exact", head: true }).gte("fecha", desde.toISOString());
  if (ids) q = q.in("id_bodega", ids);
  const { count, error } = await q;
  return { total: count ?? 0, falla: falla(error) };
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
    let q = supabase.from("movimientos_refaccion").select("id, fecha, cantidad").eq("tipo", "salida").gte("fecha", inicio.toISOString());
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

/** Piezas y número de salidas de los últimos `dias` por planta (para el resumen global del almacén). */
export async function salidasPorPlanta(dias = 30) {
  const supabase = await createClient();
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const [bod, mov] = await Promise.all([
    supabase.from("bodegas").select("id_bodega, id_almacen"),
    todasLasPaginas<{ id: string; id_bodega: string; cantidad: number }>((d, h) =>
      supabase.from("movimientos_refaccion").select("id, id_bodega, cantidad").eq("tipo", "salida").gte("fecha", desde)
        .order("fecha").order("id").range(d, h)),
  ]);
  const error = bod.error ?? mov.error;
  const planta = new Map((bod.data ?? []).map((b) => [b.id_bodega as string, b.id_almacen as string]));
  const porPlanta = new Map<string, { piezas: number; salidas: number }>();
  for (const m of mov.data) {
    const p = planta.get(m.id_bodega);
    if (!p) continue;
    const c = porPlanta.get(p) ?? { piezas: 0, salidas: 0 };
    c.piezas += Math.abs(Number(m.cantidad)); c.salidas += 1;
    porPlanta.set(p, c);
  }
  return { porPlanta, falla: falla(error) };
}

/**
 * Lo que entró y salió en los últimos días y los materiales que más salen, de toda la empresa o de una planta.
 * Una sola lectura de movimientos para el resumen del almacén.
 */
export async function resumenMovimientos(almacen: string | undefined, dias = 30) {
  const supabase = await createClient();
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const [bod, mov] = await Promise.all([
    supabase.from("bodegas").select("id_bodega, id_almacen"),
    todasLasPaginas<{ id: string; id_bodega: string; id_material: string; tipo: string; cantidad: number }>((d, h) =>
      supabase.from("movimientos_refaccion").select("id, id_bodega, id_material, tipo, cantidad").in("tipo", ["entrada", "salida", "devolucion"])
        .gte("fecha", desde).order("fecha").order("id").range(d, h)),
  ]);
  const planta = new Map((bod.data ?? []).map((b) => [b.id_bodega as string, b.id_almacen as string]));
  const r = { entradas: { piezas: 0, movs: 0 }, salidas: { piezas: 0, movs: 0 }, porMaterial: new Map<string, number>() };
  for (const m of mov.data) {
    if (esUuid(almacen) && planta.get(m.id_bodega) !== almacen) continue;
    const piezas = Math.abs(Number(m.cantidad));
    if (m.tipo === "salida") {
      r.salidas.piezas += piezas; r.salidas.movs += 1;
      r.porMaterial.set(m.id_material, (r.porMaterial.get(m.id_material) ?? 0) + piezas);
    } else { r.entradas.piezas += piezas; r.entradas.movs += 1; }
  }
  return { ...r, falla: falla(bod.error ?? mov.error) };
}

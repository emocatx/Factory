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

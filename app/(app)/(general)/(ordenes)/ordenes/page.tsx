import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { catalogos, tecnicos as listaTecnicos } from "@/lib/datos";
import { esUuid, ordenesDelAlmacen } from "@/lib/filtros";
import { ESTADOS, puedeAsignar, puedeAtender } from "@/lib/catalogos";
import { BarraFiltros } from "@/components/BarraFiltros";
import { PanelOrdenes } from "./PanelOrdenes";
import type { EstatusOrden, OrdenDetalle } from "@/lib/tipos";

export const metadata = { title: "Órdenes" };

export default async function OrdenesAbiertas({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; estado?: string; orden?: string; almacen?: string; periodo?: string }>;
}) {
  const { perfil, tenant } = await obtenerSesion();
  const f = await searchParams;

  const almacen = esUuid(f.almacen) ? f.almacen : null;
  const supabase = await createClient();
  const cat = await catalogos();
  let q = supabase
    .from("v_ordenes_detalle")
    .select("*")
    .in("estatus_orden", ["pendiente", "asignada", "en_proceso"])
    .order("prioridad", { ascending: true })
    .order("fecha_ingreso", { ascending: true })
    .limit(300);
  if (f.estado && f.estado in ESTADOS) q = q.eq("estatus_orden", f.estado as EstatusOrden);
  if (almacen) q = q.or(ordenesDelAlmacen(almacen, cat.equipos));
  const [{ data }, tecnicos] = await Promise.all([q, puedeAsignar(perfil.rol) || puedeAtender(perfil.rol) ? listaTecnicos() : []]);
  const conEquipos = new Set(cat.equipos.map((e) => e.id_almacen));
  const almacenes = cat.almacenes.filter((a) => conEquipos.has(a.id_almacen));
  const nombreAlmacen = almacenes.find((a) => a.id_almacen === almacen)?.nombre_almacen;

  let ordenes = (data ?? []) as OrdenDetalle[];
  // prioridad: alta primero (el enum ordena baja<media<alta, así que invertimos aquí)
  const peso = { alta: 0, media: 1, baja: 2 } as const;
  ordenes = ordenes.sort((a, b) => peso[a.prioridad] - peso[b.prioridad] || a.fecha_ingreso.localeCompare(b.fecha_ingreso));
  const t = f.q?.trim().toLowerCase();
  if (t) {
    ordenes = ordenes.filter((o) =>
      [o.folio_ticket, o.nombre_equipo, o.sap_id, o.serie, o.solicitante_nombre, o.nombre_almacen].some((v) => v?.toLowerCase().includes(t)),
    );
  }

  return (
    <>
      <BarraFiltros
        resumen={`${ordenes.length} ${ordenes.length === 1 ? "orden abierta" : "órdenes abiertas"}${nombreAlmacen ? ` en ${nombreAlmacen}` : ""}`}
        almacenes={almacenes}
        valores={{ q: f.q, estado: f.estado, almacen: f.almacen, periodo: f.periodo }}
        mostrarPeriodo={false}
        mostrarBusqueda
        estados={[{ v: "pendiente", t: "Pendiente" }, { v: "asignada", t: "Asignada" }, { v: "en_proceso", t: "En proceso" }]}
      />
      <PanelOrdenes
        ordenes={ordenes}
        seleccion={esUuid(f.orden) ? f.orden : null}
        rol={perfil.rol}
        miId={perfil.id}
        tz={tenant.zona_horaria}
        tecnicos={tecnicos.map((x) => ({ id: x.id, nombre: x.nombre, almacenes: x.almacenes, todos: x.todos }))}
        origenes={cat.origenes}
        modos={cat.modos}
      />
    </>
  );
}

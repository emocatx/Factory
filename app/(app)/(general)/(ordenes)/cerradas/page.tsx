import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { catalogos } from "@/lib/datos";
import { esUuid, ordenesDelAlmacen, rangoPeriodo } from "@/lib/filtros";

import { fechaHora, horas } from "@/lib/formato";
import { ChipEstado, Segmentado, Vacio } from "@/components/ui";
import { puedePlanear } from "@/lib/catalogos";
import { ValidarOrden } from "./ValidarOrden";
import { BarraFiltros } from "@/components/BarraFiltros";
import type { OrdenDetalle } from "@/lib/tipos";

export const metadata = { title: "Órdenes cerradas" };

/** Tiempo de atención de inicio a cierre ("33 min", "1 h 05 min"); lo mismo cuenta para cada participante. */
function tiempoAtencion(inicio: string | null, cierre: string | null) {
  if (!inicio || !cierre) return "";
  const min = Math.round((new Date(cierre).getTime() - new Date(inicio).getTime()) / 60000);
  if (!Number.isFinite(min) || min < 0) return "";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** Solo lo que muestra la tabla y lo que usa la búsqueda. */
const COLUMNAS = "id_orden, folio_ticket, estatus_orden, fecha_ingreso, fecha_inicio, fecha_cierre, nombre_asignado, tiempo_paro_horas, notas_cierre, motivo_cancelacion, nombre_equipo, nombre_almacen, nombre_modo, nombre_origen, sap_id, serie, solicitante_nombre";

export default async function Cerradas({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; periodo?: string; estado?: string; almacen?: string; validacion?: string }>;
}) {
  const { tenant, perfil } = await obtenerSesion();
  const planea = puedePlanear(perfil.rol);
  const f = await searchParams;
  const { periodo, desde } = rangoPeriodo(f.periodo, "todo");
  const almacen = esUuid(f.almacen) ? f.almacen : null;
  const supabase = await createClient();
  const cat = await catalogos();

  let q = supabase.from("v_ordenes_detalle").select(COLUMNAS)
    .in("estatus_orden", f.estado === "cancelada" ? ["cancelada"] : f.estado === "cerrada" ? ["cerrada"] : ["cerrada", "cancelada"])
    .order("fecha_ingreso", { ascending: false }).limit(300);
  if (desde) q = q.gte("fecha_ingreso", desde);
  if (almacen) q = q.or(ordenesDelAlmacen(almacen, cat.equipos));
  const { data } = await q;
  const conEquipos = new Set(cat.equipos.map((e) => e.id_almacen));
  const almacenes = cat.almacenes.filter((a) => conEquipos.has(a.id_almacen));
  const nombreAlmacen = almacenes.find((a) => a.id_almacen === almacen)?.nombre_almacen;
  let ordenes = (data ?? []) as OrdenDetalle[];
  const t = f.q?.trim().toLowerCase();
  if (t) ordenes = ordenes.filter((o) => [o.folio_ticket, o.nombre_equipo, o.sap_id, o.serie, o.solicitante_nombre].some((v) => v?.toLowerCase().includes(t)));

  // Validación de planeación: quién y cuándo, solo de las órdenes que se muestran.
  const { data: val } = ordenes.length
    ? await supabase.from("validaciones_orden").select("id_orden, validada_por, validada_en, nota").in("id_orden", ordenes.map((o) => o.id_orden))
    : { data: [] };
  const validaciones = new Map((val ?? []).map((v) => [v.id_orden as string, v]));
  // Quiénes participaron en cada orden (todos cuentan el mismo tiempo de inicio a cierre).
  const { data: part } = ordenes.length
    ? await supabase.from("orden_tecnicos").select("id_orden, usuario_id, tipo_tiempo").in("id_orden", ordenes.map((o) => o.id_orden))
    : { data: [] };
  const extra = new Set((part ?? []).filter((p) => p.tipo_tiempo === "extra").map((p) => p.id_orden as string));
  const equipoDe = new Map<string, string[]>();
  for (const p of part ?? []) equipoDe.set(p.id_orden as string, [...(equipoDe.get(p.id_orden as string) ?? []), p.usuario_id as string]);
  const quienes = new Map<string, string>();
  const ids = [...new Set([...(val ?? []).map((v) => v.validada_por as string), ...(part ?? []).map((p) => p.usuario_id as string)])];
  if (ids.length) {
    const { data: personas } = await supabase.from("usuarios_perfiles").select("id, nombre").in("id", ids);
    for (const p of personas ?? []) quienes.set(p.id as string, p.nombre as string);
  }
  const filtroVal = f.validacion === "pendientes" || f.validacion === "validadas" ? f.validacion : "todas";
  // Cancelada no se valida: con el filtro solo cuentan las cerradas.
  if (filtroVal === "pendientes") ordenes = ordenes.filter((o) => o.estatus_orden === "cerrada" && !validaciones.has(o.id_orden));
  if (filtroVal === "validadas") ordenes = ordenes.filter((o) => validaciones.has(o.id_orden));
  const enlaceVal = (v: string) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries({ q: f.q, periodo: f.periodo, estado: f.estado, almacen: f.almacen }).filter(([, x]) => x) as [string, string][]), ...(v === "todas" ? {} : { validacion: v }) })}`;

  return (
    <>
      <BarraFiltros
        resumen={`${ordenes.length}${nombreAlmacen ? ` de ${nombreAlmacen}` : ""} en ${periodo.t.toLowerCase()}`}
        almacenes={almacenes}
        valores={{ q: f.q, periodo: f.periodo, estado: f.estado, almacen: f.almacen }}
        periodoDefecto="todo"
        mostrarBusqueda
        estados={[{ v: "cerrada", t: "Cerrada" }, { v: "cancelada", t: "Cancelada" }]}
      />
      <div className="mb-4">
        <Segmentado etiqueta="Validación de planeación" actual={filtroVal} scroll={false}
          opciones={[{ v: "todas", t: "Todas", href: enlaceVal("todas") }, { v: "pendientes", t: "Por validar", href: enlaceVal("pendientes") }, { v: "validadas", t: "Validadas", href: enlaceVal("validadas") }]} />
      </div>
      {ordenes.length === 0 ? (
        <Vacio titulo="Sin solicitudes cerradas en este periodo">Amplía el periodo o quita filtros.</Vacio>
      ) : (
        <div className="caja-panel entrar entrar-3 overflow-x-auto">
          <table className="w-full min-w-[1040px] text-[15px]">
            <thead className="text-left text-sm text-suave">
              <tr>
                {["Folio", "Equipo", "Falla", "Ingreso", "Cierre", "Paro", "Estado", "Planeación"].map((h, i) => (
                  <th key={h} className={`px-5 pb-2 pt-4 font-medium ${i === 5 ? "text-right" : ""}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ordenes.map((o) => (
                <tr key={o.id_orden} className="align-top odd:bg-papel/60">
                  <td className="px-5 py-3"><span className="folio">{o.folio_ticket}</span></td>
                  <td className="px-5 py-3">
                    <p className="font-medium">{o.nombre_equipo}</p>
                    <p className="text-sm text-suave">{o.nombre_almacen}</p>
                    {o.notas_cierre && <p className="mt-1 max-w-sm text-sm">{o.notas_cierre}</p>}
                    {(() => {
                      if (o.estatus_orden !== "cerrada") return null;
                      const nombres = (equipoDe.get(o.id_orden) ?? []).map((id) => quienes.get(id) ?? "Técnico");
                      if (!nombres.length && o.nombre_asignado) nombres.push(o.nombre_asignado);
                      if (!nombres.length) return null;
                      const t = tiempoAtencion(o.fecha_inicio, o.fecha_cierre);
                      return (
                        <p className="mt-1 max-w-sm text-sm text-suave">
                          {nombres.join(", ")}{t ? ` · ${t}${nombres.length > 1 ? " c/u" : ""}` : ""}
                          {extra.has(o.id_orden) && <span className="chip ml-2 bg-alerta-suave text-alerta-texto">Tiempo extra</span>}
                        </p>
                      );
                    })()}
                    {o.motivo_cancelacion && <p className="mt-1 max-w-sm text-sm text-suave">Cancelada: {o.motivo_cancelacion}</p>}
                  </td>
                  <td className="px-5 py-3"><p>{o.nombre_modo ?? "—"}</p><p className="text-sm text-suave">{o.nombre_origen ?? ""}</p></td>
                  <td className="px-5 py-3 tabular-nums">{fechaHora(o.fecha_ingreso, tenant.zona_horaria)}</td>
                  <td className="px-5 py-3 tabular-nums">{fechaHora(o.fecha_cierre, tenant.zona_horaria)}</td>
                  <td className="px-5 py-3 text-right font-semibold tabular-nums">{horas(o.tiempo_paro_horas)}</td>
                  <td className="px-5 py-3"><ChipEstado e={o.estatus_orden} /></td>
                  <td className="px-5 py-3">
                    {(() => {
                      const v = validaciones.get(o.id_orden);
                      if (o.estatus_orden !== "cerrada") return <span className="text-suave">—</span>;
                      return (
                        <>
                          {v ? (
                            <>
                              <span className="chip bg-ok-suave text-ok-texto">Validada</span>
                              <p className="mt-1 text-sm text-suave">{quienes.get(v.validada_por as string) ?? "Planeación"} · {fechaHora(v.validada_en as string, tenant.zona_horaria)}</p>
                            </>
                          ) : <span className="chip bg-alerta-suave text-alerta-texto">Por validar</span>}
                          {planea && <ValidarOrden id={o.id_orden} validada={!!v} puedeQuitar={perfil.rol === "admin"} />}
                        </>
                      );
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-6 text-sm text-suave">¿Buscas movimientos de todas las plantas? <Link href="/historial" className="underline">Ver historial completo</Link>.</p>
    </>
  );
}

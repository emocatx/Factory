import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { puedeAcciones, puedeAdministrar, puedeAsignar, puedeAtender, puedeSolicitar } from "@/lib/catalogos";
import { Subequipos, type SubequipoFila } from "@/components/equipos/Subequipos";
import { catalogos, tecnicos as listaTecnicos } from "@/lib/datos";
import { hoyMx } from "@/lib/planes";
import { responsablesPrograma } from "@/lib/programaDatos";
import { ServicioEnCampo, type ServicioQr } from "@/components/planes/ServicioEnCampo";
import { OrdenAbiertaQr } from "@/components/ordenes/OrdenAbiertaQr";
import type { OrdenDetalle } from "@/lib/tipos";
import { esCodigoEquipo } from "@/lib/qr";
import { Aviso, ChipEquipo, Encabezado, Seccion, Vacio } from "@/components/ui";
import type { EstatusEquipo } from "@/lib/tipos";

export const metadata = { title: "Equipo" };

const ESTATUS: Record<string, string> = {
  pendiente: "Pendiente", asignada: "Asignada", en_proceso: "En proceso", cerrada: "Cerrada", cancelada: "Cancelada",
};
const ABIERTAS = ["pendiente", "asignada", "en_proceso"];

/** Destino del QR de la etiqueta: el equipo con lo que se hace en campo. Pide iniciar sesión (lo hace el middleware). */
export default async function EquipoPorQr({ params }: { params: Promise<{ codigo: string }> }) {
  const codigo = (await params).codigo.toUpperCase();
  if (!esCodigoEquipo(codigo)) notFound();
  const { perfil, tenant } = await obtenerSesion();
  const supabase = await createClient();
  const { data: e } = await supabase.from("equipos")
    .select("id_equipo, id_almacen, nombre_equipo, sap_id, serie, modelo, estatus, propiedad")
    .eq("codigo_qr", codigo).maybeSingle();
  // La RLS decide qué equipos ve cada persona: uno de otra empresa o planta se ve igual que uno que no existe.
  if (!e) notFound();

  const [cat, { data: ordenes }, { data: servicios }, personas, { data: detalle }] = await Promise.all([
    catalogos({ equipos: false }),
    supabase.from("ordenes_mantenimiento")
      .select("id_orden, folio_ticket, estatus_orden, fecha_ingreso, descripcion_falla")
      .eq("id_equipo", e.id_equipo).order("fecha_ingreso", { ascending: false }).limit(5),
    // Lo que toca hacer: lo que está en ejecución, lo vencido, lo de hoy y lo próximo (la RLS recorta por planta).
    supabase.from("v_programa")
      .select("id, plan, fecha_programada, estatus, vencido, responsable, id_responsable, iniciado_en")
      .eq("id_equipo", e.id_equipo).in("estatus", ["programado", "asignado", "en_ejecucion", "reprogramado"])
      .order("fecha_programada").limit(20),
    responsablesPrograma(),
    // La orden abierta completa (la que detiene el equipo), para iniciarla y liberarla desde aquí.
    supabase.from("v_ordenes_detalle").select("*").eq("id_equipo", e.id_equipo).in("estatus_orden", ABIERTAS)
      .order("fecha_ingreso", { ascending: false }).limit(1).maybeSingle(),
  ]);
  // Componentes del andén (si los tiene) y, para Planeación, supervisión y coordinación, su acción por hacer abierta.
  const { data: subs } = await supabase.from("subequipos")
    .select("id_subequipo, nombre, sap_id, serie, estado, nota").eq("id_equipo", e.id_equipo).order("nombre");
  const verAcciones = puedeAcciones(perfil.rol);
  const { data: accs } = verAcciones && (subs ?? []).length
    ? await supabase.from("acciones_pendientes").select("id_subequipo, tipo").eq("id_equipo", e.id_equipo).in("estado", ["abierta", "en_proceso"])
    : { data: [] as { id_subequipo: string | null; tipo: string }[] };
  const ETQ_ACCION: Record<string, string> = { cotizar: "cotizar", comprar: "comprar", valorar: "valorar", reparar: "reparar", refaccion: "refacción" };
  const filasSub: SubequipoFila[] = (subs ?? []).map((s) => ({
    id: s.id_subequipo, nombre: s.nombre, sap_id: s.sap_id, serie: s.serie, estado: s.estado as SubequipoFila["estado"], nota: s.nota,
    accion: (accs ?? []).filter((a) => a.id_subequipo === s.id_subequipo).map((a) => ETQ_ACCION[a.tipo] ?? a.tipo).join(", ") || null,
  }));
  const hoy = hoyMx();
  const abiertos = servicios ?? [];
  // Primero lo que ya está en ejecución; luego lo vencido o de hoy; si no, lo próximo.
  const servicio = abiertos.find((s) => s.estatus === "en_ejecucion")
    ?? abiertos.find((s) => s.fecha_programada <= hoy) ?? abiertos[0] ?? null;
  const toca: "hoy" | "vencido" | "proximo" = !servicio ? "proximo"
    : servicio.fecha_programada === hoy || servicio.estatus === "en_ejecucion" ? "hoy"
    : servicio.fecha_programada < hoy ? "vencido" : "proximo";
  const editor = puedeAsignar(perfil.rol);
  const puedeIniciar = !!servicio && e.estatus !== "baja" && (editor || (perfil.rol === "tecnico" && servicio.id_responsable === perfil.id));
  const accionable = !!servicio && toca !== "proximo" && puedeIniciar;
  const planta = cat.almacenes.find((a) => a.id_almacen === e.id_almacen)?.nombre_almacen;
  const abierta = (ordenes ?? []).find((o) => ABIERTAS.includes(o.estatus_orden));
  const fecha = (v: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: tenant.zona_horaria }).format(new Date(v));
  const puedeFalla = puedeSolicitar(perfil.rol) && e.estatus !== "baja" && !abierta;

  return (
    <>
      <Encabezado titulo={e.nombre_equipo}
        sub={[planta, e.sap_id && `SAP ${e.sap_id}`, e.serie && `Serie ${e.serie}`, e.modelo].filter(Boolean).join(" · ")}>
        <ChipEquipo e={e.estatus as EstatusEquipo} />
      </Encabezado>

      {abierta && !detalle && (
        <div className="mb-5"><Aviso tono="paro">Detenido con la orden {abierta.folio_ticket} ({ESTATUS[abierta.estatus_orden].toLowerCase()}). No admite otra falla hasta que se libere.</Aviso></div>
      )}
      {abierta && detalle && (
        <>
          <div className="mb-5"><Aviso tono="paro">Equipo detenido. No admite otra falla hasta que se libere esta orden.</Aviso></div>
          <OrdenAbiertaQr o={detalle as OrdenDetalle} origenes={cat.origenes} modos={cat.modos} atiende={puedeAtender(perfil.rol)} zona={tenant.zona_horaria}
            personas={puedeAtender(perfil.rol) ? (await listaTecnicos()).map((x) => ({ id: x.id, nombre: x.nombre, almacenes: x.almacenes, todos: x.todos })) : undefined} yo={perfil.id} />
        </>
      )}
      {e.estatus === "baja" && <div className="mb-5"><Aviso tono="alerta">Este equipo está de baja.</Aviso></div>}

      {servicio && (
        <ServicioEnCampo
          servicio={{ id: servicio.id, plan: servicio.plan, fecha: servicio.fecha_programada, estatus: servicio.estatus as ServicioQr["estatus"],
            vencido: servicio.vencido, responsable: servicio.responsable, iniciado_en: servicio.iniciado_en }}
          toca={toca} puedeIniciar={puedeIniciar} personas={personas.map((p) => ({ id: p.id, nombre: p.nombre }))}
          yo={perfil.id} zona={tenant.zona_horaria} />
      )}

      <div className="entrar flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {puedeFalla && (
          <Link href={`/registro?equipo=${e.id_equipo}`} className={`${accionable ? "btn-sec" : "btn-primario"} min-h-12 sm:min-w-56`}>Registrar falla</Link>
        )}
        <Link href="/ordenes" className="btn-sec min-h-12 sm:min-w-56">Ver órdenes</Link>
        {puedeAdministrar(perfil.rol) && (
          <Link href={`/equipos/etiquetas?equipo=${e.id_equipo}`} className="btn-sec min-h-12 sm:min-w-56">Etiqueta QR</Link>
        )}
      </div>

      {filasSub.length > 0 && (
        <Seccion titulo="Componentes del andén" sub="Cortina, gancho y rampa de este andén. Elige a cuál se refiere la falla o anota si está dañado o si el andén no lo tiene.">
          <Subequipos equipo={e.id_equipo} filas={filasSub} puedeFalla={puedeFalla}
            puedeMarcar={puedeAtender(perfil.rol) || puedeAsignar(perfil.rol) || verAcciones} />
        </Seccion>
      )}

      <Seccion titulo="Últimas órdenes" sub="Las cinco más recientes de este equipo.">
        {(ordenes ?? []).length === 0 ? (
          <Vacio titulo="Sin órdenes">Este equipo no tiene fallas registradas.</Vacio>
        ) : (
          <ul className="caja-panel divide-y divide-papel">
            {(ordenes ?? []).map((o) => (
              <li key={o.id_orden} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-[15px]">
                <span className="min-w-0">
                  <span className="font-mono font-medium">{o.folio_ticket}</span>
                  <span className="text-suave"> · {fecha(o.fecha_ingreso)}</span>
                  <span className="block truncate text-[14px] text-suave">{o.descripcion_falla}</span>
                </span>
                <span className="font-medium">{ESTATUS[o.estatus_orden] ?? o.estatus_orden}</span>
              </li>
            ))}
          </ul>
        )}
      </Seccion>
    </>
  );
}

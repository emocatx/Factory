import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { catalogos, todasLasPaginas } from "@/lib/datos";
import { esUuid } from "@/lib/filtros";
import { SOLO_EQUIPOS } from "@/lib/inmueble";
import { puedeAdministrar } from "@/lib/catalogos";
import { Aviso, Encabezado } from "@/components/ui";
import type { Equipo } from "@/lib/tipos";
import { BotonNuevoEquipo, TablaEquipos, type FiltrosEquipos } from "@/components/equipos/TablaEquipos";
import { leerPropiedad } from "@/lib/equipos";
import { gastoPorEquipo } from "@/lib/refaccionesDatos";

export const metadata = { title: "Equipos" };

export default async function Equipos({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; editar?: string; ok?: string; error?: string; bajas?: string; estatus?: string; propiedad?: string; planta?: string; sap?: string; tipo?: string }>;
}) {
  const { perfil } = await obtenerSesion();
  if (!puedeAdministrar(perfil.rol)) redirect(`/ordenes`);
  const f = await searchParams;
  const supabase = await createClient();
  // Se traen todos (también las bajas) y se filtra en el navegador: buscar y filtrar responden al escribir.
  // Las órdenes abiertas van en la misma vuelta para avisar en la ventana antes de mover o dar de baja.
  const [cat, { data }, { data: abiertasData }, gasto] = await Promise.all([catalogos(), todasLasPaginas<Equipo>((desde, hasta) => supabase.from("equipos")
    .select("id_equipo, id_almacen, sap_id, serie, clave_id, nombre_equipo, estatus, propiedad, modelo, fabricante, proveedor, categoria").or(SOLO_EQUIPOS)
    .order("nombre_equipo").order("id_equipo").range(desde, hasta)),
  todasLasPaginas<{ id_equipo: string | null }>((desde, hasta) => supabase.from("ordenes_mantenimiento")
    .select("id_equipo").in("estatus_orden", ["pendiente", "asignada", "en_proceso"]).order("id_orden").range(desde, hasta)),
  gastoPorEquipo({ dias: 365 })]);
  // Gasto en refacciones de los últimos 12 meses, para la ventana de cada equipo.
  const gastos: Record<string, { importe: number; salidas: number }> = {};
  for (const [id, g] of gasto.porEquipo) gastos[id] = { importe: g.importe, salidas: g.salidas };
  const abiertas: Record<string, number> = {};
  for (const o of abiertasData ?? []) if (o.id_equipo) abiertas[o.id_equipo] = (abiertas[o.id_equipo] ?? 0) + 1;
  const plantas = cat.almacenes.map((a) => ({ id: a.id_almacen, nombre: a.nombre_almacen }));
  const inicial: FiltrosEquipos = {
    q: (f.q ?? "").slice(0, 100),
    planta: esUuid(f.planta) && plantas.some((p) => p.id === f.planta) ? f.planta! : "",
    propiedad: leerPropiedad(f.propiedad) ?? "",
    estatus: f.estatus === "baja" || f.estatus === "todos" ? f.estatus : f.bajas ? "todos" : "activos",
    sinSap: f.sap === "pendiente",
    tipo: /^[a-z0-9_]{1,30}$/.test(f.tipo ?? "") ? f.tipo! : "",
  };

  return (
    <>
      <Encabezado titulo="Equipos" sub="Toca un tipo para ver sus equipos; toca un equipo para editar sus datos, cambiarlo de planta o darlo de baja.">
        <a href="/equipos/importar" className="btn-sec min-h-11">Importar</a>
        <a href="/equipos/etiquetas" className="btn-sec min-h-11">Etiquetas QR</a>
        <BotonNuevoEquipo />
      </Encabezado>
      {f.ok && <div className="mb-6"><Aviso tono="ok">{f.ok}</Aviso></div>}
      {f.error && <div className="mb-6"><Aviso tono="paro">{f.error}</Aviso></div>}
      <TablaEquipos equipos={(data ?? []) as Equipo[]} plantas={plantas} abiertas={abiertas} gastos={gastos} inicial={inicial}
        editarId={esUuid(f.editar) ? f.editar : undefined} />
    </>
  );
}

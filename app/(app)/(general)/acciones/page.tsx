import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { puedeAcciones } from "@/lib/catalogos";
import { Encabezado, Segmentado, Vacio } from "@/components/ui";
import { ListaAcciones, type FilaAccion } from "./ListaAcciones";

export const metadata = { title: "Acciones por hacer" };

/**
 * Lo que hay que cotizar, comprar, valorar o reparar en los componentes de los andenes (y en otros equipos):
 * se abre sola cuando un componente queda dañado o el andén no lo tiene. Solo Planeación, supervisión y coordinación.
 */
export default async function Acciones({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { perfil, tenant } = await obtenerSesion();
  if (!puedeAcciones(perfil.rol)) redirect("/ordenes");
  const { ver } = await searchParams;
  const cerradas = ver === "cerradas";
  const supabase = await createClient();
  const { data } = await supabase.from("v_acciones_pendientes")
    .select("id_accion, nombre_almacen, nombre_equipo, nombre_subequipo, tipo, detalle, estado, folio_ticket, creada_en, resuelta_en")
    .in("estado", cerradas ? ["resuelta", "cancelada"] : ["abierta", "en_proceso"])
    .order("creada_en", { ascending: false }).limit(300);

  const fecha = (v: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: tenant.zona_horaria }).format(new Date(v));
  const filas: FilaAccion[] = (data ?? []).map((a) => ({
    id: a.id_accion, almacen: a.nombre_almacen, equipo: a.nombre_equipo, componente: a.nombre_subequipo, tipo: a.tipo,
    detalle: a.detalle, estado: a.estado, orden: a.folio_ticket, desde: fecha(a.creada_en), hasta: a.resuelta_en ? fecha(a.resuelta_en) : null,
  }));
  const porTipo = (t: string) => filas.filter((f) => f.tipo === t).length;

  return (
    <>
      <Encabezado titulo="Acciones por hacer"
        sub="Componentes dañados o faltantes que hay que cotizar, comprar, valorar o reparar.">
        <Segmentado etiqueta="Estado" actual={cerradas ? "cerradas" : "abiertas"}
          opciones={[{ v: "abiertas", t: "Abiertas", href: "/acciones" }, { v: "cerradas", t: "Cerradas", href: "/acciones?ver=cerradas" }]} />
      </Encabezado>

      {!cerradas && filas.length > 0 && (
        <p className="entrar mb-5 text-[15px] text-suave">
          {filas.length} abierta{filas.length === 1 ? "" : "s"}: {porTipo("cotizar")} por cotizar, {porTipo("comprar")} por comprar, {porTipo("valorar")} por valorar, {porTipo("reparar") + porTipo("refaccion")} por reparar.
        </p>
      )}

      {filas.length === 0 ? (
        <Vacio titulo={cerradas ? "Sin acciones cerradas" : "Sin acciones pendientes"}>
          {cerradas ? "Aquí quedan las acciones resueltas o canceladas." : "Cuando un componente de un andén quede dañado o falte, aparece aquí para cotizarlo, comprarlo o valorarlo."}
        </Vacio>
      ) : (
        <ListaAcciones filas={filas} cerradas={cerradas} />
      )}
    </>
  );
}

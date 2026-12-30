import { createClient } from "@/lib/supabase/server";
import { leerParte } from "@/lib/inmueble";
import { hojasDeServicios, llevanHoja, type HojaRuta } from "@/lib/hojasRuta";
import { ESTATUS_ABIERTOS, rangoSemana } from "@/lib/programa";
import { serviciosSemana } from "@/lib/programaDatos";
import { Aviso, Encabezado, Vacio } from "@/components/ui";
import { HojasSemana, type Impresion } from "./HojasSemana";

const corta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Las hojas de ruta de todos los preventivos abiertos de una semana, listas para imprimirse de una vez. */
export async function ImprimirSemana({ semana, f, puedeImprimir }: {
  semana: { anio: number; semana: number };
  f: { almacen?: string; parte?: string; quien?: string };
  puedeImprimir: boolean;
}) {
  const rango = rangoSemana(semana.anio, semana.semana)!;
  const supabase = await createClient();
  const [servicios, { data: hojasData, error: e1 }, { data: previas, error: e2 }] = await Promise.all([
    serviciosSemana(semana, {
      almacen: f.almacen, parte: leerParte(f.parte), estatus: [...ESTATUS_ABIERTOS],
      proveedor: f.quien === "proveedor" ? true : f.quien === "propio" ? false : undefined,
    }),
    supabase.from("hojas_ruta").select("*").eq("activa", true),
    supabase.from("hojas_ruta_impresas").select("id_hoja, id_equipo, fecha_servicio, folio")
      .gte("fecha_servicio", rango.desde).lte("fecha_servicio", rango.hasta).order("folio").limit(1000),
  ]);
  const hojas = (hojasData ?? []) as HojaRuta[];
  const { impresiones, sinHoja } = hojasDeServicios(hojas, llevanHoja(hojas, servicios.filas));
  const ids = impresiones.map((x) => x.servicio.id_equipo);
  const { data: series } = ids.length ? await supabase.from("equipos").select("id_equipo, serie, fabricante").in("id_equipo", ids) : { data: [] };
  const datosDe = new Map((series ?? []).map((e) => [e.id_equipo as string, e as { serie: string | null; fabricante: string | null }]));
  const folios = new Map((previas ?? []).map((p) => [`${p.id_hoja}|${p.id_equipo}|${p.fecha_servicio}`, p.folio as number]));
  const lista: Impresion[] = impresiones.map(({ hoja, servicio: s }) => ({
    hoja, idEquipo: s.id_equipo, fecha: s.fecha_programada,
    equipo: { nombre_equipo: s.nombre_equipo, sap_id: s.sap_id, serie: datosDe.get(s.id_equipo)?.serie ?? null, clave_id: s.clave_id, fabricante: datosDe.get(s.id_equipo)?.fabricante ?? null },
    folio: folios.get(`${hoja.id_hoja}|${s.id_equipo}|${s.fecha_programada}`) ?? null,
  }));
  const vuelta = `/planes?${new URLSearchParams(Object.entries({ almacen: f.almacen ?? "", parte: f.parte ?? "", quien: f.quien ?? "", sem: `${semana.anio}-${semana.semana}` }).filter(([, v]) => v))}`;

  return (
    <>
      <div className="no-imprimir">
        <Encabezado ruta={[{ href: vuelta, texto: "Planes de mantenimiento" }]} titulo={`Hojas de la semana ${semana.semana}`}
          sub={`Preventivos por hacer del ${corta(rango.desde)} al ${corta(rango.hasta)}, una hoja por equipo.`} />
        {sinHoja.length > 0 && (
          <div className="mb-5">
            <Aviso tono="alerta">Sin hoja de ruta de su tipo y periodo, no se imprimen: {sinHoja.map((s) => `${s.nombre_equipo} (${s.plan})`).join(", ")}.</Aviso>
          </div>
        )}
      </div>
      {servicios.error || e1 || e2 ? (
        <Aviso tono="paro">No se pudieron cargar las hojas de la semana. Vuelve a intentarlo en unos minutos.</Aviso>
      ) : !lista.length ? (
        <Vacio titulo="No hay hojas que imprimir esta semana">{sinHoja.length ? "Faltan las hojas de ruta de estos equipos." : "No hay preventivos de equipos por hacer con estos filtros."}</Vacio>
      ) : (
        <HojasSemana impresiones={lista} puedeImprimir={puedeImprimir} />
      )}
    </>
  );
}

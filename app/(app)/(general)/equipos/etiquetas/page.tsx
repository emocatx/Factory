import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirRol } from "@/lib/sesion";
import { catalogos, todasLasPaginas } from "@/lib/datos";
import { esUuid } from "@/lib/filtros";
import { urlEquipo } from "@/lib/qr";
import { Aviso, Encabezado, Vacio } from "@/components/ui";
import { Desplegable } from "@/components/Desplegable";
import { IcoAlmacen } from "@/components/Iconos";
import { Qr } from "@/components/Qr";
import { ImprimirEtiquetas } from "@/components/ImprimirEtiquetas";
import type { DatosEtiqueta } from "@/lib/zpl";
import { EtiquetaClic } from "@/components/EtiquetaClic";

export const metadata = { title: "Etiquetas QR" };

type Fila = { id_equipo: string; id_almacen: string; nombre_equipo: string; sap_id: string | null; serie: string | null; codigo_qr: string };

/** Lo que lleva la etiqueta, para imprimirla directo en la Zebra. */
const datosEtiqueta = (e: Fila, planta: string): DatosEtiqueta => ({
  url: urlEquipo(e.codigo_qr), titulo: e.nombre_equipo,
  lineas: [
    { texto: planta, tam: "chico" },
    ...(e.sap_id ? [{ texto: `SAP ${e.sap_id}` }] : []),
    ...(e.serie ? [{ texto: `Serie ${e.serie}` }] : []),
    { texto: e.codigo_qr, tam: "fuerte" as const },
  ],
});

/** Hoja de etiquetas con el QR de cada equipo: por planta o de un solo equipo. Solo el administrador. */
export default async function Etiquetas({ searchParams }: { searchParams: Promise<{ almacen?: string; equipo?: string }> }) {
  await exigirRol(["admin"]);
  const f = await searchParams;
  const cat = await catalogos({ equipos: false });
  const supabase = await createClient();
  const almacen = esUuid(f.almacen) && cat.almacenes.some((a) => a.id_almacen === f.almacen) ? f.almacen : "";
  const equipo = esUuid(f.equipo) ? f.equipo : "";
  if (f.almacen && !almacen && !equipo) redirect("/equipos/etiquetas");

  let filas: Fila[] = [];
  if (equipo || almacen) {
    const { data } = await todasLasPaginas<Fila>((desde, hasta) => {
      let q = supabase.from("equipos").select("id_equipo, id_almacen, nombre_equipo, sap_id, serie, codigo_qr").neq("estatus", "baja");
      q = equipo ? q.eq("id_equipo", equipo) : q.eq("id_almacen", almacen);
      return q.order("nombre_equipo").order("id_equipo").range(desde, hasta);
    });
    filas = data;
  }
  const planta = new Map(cat.almacenes.map((a) => [a.id_almacen, a.nombre_almacen]));
  const hayElegido = !!(equipo || almacen);

  return (
    <>
      <div className="no-imprimir">
        <Encabezado titulo="Etiquetas QR" ruta={[{ href: "/equipos", texto: "Equipos" }]}
          sub="Una etiqueta por equipo. Al escanearla se abre el equipo y se puede registrar una falla.">
          {filas.length > 0 && <ImprimirEtiquetas cuantas={filas.length} etiquetas={filas.map((e) => datosEtiqueta(e, planta.get(e.id_almacen) ?? ""))} />}
        </Encabezado>

        <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="etiquetas-planta" className="etiqueta">Planta</label>
            <Desplegable id="etiquetas-planta" name="almacen" defaultValue={almacen} compacto icono={<IcoAlmacen />} placeholder="Elige una planta"
              opciones={cat.almacenes.map((a) => ({ valor: a.id_almacen, etiqueta: a.nombre_almacen }))} />
          </div>
          <button className="btn-sec min-h-11">Ver etiquetas</button>
          {equipo && <Link href="/equipos/etiquetas" className="btn-sec min-h-11">Ver una planta</Link>}
        </form>

        {filas.length > 0 && (
          <div className="mb-5">
            <Aviso tono="alerta">Hoja carta: papel adhesivo o vinil. Térmica (Zebra): sale una por etiqueta; en la ventana de impresión elige la Zebra y márgenes «Ninguno». Las placas de metal grabadas esperan a tener un dominio propio: el QR lleva la dirección actual del sistema.</Aviso>
          </div>
        )}
        {!hayElegido && <Vacio titulo="Elige una planta">Se muestran las etiquetas de todos sus equipos para imprimirlas juntas.</Vacio>}
        {hayElegido && filas.length === 0 && <Vacio titulo="Sin equipos">No hay equipos activos para imprimir.</Vacio>}
      </div>

      {filas.length > 0 && (
        <div className="hoja-etiquetas grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filas.map((e) => (
            <EtiquetaClic key={e.id_equipo} titulo={`Etiqueta ${e.nombre_equipo}`} datos={datosEtiqueta(e, planta.get(e.id_almacen) ?? "")} descargas={[
              { href: `/e/${e.codigo_qr}/qr?formato=png&fondo=transparente`, texto: "PNG sin fondo" },
              { href: `/e/${e.codigo_qr}/qr?formato=png`, texto: "PNG fondo blanco" },
              { href: `/e/${e.codigo_qr}/qr?fondo=transparente`, texto: "SVG sin fondo" },
            ]}>
              <Qr texto={urlEquipo(e.codigo_qr)} titulo={`QR de ${e.nombre_equipo}`} className="h-28 w-28 shrink-0 rounded-[10px]" />
              <div className="min-w-0">
                <p className="etq-titulo text-[15px] font-semibold leading-tight">{e.nombre_equipo}</p>
                <p className="etq-chico mt-1 text-[13px] text-suave">{planta.get(e.id_almacen)}</p>
                {e.sap_id && <p className="font-mono text-[13px]">SAP {e.sap_id}</p>}
                {e.serie && <p className="font-mono text-[13px]">Serie {e.serie}</p>}
                <p className="etq-fuerte mt-1 font-mono text-[13px] font-semibold tracking-widest">{e.codigo_qr}</p>
              </div>
            </EtiquetaClic>
          ))}
        </div>
      )}
    </>
  );
}

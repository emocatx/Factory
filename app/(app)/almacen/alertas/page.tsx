import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { Aviso, Vacio } from "@/components/ui";
import { coincideBusqueda, contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { existenciasDe } from "@/lib/refaccionesDatos";
import { cantidad } from "@/lib/refacciones";

export const metadata = { title: "Alertas críticas" };

/** Alertas críticas: cada material bajo su mínimo, en tarjetas, de lo más urgente a lo menos. */
export default async function Alertas({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { plantas, almacen, q } = await contextoAlmacen(searchParams, { requerirPlanta: true });
  const { existencias, falla } = await existenciasDe(almacen);
  const alertas = existencias.filter((e) => e.bajo_minimo && coincideBusqueda(q)(e))
    .sort((a, b) => Number(a.existencia) - Number(b.existencia) || a.descripcion.localeCompare(b.descripcion, "es"));
  return (
    <>
      <EncabezadoAlmacen titulo="Alertas críticas" sub="Materiales por debajo de su punto mínimo." plantas={plantas} almacen={almacen} q={q} />
      {falla && <Aviso tono="paro">No se pudo leer el almacén. Recarga la página.</Aviso>}
      <p className="entrar entrar-2 mb-3 text-[13px] text-suave"><span className="font-semibold text-tinta">{cantidad(alertas.length)}</span> {alertas.length === 1 ? "alerta" : "alertas"} activas.</p>
      {alertas.length === 0 ? <Vacio titulo="Sin alertas">Ningún material está por debajo de su mínimo.</Vacio> : (
        <ul className="entrar entrar-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {alertas.slice(0, 300).map((e) => (
            <li key={e.id_bodega + e.id_material} className="caja-panel flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] text-suave">Material crítico</p>
                  <p className="font-mono text-[17px] font-semibold">{e.clave}</p>
                </div>
                <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-paro-suave text-paro-texto">!</span>
              </div>
              <p className="line-clamp-2 min-h-[2.5rem] text-[13px] text-suave">{e.descripcion}{!almacen && ` · ${e.nombre_almacen}`}</p>
              <div className="flex items-end justify-between gap-3">
                <div><p className="text-[12px] text-suave">Stock actual</p><p className="text-[22px] font-semibold tabular-nums leading-none">{cantidad(e.existencia)}</p></div>
                <span className="chip bg-paro text-sobre-azul tabular-nums">Mínimo {cantidad(e.minimo)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {alertas.length > 300 && <p className="mt-4 text-[13px] text-suave">Se muestran las 300 más urgentes; usa la búsqueda o elige una planta para acotar.</p>}
    </>
  );
}

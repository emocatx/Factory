"use client";

import { Vacio } from "@/components/ui";
import { cantidad, dinero, type Existencia } from "@/lib/refacciones";
import { coincide, useBusqueda } from "@/components/almacen/busqueda";

/** Filas que se dibujan: la lista completa puede ser de miles; la búsqueda y el filtro acotan. */
export const FILAS_VISIBLES = 300;

export function TablaExistencias({ todas, consolidado, q, planta }: { todas: Existencia[]; consolidado: boolean; q: string; planta: string | null }) {
  const busqueda = useBusqueda(q);
  const hayFiltro = !!busqueda;
  const filas = todas.filter((e) => coincide(busqueda, e));
  const cuenta = <p className="mb-3 text-[13px] text-suave" aria-live="polite">Datos visibles: {cantidad(filas.length)} materiales{planta ? ` en ${planta}` : " en todas las plantas"}.</p>;
  if (filas.length === 0) {
    return (<>
      {cuenta}
      <Vacio titulo={hayFiltro ? "Sin coincidencias" : "Aún no hay materiales en el almacén"}>
        {hayFiltro ? "Prueba con otra clave o quita los filtros." : "Da de alta los materiales en la vista Materiales y carga la existencia inicial desde Excel."}
      </Vacio>
    </>);
  }
  const visibles = filas.slice(0, FILAS_VISIBLES);
  return (<>
    {cuenta}
    <div className="caja-panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[15px]">
          <caption className="sr-only">Existencias por material</caption>
          <thead className="text-left text-[14px] text-suave">
            <tr>
              <th scope="col" className="px-5 pb-2 pt-4 font-medium">Material</th>
              {consolidado && <th scope="col" className="px-3 pb-2 pt-4 font-medium">Planta</th>}
              <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Existencia</th>
              <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Mínimo</th>
              <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Valor</th>
              <th scope="col" className="px-5 pb-2 pt-4 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((e) => (
              <tr key={`${e.id_bodega}-${e.id_material}`} className={e.bajo_minimo ? "bg-alerta-suave/70" : "odd:bg-papel/60"}>
                <td className="px-5 py-3">
                  <p className="font-medium">{e.descripcion}</p>
                  <p className="text-[13px] text-suave">
                    <span className="font-mono">{e.clave}</span>
                    {e.ubicacion && <span> · {e.ubicacion}</span>}
                    {e.categoria && <span> · {e.categoria}</span>}
                  </p>
                </td>
                {consolidado && <td className="px-3 py-3">{e.nombre_almacen}</td>}
                <td className={`px-3 py-3 text-right tabular-nums ${e.bajo_minimo ? "font-semibold text-alerta-texto" : "font-medium"}`}>
                  {cantidad(e.existencia)} <span className="text-[13px] font-normal text-suave">{e.unidad}</span>
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{cantidad(e.minimo)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{dinero(e.valor)}</td>
                <td className="px-5 py-3">
                  {e.bajo_minimo
                    ? <span className="chip bg-alerta-suave text-alerta-texto">Bajo mínimo</span>
                    : e.minimo === null ? <span className="text-suave">—</span> : <span className="chip bg-ok-suave text-ok-texto">Suficiente</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filas.length > visibles.length && (
        <p className="bg-papel px-5 py-3 text-[13px] text-suave">Se muestran los primeros {visibles.length} de {filas.length.toLocaleString("es-MX")}; usa la búsqueda para acotar.</p>
      )}
    </div>
  </>);
}

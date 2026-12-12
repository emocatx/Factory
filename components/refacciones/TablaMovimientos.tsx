import { Vacio } from "@/components/ui";
import { AnularMovimiento } from "@/components/refacciones/AnularMovimiento";
import { fechaHora } from "@/lib/formato";
import { cantidad, cantidadConSigno, etiquetaTipo, TIPOS_MOVIMIENTO, type MovimientoVista } from "@/lib/refacciones";

export function TablaMovimientos({ filas, consolidado, zona, hayFiltro, limite, esAdmin }: {
  filas: MovimientoVista[]; consolidado: boolean; zona: string; hayFiltro: boolean; limite: number;
  /** Solo el administrador anula movimientos. */
  esAdmin?: boolean;
}) {
  if (filas.length === 0) {
    return (
      <Vacio titulo={hayFiltro ? "Sin movimientos con esos filtros" : "Aún no hay movimientos"}>
        {hayFiltro ? "Prueba con otro tipo o quita los filtros." : "Cada entrada, salida o ajuste que se registre aparecerá aquí, del más reciente al más antiguo."}
      </Vacio>
    );
  }
  return (
    <div className="caja-panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-[15px]">
          <caption className="sr-only">Últimos movimientos del almacén</caption>
          <thead className="text-left text-[14px] text-suave">
            <tr>
              <th scope="col" className="px-5 pb-2 pt-4 font-medium">Fecha</th>
              <th scope="col" className="px-3 pb-2 pt-4 font-medium">Tipo</th>
              <th scope="col" className="px-3 pb-2 pt-4 font-medium">Material</th>
              {consolidado && <th scope="col" className="px-3 pb-2 pt-4 font-medium">Planta</th>}
              <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Cantidad</th>
              <th scope="col" className="px-3 pb-2 pt-4 font-medium">Persona</th>
              <th scope="col" className="px-5 pb-2 pt-4 font-medium">Destino y referencia</th>
              {esAdmin && <th scope="col" className="px-3 pb-2 pt-4"><span className="sr-only">Acciones</span></th>}
            </tr>
          </thead>
          <tbody>
            {filas.map((m) => {
              const clase = TIPOS_MOVIMIENTO.find((t) => t.valor === m.tipo)?.clase ?? "bg-panel-2 text-suave";
              const destino = [m.folio_orden && `Orden ${m.folio_orden}`, m.equipo, m.referencia].filter(Boolean);
              return (
                <tr key={m.id} className={`odd:bg-papel/60 ${m.anulado_en ? "text-suave" : ""}`}>
                  <td className="whitespace-nowrap px-5 py-3 text-[14px]">{fechaHora(m.fecha, zona)}</td>
                  <td className="px-3 py-3"><span className={`chip ${clase}`}>{etiquetaTipo(m.tipo)}</span>{m.anulado_en && <span className="chip ml-1 bg-paro-suave text-paro-texto">Anulado</span>}</td>
                  <td className="px-3 py-3">
                    <p className="font-medium">{m.descripcion}</p>
                    <p className="font-mono text-[13px] text-suave">{m.clave}</p>
                  </td>
                  {consolidado && <td className="px-3 py-3">{m.planta}</td>}
                  <td className={`whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums ${m.cantidad < 0 ? "text-paro-texto" : m.cantidad > 0 ? "text-ok-texto" : ""}`}>
                    {m.tipo === "inicial" ? cantidad(m.cantidad) : cantidadConSigno(m.cantidad)} <span className="text-[13px] font-normal text-suave">{m.unidad}</span>
                  </td>
                  <td className="px-3 py-3">{m.persona ?? <span className="text-suave">—</span>}</td>
                  <td className="px-5 py-3">
                    {destino.length ? <p>{destino.join(" · ")}</p> : <p className="text-suave">—</p>}
                    {m.nota && <p className="text-[13px] text-suave">{m.nota}</p>}
                    {m.anulado_en && <p className="text-[13px] text-paro-texto">Anulado el {fechaHora(m.anulado_en, zona)}{m.motivo_anulacion ? `: ${m.motivo_anulacion}` : ""}</p>}
                  </td>
                  {esAdmin && (
                    <td className="px-3 py-3 text-right">
                      {!m.anulado_en && !m.id_anula && m.tipo !== "inicial" && <AnularMovimiento id={m.id} descripcion={`${etiquetaTipo(m.tipo)} de ${m.descripcion}`} />}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {filas.length >= limite && <p className="bg-papel px-5 py-3 text-[13px] text-suave">Se muestran los últimos {limite} movimientos; filtra por tipo o material para ver otros.</p>}
    </div>
  );
}

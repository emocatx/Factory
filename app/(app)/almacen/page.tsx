import Link from "next/link";
import { Aviso, Kpi } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { coincideBusqueda, contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { existenciasDe, movimientosHoy } from "@/lib/refaccionesDatos";
import { cantidad } from "@/lib/refacciones";

export const metadata = { title: "Almacén" };

/** Dashboard del almacén: stock total, alertas críticas, movimientos de hoy y lo que hay que atender primero. */
export default async function DashboardAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { tenant, plantas, almacen, q, nombrePlanta } = await contextoAlmacen(searchParams);
  const [{ existencias, falla }, hoy] = await Promise.all([existenciasDe(almacen), movimientosHoy(tenant.zona_horaria, almacen)]);
  const lista = existencias.filter(coincideBusqueda(q));
  const stock = lista.reduce((s, e) => s + Number(e.existencia), 0);
  const criticos = lista.filter((e) => e.bajo_minimo);
  // Prioridad: primero lo que está en cero y luego lo más lejos de su mínimo.
  const prioridad = [...criticos].sort((a, b) => Number(a.existencia) - Number(b.existencia) || Number(b.minimo) - Number(a.minimo)).slice(0, 12);
  const href = (ruta: string) => `/almacen/${ruta}${almacen ? `?almacen=${almacen}` : ""}`;

  return (
    <>
      <EncabezadoAlmacen titulo="Dashboard" sub="Resumen ejecutivo y operativo del almacén seleccionado." plantas={plantas} almacen={almacen} q={q} />
      {falla && <div className="mb-4"><Aviso tono="paro">No se pudo leer el almacén. Recarga la página.</Aviso></div>}
      <p className="entrar entrar-2 mb-3 text-[13px] text-suave">Datos visibles: {cantidad(lista.length)} materiales{nombrePlanta ? ` en ${nombrePlanta}` : " en todas las plantas"}.</p>
      <section aria-label="Cifras del almacén" className="entrar entrar-2 mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Kpi etiqueta="Stock total" valor={cantidad(stock)} pie={`${cantidad(lista.length)} SKUs`} />
        <Kpi etiqueta="Alertas críticas" valor={cantidad(criticos.length)} pie="Refacciones bajo punto mínimo" tono={criticos.length ? "paro" : "normal"} />
        <Kpi etiqueta="Movimientos hoy" valor={cantidad(hoy.total)} pie="Entradas y salidas registradas" />
      </section>
      <section aria-labelledby="prioridad" className="entrar entrar-3 caja-panel p-5 lg:p-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="prioridad" className="text-[20px] font-semibold">Prioridad operativa</h2>
            <p className="text-[14px] text-suave">Productos que deben atenderse primero.</p>
          </div>
          {criticos.length > prioridad.length && <Link href={href("alertas")} className="enlace min-h-10 text-[14px] font-semibold underline">Ver las {cantidad(criticos.length)} alertas</Link>}
        </div>
        {prioridad.length === 0 ? (
          <p className="mt-4 text-[15px] text-suave">{lista.length ? "Nada bajo mínimo: todo en regla." : "Aún no hay existencias registradas."}</p>
        ) : (
          <ul className="mt-4 divide-y divide-borde rounded-[18px] bg-papel/60 px-4">
            {prioridad.map((e) => (
              <li key={e.id_bodega + e.id_material} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium">{e.descripcion}</p>
                  <p className="truncate text-[13px] text-suave"><span className="font-mono">{e.clave}</span>{!almacen && ` · ${e.nombre_almacen}`}</p>
                </div>
                <span className={`chip shrink-0 tabular-nums ${Number(e.existencia) === 0 ? "bg-paro text-sobre-azul" : "bg-paro-suave text-paro-texto"}`}>{cantidad(e.existencia)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

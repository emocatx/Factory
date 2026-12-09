import { Aviso } from "@/components/ui";
import { Barras } from "@/components/almacen/Barras";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { consumoSemanal, existenciasDe, gastoPorEquipo } from "@/lib/refaccionesDatos";
import { cantidad, dineroCorto } from "@/lib/refacciones";
import { catalogos } from "@/lib/datos";

export const metadata = { title: "Indicadores del almacén" };

const corta = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

/** Indicadores: stock contra críticos por planta, consumo semanal de piezas y gasto en refacciones por equipo. */
export default async function IndicadoresAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { plantas, almacen, q } = await contextoAlmacen(searchParams, { requerirPlanta: true });
  const [{ existencias, falla }, consumo, gasto, cat] = await Promise.all([
    existenciasDe(""), consumoSemanal(almacen), gastoPorEquipo({ almacen, dias: 90 }), catalogos()]);
  const equipo = new Map(cat.equipos.map((e) => [e.id_equipo, e]));
  const nombrePlanta = new Map(plantas.map((p) => [p.id, p.nombre]));
  const ranking = [...gasto.porEquipo].map(([id, g]) => ({ id, ...g, e: equipo.get(id) }))
    .filter((r) => r.importe > 0).sort((a, b) => b.importe - a.importe);
  const totalEquipos = ranking.reduce((s, r) => s + r.importe, 0);
  const tope = ranking[0]?.importe ?? 0;
  const porPlanta = plantas.map((p) => {
    const filas = existencias.filter((e) => e.id_almacen === p.id);
    return { etiqueta: p.nombre, a: Math.round(filas.reduce((s, e) => s + Number(e.existencia), 0)), b: filas.filter((e) => e.bajo_minimo).length };
  }).filter((d) => d.a > 0 || d.b > 0);
  const semanas = consumo.semanas.map((s) => ({ etiqueta: corta(s.desde), a: s.salidas, b: Math.round(s.piezas) }));
  const totalPiezas = consumo.semanas.reduce((s, x) => s + x.piezas, 0);

  return (
    <>
      <EncabezadoAlmacen titulo="Indicadores" sub="Analítica comparativa entre plantas para decidir redistribución." plantas={plantas} almacen={almacen} q={q} buscador={false} />
      {(falla || consumo.falla || gasto.falla) && <div className="mb-4"><Aviso tono="paro">No se pudieron leer todos los datos. Recarga la página.</Aviso></div>}
      <section aria-labelledby="ind-stock" className="entrar entrar-2 caja-panel mb-4 p-5 lg:p-6">
        <h2 id="ind-stock" className="text-[20px] font-semibold">Stock contra críticos</h2>
        <p className="mb-2 text-[14px] text-suave">Comparativo entre plantas: piezas en existencia y materiales bajo mínimo.</p>
        {porPlanta.length ? <Barras datos={porPlanta} titulo="Stock contra críticos" serieA="Piezas en stock" serieB="Materiales bajo mínimo" />
          : <p className="py-6 text-[15px] text-suave">Aún no hay existencias registradas.</p>}
      </section>
      <section aria-labelledby="ind-gasto" className="entrar entrar-3 caja-panel mb-4 p-5 lg:p-6">
        <h2 id="ind-gasto" className="text-[20px] font-semibold">Gasto en refacciones por equipo</h2>
        <p className="mb-4 text-[14px] text-suave">Salidas menos devoluciones de los últimos 90 días, {almacen ? "de la planta elegida" : "de todas las plantas"}, al costo de cada movimiento.</p>
        {ranking.length ? (
          <ol className="space-y-3">
            {ranking.slice(0, 15).map((r, i) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1">
                <p className="min-w-0 truncate text-[15px]"><span className="mr-2 tabular-nums text-suave">{i + 1}.</span><span className="font-medium">{r.e?.nombre_equipo ?? "Equipo dado de baja"}</span>
                  <span className="text-[13px] text-suave"> · {r.e ? nombrePlanta.get(r.e.id_almacen ?? "") ?? "" : ""}{r.e?.sap_id ? ` · SAP ${r.e.sap_id}` : ""} · {r.salidas} {r.salidas === 1 ? "salida" : "salidas"}</span></p>
                <p className="text-[15px] font-semibold tabular-nums">{dineroCorto(r.importe)}</p>
                <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-papel" aria-hidden="true">
                  <div className="h-full rounded-full bg-azul" style={{ width: `${Math.max(2, (r.importe / tope) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ol>
        ) : <p className="py-4 text-[15px] text-suave">Aún no hay salidas ligadas a un equipo en este periodo. Desde ahora cada salida pide el equipo.</p>}
        <p className="mt-4 rounded-[14px] bg-papel px-4 py-3 text-[14px] text-suave">
          En equipos: <span className="font-semibold text-tinta">{dineroCorto(totalEquipos)}</span>
          {ranking.length > 15 && <> en {ranking.length} equipos</>}.
          {gasto.sinEquipo.salidas > 0 && <> Sin equipo (uso general o anteriores a este cambio): <span className="font-semibold text-tinta">{dineroCorto(gasto.sinEquipo.importe)}</span> en {gasto.sinEquipo.salidas.toLocaleString("es-MX")} salidas.</>}
        </p>
      </section>
      <section aria-labelledby="ind-consumo" className="entrar entrar-4 caja-panel p-5 lg:p-6">
        <h2 id="ind-consumo" className="text-[20px] font-semibold">Historial de consumo por semana</h2>
        <p className="mb-2 text-[14px] text-suave">Salidas y piezas consumidas por semana en las últimas 12, {almacen ? "de la planta elegida" : "de todas las plantas"}.</p>
        {semanas.some((s) => s.a > 0) ? <Barras datos={semanas} titulo="Consumo semanal" serieA="Salidas" serieB="Piezas" />
          : <p className="py-6 text-[15px] text-suave">No hay salidas registradas en este periodo.</p>}
        <p className="mt-4 rounded-[14px] bg-papel px-4 py-3 text-[14px] text-suave">Total consumido: <span className="font-semibold text-tinta">{cantidad(totalPiezas)}</span> piezas en {semanas.length} semanas.</p>
      </section>
    </>
  );
}

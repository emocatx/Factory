import { Aviso } from "@/components/ui";
import { Barras } from "@/components/almacen/Barras";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { consumoSemanal, existenciasDe } from "@/lib/refaccionesDatos";
import { cantidad } from "@/lib/refacciones";

export const metadata = { title: "Indicadores del almacén" };

const corta = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

/** Indicadores: stock contra críticos por planta y consumo semanal de piezas (salidas del Kardex). */
export default async function IndicadoresAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { plantas, almacen, q } = await contextoAlmacen(searchParams, { requerirPlanta: true });
  const [{ existencias, falla }, consumo] = await Promise.all([existenciasDe(""), consumoSemanal(almacen)]);
  const porPlanta = plantas.map((p) => {
    const filas = existencias.filter((e) => e.id_almacen === p.id);
    return { etiqueta: p.nombre, a: Math.round(filas.reduce((s, e) => s + Number(e.existencia), 0)), b: filas.filter((e) => e.bajo_minimo).length };
  }).filter((d) => d.a > 0 || d.b > 0);
  const semanas = consumo.semanas.map((s) => ({ etiqueta: corta(s.desde), a: s.salidas, b: Math.round(s.piezas) }));
  const totalPiezas = consumo.semanas.reduce((s, x) => s + x.piezas, 0);

  return (
    <>
      <EncabezadoAlmacen titulo="Indicadores" sub="Analítica comparativa entre plantas para decidir redistribución." plantas={plantas} almacen={almacen} q={q} buscador={false} />
      {(falla || consumo.falla) && <div className="mb-4"><Aviso tono="paro">No se pudieron leer todos los datos. Recarga la página.</Aviso></div>}
      <section aria-labelledby="ind-stock" className="entrar entrar-2 caja-panel mb-4 p-5 lg:p-6">
        <h2 id="ind-stock" className="text-[20px] font-semibold">Stock contra críticos</h2>
        <p className="mb-2 text-[14px] text-suave">Comparativo entre plantas: piezas en existencia y materiales bajo mínimo.</p>
        {porPlanta.length ? <Barras datos={porPlanta} titulo="Stock contra críticos" serieA="Piezas en stock" serieB="Materiales bajo mínimo" />
          : <p className="py-6 text-[15px] text-suave">Aún no hay existencias registradas.</p>}
      </section>
      <section aria-labelledby="ind-consumo" className="entrar entrar-3 caja-panel p-5 lg:p-6">
        <h2 id="ind-consumo" className="text-[20px] font-semibold">Historial de consumo por semana</h2>
        <p className="mb-2 text-[14px] text-suave">Salidas y piezas consumidas por semana en las últimas 12, {almacen ? "de la planta elegida" : "de todas las plantas"}.</p>
        {semanas.some((s) => s.a > 0) ? <Barras datos={semanas} titulo="Consumo semanal" serieA="Salidas" serieB="Piezas" />
          : <p className="py-6 text-[15px] text-suave">No hay salidas registradas en este periodo.</p>}
        <p className="mt-4 rounded-[14px] bg-papel px-4 py-3 text-[14px] text-suave">Total consumido: <span className="font-semibold text-tinta">{cantidad(totalPiezas)}</span> piezas en {semanas.length} semanas.</p>
      </section>
    </>
  );
}

import Link from "next/link";
import { Aviso, Kpi } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { coincideBusqueda, contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { Barras } from "@/components/almacen/Barras";
import { consumoSemanal, existenciasDe, movimientosHoy, salidasPorPlanta } from "@/lib/refaccionesDatos";
import { cantidad, dineroCorto } from "@/lib/refacciones";

export const metadata = { title: "Almacén" };

/** Dashboard del almacén: stock total, alertas críticas, movimientos de hoy y lo que hay que atender primero. */
export default async function DashboardAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { tenant, plantas, almacen, q, nombrePlanta } = await contextoAlmacen(searchParams);
  if (!almacen) return <ResumenGlobal zona={tenant.zona_horaria} plantas={plantas} q={q} />;
  const [{ existencias, falla }, hoy] = await Promise.all([existenciasDe(almacen), movimientosHoy(tenant.zona_horaria, almacen)]);
  const lista = existencias.filter(coincideBusqueda(q));
  const stock = lista.reduce((s, e) => s + Number(e.existencia), 0);
  const criticos = lista.filter((e) => e.bajo_minimo);
  // Prioridad: primero lo que está en cero y luego lo más lejos de su mínimo.
  const prioridad = [...criticos].sort((a, b) => Number(a.existencia) - Number(b.existencia) || Number(b.minimo) - Number(a.minimo)).slice(0, 8);
  const href = (ruta: string) => `/almacen/${ruta}${almacen ? `?almacen=${almacen}` : ""}`;

  return (
    <>
      <EncabezadoAlmacen titulo={nombrePlanta ?? "Dashboard"} sub="Resumen operativo del almacén de esta planta." plantas={plantas} almacen={almacen} q={q} />
      <Link href="/almacen" className="entrar entrar-2 enlace mb-3 inline-flex min-h-10 items-center text-[14px] font-semibold">‹ Todas las plantas</Link>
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

const corta = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Menú principal del almacén: cómo está todo el inventario de la empresa y, por planta, lo esencial (piezas, valor,
 * alertas y salidas). Elegir una planta entra a su operación (?almacen=).
 */
async function ResumenGlobal({ zona, plantas, q }: { zona: string; plantas: { id: string; nombre: string }[]; q: string }) {
  const [{ existencias, falla }, hoy, salidas, consumo] = await Promise.all([
    existenciasDe(""), movimientosHoy(zona), salidasPorPlanta(30), consumoSemanal(undefined, 12),
  ]);
  const lista = existencias.filter(coincideBusqueda(q));
  const piezas = lista.reduce((s, e) => s + Number(e.existencia), 0);
  const valor = lista.reduce((s, e) => s + Number(e.valor ?? 0), 0);
  const criticos = lista.filter((e) => e.bajo_minimo);
  const salidas30 = [...salidas.porPlanta.values()].reduce((s, x) => s + x.piezas, 0);

  const filas = plantas.map((p) => {
    const e = lista.filter((x) => x.id_almacen === p.id);
    const crit = e.filter((x) => x.bajo_minimo).length;
    const sal = salidas.porPlanta.get(p.id);
    return { ...p, skus: e.length, piezas: e.reduce((s, x) => s + Number(x.existencia), 0), valor: e.reduce((s, x) => s + Number(x.valor ?? 0), 0), crit, salidas: sal?.piezas ?? 0 };
  });
  const conExistencias = filas.filter((f) => f.skus > 0).sort((a, b) => b.crit - a.crit || b.piezas - a.piezas);
  const vacias = filas.filter((f) => f.skus === 0);
  const semanas = consumo.semanas.map((s) => ({ etiqueta: corta(s.desde), a: s.salidas, b: Math.round(s.piezas) }));

  return (
    <>
      <EncabezadoAlmacen titulo="Almacén" sub="Cómo está el inventario de todas las plantas. Elige una para ver su operación." plantas={plantas} almacen="" q={q} />
      {(falla || salidas.falla || consumo.falla) && <div className="mb-4"><Aviso tono="paro">No se pudieron leer todos los datos. Recarga la página.</Aviso></div>}
      <section aria-label="Cifras de todas las plantas" className="entrar entrar-2 mb-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi etiqueta="Piezas en stock" valor={cantidad(piezas)} pie={`${cantidad(lista.length)} registros en ${cantidad(conExistencias.length)} plantas`} />
        <Kpi etiqueta="Valor del inventario" valor={dineroCorto(valor)} pie="Existencia por costo unitario" />
        <Kpi etiqueta="Alertas críticas" valor={cantidad(criticos.length)} pie="Materiales bajo su mínimo" tono={criticos.length ? "paro" : "normal"} />
        <Kpi etiqueta="Salidas · 30 días" valor={cantidad(Math.round(salidas30))} pie="Piezas que salieron en el mes" />
        <Kpi etiqueta="Movimientos hoy" valor={cantidad(hoy.total)} pie="Entradas, salidas y devoluciones" />
        <Kpi etiqueta="Plantas con almacén" valor={cantidad(conExistencias.length)} pie={vacias.length ? `${cantidad(vacias.length)} sin existencias todavía` : "Todas con existencias"} />
      </section>

      <section aria-labelledby="por-planta" className="entrar entrar-3 mb-4">
        <h2 id="por-planta" className="mb-3 text-[20px] font-semibold">Por planta</h2>
        {conExistencias.length === 0 ? (
          <p className="caja-panel p-5 text-[15px] text-suave">Aún no hay existencias. Carga el inventario desde Inventario → Cargar por Excel.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {conExistencias.map((f) => (
              <li key={f.id}>
                <Link href={`/almacen?almacen=${f.id}`} className="caja-panel block p-5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 truncate text-[17px] font-semibold">{f.nombre}</p>
                    {f.crit > 0
                      ? <span className="chip shrink-0 bg-paro text-sobre-azul tabular-nums">{cantidad(f.crit)} críticos</span>
                      : <span className="chip shrink-0 bg-ok-suave text-ok-texto">En regla</span>}
                  </div>
                  <p className="mt-0.5 text-[13px] text-suave">{cantidad(f.skus)} materiales · {dineroCorto(f.valor)}</p>
                  <dl className="mt-4 grid grid-cols-2 gap-3">
                    <div><dt className="text-[12px] text-suave">Piezas en stock</dt><dd className="text-[22px] font-semibold tabular-nums leading-tight">{cantidad(f.piezas)}</dd></div>
                    <div><dt className="text-[12px] text-suave">Salidas · 30 días</dt><dd className="text-[22px] font-semibold tabular-nums leading-tight">{cantidad(Math.round(f.salidas))}</dd></div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {vacias.length > 0 && (
          <details className="mt-3 text-[14px] text-suave">
            <summary className="min-h-10 cursor-pointer py-2">{cantidad(vacias.length)} plantas sin existencias</summary>
            <p className="pb-2">{vacias.map((v) => v.nombre).join(" · ")}</p>
          </details>
        )}
      </section>

      <section aria-labelledby="consumo-global" className="entrar entrar-3 caja-panel p-5 lg:p-6">
        <h2 id="consumo-global" className="text-[20px] font-semibold">Consumo por semana</h2>
        <p className="mb-2 text-[14px] text-suave">Salidas y piezas consumidas en las últimas 12 semanas, de todas las plantas.</p>
        {semanas.some((x) => x.a > 0) ? <Barras datos={semanas} titulo="Consumo semanal" serieA="Salidas" serieB="Piezas" />
          : <p className="py-6 text-[15px] text-suave">Aún no hay salidas registradas.</p>}
      </section>
    </>
  );
}

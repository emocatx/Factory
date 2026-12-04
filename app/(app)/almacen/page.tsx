import Link from "next/link";
import { Barras } from "@/components/almacen/Barras";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { Aviso } from "@/components/ui";
import { coincideBusqueda, contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { consumoSemanal, existenciasDe, movimientosHoy, resumenMovimientos } from "@/lib/refaccionesDatos";
import { cantidad, dineroCorto } from "@/lib/refacciones";

export const metadata = { title: "Resumen de almacén" };

const corta = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

/** Tarjeta de cifra que lleva a su pantalla (misma pieza que usa el Resumen de Operación). */
function Acceso({ href, titulo, valor, pie, tono, chico }: { href: string; titulo: string; valor: string; pie: React.ReactNode; tono?: "paro"; chico?: boolean }) {
  return (
    <Link href={href} className="caja-panel block p-5 transition-colors hover:bg-panel-2">
      <span className="flex items-center justify-between text-[14px] font-semibold">{titulo} <span className="text-suave" aria-hidden="true">›</span></span>
      <span className={`mt-1 block truncate font-semibold leading-tight tracking-tight tabular-nums ${chico ? "text-[17px] lg:pt-[7px]" : "text-[28px]"} ${tono === "paro" ? "text-paro-texto" : ""}`}>{valor}</span>
      <span className="mt-1 block text-[12px] text-suave">{pie}</span>
    </Link>
  );
}

/**
 * Resumen del almacén: cómo está el inventario hoy (piezas, valor, alertas), lo que entra y sale, cómo está cada
 * planta y lo que más se consume. Mismo ancho y encabezado que el resto de las pantallas del almacén; el filtro
 * de planta lo acota a un almacén.
 */
export default async function ResumenAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { tenant, plantas, almacen, q, nombrePlanta } = await contextoAlmacen(searchParams);
  const [{ existencias: todas, falla }, hoy, mov, consumo] = await Promise.all([
    existenciasDe(almacen), movimientosHoy(tenant.zona_horaria, almacen || undefined), resumenMovimientos(almacen || undefined, 30), consumoSemanal(almacen || undefined, 12),
  ]);
  const existencias = todas.filter(coincideBusqueda(q));
  const piezas = existencias.reduce((s, e) => s + Number(e.existencia), 0);
  const valor = existencias.reduce((s, e) => s + Number(e.valor ?? 0), 0);
  const criticos = existencias.filter((e) => e.bajo_minimo);
  const qs = almacen ? `?almacen=${almacen}` : "";

  const nombreDe = new Map(existencias.map((e) => [e.id_material, e.descripcion]));
  const top = [...mov.porMaterial].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxTop = Math.max(1, ...top.map((t) => t[1]));
  const semanas = consumo.semanas.map((s) => ({ etiqueta: corta(s.desde), a: s.salidas, b: Math.round(s.piezas) }));

  const filas = plantas.map((p) => {
    const e = existencias.filter((x) => x.id_almacen === p.id);
    const c = e.filter((x) => x.bajo_minimo);
    return { ...p, skus: e.length, piezas: e.reduce((s, x) => s + Number(x.existencia), 0), valor: e.reduce((s, x) => s + Number(x.valor ?? 0), 0), valorCrit: c.reduce((s, x) => s + Number(x.valor ?? 0), 0), crit: c.length };
  });
  const conStock = filas.filter((f) => f.skus > 0).sort((a, b) => b.crit - a.crit || b.valor - a.valor);
  const sinStock = filas.length - conStock.length;
  const maxValor = Math.max(1, ...conStock.map((f) => f.valor));
  const prioridad = [...criticos].sort((a, b) => Number(a.existencia) - Number(b.existencia) || Number(b.minimo) - Number(a.minimo)).slice(0, 12);

  const sub = todas.length === 0 ? "Aún no hay existencias cargadas."
    : criticos.length ? `${nombrePlanta ?? "El inventario"} tiene ${cantidad(criticos.length)} de ${cantidad(existencias.length)} materiales bajo su mínimo.`
    : "Todo el inventario está en regla.";

  return (
    <>
      <EncabezadoAlmacen titulo="Resumen de almacén" sub={sub} plantas={plantas} almacen={almacen} q={q} />
      {falla && <div className="mb-4"><Aviso tono="paro">No se pudo leer el almacén. Recarga la página.</Aviso></div>}

      <section aria-label="Cifras" className="entrar entrar-2 mb-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Acceso href={`/almacen/inventario${qs}`} titulo="Piezas en stock" valor={cantidad(piezas)} pie={`${cantidad(existencias.length)} materiales`} />
        <Acceso href={`/almacen/inventario${qs}`} titulo="Valor del inventario" valor={dineroCorto(valor)} pie="Existencia por costo unitario" />
        <Acceso href={`/almacen/alertas${qs}`} titulo="Alertas críticas" valor={cantidad(criticos.length)} tono={criticos.length ? "paro" : undefined}
          pie={criticos.length ? "Materiales que hay que reponer" : "Nada bajo su mínimo"} />
        <Acceso href={`/almacen/transacciones${qs}`} titulo="Entradas · 30 días" valor={cantidad(Math.round(mov.entradas.piezas))} pie={`${cantidad(mov.entradas.movs)} movimientos`} />
        <Acceso href={`/almacen/indicadores${qs}`} titulo="Salidas · 30 días" valor={cantidad(Math.round(mov.salidas.piezas))} pie={`${cantidad(mov.salidas.movs)} movimientos`} />
        <Acceso href={`/almacen/transacciones${qs}`} titulo="Movimientos hoy" valor={cantidad(hoy.total)} pie="Entradas, salidas y devoluciones" />
      </section>

      <section aria-labelledby="estado" className="entrar entrar-3 caja-panel mb-4 p-5 lg:p-6">
        {!almacen ? (
          <>
            <h2 id="estado" className="text-[20px] font-semibold">Cómo está cada planta</h2>
            <p className="mb-3 text-[14px] text-suave">Valor del inventario; en rojo, lo que está bajo su mínimo. Elige una planta para ver su operación.</p>
            {conStock.length === 0 ? <p className="py-4 text-[15px] text-suave">Aún no hay existencias. Cárgalas desde Inventario → Carga por Excel.</p> : (
              <ul className="divide-y divide-borde">
                {conStock.map((f) => (
                  <li key={f.id}>
                    <Link href={`/almacen?almacen=${f.id}`} className="-mx-2 block rounded-[14px] px-2 py-3 hover:bg-papel">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-[15px] font-medium">{f.nombre}</span>
                        <span className="flex shrink-0 items-center gap-3 text-[14px] tabular-nums">
                          {f.crit > 0 ? <span className="chip bg-paro-suave text-paro-texto">{cantidad(f.crit)} críticos</span> : <span className="chip bg-ok-suave text-ok-texto">En regla</span>}
                          <span className="w-20 text-right font-semibold">{dineroCorto(f.valor)}</span>
                        </span>
                      </span>
                      <span className="mt-1.5 flex h-2 gap-[3px] overflow-hidden rounded-full bg-panel-2" style={{ width: `${Math.max(4, (100 * f.valor) / maxValor)}%` }}>
                        <span className="rounded-full bg-azul" style={{ flexGrow: Math.max(0, f.valor - f.valorCrit) }} />
                        {f.valorCrit > 0 && <span className="rounded-full bg-paro" style={{ flexGrow: f.valorCrit }} />}
                      </span>
                      <span className="mt-1 block text-[12px] text-suave">{cantidad(f.piezas)} piezas · {cantidad(f.skus)} materiales</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {sinStock > 0 && conStock.length > 0 && <p className="mt-3 text-[13px] text-suave">{cantidad(sinStock)} plantas sin existencias todavía.</p>}
          </>
        ) : (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 id="estado" className="text-[20px] font-semibold">Prioridad operativa</h2>
                <p className="mb-3 text-[14px] text-suave">Lo que hay que reponer primero en {nombrePlanta}.</p>
              </div>
              {criticos.length > prioridad.length && <Link href={`/almacen/alertas${qs}`} className="enlace mb-3 text-[14px] font-semibold">Ver las {cantidad(criticos.length)}</Link>}
            </div>
            {prioridad.length === 0 ? <p className="py-4 text-[15px] text-suave">{existencias.length ? "Nada bajo mínimo: todo en regla." : "Aún no hay existencias en esta planta."}</p> : (
              <ul className="divide-y divide-borde">
                {prioridad.map((e) => (
                  <li key={e.id_bodega + e.id_material} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium">{e.descripcion}</p>
                      <p className="truncate text-[13px] text-suave"><span className="font-mono">{e.clave}</span> · mínimo {cantidad(e.minimo)}</p>
                    </div>
                    <span className={`chip shrink-0 tabular-nums ${Number(e.existencia) === 0 ? "bg-paro text-sobre-azul" : "bg-paro-suave text-paro-texto"}`}>{cantidad(e.existencia)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <div className="entrar entrar-3 grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="consumo" className="caja-panel p-5 lg:col-span-2 lg:p-6">
          <h2 id="consumo" className="text-[20px] font-semibold">Consumo por semana</h2>
          <p className="mb-2 text-[14px] text-suave">Salidas y piezas consumidas en las últimas 12 semanas{nombrePlanta ? ` en ${nombrePlanta}` : ""}.</p>
          {semanas.some((x) => x.a > 0) ? <Barras datos={semanas} titulo="Consumo semanal" serieA="Salidas" serieB="Piezas" />
            : <p className="py-6 text-[15px] text-suave">Aún no hay salidas registradas.</p>}
        </section>
        <section aria-labelledby="top" className="caja-panel p-5 lg:p-6">
          <h2 id="top" className="text-[20px] font-semibold">Lo que más sale</h2>
          <p className="mb-3 text-[14px] text-suave">Piezas en los últimos 30 días.</p>
          {top.length === 0 ? <p className="py-4 text-[15px] text-suave">Sin salidas en 30 días.</p> : (
            <ul className="space-y-3">
              {top.map(([id, n]) => (
                <li key={id}>
                  <span className="flex items-baseline justify-between gap-3 text-[14px]"><span className="min-w-0 truncate">{nombreDe.get(id) ?? "Material"}</span><span className="font-semibold tabular-nums">{cantidad(Math.round(n))}</span></span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-panel-2"><span className="block h-full rounded-full bg-azul" style={{ width: `${(100 * n) / maxTop}%` }} /></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

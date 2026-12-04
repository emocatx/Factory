import Link from "next/link";
import { FiltroPlanta } from "@/components/almacen/FiltroPlanta";
import { Aviso } from "@/components/ui";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { existenciasDe, movimientosHoy, resumenMovimientos } from "@/lib/refaccionesDatos";
import { cantidad, dineroCorto } from "@/lib/refacciones";

export const metadata = { title: "Resumen de almacén" };

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

/** Tarjeta de cifra que lleva a su pantalla (misma pieza que usa el Resumen de Operación). */
function Acceso({ href, titulo, valor, pie, tono, chico }: { href: string; titulo: string; valor: string; pie: React.ReactNode; tono?: "paro"; chico?: boolean }) {
  return (
    <Link href={href} className="caja-panel block p-4 transition-colors hover:bg-panel-2">
      <span className="flex items-center justify-between text-[14px] font-semibold">{titulo} <span className="text-suave" aria-hidden="true">›</span></span>
      <span className={`mt-1 block truncate font-semibold leading-tight tracking-tight tabular-nums ${chico ? "text-[17px] lg:pt-[7px]" : "text-[28px]"} ${tono === "paro" ? "text-paro-texto" : ""}`}>{valor}</span>
      <span className="mt-1 block text-[12px] text-suave">{pie}</span>
    </Link>
  );
}

/**
 * Resumen del almacén: cómo está el inventario hoy (piezas, valor, alertas), lo que entra y sale y, abajo, lo que
 * más se consume. Mismo formato que el Resumen de Operación; el filtro de planta lo acota a un almacén.
 */
export default async function ResumenAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { tenant, plantas, almacen, nombrePlanta } = await contextoAlmacen(searchParams);
  const [{ existencias, falla }, hoy, mov] = await Promise.all([
    existenciasDe(almacen), movimientosHoy(tenant.zona_horaria, almacen || undefined), resumenMovimientos(almacen || undefined, 30),
  ]);
  const piezas = existencias.reduce((s, e) => s + Number(e.existencia), 0);
  const valor = existencias.reduce((s, e) => s + Number(e.valor ?? 0), 0);
  const criticos = existencias.filter((e) => e.bajo_minimo);
  const enRegla = existencias.length - criticos.length;
  const pCrit = pct(criticos.length, existencias.length);
  const qs = almacen ? `?almacen=${almacen}` : "";

  // Material que más sale: nombre y piezas del mes.
  const nombreDe = new Map(existencias.map((e) => [e.id_material, e.descripcion]));
  const [topId, topPiezas] = [...mov.porMaterial].sort((a, b) => b[1] - a[1])[0] ?? [];

  // Centro: sin planta, el ranking de plantas; con planta, lo que hay que atender primero.
  const filas = plantas.map((p) => {
    const e = existencias.filter((x) => x.id_almacen === p.id);
    return { ...p, skus: e.length, piezas: e.reduce((s, x) => s + Number(x.existencia), 0), valor: e.reduce((s, x) => s + Number(x.valor ?? 0), 0), crit: e.filter((x) => x.bajo_minimo).length };
  });
  const conStock = filas.filter((f) => f.skus > 0).sort((a, b) => b.crit - a.crit || b.valor - a.valor);
  const sinStock = filas.length - conStock.length;
  const maxValor = Math.max(1, ...conStock.map((f) => f.valor));
  const prioridad = [...criticos].sort((a, b) => Number(a.existencia) - Number(b.existencia) || Number(b.minimo) - Number(a.minimo)).slice(0, 12);

  return (
    <section aria-label="Resumen de almacén" className="grid gap-4 lg:relative lg:block lg:h-[calc(100dvh-96px)] lg:min-h-[680px] lg:overflow-hidden lg:rounded-caja lg:bg-papel">
      <div className="entrar lg:absolute lg:inset-x-5 lg:top-5 lg:z-[2] lg:flex lg:items-start lg:gap-4">
        <div className="min-w-0 lg:w-[320px] lg:shrink-0">
          <h1 className="text-[28px] font-semibold leading-[1.05] tracking-tight lg:text-[34px]">Resumen<br className="hidden lg:block" /><span className="lg:hidden"> · </span>de almacén</h1>
          <p className={`mt-2 max-w-[340px] text-[15px] font-semibold ${criticos.length ? "text-paro-texto" : "text-ok-texto"}`}>
            {existencias.length === 0 ? "Aún no hay existencias cargadas"
              : criticos.length ? `${nombrePlanta ?? "El almacén"} tiene ${cantidad(criticos.length)} de ${cantidad(existencias.length)} materiales bajo su mínimo (${pCrit}%)`
              : "Todo el inventario está en regla"}
          </p>
          <p className="mt-0.5 text-[12px] text-suave">Se actualiza con cada entrada, salida o devolución</p>
        </div>
        <div className="mt-4 lg:mx-auto lg:mt-0 lg:pt-1"><FiltroPlanta plantas={plantas} almacen={almacen} /></div>
        <div className="mt-3 lg:mt-0 lg:shrink-0 lg:pt-1">
          <Link href={`/almacen/transacciones${qs}`} className="btn-primario min-h-10 w-full sm:w-auto">Registrar movimiento</Link>
        </div>
      </div>

      {falla && <div className="lg:absolute lg:left-[340px] lg:right-5 lg:top-[96px] lg:z-[2]"><Aviso tono="paro">No se pudo leer el almacén. Recarga la página.</Aviso></div>}

      <div className="entrar entrar-2 grid gap-3 lg:absolute lg:left-5 lg:top-[168px] lg:z-[2] lg:w-[300px]">
        <div className="caja-panel p-5">
          <h2 className="text-[15px] font-semibold">Inventario</h2>
          <p className="mt-1 text-[38px] font-semibold leading-none tracking-tight tabular-nums">{cantidad(piezas)}</p>
          <p className="mt-1 text-[12px] text-suave">piezas · {cantidad(existencias.length)} materiales</p>
          <div className="mt-4 flex h-1.5 gap-[3px] overflow-hidden rounded-full bg-panel-2" role="img" aria-label={`${enRegla} en regla, ${criticos.length} bajo mínimo`}>
            <span className="rounded-full bg-ok" style={{ width: `${100 - pCrit}%` }} />
            <span className="rounded-full bg-paro" style={{ width: `${pCrit}%` }} />
          </div>
          <dl className="mt-3 space-y-0.5 text-[14px]">
            <div className="grid grid-cols-[12px_1fr_44px_52px] items-center gap-1 py-1"><span className="h-2 w-2 rounded-full bg-ok" /><dt className="text-suave">En regla</dt><dd className="text-right tabular-nums">{cantidad(enRegla)}</dd><dd className="text-right tabular-nums">{100 - pCrit}%</dd></div>
            <Link href={`/almacen/alertas${qs}`} className="-mx-2 grid w-[calc(100%+16px)] grid-cols-[12px_1fr_44px_52px_10px] items-center gap-1 rounded-xl bg-paro-suave px-2 py-1 hover:bg-paro-hover">
              <span className="h-2 w-2 rounded-full bg-paro" /><span className="text-paro-texto">Bajo mínimo</span><span className="text-right tabular-nums">{cantidad(criticos.length)}</span><span className="text-right tabular-nums">{pCrit}%</span><span className="text-suave" aria-hidden="true">›</span>
            </Link>
          </dl>
          <Link href={`/almacen/inventario${qs}`} className="enlace mt-3 inline-block text-[14px]">Ver inventario ›</Link>
        </div>
        <Acceso href={`/almacen/inventario${qs}`} titulo="Valor del inventario" valor={dineroCorto(valor)} pie="Existencia por costo unitario" />
        <Acceso href={`/almacen/alertas${qs}`} titulo="Alertas críticas" valor={cantidad(criticos.length)} tono={criticos.length ? "paro" : undefined}
          pie={criticos.length ? "Materiales que hay que reponer" : "Nada bajo su mínimo"} />
      </div>

      <div className="entrar entrar-3 caja-panel min-h-0 overflow-y-auto p-5 lg:absolute lg:bottom-[132px] lg:left-[340px] lg:right-5 lg:top-[100px] lg:z-[1]">
        {!almacen ? (
          <>
            <h2 className="text-[20px] font-semibold">Por planta</h2>
            <p className="mb-3 text-[14px] text-suave">Valor del inventario de cada planta. Elige una para ver su operación.</p>
            {conStock.length === 0 ? <p className="text-[15px] text-suave">Aún no hay existencias. Cárgalas desde Inventario → Carga por Excel.</p> : (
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
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-panel-2"><span className="block h-full rounded-full bg-azul" style={{ width: `${(100 * f.valor) / maxValor}%` }} /></span>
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
                <h2 className="text-[20px] font-semibold">Prioridad operativa</h2>
                <p className="mb-3 text-[14px] text-suave">Lo que hay que reponer primero en {nombrePlanta}.</p>
              </div>
              {criticos.length > prioridad.length && <Link href={`/almacen/alertas${qs}`} className="enlace mb-3 text-[14px] font-semibold">Ver las {cantidad(criticos.length)}</Link>}
            </div>
            {prioridad.length === 0 ? <p className="text-[15px] text-suave">{existencias.length ? "Nada bajo mínimo: todo en regla." : "Aún no hay existencias en esta planta."}</p> : (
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
      </div>

      <div className="entrar entrar-3 grid grid-cols-2 gap-3 lg:absolute lg:bottom-5 lg:left-[340px] lg:right-5 lg:z-[2] lg:grid-cols-4">
        <Acceso href={`/almacen/transacciones${qs}`} titulo="Entradas · 30 días" valor={cantidad(Math.round(mov.entradas.piezas))} pie={`${cantidad(mov.entradas.movs)} movimientos`} />
        <Acceso href={`/almacen/indicadores${qs}`} titulo="Salidas · 30 días" valor={cantidad(Math.round(mov.salidas.piezas))} pie={`${cantidad(mov.salidas.movs)} movimientos`} />
        <Acceso href={`/almacen/transacciones${qs}`} titulo="Movimientos hoy" valor={cantidad(hoy.total)} pie="Entradas, salidas y devoluciones" />
        <Acceso href={`/almacen/indicadores${qs}`} titulo="Material que más sale" chico valor={topId ? (nombreDe.get(topId) ?? "—") : "—"}
          pie={topId ? `${cantidad(Math.round(topPiezas))} piezas en 30 días` : "Sin salidas en 30 días"} />
      </div>
    </section>
  );
}

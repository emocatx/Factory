import Link from "next/link";
import { Aviso } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import type { PlantaResumen } from "@/lib/almacenResumen";
import { existenciasDe, movimientosPorPlanta } from "@/lib/refaccionesDatos";
import { cantidad, dineroCorto } from "@/lib/refacciones";

export const metadata = { title: "Resumen de almacén" };

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

/** Cifra del resumen; con href lleva a su pantalla. */
function Cifra({ href, titulo, valor, pie, tono }: { href: string; titulo: string; valor: string; pie: string; tono?: "paro" }) {
  return (
    <Link href={href} className="block rounded-[18px] bg-papel/60 p-4 transition-colors hover:bg-papel">
      <span className="flex items-center justify-between text-[13px] text-suave">{titulo} <span aria-hidden="true">›</span></span>
      <span className={`mt-1 block text-[28px] font-semibold leading-tight tracking-tight tabular-nums ${tono === "paro" ? "text-paro-texto" : ""}`}>{valor}</span>
      <span className="block text-[12px] text-suave">{pie}</span>
    </Link>
  );
}

/** Barra de estado del inventario: verde en regla, rojo bajo mínimo. */
function BarraEstado({ skus, crit }: { skus: number; crit: number }) {
  const p = pct(crit, skus);
  return (
    <div className="flex h-1.5 gap-[3px] overflow-hidden rounded-full bg-panel-2" role="img" aria-label={`${skus - crit} en regla, ${crit} bajo mínimo`}>
      <span className="rounded-full bg-ok" style={{ width: `${100 - p}%` }} />
      {crit > 0 && <span className="rounded-full bg-paro" style={{ width: `${p}%` }} />}
    </div>
  );
}

/**
 * Resumen del almacén. Sin planta: una tarjeta general y una tarjeta por planta (las de más críticos primero); al
 * pulsar una se abre su resumen (?almacen=) con lo que hay que reponer y los accesos a su operación.
 */
export default async function PaginaResumenAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { tenant, plantas, almacen, q, nombrePlanta } = await contextoAlmacen(searchParams);
  const [{ existencias, falla }, mov] = await Promise.all([existenciasDe(""), movimientosPorPlanta(tenant.zona_horaria, 30)]);
  const nombreDe = new Map(existencias.map((e) => [e.id_material, e.descripcion]));

  const armar = (id: string, nombre: string, ids: string[] | null): PlantaResumen => {
    const e = existencias.filter((x) => !ids || ids.includes(x.id_almacen));
    const c = e.filter((x) => x.bajo_minimo);
    const acum = (ids ? ids.map((i) => mov.porPlanta.get(i)) : [...mov.porPlanta.values()]).filter((a): a is NonNullable<typeof a> => !!a);
    const sum = (f: (a: (typeof acum)[number]) => number) => acum.reduce((s, a) => s + f(a), 0);
    const materiales = new Map<string, number>();
    for (const a of acum) for (const [m, n] of a.porMaterial) materiales.set(m, (materiales.get(m) ?? 0) + n);
    return {
      id, nombre, skus: e.length,
      piezas: e.reduce((s, x) => s + Number(x.existencia), 0),
      valor: e.reduce((s, x) => s + Number(x.valor ?? 0), 0),
      valorCrit: c.reduce((s, x) => s + Number(x.valor ?? 0), 0),
      crit: c.length,
      entradas: sum((a) => a.entradas), movsEntradas: sum((a) => a.movsEntradas),
      salidas: sum((a) => a.salidas), movsSalidas: sum((a) => a.movsSalidas), hoy: sum((a) => a.hoy),
      top: [...materiales].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, piezas]) => ({ nombre: nombreDe.get(m) ?? "Material", piezas })),
      // Lo que está en cero primero y luego lo más lejos de su mínimo.
      prioridad: [...c].sort((a, b) => Number(a.existencia) - Number(b.existencia) || Number(b.minimo) - Number(a.minimo)).slice(0, 12)
        .map((x) => ({ id: x.id_bodega + x.id_material, clave: x.clave, descripcion: x.descripcion, existencia: Number(x.existencia), minimo: Number(x.minimo) })),
    };
  };

  const porPlanta = plantas.map((p) => armar(p.id, p.nombre, [p.id]));
  const p = almacen ? porPlanta.find((x) => x.id === almacen) ?? null : null;
  const v = p ?? armar("", "Todas", null);
  const qs = almacen ? `?almacen=${almacen}` : "";
  const sub = !v.skus ? "Aún no hay existencias cargadas."
    : v.crit ? `${p ? p.nombre : "El inventario"} tiene ${cantidad(v.crit)} de ${cantidad(v.skus)} materiales bajo su mínimo.` : "Todo el inventario está en regla.";

  const conStock = porPlanta.filter((x) => x.skus > 0).sort((a, b) => b.crit - a.crit || b.valor - a.valor);
  const sinStock = porPlanta.filter((x) => x.skus === 0);

  return (
    <>
      <EncabezadoAlmacen titulo={p ? p.nombre : "Resumen de almacén"} sub={sub} plantas={plantas} almacen={almacen} q={q} buscador={false} />
      {p && <Link href="/almacen" className="entrar entrar-2 enlace mb-3 inline-flex min-h-10 items-center text-[14px] font-semibold">‹ Todas las plantas</Link>}
      {falla && <div className="mb-4"><Aviso tono="paro">No se pudo leer el almacén. Recarga la página.</Aviso></div>}

      <section aria-label="Inventario" className="entrar entrar-2 caja-panel mb-4 grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:p-6">
        <div>
          <h2 className="text-[15px] font-semibold">{p ? `Inventario en ${p.nombre}` : "Inventario de todas las plantas"}</h2>
          <p className="mt-1 text-[38px] font-semibold leading-none tracking-tight tabular-nums">{cantidad(v.piezas)}</p>
          <p className="mb-4 mt-1 text-[12px] text-suave">piezas · {cantidad(v.skus)} materiales{!p && ` · ${cantidad(conStock.length)} plantas con existencias`}</p>
          <BarraEstado skus={v.skus} crit={v.crit} />
          <dl className="mt-3 space-y-0.5 text-[14px]">
            <div className="grid grid-cols-[12px_1fr_56px_44px] items-center gap-1 py-1"><span className="h-2 w-2 rounded-full bg-ok" /><dt className="text-suave">En regla</dt><dd className="text-right tabular-nums">{cantidad(v.skus - v.crit)}</dd><dd className="text-right tabular-nums">{100 - pct(v.crit, v.skus)}%</dd></div>
            <Link href={`/almacen/alertas${qs}`} className="-mx-2 grid w-[calc(100%+16px)] grid-cols-[12px_1fr_56px_44px_10px] items-center gap-1 rounded-xl bg-paro-suave px-2 py-1 hover:bg-paro-hover">
              <span className="h-2 w-2 rounded-full bg-paro" /><span className="text-paro-texto">Bajo mínimo</span><span className="text-right tabular-nums">{cantidad(v.crit)}</span><span className="text-right tabular-nums">{pct(v.crit, v.skus)}%</span><span className="text-suave" aria-hidden="true">›</span>
            </Link>
          </dl>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Cifra href={`/almacen/inventario${qs}`} titulo="Valor del inventario" valor={dineroCorto(v.valor)} pie="Existencia por costo unitario" />
          <Cifra href={`/almacen/alertas${qs}`} titulo="Alertas críticas" valor={cantidad(v.crit)} tono={v.crit ? "paro" : undefined} pie={v.crit ? "Hay que reponer" : "Nada bajo mínimo"} />
          <Cifra href={`/almacen/transacciones${qs}`} titulo="Movimientos hoy" valor={cantidad(v.hoy)} pie="Entradas, salidas y devoluciones" />
          <Cifra href={`/almacen/transacciones${qs}`} titulo="Entradas · 30 días" valor={cantidad(Math.round(v.entradas))} pie={`${cantidad(v.movsEntradas)} movimientos`} />
          <Cifra href={`/almacen/indicadores${qs}`} titulo="Salidas · 30 días" valor={cantidad(Math.round(v.salidas))} pie={`${cantidad(v.movsSalidas)} movimientos`} />
          <Cifra href={`/almacen/indicadores${qs}`} titulo="Más sale" valor={v.top[0] ? v.top[0].nombre : "—"} pie={v.top[0] ? `${cantidad(Math.round(v.top[0].piezas))} piezas en 30 días` : "Sin salidas en 30 días"} />
        </div>
      </section>

      {!p ? (
        <section aria-labelledby="por-planta" className="entrar entrar-3">
          <h2 id="por-planta" className="mb-3 text-[20px] font-semibold">Por planta</h2>
          {conStock.length === 0 ? (
            <p className="caja-panel p-5 text-[15px] text-suave">Aún no hay existencias. Cárgalas desde Inventario → Carga por Excel.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {conStock.map((f) => (
                <li key={f.id}>
                  <Link href={`/almacen?almacen=${f.id}`} className="caja-panel block p-5 transition-colors hover:bg-panel-2">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 truncate text-[17px] font-semibold">{f.nombre}</p>
                      {f.crit > 0 ? <span className="chip shrink-0 bg-paro-suave text-paro-texto tabular-nums">{cantidad(f.crit)} críticos</span> : <span className="chip shrink-0 bg-ok-suave text-ok-texto">En regla</span>}
                    </div>
                    <p className="mt-0.5 text-[13px] text-suave">{cantidad(f.skus)} materiales</p>
                    <dl className="mb-4 mt-4 grid grid-cols-2 gap-3">
                      <div><dt className="text-[12px] text-suave">Valor</dt><dd className="text-[22px] font-semibold leading-tight tabular-nums">{dineroCorto(f.valor)}</dd></div>
                      <div><dt className="text-[12px] text-suave">Piezas</dt><dd className="text-[22px] font-semibold leading-tight tabular-nums">{cantidad(f.piezas)}</dd></div>
                    </dl>
                    <BarraEstado skus={f.skus} crit={f.crit} />
                    <p className="mt-2 flex justify-between text-[12px] text-suave"><span>Salidas · 30 días: {cantidad(Math.round(f.salidas))}</span><span>Entradas: {cantidad(Math.round(f.entradas))}</span></p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {sinStock.length > 0 && (
            <details className="mt-3 text-[14px] text-suave">
              <summary className="min-h-10 cursor-pointer py-2">{cantidad(sinStock.length)} plantas sin existencias todavía</summary>
              <p className="pb-2">{sinStock.map((s) => s.nombre).join(" · ")}</p>
            </details>
          )}
        </section>
      ) : (
        <div className="entrar entrar-3 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section aria-labelledby="prio" className="caja-panel p-5 lg:p-6">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 id="prio" className="text-[20px] font-semibold">Prioridad operativa</h2>
                <p className="mb-3 text-[14px] text-suave">Lo que hay que reponer primero en {nombrePlanta}.</p>
              </div>
              {p.crit > p.prioridad.length && <Link href={`/almacen/alertas${qs}`} className="enlace mb-3 text-[14px] font-semibold">Ver las {cantidad(p.crit)} ›</Link>}
            </div>
            {p.prioridad.length === 0 ? <p className="py-4 text-[15px] text-suave">{p.skus ? "Nada bajo mínimo: todo en regla." : "Aún no hay existencias en esta planta."}</p> : (
              <ul className="divide-y divide-borde">
                {p.prioridad.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium">{e.descripcion}</p>
                      <p className="truncate text-[13px] text-suave"><span className="font-mono">{e.clave}</span> · mínimo {cantidad(e.minimo)}</p>
                    </div>
                    <span className={`chip shrink-0 tabular-nums ${e.existencia === 0 ? "bg-paro text-sobre-azul" : "bg-paro-suave text-paro-texto"}`}>{cantidad(e.existencia)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="grid content-start gap-4">
            <section aria-labelledby="sale" className="caja-panel p-5">
              <h2 id="sale" className="text-[17px] font-semibold">Lo que más sale</h2>
              <p className="mb-3 text-[13px] text-suave">Piezas en 30 días.</p>
              {p.top.length === 0 ? <p className="text-[15px] text-suave">Sin salidas en 30 días.</p> : (
                <ul className="space-y-3">
                  {p.top.map((t) => (
                    <li key={t.nombre}>
                      <span className="flex items-baseline justify-between gap-3 text-[14px]"><span className="min-w-0 truncate">{t.nombre}</span><span className="font-semibold tabular-nums">{cantidad(Math.round(t.piezas))}</span></span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-panel-2"><span className="block h-full rounded-full bg-azul" style={{ width: `${(100 * t.piezas) / p.top[0].piezas}%` }} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section aria-labelledby="ir" className="caja-panel p-5">
              <h2 id="ir" className="mb-2 text-[17px] font-semibold">Operar esta planta</h2>
              <ul className="space-y-1 text-[15px]">
                {[["Inventario", "inventario"], ["Editar materiales y mínimos", "inventario&vista=materiales"], ["Transacciones", "transacciones"], ["Alertas críticas", "alertas"], ["Indicadores", "indicadores"]].map(([t, r]) => (
                  <li key={t}><Link href={`/almacen/${r.includes("&") ? r.replace("&", `?almacen=${almacen}&`) : `${r}${qs}`}`} className="-mx-2 flex min-h-10 items-center justify-between rounded-xl px-2 hover:bg-papel">{t}<span className="text-suave" aria-hidden="true">›</span></Link></li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </>
  );
}

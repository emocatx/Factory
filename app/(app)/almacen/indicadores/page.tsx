import Link from "next/link";
import { Aviso, Kpi, Segmentado } from "@/components/ui";
import { Barras } from "@/components/almacen/Barras";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { indicadoresInventario, esPeriodo, PERIODOS, type Periodo } from "@/lib/indicadoresAlmacen";
import { cantidad, DESTINOS_SALIDA, dineroCompacto, dineroCorto } from "@/lib/refacciones";
import { catalogos } from "@/lib/datos";

export const metadata = { title: "Indicadores del almacén" };

const DIA_COMPLETO: Record<string, string> = { Lun: "lunes", Mar: "martes", "Mié": "miércoles", Jue: "jueves", Vie: "viernes", "Sáb": "sábado", Dom: "domingo" };
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fechaCorta = (dia: string) => { const [, m, d] = dia.split("-").map(Number); return `${d} ${MES[m - 1]}`; };
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Cambio contra el periodo anterior: subir el gasto es atención (ámbar); bajarlo, bien (verde). */
function cambio(actual: number, previo: number, completo: boolean, subirEsMalo = true) {
  if (!completo) return { texto: "Sin historial completo del periodo anterior", tono: "neutro" as const };
  if (previo <= 0) return { texto: "Sin gasto en el periodo anterior", tono: "neutro" as const };
  const v = (actual - previo) / previo;
  if (Math.abs(v) < 0.005) return { texto: "Igual que el periodo anterior", tono: "neutro" as const };
  const sube = v > 0;
  return { texto: `${sube ? "+" : "−"}${pct(Math.abs(v))} contra el periodo anterior`, tono: (sube === subirEsMalo ? "alerta" : "ok") as "alerta" | "ok" };
}

/** Barra horizontal de una fila (proporción del valor mayor de la lista). */
function Barra({ valor, tope, clase = "bg-azul" }: { valor: number; tope: number; clase?: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-papel" aria-hidden="true">
      <div className={`h-full rounded-full ${clase}`} style={{ width: `${tope > 0 ? Math.max(2, (valor / tope) * 100) : 0}%` }} />
    </div>
  );
}

function Bloque({ id, titulo, sub, children, className = "" }: { id: string; titulo: string; sub: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={`entrar caja-panel p-5 lg:p-6 ${className}`}>
      <h2 id={id} className="text-[20px] font-semibold">{titulo}</h2>
      <p className="mb-4 text-[14px] text-suave">{sub}</p>
      {children}
    </section>
  );
}

/**
 * Indicadores de inventario de una planta: cuánto se gasta y se compra, en qué (categorías, materiales, equipos),
 * para qué (orden, equipo, uso general), cuándo, qué falta reponer y cuánto dinero está parado en el almacén.
 */
export default async function IndicadoresAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen & { periodo?: string }> }) {
  const { plantas, almacen, q, tenant, f } = await contextoAlmacen(searchParams, { requerirPlanta: true });
  const periodo: Periodo = esPeriodo((f as { periodo?: string }).periodo) ? (f as { periodo: Periodo }).periodo : "mes";
  const [ind, cat] = await Promise.all([indicadoresInventario(almacen, periodo, tenant.zona_horaria), catalogos()]);
  if (!ind) return null;
  const equipo = new Map(cat.equipos.map((e) => [e.id_equipo, e]));
  const nombrePlanta = new Map(plantas.map((p) => [p.id, p.nombre]));
  const href = (p: Periodo) => `?${new URLSearchParams({ almacen, periodo: p })}`;
  const rango = `${fechaCorta(ind.periodo.ini)} – ${fechaCorta(ind.periodo.fin)}`;

  const meses = ind.meses.map((m) => ({ etiqueta: `${MES[Number(m.mes.slice(5)) - 1]} ${m.mes.slice(2, 4)}`, a: Math.round(m.entradas), b: Math.round(m.salidas) }));
  const topCat = Math.max(0, ...ind.categorias.map((c) => c.actual));
  const topMat = ind.top[0]?.importe ?? 0;
  const equipos = [...ind.porEquipo].map(([id, g]) => ({ id, ...g, e: equipo.get(id) })).filter((r) => r.importe > 0).sort((a, b) => b.importe - a.importe);
  const topEq = equipos[0]?.importe ?? 0;
  const destino = [
    { t: "Con orden de mantenimiento", v: ind.destino.orden, clase: "bg-azul" },
    { t: "A un equipo, sin orden", v: ind.destino.equipo, clase: "bg-ok" },
    // Destinos que no son un equipo (EPP, limpieza…): solo los que tuvieron gasto en el periodo.
    ...DESTINOS_SALIDA.filter((d) => ind.destino[d.valor] > 0).map((d) => ({ t: d.etiqueta, v: ind.destino[d.valor], clase: "bg-renta" })),
    { t: "Sin dato (salidas anteriores al cambio)", v: ind.destino.sinDato, clase: "bg-suave" },
  ];
  const totalDestino = destino.reduce((s, d) => s + d.v, 0);
  const topSemana = Math.max(0, ...ind.semana.map((d) => d.importe));
  const diaFuerte = [...ind.semana].sort((a, b) => b.importe - a.importe)[0];
  const cGasto = cambio(ind.gasto, ind.gastoPrev, ind.previoCompleto);
  const cCompras = cambio(ind.compras, ind.comprasPrev, ind.previoCompleto);

  return (
    <>
      <EncabezadoAlmacen titulo="Indicadores" sub="Cuánto se gasta y se compra, en qué, para qué y cuándo; qué falta reponer y cuánto dinero está parado."
        plantas={plantas} almacen={almacen} q={q} buscador={false} />
      {ind.falla && <div className="mb-4"><Aviso tono="paro">No se pudieron leer todos los datos. Recarga la página.</Aviso></div>}

      <div className="entrar mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmentado etiqueta="Periodo" actual={periodo} opciones={PERIODOS.map((p) => ({ ...p, href: href(p.v) }))} />
        <p className="text-[14px] text-suave">{rango} · contra {fechaCorta(ind.periodo.prevIni)} – {fechaCorta(ind.periodo.prevFin)} · historial desde {fechaCorta(ind.primerDia)}</p>
      </div>

      <section aria-label="Resumen del inventario" className="entrar entrar-2 mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Kpi etiqueta="Gasto en refacciones" valor={dineroCorto(ind.gasto)} insignia={cGasto}
          pie={`${cantidad(ind.salidas)} ${ind.salidas === 1 ? "salida" : "salidas"}`} info="Salidas menos devoluciones del periodo, al costo de cada movimiento." />
        <Kpi etiqueta="Compras (entradas)" valor={dineroCorto(ind.compras)} insignia={cCompras}
          pie={ind.compras > ind.gasto ? "Entró más de lo que salió: el inventario crece." : "Salió más de lo que entró: el inventario baja."}
          info="Entradas del periodo al costo capturado." />
        <Kpi etiqueta="Valor del inventario hoy" valor={dineroCorto(ind.valor)}
          pie={ind.rotacion ? `Rota ${ind.rotacion.toLocaleString("es-MX", { maximumFractionDigits: 1 })} veces al año` : "Sin consumo para calcular la rotación"}
          info="Existencia por costo unitario. Rotación = gasto de 12 meses entre el valor de hoy." />
        <Kpi etiqueta="Cobertura" valor={ind.diasCobertura === null ? "—" : `${cantidad(ind.diasCobertura)} días`}
          pie="Lo que dura el inventario al ritmo de gasto de los últimos 90 días."
          info="Valor del inventario entre el gasto diario promedio de 90 días. Mucha cobertura = dinero parado; poca = riesgo de faltante." />
        <Kpi etiqueta="Bajo mínimo" valor={cantidad(ind.bajoMinimo)} tono={ind.criticosBajos ? "paro" : "normal"}
          insignia={ind.criticosBajos ? { texto: `${ind.criticosBajos} de clase A`, tono: "paro" } : { texto: "Ninguno de clase A", tono: "ok" }}
          pie={`${cantidad(ind.agotados)} ya en cero`} info="Materiales activos con existencia por debajo de su mínimo. Clase A: los de mayor valor o más críticos." />
        <Kpi etiqueta="Dinero parado" valor={dineroCorto(ind.paradoValor)}
          pie={`${cantidad(ind.paradoN)} materiales sin salida en 6 meses${ind.historialCorto ? ` (historial desde ${fechaCorta(ind.primerDia)})` : ""}`} info="Valor de lo que tiene existencia y no ha salido en 180 días." />
      </section>

      <Bloque id="ind-meses" titulo="Compras y gasto por mes" sub="Entradas contra salidas (menos devoluciones) de cada mes, en pesos. Si las compras van arriba del gasto mes con mes, el almacén crece." className="entrar-3 mb-4">
        {meses.length ? <Barras datos={meses} titulo="Compras y gasto por mes" serieA="Compras" serieB="Gasto" formato={dineroCompacto} />
          : <p className="py-6 text-[15px] text-suave">Aún no hay movimientos en esta planta.</p>}
      </Bloque>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Bloque id="ind-categorias" titulo="En qué se gasta" sub={`Gasto por categoría, ${rango}, y su cambio contra el periodo anterior.`} className="entrar-3">
          {ind.categorias.length ? (
            <ul className="space-y-3">
              {ind.categorias.map((c) => {
                const k = cambio(c.actual, c.previo, ind.previoCompleto);
                return (
                  <li key={c.nombre} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 truncate text-[15px] font-medium">{c.nombre}</p>
                      <p className="shrink-0 text-[15px] font-semibold tabular-nums">{dineroCorto(c.actual)}</p>
                    </div>
                    <Barra valor={c.actual} tope={topCat} />
                    <p className={`text-[13px] ${k.tono === "alerta" ? "text-alerta-texto" : k.tono === "ok" ? "text-ok-texto" : "text-suave"}`}>
                      {ind.gasto > 0 ? `${pct(c.actual / ind.gasto)} del gasto · ` : ""}{k.texto}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : <p className="py-4 text-[15px] text-suave">Sin gasto en este periodo.</p>}
        </Bloque>

        <Bloque id="ind-destino" titulo="Para qué se usó" sub="A dónde fue el gasto de las salidas del periodo. Lo que va a una orden o a un equipo se puede explicar; lo demás conviene revisarlo." className="entrar-3">
          <ul className="space-y-3">
            {destino.map((d) => (
              <li key={d.t} className="space-y-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="flex min-w-0 items-center gap-2 text-[15px]"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${d.clase}`} aria-hidden="true" /><span className="truncate">{d.t}</span></p>
                  <p className="shrink-0 text-[15px] font-semibold tabular-nums">{dineroCorto(d.v)}</p>
                </div>
                <Barra valor={d.v} tope={totalDestino} clase={d.clase} />
                <p className="text-[13px] text-suave">{totalDestino > 0 ? pct(d.v / totalDestino) : "0%"} del gasto</p>
              </li>
            ))}
          </ul>
        </Bloque>
      </div>

      <Bloque id="ind-materiales" titulo="Materiales que más gasto generan" className="entrar-4 mb-4"
        sub={ind.pareto80 ? `${ind.pareto80} de ${ind.materialesConGasto} materiales hacen el 80% del gasto: ahí está el ahorro (mejor precio, otro proveedor o revisar por qué se cambian tanto).` : "Lo que más se llevó en el periodo."}>
        {ind.top.length ? (
          <ol className="space-y-3">
            {ind.top.map((m, i) => (
              <li key={m.id}>
                <Link href={`/almacen/m/${m.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 rounded-[12px] transition-colors hover:bg-papel">
                  <p className="min-w-0 truncate text-[15px]"><span className="mr-2 tabular-nums text-suave">{i + 1}.</span><span className="font-mono font-semibold">{m.clave}</span> <span className="font-medium">{m.descripcion}</span></p>
                  <p className="text-[15px] font-semibold tabular-nums">{dineroCorto(m.importe)}</p>
                  <div className="col-span-2"><Barra valor={m.importe} tope={topMat} /></div>
                  <p className="col-span-2 text-[13px] text-suave">{m.categoria} · {cantidad(m.piezas)} piezas en {m.salidas} {m.salidas === 1 ? "salida" : "salidas"} · acumulado {pct(m.acumulado)}</p>
                </Link>
              </li>
            ))}
          </ol>
        ) : <p className="py-4 text-[15px] text-suave">Sin salidas en este periodo.</p>}
      </Bloque>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Bloque id="ind-equipos" titulo="Gasto por equipo" sub={`Salidas menos devoluciones ligadas a un equipo, ${rango}.`} className="entrar-4">
          {equipos.length ? (
            <ol className="space-y-3">
              {equipos.slice(0, 10).map((r, i) => (
                <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1">
                  <p className="min-w-0 truncate text-[15px]"><span className="mr-2 tabular-nums text-suave">{i + 1}.</span><span className="font-medium">{r.e?.nombre_equipo ?? "Equipo dado de baja"}</span>
                    <span className="text-[13px] text-suave"> · {r.e ? nombrePlanta.get(r.e.id_almacen ?? "") ?? "" : ""}{r.e?.sap_id ? ` · SAP ${r.e.sap_id}` : ""}</span></p>
                  <p className="text-[15px] font-semibold tabular-nums">{dineroCorto(r.importe)}</p>
                  <div className="col-span-2"><Barra valor={r.importe} tope={topEq} /></div>
                </li>
              ))}
            </ol>
          ) : <p className="py-4 text-[15px] text-suave">Aún no hay salidas ligadas a un equipo en este periodo. Desde el 9 de diciembre cada salida pide el equipo.</p>}
        </Bloque>

        <Bloque id="ind-semana" titulo="Cuándo sale más" sub={diaFuerte && diaFuerte.importe > 0 ? `El ${DIA_COMPLETO[diaFuerte.etiqueta]} es el día de más gasto en el periodo.` : "Salidas por día de la semana en el periodo."} className="entrar-4">
          <ul className="space-y-2.5">
            {ind.semana.map((d) => (
              <li key={d.etiqueta} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3">
                <span className="text-[14px] text-suave">{d.etiqueta}</span>
                <Barra valor={d.importe} tope={topSemana} />
                <span className="text-right text-[14px] tabular-nums"><span className="font-semibold">{dineroCompacto(d.importe)}</span><span className="text-suave"> · {d.salidas}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] text-suave">Pesos y número de salidas.</p>
        </Bloque>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Bloque id="ind-reponer" titulo="Por reponer" className="entrar-4"
          sub={ind.reabastecerN ? `${ind.reabastecerN} materiales bajo mínimo. Primero los de clase A; los días salen del consumo de 90 días.` : "Ningún material está bajo su mínimo."}>
          {ind.reabastecer.length > 0 && (
            <ul className="divide-y divide-borde">
              {ind.reabastecer.map((r) => (
                <li key={r.id}>
                  <Link href={`/almacen/m/${r.id}`} className="flex items-start gap-3 py-2.5 transition-colors hover:bg-papel">
                    <span className={`chip shrink-0 ${r.clase === "A" ? "bg-paro-suave text-paro-texto" : r.clase === "B" ? "bg-alerta-suave text-alerta-texto" : "bg-papel text-suave"}`}>{r.clase}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]"><span className="font-mono font-semibold">{r.clave}</span> {r.descripcion}</span>
                      <span className="block text-[13px] text-suave">
                        Hay {cantidad(r.existencia)} de {cantidad(r.minimo)} mín. · {r.diasRestantes === null ? "sin consumo reciente" : r.diasRestantes === 0 ? "ya no alcanza" : `alcanza ~${r.diasRestantes} días`}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[13px] text-suave">Pedir<span className="block text-[15px] font-semibold text-tinta tabular-nums">{cantidad(r.sugerido)} {r.unidad}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {ind.reabastecerN > ind.reabastecer.length && (
            <Link href={`/almacen/inventario?${new URLSearchParams({ almacen })}`} className="enlace mt-3 inline-flex min-h-10 items-center text-[14px]">Ver los {ind.reabastecerN} en Inventario ›</Link>
          )}
        </Bloque>

        <Bloque id="ind-parado" titulo="Dinero parado" className="entrar-4"
          sub={ind.paradoN ? `${dineroCorto(ind.paradoValor)} en ${ind.paradoN} materiales sin salida en 6 meses${ind.historialCorto ? ` (el historial empieza el ${fechaCorta(ind.primerDia)})` : ""}. Candidatos a bajar su máximo, mover a otra planta o dejar de comprar.` : "Todo lo que hay en existencia ha salido en los últimos 6 meses."}>
          {ind.parado.length > 0 && (
            <ul className="divide-y divide-borde">
              {ind.parado.map((p) => (
                <li key={p.id}>
                  <Link href={`/almacen/m/${p.id}`} className="flex items-baseline gap-3 py-2.5 transition-colors hover:bg-papel">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]"><span className="font-mono font-semibold">{p.clave}</span> {p.descripcion}</span>
                      <span className="block text-[13px] text-suave">{cantidad(p.existencia)} {p.unidad} · {p.ultima ? `última salida ${fechaCorta(p.ultima)}` : "sin salidas registradas"}</span>
                    </span>
                    <span className="shrink-0 text-[15px] font-semibold tabular-nums">{dineroCorto(p.valor)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Bloque>
      </div>
    </>
  );
}

"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Desplegable } from "@/components/Desplegable";
import { useTema } from "@/components/Tema";
import { cantidad, dineroCorto } from "@/lib/refacciones";
import type { PlantaResumen } from "@/lib/almacenResumen";

// La escena solo se descarga en escritorio con WebGL (misma que el Resumen de Operación).
const Escena3D = dynamic(() => import("@/components/home/Escena3D"), { ssr: false, loading: () => <div className="flex h-full items-center justify-center text-[14px] text-suave">Cargando la planta…</div> });

const VIDRIO = "rounded-[22px] vidrio";
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

/** 3D solo con pantalla ancha, puntero fino (mouse) y WebGL; si no, la versión 2D. */
function useModoVista() {
  const [modo, setModo] = useState<"3d" | "2d" | null>(null);
  const [quieto, setQuieto] = useState(false);
  useEffect(() => {
    const ancho = window.matchMedia("(min-width: 1024px) and (pointer: fine)");
    const movimiento = window.matchMedia("(prefers-reduced-motion: reduce)");
    const webgl = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
    const actualizar = () => setModo(ancho.matches && webgl ? "3d" : "2d");
    actualizar();
    setQuieto(movimiento.matches);
    ancho.addEventListener("change", actualizar);
    return () => ancho.removeEventListener("change", actualizar);
  }, []);
  return { modo, quieto };
}

function Acceso({ href, titulo, valor, pie, tono, chico }: { href: string; titulo: string; valor: string; pie: React.ReactNode; tono?: "paro"; chico?: boolean }) {
  return (
    <Link href={href} className={`block p-4 transition-colors hover:bg-vidrio-fuerte ${VIDRIO}`}>
      <span className="flex items-center justify-between text-[14px] font-semibold">{titulo} <span className="text-suave" aria-hidden="true">›</span></span>
      <span className={`mt-2 block font-semibold leading-tight tabular-nums ${chico ? "line-clamp-2 text-[17px]" : "text-[28px] leading-none"} ${tono === "paro" ? "text-paro-texto" : ""}`}>{valor}</span>
      <span className="mt-1.5 block text-[12px] text-suave">{pie}</span>
    </Link>
  );
}

/** Resumen del almacén: la planta 3D con el inventario (naves en rojo si tienen refacciones bajo mínimo) y el vidrio encima. */
export function ResumenAlmacen({ plantas, todas, inicial, sinExistencias }: {
  plantas: PlantaResumen[]; todas: PlantaResumen; inicial: string | null; sinExistencias: boolean;
}) {
  const { modo, quieto } = useModoVista();
  const oscuro = useTema() === "oscuro";
  const [sel, setSel] = useState<string | null>(inicial);
  const p = plantas.find((x) => x.id === sel) ?? null;
  const v = p ?? todas;

  const elegir = useCallback((id: string | null) => {
    setSel(id);
    const u = new URL(window.location.href);
    if (id) u.searchParams.set("almacen", id); else u.searchParams.delete("almacen");
    window.history.replaceState(null, "", u);
  }, []);

  const naves = useMemo(() => plantas.filter((x) => !sel || x.id === sel)
    .map((x) => ({ id: x.id, nombre: x.nombre, total: x.skus, paro: x.crit, detenidos: [] as string[], operando: [] as [string, boolean][], ficha: null })), [plantas, sel]);
  const ordenadas = useMemo(() => [...plantas].sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true })), [plantas]);

  const qs = sel ? `?almacen=${sel}` : "";
  const enRegla = v.skus - v.crit;
  const pCrit = pct(v.crit, v.skus);
  const hallazgo = v.skus === 0 ? "Aún no hay existencias cargadas"
    : v.crit ? `${p ? p.nombre : "El inventario"} tiene ${cantidad(v.crit)} de ${cantidad(v.skus)} materiales bajo su mínimo (${pCrit}%)` : "Todo el inventario está en regla";

  const titulo = (
    <div className="min-w-0">
      <h1 className="text-[28px] font-semibold leading-[1.05] tracking-tight lg:text-[34px]">Resumen<br className="hidden lg:block" /><span className="lg:hidden"> · </span>de almacén</h1>
      <p className={`mt-2 max-w-[340px] text-[15px] font-semibold ${v.crit ? "text-paro-texto" : "text-ok-texto"}`}>{hallazgo}</p>
      <p className="mt-0.5 text-[12px] text-suave">Se actualiza con cada entrada, salida o devolución</p>
    </div>
  );
  const filtro = (
    <Desplegable id="almacen-planta-resumen" compacto etiqueta="Planta" value={sel ?? ""} onChange={(x) => elegir(x || null)}
      opciones={[{ valor: "", etiqueta: "Todas" }, ...ordenadas.map((x) => ({ valor: x.id, etiqueta: x.nombre }))]} />
  );
  const accion = <Link href={`/almacen/transacciones${qs}`} className="btn-primario min-h-10 w-full sm:w-auto">Registrar movimiento</Link>;

  const inventario = (
    <div className={`p-5 ${VIDRIO}`}>
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-[15px] font-semibold">{p ? `Inventario en ${p.nombre}` : "Inventario"}</h2>
        {p && <button type="button" onClick={() => elegir(null)} className="chip cursor-pointer bg-papel text-tinta hover:bg-panel-2" aria-label="Quitar filtro de planta">{p.nombre} ×</button>}
      </div>
      <p className="mt-1 text-[38px] font-semibold leading-none tracking-tight tabular-nums">{cantidad(v.piezas)}</p>
      <p className="mt-1 text-[12px] text-suave">piezas · {cantidad(v.skus)} materiales</p>
      <div className="mt-4 flex h-1.5 gap-[3px] overflow-hidden rounded-full bg-panel-2" role="img" aria-label={`${enRegla} en regla, ${v.crit} bajo mínimo`}>
        <span className="rounded-full bg-ok" style={{ width: `${100 - pCrit}%` }} />
        <span className="rounded-full bg-paro" style={{ width: `${pCrit}%` }} />
      </div>
      <dl className="mt-3 space-y-0.5 text-[14px]">
        <div className="grid grid-cols-[12px_1fr_44px_52px] items-center gap-1 py-1"><span className="h-2 w-2 rounded-full bg-ok" /><dt className="text-suave">En regla</dt><dd className="text-right tabular-nums">{cantidad(enRegla)}</dd><dd className="text-right tabular-nums">{100 - pCrit}%</dd></div>
        <Link href={`/almacen/alertas${qs}`} className="-mx-2 grid w-[calc(100%+16px)] grid-cols-[12px_1fr_44px_52px_10px] items-center gap-1 rounded-xl bg-paro-suave px-2 py-1 hover:bg-paro-hover">
          <span className="h-2 w-2 rounded-full bg-paro" /><span className="text-paro-texto">Bajo mínimo</span><span className="text-right tabular-nums">{cantidad(v.crit)}</span><span className="text-right tabular-nums">{pCrit}%</span><span className="text-suave" aria-hidden="true">›</span>
        </Link>
      </dl>
      <Link href={`/almacen/inventario${qs}`} className="enlace mt-3 inline-block text-[14px]">Ver inventario ›</Link>
    </div>
  );
  const valor = <Acceso href={`/almacen/inventario${qs}`} titulo="Valor del inventario" valor={dineroCorto(v.valor)} pie="Existencia por costo unitario" />;
  const alertas = <Acceso href={`/almacen/alertas${qs}`} titulo="Alertas críticas" valor={cantidad(v.crit)} tono={v.crit ? "paro" : undefined} pie={v.crit ? "Materiales que hay que reponer" : "Nada bajo su mínimo"} />;
  const entradas = <Acceso href={`/almacen/transacciones${qs}`} titulo="Entradas · 30 días" valor={cantidad(Math.round(v.entradas))} pie={`${cantidad(v.movsEntradas)} movimientos`} />;
  const salidas = <Acceso href={`/almacen/indicadores${qs}`} titulo="Salidas · 30 días" valor={cantidad(Math.round(v.salidas))} pie={`${cantidad(v.movsSalidas)} movimientos`} />;
  const hoy = <Acceso href={`/almacen/transacciones${qs}`} titulo="Movimientos hoy" valor={cantidad(v.hoy)} pie="Entradas, salidas y devoluciones" />;
  const top = v.top[0];
  const masSale = <Acceso href={`/almacen/indicadores${qs}`} titulo="Material que más sale" chico valor={top ? top.nombre : "—"} pie={top ? `${cantidad(Math.round(top.piezas))} piezas en 30 días` : "Sin salidas en 30 días"} />;

  const prioridad = (
    <ul className="divide-y divide-borde">
      {v.prioridad.map((e) => (
        <li key={e.id} className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-medium">{e.descripcion}</p>
            <p className="truncate text-[13px] text-suave"><span className="font-mono">{e.clave}</span> · mínimo {cantidad(e.minimo)}</p>
          </div>
          <span className={`chip shrink-0 tabular-nums ${e.existencia === 0 ? "bg-paro text-sobre-azul" : "bg-paro-suave text-paro-texto"}`}>{cantidad(e.existencia)}</span>
        </li>
      ))}
    </ul>
  );

  if (modo === null) return <div className="esqueleto h-[calc(100dvh-96px)] min-h-[560px]" aria-hidden="true" />;

  if (modo === "3d") {
    return (
      <section className="relative h-[calc(100dvh-96px)] min-h-[680px] overflow-hidden rounded-caja bg-papel" aria-label="Resumen de almacén: planta">
        <Escena3D modo="almacen" naves={naves} seleccion={null} onSelect={elegir} onTaller={() => {}} quieto={quieto} oscuro={oscuro} />
        <div className="pointer-events-none absolute inset-x-5 top-5 z-[2] flex items-start gap-4">
          <div className="pointer-events-auto w-[320px] shrink-0">{titulo}</div>
          <div className="pointer-events-auto mx-auto pt-1">{filtro}</div>
          <div className="pointer-events-auto flex shrink-0 items-start gap-2 pt-1">{accion}</div>
        </div>
        <div className="absolute left-5 top-[168px] z-[2] grid w-[300px] gap-3">{inventario}{valor}{alertas}</div>
        {p && (
          <aside aria-label={`Prioridad operativa en ${p.nombre}`} className="absolute bottom-[130px] right-4 top-[100px] z-[3] flex w-[340px] flex-col rounded-[22px] vidrio-fuerte">
            <div className="p-5 pb-2">
              <h2 className="text-[20px] font-semibold">Prioridad operativa</h2>
              <p className="text-[13px] text-suave">Lo que hay que reponer primero en {p.nombre}.</p>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-3">
              {p.prioridad.length ? prioridad : <p className="py-4 text-[15px] text-suave">{p.skus ? "Nada bajo mínimo: todo en regla." : "Aún no hay existencias en esta planta."}</p>}
            </div>
            {p.crit > p.prioridad.length && <Link href={`/almacen/alertas${qs}`} className="enlace px-5 pb-4 text-[14px] font-semibold">Ver las {cantidad(p.crit)} ›</Link>}
          </aside>
        )}
        <div className="absolute bottom-5 left-[340px] right-5 z-[2] grid grid-cols-4 gap-3">{entradas}{salidas}{hoy}{masSale}</div>
        {sinExistencias && <p className="absolute left-1/2 top-[84px] z-[2] -translate-x-1/2 rounded-full vidrio px-4 py-2 text-[14px] text-suave">Aún no hay existencias. Cárgalas desde Inventario → Carga por Excel.</p>}
      </section>
    );
  }

  // Celular, tablet o sin WebGL: lo mismo en 2D, sin la escena.
  return (
    <div className="grid gap-4">
      {titulo}
      {accion}
      <div>{filtro}</div>
      <div className="grid gap-4 md:grid-cols-2">{inventario}{p ? (
        <section className={`p-5 ${VIDRIO}`} aria-labelledby="prio-2d">
          <h2 id="prio-2d" className="text-[15px] font-semibold">Prioridad operativa</h2>
          {p.prioridad.length ? prioridad : <p className="py-4 text-[15px] text-suave">Nada bajo mínimo.</p>}
        </section>
      ) : (
        <section className={`p-5 ${VIDRIO}`} aria-labelledby="plantas-2d">
          <h2 id="plantas-2d" className="text-[15px] font-semibold">Plantas con refacciones bajo mínimo</h2>
          <ul className="mt-3 space-y-1">
            {plantas.filter((x) => x.crit > 0).sort((a, b) => b.crit - a.crit).slice(0, 12).map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => elegir(x.id)} className="w-full cursor-pointer rounded-2xl p-3 text-left hover:bg-papel">
                  <span className="flex items-baseline justify-between gap-3 text-[15px]"><span className="font-medium">{x.nombre}</span><span className="tabular-nums text-paro-texto">{x.crit} <span className="text-suave">de {x.skus}</span></span></span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-panel-2"><span className="block h-full rounded-full bg-paro" style={{ width: `${pct(x.crit, x.skus)}%` }} /></span>
                </button>
              </li>
            ))}
            {!plantas.some((x) => x.crit > 0) && <li className="py-3 text-[15px] text-suave">{sinExistencias ? "Aún no hay existencias cargadas." : "Ninguna planta bajo mínimo."}</li>}
          </ul>
        </section>
      )}</div>
      <div className="grid gap-3 sm:grid-cols-3">{valor}{alertas}{hoy}</div>
      <div className="grid gap-3 sm:grid-cols-3">{entradas}{salidas}{masSale}</div>
    </div>
  );
}

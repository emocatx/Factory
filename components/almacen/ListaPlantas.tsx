"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Desplegable } from "@/components/Desplegable";
import { cantidad, dineroCorto } from "@/lib/refacciones";
import type { PlantaResumen } from "@/lib/almacenResumen";

const ORDENES = [
  { valor: "criticos", etiqueta: "Más críticos", f: (p: PlantaResumen) => p.crit },
  { valor: "valor-alto", etiqueta: "Mayor valor", f: (p: PlantaResumen) => p.valor },
  { valor: "valor-bajo", etiqueta: "Menor valor", f: (p: PlantaResumen) => -p.valor },
  { valor: "salidas", etiqueta: "Más salidas", f: (p: PlantaResumen) => p.salidas },
  { valor: "entradas", etiqueta: "Más entradas", f: (p: PlantaResumen) => p.entradas },
  { valor: "piezas", etiqueta: "Más piezas", f: (p: PlantaResumen) => p.piezas },
];

/** Todas las plantas a la vez, en tarjetas chicas que se pueden ordenar por la métrica que importe. */
export function ListaPlantas({ plantas }: { plantas: PlantaResumen[] }) {
  const [orden, setOrden] = useState("criticos");
  const lista = useMemo(() => {
    const f = ORDENES.find((o) => o.valor === orden)?.f ?? ORDENES[0].f;
    // Las plantas sin existencias siempre van al final.
    return [...plantas].sort((a, b) => Number(b.skus > 0) - Number(a.skus > 0) || f(b) - f(a) || a.nombre.localeCompare(b.nombre, "es", { numeric: true }));
  }, [plantas, orden]);

  return (
    <section aria-labelledby="por-planta" className="entrar entrar-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="por-planta" className="text-[20px] font-semibold">Todas las plantas</h2>
          <p className="text-[14px] text-suave">{cantidad(plantas.length)} almacenes · pulsa uno para entrar a su operación.</p>
        </div>
        <Desplegable id="orden-plantas" compacto etiqueta="Ordenar" value={orden} onChange={setOrden} opciones={ORDENES.map(({ valor, etiqueta }) => ({ valor, etiqueta }))} />
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {lista.map((p) => {
          const vacia = p.skus === 0;
          return (
            <li key={p.id}>
              <Link href={`/almacen?almacen=${p.id}`} className={`caja-panel block p-4 transition-colors hover:bg-panel-2 ${vacia ? "opacity-70" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 truncate text-[15px] font-semibold">{p.nombre}</p>
                  {vacia ? <span className="chip shrink-0 bg-papel text-suave">Sin existencias</span>
                    : p.crit > 0 ? <span className="chip shrink-0 bg-paro-suave tabular-nums text-paro-texto">{cantidad(p.crit)} críticos</span>
                    : <span className="chip shrink-0 bg-ok-suave text-ok-texto">En regla</span>}
                </div>
                <p className="mt-2 text-[22px] font-semibold leading-none tracking-tight tabular-nums">{dineroCorto(p.valor)}</p>
                <p className="mt-1 text-[12px] text-suave">{cantidad(p.piezas)} piezas · {cantidad(p.skus)} materiales</p>
                <div className="mt-3 flex h-1.5 gap-[3px] overflow-hidden rounded-full bg-panel-2" role="img" aria-label={`${p.skus - p.crit} en regla, ${p.crit} bajo mínimo`}>
                  {!vacia && <span className="rounded-full bg-ok" style={{ width: `${100 - (100 * p.crit) / p.skus}%` }} />}
                  {p.crit > 0 && <span className="rounded-full bg-paro" style={{ width: `${(100 * p.crit) / p.skus}%` }} />}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                  <div><dt className="text-suave">Salidas · 30 días</dt><dd className="text-[15px] font-semibold tabular-nums">{cantidad(Math.round(p.salidas))}</dd></div>
                  <div><dt className="text-suave">Entradas · 30 días</dt><dd className="text-[15px] font-semibold tabular-nums">{cantidad(Math.round(p.entradas))}</dd></div>
                </dl>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

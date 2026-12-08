"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Desplegable } from "@/components/Desplegable";
import { EVENTO_BUSQUEDA } from "./busqueda";

/**
 * Cabecera de cada pantalla del almacén: tarjeta con la planta activa, el título, el subtítulo y a la derecha el
 * selector de planta y la búsqueda de material. La planta y la búsqueda viajan en la dirección (?almacen= y ?q=),
 * así se conservan al cambiar de sección y se pueden compartir.
 */
export function EncabezadoAlmacen({ titulo, sub, plantas, almacen, q, buscador = true, vivo = false }: {
  titulo: string; sub: string; plantas: { id: string; nombre: string }[]; almacen: string; q: string; buscador?: boolean;
  /** La búsqueda filtra la tabla mientras se escribe, sin recargar (la tabla escucha el aviso de la cabecera). */
  vivo?: boolean;
}) {
  const ruta = usePathname();
  const router = useRouter();
  const sp = useSearchParams();
  const [texto, setTexto] = useState(q);
  const nombre = plantas.find((p) => p.id === almacen)?.nombre;

  function ir(cambios: Record<string, string>) {
    const n = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k); }
    router.push(`${ruta}${n.size ? `?${n}` : ""}`, { scroll: false });
  }

  function escribir(v: string) {
    setTexto(v);
    if (!vivo) return;
    const n = new URLSearchParams(window.location.search);
    if (v.trim()) n.set("q", v.trim()); else n.delete("q");
    window.history.replaceState(null, "", `${ruta}${n.size ? `?${n}` : ""}`);
    window.dispatchEvent(new CustomEvent(EVENTO_BUSQUEDA, { detail: v.trim() }));
  }

  return (
    <header className="entrar relative z-20 mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-4 rounded-[24px] bg-panel p-5 lg:p-6">
      <div className="min-w-0 max-w-xl">
        <span className="chip bg-papel text-[12px] text-suave">Filtro global · {nombre ?? "Todas las plantas"}</span>
        <h1 className="mt-3 text-[28px] font-semibold leading-[1.05] tracking-tight lg:text-[34px]">{titulo}</h1>
        <p className="mt-1.5 text-[15px] text-suave">{sub}</p>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
        <Desplegable id="almacen-planta" compacto value={almacen} onChange={(v) => ir({ almacen: v })}
          opciones={[{ valor: "", etiqueta: "Todas las plantas" }, ...plantas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))]} />
        {buscador && (
          <form role="search" onSubmit={(e) => { e.preventDefault(); ir({ q: texto.trim() }); }} className="min-w-0 flex-1 lg:w-64 lg:flex-none">
            <input type="search" value={texto} onChange={(e) => escribir(e.target.value)} placeholder="Buscar SKU o descripción" aria-label="Buscar SKU o descripción"
              maxLength={80} className="min-h-11 w-full rounded-[14px] border border-borde-campo bg-campo px-3.5 text-[15px] outline-none focus-visible:border-azul focus-visible:ring-4 focus-visible:ring-azul/20" />
          </form>
        )}
      </div>
    </header>
  );
}

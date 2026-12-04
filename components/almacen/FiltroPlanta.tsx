"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Desplegable } from "@/components/Desplegable";

/** Filtro de planta en píldora (igual que el del Resumen de Operación); la planta viaja en ?almacen=. */
export function FiltroPlanta({ plantas, almacen }: { plantas: { id: string; nombre: string }[]; almacen: string }) {
  const ruta = usePathname();
  const router = useRouter();
  const sp = useSearchParams();
  function elegir(v: string) {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set("almacen", v); else n.delete("almacen");
    router.push(`${ruta}${n.size ? `?${n}` : ""}`, { scroll: false });
  }
  return (
    <Desplegable id="almacen-planta-resumen" compacto etiqueta="Planta" value={almacen} onChange={elegir}
      opciones={[{ valor: "", etiqueta: "Todas" }, ...plantas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))]} />
  );
}

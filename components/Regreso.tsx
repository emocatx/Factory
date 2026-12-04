"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { conContexto } from "@/lib/filtros";
import { DESTINOS_REGRESO } from "@/lib/navegacion";

/**
 * "‹ Resumen": aparece cuando se llegó a una pantalla desde una tarjeta o un enlace de otra (marca ?de=resumen) y
 * lleva de vuelta con la planta y el periodo que se tenían. Al usar el menú lateral la marca no viaja: ahí no hay
 * nada a lo que "regresar", solo se cambia de sección.
 */
export function Regreso() {
  const sp = useSearchParams();
  const destino = DESTINOS_REGRESO[sp.get("de") ?? ""];
  if (!destino) return null;
  return (
    <Link href={conContexto(destino.href, sp)} className="mb-3 inline-flex min-h-10 items-center rounded-full bg-panel px-3.5 text-[14px] text-enlace transition-colors hover:bg-panel-2">
      ‹ {destino.texto}
    </Link>
  );
}

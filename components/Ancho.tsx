"use client";

import { usePathname } from "next/navigation";
import { conBarra } from "@/lib/navegacion";

/**
 * Las páginas con barra lateral usan todo el ancho; el resto de la app conserva su columna centrada de 1240px.
 */
export function Ancho({ como: Etiqueta = "div", ancho, normal, children }: {
  como?: "div" | "main"; ancho: string; normal: string; children: React.ReactNode;
}) {
  const conMenu = conBarra(usePathname());
  return <Etiqueta className={conMenu ? ancho : normal}>{children}</Etiqueta>;
}


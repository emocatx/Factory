"use client";

import { useEffect, useState } from "react";

/** Aviso que manda la cabecera cada vez que cambia el texto de búsqueda, para filtrar sin recargar la página. */
export const EVENTO_BUSQUEDA = "almacen-busqueda";
/** Aviso para abrir la ventana de "Nuevo material" desde fuera de la tabla. */
export const EVENTO_NUEVO_MATERIAL = "almacen-nuevo-material";

/** Texto de búsqueda en vivo: parte del ?q= de la dirección y sigue lo que se escribe en la cabecera. */
export function useBusqueda(inicial: string) {
  const [q, setQ] = useState(inicial);
  useEffect(() => {
    const f = (e: Event) => setQ((e as CustomEvent<string>).detail ?? "");
    window.addEventListener(EVENTO_BUSQUEDA, f);
    return () => window.removeEventListener(EVENTO_BUSQUEDA, f);
  }, []);
  return q;
}

/** ¿La clave o la descripción contienen todas las palabras escritas? */
export function coincide(q: string, m: { clave: string; descripcion: string }) {
  const palabras = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!palabras.length) return true;
  const t = `${m.clave} ${m.descripcion}`.toLowerCase();
  return palabras.every((p) => t.includes(p));
}

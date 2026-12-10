"use client";

import { useEffect, useRef } from "react";

/** Campo de búsqueda de un formulario de filtros: aplica solo, medio segundo después de dejar de escribir. */
export function BuscarEnFiltro({ valor, placeholder }: { valor?: string; placeholder: string }) {
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => () => clearTimeout(espera.current), []);
  // Sin `key`, para no perder el foco al aplicarse; si la URL cambia desde fuera (Quitar filtros) se sincroniza.
  useEffect(() => {
    const c = campo.current;
    if (c && document.activeElement !== c) c.value = valor ?? "";
  }, [valor]);
  return (
    <input ref={campo} name="q" defaultValue={valor} aria-label="Buscar" placeholder={placeholder} maxLength={80} type="search"
      onChange={(e) => {
        const form = e.currentTarget.form;
        clearTimeout(espera.current);
        espera.current = setTimeout(() => form?.requestSubmit(), 500);
      }}
      className="campo min-h-10 w-full rounded-full border-borde bg-panel px-4 text-[14px] sm:w-64" />
  );
}

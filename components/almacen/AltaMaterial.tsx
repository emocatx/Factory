"use client";

import { useRouter } from "next/navigation";
import { IcCaja } from "./Iconos";
import { TarjetaAccion } from "./TarjetaAccion";
import { EVENTO_NUEVO_MATERIAL } from "./busqueda";

/** Tarjeta "Alta de material": en la vista Materiales abre la ventana al momento (cuantas veces se pida); desde otra vista va a Materiales. */
export function AltaMaterial({ enMateriales, href }: { enMateriales: boolean; href: string }) {
  const router = useRouter();
  return (
    <TarjetaAccion tono="ok" icono={<IcCaja />} titulo="Alta de material" texto="Captura un nuevo material en el catálogo."
      onClick={() => { if (enMateriales) window.dispatchEvent(new Event(EVENTO_NUEVO_MATERIAL)); else router.push(href, { scroll: false }); }} />
  );
}

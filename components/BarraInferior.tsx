"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconoLinea } from "./IconoLinea";
import { Segmentado } from "./ui";

export type Destino = { href: string; texto: string; clave: string; activo: boolean; etiqueta?: string };
type Espacio = { href: string; texto: string; activo: boolean };

/** Campos donde se escribe: con el teclado abierto la barra se esconde para no tapar lo que se teclea. */
const CAMPO = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=true]";

function Pestana({ d }: { d: Destino }) {
  return (
    <li className="min-w-0 flex-1">
      <Link href={d.href} aria-current={d.activo ? "page" : undefined}
        className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-[18px] text-[10px] transition-colors ${d.activo ? "bg-papel font-semibold text-tinta" : "text-suave"}`}>
        <IconoLinea clave={d.clave} />
        <span className="max-w-full truncate px-0.5">{d.texto}</span>
        {d.etiqueta && (
          <span className="absolute right-1.5 top-0.5 rounded-full bg-paro px-1 text-[10px] font-semibold leading-[14px] text-white" aria-label={`${d.etiqueta} abiertas`}>{d.etiqueta}</span>
        )}
      </Link>
    </li>
  );
}

/** Una línea de apoyo bajo el nombre; solo donde estamos seguros de lo que hay detrás. */
const DETALLE: Record<string, string> = {
  ordenes: "Fallas abiertas y su seguimiento",
  planes: "Mantenimiento preventivo",
  equipos: "Estado de cada equipo",
  analisis: "Dónde y por qué fallan",
  indicadores: "Disponibilidad, MTTR y MTBF",
  cerradas: "Órdenes ya terminadas",
};

function Lista({ titulo, items, alElegir }: { titulo: string; items: Destino[]; alElegir: () => void }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1 px-1 text-[20px] font-semibold">{titulo}</h3>
      <ul>
        {items.map((i) => (
          <li key={i.href} className="[&:not(:last-child)_a]:border-b [&:not(:last-child)_a]:border-borde/60">
            <Link href={i.href} onClick={alElegir} aria-current={i.activo ? "page" : undefined}
              className="flex min-h-14 items-center gap-4 px-1 py-2 text-tinta">
              <span className={`shrink-0 ${i.activo ? "text-azul" : "text-tinta"}`}><IconoLinea clave={i.clave} /></span>
              <span className="min-w-0 flex-1">
                <span className={`block text-[17px] leading-tight ${i.activo ? "font-semibold" : ""}`}>{i.texto}</span>
                {DETALLE[i.clave] && <span className="mt-0.5 block text-[14px] leading-tight text-suave">{DETALLE[i.clave]}</span>}
              </span>
              {i.etiqueta && (
                <span className="rounded-full bg-paro px-2 text-[12px] font-semibold leading-[20px] text-white" aria-label={`${i.etiqueta} abiertas`}>{i.etiqueta}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Navegación del celular y la tablet: barra flotante al pie con los destinos de cada día, la acción principal al centro
 * (Registrar falla) y «Módulos» con una hoja que sube desde abajo con todas las secciones. Reemplaza a la tira de botones con scroll.
 */
export function BarraInferior({ izq, der, accion, resto, generales, espacios }: {
  izq: Destino[]; der: Destino[]; accion: { href: string; texto: string } | null;
  resto: Destino[]; generales: Destino[]; espacios?: Espacio[];
}) {
  const ruta = usePathname();
  const [hoja, setHoja] = useState(false);
  const [escribiendo, setEscribiendo] = useState(false);
  const botonMas = useRef<HTMLButtonElement>(null);
  const botonCerrar = useRef<HTMLButtonElement>(null);
  const hayMas = resto.length > 0 || generales.length > 0 || (espacios?.length ?? 0) > 1;
  const masActivo = [...resto, ...generales].some((d) => d.activo);
  const todas = [...izq, ...der, ...resto].filter((d) => d.href.split("?")[0] !== "/resumen");
  const enAccion = !!accion && (ruta === accion.href || ruta.startsWith(accion.href + "/"));

  useEffect(() => {
    const dentro = (e: FocusEvent) => { if (e.target instanceof HTMLElement && e.target.matches(CAMPO)) setEscribiendo(true); };
    const fuera = () => setEscribiendo(false);
    document.addEventListener("focusin", dentro);
    document.addEventListener("focusout", fuera);
    return () => { document.removeEventListener("focusin", dentro); document.removeEventListener("focusout", fuera); };
  }, []);

  // Con la hoja abierta la página de atrás no se desplaza y el foco empieza en el botón de cerrar.
  useEffect(() => {
    if (!hoja) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    botonCerrar.current?.focus();
    return () => { document.body.style.overflow = antes; };
  }, [hoja]);

  function cerrarYVolver() { setHoja(false); botonMas.current?.focus(); }

  function teclado(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") { cerrarYVolver(); return; }
    if (e.key !== "Tab") return;
    const f = e.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not([tabindex='-1'])");
    if (!f.length) return;
    const primero = f[0], ultimo = f[f.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  }

  return (
    <>
      <nav aria-label="Secciones" className={`fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden ${escribiendo ? "hidden" : ""}`}>
        <ul className="mx-auto flex max-w-md items-center gap-1 rounded-[24px] bg-panel p-1.5 shadow-[0_12px_32px_rgb(17_18_20/0.16)]">
          {izq.map((d) => <Pestana key={d.href} d={d} />)}
          {accion && (
            <li className="min-w-0 flex-1">
              {/* En la propia pantalla de registro el botón se vuelve neutro: ahí la acción azul es «Registrar». */}
              <Link href={accion.href} aria-label={accion.texto} aria-current={enAccion ? "page" : undefined}
                className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full text-[28px] leading-none ${enAccion ? "bg-papel text-tinta" : "bg-azul text-sobre-azul"}`}>
                <span aria-hidden="true">+</span>
              </Link>
            </li>
          )}
          {der.map((d) => <Pestana key={d.href} d={d} />)}
          {hayMas && (
            <li className="min-w-0 flex-1">
              <button ref={botonMas} type="button" aria-haspopup="dialog" aria-expanded={hoja} onClick={() => setHoja(true)}
                className={`flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-[18px] text-[10px] transition-colors ${masActivo ? "bg-papel font-semibold text-tinta" : "text-suave"}`}>
                <svg viewBox="0 0 26 20" width="26" height="20" fill="currentColor" aria-hidden="true">
                  <circle cx="8" cy="7" r="1.6" /><circle cx="13" cy="7" r="1.6" /><circle cx="18" cy="7" r="1.6" />
                  <circle cx="8" cy="13" r="1.6" /><circle cx="13" cy="13" r="1.6" /><circle cx="18" cy="13" r="1.6" />
                </svg>
                Módulos
              </button>
            </li>
          )}
        </ul>
      </nav>

      {hoja && (
        <div className="fixed inset-0 z-[60] lg:hidden" onKeyDown={teclado}>
          <button type="button" tabIndex={-1} aria-label="Cerrar" onClick={cerrarYVolver} className="entrar absolute inset-0 bg-tinta/40" />
          <div role="dialog" aria-modal="true" aria-label="Módulos"
            className="hoja absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-[24px] bg-papel p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between">
              <h2 className="text-[20px] font-semibold">Módulos</h2>
              <button ref={botonCerrar} type="button" onClick={cerrarYVolver} aria-label="Cerrar"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-panel text-tinta">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            {espacios && espacios.length > 1 && (
              <div className="mt-3">
                <Segmentado etiqueta="Espacio de trabajo" fondo="bg-panel" actual={espacios.find((e) => e.activo)?.href ?? ""}
                  opciones={espacios.map((e) => ({ v: e.href, t: e.texto, href: e.href }))} />
              </div>
            )}
            {todas.length > 0 && <Lista titulo="Secciones" items={todas} alElegir={() => setHoja(false)} />}
            {generales.length > 0 && <Lista titulo="General" items={generales} alElegir={() => setHoja(false)} />}
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { conContexto } from "@/lib/filtros";
import { IconoSeccion } from "./IconosSeccion";
import { useMenu } from "./MarcoApp";
import { Regreso } from "./Regreso";
import { BarraInferior, type Destino } from "./BarraInferior";

type Item = { href: string; texto: string };

/** Qué va primero en la barra del celular; lo que no está aquí queda al final y se va a «Módulos». */
const PREFERENCIA = ["/resumen", "/ordenes", "/planes", "/almacen", "/almacen/inventario", "/equipos", "/almacen/transacciones", "/almacen/alertas"];
const rango = (href: string) => { const i = PREFERENCIA.indexOf(href.split("?")[0]); return i < 0 ? 99 : i; };

/**
 * Navegación principal. En escritorio es una columna de iconos que se abre o se cierra con un botón: abierta, muestra
 * los nombres y el contenido se recorre hacia el lado (nada queda encima de nada); cerrada, deja el máximo de espacio
 * al dashboard. Se recuerda entre visitas. En celular es una tira horizontal.
 */
const VISIBLE = "opacity-0 transition-opacity duration-150 group-data-[abierto]:opacity-100";

/** Etiqueta de grupo: solo se ve con el menú abierto. */
function Grupo({ titulo, cuantos }: { titulo: string; cuantos: number }) {
  return (
    <p className={`mt-2 h-5 whitespace-nowrap px-2.5 text-[11px] text-suave ${VISIBLE}`}>
      {titulo} <span className="font-semibold text-tinta">{cuantos}</span>
    </p>
  );
}

function Elemento({ href, texto, clave, activo, etiqueta }: { href: string; texto: string; clave: string; activo: boolean; etiqueta?: string }) {
  return (
    <Link href={href} aria-current={activo ? "page" : undefined} title={texto}
      className={`relative flex min-h-10 items-center gap-3 rounded-xl px-2.5 transition-colors ${activo ? "bg-papel text-tinta" : "text-suave hover:bg-papel hover:text-tinta"}`}>
      {/* marca de la sección activa en el borde */}
      {activo && <span className="absolute -left-1.5 top-2 bottom-2 w-[3px] rounded-r-full bg-azul" aria-hidden="true" />}
      <span className="shrink-0"><IconoSeccion clave={clave} chico /></span>
      <span className={`whitespace-nowrap text-[13px] ${VISIBLE} ${activo ? "font-semibold" : "font-medium"}`}>{texto}</span>
      {etiqueta && (
        <span className="absolute left-7 top-1 rounded-full bg-paro px-1 text-[10px] font-semibold leading-[14px] text-white group-data-[abierto]:static group-data-[abierto]:ml-auto"
          aria-label={`${etiqueta} abiertas`}>{etiqueta}</span>
      )}
    </Link>
  );
}

type Espacio = { href: string; texto: string; letra: string; activo: boolean };

/**
 * Cambio entre los espacios de la empresa (Operación = Factory, Almacén = Factory Warehouse). Solo aparece cuando la
 * empresa tiene los dos. Con el menú cerrado queda una letra por espacio.
 */
function Espacios({ espacios }: { espacios: Espacio[] }) {
  return (
    <div role="group" aria-label="Espacio de trabajo" className="mb-1 flex flex-col gap-1 rounded-xl bg-papel p-1 group-data-[abierto]:flex-row">
      {espacios.map((e) => (
        <Link key={e.href} href={e.href} title={e.texto} aria-current={e.activo ? "page" : undefined}
          className={`flex min-h-9 flex-1 items-center justify-center rounded-[10px] px-2 text-[13px] transition-colors ${e.activo ? "bg-panel font-semibold text-tinta" : "text-suave hover:text-tinta"}`}>
          <span className="group-data-[abierto]:hidden">{e.letra}</span>
          <span className="hidden whitespace-nowrap group-data-[abierto]:inline">{e.texto}</span>
        </Link>
      ))}
    </div>
  );
}

export function BarraNav({ items: todos, generales, abiertas, usuario, accion, espacios, requierePlanta = [] }: {
  items: Item[]; generales: Item[]; abiertas: number; usuario: string; accion: Item | null; espacios?: Espacio[]; requierePlanta?: string[];
}) {
  const ruta = usePathname();
  const sp = useSearchParams();
  const { abierto, alternar } = useMenu();
  const iniciales = usuario.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  // Las secciones que requieren planta aparecen cuando ya hay una elegida (?almacen=).
  const items = sp.get("almacen") ? todos : todos.filter((i) => !requierePlanta.includes(i.href));
  const datos = items.map((i) => {
    const seg = i.href.split("/").pop() ?? "";
    return {
      ...i,
      // al cambiar de sección se conservan el almacén y el periodo elegidos
      href: conContexto(i.href, sp),
      clave: i.texto === "Seguimiento" ? "seguimiento" : i.href === "/almacen" ? "dashboard" : seg,
      // Cerradas vive dentro de la sección Órdenes.
      // El Dashboard del almacén (/almacen) solo está activo en su propia ruta: las demás secciones cuelgan de ella.
      activo: ruta === i.href.split("?")[0] || (i.href !== "/almacen" && ruta.startsWith(i.href + "/")) || (seg === "ordenes" && ruta.endsWith("/cerradas")),
      etiqueta: seg === "ordenes" && abiertas > 0 ? String(abiertas) : undefined,
    };
  });

  // Celular: los destinos de cada día van en la barra (Inicio, Órdenes, Preventivos…); lo demás, en «Módulos».
  const sinAccion = (i: (typeof datos)[number]) => !accion || i.href.split("?")[0] !== accion.href;
  const ordenados = datos.filter(sinAccion).map((i): Destino => ({ ...i }))
    .sort((a, b) => rango(a.href) - rango(b.href));
  const cuantosIzq = 2, cuantosDer = accion ? 1 : 2;
  // En el celular «Preventivos» no es el catálogo de planes: abre lo que toca esta semana (Planes → Semana).
  const corto = (d: Destino): Destino => d.href.split("?")[0] === "/planes"
    ? { ...d, texto: "Preventivos", href: "/planes?vista=semana" }
    : { ...d, texto: d.href.split("?")[0] === "/resumen" ? "Inicio" : d.texto === "Alertas críticas" ? "Alertas" : d.texto };
  const izq = ordenados.slice(0, cuantosIzq).map(corto);
  const der = ordenados.slice(cuantosIzq, cuantosIzq + cuantosDer).map(corto);
  const resto = ordenados.slice(cuantosIzq + cuantosDer);
  const generalesMovil: Destino[] = generales.map((g) => ({ ...g, clave: g.href.slice(1), activo: ruta.startsWith(g.href) }));

  return (
    <nav aria-label="Secciones" className="lg:sticky lg:top-[72px] lg:z-40 lg:self-start">
      {/* Escritorio: columna que ocupa su propio espacio (56 px cerrada, 212 px abierta) */}
      <div data-abierto={abierto ? "" : undefined} className="group hidden w-full flex-col overflow-hidden rounded-[22px] bg-panel p-1.5 lg:flex">
        <button type="button" onClick={alternar} aria-expanded={abierto} title={abierto ? "Cerrar menú" : "Abrir menú"}
          className="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 text-suave transition-colors hover:bg-papel hover:text-tinta">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
            <rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M9.5 4.5v15" />{abierto && <path d="M14.5 10l-2 2 2 2" />}
          </svg>
          <span className={`whitespace-nowrap text-[13px] font-medium ${VISIBLE}`}>Cerrar menú</span>
        </button>
        {espacios && espacios.length > 1 && <Espacios espacios={espacios} />}
        {/* quién soy y volver al inicio */}
        <Link href="/" title="Ir al inicio" className="mt-1 flex min-h-12 items-center gap-2.5 rounded-xl px-1.5 hover:bg-papel">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-tinta text-[12px] font-semibold text-sobre-tinta" aria-hidden="true">{iniciales}</span>
          <span className={`min-w-0 ${VISIBLE}`}>
            <span className="block truncate text-[13px] font-semibold leading-tight">{usuario}</span>
            <span className="block whitespace-nowrap text-[11px] text-enlace">‹ Inicio</span>
          </span>
        </Link>
        <Grupo titulo="Secciones" cuantos={datos.length} />
        {datos.map((i) => <Elemento key={i.href} {...i} />)}
        {generales.length > 0 && <Grupo titulo="General" cuantos={generales.length} />}
        {generales.map((g) => <Elemento key={g.href} {...g} clave={g.href.slice(1)} activo={ruta.startsWith(g.href)} />)}
        {/* acción principal */}
        {accion && (
          <Link href={accion.href} title={accion.texto}
            className="mt-2 flex min-h-11 items-center gap-2.5 rounded-2xl bg-papel p-1.5 hover:bg-panel-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-azul text-[20px] leading-none text-sobre-azul" aria-hidden="true">+</span>
            <span className={`whitespace-nowrap text-[13px] font-semibold ${VISIBLE}`}>{accion.texto}</span>
          </Link>
        )}
      </div>

      {/* Celular y tablet: barra flotante al pie con «Módulos» (ver BarraInferior) */}
      <BarraInferior izq={izq} der={der} accion={accion} resto={resto} generales={generalesMovil} espacios={espacios} />
    </nav>
  );
}

/**
 * Todas las páginas usan el ancho completo junto a la barra lateral; el resumen (planta 3D), además, sin margen arriba.
 * `isolate` encierra las capas del contenido (paneles de la planta, filtros, listas) para que nunca queden por encima
 * del menú lateral (capa 40) ni del encabezado (capa 50).
 */
export function ContenidoPrincipal({ children }: { children: React.ReactNode }) {
  const planta = usePathname().endsWith("/resumen");
  return (
    <div className={planta ? "isolate min-w-0" : "isolate min-w-0 lg:px-2 lg:pt-4"}>
      <Regreso />
      {children}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Desplegable } from "@/components/Desplegable";
import { PanelZebra, useZebra, zplEtiquetas, type DatosEtiqueta } from "@/components/ZebraImprimir";

/**
 * Formato de impresión de las etiquetas QR (refacciones y equipos).
 * - "Hoja carta": varias por hoja, en una impresora normal sobre papel adhesivo o vinil.
 * - Térmicas (Zebra y similares): una etiqueta por página del tamaño del rollo y nada más en la impresión, para no
 *   gastar etiquetas en blanco. El tamaño va en @page y en --etq-ancho / --etq-alto (estilos en globals.css).
 * El navegador no deja que la página elija la impresora: se elige una vez en la ventana de impresión y la recuerda.
 * Cada computadora guarda su formato, porque cada una tiene su impresora.
 */
const FORMATOS = [
  { valor: "hoja", etiqueta: "Hoja carta", detalle: "Impresora normal, varias por hoja", ancho: 0, alto: 0 },
  { valor: "76x25", etiqueta: "Térmica 76 × 25 mm", detalle: "Zebra de 3 × 1 in, una por etiqueta", ancho: 76.2, alto: 25.4 },
  { valor: "101x76", etiqueta: "Térmica 101 × 76 mm", detalle: "Zebra de 4 × 3 in, una por etiqueta", ancho: 101.6, alto: 76.2 },
  { valor: "101x51", etiqueta: "Térmica 101 × 51 mm", detalle: "Zebra de 4 × 2 in, una por etiqueta", ancho: 101.6, alto: 50.8 },
  { valor: "otra", etiqueta: "Otra medida", detalle: "Ancho y alto del rollo en milímetros", ancho: 0, alto: 0 },
];
const GUARDADO = "factory-etiquetas";
const MIN = 20;
const MAX = 220;

/** izq y sup: corrimiento en mm de la etiqueta dentro de la página del driver (cada impresora lo necesita distinto). */
export type Estado = { formato: string; ancho: string; alto: string; izq: string; sup: string };
/** Lo que se probó en la Zebra de almacén con rollo de 3 × 1 in: 12 mm a la izquierda y 1 mm arriba. */
const ajusteInicial = (formato: string) => (formato === "76x25" ? { izq: "12", sup: "1" } : { izq: "0", sup: "0" });
const mmAjuste = (v: string) => { const n = Number(v); return Number.isFinite(n) ? Math.min(40, Math.max(0, n)) : 0; };
const EVENTO = "factory-etiquetas-cambio";

/** Medida en mm de la etiqueta térmica elegida, o null si es hoja carta (o la medida a mano no es válida). */
export function medidaDe(e: Estado): { ancho: number; alto: number } | null {
  if (e.formato === "otra") {
    const ancho = Number(e.ancho), alto = Number(e.alto);
    return ancho >= MIN && ancho <= MAX && alto >= MIN && alto <= MAX ? { ancho, alto } : null;
  }
  const f = FORMATOS.find((x) => x.valor === e.formato);
  return f && f.ancho ? { ancho: f.ancho, alto: f.alto } : null;
}

/** Formato elegido, compartido por todos los componentes de la página (el botón de la hoja y la ventana de cada etiqueta). */
/** `porOmision`: formato que se usa mientras esa computadora no haya elegido otro (p. ej. "76x25" en las etiquetas de almacén). */
export function useFormatoEtiquetas(porOmision = "hoja") {
  const [estado, setEstado] = useState<Estado>({ formato: porOmision, ancho: "", alto: "", ...ajusteInicial(porOmision) });

  // El formato guardado se lee después de montar, para que el servidor y el navegador pinten lo mismo.
  useEffect(() => {
    const leer = () => {
      try {
        const g = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Partial<Estado> | null;
        if (g && FORMATOS.some((f) => f.valor === g.formato)) setEstado({ formato: g.formato!, ancho: g.ancho ?? "", alto: g.alto ?? "", izq: g.izq ?? ajusteInicial(g.formato!).izq, sup: g.sup ?? ajusteInicial(g.formato!).sup });
      } catch { /* sin almacenamiento */ }
    };
    leer();
    window.addEventListener(EVENTO, leer);
    return () => window.removeEventListener(EVENTO, leer);
  }, []);

  const cambiar = useCallback((parcial: Partial<Estado>) => {
    setEstado((antes) => {
      const nuevo = { ...antes, ...parcial };
      try { localStorage.setItem(GUARDADO, JSON.stringify(nuevo)); } catch { /* sin almacenamiento */ }
      queueMicrotask(() => window.dispatchEvent(new Event(EVENTO)));
      return nuevo;
    });
  }, []);

  const medida = medidaDe(estado);
  return { estado, cambiar, medida, faltaMedida: estado.formato === "otra" && !medida };
}

/** Elegir el formato (y la medida si es "Otra medida"). */
export function SelectorFormato({ estado, cambiar, faltaMedida }: { estado: Estado; cambiar: (p: Partial<Estado>) => void; faltaMedida: boolean }) {
  return (
    <>
      <Desplegable etiqueta="Formato" compacto value={estado.formato} onChange={(v) => cambiar({ formato: v })}
        opciones={FORMATOS.map(({ valor, etiqueta, detalle }) => ({ valor, etiqueta, detalle }))} />
      {medidaDe(estado) && (
        <>
          <div className="flex items-center gap-2" title="Corre la etiqueta dentro de la hoja del driver de la impresora">
            <label className="text-[13px] text-suave" htmlFor="etq-izq">Izquierda mm</label>
            <input id="etq-izq" className="campo min-h-10 w-20" inputMode="decimal" value={estado.izq}
              onChange={(e) => cambiar({ izq: e.target.value.replace(",", ".") })} />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-[13px] text-suave" htmlFor="etq-sup">Arriba mm</label>
            <input id="etq-sup" className="campo min-h-10 w-20" inputMode="decimal" value={estado.sup}
              onChange={(e) => cambiar({ sup: e.target.value.replace(",", ".") })} />
          </div>
        </>
      )}
      {estado.formato === "otra" && (
        <>
          <div className="flex items-center gap-2">
            <label className="text-[13px] text-suave" htmlFor="etq-ancho">Ancho mm</label>
            <input id="etq-ancho" className="campo min-h-10 w-20" inputMode="decimal" placeholder="101" value={estado.ancho}
              onChange={(e) => cambiar({ ancho: e.target.value.replace(",", ".") })} aria-invalid={faltaMedida && !!estado.ancho} />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-[13px] text-suave" htmlFor="etq-alto">Alto mm</label>
            <input id="etq-alto" className="campo min-h-10 w-20" inputMode="decimal" placeholder="76" value={estado.alto}
              onChange={(e) => cambiar({ alto: e.target.value.replace(",", ".") })} aria-invalid={faltaMedida && !!estado.alto} />
          </div>
        </>
      )}
    </>
  );
}

export const AVISO_MEDIDA = `Escribe ancho y alto entre ${MIN} y ${MAX} mm`;

export function ImprimirEtiquetas({ cuantas, porOmision, etiquetas }: {
  cuantas: number; porOmision?: string;
  /** Datos de cada etiqueta de la hoja: con ellos se puede imprimir directo en una Zebra (Zebra Browser Print). */
  etiquetas?: DatosEtiqueta[];
}) {
  const { estado, cambiar, medida, faltaMedida } = useFormatoEtiquetas(porOmision);
  const zebra = useZebra();
  const conZebra = !!etiquetas?.length;
  const zebraLista = conZebra && !!medida && !!zebra.impresora;

  // Con formato térmico, el tamaño de la página y de la etiqueta lo pone esta pantalla (ver globals.css).
  useEffect(() => {
    if (!medida) return;
    const raiz = document.documentElement;
    raiz.dataset.etiquetas = "termica";
    // Etiqueta de poca altura (3 × 1 in): letra más grande y margen izquierdo mayor (la impresora no imprime al borde).
    if (medida.alto < 35) raiz.dataset.etiquetasChica = "si";
    raiz.style.setProperty("--etq-ancho", `${medida.ancho}mm`);
    raiz.style.setProperty("--etq-alto", `${medida.alto}mm`);
    raiz.style.setProperty("--etq-izq", `${mmAjuste(estado.izq)}mm`);
    raiz.style.setProperty("--etq-sup", `${mmAjuste(estado.sup)}mm`);
    const pagina = document.createElement("style");
    pagina.textContent = `@media print { @page { size: ${medida.ancho}mm ${medida.alto}mm; margin: 0; } }`;
    document.head.appendChild(pagina);
    return () => {
      pagina.remove();
      delete raiz.dataset.etiquetas;
      delete raiz.dataset.etiquetasChica;
      raiz.style.removeProperty("--etq-ancho");
      raiz.style.removeProperty("--etq-alto");
      raiz.style.removeProperty("--etq-izq");
      raiz.style.removeProperty("--etq-sup");
    };
  }, [medida?.ancho, medida?.alto, estado.izq, estado.sup]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <SelectorFormato estado={estado} cambiar={cambiar} faltaMedida={faltaMedida} />
      {conZebra && <PanelZebra zebra={zebra} />}
      {conZebra && (
        <button type="button" disabled={!zebraLista || zebra.enviando}
          onClick={() => medida && zebra.enviar(zplEtiquetas(etiquetas!, { ...medida, dpi: zebra.dpi }))}
          className={`${zebraLista ? "btn-primario" : "btn-sec"} min-h-11`}
          title={!medida ? "Elige un formato térmico" : !zebra.impresora ? "Falta elegir la impresora" : undefined}>
          {zebra.enviando ? "Enviando…" : `Imprimir ${cuantas} en Zebra`}
        </button>
      )}
      <button type="button" onClick={() => window.print()} disabled={faltaMedida} className={`${zebraLista ? "btn-sec" : "btn-primario"} min-h-11`}
        title={faltaMedida ? AVISO_MEDIDA : undefined}>
        {medida ? `Imprimir ${cuantas} ${cuantas === 1 ? "etiqueta" : "etiquetas"} (navegador)` : "Imprimir etiquetas"}
      </button>
      {zebra.resultado && <span role="status" className={`w-full text-[13px] ${zebra.resultado.ok ? "text-ok-texto" : "text-paro-texto"}`}>{zebra.resultado.mensaje}</span>}
    </>
  );
}

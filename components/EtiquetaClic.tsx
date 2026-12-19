"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Dialogo } from "@/components/refacciones/Dialogo";
import { SelectorFormato, useFormatoEtiquetas, AVISO_MEDIDA } from "@/components/ImprimirEtiquetas";
import { PanelZebra, useZebra, zplEtiqueta, type DatosEtiqueta } from "@/components/ZebraImprimir";

const MAX_COPIAS = 200;

/**
 * Una etiqueta de la hoja: al tocarla se abre una ventana para imprimir solo esa, con cuántas copias y en qué formato
 * (térmico del tamaño del rollo u hoja carta). Si trae `href`, la ventana también deja abrir lo que abre su QR.
 * Al imprimir se dibujan las copias aparte (`.hoja-copias`) y la hoja completa se oculta (ver globals.css).
 */
export function EtiquetaClic({ children, titulo, href, descargas, porOmision, datos, existencia }: {
  children: React.ReactNode; titulo: string; href?: string;
  /** Piezas que hay ahora: solo se muestra en la ventana, como guía de cuántas imprimir; nunca va en la etiqueta. */
  existencia?: { cantidad: number; unidad: string };
  /** Contenido de la etiqueta para imprimirla directo en una Zebra (Zebra Browser Print). */
  datos?: DatosEtiqueta;
  /** Formato de impresión que se propone si la computadora no ha elegido otro (ver useFormatoEtiquetas). */
  porOmision?: string;
  /** Archivos del QR para placas y rótulos (PNG sin fondo, PNG con fondo, SVG). */
  descargas?: { href: string; texto: string }[];
}) {
  const [abierta, setAbierta] = useState(false);
  const [copias, setCopias] = useState("1");
  const [imprimiendo, setImprimiendo] = useState(false);
  const { estado, cambiar, medida, faltaMedida } = useFormatoEtiquetas(porOmision);
  const zebra = useZebra();
  const zebraLista = !!datos && !!medida && !!zebra.impresora;

  const n = Math.min(MAX_COPIAS, Math.max(1, Math.floor(Number(copias)) || 1));
  const copiasValidas = Number.isInteger(Number(copias)) && Number(copias) >= 1 && Number(copias) <= MAX_COPIAS;

  // Con las copias ya dibujadas se abre la impresión; al terminar (o cancelar) se limpia todo.
  useEffect(() => {
    if (!imprimiendo) return;
    const raiz = document.documentElement;
    raiz.dataset.imprimir = "una";
    const fin = () => setImprimiendo(false);
    window.addEventListener("afterprint", fin);
    const t = window.setTimeout(() => window.print(), 80);
    return () => { window.clearTimeout(t); window.removeEventListener("afterprint", fin); delete raiz.dataset.imprimir; };
  }, [imprimiendo]);

  const ajustar = (delta: number) => setCopias(String(Math.min(MAX_COPIAS, Math.max(1, n + delta))));

  return (
    <>
      <div role="button" tabIndex={0} aria-label={`${titulo}: imprimir`} title="Imprimir esta etiqueta"
        onClick={() => setAbierta(true)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setAbierta(true); } }}
        className="etiqueta-qr caja-panel flex cursor-pointer items-center gap-4 p-4 transition-colors hover:bg-panel-2">
        {children}
      </div>

      <Dialogo abierto={abierta} alCerrar={() => setAbierta(false)} titulo="Imprimir etiqueta">
        <div className="mb-4 flex items-center gap-4 rounded-caja border border-borde p-4">{children}</div>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <SelectorFormato estado={estado} cambiar={cambiar} faltaMedida={faltaMedida} />
          {datos && <PanelZebra zebra={zebra} />}
        </div>
        {existencia && (
          <p className="mb-3 text-[15px] text-suave">
            Hay ahora <span className="font-semibold tabular-nums text-tinta">{existencia.cantidad.toLocaleString("es-MX")}</span> {existencia.unidad} en la planta. Solo es referencia para decidir cuántas imprimir; no sale en la etiqueta.
          </p>
        )}
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <label htmlFor="etq-copias" className="text-[15px] font-medium">Copias</label>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => ajustar(-1)} disabled={n <= 1} aria-label="Una copia menos" className="btn-sec min-h-10 w-10 px-0 text-[20px]">−</button>
            <input id="etq-copias" className="campo min-h-10 w-20 text-center tabular-nums" inputMode="numeric" value={copias}
              onChange={(e) => setCopias(e.target.value.replace(/\D/g, "").slice(0, 3))} aria-invalid={!copiasValidas} />
            <button type="button" onClick={() => ajustar(1)} disabled={n >= MAX_COPIAS} aria-label="Una copia más" className="btn-sec min-h-10 w-10 px-0 text-[20px]">+</button>
          </div>
          <span className="text-[13px] text-suave">{medida ? `Una por etiqueta de ${medida.ancho} × ${medida.alto} mm` : "En hoja carta, varias por hoja"}</span>
        </div>
        {descargas && descargas.length > 0 && (
          <div className="mb-5">
            <p className="etiqueta">Descargar el QR para una placa o rótulo</p>
            <div className="flex flex-wrap gap-2">
              {descargas.map((d) => <a key={d.href} href={d.href} download className="btn-sec min-h-10 text-[14px]">{d.texto}</a>)}
            </div>
            <p className="mt-1 text-[13px] text-suave">Sin fondo es solo el QR en negro: sobre un material oscuro ponle un fondo claro. El SVG sirve para grabado láser y cualquier tamaño.</p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {href && <Link href={href} className="btn-sec min-h-11">Abrir</Link>}
          {datos && (
            <button type="button" disabled={!zebraLista || !copiasValidas || zebra.enviando}
              onClick={() => medida && zebra.enviar(zplEtiqueta(datos, { ...medida, dpi: zebra.dpi }, n))}
              className={`${zebraLista ? "btn-primario" : "btn-sec"} min-h-11`}
              title={!medida ? "Elige un formato térmico" : !zebra.impresora ? "Falta elegir la impresora" : undefined}>
              {zebra.enviando ? "Enviando…" : `Imprimir ${n} en Zebra`}
            </button>
          )}
          <button type="button" onClick={() => setImprimiendo(true)} disabled={faltaMedida || !copiasValidas} className={`${zebraLista ? "btn-sec" : "btn-primario"} min-h-11`}
            title={faltaMedida ? AVISO_MEDIDA : undefined}>
            Imprimir {n} {n === 1 ? "etiqueta" : "etiquetas"}{datos ? " (navegador)" : ""}
          </button>
        </div>
        {zebra.resultado && datos && <p role="status" className={`mt-3 text-right text-[13px] ${zebra.resultado.ok ? "text-ok-texto" : "text-paro-texto"}`}>{zebra.resultado.mensaje}</p>}
      </Dialogo>

      {imprimiendo && createPortal(
        <div className="hoja-etiquetas hoja-copias grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="etiqueta-qr caja-panel flex items-center gap-4 p-4">{children}</div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

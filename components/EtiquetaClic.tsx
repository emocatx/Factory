"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Dialogo } from "@/components/refacciones/Dialogo";
import { SelectorFormato, useFormatoEtiquetas, AVISO_MEDIDA } from "@/components/ImprimirEtiquetas";
import { registrarMovimiento } from "@/app/(app)/almacen/acciones";

const MAX_COPIAS = 200;

/**
 * Una etiqueta de la hoja: al tocarla se abre una ventana para imprimir solo esa, con cuántas copias y en qué formato
 * (térmico del tamaño del rollo u hoja carta). Si trae `href`, la ventana también deja abrir lo que abre su QR.
 * Al imprimir se dibujan las copias aparte (`.hoja-copias`) y la hoja completa se oculta (ver globals.css).
 */
export function EtiquetaClic({ children, titulo, href, descargas, porOmision, existencia }: {
  children: React.ReactNode; titulo: string; href?: string;
  /** Piezas que hay ahora: solo se muestra en la ventana, como guía de cuántas imprimir; nunca va en la etiqueta.
   *  Con `idBodega` e `idMaterial` la ventana deja registrar el conteo físico (ajuste de inventario) sin salir de aquí. */
  existencia?: { cantidad: number; unidad: string; idBodega?: string; idMaterial?: string };
  /** Formato de impresión que se propone si la computadora no ha elegido otro (ver useFormatoEtiquetas). */
  porOmision?: string;
  /** Archivos del QR para placas y rótulos (PNG sin fondo, PNG con fondo, SVG). */
  descargas?: { href: string; texto: string }[];
}) {
  const [abierta, setAbierta] = useState(false);
  const [copias, setCopias] = useState("1");
  const [imprimiendo, setImprimiendo] = useState(false);
  const { estado, cambiar, medida, faltaMedida } = useFormatoEtiquetas(porOmision);
  const [cantidad, setCantidad] = useState(existencia?.cantidad ?? 0);
  const [contado, setContado] = useState("");
  const [ajustando, setAjustando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; mensaje: string } | null>(null);
  const puedeContar = !!existencia?.idBodega && !!existencia?.idMaterial;
  const cuenta = Number(contado.replace(",", "."));
  const contadoValido = contado.trim() !== "" && Number.isFinite(cuenta) && cuenta >= 0 && cuenta <= 100000;
  const diferencia = contadoValido ? Math.round((cuenta - cantidad) * 1000) / 1000 : 0;

  /** Registra el conteo físico como ajuste de inventario y deja las copias en lo contado. */
  async function ajustarInventario() {
    if (!existencia?.idBodega || !existencia.idMaterial || !contadoValido || diferencia === 0) return;
    setAjustando(true); setAviso(null);
    const r = await registrarMovimiento({
      id_bodega: existencia.idBodega, id_material: existencia.idMaterial, tipo: "ajuste",
      cantidad: String(diferencia), nota: "Conteo físico al etiquetar",
    });
    setAjustando(false);
    if (!r.ok) { setAviso({ ok: false, mensaje: r.mensaje }); return; }
    setCantidad(cuenta);
    if (cuenta >= 1) setCopias(String(Math.min(MAX_COPIAS, Math.floor(cuenta))));
    setContado("");
    setAviso({ ok: true, mensaje: `Inventario ajustado: ahora hay ${cuenta.toLocaleString("es-MX")} ${existencia.unidad}.` });
  }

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
        </div>
        {existencia && (
          <div className="mb-4">
            <p className="text-[15px] text-suave">
              Hay ahora <span className="font-semibold tabular-nums text-tinta">{cantidad.toLocaleString("es-MX")}</span> {existencia.unidad} en la planta. Solo es referencia para decidir cuántas imprimir; no sale en la etiqueta.
            </p>
            {puedeContar && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label htmlFor="etq-conteo" className="text-[15px] font-medium">¿Cuántas contaste?</label>
                <input id="etq-conteo" className="campo min-h-10 w-24 text-center tabular-nums" inputMode="decimal" value={contado}
                  onChange={(e) => { setContado(e.target.value.replace(/[^\d.,]/g, "").slice(0, 8)); setAviso(null); }} aria-invalid={contado !== "" && !contadoValido} />
                {contadoValido && diferencia !== 0 && (
                  <span className={`text-[14px] font-semibold tabular-nums ${diferencia > 0 ? "text-ok-texto" : "text-paro-texto"}`}>
                    {diferencia > 0 ? "+" : ""}{diferencia.toLocaleString("es-MX")}
                  </span>
                )}
                <button type="button" onClick={() => void ajustarInventario()} disabled={!contadoValido || diferencia === 0 || ajustando} className="btn-sec min-h-10 text-[14px]">
                  {ajustando ? "Ajustando…" : "Ajustar inventario"}
                </button>
              </div>
            )}
            {aviso && <p role="status" className={`mt-2 text-[13px] ${aviso.ok ? "text-ok-texto" : "text-paro-texto"}`}>{aviso.mensaje}</p>}
          </div>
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
          <button type="button" onClick={() => setImprimiendo(true)} disabled={faltaMedida || !copiasValidas} className="btn-primario min-h-11"
            title={faltaMedida ? AVISO_MEDIDA : undefined}>
            Imprimir {n} {n === 1 ? "etiqueta" : "etiquetas"}
          </button>
        </div>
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

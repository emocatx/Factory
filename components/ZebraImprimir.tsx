"use client";

import { useCallback, useEffect, useState } from "react";
import { Desplegable } from "@/components/Desplegable";
import { imprimirZpl, listarImpresoras, type Impresora } from "@/lib/zebra";
import { zplEtiqueta, zplEtiquetas, type DatosEtiqueta, type MedidaRollo } from "@/lib/zpl";

/**
 * Impresión directa en Zebra con Zebra Browser Print: la app detecta la impresora, deja elegirla y le manda la etiqueta
 * en ZPL con la medida del rollo, sin pasar por el cuadro de impresión del navegador. Cada computadora recuerda su
 * impresora y su resolución (203 o 300 dpi; viene en la etiqueta de la impresora).
 */
const GUARDADO = "factory-zebra";
type Guardado = { uid?: string; dpi?: number };

export function useZebra() {
  const [impresoras, setImpresoras] = useState<Impresora[]>([]);
  const [estado, setEstado] = useState<"buscando" | "listo" | "sin-programa">("buscando");
  const [uid, setUid] = useState("");
  const [dpi, setDpi] = useState(203);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; mensaje: string } | null>(null);

  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(GUARDADO) ?? "null") as Guardado | null;
      if (g?.uid) setUid(g.uid);
      if (g?.dpi === 203 || g?.dpi === 300) setDpi(g.dpi);
    } catch { /* sin almacenamiento */ }
  }, []);
  const guardar = (p: Guardado) => { try { localStorage.setItem(GUARDADO, JSON.stringify({ uid, dpi, ...p })); } catch { /* sin almacenamiento */ } };

  const detectar = useCallback(async () => {
    setEstado("buscando");
    try {
      const l = await listarImpresoras();
      setImpresoras(l);
      setEstado("listo");
      setUid((actual) => (l.some((p) => p.uid === actual) ? actual : l[0]?.uid ?? ""));
    } catch {
      setImpresoras([]);
      setEstado("sin-programa");
    }
  }, []);
  useEffect(() => { void detectar(); }, [detectar]);

  const impresora = impresoras.find((p) => p.uid === uid) ?? null;
  const elegir = (v: string) => { setUid(v); guardar({ uid: v }); };
  const cambiarDpi = (v: string) => { const n = Number(v); setDpi(n); guardar({ dpi: n }); };

  async function enviar(zpl: string) {
    if (!impresora) return;
    setEnviando(true); setResultado(null);
    try {
      await imprimirZpl(impresora, zpl);
      setResultado({ ok: true, mensaje: `Enviado a ${impresora.name}.` });
    } catch {
      setResultado({ ok: false, mensaje: "No se pudo enviar. Revisa que Zebra Browser Print esté abierto y la impresora encendida." });
    } finally { setEnviando(false); }
  }

  return { impresoras, estado, impresora, dpi, enviando, resultado, detectar, elegir, cambiarDpi, enviar };
}
export type Zebra = ReturnType<typeof useZebra>;

/** Elegir impresora y resolución (o avisar que falta abrir Zebra Browser Print). */
export function PanelZebra({ zebra }: { zebra: Zebra }) {
  if (zebra.estado === "sin-programa") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-suave">No encuentro Zebra Browser Print: ábrelo en esta computadora.</span>
        <button type="button" onClick={() => void zebra.detectar()} className="btn-sec min-h-10 text-[14px]">Buscar impresora</button>
      </div>
    );
  }
  return (
    <>
      <Desplegable etiqueta="Impresora" compacto value={zebra.impresora?.uid ?? ""} onChange={zebra.elegir}
        placeholder={zebra.estado === "buscando" ? "Buscando…" : "Sin impresoras"}
        opciones={zebra.impresoras.map((p) => ({ valor: p.uid, etiqueta: p.name, detalle: p.connection }))} />
      <Desplegable etiqueta="Resolución" compacto value={String(zebra.dpi)} onChange={zebra.cambiarDpi}
        opciones={[{ valor: "203", etiqueta: "203 dpi", detalle: "La mayoría (ZD220, ZD230, ZD420…)" }, { valor: "300", etiqueta: "300 dpi", detalle: "Alta resolución" }]} />
    </>
  );
}

export { zplEtiqueta, zplEtiquetas };
export type { DatosEtiqueta, MedidaRollo };

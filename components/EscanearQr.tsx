"use client";

import { useEffect, useRef, useState } from "react";
import { Dialogo } from "@/components/refacciones/Dialogo";

/** Los códigos de los equipos son de 8 caracteres sin 0/O ni 1/I/L (lo mismo que lib/qr.ts, sin traer la librería del QR al teléfono). */
const esCodigoEquipo = (v: string) => /^[A-HJKMNP-Z2-9]{8}$/.test(v);

/** Código de equipo dentro de lo que lee la cámara: la dirección `…/e/<código>` de la etiqueta o el código solo. */
export function codigoDeQr(texto: string): string | null {
  const t = texto.trim();
  const m = t.match(/\/e\/([A-Za-z0-9]{8})(?:[/?#]|$)/);
  const c = (m ? m[1] : t).toUpperCase();
  return esCodigoEquipo(c) ? c : null;
}

type Detector = { detect: (f: CanvasImageSource) => Promise<{ rawValue: string }[]> };

/**
 * Lector de QR con la cámara trasera, dentro de la app (sin salir al visor de la cámara). Usa el lector del navegador
 * (BarcodeDetector) cuando existe y, si no, jsQR (Safari, Firefox). Todo ocurre en el teléfono: la imagen no se envía.
 * Pide permiso de cámara la primera vez; solo funciona en https.
 */
export function EscanearQr({ abierto, alCerrar, alLeer }: { abierto: boolean; alCerrar: () => void; alLeer: (codigo: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [aviso, setAviso] = useState<string>();

  useEffect(() => {
    if (!abierto) return;
    let activo = true;
    let flujo: MediaStream | null = null;
    let temporizador = 0;
    setAviso(undefined);

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setAviso("Este navegador no deja usar la cámara. Elige el equipo a mano."); return; }
      try {
        flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
      } catch {
        setAviso("No se pudo abrir la cámara. Permite el acceso a la cámara en el navegador o elige el equipo a mano.");
        return;
      }
      if (!activo || !video.current) { flujo.getTracks().forEach((t) => t.stop()); return; }
      video.current.srcObject = flujo;
      await video.current.play().catch(() => {});

      const Nativo = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
      const nativo = Nativo ? new Nativo({ formats: ["qr_code"] }) : null;
      const jsqr = nativo ? null : (await import("jsqr")).default;
      const lienzo = document.createElement("canvas");
      let sinCodigo = 0;

      const leer = async () => {
        const v = video.current;
        if (!activo || !v) return;
        if (v.readyState >= 2 && v.videoWidth) {
          let texto: string | null = null;
          try {
            if (nativo) {
              texto = (await nativo.detect(v))[0]?.rawValue ?? null;
            } else if (jsqr) {
              const w = Math.min(640, v.videoWidth), h = Math.round((v.videoHeight * w) / v.videoWidth);
              lienzo.width = w; lienzo.height = h;
              const c = lienzo.getContext("2d", { willReadFrequently: true });
              c?.drawImage(v, 0, 0, w, h);
              const img = c?.getImageData(0, 0, w, h);
              texto = img ? jsqr(img.data, w, h)?.data ?? null : null;
            }
          } catch { /* un cuadro que no se pudo leer: se intenta con el siguiente */ }
          if (texto) {
            const codigo = codigoDeQr(texto);
            if (codigo) { alLeer(codigo); return; }
            if (++sinCodigo > 3) setAviso("Ese QR no es de un equipo de Factory.");
          }
        }
        temporizador = window.setTimeout(leer, 200);
      };
      leer();
    })();

    return () => {
      activo = false;
      window.clearTimeout(temporizador);
      flujo?.getTracks().forEach((t) => t.stop());
    };
  }, [abierto, alLeer]);

  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo="Escanear QR del equipo">
      <div className="space-y-3">
        <div className="relative aspect-square w-full overflow-hidden rounded-[18px] bg-tinta">
          <video ref={video} playsInline muted className="h-full w-full object-cover" aria-label="Vista de la cámara" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-[18px] border-2 border-white/80" />
        </div>
        <p role="status" className={`text-[15px] ${aviso ? "text-paro-texto" : "text-suave"}`}>
          {aviso ?? "Apunta la cámara al QR de la placa del equipo."}
        </p>
        <div className="flex justify-end">
          <button type="button" onClick={alCerrar} className="btn-sec min-h-11">Elegir a mano</button>
        </div>
      </div>
    </Dialogo>
  );
}

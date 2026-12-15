"use client";

import { useEffect, useState } from "react";

/** Página temporal de diagnóstico: muestra el tamaño de pantalla que ve el navegador (se quita después). */
export default function Medida() {
  const [d, setD] = useState<Record<string, string>>({});
  useEffect(() => {
    const leer = () => {
      const v = window.visualViewport;
      setD({
        "ancho de ventana (innerWidth)": String(window.innerWidth),
        "alto de ventana (innerHeight)": String(window.innerHeight),
        "ancho de la página (clientWidth)": String(document.documentElement.clientWidth),
        "ancho del contenido (scrollWidth)": String(document.documentElement.scrollWidth),
        "pantalla (screen.width)": String(screen.width),
        "píxeles por punto (devicePixelRatio)": String(window.devicePixelRatio),
        "zoom del visor (visualViewport.scale)": String(v?.scale ?? "n/d"),
        "ancho del visor (visualViewport.width)": String(v ? Math.round(v.width) : "n/d"),
        "modo (display-mode standalone)": String(window.matchMedia("(display-mode: standalone)").matches),
        "puntero táctil (pointer: coarse)": String(window.matchMedia("(pointer: coarse)").matches),
        "agente": navigator.userAgent.slice(0, 110),
      });
    };
    leer();
    window.addEventListener("resize", leer);
    return () => window.removeEventListener("resize", leer);
  }, []);
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="mb-4 text-[22px] font-semibold">Medidas de esta pantalla</h1>
      <dl className="space-y-2 text-[15px]">
        {Object.entries(d).map(([k, v]) => (
          <div key={k} className="rounded-[12px] bg-panel p-3"><dt className="text-[13px] text-suave">{k}</dt><dd className="font-mono font-semibold">{v}</dd></div>
        ))}
      </dl>
    </main>
  );
}

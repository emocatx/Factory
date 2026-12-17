"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { conBarra } from "@/lib/navegacion";
import { Dialogo } from "@/components/refacciones/Dialogo";

/**
 * Factory como app en el teléfono (PWA), para iPhone y Android con el mismo código:
 * - Registra el service worker (/sw.js): sin señal, las páginas muestran /sin-conexion.html.
 * - Aviso fijo cuando se pierde la señal.
 * - Invitación a instalarla en teléfonos (una vez; "Ahora no" la guarda en este teléfono) y la guía paso a paso, que
 *   también abre "Instalar en el teléfono" del menú de la cuenta (evento "factory:instalar").
 * Android/Chrome instala con su propio aviso (beforeinstallprompt); iPhone no lo permite: se enseña Compartir ›
 * Agregar a pantalla de inicio.
 */

type AvisoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const DESCARTADO = "factory-instalar";
const EVENTO = "factory:instalar";

type Plataforma = "iphone" | "android" | "escritorio";

function plataforma(): Plataforma {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iphone";
  if (/Android/.test(ua)) return "android";
  return "escritorio";
}

function instalada() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function AppInstalable() {
  const ruta = usePathname();
  // En las pantallas con barra inferior (celular) el aviso queda arriba de ella, no encima.
  const conBarraInferior = conBarra(ruta);
  const [enLinea, setEnLinea] = useState(true);
  const [aviso, setAviso] = useState<AvisoInstalar | null>(null);
  const [invitar, setInvitar] = useState(false);
  const [guia, setGuia] = useState(false);
  const [donde, setDonde] = useState<Plataforma>("escritorio");

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => { /* sin service worker, la web sigue igual */ });

    setDonde(plataforma());
    setEnLinea(navigator.onLine);
    const conRed = () => setEnLinea(true);
    const sinRed = () => setEnLinea(false);
    const guardarAviso = (e: Event) => { e.preventDefault(); setAviso(e as AvisoInstalar); };
    const yaInstalada = () => { setInvitar(false); setAviso(null); };
    const abrirGuia = () => setGuia(true);
    addEventListener("online", conRed);
    addEventListener("offline", sinRed);
    addEventListener("beforeinstallprompt", guardarAviso);
    addEventListener("appinstalled", yaInstalada);
    addEventListener(EVENTO, abrirGuia);

    let descartado = false;
    try { descartado = localStorage.getItem(DESCARTADO) === "no"; } catch { /* sin almacenamiento */ }
    const tactil = window.matchMedia("(pointer: coarse)").matches;
    setInvitar(tactil && !instalada() && !descartado);

    return () => {
      removeEventListener("online", conRed);
      removeEventListener("offline", sinRed);
      removeEventListener("beforeinstallprompt", guardarAviso);
      removeEventListener("appinstalled", yaInstalada);
      removeEventListener(EVENTO, abrirGuia);
    };
  }, []);

  const ahoraNo = () => {
    setInvitar(false);
    try { localStorage.setItem(DESCARTADO, "no"); } catch { /* sin almacenamiento */ }
  };
  const instalar = async () => {
    if (!aviso) { setGuia(true); return; }
    await aviso.prompt();
    const { outcome } = await aviso.userChoice;
    setAviso(null);
    if (outcome === "accepted") { setInvitar(false); setGuia(false); }
  };

  // Antes de entrar no se invita: primero la sesión.
  const enAcceso = ruta.startsWith("/login") || ruta.startsWith("/auth");

  return (
    <>
      {!enLinea && (
        <p role="status" className="entrar fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-[60] mx-auto w-fit max-w-[calc(100%-24px)] rounded-full bg-tinta px-4 py-2.5 text-center text-[14px] font-medium text-sobre-tinta shadow-[0_8px_24px_rgb(0_0_0/0.2)]">
          Sin conexión: lo que ves puede no estar al día y para guardar hace falta señal.
        </p>
      )}

      {invitar && !enAcceso && !guia && (
        <aside aria-label="Instalar Factory" className={`entrar fixed inset-x-3 ${conBarraInferior ? "bottom-[calc(5.75rem+env(safe-area-inset-bottom))] lg:bottom-[max(12px,env(safe-area-inset-bottom))]" : "bottom-[max(12px,env(safe-area-inset-bottom))]"} z-40 mx-auto flex max-w-md items-center gap-3 rounded-[22px] bg-panel p-3 shadow-[0_12px_32px_rgb(0_0_0/0.18)]`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/app/icono-192.png" alt="" className="h-11 w-11 shrink-0 rounded-[12px]" />
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold leading-tight">Instala Factory en tu teléfono</p>
            <p className="text-[13px] text-suave">Se abre como app, a pantalla completa.</p>
          </div>
          <div className="flex shrink-0 flex-col gap-1.5">
            <button type="button" onClick={instalar} className="btn-sec min-h-10 px-3 text-[14px]">{aviso ? "Instalar" : "Cómo"}</button>
            <button type="button" onClick={ahoraNo} className="min-h-10 px-3 text-[13px] text-suave">Ahora no</button>
          </div>
        </aside>
      )}

      <Dialogo abierto={guia} alCerrar={() => setGuia(false)} titulo="Instalar Factory en tu teléfono">
        <GuiaInstalar donde={donde} puedeDirecto={!!aviso} instalar={instalar} />
      </Dialogo>
    </>
  );
}

function Paso({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-papel text-[13px] font-semibold" aria-hidden="true">{n}</span>
      <span className="pt-0.5 text-[15px]">{children}</span>
    </li>
  );
}

function GuiaInstalar({ donde, puedeDirecto, instalar }: { donde: Plataforma; puedeDirecto: boolean; instalar: () => void }) {
  return (
    <div className="grid gap-5">
      {puedeDirecto ? (
        <div className="grid gap-3">
          <p className="text-[15px] text-suave">Tu teléfono la puede instalar directo. Queda con su ícono, como cualquier app.</p>
          <button type="button" onClick={instalar} className="btn-primario min-h-11 w-full">Instalar Factory</button>
        </div>
      ) : donde === "iphone" ? (
        <ol className="grid gap-3">
          <Paso n={1}>Abre Factory en <b>Safari</b> (en Chrome de iPhone también funciona).</Paso>
          <Paso n={2}>Toca <b>Compartir</b>: el cuadro con la flecha hacia arriba, abajo o junto a la dirección.</Paso>
          <Paso n={3}>Baja y elige <b>Agregar a pantalla de inicio</b>; luego <b>Agregar</b>.</Paso>
          <Paso n={4}>Abre Factory desde su ícono. La sesión se pide una vez.</Paso>
        </ol>
      ) : donde === "android" ? (
        <ol className="grid gap-3">
          <Paso n={1}>Abre Factory en <b>Chrome</b>.</Paso>
          <Paso n={2}>Toca el menú <b>⋮</b> de arriba a la derecha.</Paso>
          <Paso n={3}>Elige <b>Instalar app</b> (o <b>Agregar a pantalla de inicio</b>) y confirma.</Paso>
          <Paso n={4}>Abre Factory desde su ícono. La sesión se pide una vez.</Paso>
        </ol>
      ) : (
        <ol className="grid gap-3">
          <Paso n={1}>En el teléfono, abre esta misma dirección.</Paso>
          <Paso n={2}><b>iPhone:</b> Safari › Compartir › Agregar a pantalla de inicio.</Paso>
          <Paso n={3}><b>Android:</b> Chrome › menú ⋮ › Instalar app.</Paso>
          <Paso n={4}>En esta computadora, Chrome o Edge muestran el ícono de instalar al final de la barra de dirección.</Paso>
        </ol>
      )}
      <p className="text-[13px] text-suave">
        Funciona en teléfonos personales: no pide acceso a tus fotos, contactos ni ubicación (la cámara solo para leer
        códigos QR, y si tú la permites). Se actualiza sola. Si dejas la empresa, tu usuario se desactiva y ya no ves nada.
      </p>
    </div>
  );
}

/** Fila del menú de la cuenta que abre la guía; no se muestra si Factory ya está abierta como app instalada. */
export function FilaInstalar() {
  const [visible, setVisible] = useState(false);
  useEffect(() => { setVisible(!instalada()); }, []);
  if (!visible) return null;
  return (
    <button type="button" onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); dispatchEvent(new Event(EVENTO)); }}
      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] text-tinta transition-colors hover:bg-papel">
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-suave" aria-hidden="true">
        <rect x="7" y="3" width="10" height="18" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M11 17.5h2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      Instalar en el teléfono
    </button>
  );
}

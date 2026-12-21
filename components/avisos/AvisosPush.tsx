"use client";

import { useEffect, useState, useTransition } from "react";
import { Aviso } from "@/components/ui";
import { avisoDePrueba, guardarPreferencias, guardarSuscripcion, quitarSuscripcion } from "@/app/(app)/(general)/avisos/acciones";

type Prefs = { orden_cerrada: boolean; orden_asignada: boolean; minimo: boolean };
const AVISOS: { clave: keyof Prefs; titulo: string; texto: string }[] = [
  { clave: "orden_asignada", titulo: "Orden asignada a ti", texto: "Cuando un supervisor te asigna una orden." },
  { clave: "orden_cerrada", titulo: "Orden cerrada", texto: "Cuando se libera un equipo: a quien lo reportó y a supervisores." },
  { clave: "minimo", titulo: "Material bajo su mínimo", texto: "Cuando una salida deja un material en su mínimo o por debajo (almacén)." },
];

/** Pasa la clave pública (base64 url) al formato que pide el navegador. */
function aBytes(b64: string) {
  const relleno = "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + relleno).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const aB64 = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))) : "");

/** Activar o apagar los avisos nativos en este celular y elegir cuáles recibir. */
export function AvisosPush({ clavePublica, prefs }: { clavePublica: string; prefs: Prefs }) {
  const [estado, setEstado] = useState<"cargando" | "no-soporta" | "bloqueado" | "apagado" | "activo" | "sin-claves">("cargando");
  const [p, setP] = useState<Prefs>(prefs);
  const [res, setRes] = useState<{ ok: boolean; mensaje: string } | null>(null);
  const [pend, iniciar] = useTransition();

  useEffect(() => {
    (async () => {
      if (!clavePublica) { setEstado("sin-claves"); return; }
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setEstado("no-soporta"); return; }
      if (Notification.permission === "denied") { setEstado("bloqueado"); return; }
      const reg = await navigator.serviceWorker.ready;
      setEstado((await reg.pushManager.getSubscription()) ? "activo" : "apagado");
    })().catch(() => setEstado("no-soporta"));
  }, [clavePublica]);

  function activar() {
    setRes(null);
    iniciar(async () => {
      try {
        const permiso = await Notification.requestPermission();
        if (permiso !== "granted") { setEstado(permiso === "denied" ? "bloqueado" : "apagado"); return; }
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription())
          ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(clavePublica) });
        const r = await guardarSuscripcion({ endpoint: sub.endpoint, p256dh: aB64(sub.getKey("p256dh")), auth: aB64(sub.getKey("auth")) }, navigator.userAgent);
        setRes(r);
        if (r.ok) setEstado("activo");
      } catch { setRes({ ok: false, mensaje: "No se pudieron activar los avisos en este navegador." }); }
    });
  }
  function apagar() {
    setRes(null);
    iniciar(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { await quitarSuscripcion(sub.endpoint); await sub.unsubscribe(); }
      setEstado("apagado");
    });
  }
  function alternar(k: keyof Prefs) {
    const nuevo = { ...p, [k]: !p[k] };
    setP(nuevo);
    iniciar(async () => { setRes(await guardarPreferencias(nuevo)); });
  }

  return (
    <div className="space-y-5">
      {res && <Aviso tono={res.ok ? "ok" : "paro"}>{res.mensaje}</Aviso>}

      <section className="caja-panel p-5">
        <h2 className="text-[20px] font-semibold">Avisos en este celular</h2>
        {estado === "cargando" && <p className="mt-2 text-[15px] text-suave">Revisando…</p>}
        {estado === "sin-claves" && <p className="mt-2 text-[15px] text-suave">Los avisos todavía no están configurados en el servidor. Avisa al administrador.</p>}
        {estado === "no-soporta" && (
          <p className="mt-2 text-[15px] text-suave">Este navegador no admite avisos. En iPhone hay que instalar Factory en la pantalla de inicio (Compartir › Agregar a inicio) y abrirla desde ahí.</p>
        )}
        {estado === "bloqueado" && <p className="mt-2 text-[15px] text-paro-texto">Los avisos están bloqueados para Factory. Actívalos en los permisos del navegador o de la app y vuelve aquí.</p>}
        {estado === "apagado" && (
          <>
            <p className="mt-2 text-[15px] text-suave">Recibe un aviso en la pantalla del teléfono aunque la app esté cerrada.</p>
            <button type="button" onClick={activar} disabled={pend} className="btn-primario mt-4 min-h-12 w-full sm:w-auto">{pend ? "Activando…" : "Activar avisos"}</button>
          </>
        )}
        {estado === "activo" && (
          <>
            <p className="mt-2 text-[15px] text-ok-texto">Activados en este celular.</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={() => iniciar(async () => setRes(await avisoDePrueba()))} disabled={pend} className="btn-sec min-h-12">Enviar aviso de prueba</button>
              <button type="button" onClick={apagar} disabled={pend} className="btn-sec min-h-12">Desactivar en este celular</button>
            </div>
          </>
        )}
      </section>

      {estado === "activo" && (
        <section className="caja-panel p-5">
          <h2 className="text-[20px] font-semibold">Qué avisos quieres</h2>
          <ul className="mt-3 divide-y divide-papel">
            {AVISOS.map((a) => (
              <li key={a.clave}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" checked={p[a.clave]} onChange={() => alternar(a.clave)} className="h-5 w-5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium">{a.titulo}</span>
                    <span className="block text-[13px] text-suave">{a.texto}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

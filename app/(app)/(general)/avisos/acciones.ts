"use server";

import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { enviarAviso } from "@/lib/push";

type Respuesta = { ok: boolean; mensaje: string };
const corto = (v: unknown, max: number) => String(v ?? "").slice(0, max);

/** Guarda el dispositivo de quien activa los avisos (la dirección de envío y sus claves, que da el navegador). */
export async function guardarSuscripcion(sub: { endpoint: string; p256dh: string; auth: string }, agente: string): Promise<Respuesta> {
  await obtenerSesion();
  const endpoint = corto(sub.endpoint, 1000), p256dh = corto(sub.p256dh, 200), auth = corto(sub.auth, 100);
  if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) return { ok: false, mensaje: "El navegador no dio una suscripción válida." };
  const { error } = await (await createClient()).from("push_suscripciones")
    .upsert({ endpoint, p256dh, auth, agente: corto(agente, 200) }, { onConflict: "endpoint" });
  return error ? { ok: false, mensaje: "No se pudieron activar los avisos. Intenta de nuevo." } : { ok: true, mensaje: "Avisos activados en este celular." };
}

export async function quitarSuscripcion(endpoint: string): Promise<Respuesta> {
  await obtenerSesion();
  const { error } = await (await createClient()).from("push_suscripciones").delete().eq("endpoint", corto(endpoint, 1000));
  return error ? { ok: false, mensaje: "No se pudieron desactivar." } : { ok: true, mensaje: "Avisos desactivados en este celular." };
}

const CLAVES = ["orden_cerrada", "orden_asignada", "minimo"] as const;
export async function guardarPreferencias(p: Record<string, boolean>): Promise<Respuesta> {
  const { perfil } = await obtenerSesion();
  const fila: Record<string, boolean | string> = { usuario_id: perfil.id };
  for (const k of CLAVES) fila[k] = p[k] !== false;
  const { error } = await (await createClient()).from("push_preferencias").upsert(fila, { onConflict: "usuario_id" });
  return error ? { ok: false, mensaje: "No se pudieron guardar tus avisos." } : { ok: true, mensaje: "Guardado." };
}

/** Manda un aviso de prueba a los dispositivos de quien lo pide. */
export async function avisoDePrueba(): Promise<Respuesta> {
  await obtenerSesion();
  const n = await enviarAviso("prueba", null, { titulo: "Factory", cuerpo: "Así se verá un aviso en tu celular.", url: "/", etiqueta: "prueba" });
  return n > 0 ? { ok: true, mensaje: "Aviso enviado. Debe llegar en unos segundos." }
    : { ok: false, mensaje: "No se pudo enviar. Revisa que los avisos estén activados en este celular." };
}

import "server-only";
import { after } from "next/server";
import webpush from "web-push";
import { createClient } from "@/lib/supabase/server";

/**
 * Avisos nativos (push) al celular. La base decide a quién (`destinatarios_push`); aquí solo se arma y se envía el
 * mensaje con las claves VAPID del servidor (VAPID_PRIVATE_KEY nunca sale de aquí). Si faltan las claves, no hace nada.
 * Se manda después de responder (after) para no retrasar la acción de quien la hizo; un fallo nunca la rompe.
 */
export type Evento = "orden_cerrada" | "orden_asignada" | "minimo" | "prueba";
export type Aviso = { titulo: string; cuerpo: string; url: string; etiqueta?: string };

const publica = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const privada = process.env.VAPID_PRIVATE_KEY;
export const pushActivo = !!(publica && privada);

export async function enviarAviso(evento: Evento, ref: string | null, aviso: Aviso): Promise<number> {
  if (!publica || !privada) return 0;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("destinatarios_push", { p_evento: evento, p_ref: ref });
  if (error || !data?.length) return 0;
  webpush.setVapidDetails("https://factory-zeta-red.vercel.app", publica, privada);
  const carga = JSON.stringify(aviso);
  let enviados = 0;
  await Promise.all((data as { endpoint: string; p256dh: string; auth: string }[]).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 60 * 60 * 12 });
      enviados++;
    } catch (e) {
      const codigo = (e as { statusCode?: number }).statusCode;
      // 404/410: el teléfono ya no acepta avisos de esa dirección (se quitó la app): se borra.
      if (codigo === 404 || codigo === 410) await supabase.rpc("quitar_suscripcion_push", { p_endpoint: s.endpoint });
    }
  }));
  return enviados;
}

/** Programa el aviso para después de responder. Cualquier error se ignora: el aviso nunca rompe la acción. */
export function avisarDespues(evento: Evento, ref: string | null, armar: () => Promise<Aviso | null>) {
  if (!pushActivo) return;
  after(async () => {
    try {
      const aviso = await armar();
      if (aviso) await enviarAviso(evento, ref, aviso);
    } catch { /* sin aviso */ }
  });
}

import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { Encabezado } from "@/components/ui";
import { AvisosPush } from "@/components/avisos/AvisosPush";

export const metadata = { title: "Avisos" };

/** Avisos nativos en el celular de cada persona: activarlos en este dispositivo y elegir cuáles recibir. */
export default async function Avisos() {
  const { perfil } = await obtenerSesion();
  const { data } = await (await createClient()).from("push_preferencias").select("orden_cerrada, orden_asignada, minimo").eq("usuario_id", perfil.id).maybeSingle();
  return (
    <>
      <Encabezado titulo="Avisos" sub="Notificaciones de Factory en la pantalla de tu teléfono." />
      <AvisosPush clavePublica={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""}
        prefs={{ orden_cerrada: data?.orden_cerrada ?? true, orden_asignada: data?.orden_asignada ?? true, minimo: data?.minimo ?? true }} />
    </>
  );
}

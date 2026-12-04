import { pestanas, puedeAdministrar, puedeGestionarUsuarios, puedeSolicitar, veHistorial } from "@/lib/catalogos";
import { createClient } from "@/lib/supabase/server";
import { BarraNav } from "./BarraNav";
import type { Sesion } from "@/lib/tipos";

/**
 * Barra lateral, armada en el servidor: secciones según el rol, órdenes abiertas y los enlaces generales
 * (Historial, Configuración, Usuarios). La usan todas las páginas de la app.
 */
export async function BarraLateral({ perfil }: { perfil: Sesion["perfil"] }) {
  const { count } = await (await createClient())
    .from("ordenes_mantenimiento")
    .select("id_orden", { count: "exact", head: true })
    .in("estatus_orden", ["pendiente", "asignada", "en_proceso"]);

  // Mismas reglas que el menú de cuenta (app/(app)/layout.tsx).
  const generales = [
    { href: "/historial", texto: "Historial", ver: veHistorial(perfil.rol) },
    { href: "/configuracion", texto: "Configuración", ver: puedeAdministrar(perfil.rol) },
    { href: "/usuarios", texto: "Usuarios", ver: puedeGestionarUsuarios(perfil.rol) },
  ].filter((e) => e.ver).map(({ href, texto }) => ({ href, texto }));

  return (
    <BarraNav items={pestanas(perfil.rol)} generales={generales} abiertas={count ?? 0} usuario={perfil.nombre}
      accion={puedeSolicitar(perfil.rol) ? { href: "/registro", texto: perfil.rol === "operaciones" ? "Nueva solicitud" : "Registrar falla" } : null} />
  );
}

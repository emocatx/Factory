import { redirect } from "next/navigation";
import { obtenerSesion } from "@/lib/sesion";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Inicio" };

/**
 * Inicio: ya no se elige pilar, se entra directo al dashboard. Mientras la base conserve el pilar como dato
 * interno (equipos.tipo_pilar), se abre el que tiene más equipos y la persona puede ver; la planta se elige con el
 * filtro de almacén dentro del dashboard. Operaciones va directo a su seguimiento.
 */
export default async function Inicio() {
  const { perfil, pilares } = await obtenerSesion();
  if (pilares.length === 0) {
    return (
      <p role="alert" className="mx-auto mt-16 max-w-md rounded-[18px] bg-alerta-suave px-5 py-4 text-center text-alerta-texto">
        Tu usuario aún no tiene acceso a ninguna planta. Pide a un administrador que lo agregue.
      </p>
    );
  }
  const supabase = await createClient();
  const cuentas = await Promise.all(
    pilares.map(async (p) => {
      const { count } = await supabase.from("equipos").select("id_equipo", { count: "exact", head: true }).eq("tipo_pilar", p).neq("estatus", "baja");
      return { p, n: count ?? 0 };
    }),
  );
  const destino = cuentas.reduce((a, b) => (b.n > a.n ? b : a)).p;
  redirect(`/p/${destino}/${perfil.rol === "operaciones" ? "ordenes" : "resumen"}`);
}

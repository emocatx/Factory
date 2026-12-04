import { redirect } from "next/navigation";
import { obtenerSesion } from "@/lib/sesion";

export const metadata = { title: "Inicio" };

/** Inicio: se entra directo al dashboard (Operaciones, a su seguimiento); la planta se elige con el filtro de almacén. */
export default async function Inicio() {
  const { perfil } = await obtenerSesion();
  redirect(perfil.rol === "operaciones" ? "/ordenes" : perfil.rol === "almacenista" ? "/refacciones" : "/resumen");
}

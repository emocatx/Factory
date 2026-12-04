import { cookies } from "next/headers";
import { obtenerSesion } from "@/lib/sesion";
import { ContenidoPrincipal } from "@/components/BarraNav";
import { BarraLateral } from "@/components/BarraLateral";
import { COOKIE_MENU, MarcoApp } from "@/components/MarcoApp";

/** Todas las páginas de la app (Resumen, Órdenes, Planes…, Historial, Configuración y Usuarios) comparten la barra lateral. */
export default async function LayoutGeneral({ children }: { children: React.ReactNode }) {
  const { perfil } = await obtenerSesion();
  const abierto = (await cookies()).get(COOKIE_MENU)?.value === "abierto";
  return (
    <MarcoApp abiertoInicial={abierto} barra={<BarraLateral perfil={perfil} />}>
      <ContenidoPrincipal>{children}</ContenidoPrincipal>
    </MarcoApp>
  );
}

import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { exigirRol } from "@/lib/sesion";
import { ROLES_ALMACEN_CONSULTA } from "@/lib/catalogos";
import { modulosDe, veAlmacen } from "@/lib/modulos";
import { ContenidoPrincipal } from "@/components/BarraNav";
import { BarraLateral } from "@/components/BarraLateral";
import { COOKIE_MENU, MarcoApp } from "@/components/MarcoApp";

/**
 * Espacio de Almacén (Factory Warehouse). Solo entra quien tiene el rol y la empresa tiene el módulo vigente; si no,
 * la ruta no existe. La base aplica la misma regla en sus políticas, así que esto es solo la cara de la puerta.
 */
export default async function LayoutAlmacen({ children }: { children: React.ReactNode }) {
  const { perfil } = await exigirRol(ROLES_ALMACEN_CONSULTA);
  if (!veAlmacen(perfil.rol, await modulosDe())) notFound();
  const abierto = (await cookies()).get(COOKIE_MENU)?.value === "abierto";
  return (
    // data-espacio activa la paleta del almacén (ver globals.css).
    <div data-espacio="almacen">
      <MarcoApp abiertoInicial={abierto} barra={<BarraLateral perfil={perfil} espacio="almacen" />}>
        <ContenidoPrincipal>{children}</ContenidoPrincipal>
      </MarcoApp>
    </div>
  );
}

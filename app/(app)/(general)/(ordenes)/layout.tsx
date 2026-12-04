import { obtenerSesion } from "@/lib/sesion";
import { EncabezadoOrdenes } from "@/components/VistaOrdenes";

/** Sección Órdenes: abiertas y cerradas comparten encabezado y selector. */
export default async function LayoutOrdenes({ children }: { children: React.ReactNode }) {
  const { perfil } = await obtenerSesion();
  return (
    <>
      <EncabezadoOrdenes operaciones={perfil.rol === "operaciones"} />
      {children}
    </>
  );
}

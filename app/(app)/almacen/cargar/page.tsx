import Link from "next/link";
import { exigirRol } from "@/lib/sesion";
import { catalogos } from "@/lib/datos";
import { ImportarInventarioGlobal } from "@/components/almacen/ImportarInventarioGlobal";

export const metadata = { title: "Cargar inventario" };

/** Carga inicial del almacén desde el inventario global y el Kardex. Solo el administrador. */
export default async function CargarInventario() {
  await exigirRol(["admin"]);
  const cat = await catalogos({ equipos: false });
  return (
    <>
      <header className="entrar mb-4 rounded-[24px] bg-panel p-5 lg:p-6">
        <Link href="/almacen" className="enlace text-[14px] font-semibold">‹ Resumen de almacén</Link>
        <h1 className="mt-2 text-[28px] font-semibold leading-[1.05] tracking-tight lg:text-[34px]">Cargar inventario</h1>
        <p className="mt-1.5 text-[15px] text-suave">Carga inicial de materiales, existencias y movimientos desde el inventario global y el Kardex.</p>
      </header>
      <ImportarInventarioGlobal plantas={cat.almacenes.map((a) => a.nombre_almacen)} />
    </>
  );
}

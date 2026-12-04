import { pestanas, pestanasAlmacen, puedeAdministrar, puedeGestionarUsuarios, puedeSolicitar, veHistorial } from "@/lib/catalogos";
import { modulosDe, veAlmacen, veOperacion } from "@/lib/modulos";
import { createClient } from "@/lib/supabase/server";
import { BarraNav } from "./BarraNav";
import type { Sesion } from "@/lib/tipos";

/**
 * Barra lateral, armada en el servidor. Hay dos espacios con su propio menú: Operación (Factory: Resumen, Órdenes,
 * Planes…) y Almacén (Factory Warehouse: Dashboard, Inventario, Transacciones…). El cambio entre ellos aparece solo
 * si la empresa y el rol tienen los dos. Los enlaces generales (Historial, Configuración, Usuarios) son comunes.
 */
export async function BarraLateral({ perfil, espacio = "operacion" }: { perfil: Sesion["perfil"]; espacio?: "operacion" | "almacen" }) {
  const modulos = await modulosDe();
  const operacion = veOperacion(perfil.rol, modulos);
  const almacen = veAlmacen(perfil.rol, modulos);
  const enOperacion = espacio === "operacion";

  // Las órdenes abiertas solo se cuentan en Operación (el almacén no usa esa cifra).
  let abiertas = 0;
  if (enOperacion) {
    const { count } = await (await createClient())
      .from("ordenes_mantenimiento")
      .select("id_orden", { count: "exact", head: true })
      .in("estatus_orden", ["pendiente", "asignada", "en_proceso"]);
    abiertas = count ?? 0;
  }

  // Mismas reglas que el menú de cuenta (app/(app)/layout.tsx).
  // En Almacén no se muestran: Historial es de órdenes y Configuración/Usuarios siguen en el menú de la cuenta.
  const generales = !enOperacion ? [] : [
    { href: "/historial", texto: "Historial", ver: veHistorial(perfil.rol) },
    { href: "/configuracion", texto: "Configuración", ver: puedeAdministrar(perfil.rol) },
    { href: "/usuarios", texto: "Usuarios", ver: puedeGestionarUsuarios(perfil.rol) },
  ].filter((e) => e.ver).map(({ href, texto }) => ({ href, texto }));

  const espacios = operacion && almacen
    ? [
        { href: "/resumen", texto: "Operación", letra: "O", activo: enOperacion },
        { href: "/almacen", texto: "Almacén", letra: "A", activo: !enOperacion },
      ]
    : undefined;

  return (
    <BarraNav items={enOperacion ? pestanas(perfil.rol) : pestanasAlmacen()} generales={generales} abiertas={abiertas}
      usuario={perfil.nombre} espacios={espacios}
      accion={enOperacion && puedeSolicitar(perfil.rol) ? { href: "/registro", texto: perfil.rol === "operaciones" ? "Nueva solicitud" : "Registrar falla" } : null} />
  );
}

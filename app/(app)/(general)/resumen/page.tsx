import { redirect } from "next/navigation";
import { datosHome } from "@/lib/home";
import { esUuid } from "@/lib/filtros";
import { HomeResumen } from "@/components/home/HomeResumen";
import { obtenerSesion } from "@/lib/sesion";
import { hallazgosDe } from "@/lib/hallazgosDatos";

export const metadata = { title: "Resumen" };

export default async function Resumen({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; almacen?: string }>;
}) {
  const { tenant, perfil } = await obtenerSesion();
  // Operaciones no tiene Resumen (su espacio es Seguimiento), ni aunque escriba la dirección a mano.
  if (perfil.rol === "operaciones") redirect("/ordenes");
  if (perfil.rol === "almacenista") redirect("/refacciones");
  const { periodo: pv, almacen } = await searchParams;

  // Dashboard general: planta 3D en escritorio, 2D en celular; de toda la empresa o del almacén elegido.
  const [datos, hallazgos] = await Promise.all([
    datosHome({
      periodo: pv, rol: perfil.rol, idUsuario: perfil.id,
      metas: { disponibilidad: tenant.meta_disponibilidad_pct ?? null, mttr: tenant.meta_mttr_horas ?? null, mtbf: tenant.meta_mtbf_horas ?? null },
    }),
    hallazgosDe({ rol: perfil.rol, alcance: "Todas las plantas" }),
  ]);
  return <HomeResumen datos={datos} hallazgos={hallazgos} base="" almacenInicial={esUuid(almacen) ? almacen : null} />;
}

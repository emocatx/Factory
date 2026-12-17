import { obtenerSesion } from "@/lib/sesion";
import { catalogos } from "@/lib/datos";
import { esUuid } from "@/lib/filtros";
import { createClient } from "@/lib/supabase/server";
import { puedeSolicitar } from "@/lib/catalogos";
import { redirect } from "next/navigation";
import { Encabezado } from "@/components/ui";
import { FormRegistro } from "./FormRegistro";

export const metadata = { title: "Registro" };

export default async function Registro({ searchParams }: { searchParams: Promise<{ almacen?: string; equipo?: string }> }) {
  const { perfil } = await obtenerSesion();
  const f = await searchParams;
  if (!puedeSolicitar(perfil.rol)) redirect(`/ordenes`);
  const [cat, { data: abiertas }] = await Promise.all([
    catalogos(),
    (await createClient()).from("ordenes_mantenimiento").select("id_equipo, folio_ticket")
      .in("estatus_orden", ["pendiente", "asignada", "en_proceso"]).not("id_equipo", "is", null),
  ]);
  const detenidos = Object.fromEntries((abiertas ?? []).map((o) => [o.id_equipo as string, o.folio_ticket as string]));
  const operaciones = perfil.rol === "operaciones";
  // Desde el QR del equipo llega ?equipo=: se precargan su planta y el equipo (si ya está detenido, no se precarga).
  const delQr = esUuid(f.equipo) && !detenidos[f.equipo] ? cat.equipos.find((e) => e.id_equipo === f.equipo) : undefined;
  const almacenInicial = delQr ? delQr.id_almacen : esUuid(f.almacen) && cat.almacenes.some((a) => a.id_almacen === f.almacen) ? f.almacen : "";

  return (
    <>
      <Encabezado
        titulo={operaciones ? "Generar solicitud" : "Registro de ingreso"}
        sub="Elige la planta y el equipo. Solo se registran equipos disponibles: al registrar, el equipo queda detenido hasta que se libere su orden."
      />
      <FormRegistro
        operaciones={operaciones}
        usuario={{ nombre: perfil.nombre, correo: perfil.correo }}
        almacenes={cat.almacenes}
        equipos={cat.equipos}
        origenes={cat.origenes}
        modos={cat.modos}
        detenidos={detenidos}
        almacenInicial={almacenInicial}
        equipoInicial={delQr?.id_equipo ?? ""}
      />
    </>
  );
}

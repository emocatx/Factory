import { obtenerSesion } from "@/lib/sesion";
import { catalogos } from "@/lib/datos";
import { esUuid } from "@/lib/filtros";
import { createClient } from "@/lib/supabase/server";
import { puedeSolicitar } from "@/lib/catalogos";
import { redirect } from "next/navigation";
import { Encabezado } from "@/components/ui";
import { FormRegistro } from "./FormRegistro";

export const metadata = { title: "Registro" };

export default async function Registro({ searchParams }: { searchParams: Promise<{ almacen?: string; equipo?: string; sub?: string }> }) {
  const { perfil } = await obtenerSesion();
  const f = await searchParams;
  if (!puedeSolicitar(perfil.rol)) redirect(`/ordenes`);
  const supabase = await createClient();
  const [cat, { data: abiertas }, { data: subs }] = await Promise.all([
    catalogos(),
    supabase.from("ordenes_mantenimiento").select("id_equipo, folio_ticket")
      .in("estatus_orden", ["pendiente", "asignada", "en_proceso"]).not("id_equipo", "is", null),
    // Componentes de los andenes (cortina, gancho, rampa…): se elige a cuál se refiere la falla.
    supabase.from("subequipos").select("id_subequipo, id_equipo, nombre, estado").order("nombre"),
  ]);
  const subequipos = (subs ?? []).map((s) => ({ id: s.id_subequipo as string, id_equipo: s.id_equipo as string, nombre: s.nombre as string, estado: s.estado as string }));
  const detenidos = Object.fromEntries((abiertas ?? []).map((o) => [o.id_equipo as string, o.folio_ticket as string]));
  const operaciones = perfil.rol === "operaciones";
  // Desde el QR del equipo llega ?equipo=: se precargan su planta y el equipo (si ya está detenido, no se precarga).
  const delQr = esUuid(f.equipo) && !detenidos[f.equipo] ? cat.equipos.find((e) => e.id_equipo === f.equipo) : undefined;
  const almacenInicial = delQr ? delQr.id_almacen : esUuid(f.almacen) && cat.almacenes.some((a) => a.id_almacen === f.almacen) ? f.almacen : "";

  return (
    <>
      <Encabezado
        titulo={operaciones ? "Generar solicitud" : "Registro de ingreso"}
        sub="Elige la planta y el equipo, o un área de la planta (oficinas, comedor…). Un equipo registrado queda detenido hasta que se libere su orden; un área no se detiene."
      />
      <FormRegistro
        operaciones={operaciones}
        usuario={{ nombre: perfil.nombre, correo: perfil.correo }}
        almacenes={cat.almacenes}
        equipos={cat.equipos}
        origenes={cat.origenes}
        modos={cat.modos}
        areas={cat.areas}
        detenidos={detenidos}
        almacenInicial={almacenInicial}
        equipoInicial={delQr?.id_equipo ?? ""}
        subequipos={subequipos}
        subequipoInicial={delQr && esUuid(f.sub) && subequipos.some((s) => s.id === f.sub && s.id_equipo === delQr.id_equipo) ? f.sub : ""}
      />
    </>
  );
}

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { esInmueble } from "@/lib/inmueble";
import { obtenerSesion } from "@/lib/sesion";
import { puedePlanear } from "@/lib/catalogos";
import { aplicaHoja, esHojaDeInmueble, ETIQUETA_PERIODO, PERIODOS, type HojaRuta } from "@/lib/hojasRuta";
import { Aviso, Encabezado, Seccion, Vacio } from "@/components/ui";
import { CargarHojas } from "./CargarHojas";

export const metadata = { title: "Hojas de ruta" };

type Fila = Pick<HojaRuta, "id_hoja" | "tipo_equipo" | "categoria" | "patron_nombre" | "periodo" | "version" | "actualizada_en" | "titulo">;

export default async function HojasRuta() {
  const { perfil } = await obtenerSesion();
  const supabase = await createClient();
  const [{ data: hojasData }, { data: equiposData }] = await Promise.all([
    supabase.from("hojas_ruta").select("id_hoja, tipo_equipo, categoria, patron_nombre, periodo, version, actualizada_en, titulo").eq("activa", true).order("tipo_equipo"),
    supabase.from("equipos").select("categoria, nombre_equipo").neq("estatus", "baja").limit(5000),
  ]);
  const hojas = (hojasData ?? []) as Fila[];
  const equipos = (equiposData ?? []) as { categoria: string | null; nombre_equipo: string }[];

  // Una tarjeta por tipo de equipo, con sus periodos.
  const tipos = new Map<string, Fila[]>();
  for (const h of hojas) tipos.set(h.tipo_equipo, [...(tipos.get(h.tipo_equipo) ?? []), h]);
  const sinHoja = new Map<string, number>();
  for (const e of equipos) {
    if (!esInmueble(e.categoria) && !hojas.some((h) => aplicaHoja(h, e))) {
      const c = (e.categoria ?? "sin categoría").trim() || "sin categoría";
      sinHoja.set(c, (sinHoja.get(c) ?? 0) + 1);
    }
  }
  const edita = puedePlanear(perfil.rol);

  return (
    <>
      <Encabezado titulo="Hojas de ruta" sub="Una plantilla por tipo de equipo y periodo; sirve para todos los equipos de ese tipo." />
      {edita && (
        <div className="entrar caja-panel mb-6 p-5">
          <p className="mb-3 text-[14px] text-suave">
            Carga las hojas que vienen con el sistema (solo las que faltan) o reemplaza hojas con un archivo: cada tipo de equipo y periodo del archivo sustituye al que ya está.
          </p>
          <CargarHojas hayHojas={hojas.length > 0} />
        </div>
      )}
      {sinHoja.size > 0 && hojas.length > 0 && (
        <div className="mb-6">
          <Aviso tono="alerta">
            Equipos sin hoja de ruta: {[...sinHoja].map(([c, n]) => `${n} de ${c}`).join(", ")}. Agrega la hoja de ese tipo de equipo para poder imprimirla.
          </Aviso>
        </div>
      )}
      {hojas.length === 0 ? (
        <Vacio titulo="Todavía no hay hojas de ruta">
          {edita ? "Usa «Cargar hojas de CDN2» para empezar." : "El planeador o el administrador las carga."}
        </Vacio>
      ) : (
        <Seccion titulo="Por tipo de equipo" sub="La hoja del periodo mayor ya incluye las tareas de los menores: de cada visita se imprime una sola.">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[...tipos].map(([tipo, lista]) => {
              const nombre = esHojaDeInmueble(lista[0].categoria) ? ["servicio", "servicios"] : ["equipo", "equipos"];
              const n = equipos.filter((e) => aplicaHoja(lista[0], e)).length;
              return (
                <div key={tipo} className="caja-panel p-5">
                  <p className="text-[17px] font-semibold">{tipo}</p>
                  <p className="mt-0.5 text-[13px] text-suave">{n} {nombre[n === 1 ? 0 : 1]} en Factory</p>
                  <ul className="mt-4 space-y-2">
                    {PERIODOS.map((p) => lista.find((h) => h.periodo === p)).filter((h): h is Fila => !!h).map((h) => (
                      <li key={h.id_hoja} className="flex items-center justify-between gap-3">
                        <span className="text-[15px]">{ETIQUETA_PERIODO[h.periodo]}
                          <span className="ml-2 text-[12px] text-suave">v{h.version}</span></span>
                        <Link href={`/hojas-ruta/imprimir?hoja=${h.id_hoja}`} className="enlace text-[14px]">Ver e imprimir</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Seccion>
      )}
    </>
  );
}

import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { esUuid } from "@/lib/filtros";
import { hoyMx } from "@/lib/planes";
import { aplicaHoja, ETIQUETA_PERIODO, ROLES_IMPRIMEN, type HojaRuta } from "@/lib/hojasRuta";
import { Desplegable } from "@/components/Desplegable";
import { FormFiltros } from "@/components/FormFiltros";
import { Encabezado, Vacio } from "@/components/ui";
import { leerSemana } from "@/lib/programa";
import { HojaConFolio } from "./HojaConFolio";
import { ImprimirSemana } from "./ImprimirSemana";

export const metadata = { title: "Imprimir hoja de ruta" };

type Equipo = { id_equipo: string; nombre_equipo: string; sap_id: string | null; serie: string | null; clave_id: string | null; categoria: string | null; fabricante: string | null };

export default async function Imprimir({ searchParams }: { searchParams: Promise<{ hoja?: string; equipo?: string; fecha?: string; semana?: string; almacen?: string; parte?: string; quien?: string }> }) {
  const { perfil } = await obtenerSesion();
  const f = await searchParams;
  const puedeImprimir = (ROLES_IMPRIMEN as readonly string[]).includes(perfil.rol);
  const semana = leerSemana(f.semana);
  if (semana) return <ImprimirSemana semana={semana} f={f} puedeImprimir={puedeImprimir} />;
  const supabase = await createClient();
  const { data: lista } = await supabase.from("hojas_ruta").select("id_hoja, tipo_equipo, categoria, patron_nombre, periodo").eq("activa", true).order("tipo_equipo");
  const hojas = (lista ?? []) as Pick<HojaRuta, "id_hoja" | "tipo_equipo" | "categoria" | "patron_nombre" | "periodo">[];
  const idHoja = esUuid(f.hoja) && hojas.some((h) => h.id_hoja === f.hoja) ? f.hoja : "";
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(f.fecha ?? "") ? f.fecha! : hoyMx();

  let hoja: HojaRuta | null = null;
  let equipos: Equipo[] = [];
  if (idHoja) {
    const [{ data: h }, { data: eq }] = await Promise.all([
      supabase.from("hojas_ruta").select("*").eq("id_hoja", idHoja).maybeSingle(),
      supabase.from("equipos").select("id_equipo, nombre_equipo, sap_id, serie, clave_id, categoria, fabricante").order("nombre_equipo").limit(3000),
    ]);
    hoja = (h as HojaRuta | null) ?? null;
    if (hoja) equipos = ((eq ?? []) as Equipo[]).filter((e) => aplicaHoja(hoja!, e));
  }
  const idEquipo = esUuid(f.equipo) && equipos.some((e) => e.id_equipo === f.equipo) ? f.equipo : "";
  const equipo = equipos.find((e) => e.id_equipo === idEquipo);

  return (
    <>
      <div className="no-imprimir">
        <Encabezado ruta={[{ href: "/hojas-ruta", texto: "Hojas de ruta" }]} titulo="Imprimir hoja de ruta" sub="Elige la hoja y el equipo; los datos del equipo se llenan solos.">
          <FormFiltros className="relative z-30 flex flex-wrap items-center gap-2">
            <Desplegable key={idHoja} id="hr-hoja" name="hoja" etiqueta="Hoja" compacto autoEnviar defaultValue={idHoja}
              opciones={hojas.map((h) => ({ valor: h.id_hoja, etiqueta: `${h.tipo_equipo} · ${ETIQUETA_PERIODO[h.periodo]}` }))} />
            {idHoja && (
              <Desplegable key={`${idHoja}-${idEquipo}`} id="hr-equipo" name="equipo" etiqueta="Equipo" compacto buscar autoEnviar defaultValue={idEquipo}
                opciones={equipos.map((e) => ({ valor: e.id_equipo, etiqueta: e.nombre_equipo }))} />
            )}
            <input type="date" name="fecha" defaultValue={fecha} aria-label="Fecha del servicio" className="campo h-10 rounded-full px-4 text-[14px]" />
            <button className="btn-sec">Aplicar</button>
          </FormFiltros>
        </Encabezado>
      </div>
      {!hoja ? (
        <Vacio titulo="Elige una hoja de ruta">Después elige el equipo al que se le va a imprimir.</Vacio>
      ) : !equipo ? (
        <Vacio titulo="Elige el equipo">
          {equipos.length === 0 ? "No hay equipos en Factory de este tipo todavía." : `Hay ${equipos.length} ${equipos.length === 1 ? "equipo" : "equipos"} de este tipo.`}
        </Vacio>
      ) : (
        <HojaConFolio key={`${hoja.id_hoja}-${equipo.id_equipo}-${fecha}`} hoja={hoja} equipo={equipo} idEquipo={equipo.id_equipo} fecha={fecha} puedeImprimir={puedeImprimir} />
      )}
    </>
  );
}

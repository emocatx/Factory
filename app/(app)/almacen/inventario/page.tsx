import Link from "next/link";
import { Aviso, Segmentado } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { AltaMaterial } from "@/components/almacen/AltaMaterial";
import { TarjetaAccion } from "@/components/almacen/TarjetaAccion";
import { IcEntrada } from "@/components/almacen/Iconos";
import { ImportarRefacciones } from "@/components/refacciones/ImportarRefacciones";
import { TablaExistencias } from "@/components/refacciones/TablaExistencias";
import { TablaMateriales } from "@/components/refacciones/TablaMateriales";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { bodegaDe, existenciasDe, fabricantesDe, materialesDe } from "@/lib/refaccionesDatos";
import { normalizarClave } from "@/lib/refacciones";

export const metadata = { title: "Inventario" };

/** Inventario: existencias por material y catálogo (alta, edición y baja). Carga de existencias y materiales por Excel. */
export default async function Inventario({ searchParams }: { searchParams: Promise<ParamsAlmacen & { nuevo?: string }> }) {
  const { perfil, plantas, almacen, q, f, editable, nombrePlanta } = await contextoAlmacen(searchParams, { requerirPlanta: true });
  const vista = f.vista === "materiales" ? "materiales" : "existencias";
  const [{ materiales }, { bodega }, fabricantes] = await Promise.all([
    materialesDe(), almacen ? bodegaDe(almacen) : Promise.resolve({ bodega: null }),
    vista === "materiales" ? fabricantesDe() : Promise.resolve([] as string[]),
  ]);
  const claves = materiales.map((m) => normalizarClave(m.clave));
  const enlace = (v: string, extra = "") => `?${new URLSearchParams({ vista: v, ...(almacen ? { almacen } : {}), ...(q ? { q } : {}) })}${extra}`;
  const bodegaPropia = bodega ? { id: bodega.id_bodega, nombre: nombrePlanta ?? bodega.nombre } : null;

  const cuerpo = vista === "materiales" ? (
    <>
      {editable && <div id="carga" className="scroll-mt-24"><ImportarRefacciones tipo="materiales" claves={claves} /></div>}
      <TablaMateriales todos={materiales} fabricantes={fabricantes} editable={editable} esAdmin={perfil.rol === "admin"} q={q} abrirNuevo={(await searchParams).nuevo === "1"} editarId={f.editar} />
    </>
  ) : await (async () => {
    const { existencias, falla } = await existenciasDe(almacen);
    return (
      <>
        {editable && <div id="carga" className="scroll-mt-24"><ImportarRefacciones tipo="existencias" bodega={bodegaPropia} claves={claves} /></div>}
        {falla ? <Aviso tono="paro">No se pudieron leer las existencias. Recarga la página.</Aviso>
          : <TablaExistencias todas={existencias} consolidado={!almacen} q={q} planta={nombrePlanta ?? null} />}
      </>
    );
  })();

  return (
    <>
      <EncabezadoAlmacen titulo="Inventario" sub="Existencias, mínimos y disponibilidad por planta." plantas={plantas} almacen={almacen} q={q} vivo />
      {editable && (
        <section aria-label="Acciones de inventario" className="entrar entrar-2 mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <AltaMaterial enMateriales={vista === "materiales"} href={enlace("materiales", "&nuevo=1")} />
          <TarjetaAccion tono="azul" icono={<IcEntrada />} titulo="Carga por Excel" texto="Sube existencias o materiales desde SAP o una hoja." href={`${enlace(vista)}#carga`} />
        </section>
      )}
      <div className="entrar entrar-3 mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmentado etiqueta="Vista" actual={vista} opciones={[{ v: "existencias", t: "Existencias", href: enlace("existencias") }, { v: "materiales", t: "Materiales", href: enlace("materiales") }]} />
        <Link href={`/almacen/etiquetas?${new URLSearchParams({ ...(almacen ? { almacen } : {}), ...(q ? { q } : {}) })}`} className="btn-sec min-h-10">Etiquetas QR</Link>
      </div>
      {cuerpo}
    </>
  );
}

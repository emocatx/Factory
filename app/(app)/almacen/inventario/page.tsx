import { Aviso, Segmentado } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { TarjetaAccion } from "@/components/almacen/TarjetaAccion";
import { IcCaja, IcEntrada, IcLapiz } from "@/components/almacen/Iconos";
import { ImportarRefacciones } from "@/components/refacciones/ImportarRefacciones";
import { TablaExistencias } from "@/components/refacciones/TablaExistencias";
import { TablaMateriales } from "@/components/refacciones/TablaMateriales";
import { coincideBusqueda, contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { bodegaDe, existenciasDe, materialesDe } from "@/lib/refaccionesDatos";
import { cantidad, normalizarClave } from "@/lib/refacciones";

export const metadata = { title: "Inventario" };

/** Inventario: existencias por material y catálogo (alta, edición y baja). Carga de existencias y materiales por Excel. */
export default async function Inventario({ searchParams }: { searchParams: Promise<ParamsAlmacen & { nuevo?: string }> }) {
  const { plantas, almacen, q, f, editable, nombrePlanta } = await contextoAlmacen(searchParams, { requerirPlanta: true });
  const vista = f.vista === "materiales" ? "materiales" : "existencias";
  const [{ materiales }, { bodega }] = await Promise.all([materialesDe(), almacen ? bodegaDe(almacen) : Promise.resolve({ bodega: null })]);
  const coincide = coincideBusqueda(q);
  const claves = materiales.map((m) => normalizarClave(m.clave));
  const enlace = (v: string, extra = "") => `?${new URLSearchParams({ vista: v, ...(almacen ? { almacen } : {}), ...(q ? { q } : {}) })}${extra}`;
  const bodegaPropia = bodega ? { id: bodega.id_bodega, nombre: nombrePlanta ?? bodega.nombre } : null;

  const cuerpo = vista === "materiales" ? (
    <>
      {editable && <div id="carga" className="scroll-mt-24"><ImportarRefacciones tipo="materiales" claves={claves} /></div>}
      <TablaMateriales materiales={materiales.filter(coincide)} editable={editable} hayFiltro={!!q} abrirNuevo={(await searchParams).nuevo === "1"} />
    </>
  ) : await (async () => {
    const { existencias, falla } = await existenciasDe(almacen);
    const lista = existencias.filter(coincide);
    return (
      <>
        {editable && <div id="carga" className="scroll-mt-24"><ImportarRefacciones tipo="existencias" bodega={bodegaPropia} claves={claves} /></div>}
        <p className="mb-3 text-[13px] text-suave">Datos visibles: {cantidad(lista.length)} materiales{nombrePlanta ? ` en ${nombrePlanta}` : " en todas las plantas"}.</p>
        {falla ? <Aviso tono="paro">No se pudieron leer las existencias. Recarga la página.</Aviso>
          : <TablaExistencias filas={lista} consolidado={!almacen} hayFiltro={!!q} />}
      </>
    );
  })();

  return (
    <>
      <EncabezadoAlmacen titulo="Inventario" sub="Existencias, mínimos y disponibilidad por planta." plantas={plantas} almacen={almacen} q={q} />
      {editable && (
        <section aria-label="Acciones de inventario" className="entrar entrar-2 mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <TarjetaAccion tono="ok" icono={<IcCaja />} titulo="Alta de material" texto="Captura un nuevo material en el catálogo." href={enlace("materiales", "&nuevo=1")} />
          <TarjetaAccion tono="azul" icono={<IcLapiz />} titulo="Edición y baja" texto="Actualiza datos, mínimos o retira un material." href={enlace("materiales")} />
          <TarjetaAccion tono="azul" icono={<IcEntrada />} titulo="Carga por Excel" texto="Sube existencias o materiales desde SAP o una hoja." href={`${enlace(vista)}#carga`} />
        </section>
      )}
      <div className="entrar entrar-3 mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmentado etiqueta="Vista" actual={vista} opciones={[{ v: "existencias", t: "Existencias", href: enlace("existencias") }, { v: "materiales", t: "Materiales", href: enlace("materiales") }]} />
      </div>
      {cuerpo}
    </>
  );
}

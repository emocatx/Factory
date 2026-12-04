import { exigirRol } from "@/lib/sesion";
import { catalogos } from "@/lib/datos";
import { esUuid } from "@/lib/filtros";
import { ROLES_ALMACEN, puedeMoverAlmacen } from "@/lib/catalogos";
import { Aviso, Encabezado, Kpi, Segmentado } from "@/components/ui";
import { bodegaDe, destinosDe, existenciasDe, LIMITE_MOVIMIENTOS, materialesDe, movimientosDe } from "@/lib/refaccionesDatos";
import { cantidad, dineroCorto, leerVista, normalizarClave, VISTAS_REFACCIONES, esTipoMovimiento } from "@/lib/refacciones";
import { FiltrosRefacciones } from "@/components/refacciones/FiltrosRefacciones";
import { RegistrarMovimiento } from "@/components/refacciones/RegistrarMovimiento";
import { TablaExistencias } from "@/components/refacciones/TablaExistencias";
import { TablaMovimientos } from "@/components/refacciones/TablaMovimientos";
import { TablaMateriales } from "@/components/refacciones/TablaMateriales";
import { ImportarRefacciones } from "@/components/refacciones/ImportarRefacciones";

export const metadata = { title: "Refacciones" };

const AVISO_MIGRACION = "El almacén de refacciones se activa al aplicar la migración.";

/**
 * Almacén de refacciones: existencias, movimientos y materiales de cada planta. Factory registra entradas, salidas
 * y costos; no sustituye el inventario de SAP. Todo se filtra por la planta elegida (?almacen=); "Todas" es solo
 * consulta consolidada.
 */
export default async function Refacciones({
  searchParams,
}: {
  searchParams: Promise<{ almacen?: string; vista?: string; q?: string; tipo?: string; estado?: string }>;
}) {
  const { perfil, tenant } = await exigirRol(ROLES_ALMACEN);
  const f = await searchParams;
  const vista = leerVista(f.vista);
  const cat = await catalogos({ equipos: false });
  const plantas = cat.almacenes.map((a) => ({ id: a.id_almacen, nombre: a.nombre_almacen }));
  // Con una sola planta visible (p. ej. el almacenista de una planta) se elige sola.
  const almacen = esUuid(f.almacen) && plantas.some((p) => p.id === f.almacen) ? f.almacen : plantas.length === 1 ? plantas[0].id : "";
  const q = (f.q ?? "").trim().slice(0, 80);
  const tipo = esTipoMovimiento(f.tipo) ? f.tipo : "";
  const estado = f.estado === "bajo" ? "bajo" : "";
  const nombrePlanta = plantas.find((p) => p.id === almacen)?.nombre;
  const editable = puedeMoverAlmacen(perfil.rol);

  // Lo que necesita el formulario de movimiento (solo con una planta elegida) y el catálogo, que sirve a varias vistas.
  const [{ bodega, falla: fallaBodega }, { materiales, falla: fallaMat }, destinos] = await Promise.all([
    almacen ? bodegaDe(almacen) : Promise.resolve({ bodega: null, falla: null }),
    materialesDe(),
    almacen && editable ? destinosDe(almacen) : Promise.resolve({ ordenes: [], equipos: [] }),
  ]);
  const migracion = fallaBodega === "migracion" || fallaMat === "migracion";

  const ver = (v: string) => `?${new URLSearchParams({ vista: v, ...(almacen ? { almacen } : {}) })}`;
  const segmentado = <Segmentado etiqueta="Vista" actual={vista} opciones={VISTAS_REFACCIONES.map((x) => ({ v: x.v, t: x.t, href: ver(x.v) }))} />;

  const motivo = !editable ? null
    : !almacen ? "Elige una planta para registrar movimientos."
    : !bodega ? "Esta planta aún no tiene almacén de refacciones."
    : null;
  const encabezado = (
    <Encabezado titulo="Refacciones" sub={`Almacén de refacciones: entradas, salidas y costos${nombrePlanta ? ` de ${nombrePlanta}` : " de todas las plantas"}. El inventario oficial sigue en SAP.`}>
      {segmentado}
      {editable && (
        <RegistrarMovimiento
          bodega={bodega ? { id: bodega.id_bodega, nombre: nombrePlanta ?? bodega.nombre } : null}
          motivo={migracion ? AVISO_MIGRACION : motivo}
          materiales={materiales.filter((m) => m.activo).map((m) => ({ id: m.id_material, clave: m.clave, descripcion: m.descripcion, unidad: m.unidad }))}
          ordenes={destinos.ordenes}
          equipos={destinos.equipos}
        />
      )}
    </Encabezado>
  );

  if (migracion) {
    return (
      <>
        {encabezado}
        <Aviso tono="alerta">{AVISO_MIGRACION}</Aviso>
      </>
    );
  }

  const filtros = <FiltrosRefacciones vista={vista} almacen={almacen} plantas={plantas} q={q} tipo={tipo} estado={estado} />;
  const sinAlmacen = editable && !!almacen && !bodega && !fallaBodega;
  const avisos = (
    <>
      {(fallaBodega === "consulta" || fallaMat === "consulta") && <div className="mb-6"><Aviso tono="paro">No se pudo leer el almacén. Recarga la página; si sigue, avisa al administrador.</Aviso></div>}
      {sinAlmacen && <div className="mb-6"><Aviso tono="alerta">{nombrePlanta} todavía no tiene almacén de refacciones: no se pueden registrar movimientos ni cargar existencias.</Aviso></div>}
      {editable && !almacen && vista !== "materiales" && <p className="mb-6 text-[14px] text-suave">Estás viendo todas las plantas. Elige una planta para registrar movimientos o cargar existencias.</p>}
    </>
  );

  const t = q.toLowerCase();
  const coincide = (m: { clave: string; descripcion: string }) => !t || (m.clave + " " + m.descripcion).toLowerCase().includes(t);

  if (vista === "movimientos") {
    const { movimientos, falla } = await movimientosDe({ almacen, tipo, q });
    if (falla === "migracion") return <>{encabezado}<Aviso tono="alerta">{AVISO_MIGRACION}</Aviso></>;
    return (
      <>
        {encabezado}
        {avisos}
        {filtros}
        {falla === "consulta"
          ? <Aviso tono="paro">No se pudieron leer los movimientos. Recarga la página.</Aviso>
          : <TablaMovimientos filas={movimientos} consolidado={!almacen} zona={tenant.zona_horaria} hayFiltro={!!(q || tipo)} limite={LIMITE_MOVIMIENTOS} />}
      </>
    );
  }

  if (vista === "materiales") {
    const lista = materiales.filter(coincide);
    return (
      <>
        {encabezado}
        {avisos}
        {editable && <ImportarRefacciones tipo="materiales" claves={materiales.map((m) => normalizarClave(m.clave))} />}
        {filtros}
        <TablaMateriales materiales={lista} editable={editable} hayFiltro={!!q} />
      </>
    );
  }

  const { existencias, falla } = await existenciasDe(almacen);
  if (falla === "migracion") return <>{encabezado}<Aviso tono="alerta">{AVISO_MIGRACION}</Aviso></>;
  const bajos = existencias.filter((e) => e.bajo_minimo).length;
  const valor = existencias.reduce((s, e) => s + (e.valor ?? 0), 0);
  const lista = existencias.filter((e) => coincide(e) && (estado !== "bajo" || e.bajo_minimo));
  return (
    <>
      {encabezado}
      {avisos}
      <section aria-label="Resumen del almacén" className="entrar entrar-2 mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Kpi etiqueta="Materiales" valor={cantidad(existencias.length)} pie={almacen ? "En el almacén de esta planta" : "Suma de los almacenes de todas las plantas"} />
        <Kpi etiqueta="Bajo mínimo" valor={cantidad(bajos)}
          insignia={bajos > 0 ? { texto: "Por surtir", tono: "alerta" } : { texto: "Todo en regla", tono: "ok" }}
          pie="Existencia por debajo del mínimo" />
        <Kpi etiqueta="Valor del almacén" valor={dineroCorto(valor)} pie="Existencia por costo unitario (MXN)" />
      </section>
      {editable && <ImportarRefacciones tipo="existencias" bodega={bodega ? { id: bodega.id_bodega, nombre: nombrePlanta ?? bodega.nombre } : null} claves={materiales.map((m) => normalizarClave(m.clave))} />}
      {filtros}
      {falla === "consulta"
        ? <Aviso tono="paro">No se pudieron leer las existencias. Recarga la página.</Aviso>
        : <TablaExistencias filas={lista} consolidado={!almacen} hayFiltro={!!(q || estado)} />}
    </>
  );
}

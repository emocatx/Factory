import { Suspense } from "react";
import { Aviso, Esqueleto } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { AccionesTransaccion, type TipoTarjeta } from "@/components/almacen/AccionesTransaccion";
import { FiltrosRefacciones } from "@/components/refacciones/FiltrosRefacciones";
import { TablaMovimientos } from "@/components/refacciones/TablaMovimientos";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { bodegaDe, destinosDe, existenciasDe, LIMITE_MOVIMIENTOS, materialesDe, movimientosDe } from "@/lib/refaccionesDatos";
import { esTipoMovimiento } from "@/lib/refacciones";
import { esUuid } from "@/lib/filtros";

const TIPOS_TARJETA: TipoTarjeta[] = ["entrada", "salida", "devolucion", "conteo"];

export const metadata = { title: "Transacciones" };

/** Transacciones: entradas, salidas, devoluciones y conteos, con el historial de movimientos de la planta. */
export default async function Transacciones({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { perfil, tenant, plantas, almacen, q, f, editable, nombrePlanta } = await contextoAlmacen(searchParams, { requerirPlanta: true });
  const tipo = esTipoMovimiento(f.tipo) ? f.tipo : "";
  // El historial no detiene las tarjetas de Entrada, Salida y Devolución: llega después, en su propio bloque.
  const [{ bodega }, { materiales }, destinos, { existencias }] = await Promise.all([
    almacen ? bodegaDe(almacen) : Promise.resolve({ bodega: null }),
    materialesDe(),
    almacen && editable ? destinosDe(almacen) : Promise.resolve({ ordenes: [], equipos: [] }),
    // Lo que hay de cada material en esta planta: el formulario lo muestra y avisa si una salida no alcanza.
    almacen && editable ? existenciasDe(almacen) : Promise.resolve({ existencias: [] }),
  ]);
  const hay = new Map(existencias.filter((e) => !bodega || e.id_bodega === bodega.id_bodega).map((e) => [e.id_material, Number(e.existencia)]));
  const motivo = !editable ? "Tu rol solo consulta el almacén."
    : !almacen ? "Elige una planta para registrar movimientos."
    : !bodega ? "Esta planta aún no tiene almacén de refacciones."
    : null;
  // Desde el QR de una refacción (?material=&mov=): abre la ventana con el material y el tipo ya elegidos.
  const mov = TIPOS_TARJETA.find((t) => t === f.mov);
  const inicial = !motivo && mov && esUuid(f.material) && materiales.some((m) => m.id_material === f.material && m.activo)
    ? { tipo: mov, material: f.material } : null;

  return (
    <>
      <EncabezadoAlmacen titulo="Transacciones" sub="Entradas, salidas, devoluciones y conteos de la planta." plantas={plantas} almacen={almacen} q={q} />
      <AccionesTransaccion bodega={bodega ? { id: bodega.id_bodega, nombre: nombrePlanta ?? bodega.nombre } : null} motivo={motivo}
        materiales={materiales.filter((m) => m.activo).map((m) => ({ id: m.id_material, clave: m.clave, descripcion: m.descripcion, unidad: m.unidad, rubro: m.rubro, paraEquipos: m.para_equipos, tipoEquipo: m.tipo_equipo, componente: m.componente, existencia: hay.get(m.id_material) }))}
        ordenes={destinos.ordenes} equipos={destinos.equipos} inicial={inicial} usuario={perfil.nombre} />
      <div className="entrar entrar-3">
        <FiltrosRefacciones vista="movimientos" almacen={almacen} plantas={plantas} q={q} tipo={tipo} estado="" />
        <Suspense key={`${almacen}|${tipo}|${q}`} fallback={<Esqueleto filas={3} />}>
          <Historial almacen={almacen} tipo={tipo} q={q} zona={tenant.zona_horaria} esAdmin={perfil.rol === "admin"} />
        </Suspense>
      </div>
    </>
  );
}

async function Historial({ almacen, tipo, q, zona, esAdmin }: { almacen: string; tipo: string; q: string; zona: string; esAdmin: boolean }) {
  const { movimientos, falla } = await movimientosDe({ almacen, tipo, q });
  return falla ? <Aviso tono="paro">No se pudieron leer los movimientos. Recarga la página.</Aviso>
    : <TablaMovimientos filas={movimientos} consolidado={!almacen} zona={zona} hayFiltro={!!(q || tipo)} limite={LIMITE_MOVIMIENTOS} esAdmin={esAdmin} />;
}

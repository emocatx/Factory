import { Aviso } from "@/components/ui";
import { ResumenAlmacen } from "@/components/home/ResumenAlmacen";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import type { PlantaResumen } from "@/lib/almacenResumen";
import { existenciasDe, movimientosPorPlanta } from "@/lib/refaccionesDatos";

export const metadata = { title: "Resumen de almacén" };

/**
 * Resumen del almacén: la planta 3D con el inventario de cada planta, y encima inventario, valor, alertas, entradas,
 * salidas y lo que más sale. Se calcula todo por planta; el filtro de planta se resuelve en el navegador, igual que
 * en el Resumen de Operación.
 */
export default async function PaginaResumenAlmacen({ searchParams }: { searchParams: Promise<ParamsAlmacen> }) {
  const { tenant, plantas, almacen } = await contextoAlmacen(searchParams);
  const [{ existencias, falla }, mov] = await Promise.all([existenciasDe(""), movimientosPorPlanta(tenant.zona_horaria, 30)]);
  const nombreDe = new Map(existencias.map((e) => [e.id_material, e.descripcion]));

  const armar = (id: string, nombre: string, ids: string[] | null): PlantaResumen => {
    const e = existencias.filter((x) => !ids || ids.includes(x.id_almacen));
    const c = e.filter((x) => x.bajo_minimo);
    const acum = ids ? ids.map((i) => mov.porPlanta.get(i)).filter((a) => !!a) : [...mov.porPlanta.values()];
    const sum = (f: (a: NonNullable<(typeof acum)[number]>) => number) => acum.reduce((s, a) => s + f(a!), 0);
    const materiales = new Map<string, number>();
    for (const a of acum) for (const [m, n] of a!.porMaterial) materiales.set(m, (materiales.get(m) ?? 0) + n);
    return {
      id, nombre, skus: e.length,
      piezas: e.reduce((s, x) => s + Number(x.existencia), 0),
      valor: e.reduce((s, x) => s + Number(x.valor ?? 0), 0),
      valorCrit: c.reduce((s, x) => s + Number(x.valor ?? 0), 0),
      crit: c.length,
      entradas: sum((a) => a.entradas), movsEntradas: sum((a) => a.movsEntradas),
      salidas: sum((a) => a.salidas), movsSalidas: sum((a) => a.movsSalidas), hoy: sum((a) => a.hoy),
      top: [...materiales].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, piezas]) => ({ nombre: nombreDe.get(m) ?? "Material", piezas })),
      // Lo que está en cero primero y luego lo más lejos de su mínimo.
      prioridad: [...c].sort((a, b) => Number(a.existencia) - Number(b.existencia) || Number(b.minimo) - Number(a.minimo)).slice(0, 12)
        .map((x) => ({ id: x.id_bodega + x.id_material, clave: x.clave, descripcion: x.descripcion, existencia: Number(x.existencia), minimo: Number(x.minimo) })),
    };
  };

  const porPlanta = plantas.map((p) => armar(p.id, p.nombre, [p.id]));
  const todas = armar("", "Todas", null);
  return (
    <>
      {falla && <div className="mb-4"><Aviso tono="paro">No se pudo leer el almacén. Recarga la página.</Aviso></div>}
      <ResumenAlmacen plantas={porPlanta} todas={todas} inicial={almacen || null} sinExistencias={existencias.length === 0} />
    </>
  );
}

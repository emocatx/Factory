import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { contextoAlmacen } from "@/lib/almacenPagina";
import { esUuid } from "@/lib/filtros";
import { Aviso, Encabezado, Seccion, Vacio } from "@/components/ui";

export const metadata = { title: "Refacción" };

type Fila = { id_almacen: string; nombre_almacen: string; ubicacion: string | null; existencia: number; minimo: number | null; bajo_minimo: boolean };

const MOVIMIENTOS = [{ mov: "entrada", texto: "Entrada" }, { mov: "salida", texto: "Salida" }, { mov: "devolucion", texto: "Devolución" }, { mov: "conteo", texto: "Conteo" }];

const cifra = (n: number) => new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(Number(n));

/**
 * Destino del QR de la etiqueta de una refacción: el material con su existencia en cada planta que la persona ve y,
 * por planta, Entrada, Salida, Devolución y Conteo a un toque, y Editar material (abren Transacciones con el material ya elegido). La RLS decide qué ve cada
 * quien: un material de otra empresa se ve igual que uno que no existe.
 */
export default async function MaterialPorQr({ params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  if (!esUuid(id)) notFound();
  const { plantas, editable } = await contextoAlmacen(Promise.resolve({}));
  const supabase = await createClient();
  const [{ data: m }, { data: filas }] = await Promise.all([
    supabase.from("materiales").select("id_material, clave, descripcion, unidad, categoria, activo").eq("id_material", id).maybeSingle(),
    supabase.from("v_existencias").select("id_almacen, nombre_almacen, ubicacion, existencia, minimo, bajo_minimo").eq("id_material", id).order("nombre_almacen"),
  ]);
  if (!m) notFound();
  const visibles = new Set(plantas.map((p) => p.id));
  const porPlanta = ((filas ?? []) as Fila[]).filter((f) => visibles.has(f.id_almacen));
  const enlace = (almacen: string, mov: string) => `/almacen/transacciones?${new URLSearchParams({ almacen, material: id, mov })}`;

  return (
    <>
      <Encabezado titulo={m.descripcion} ruta={[{ href: "/almacen/inventario", texto: "Inventario" }]}
        sub={[`Clave ${m.clave}`, m.unidad, m.categoria].filter(Boolean).join(" · ")}>
        {editable && (
          <Link href={`/almacen/inventario?${new URLSearchParams({ vista: "materiales", almacen: porPlanta[0]?.id_almacen ?? plantas[0]?.id ?? "", q: m.clave, editar: id })}`}
            className="btn-sec min-h-11">Editar material</Link>
        )}
        <Link href={`/almacen/etiquetas?material=${id}`} className="btn-sec min-h-11">Etiqueta QR</Link>
      </Encabezado>

      {!m.activo && <div className="mb-5"><Aviso tono="alerta">Este material está desactivado: no admite movimientos.</Aviso></div>}

      <Seccion titulo="Existencia por planta" sub={editable && m.activo ? "Elige la planta donde registras el movimiento." : "Solo consulta."}>
        {porPlanta.length === 0 ? (
          <Vacio titulo="Sin existencia en tus plantas">Este material no está configurado en ninguna planta que puedas ver.</Vacio>
        ) : (
          <ul className="entrar flex flex-col gap-3">
            {porPlanta.map((f) => (
              <li key={f.id_almacen} className="caja-panel flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="min-w-0">
                  <p className="text-[17px] font-semibold">{f.nombre_almacen}</p>
                  <p className="text-[14px] text-suave">{f.ubicacion ? `Ubicación ${f.ubicacion}` : "Sin ubicación"}{f.minimo ? ` · Mínimo ${cifra(f.minimo)}` : ""}</p>
                </div>
                <p className={`cifra ${f.bajo_minimo ? "text-paro" : ""}`}>
                  {cifra(f.existencia)} <span className="text-[15px] font-normal text-suave">{m.unidad}</span>
                </p>
                {editable && m.activo && (
                  <div role="group" aria-label={`Registrar en ${f.nombre_almacen}`} className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                    {MOVIMIENTOS.map((t) => (
                      <Link key={t.mov} href={enlace(f.id_almacen, t.mov)} className="btn-sec min-h-12 px-2 sm:min-w-28">{t.texto}</Link>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Seccion>
    </>
  );
}

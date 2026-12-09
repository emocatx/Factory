import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { esUuid } from "@/lib/filtros";
import { urlMaterial } from "@/lib/qr";
import { Aviso, Vacio } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { Qr } from "@/components/Qr";
import { BotonImprimir } from "@/components/BotonImprimir";

export const metadata = { title: "Etiquetas QR de refacciones" };

/** Etiquetas por hoja: más de esto pesa demasiado para el navegador y para la impresora; se avanza por páginas. */
const POR_HOJA = 120;

type Fila = { id_almacen: string; nombre_almacen: string; id_material: string; clave: string; descripcion: string; unidad: string; ubicacion: string | null };

/**
 * Hoja de etiquetas de refacciones: QR, número de refacción, descripción, unidad, ubicación y planta. Por planta (con la
 * búsqueda de la cabecera para imprimir solo una parte) o de un solo material (?material=). Al escanear se abre el material.
 */
export default async function EtiquetasRefacciones({ searchParams }: { searchParams: Promise<ParamsAlmacen & { pagina?: string }> }) {
  const { plantas, almacen, q, f } = await contextoAlmacen(searchParams);
  const material = esUuid(f.material) ? f.material : "";
  const pagina = Math.max(1, Math.min(1000, Number.parseInt((await searchParams).pagina ?? "1", 10) || 1));
  const visibles = plantas.map((p) => p.id);

  let filas: Fila[] = [];
  let total = 0;
  if ((material || almacen) && visibles.length > 0) {
    const supabase = await createClient();
    let consulta = supabase.from("v_existencias")
      .select("id_almacen, nombre_almacen, id_material, clave, descripcion, unidad, ubicacion", { count: "exact" })
      .eq("material_activo", true).in("id_almacen", almacen ? [almacen] : visibles);
    if (material) consulta = consulta.eq("id_material", material);
    // La búsqueda va como texto literal: se quitan los comodines y las comas que romperían el filtro.
    const t = q.replace(/[%_,()*"\\]/g, " ").trim();
    if (t) consulta = consulta.or(`clave.ilike.%${t}%,descripcion.ilike.%${t}%`);
    const desde = (pagina - 1) * POR_HOJA;
    const { data, count } = await consulta.order("ubicacion", { nullsFirst: false }).order("clave").order("id_material")
      .range(desde, desde + POR_HOJA - 1);
    filas = (data ?? []) as Fila[];
    total = count ?? 0;
  }
  const paginas = Math.ceil(total / POR_HOJA);
  const otra = (n: number) => `?${new URLSearchParams({ ...(almacen ? { almacen } : {}), ...(q ? { q } : {}), ...(material ? { material } : {}), pagina: String(n) })}`;

  return (
    <>
      <div className="no-imprimir">
        <EncabezadoAlmacen titulo="Etiquetas QR" plantas={plantas} almacen={almacen} q={q}
          sub="Una etiqueta por refacción y planta. Al escanearla se abre el material para registrar entrada o salida." />

        {filas.length > 0 && (
          <div className="entrar mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] text-suave">
              {total === filas.length ? `${total} etiquetas` : `${filas.length} de ${total} etiquetas · hoja ${pagina} de ${paginas}`}
            </p>
            <div className="flex flex-wrap gap-2">
              {pagina > 1 && <Link href={otra(pagina - 1)} className="btn-sec min-h-11">Hoja anterior</Link>}
              {pagina < paginas && <Link href={otra(pagina + 1)} className="btn-sec min-h-11">Hoja siguiente</Link>}
              <BotonImprimir />
            </div>
          </div>
        )}
        {filas.length > 0 && (
          <div className="mb-5">
            <Aviso tono="alerta">Imprime en papel adhesivo o vinil. Van ordenadas por ubicación para pegarlas recorriendo el almacén.</Aviso>
          </div>
        )}
        {!material && !almacen && <Vacio titulo="Elige una planta">Se muestran las etiquetas de sus refacciones; con la búsqueda imprimes solo una parte.</Vacio>}
        {(material || almacen) && filas.length === 0 && <Vacio titulo="Sin refacciones">No hay materiales activos con esos filtros.</Vacio>}
      </div>

      {filas.length > 0 && (
        <div className="hoja-etiquetas grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filas.map((e) => (
            <article key={`${e.id_almacen}-${e.id_material}`} className="etiqueta-qr caja-panel flex items-center gap-4 p-4">
              <Qr texto={urlMaterial(e.id_material)} titulo={`QR de ${e.clave}`} className="h-28 w-28 shrink-0 rounded-[10px]" />
              <div className="min-w-0">
                <p className="font-mono text-[17px] font-semibold leading-tight tracking-wide">{e.clave}</p>
                <p className="mt-1 line-clamp-2 text-[14px] font-medium leading-snug">{e.descripcion}</p>
                <p className="mt-1 text-[13px]">Unidad <span className="font-semibold">{e.unidad}</span></p>
                <p className="text-[13px]">Ubicación <span className="font-mono font-semibold">{e.ubicacion || "—"}</span></p>
                <p className="mt-1 text-[12px] text-suave">{e.nombre_almacen}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

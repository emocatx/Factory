import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { todasLasPaginas } from "@/lib/datos";
import { contextoAlmacen, type ParamsAlmacen } from "@/lib/almacenPagina";
import { esUuid } from "@/lib/filtros";
import { urlMaterial } from "@/lib/qr";
import { Aviso, Vacio } from "@/components/ui";
import { EncabezadoAlmacen } from "@/components/almacen/EncabezadoAlmacen";
import { Qr } from "@/components/Qr";
import { ImprimirEtiquetas } from "@/components/ImprimirEtiquetas";
import type { DatosEtiqueta } from "@/lib/zpl";
import { EtiquetaClic } from "@/components/EtiquetaClic";

export const metadata = { title: "Etiquetas QR de refacciones" };

/** Etiquetas por hoja (16 por página impresa): más pesa demasiado en datos móviles; se avanza por hojas. */
const POR_HOJA = 48;

type Fila = { id_almacen: string; nombre_almacen: string; id_material: string; clave: string; descripcion: string; unidad: string; ubicacion: string | null; existencia: number | null };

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
      .select("id_almacen, nombre_almacen, id_material, clave, descripcion, unidad, ubicacion, existencia", { count: "exact" })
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
  // Sin planta elegida, o sin etiquetas con estos filtros: las plantas que sí tienen refacciones, para elegir de un toque.
  const conMaterial = !material && filas.length === 0 ? await plantasConMaterial(visibles) : [];
  const paginas = Math.ceil(total / POR_HOJA);
  const otra = (n: number) => `?${new URLSearchParams({ ...(almacen ? { almacen } : {}), ...(q ? { q } : {}), ...(material ? { material } : {}), pagina: String(n) })}`;

  return (
    <>
      <div className="no-imprimir">
        <EncabezadoAlmacen titulo="Etiquetas QR" plantas={plantas} almacen={almacen} q={q}
          sub="Una etiqueta por refacción y planta. Al escanearla se elige qué hacer con la refacción: entrada, salida, devolución o editarla." />

        {filas.length > 0 && (
          <div className="entrar mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] text-suave">
              {total === filas.length ? `${total} etiquetas` : `${filas.length} de ${total} etiquetas · hoja ${pagina} de ${paginas}`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {pagina > 1 && <Link href={otra(pagina - 1)} className="btn-sec min-h-11">Hoja anterior</Link>}
              {pagina < paginas && <Link href={otra(pagina + 1)} className="btn-sec min-h-11">Hoja siguiente</Link>}
              <ImprimirEtiquetas cuantas={filas.length} porOmision="76x25" etiquetas={filas.map(datosEtiqueta)} />
            </div>
          </div>
        )}
        {filas.length > 0 && (
          <div className="mb-5">
            <Aviso tono="alerta">Van ordenadas por ubicación para pegarlas recorriendo el almacén. Hoja carta: papel adhesivo o vinil. Térmica (Zebra): sale una por etiqueta; en la ventana de impresión elige la Zebra y márgenes «Ninguno» (el navegador lo recuerda).</Aviso>
          </div>
        )}
        {!material && !almacen && conMaterial.length === 0 && <Vacio titulo="Sin refacciones">Ninguna de tus plantas tiene materiales cargados.</Vacio>}
        {(material || almacen) && filas.length === 0 && (
          <div className="mb-5"><Vacio titulo="Sin refacciones">{q ? `Ningún material activo coincide con «${q}» en esta planta.` : "Esta planta no tiene materiales activos."}</Vacio></div>
        )}
        {conMaterial.length > 0 && (
          <section aria-labelledby="plantas-etiquetas" className="entrar">
            <h2 id="plantas-etiquetas" className="mb-3 text-[17px] font-semibold">Plantas con refacciones</h2>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {conMaterial.map((p) => (
                <li key={p.id}>
                  <Link href={`?${new URLSearchParams({ almacen: p.id, ...(q ? { q } : {}) })}`}
                    className="caja-panel flex min-h-16 items-center justify-between gap-4 p-5 transition-colors hover:bg-panel-2">
                    <span className="text-[17px] font-semibold">{plantas.find((x) => x.id === p.id)?.nombre ?? "Planta"}</span>
                    <span className="text-[15px] text-suave tabular-nums">{p.cuantas.toLocaleString("es-MX")} etiquetas ›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {filas.length > 0 && (
        <div className="hoja-etiquetas grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filas.map((e) => (
            // En pantalla, tocar una etiqueta abre la ventana para imprimir solo esa (copias y formato).
            <EtiquetaClic key={`${e.id_almacen}-${e.id_material}`} titulo={`Etiqueta ${e.clave}`} href={`/almacen/m/${e.id_material}`} porOmision="76x25" datos={datosEtiqueta(e)}
              existencia={{ cantidad: Number(e.existencia ?? 0), unidad: e.unidad }}>
              <Qr texto={urlMaterial(e.id_material)} titulo={`QR de ${e.clave}`} className="h-28 w-28 shrink-0 rounded-[10px]" />
              <div className="min-w-0">
                <p className="etq-titulo font-mono text-[17px] font-semibold leading-tight tracking-wide">{e.clave}</p>
                <p className="etq-texto mt-1 line-clamp-2 text-[14px] font-medium leading-snug">{e.descripcion}</p>
                <p className="mt-1 text-[13px]">Unidad <span className="font-semibold">{e.unidad}</span></p>
                <p className="etq-fuerte text-[13px]">Ubicación <span className="font-mono font-semibold">{e.ubicacion || "—"}</span></p>
                <p className="etq-chico mt-1 text-[12px] text-suave">{e.nombre_almacen}</p>
              </div>
            </EtiquetaClic>
          ))}
        </div>
      )}
    </>
  );
}

/** Lo que lleva la etiqueta, para imprimirla directo en la Zebra. */
const datosEtiqueta = (e: Fila): DatosEtiqueta => ({
  url: urlMaterial(e.id_material), titulo: e.clave,
  lineas: [
    { texto: e.descripcion, max: 2 },
    { texto: `Unidad ${e.unidad}` },
    { texto: `Ubicación ${e.ubicacion || "—"}`, tam: "fuerte" },
    { texto: e.nombre_almacen, tam: "chico" },
  ],
});

/** Cuántas etiquetas (materiales activos) tiene cada planta visible; solo las que tienen alguna, de más a menos. */
async function plantasConMaterial(visibles: string[]) {
  if (visibles.length === 0) return [];
  const supabase = await createClient();
  const { data } = await todasLasPaginas<{ id_almacen: string }>((d, h) => supabase.from("v_existencias").select("id_almacen")
    .eq("material_activo", true).in("id_almacen", visibles).order("id_almacen").order("id_material").range(d, h));
  const cuenta = new Map<string, number>();
  for (const r of data) cuenta.set(r.id_almacen, (cuenta.get(r.id_almacen) ?? 0) + 1);
  return [...cuenta].map(([id, cuantas]) => ({ id, cuantas })).sort((a, b) => b.cuantas - a.cuantas);
}

import { createClient } from "@/lib/supabase/server";
import { esCodigoEquipo, pngQr, svgQr, urlEquipo } from "@/lib/qr";

/**
 * Descarga del QR de un equipo para el rótulo o la placa. Solo con sesión y si la RLS deja ver el equipo.
 *  · formato: svg (vector, para grabado láser o impresión de cualquier tamaño) o png.
 *  · fondo: blanco (por omisión) o transparente (módulos negros sin fondo, para ponerlo sobre cualquier material).
 *  · px: lado del PNG, de 300 a 4000 (por omisión 2000).
 */
export async function GET(req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const codigo = (await params).codigo.toUpperCase();
  if (!esCodigoEquipo(codigo)) return new Response("No encontrado", { status: 404 });
  const { data } = await (await createClient()).from("equipos").select("sap_id, nombre_equipo").eq("codigo_qr", codigo).maybeSingle();
  if (!data) return new Response("No encontrado", { status: 404 });

  const q = new URL(req.url).searchParams;
  const png = q.get("formato") === "png";
  const transparente = q.get("fondo") === "transparente";
  const px = Math.min(4000, Math.max(300, Math.round(Number(q.get("px"))) || 2000));
  const nombre = `qr-${codigo}${transparente ? "-sin-fondo" : ""}`;
  const cabeceras = { "cache-control": "private, no-store" };

  if (!png) {
    return new Response(svgQr(urlEquipo(codigo), transparente), {
      headers: { ...cabeceras, "content-type": "image/svg+xml; charset=utf-8", "content-disposition": `attachment; filename="${nombre}.svg"` },
    });
  }
  const buffer = await pngQr(urlEquipo(codigo), px, transparente);
  return new Response(new Uint8Array(buffer), {
    headers: { ...cabeceras, "content-type": "image/png", "content-disposition": `attachment; filename="${nombre}.png"` },
  });
}

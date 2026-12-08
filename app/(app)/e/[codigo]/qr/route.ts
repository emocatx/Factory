import { createClient } from "@/lib/supabase/server";
import { esCodigoEquipo, svgQr, urlEquipo } from "@/lib/qr";

/** Descarga del QR de un equipo en SVG (para el rótulo o la placa). Solo con sesión y si la RLS deja ver el equipo. */
export async function GET(_: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const codigo = (await params).codigo.toUpperCase();
  if (!esCodigoEquipo(codigo)) return new Response("No encontrado", { status: 404 });
  const { data } = await (await createClient()).from("equipos").select("sap_id, nombre_equipo").eq("codigo_qr", codigo).maybeSingle();
  if (!data) return new Response("No encontrado", { status: 404 });
  return new Response(svgQr(urlEquipo(codigo)), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "content-disposition": `attachment; filename="qr-${codigo}.svg"`,
      "cache-control": "private, no-store",
    },
  });
}

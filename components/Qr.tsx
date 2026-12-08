import { dibujoQr } from "@/lib/qr";

/** QR de una dirección. Siempre negro sobre blanco (también en modo oscuro), como lo piden los lectores. */
export function Qr({ texto, titulo, className = "" }: { texto: string; titulo: string; className?: string }) {
  const { lado, ruta } = dibujoQr(texto);
  return (
    <svg viewBox={`0 0 ${lado} ${lado}`} role="img" aria-label={titulo} shapeRendering="crispEdges" className={className}>
      <rect width={lado} height={lado} fill="white" />
      <path d={ruta} fill="black" />
    </svg>
  );
}

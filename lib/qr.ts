import QRCode from "qrcode";

/**
 * QR de los equipos y de las refacciones. La dirección base es un solo ajuste (NEXT_PUBLIC_SITE_URL): si el dominio cambia se imprimen
 * de nuevo las etiquetas con la nueva y el código de cada equipo no cambia. El QR no se guarda: se dibuja al vuelo.
 */
const BASE_POR_OMISION = "https://factory-zeta-red.vercel.app";

export const urlBase = () => (process.env.NEXT_PUBLIC_SITE_URL || BASE_POR_OMISION).replace(/\/+$/, "");
export const urlEquipo = (codigo: string) => `${urlBase()}/e/${codigo}`;

/** Los códigos son de 8 caracteres sin 0/O ni 1/I/L (ver la migración equipos_codigo_qr). */
export const esCodigoEquipo = (v: unknown): v is string => typeof v === "string" && /^[A-HJKMNP-Z2-9]{8}$/.test(v);

const MARGEN = 2; // módulos de zona en blanco alrededor, el mínimo que piden los lectores

/** Dibujo del QR como un solo trazo (corrección de errores alta, para etiquetas rayadas o sucias). */
export function dibujoQr(texto: string): { lado: number; ruta: string } {
  const { modules } = QRCode.create(texto, { errorCorrectionLevel: "H" });
  const n = modules.size;
  let ruta = "";
  // Cada tramo horizontal de módulos negros va en un solo rectángulo: la hoja de etiquetas pesa la tercera parte.
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!modules.get(y, x)) continue;
      let largo = 1;
      while (x + largo < n && modules.get(y, x + largo)) largo++;
      ruta += `M${x + MARGEN} ${y + MARGEN}h${largo}v1h-${largo}z`;
      x += largo - 1;
    }
  }
  return { lado: n + MARGEN * 2, ruta };
}

/**
 * SVG completo para descargar. Siempre módulos negros (un QR invertido no lo leen todos los lectores); con fondo
 * blanco o, para placas y rótulos, sin fondo (transparente): sobre un material oscuro hay que ponerle un fondo claro.
 */
export function svgQr(texto: string, transparente = false): string {
  const { lado, ruta } = dibujoQr(texto);
  const fondo = transparente ? "" : `<rect width="${lado}" height="${lado}" fill="white"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges">${fondo}<path d="${ruta}" fill="black"/></svg>`;
}

/** PNG del QR: módulos negros, con fondo blanco o transparente; `px` es el lado en píxeles. */
export function pngQr(texto: string, px: number, transparente: boolean): Promise<Buffer> {
  return QRCode.toBuffer(texto, {
    errorCorrectionLevel: "H", type: "png", width: px, margin: MARGEN,
    color: { dark: "#000000ff", light: transparente ? "#00000000" : "#ffffffff" },
  });
}

/** QR de una refacción: abre el material en Almacén con sus existencias y los botones de entrada y salida. */
export const urlMaterial = (idMaterial: string) => `${urlBase()}/almacen/m/${idMaterial}`;

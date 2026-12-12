/**
 * Etiqueta QR en ZPL (el lenguaje de las impresoras Zebra), para mandarla directo con Zebra Browser Print sin pasar por
 * el cuadro de impresión del navegador. Funciones puras: el tamaño sale de la medida del rollo (mm) y la resolución
 * de la impresora (203 o 300 dpi); el QR y los textos se acomodan a esa medida.
 */
export type DatosEtiqueta = {
  /** Dirección que lleva el QR. */
  url: string;
  /** Renglón principal (clave del material, nombre del equipo…). */
  titulo: string;
  lineas: { texto: string; tam?: "chico" | "normal" | "fuerte"; max?: number }[];
};
export type MedidaRollo = { ancho: number; alto: number; dpi: number };

/** Capacidad en bytes de un QR con corrección de errores Q, por versión (1 a 10). */
const CAPACIDAD_Q = [11, 20, 32, 46, 62, 84, 106, 122, 154, 178];
/** Alto de letra en mm para una etiqueta de 1 in de alto; crece con la etiqueta. */
const LETRA = { titulo: 4.2, normal: 2.9, fuerte: 3.5, chico: 2.3 } as const;

const limpio = (t: string) => t.replace(/[\^~\\]/g, " ").replace(/\s+/g, " ").trim();

/** ZPL de una etiqueta (con sus copias). */
export function zplEtiqueta(d: DatosEtiqueta, m: MedidaRollo, copias = 1): string {
  const mm = (v: number) => Math.round((v * m.dpi) / 25.4);
  const k = Math.min(2.2, Math.max(1, m.alto / 25.4));
  const ancho = mm(m.ancho), alto = mm(m.alto);
  const mx = mm(3.5 * k), my = mm(2 * k);

  // QR: el lado que cabe en el alto, con el módulo entero más grande posible (mínimo 2 puntos).
  const bytes = new TextEncoder().encode(d.url).length;
  const version = Math.min(10, CAPACIDAD_Q.findIndex((c) => c >= bytes) + 1 || 10);
  const modulos = 17 + 4 * version;
  const mag = Math.max(2, Math.floor((alto - 2 * my) / modulos));
  const lado = modulos * mag;
  const qrY = Math.max(0, Math.round((alto - lado) / 2));

  const x = mx + lado + mm(2.5 * k);
  const w = Math.max(40, ancho - x - mm(2 * k));

  // Renglones: se reserva el alto máximo de cada uno y, si no caben, todas las letras se achican por igual.
  const renglones = [
    { texto: d.titulo, h: LETRA.titulo * k, n: 1 },
    ...d.lineas.map((l) => ({ texto: l.texto, h: LETRA[l.tam ?? "normal"] * k, n: l.max ?? 1 })),
  ];
  const hueco = 0.4 * k;
  const total = renglones.reduce((s, r) => s + r.h * 1.15 * r.n + hueco, 0);
  const disponible = m.alto - (2 * my * 25.4) / m.dpi;
  const f = Math.min(1, disponible / total);

  let y = my;
  const textos = renglones.map((r) => {
    const h = Math.max(mm(1.6), mm(r.h * f));
    const bloque = `^FO${x},${y}^A0N,${h},${h}^FB${w},${r.n},0,L,0^FD${limpio(r.texto)}^FS`;
    y += Math.round(h * 1.15 * r.n + mm(hueco * f));
    return bloque;
  });

  return [
    "^XA^CI28", `^PW${ancho}`, `^LL${alto}`, "^LH0,0",
    `^FO${mx},${qrY}^BQN,2,${mag}^FDQA,${d.url}^FS`,
    ...textos,
    `^PQ${Math.max(1, Math.min(500, Math.floor(copias)))}`, "^XZ",
  ].join("");
}

/** Varias etiquetas distintas en un solo envío. */
export const zplEtiquetas = (lista: DatosEtiqueta[], m: MedidaRollo) => lista.map((d) => zplEtiqueta(d, m)).join("\n");

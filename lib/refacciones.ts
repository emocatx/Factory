/**
 * Almacén de refacciones: tipos, etiquetas y formato (sin acceso a datos: lo usan también los componentes del
 * navegador; las consultas están en lib/refaccionesDatos.ts). El cliente de Supabase del proyecto no está
 * tipado, por eso los tipos de las tablas viven aquí.
 */

export type VistaRefacciones = "existencias" | "movimientos" | "materiales";
export const VISTAS_REFACCIONES: { v: VistaRefacciones; t: string }[] = [
  { v: "existencias", t: "Existencias" },
  { v: "movimientos", t: "Movimientos" },
  { v: "materiales", t: "Materiales" },
];
export const leerVista = (v: string | undefined): VistaRefacciones =>
  VISTAS_REFACCIONES.find((x) => x.v === v)?.v ?? "existencias";

export type TipoMovimiento = "inicial" | "entrada" | "salida" | "ajuste" | "devolucion";

/** Etiqueta, tono del chip y signo esperado de la cantidad de cada tipo de movimiento. */
export const TIPOS_MOVIMIENTO: { valor: TipoMovimiento; etiqueta: string; clase: string; ayuda: string }[] = [
  { valor: "entrada", etiqueta: "Entrada", clase: "bg-ok-suave text-ok-texto", ayuda: "Llega material al almacén" },
  { valor: "salida", etiqueta: "Salida", clase: "bg-paro-suave text-paro-texto", ayuda: "Sale material a una orden, equipo o consumo" },
  { valor: "devolucion", etiqueta: "Devolución", clase: "bg-info-suave text-info-texto", ayuda: "Regresa material que no se usó" },
  { valor: "ajuste", etiqueta: "Ajuste", clase: "bg-alerta-suave text-alerta-texto", ayuda: "Corrige la existencia (conteo físico); admite negativos" },
  { valor: "inicial", etiqueta: "Existencia inicial", clase: "bg-panel-2 text-suave", ayuda: "Carga de arranque" },
];
export const esTipoMovimiento = (v: unknown): v is TipoMovimiento => TIPOS_MOVIMIENTO.some((t) => t.valor === v);
export const etiquetaTipo = (t: string) => TIPOS_MOVIMIENTO.find((x) => x.valor === t)?.etiqueta ?? t;
/** Los que el usuario registra a mano (la existencia inicial llega por la carga de Excel). */
export const TIPOS_REGISTRABLES = TIPOS_MOVIMIENTO.filter((t) => t.valor !== "inicial");

/** Rubro del material (columna `rubro`): manda en la salida y en el gasto por rubro. `equipo` es la refacción que se carga a un equipo. */
export const RUBROS = [
  { valor: "equipo", etiqueta: "Refacción de equipo", detalle: "Se carga a un equipo: montacargas, rampa, andén…" },
  { valor: "epp", etiqueta: "Equipo de protección personal", detalle: "Guantes, lentes, casco, chalecos" },
  { valor: "limpieza", etiqueta: "Insumos de limpieza", detalle: "Detergentes, trapos, escobas, bolsas" },
  { valor: "inmueble", etiqueta: "Mantenimiento de inmueble", detalle: "Pintura, plomería, electricidad del edificio" },
  { valor: "oficina", etiqueta: "Oficina y papelería", detalle: "Papel, tintas, útiles" },
] as const;
export const esRubro = (v: unknown) => RUBROS.some((r) => r.valor === v);

/** A dónde va una salida que no es de un equipo ni de una orden (columna `destino` de los movimientos): el rubro del material, o "general" (taller). */
export const DESTINOS_SALIDA = [
  ...RUBROS.filter((r) => r.valor !== "equipo"),
  { valor: "general", etiqueta: "Uso general de la planta", detalle: "Taller y consumibles que no son de un equipo" },
] as const;
export type DestinoSalida = (typeof DESTINOS_SALIDA)[number]["valor"];
export const esDestinoSalida = (v: unknown): v is DestinoSalida => DESTINOS_SALIDA.some((d) => d.valor === v);
export const etiquetaDestino = (v: string) => DESTINOS_SALIDA.find((d) => d.valor === v)?.etiqueta ?? v;

export interface Bodega { id_bodega: string; id_almacen: string; nombre: string; activo: boolean }

export interface Material {
  id_material: string;
  clave: string;
  descripcion: string;
  unidad: string;
  costo_unitario: number | null;
  minimo: number | null;
  maximo: number | null;
  categoria: string | null;
  ubicacion: string | null;
  activo: boolean;
  /** Clase de gasto (`RUBROS`); sin clasificar = null. */
  rubro: string | null;
  /** Fabricante al que aplica la refacción: la salida ofrece solo sus equipos. */
  para_equipos: string | null;
  /** Tipo de equipo (clave de categoría, p. ej. "anden") al que aplica; la salida ofrece solo equipos de ese tipo. */
  tipo_equipo: string | null;
  /** Parte del equipo a la que va (rampa niveladora, gancho de retención…): reparte el gasto dentro del equipo. */
  componente: string | null;
}

/** Fila de la vista v_existencias: un material en una bodega (planta). */
export interface Existencia {
  id_bodega: string;
  id_almacen: string;
  nombre_almacen: string;
  id_material: string;
  clave: string;
  descripcion: string;
  unidad: string;
  categoria: string | null;
  ubicacion: string | null;
  existencia: number;
  minimo: number | null;
  maximo: number | null;
  costo_unitario: number | null;
  valor: number | null;
  bajo_minimo: boolean;
}

export interface Movimiento {
  id: string;
  id_bodega: string;
  id_material: string;
  tipo: TipoMovimiento;
  cantidad: number;
  costo_unitario: number | null;
  id_orden: string | null;
  id_equipo: string | null;
  referencia: string | null;
  nota: string | null;
  usuario_id: string | null;
  fecha: string;
  /** Cuándo se anuló (el movimiento queda en el historial, marcado) y el motivo. */
  anulado_en: string | null;
  motivo_anulacion: string | null;
  /** Si es la anulación de otro movimiento, el id del original. */
  id_anula: string | null;
}

/** Movimiento con los nombres ya resueltos para mostrarlo. */
export interface MovimientoVista extends Movimiento {
  clave: string;
  descripcion: string;
  unidad: string;
  planta: string;
  persona: string | null;
  folio_orden: string | null;
  equipo: string | null;
}

// ── Formato ───────────────────────────────────────────────────────────────────────────────────────

const NUM = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 });
const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Cantidad con hasta 3 decimales; el cero se escribe "0" y el faltante "—". */
export function cantidad(n: number | null | undefined) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return NUM.format(Number(n));
}
/** Cantidad con su signo explícito (+5, −3), para movimientos. */
export function cantidadConSigno(n: number) {
  if (!Number.isFinite(n)) return "—";
  return n > 0 ? `+${NUM.format(n)}` : NUM.format(n);
}
export function dinero(n: number | null | undefined) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return MXN.format(Number(n));
}
/** Dinero sin centavos para totales grandes (valor del almacén). */
export function dineroCorto(n: number | null | undefined) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(Number(n));
}

/** Número tolerante de Excel o captura: "1,250.50", "$ 1 250,5", "12 pzas". Vacío → null; no numérico → NaN. */
export function leerNumero(v: string | number | null | undefined): number | null {
  if (typeof v === "number") return v;
  let t = String(v ?? "").trim().replace(/[$\s]/g, "").replace(/[A-Za-z]+\.?$/, "");
  if (!t) return null;
  // "1.250,50" (coma decimal) o "1,250.50" (punto decimal)
  if (t.includes(",") && t.includes(".")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (t.includes(",")) t = /,\d{1,2}$/.test(t) ? t.replace(",", ".") : t.replace(/,/g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** Límites de captura (los mismos que valida el servidor). */
export const LIMITES = {
  cantidad: 1_000_000,
  costo: 10_000_000,
  clave: 40,
  descripcion: 200,
  unidad: 12,
  texto: 80,
  referencia: 80,
  nota: 500,
  filas: 5000,
} as const;

/** Clave de material para cruzar con el catálogo: sin espacios de más y en mayúsculas (la base compara igual). */
export const normalizarClave = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/** Respuesta de las acciones del servidor al navegador. */
export type ResultadoRefacciones = {
  ok: boolean; mensaje: string; detalle?: string[];
  /** Movimiento registrado: existencia que queda en la planta, para confirmarlo en pantalla. */
  existencia?: number;
};

/**
 * Lo que devuelve simular_importar_existencias (la base corre la carga y la deshace): cuántos materiales
 * cambian, cuántos no, cuáles claves no existen en el catálogo y la existencia antes y después de cada uno.
 */
export interface SimulacionExistencias {
  nuevos?: number;
  cambian?: number;
  sin_cambio?: number;
  no_encontrados?: string[];
  filas?: { clave: string; descripcion?: string; antes: number | null; despues: number }[];
}

/** Dinero compacto para gráficas y cifras que comparan: "$350 mil", "$1.2 M". */
export function dineroCompacto(n: number | null | undefined) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  const v = Number(n), signo = v < 0 ? "−" : "", a = Math.abs(v);
  if (a >= 1_000_000) return `${signo}$${(a / 1_000_000).toLocaleString("es-MX", { maximumFractionDigits: 1 })} M`;
  if (a >= 1_000) return `${signo}$${Math.round(a / 1_000).toLocaleString("es-MX")} mil`;
  return `${signo}$${Math.round(a).toLocaleString("es-MX")}`;
}

/** Hojas de ruta del mantenimiento preventivo: una plantilla por tipo de equipo y periodo (ver migración 20261224000001). */

import { esInmueble } from "./inmueble";
import type { Rol } from "./tipos";

export const PERIODOS = ["1M", "2M", "3M", "6M", "12M"] as const;
export type Periodo = (typeof PERIODOS)[number];
export const ETIQUETA_PERIODO: Record<Periodo, string> = {
  "1M": "Mensual (1M)", "2M": "Bimestral (2M)", "3M": "Trimestral (3M)", "6M": "Semestral (6M)", "12M": "Anual (12M)",
};
export const esPeriodo = (v: unknown): v is Periodo => typeof v === "string" && (PERIODOS as readonly string[]).includes(v);

export type Actividad = { n: string; actividad: string; tipo: string | null };
export type Sistema = { n: string; titulo: string; actividades: Actividad[] };
/** `codigo`: número de material de SAP; la herramienta no lleva. `marca`: solo para equipos de ese fabricante (vacío = todos). */
export type Material = { n: string; descripcion: string; cant: string; unidad: string; codigo?: string; marca?: string };
export type ContenidoHoja = {
  leyenda: [string, string][];
  tipos: [string, string][];
  epp: string[];
  materiales: Material[];
  sistemas: Sistema[];
};
export type HojaRuta = {
  id_hoja: string; tipo_equipo: string; categoria: string; patron_nombre: string | null; periodo: Periodo;
  titulo: string; imagen: string | null; contenido: ContenidoHoja; version: number; actualizada_en: string;
};
export type HojaEntrada = {
  tipo_equipo: string; categoria: string; patron_nombre: string | null; periodo: string; titulo: string;
  imagen: string | null; contenido: unknown;
};

/** Lineamientos de seguridad: los mismos en todas las hojas. */
export const LINEAMIENTOS = [
  "Se prohíbe cualquier operación de mantenimiento, lubricación o reparación cuando las máquinas estén funcionando y/o bajo tensión eléctrica.",
  "Solo en casos esporádicos, el operador cualificado puede realizar controles de funcionamiento u operaciones de ajuste de máquinas en movimiento o bajo tensión eléctrica.",
  "En caso de existir duda de las actividades, consultar puntos del manual o instructivos de trabajo instalados en el área de trabajo.",
];

export const folioTexto = (n: number) => `HRMP-${String(n).padStart(6, "0")}`;

/** Quién reserva folios e imprime (lo mismo valida la base). */
export const ROLES_IMPRIMEN = ["admin", "planeador", "supervisor", "coordinador"] as const satisfies readonly Rol[];
/** Folios que se reservan en una sola llamada; la semana se manda por partes. */
export const MAX_FOLIOS = 20;

/** Categoría de la hoja que sirve a varias categorías de inmueble. */
const HOJA_INMUEBLE = "inmueble";
/** Si la hoja es de trabajos de inmueble (servicios del plan que no son equipos). */
export const esHojaDeInmueble = (categoria: string) => categoria === HOJA_INMUEBLE || esInmueble(categoria);

/**
 * Las hojas se separan más fino que el plan: el plan junta minisplits, cassettes y condensadores en «climatizacion».
 * Aquí, cada categoría de hoja con la del plan y, si hace falta, cómo se reconoce por el nombre del equipo.
 */
const EN_EL_PLAN: Record<string, { categoria: string | string[]; nombre?: RegExp }> = {
  cassette: { categoria: "climatizacion", nombre: /cass?ett?e/i },
  minisplit: { categoria: "climatizacion", nombre: /mini ?split/i },
  condensador: { categoria: "climatizacion", nombre: /condensador/i },
  louvers: { categoria: "louver" },
  "bomba-carcamo": { categoria: "carcamo" },
  // Paredes de oficinas, baños, áreas, exteriores y muros: una sola hoja. Las juntas y grietas del piso llevan la suya.
  [HOJA_INMUEBLE]: {
    categoria: ["oficina", "area", "exterior", "limpieza", "comedor", "taller", "bano", "vestidor", "estructura"],
    nombre: /^(?!.*juntas y grietas)/i,
  },
};
function mismaCategoria(hoja: string, e: { categoria: string | null; nombre_equipo: string }) {
  const c = (e.categoria ?? "").trim().toLowerCase();
  const plan = EN_EL_PLAN[hoja];
  return c === hoja || (!!plan && [plan.categoria].flat().includes(c) && (!plan.nombre || plan.nombre.test(e.nombre_equipo)));
}

/** El patrón se guarda con la sintaxis de Postgres (\y = límite de palabra); aquí se pasa a JavaScript. */
export function aplicaHoja(h: Pick<HojaRuta, "categoria" | "patron_nombre">, e: { categoria: string | null; nombre_equipo: string }) {
  if (!mismaCategoria(h.categoria, e)) return false;
  if (!h.patron_nombre) return true;
  try { return new RegExp(h.patron_nombre.replace(/\\y/g, "\\b"), "i").test(e.nombre_equipo); } catch { return false; }
}

/**
 * Materiales que se imprimen para un equipo: los de todos y los de su fabricante («EP» también empata con «EP EQUIPMENT»).
 * Sin fabricante capturado salen todos, con su marca entre paréntesis. La numeración queda corrida.
 */
export function materialesPara(materiales: Material[], fabricante: string | null | undefined): Material[] {
  const fab = (fabricante ?? "").trim().toLowerCase();
  let i = 0;
  return materiales
    .filter((m) => !m.marca || !fab || fab.split(/[^a-z0-9]+/).includes(m.marca.toLowerCase()))
    .map((m) => ({ ...m, n: m.n.startsWith("H") ? m.n : String(++i).padStart(2, "0"), descripcion: m.marca && !fab ? `${m.descripcion} (solo ${m.marca})` : m.descripcion }));
}

/** Periodo de la hoja que corresponde a la frecuencia del plan (en días); null si no hay hojas de esa frecuencia. */
export function periodoDeDias(dias: number | null): Periodo | null {
  const p = PERIODOS.find((x) => dias !== null && Math.abs(dias - parseInt(x) * 30.4) <= 6);
  return p ?? null;
}

/**
 * Servicios de una semana que llevan hoja: todos los de equipos (si falta su hoja se avisa) y, de los trabajos de
 * inmueble, solo los que tienen una hoja de su tipo, como la revisión de racks.
 */
export const llevanHoja = <S extends { categoria: string | null; nombre_equipo: string }>(hojas: Pick<HojaRuta, "categoria" | "patron_nombre">[], servicios: S[]) =>
  servicios.filter((s) => !esInmueble(s.categoria) || hojas.some((h) => aplicaHoja(h, s)));

type ServicioConHoja = { id_equipo: string; nombre_equipo: string; categoria: string | null; cada_dias: number | null };
/**
 * Qué hoja le toca a cada equipo. Con varios servicios en la misma semana sale una sola: la del periodo mayor, que ya
 * incluye las tareas de los menores. Lo que no tiene hoja de su tipo y periodo se devuelve aparte, sin sustituirlo.
 */
export function hojasDeServicios<H extends Pick<HojaRuta, "categoria" | "patron_nombre" | "periodo">, S extends ServicioConHoja>(hojas: H[], servicios: S[]) {
  const mayor = new Map<string, S>();
  for (const s of servicios) {
    const otro = mayor.get(s.id_equipo);
    if (!otro || (s.cada_dias ?? 0) > (otro.cada_dias ?? 0)) mayor.set(s.id_equipo, s);
  }
  const impresiones: { hoja: H; servicio: S }[] = [], sinHoja: S[] = [];
  for (const servicio of mayor.values()) {
    const periodo = periodoDeDias(servicio.cada_dias);
    const hoja = periodo && hojas.find((h) => h.periodo === periodo && aplicaHoja(h, servicio));
    if (hoja) impresiones.push({ hoja, servicio }); else sinHoja.push(servicio);
  }
  return { impresiones, sinHoja };
}

/** Semana ISO de una fecha AAAA-MM-DD. */
export function semanaIso(iso: string) {
  const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const d = new Date(t);
  const dia = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dia + 3);
  const primero = Date.UTC(d.getUTCFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - primero) / 86_400_000 - 3 + ((new Date(primero).getUTCDay() + 6) % 7)) / 7);
}
/** Días para ejecutar el servicio desde su fecha de inicio extrema (la programada), según la tabla de Mantto de CDN2. */
export const DIAS_PARA_EJECUTAR: Record<Periodo, number> = { "1M": 7, "2M": 7, "3M": 10, "6M": 15, "12M": 30 };
/** Último día para ejecutar el servicio. */
export const venceEl = (iso: string, periodo: Periodo) =>
  new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + DIAS_PARA_EJECUTAR[periodo])).toISOString().slice(0, 10);
const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
/** Fecha como se escribe en Mantto: 20JUN27. */
export const diaMx = (iso: string) => `${iso.slice(8, 10)}${MESES[+iso.slice(5, 7) - 1]}${iso.slice(2, 4)}`;

const texto = (v: unknown, max: number) => typeof v === "string" && v.length <= max;

/** Valida el contenido de una hoja que llega de un archivo; devuelve el contenido limpio o el motivo del rechazo. */
export function validarContenido(x: unknown): { ok: true; contenido: ContenidoHoja } | { ok: false; error: string } {
  const c = x as Partial<ContenidoHoja> | null;
  if (!c || typeof c !== "object") return { ok: false, error: "Falta el contenido de la hoja." };
  const pares = (v: unknown, max: number): [string, string][] | null =>
    Array.isArray(v) && v.length <= max && v.every((p) => Array.isArray(p) && p.length === 2 && texto(p[0], 4) && texto(p[1], 80))
      ? (v as [string, string][]) : null;
  const leyenda = pares(c.leyenda ?? [], 8), tipos = pares(c.tipos ?? [], 12);
  if (!leyenda || !tipos) return { ok: false, error: "La leyenda o los tipos de actividad no tienen el formato correcto." };
  const epp = c.epp ?? [];
  if (!Array.isArray(epp) || epp.length > 10 || !epp.every((t) => texto(t, 80))) return { ok: false, error: "El equipo de protección no tiene el formato correcto." };
  const mats = c.materiales ?? [];
  if (!Array.isArray(mats) || mats.length > 60 || !mats.every((m) => m && texto(m.n, 6) && texto(m.descripcion, 160) && texto(m.cant, 12) && texto(m.unidad, 20) && (m.codigo === undefined || texto(m.codigo, 20)) && (m.marca === undefined || texto(m.marca, 30))))
    return { ok: false, error: "Los materiales no tienen el formato correcto." };
  const sis = c.sistemas;
  if (!Array.isArray(sis) || sis.length === 0 || sis.length > 30) return { ok: false, error: "La hoja debe traer entre 1 y 30 sistemas." };
  for (const s of sis) {
    if (!s || !texto(s.n, 4) || !texto(s.titulo, 100) || !Array.isArray(s.actividades) || s.actividades.length > 80)
      return { ok: false, error: "Un sistema de la hoja no tiene el formato correcto." };
    for (const a of s.actividades) {
      if (!a || !texto(a.n, 8) || typeof a.actividad !== "string" || a.actividad.length === 0 || a.actividad.length > 400 || !(a.tipo === null || texto(a.tipo, 2)))
        return { ok: false, error: `La actividad ${a?.n ?? ""} no tiene el formato correcto.` };
    }
  }
  return { ok: true, contenido: { leyenda: leyenda, tipos, epp: epp as string[], materiales: mats as Material[], sistemas: sis as Sistema[] } };
}

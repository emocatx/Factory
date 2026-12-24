/** Hojas de ruta del mantenimiento preventivo: una plantilla por tipo de equipo y periodo (ver migración 20261224000001). */

export const PERIODOS = ["2M", "3M", "6M", "12M"] as const;
export type Periodo = (typeof PERIODOS)[number];
export const ETIQUETA_PERIODO: Record<Periodo, string> = {
  "2M": "Bimestral (2M)", "3M": "Trimestral (3M)", "6M": "Semestral (6M)", "12M": "Anual (12M)",
};
export const esPeriodo = (v: unknown): v is Periodo => typeof v === "string" && (PERIODOS as readonly string[]).includes(v);

export type Actividad = { n: string; actividad: string; tipo: string | null };
export type Sistema = { n: string; titulo: string; actividades: Actividad[] };
export type Material = { n: string; descripcion: string; cant: string; unidad: string };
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

/** El patrón se guarda con la sintaxis de Postgres (\y = límite de palabra); aquí se pasa a JavaScript. */
export function aplicaHoja(h: Pick<HojaRuta, "categoria" | "patron_nombre">, e: { categoria: string | null; nombre_equipo: string }) {
  if ((e.categoria ?? "").trim().toLowerCase() !== h.categoria) return false;
  if (!h.patron_nombre) return true;
  try { return new RegExp(h.patron_nombre.replace(/\\y/g, "\\b"), "i").test(e.nombre_equipo); } catch { return false; }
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
export const finDeMes = (iso: string) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)).toISOString().slice(0, 10);
export const diaMx = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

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
  if (!Array.isArray(mats) || mats.length > 60 || !mats.every((m) => m && texto(m.n, 6) && texto(m.descripcion, 160) && texto(m.cant, 12) && texto(m.unidad, 20)))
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

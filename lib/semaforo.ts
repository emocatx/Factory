/**
 * Veredicto de un indicador contra su meta: Bien, Atención o Mal.
 * Una sola regla para el Resumen y para Indicadores, para que no digan cosas distintas.
 *  - Disponibilidad: Bien si llega a la meta; Atención hasta 3 puntos abajo; Mal más abajo.
 *  - MTTR (menos es mejor): Bien dentro de la meta; Atención hasta 1.5 veces la meta; Mal más.
 *  - MTBF (más es mejor): Bien si llega a la meta; Atención desde 75 % de la meta; Mal menos.
 */
export type Estado = "bien" | "atencion" | "mal";
export type Veredicto = {
  estado: Estado | null;
  /** Palabra corta para el chip: Bien, Atención, Mal; vacía si no hay meta o dato. */
  palabra: string;
  /** Frase con la distancia a la meta, lista para mostrar. */
  detalle: string;
  /** Tono de los colores de la interfaz. */
  tono: "ok" | "alerta" | "paro" | "neutro";
};

export type Clase = "disponibilidad" | "mttr" | "mtbf";

const PALABRA: Record<Estado, string> = { bien: "Bien", atencion: "Atención", mal: "Mal" };
const TONO: Record<Estado, Veredicto["tono"]> = { bien: "ok", atencion: "alerta", mal: "paro" };
const n1 = (v: number) => new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(v);

export function evaluar(clase: Clase, valor: number | null | undefined, meta: number | null | undefined): Veredicto {
  if (valor == null) return { estado: null, palabra: "", detalle: "Sin datos en el periodo", tono: "neutro" };
  if (meta == null || meta <= 0) return { estado: null, palabra: "", detalle: "Sin meta: defínela en Configuración", tono: "neutro" };

  let estado: Estado;
  let detalle: string;
  if (clase === "disponibilidad") {
    const falta = meta - valor;
    estado = falta <= 0 ? "bien" : falta <= 3 ? "atencion" : "mal";
    detalle = falta <= 0 ? `Cumple la meta de ${n1(meta)} %` : `${n1(falta)} puntos abajo de la meta (${n1(meta)} %)`;
  } else if (clase === "mttr") {
    const veces = valor / meta;
    estado = veces <= 1 ? "bien" : veces <= 1.5 ? "atencion" : "mal";
    detalle = veces <= 1 ? `Dentro de la meta (${n1(meta)} h)` : `${n1(valor)} h contra la meta de ${n1(meta)} h`;
  } else {
    const frac = valor / meta;
    estado = frac >= 1 ? "bien" : frac >= 0.75 ? "atencion" : "mal";
    detalle = frac >= 1 ? `Cumple la meta de ${n1(meta)} h` : `${n1(frac * 100)} % de la meta (${n1(meta)} h)`;
  }
  return { estado, palabra: PALABRA[estado], detalle, tono: TONO[estado] };
}

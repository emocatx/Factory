/**
 * Etapas de compra de una orden correctiva, en el orden del proceso. Es un selector libre (no hay secuencia obligatoria;
 * se pueden saltar etapas). Con la refacción entregada se procede a reparar.
 */
export const ETAPAS_COMPRA = [
  { valor: "cotizacion", etiqueta: "Cotización" },
  { valor: "solped_proceso", etiqueta: "En proceso de SolPed" },
  { valor: "solped_colocada", etiqueta: "SolPed colocada" },
  { valor: "oc_proceso", etiqueta: "En proceso de OC" },
  { valor: "oc_colocada", etiqueta: "OC colocada" },
  { valor: "entrega_proceso", etiqueta: "En proceso de entrega" },
  { valor: "entregada", etiqueta: "Entregada" },
] as const;

export type EtapaCompra = (typeof ETAPAS_COMPRA)[number]["valor"];

export const etiquetaEtapa = (e: string | null | undefined) => ETAPAS_COMPRA.find((x) => x.valor === e)?.etiqueta ?? null;

/** Etapas que piden el número de SolPed y las que piden el de orden de compra (lo mismo que valida la base). */
export const PIDE_SOLPED: string[] = ["solped_colocada"];
export const PIDE_OC: string[] = ["oc_colocada", "entrega_proceso", "entregada"];
export const MONTO_SOLPED_MANUAL = 150000;

/** Línea corta del estado de la compra, para listas: "OC 4500123 · entrega 15 dic". */
export function resumenCompra(o: { etapa_compra: string | null; solped_numero: string | null; oc_numero: string | null }) {
  const partes: string[] = [];
  if (o.oc_numero) partes.push(`OC ${o.oc_numero}`);
  else if (o.solped_numero) partes.push(`SolPed ${o.solped_numero}`);
  return partes.join(" · ");
}

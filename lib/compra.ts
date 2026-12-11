/** Etapas de compra de una orden correctiva: un selector libre (no hay secuencia obligatoria; se pueden saltar etapas). */
export const ETAPAS_COMPRA = [
  { valor: "solped", etiqueta: "SolPed" },
  { valor: "lib_coordinacion", etiqueta: "Liberación coordinación" },
  { valor: "lib_gerente", etiqueta: "Liberación gerente" },
  { valor: "lib_direccion", etiqueta: "Liberación dirección" },
  { valor: "lib_solped_manual", etiqueta: "Liberación SolPed manual (presidencia)" },
  { valor: "oc_emitida", etiqueta: "Orden de compra emitida" },
  { valor: "entregado", etiqueta: "Entregado" },
] as const;

export type EtapaCompra = (typeof ETAPAS_COMPRA)[number]["valor"];

export const etiquetaEtapa = (e: string | null | undefined) => ETAPAS_COMPRA.find((x) => x.valor === e)?.etiqueta ?? null;

/** Etapas que piden el número de SolPed y las que piden el de orden de compra (lo mismo que valida la base). */
export const PIDE_SOLPED: string[] = ["solped", "lib_coordinacion", "lib_gerente", "lib_direccion", "lib_solped_manual"];
export const PIDE_OC: string[] = ["oc_emitida", "entregado"];
export const MONTO_SOLPED_MANUAL = 150000;

/** Línea corta del estado de la compra, para listas: "OC 4500123 · entrega 15 dic". */
export function resumenCompra(o: { etapa_compra: string | null; solped_numero: string | null; oc_numero: string | null }) {
  const partes: string[] = [];
  if (o.oc_numero) partes.push(`OC ${o.oc_numero}`);
  else if (o.solped_numero) partes.push(`SolPed ${o.solped_numero}`);
  return partes.join(" · ");
}

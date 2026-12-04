import { libroXlsx } from "./xlsx";
import type { Columna } from "./tabla";

/**
 * Columnas de las cargas por Excel del almacén. Los alias toleran acentos, mayúsculas y los títulos de los
 * reportes de SAP: MM60 (lista de materiales: "Material", "Texto breve de material") y MB52 (stocks por
 * almacén: "Libre utilización").
 */
const CLAVE_SAP = ["material", "numero de material", "no material", "codigo", "codigo de material", "sku"];

export const COLUMNAS_MATERIALES: Columna[] = [
  { clave: "clave", etiqueta: "Clave", requerida: true, alias: CLAVE_SAP, ejemplo: "10004582" },
  { clave: "descripcion", etiqueta: "Descripción", requerida: true, alias: ["texto breve de material", "texto breve", "denominacion", "nombre"], ejemplo: "Balata delantera montacargas" },
  { clave: "unidad", etiqueta: "Unidad", alias: ["um", "umb", "unidad de medida", "unidad de medida base"], ejemplo: "PZA" },
  { clave: "costo_unitario", etiqueta: "Costo", alias: ["costo unitario", "precio", "precio unitario", "precio medio", "precio estandar", "valor unitario"], ejemplo: "385.50" },
  { clave: "minimo", etiqueta: "Mínimo", alias: ["stock minimo", "punto de pedido", "min"], ejemplo: "4" },
  { clave: "maximo", etiqueta: "Máximo", alias: ["stock maximo", "max"], ejemplo: "12" },
  { clave: "categoria", etiqueta: "Categoría", alias: ["grupo de articulos", "grupo de material", "tipo de material", "familia"], ejemplo: "Frenos" },
  { clave: "ubicacion", etiqueta: "Ubicación", alias: ["ubicacion en almacen", "ubicacion en bodega", "pasillo", "anaquel"], ejemplo: "A-03-2" },
];

export const COLUMNAS_EXISTENCIAS: Columna[] = [
  { clave: "clave", etiqueta: "Clave", requerida: true, alias: CLAVE_SAP, ejemplo: "10004582" },
  { clave: "cantidad", etiqueta: "Cantidad", requerida: true, alias: ["libre utilizacion", "stock libre", "existencia", "stock", "stock valorado libre utilizacion"], ejemplo: "8" },
];

const INSTRUCCIONES_MATERIALES = [
  ["Qué es", "Catálogo de materiales de refacciones. Una fila por material."],
  ["Clave", "Obligatoria y única: el número de material de SAP. Si ya existe, la fila actualiza ese material."],
  ["Descripción", "Obligatoria. El texto breve del material."],
  ["Unidad", "PZA, LT, KG, JGO… Si va vacía se usa PZA."],
  ["Costo", "Costo unitario en pesos (MXN). Sin símbolo de moneda."],
  ["Mínimo / Máximo", "Para la alerta de bajo mínimo. El máximo no puede ser menor que el mínimo."],
  ["Categoría / Ubicación", "Opcionales: familia del material y lugar en el almacén."],
  ["Desde SAP", "Sirve el reporte MM60: se reconocen \"Material\" y \"Texto breve de material\"."],
];

const INSTRUCCIONES_EXISTENCIAS = [
  ["Qué es", "Existencia contada o tomada de SAP para una planta. Una fila por material."],
  ["Clave", "Obligatoria: debe existir antes en Materiales."],
  ["Cantidad", "Obligatoria: la existencia que debe quedar (cero se vale). Factory registra la diferencia como ajuste."],
  ["Desde SAP", "Sirve el reporte MB52 del almacén: se reconocen \"Material\" y \"Libre utilización\"."],
  ["Antes de confirmar", "Factory simula la carga y muestra qué existencias quedarían; no guarda hasta que confirmes."],
];

function libro(nombreHoja: string, columnas: Columna[], ejemplo: string[], instrucciones: string[][]) {
  return libroXlsx([
    { nombre: nombreHoja, fijarEncabezado: true, anchos: columnas.map((c) => (c.clave === "descripcion" ? 38 : 16)), filas: [columnas.map((c) => c.etiqueta), ejemplo] },
    { nombre: "Instrucciones", fijarEncabezado: false, anchos: [24, 90], filas: instrucciones },
  ]);
}

export const plantillaMaterialesXlsx = () =>
  libro("Materiales", COLUMNAS_MATERIALES, COLUMNAS_MATERIALES.map((c) => c.ejemplo ?? ""), INSTRUCCIONES_MATERIALES);
export const plantillaExistenciasXlsx = () =>
  libro("Existencias", COLUMNAS_EXISTENCIAS, COLUMNAS_EXISTENCIAS.map((c) => c.ejemplo ?? ""), INSTRUCCIONES_EXISTENCIAS);

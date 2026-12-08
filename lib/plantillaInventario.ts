import { libroXlsx } from "./xlsx";

/**
 * Plantilla de Factory para cargar el inventario de un almacén. Un solo libro:
 * - Inventario: una fila por planta y material (lo mínimo es planta, clave, descripción y existencia).
 * - Movimientos (opcional): el historial de entradas y salidas.
 * - Plantas: los nombres exactos que acepta el sistema (la columna Planta es una lista desplegable).
 * - Instrucciones: qué lleva cada columna, con un ejemplo.
 */
export const ENCABEZADOS_INVENTARIO = ["Planta", "Clave", "Descripción", "Unidad", "Categoría", "Costo", "Existencia", "Mínimo", "Máximo", "Ubicación", "Clasificación"];
export const ENCABEZADOS_MOVIMIENTOS = ["Planta", "Clave", "Tipo", "Cantidad", "Fecha", "Referencia", "Persona"];

export function plantillaInventarioXlsx(plantas: string[]): Blob {
  const nombres = plantas.length ? plantas : ["Escribe aquí el nombre de tu planta"];
  const ultima = nombres.length + 1;
  return libroXlsx([
    {
      nombre: "Inventario", fijarEncabezado: true, filas: [ENCABEZADOS_INVENTARIO],
      anchos: [16, 16, 40, 10, 18, 12, 12, 10, 10, 14, 14], listas: [{ columna: 0, rango: `Plantas!$A$2:$A$${ultima}` }],
    },
    { nombre: "Movimientos", fijarEncabezado: true, filas: [ENCABEZADOS_MOVIMIENTOS], anchos: [16, 16, 10, 12, 14, 16, 22] },
    { nombre: "Plantas", fijarEncabezado: true, filas: [["Planta"], ...nombres.map((n) => [n])], anchos: [30] },
    {
      nombre: "Instrucciones", fijarEncabezado: false, anchos: [22, 100],
      filas: [
        ["Cómo se usa", "Llena la hoja Inventario (una fila por planta y material), guarda el archivo y súbelo en Almacén › Cargar inventario. Antes de guardar, Factory simula la carga y te muestra qué entraría."],
        ["Lo mínimo", "Planta, Clave, Descripción y Existencia. Todo lo demás es opcional."],
        ["Planta", "Elígela de la lista (hoja Plantas). Debe existir en Factory."],
        ["Clave", "Código del material, único por planta. Un mismo material en varias plantas lleva la misma clave en cada una; así no se duplica."],
        ["Descripción", "Nombre del material. Si la clave ya existe, se conserva la que ya está capturada."],
        ["Unidad", "pza, kg, l, m, cj… Si va vacía se usa pza."],
        ["Categoría", "Familia del material (por ejemplo Equipos Móviles, Inmuebles, Limpieza, EPP)."],
        ["Costo", "Costo unitario en pesos, solo el número (por ejemplo 385.50)."],
        ["Existencia", "Cuántas piezas hay hoy en esa planta. Cero se vale."],
        ["Mínimo / Máximo", "Del material en esa planta. Con el mínimo se calculan las alertas de bajo mínimo. El máximo no puede ser menor que el mínimo."],
        ["Ubicación", "Dónde está en esa planta (por ejemplo A-03-2)."],
        ["Clasificación", "A, B o C. Si va vacía se usa C."],
        ["Movimientos (opcional)", "Solo si tienes historial. Tipo: Entrada o Salida. Cantidad: positiva. Fecha: dd/mm/aaaa. Referencia: folio o factura. Persona: quién recibió o a quién se entregó. Si no hay historial, déjala vacía: se carga solo la existencia de hoy."],
        ["Una sola vez por planta", "La carga inicial solo entra en plantas sin movimientos registrados, así no se duplica nada. Después los movimientos se registran en la app."],
        ["Ejemplo", "Planta: CDN 1 · Clave: 10004582 · Descripción: Balata delantera montacargas · Unidad: pza · Categoría: Equipos Móviles · Costo: 385.50 · Existencia: 8 · Mínimo: 4 · Máximo: 12 · Ubicación: A-03-2 · Clasificación: B"],
      ],
    },
  ]);
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** Lee el libro de la plantilla: hoja Inventario y, si la trae con datos, hoja Movimientos. null si no es la plantilla. */
export async function leerPlantillaInventario(archivo: File): Promise<{ inv: string[][]; mov: string[][] | null } | null> {
  if (!/\.xlsx$/i.test(archivo.name)) return null;
  const { readSheet } = await import("read-excel-file/browser");
  const aTexto = (datos: unknown[][]) => datos.map((r) => r.map((c) => {
    if (c == null) return "";
    if (c instanceof Date) return `${c.getUTCFullYear()}-${p2(c.getUTCMonth() + 1)}-${p2(c.getUTCDate())}`;
    return String(c);
  }));
  let inv: string[][];
  try { inv = aTexto(await readSheet(archivo, "Inventario")); } catch { return null; }
  let mov: string[][] | null = null;
  try { mov = aTexto(await readSheet(archivo, "Movimientos")); } catch { mov = null; }
  return { inv, mov };
}

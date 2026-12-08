/**
 * Prepara la carga del inventario global desde los dos archivos del almacén (en el navegador, sin ir a la base):
 * Global_Inventoryx (una fila por planta y material, con la existencia actual) y Kardex (entradas y salidas).
 * Solo se toman las plantas que existen en el sistema; las demás se cuentan y se ignoran.
 */
import { partirTexto } from "./tabla";

export type FilaGlobal = {
  planta: string; clave: string; descripcion: string; unidad: string; categoria: string | null;
  costo: number | null; moneda: string; minimo: number | null; maximo: number | null;
  ubicacion: string | null; clasificacion: string; existencia: number | null;
};
export type MovimientoKardex = {
  planta: string; clave: string; tipo: "entrada" | "salida"; cantidad: number; fecha: string;
  referencia: string | null; persona: string | null;
};
export type CargaGlobal = { filas: FilaGlobal[]; movimientos: MovimientoKardex[]; fechaInicial: string | null };
export type ResumenCarga = {
  porPlanta: { planta: string; filas: number; movimientos: number }[];
  ignoradas: Record<string, number>;
  avisos: string[];
  /** Filas con el máximo por debajo del mínimo (el máximo se descarta al cargar). */
  maxBajos: { planta: string; clave: string; minimo: number; maximo: number }[];
  /** Materiales con Kardex: los que su movimiento suma igual que la existencia del inventario y los que no. */
  cuadre: { cuadran: number; noCuadran: number; sinKardex: number; ejemplos: { planta: string; clave: string; existencia: number; kardex: number }[] };
};

/** Nombre de planta sin espacios y en mayúsculas ("CDN 1" y "cdn1" son la misma). */
export const clavePlanta = (v: string) => v.replace(/\s+/g, "").toUpperCase();

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Índices de las columnas por nombre (sin importar mayúsculas, acentos ni símbolos). null si falta alguna requerida. */
function columnas(encabezado: string[], requeridas: string[], opcionales: string[]): Record<string, number> | null {
  const h = encabezado.map(norm);
  const r: Record<string, number> = {};
  for (const c of [...requeridas, ...opcionales]) {
    const i = h.indexOf(norm(c));
    if (i < 0 && requeridas.includes(c)) return null;
    r[c] = i;
  }
  return r;
}

const CATEGORIAS: [RegExp, string][] = [
  [/^equipos moviles$/i, "Equipos Móviles"],
  [/^servicios cr.ticos$/i, "Servicios Críticos"],
  [/^inmuebles$/i, "Inmuebles"],
  [/^limpieza$/i, "Limpieza"],
  [/^dorsal$/i, "Dorsal"],
  [/^epp$/i, "EPP"],
];
/** Las categorías vienen con el acento perdido ("Cr�ticos"): se devuelven a su nombre correcto. */
function categoria(v: string): string | null {
  const t = v.replace(/\s+/g, " ").trim();
  if (!t) return null;
  const n = t.normalize("NFD").replace(/[̀-ͯ]/g, "");
  return CATEGORIAS.find(([re]) => re.test(n))?.[1] ?? t;
}

const UNIDADES: Record<string, string> = { PZA: "pza", PZ: "pza", PIEZA: "pza", M: "m", METROS: "m", MT: "m", KG: "kg", L: "l", LITRO: "l", LITROS: "l", CJ: "cj", CAJA: "cj" };
const unidad = (v: string) => { const t = v.trim().toUpperCase(); return t ? (UNIDADES[t] ?? t.toLowerCase().slice(0, 20)) : "pza"; };

/** "$1,466.00 - MX" → 1466 en MXN. Vacío → null. */
function costo(v: string): { valor: number | null; moneda: string } {
  const t = v.trim();
  if (!t) return { valor: null, moneda: "MXN" };
  const m = t.match(/^\$?\s*([\d,]*\.?\d+)\s*(?:-\s*([A-Za-z]{2,3}))?/);
  if (!m) return { valor: Number.NaN, moneda: "MXN" };
  const n = Number(m[1].replace(/,/g, ""));
  const suf = (m[2] ?? "MX").toUpperCase();
  return { valor: n, moneda: suf === "MX" ? "MXN" : suf === "US" ? "USD" : suf.length === 3 ? suf : "MXN" };
}

function numero(v: string): number | null {
  const t = v.trim().replace(/,/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** dd/mm/aaaa → aaaa-mm-dd (null si no es una fecha real). */
function fechaIso(v: string): string | null {
  const t = v.trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const m = iso ? [t, iso[3], iso[2], iso[1]] : t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  if (d.getUTCFullYear() !== +m[3] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[1]) return null;
  return d.toISOString().slice(0, 10);
}

export type ResultadoArmado = { ok: true; carga: CargaGlobal; resumen: ResumenCarga } | { ok: false; mensaje: string };

/** Lee el texto de los dos CSV y arma la carga para las plantas dadas (sus nombres en el sistema). */
export function armarCarga(textoGlobal: string, textoKardex: string, plantasDelSistema: string[]): ResultadoArmado {
  return armarCargaTablas(partirTexto(textoGlobal), partirTexto(textoKardex), plantasDelSistema);
}

/** Igual, pero con las tablas ya leídas (la primera fila son los encabezados). */
export function armarCargaTablas(tg: string[][], tk: string[][], plantasDelSistema: string[]): ResultadoArmado {
  const cg = tg.length ? columnas(tg[0], ["Título", "Description", "Warehouse_code", "Qty"], ["Measure_unity", "Category", "Point_demand", "Max_stock", "Ubication", "Calsification", "Costo"]) : null;
  if (!cg) return { ok: false, mensaje: "El inventario global no trae las columnas esperadas (Título, Description, Warehouse_code, Qty…)." };
  const ck = tk.length ? columnas(tk[0], ["CodeX", "In", "Out", "Date", "Warehousex"], ["Delivered_to", "Folio"]) : null;
  if (!ck) return { ok: false, mensaje: "El Kardex no trae las columnas esperadas (CodeX, In, Out, Date, Warehousex…)." };

  const validas = new Map(plantasDelSistema.map((p) => [clavePlanta(p), p]));
  const ignoradas: Record<string, number> = {};
  const avisos: string[] = [];
  const g = (r: string[], c: string) => (cg[c] >= 0 ? r[cg[c]] ?? "" : "");
  const k = (r: string[], c: string) => (ck[c] >= 0 ? r[ck[c]] ?? "" : "");

  const filas: FilaGlobal[] = [];
  const vistas = new Set<string>();
  let repetidas = 0, invalidas = 0, maxMalos = 0;
  const maxBajos: ResumenCarga["maxBajos"] = [];
  for (const r of tg.slice(1)) {
    const planta = clavePlanta(g(r, "Warehouse_code"));
    if (!planta) continue;
    if (!validas.has(planta)) { ignoradas[planta] = (ignoradas[planta] ?? 0) + 1; continue; }
    const clave = g(r, "Título").trim();
    const descripcion = g(r, "Description").replace(/\s+/g, " ").trim();
    const c = costo(g(r, "Costo"));
    const minimo = numero(g(r, "Point_demand")), maximo = numero(g(r, "Max_stock")), existencia = numero(g(r, "Qty"));
    if (!clave || !descripcion || [c.valor, minimo, maximo, existencia].some((n) => n !== null && Number.isNaN(n))
        || [c.valor, minimo, maximo, existencia].some((n) => n !== null && n < 0)) { invalidas++; continue; }
    const llave = `${planta}|${clave.toLowerCase()}`;
    if (vistas.has(llave)) { repetidas++; continue; }
    vistas.add(llave);
    if (maximo !== null && maximo < (minimo ?? 0)) { maxMalos++; maxBajos.push({ planta: validas.get(planta)!, clave, minimo: minimo ?? 0, maximo }); }
    const cl = g(r, "Calsification").trim().toUpperCase();
    filas.push({
      planta: validas.get(planta)!, clave, descripcion: descripcion.slice(0, 300), unidad: unidad(g(r, "Measure_unity")),
      categoria: categoria(g(r, "Category")), costo: c.valor, moneda: c.moneda, minimo, maximo,
      ubicacion: g(r, "Ubication").trim().slice(0, 80) || null, clasificacion: ["A", "B", "C"].includes(cl) ? cl : "C", existencia,
    });
  }
  if (invalidas) avisos.push(`${invalidas} fila(s) del inventario se omiten por no traer clave, descripción o números válidos.`);
  if (repetidas) avisos.push(`${repetidas} fila(s) repiten la misma clave en una planta; se toma la primera.`);
  if (maxMalos) avisos.push(`${maxMalos} fila(s) traen el máximo por debajo del mínimo; ahí se descarta el máximo.`);

  const movimientos: MovimientoKardex[] = [];
  let fechasMalas = 0, sinCantidad = 0;
  for (const r of tk.slice(1)) {
    const planta = clavePlanta(k(r, "Warehousex"));
    if (!planta) continue;
    if (!validas.has(planta)) continue; // el Kardex de plantas que no se cargan no se cuenta aparte
    const clave = k(r, "CodeX").trim();
    const fecha = fechaIso(k(r, "Date"));
    const entra = numero(k(r, "In")), sale = numero(k(r, "Out"));
    if (!clave || !fecha) { fechasMalas++; continue; }
    const referencia = k(r, "Folio").trim().slice(0, 80) || null;
    const persona = k(r, "Delivered_to").trim().slice(0, 80) || null;
    let alguno = false;
    if (entra !== null && !Number.isNaN(entra) && entra > 0) { movimientos.push({ planta: validas.get(planta)!, clave, tipo: "entrada", cantidad: entra, fecha, referencia, persona }); alguno = true; }
    if (sale !== null && !Number.isNaN(sale) && sale > 0) { movimientos.push({ planta: validas.get(planta)!, clave, tipo: "salida", cantidad: sale, fecha, referencia, persona }); alguno = true; }
    if (!alguno) sinCantidad++;
  }
  if (fechasMalas) avisos.push(`${fechasMalas} movimiento(s) del Kardex se omiten por no traer clave o fecha válida.`);
  if (sinCantidad) avisos.push(`${sinCantidad} movimiento(s) del Kardex se omiten por no traer entrada ni salida.`);
  const sinGlobal = new Set(movimientos.filter((m) => !vistas.has(`${clavePlanta(m.planta)}|${m.clave.toLowerCase()}`)).map((m) => `${clavePlanta(m.planta)}|${m.clave.toLowerCase()}`));
  if (sinGlobal.size) avisos.push(`${sinGlobal.size} material(es) del Kardex no están en el inventario de su planta; su existencia queda en lo que suman sus movimientos.`);

  if (!filas.length) return { ok: false, mensaje: "Ninguna fila del inventario es de una planta que exista en el sistema. Revisa los nombres de planta (CDN1, CDN2…)." };

  const fechas = movimientos.map((m) => m.fecha).sort();
  let fechaInicial: string | null = null;
  if (fechas.length) {
    const d = new Date(`${fechas[0]}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    fechaInicial = d.toISOString().slice(0, 10);
  }
  const porPlanta = [...new Set(filas.map((f) => f.planta))].sort().map((p) => ({
    planta: p, filas: filas.filter((f) => f.planta === p).length, movimientos: movimientos.filter((m) => m.planta === p).length,
  }));
  const suma = new Map<string, number>();
  for (const m of movimientos) {
    const l = `${clavePlanta(m.planta)}|${m.clave.toLowerCase()}`;
    suma.set(l, (suma.get(l) ?? 0) + (m.tipo === "entrada" ? m.cantidad : -m.cantidad));
  }
  const cuadre: ResumenCarga["cuadre"] = { cuadran: 0, noCuadran: 0, sinKardex: 0, ejemplos: [] };
  for (const f of filas) {
    const l = `${clavePlanta(f.planta)}|${f.clave.toLowerCase()}`;
    if (!suma.has(l)) { cuadre.sinKardex++; continue; }
    const kd = suma.get(l)!, ex = f.existencia ?? 0;
    if (Math.abs(kd - ex) < 0.0001) cuadre.cuadran++;
    else { cuadre.noCuadran++; if (cuadre.ejemplos.length < 10) cuadre.ejemplos.push({ planta: f.planta, clave: f.clave, existencia: ex, kardex: kd }); }
  }
  return { ok: true, carga: { filas, movimientos, fechaInicial }, resumen: { porPlanta, ignoradas, avisos, maxBajos, cuadre } };
}

const ENC_PLANTILLA_INVENTARIO: [string, string[]][] = [
  ["Warehouse_code", ["planta"]], ["Título", ["clave"]], ["Description", ["descripcion"]], ["Measure_unity", ["unidad"]],
  ["Category", ["categoria"]], ["Costo", ["costo", "costo unitario"]], ["Qty", ["existencia", "cantidad"]],
  ["Point_demand", ["minimo"]], ["Max_stock", ["maximo"]], ["Ubication", ["ubicacion"]], ["Calsification", ["clasificacion"]],
];
/**
 * Convierte la plantilla de Factory (hoja Inventario y, si la trae, hoja Movimientos) a las tablas que entiende el
 * armado. Devuelve un mensaje claro si falta una columna que se necesita.
 */
export function tablasDePlantilla(inv: string[][], mov: string[][] | null): { tg: string[][]; tk: string[][] } | string {
  if (!inv.length) return "La hoja Inventario está vacía.";
  const hi = inv[0].map(norm);
  const faltan = ["planta", "clave", "descripcion", "existencia"].filter((c) => !hi.includes(c) && !(c === "existencia" && hi.includes("cantidad")));
  if (faltan.length) return `A la hoja Inventario le faltan las columnas: ${faltan.join(", ")}. Usa la plantilla de Factory sin cambiar los encabezados.`;
  const colsI = ENC_PLANTILLA_INVENTARIO.map(([, alias]) => hi.findIndex((h) => alias.includes(h)));
  const tg = [ENC_PLANTILLA_INVENTARIO.map(([n]) => n), ...inv.slice(1).map((r) => colsI.map((i) => (i >= 0 ? r[i] ?? "" : "")))];

  const tk: string[][] = [["CodeX", "In", "Out", "Date", "Warehousex", "Delivered_to", "Folio"]];
  if (mov && mov.length > 1) {
    const hm = mov[0].map(norm);
    const falt = ["planta", "clave", "tipo", "cantidad", "fecha"].filter((c) => !hm.includes(c));
    if (falt.length) return `A la hoja Movimientos le faltan las columnas: ${falt.join(", ")}.`;
    const ix = (n: string) => hm.indexOf(n);
    const col = (n: string, alias: string[]) => hm.findIndex((h) => h === n || alias.includes(h));
    const c = { planta: ix("planta"), clave: ix("clave"), tipo: ix("tipo"), cant: ix("cantidad"), fecha: ix("fecha"), ref: col("referencia", ["folio"]), per: ix("persona") };
    for (const r of mov.slice(1)) {
      const tipo = norm(r[c.tipo] ?? "");
      const cant = r[c.cant] ?? "";
      tk.push([r[c.clave] ?? "", tipo === "entrada" ? cant : "", tipo === "salida" ? cant : "", r[c.fecha] ?? "", r[c.planta] ?? "",
        c.per >= 0 ? r[c.per] ?? "" : "", c.ref >= 0 ? r[c.ref] ?? "" : ""]);
    }
  }
  return { tg, tk };
}

import "server-only";
import { createClient } from "./supabase/server";
import { todasLasPaginas } from "./datos";
import { esUuid } from "./filtros";
import { DESTINOS_SALIDA } from "./refacciones";

/**
 * Indicadores de inventario de una planta, calculados de sus movimientos (12 meses) y sus existencias de hoy.
 * Gasto = salidas menos devoluciones, al costo de cada movimiento. Compras = entradas. Todo en la zona de la empresa.
 */

export type Periodo = "mes" | "3m" | "12m";
export const PERIODOS: { v: Periodo; t: string }[] = [
  { v: "mes", t: "Este mes" },
  { v: "3m", t: "3 meses" },
  { v: "12m", t: "12 meses" },
];
export const esPeriodo = (v: unknown): v is Periodo => PERIODOS.some((p) => p.v === v);

type Mov = {
  id: string; id_material: string; tipo: string; cantidad: number; costo_unitario: number | null;
  id_orden: string | null; id_equipo: string | null; nota: string | null; destino: string | null; fecha: string;
};
type Exis = {
  id_material: string; clave: string; descripcion: string; unidad: string; categoria: string | null;
  existencia: number; minimo: number | null; maximo: number | null; valor: number | null; bajo_minimo: boolean;
  clasificacion: string | null;
};

export type MaterialTop = { id: string; clave: string; descripcion: string; categoria: string; piezas: number; salidas: number; importe: number; acumulado: number };
export type PorReabastecer = { id: string; clave: string; descripcion: string; unidad: string; clase: string; existencia: number; minimo: number; consumoMes: number; diasRestantes: number | null; sugerido: number };
export type SinMovimiento = { id: string; clave: string; descripcion: string; existencia: number; unidad: string; valor: number; ultima: string | null };

const DIA = 86_400_000;
const USO_GENERAL = "Uso general de la planta";
const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export async function indicadoresInventario(almacen: string, periodo: Periodo, zona: string) {
  const supabase = await createClient();
  const vacio = null;
  if (!esUuid(almacen)) return vacio;

  // Fecha local (zona de la empresa) de cada instante: "AAAA-MM-DD" y día de la semana (0 = lunes).
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: zona || "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" });
  const local = (d: Date) => {
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    return { dia: `${p.year}-${p.month}-${p.day}`, mes: `${p.year}-${p.month}`, semana: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday) };
  };
  const ahora = new Date();
  const hoy = local(ahora).dia;
  const restar = (dia: string, dias: number) => new Date(Date.parse(dia + "T12:00:00Z") - dias * DIA).toISOString().slice(0, 10);

  // Ventana del periodo y la anterior del mismo largo (el mes se compara con el mes anterior al mismo día).
  let ini: string, prevIni: string, prevFin: string;
  if (periodo === "mes") {
    ini = hoy.slice(0, 8) + "01";
    const transcurridos = Math.round((Date.parse(hoy) - Date.parse(ini)) / DIA);
    const [a, m] = ini.split("-").map(Number);
    prevIni = new Date(Date.UTC(m === 1 ? a - 1 : a, m === 1 ? 11 : m - 2, 1)).toISOString().slice(0, 10);
    prevFin = restar(prevIni, -transcurridos);
  } else {
    const dias = periodo === "3m" ? 90 : 365;
    ini = restar(hoy, dias - 1);
    prevIni = restar(ini, dias);
    prevFin = restar(ini, 1);
  }
  const desdeLectura = restar(hoy, 730);

  const { data: bod, error: eBod } = await supabase.from("bodegas").select("id_bodega").eq("id_almacen", almacen);
  const ids = (bod ?? []).map((b) => b.id_bodega as string);
  const [mov, exis] = await Promise.all([
    ids.length ? todasLasPaginas<Mov>((d, h) => supabase.from("movimientos_refaccion")
      .select("id, id_material, tipo, cantidad, costo_unitario, id_orden, id_equipo, nota, destino, fecha")
      .in("id_bodega", ids).is("anulado_en", null).is("id_anula", null).gte("fecha", desdeLectura + "T00:00:00Z").order("fecha").order("id").range(d, h))
      : Promise.resolve({ data: [] as Mov[], error: null }),
    todasLasPaginas<Exis>((d, h) => supabase.from("v_existencias")
      .select("id_material, clave, descripcion, unidad, categoria, existencia, minimo, maximo, valor, bajo_minimo, clasificacion")
      .eq("id_almacen", almacen).eq("material_activo", true).order("id_material").order("id_bodega").range(d, h)),
  ]);
  const falla = !!(eBod || mov.error || exis.error);

  const material = new Map(exis.data.map((e) => [e.id_material, e]));
  const importeDe = (m: Mov) => -Number(m.cantidad) * Number(m.costo_unitario ?? 0); // salida (−) y devolución (+) → gasto
  const enPeriodo = (d: string) => d >= ini && d <= hoy;
  const enPrevio = (d: string) => d >= prevIni && d <= prevFin;

  let gasto = 0, gastoPrev = 0, compras = 0, comprasPrev = 0, salidasN = 0, gasto90 = 0, gasto365 = 0;
  const meses = new Map<string, { entradas: number; salidas: number }>();
  const categorias = new Map<string, { actual: number; previo: number }>();
  const porMaterial = new Map<string, { piezas: number; salidas: number; importe: number }>();
  const consumo90 = new Map<string, number>();
  const ultimaSalida = new Map<string, string>();
  // orden, equipo y sinDato, más una clave por cada destino de DESTINOS_SALIDA (epp, limpieza, inmueble, oficina, instalaciones, general).
  const destino: Record<string, number> = { orden: 0, equipo: 0, sinDato: 0, ...Object.fromEntries(DESTINOS_SALIDA.map((d) => [d.valor, 0])) };
  const semana = DIAS_SEMANA.map((t) => ({ etiqueta: t, salidas: 0, importe: 0 }));
  const porEquipo = new Map<string, { importe: number; salidas: number }>();
  const inicio12 = restar(hoy, 364).slice(0, 7);
  let primerDia = hoy;

  for (const m of mov.data) {
    const l = local(new Date(m.fecha));
    if (l.dia < primerDia) primerDia = l.dia;
    const esGasto = m.tipo === "salida" || m.tipo === "devolucion";
    if (m.tipo === "salida") ultimaSalida.set(m.id_material, l.dia);
    if (l.mes >= inicio12 && (m.tipo === "entrada" || esGasto)) {
      const c = meses.get(l.mes) ?? { entradas: 0, salidas: 0 };
      if (m.tipo === "entrada") c.entradas += Number(m.cantidad) * Number(m.costo_unitario ?? 0);
      else c.salidas += importeDe(m);
      meses.set(l.mes, c);
    }
    if (m.tipo === "entrada") {
      const imp = Number(m.cantidad) * Number(m.costo_unitario ?? 0);
      if (enPeriodo(l.dia)) compras += imp;
      else if (enPrevio(l.dia)) comprasPrev += imp;
      continue;
    }
    if (!esGasto) continue;
    const imp = importeDe(m);
    const cat = material.get(m.id_material)?.categoria || "Sin categoría";
    if (l.dia >= restar(hoy, 89)) { gasto90 += imp; consumo90.set(m.id_material, (consumo90.get(m.id_material) ?? 0) - Number(m.cantidad)); }
    if (l.dia >= restar(hoy, 364)) gasto365 += imp;
    if (enPrevio(l.dia)) {
      gastoPrev += imp;
      const c = categorias.get(cat) ?? { actual: 0, previo: 0 }; c.previo += imp; categorias.set(cat, c);
    }
    if (!enPeriodo(l.dia)) continue;
    gasto += imp;
    const c = categorias.get(cat) ?? { actual: 0, previo: 0 }; c.actual += imp; categorias.set(cat, c);
    const pm = porMaterial.get(m.id_material) ?? { piezas: 0, salidas: 0, importe: 0 };
    pm.piezas -= Number(m.cantidad); pm.importe += imp;
    if (m.tipo === "salida") {
      pm.salidas += 1; salidasN += 1;
      semana[l.semana].salidas += 1; semana[l.semana].importe += imp;
      if (m.id_orden) destino.orden += imp;
      else if (m.id_equipo) destino.equipo += imp;
      else if (m.destino && m.destino in destino) destino[m.destino] += imp;
      else if ((m.nota ?? "").startsWith(USO_GENERAL)) destino.general += imp;
      else destino.sinDato += imp;
    }
    porMaterial.set(m.id_material, pm);
    if (m.id_equipo) {
      const e = porEquipo.get(m.id_equipo) ?? { importe: 0, salidas: 0 };
      e.importe += imp; if (m.tipo === "salida") e.salidas += 1;
      porEquipo.set(m.id_equipo, e);
    }
  }

  // Existencias de hoy: valor, faltantes y dinero parado.
  let valor = 0, bajoMinimo = 0, criticosBajos = 0, agotados = 0;
  const reabastecer: PorReabastecer[] = [];
  const parado: SinMovimiento[] = [];
  const hace180 = restar(hoy, 179);
  for (const e of exis.data) {
    const v = Number(e.valor ?? 0), ex = Number(e.existencia), min = Number(e.minimo ?? 0);
    valor += v;
    const clase = (e.clasificacion || "C").toUpperCase();
    if (min > 0 && ex <= 0) agotados += 1;
    if (e.bajo_minimo) {
      bajoMinimo += 1;
      if (clase === "A") criticosBajos += 1;
      const consumoMes = (consumo90.get(e.id_material) ?? 0) / 3;
      const max = Number(e.maximo ?? 0);
      reabastecer.push({
        id: e.id_material, clave: e.clave, descripcion: e.descripcion, unidad: e.unidad, clase, existencia: ex, minimo: min, consumoMes,
        diasRestantes: consumoMes > 0 ? Math.max(0, Math.floor(ex / (consumoMes / 30))) : null,
        sugerido: Math.max(0, Math.ceil((max > min ? max : min * 2) - ex)),
      });
    }
    const ultima = ultimaSalida.get(e.id_material) ?? null;
    if (ex > 0 && v > 0 && (!ultima || ultima < hace180)) parado.push({ id: e.id_material, clave: e.clave, descripcion: e.descripcion, existencia: ex, unidad: e.unidad, valor: v, ultima });
  }
  const orden = { A: 0, B: 1, C: 2 } as Record<string, number>;
  reabastecer.sort((a, b) => (orden[a.clase] ?? 3) - (orden[b.clase] ?? 3) || (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999));
  parado.sort((a, b) => b.valor - a.valor);

  // Pareto: materiales que más pesan en el gasto del periodo, con su % acumulado.
  const ranking = [...porMaterial].filter(([, v]) => v.importe > 0).sort((a, b) => b[1].importe - a[1].importe);
  let acumulado = 0;
  const top: MaterialTop[] = ranking.map(([id, v]) => {
    acumulado += v.importe;
    const e = material.get(id);
    return { id, clave: e?.clave ?? "—", descripcion: e?.descripcion ?? "Material inactivo", categoria: e?.categoria || "Sin categoría", ...v, acumulado: gasto > 0 ? acumulado / gasto : 0 };
  });
  const pareto80 = top.findIndex((t) => t.acumulado >= 0.8) + 1;

  // Meses con datos (desde el primero con movimiento) en orden.
  const listaMeses = [...meses].sort((a, b) => a[0].localeCompare(b[0])).map(([mes, v]) => ({ mes, ...v }));

  // El historial puede empezar después del periodo anterior o de la ventana de 12 meses: se avisa y se ajusta.
  const previoCompleto = primerDia <= prevIni;
  const diasDatos = Math.max(1, Math.min(365, Math.round((Date.parse(hoy) - Date.parse(primerDia)) / DIA) + 1));

  return {
    falla, periodo: { ini, fin: hoy, prevIni, prevFin }, primerDia, previoCompleto, historialCorto: primerDia > hace180,
    gasto, gastoPrev, compras, comprasPrev, salidas: salidasN,
    valor, diasCobertura: gasto90 > 0 ? Math.round(valor / (gasto90 / 90)) : null,
    rotacion: valor > 0 && gasto365 > 0 ? (gasto365 / diasDatos) * 365 / valor : null,
    bajoMinimo, criticosBajos, agotados,
    paradoValor: parado.reduce((s, p) => s + p.valor, 0), paradoN: parado.length, parado: parado.slice(0, 10),
    meses: listaMeses,
    categorias: [...categorias].map(([nombre, v]) => ({ nombre, ...v })).filter((c) => c.actual > 0 || c.previo > 0).sort((a, b) => b.actual - a.actual),
    top: top.slice(0, 15), materialesConGasto: top.length, pareto80,
    destino, semana, reabastecer: reabastecer.slice(0, 12), reabastecerN: reabastecer.length,
    porEquipo,
  };
}

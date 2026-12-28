/**
 * Sistemas de falla por tipo de equipo (manual de clasificación de fallas).
 * Los nombres son los del catálogo `modos_falla`. Si el equipo no encaja en ninguna regla,
 * se ofrecen todos los sistemas: nunca se deja a alguien sin opciones.
 */
import type { Modo } from "./tipos";

type Regla = { rx: RegExp; principales: string[]; posibles: string[] };

const ELEC = "Eléctrico", CTRL = "Control y sensores", HID = "Hidráulico", NEU = "Neumático", MOT = "Motriz y transmisión",
  ELEV = "Elevación", ENE = "Energía y baterías", ROD = "Rodado y frenos", EST = "Estructura y soldadura",
  CIE = "Cierres y puertas", CLIMA = "Climatización y ventilación", SANI = "Hidrosanitario y bombeo",
  OBRA = "Obra civil y mobiliario", ILU = "Iluminación";

// El orden importa: lo más específico va primero (p. ej. «cortina de aire» antes que «cortina»).
const REGLAS: Regla[] = [
  // Falla de un área (oficinas, comedor, despacho…), no de un equipo: la categoría se manda como AREA_FALLA.
  { rx: /__area__/, principales: [OBRA, ELEC, ILU, SANI, CLIMA, CIE], posibles: [EST] },
  { rx: /pallet ?runner|lanzadera/, principales: [ENE, MOT, CTRL, ROD, ELEV], posibles: [ELEC, EST] },
  { rx: /plataforma/, principales: [HID, ELEV, ENE, MOT, ROD, ELEC, CTRL], posibles: [EST] },
  { rx: /apilador/, principales: [ENE, MOT, ELEV, HID, ELEC], posibles: [ROD, CTRL] },
  { rx: /transpaleta/, principales: [ENE, MOT, ROD, HID, ELEC], posibles: [CTRL, EST] },
  { rx: /montacarga/, principales: [ENE, MOT, ROD, ELEV, HID, ELEC], posibles: [CTRL, EST] },
  { rx: /volteadora/, principales: [HID, ELEC, CTRL, MOT, EST], posibles: [NEU] },
  { rx: /gancho/, principales: [CIE, ELEC, CTRL], posibles: [HID] },
  { rx: /anden|rampa|nivelador/, principales: [HID, ELEC, CTRL, EST], posibles: [CIE] },
  { rx: /rack/, principales: [EST], posibles: [OBRA] },
  { rx: /elevador/, principales: [MOT, ELEC, CTRL, ELEV, CIE], posibles: [HID] },
  { rx: /cortina de aire/, principales: [CLIMA, MOT], posibles: [ELEC, CTRL] },
  { rx: /cortina/, principales: [CIE, MOT], posibles: [ELEC, CTRL, EST] },
  { rx: /mini ?split|hvac|aire acondicionado|clima/, principales: [CLIMA], posibles: [ELEC, CTRL] },
  { rx: /transformador/, principales: [ELEC], posibles: [EST] },
  { rx: /hidroneumatico/, principales: [SANI, NEU, MOT], posibles: [ELEC, CTRL] },
  { rx: /bano|sanitario|fluxometro/, principales: [SANI], posibles: [OBRA, ILU, CLIMA] },
  { rx: /edificio|nave|oficina/, principales: [OBRA, ELEC, ILU, SANI], posibles: [EST, CIE] },
  { rx: /mobiliario/, principales: [OBRA], posibles: [] },
];

/** Categoría que se manda a `opcionesDeSistema` cuando la falla es de un área y no de un equipo. */
export const AREA_FALLA = "__area__";

const sinAcentos =(s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Sistemas que aplican a un equipo (por su tipo y, si no lo tiene, por su nombre), o null si no hay regla. */
export function sistemasDe(categoria: string | null | undefined, nombreEquipo: string): { principales: string[]; posibles: string[] } | null {
  const texto = sinAcentos(`${categoria ?? ""} ${nombreEquipo}`);
  return REGLAS.find((r) => r.rx.test(texto)) ?? null;
}

export type OpcionSistema = { valor: string; etiqueta: string; detalle?: string };

/** Opciones del selector: primero los principales, luego los posibles y «Otro» al final. Sin regla (o sin coincidencias), todos. */
export function opcionesDeSistema(modos: Modo[], categoria: string | null | undefined, nombreEquipo: string): OpcionSistema[] {
  const todos = modos.map((m) => ({ valor: m.id_modo, etiqueta: m.nombre }));
  const regla = sistemasDe(categoria, nombreEquipo);
  if (!regla) return todos;
  const por = new Map(modos.map((m) => [m.nombre, m]));
  const arma = (nombres: string[], detalle?: string) =>
    nombres.flatMap((n) => { const m = por.get(n); return m ? [{ valor: m.id_modo, etiqueta: m.nombre, detalle }] : []; });
  const otro = por.get("Otro");
  const lista = [...arma(regla.principales), ...arma(regla.posibles, "Posible"), ...(otro ? [{ valor: otro.id_modo, etiqueta: otro.nombre }] : [])];
  return lista.length > 1 ? lista : todos;
}

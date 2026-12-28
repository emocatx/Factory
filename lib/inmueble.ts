import type { Categoria } from "./planAnual";

/**
 * Trabajos de inmueble (oficinas, baños, muros, pintura…): vienen en el plan y se programan como cualquier servicio,
 * pero no son equipos. Se guardan en la tabla `equipos` y los distingue su categoría; no cuentan como equipos ni salen
 * en sus listas. Debe coincidir con private.es_inmueble en la base.
 */
export const CATEGORIAS_INMUEBLE: ReadonlySet<Categoria> = new Set<Categoria>([
  "taller", "vestidor", "bano", "comedor", "oficina", "area", "estructura", "balizamiento", "exterior", "jardineria", "limpieza", "pintura", "servicio",
]);
export const esInmueble = (categoria: string | null | undefined) => CATEGORIAS_INMUEBLE.has(categoria as Categoria);

const LISTA = [...CATEGORIAS_INMUEBLE].join(",");
/** Filtro para `.or(...)` de Supabase: solo equipos (los que no tienen categoría son equipos). */
export const SOLO_EQUIPOS = `categoria.is.null,categoria.not.in.(${LISTA})`;
/** Filtro para `.or(...)` de Supabase: solo trabajos de inmueble. */
export const SOLO_INMUEBLE = `categoria.in.(${LISTA})`;

/** Parte del plan que se ve o se descarga: todo, solo equipos o solo inmueble. */
export type ParteDelPlan = "" | "equipos" | "inmueble";
export const leerParte = (v: string | null | undefined): ParteDelPlan => (v === "equipos" || v === "inmueble" ? v : "");
export const OPCIONES_PARTE = [
  { valor: "", etiqueta: "Completo" },
  { valor: "equipos", etiqueta: "Equipos" },
  { valor: "inmueble", etiqueta: "Inmueble", detalle: "Oficinas, baños, muros, pintura y áreas" },
];
export const filtroParte = (p: ParteDelPlan) => (p === "equipos" ? SOLO_EQUIPOS : p === "inmueble" ? SOLO_INMUEBLE : null);

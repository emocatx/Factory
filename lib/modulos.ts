import "server-only";
import { cache } from "react";
import { createClient } from "./supabase/server";
import { REFACCIONES_VISIBLES, puedeVerAlmacen } from "./catalogos";
import type { Rol } from "./tipos";

/**
 * Módulos que la empresa tiene contratados. Factory (mantenimiento) y Factory Warehouse (almacén) son un solo
 * sistema: lo que cambia es qué espacios, rutas y tablas están abiertos para cada empresa (tabla tenant_modulos).
 * Un módulo en 'prueba' vence en la fecha indicada; apagado o vencido conserva sus datos pero no se puede usar.
 */
export type Modulo = "mantenimiento" | "almacen";
export type EstadoModulo = { estado: "activo" | "prueba" | "apagado"; vence_en: string | null };
export type Modulos = Record<Modulo, EstadoModulo>;

const ACTIVO: EstadoModulo = { estado: "activo", vence_en: null };

export const vigente = (m: EstadoModulo | undefined) =>
  !!m && (m.estado === "activo" || (m.estado === "prueba" && (!m.vence_en || m.vence_en >= new Date().toISOString().slice(0, 10))));

/**
 * Módulos de la empresa del usuario. Mientras la migración de módulos no esté aplicada (la tabla no existe) se
 * tratan ambos como activos para no cambiar nada de lo que ya funciona.
 */
export const modulosDe = cache(async (): Promise<Modulos> => {
  const { data, error } = await (await createClient()).from("tenant_modulos").select("modulo, estado, vence_en");
  const base: Modulos = { mantenimiento: ACTIVO, almacen: ACTIVO };
  if (error || !data) return base;
  for (const f of data as { modulo: Modulo; estado: EstadoModulo["estado"]; vence_en: string | null }[]) {
    if (f.modulo in base) base[f.modulo] = { estado: f.estado, vence_en: f.vence_en };
  }
  return base;
});

/** Días que le quedan a una prueba (null si no es prueba o no tiene fecha). */
export function diasDePrueba(m: EstadoModulo): number | null {
  if (m.estado !== "prueba" || !m.vence_en) return null;
  return Math.max(0, Math.ceil((new Date(m.vence_en + "T23:59:59").getTime() - Date.now()) / 86_400_000));
}

/**
 * ¿Este rol ve el espacio de Almacén? Mientras se prueba, solo el administrador, el planeador (consulta) y el almacenista (Almacén es su único
 * espacio: sin él, al entrar no tendría a dónde ir); además la empresa debe tener el módulo.
 */
export const veAlmacen = (rol: Rol, m: Modulos) =>
  (REFACCIONES_VISIBLES || rol === "admin" || rol === "almacenista" || rol === "planeador") && puedeVerAlmacen(rol) && vigente(m.almacen);

/** ¿Ve el espacio de Operación (Factory)? El almacenista trabaja solo en Almacén. */
export const veOperacion = (rol: Rol, m: Modulos) => rol !== "almacenista" && vigente(m.mantenimiento);

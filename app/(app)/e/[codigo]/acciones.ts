"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { puedeAcciones, puedeAtender, puedeAsignar } from "@/lib/catalogos";
import { esUuid } from "@/lib/filtros";

export type ResultadoSub = { ok: true } | { ok: false; error: string };

const ESTADOS = ["instalado", "danado", "falta"];
const AVANCES = ["en_proceso", "resuelta", "cancelada"];

function traducir(m: string): string {
  if (m.includes("No tienes permiso")) return "No tienes permiso para esta acción.";
  if (m.includes("acciones_abierta_unq")) return "Ya hay una acción abierta de ese tipo para este componente.";
  if (m.includes("No se encontró")) return "No se encontró el registro. Actualiza la página.";
  if (m.includes("ya está cerrada")) return "Esa acción ya está cerrada.";
  return m;
}

/** Cambia el estado de un componente del andén (instalado, dañado, no lo tiene). Si queda dañado o faltante abre su acción por hacer. */
export async function marcarSubequipo(id: string, estado: string, nota: string): Promise<ResultadoSub> {
  const { perfil } = await obtenerSesion();
  if (!(puedeAtender(perfil.rol) || puedeAsignar(perfil.rol) || puedeAcciones(perfil.rol))) return { ok: false, error: "No tienes permiso para esta acción." };
  if (!esUuid(id)) return { ok: false, error: "Componente inválido." };
  if (!ESTADOS.includes(estado)) return { ok: false, error: "Estado inválido." };
  if (nota.length > 500) return { ok: false, error: "La nota es muy larga (máximo 500)." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("marcar_subequipo", { p_id_subequipo: id, p_estado: estado, p_nota: nota.trim() || undefined });
  if (error) return { ok: false, error: traducir(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Pasa una acción a en proceso, resuelta o cancelada. */
export async function avanzarAccion(id: string, estado: string): Promise<ResultadoSub> {
  const { perfil } = await obtenerSesion();
  if (!puedeAcciones(perfil.rol)) return { ok: false, error: "Solo planeación, supervisión y coordinación actualizan acciones por hacer." };
  if (!esUuid(id) || !AVANCES.includes(estado)) return { ok: false, error: "Datos inválidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("avanzar_accion_pendiente", { p_id_accion: id, p_estado: estado });
  if (error) return { ok: false, error: traducir(error.message) };
  revalidatePath("/", "layout");
  return { ok: true };
}

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Rol, Sesion, Tenant } from "./tipos";

/**
 * Perfil + tenant del usuario autenticado. Redirige a login u onboarding si falta algo.
 * getClaims verifica la firma del JWT en el servidor sin ir a Supabase Auth (llaves asimétricas),
 * y perfil + tenant llegan en una sola consulta: así cada página ahorra tres viajes a Supabase.
 */
export const obtenerSesion = cache(async (): Promise<Sesion> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");
  // Alta con contraseña temporal: primero debe definir la suya.
  if (claims.app_metadata?.cambiar_contrasena) redirect("/auth/contrasena");

  const { data: fila } = await supabase
    .from("usuarios_perfiles")
    .select("id, tenant_id, nombre, correo, rol, activo, tenant:tenants(id, nombre_empresa, zona_horaria, meta_mttr_horas, meta_mtbf_horas, meta_disponibilidad_pct)")
    .eq("id", claims.sub)
    .maybeSingle();
  if (!fila) redirect("/onboarding");
  const { tenant: t, ...perfil } = fila;
  // Relación muchos-a-uno: PostgREST entrega un objeto (el cliente sin tipos lo infiere como arreglo).
  const tenant = t as unknown as Tenant;
  if (!perfil.activo) redirect("/login?error=inactivo");

  return { perfil, tenant, tourVisto: !!claims.user_metadata?.tour_visto } as Sesion;
});

export async function exigirRol(roles: Rol[]) {
  const s = await obtenerSesion();
  if (!roles.includes(s.perfil.rol)) redirect("/?error=permiso");
  return s;
}

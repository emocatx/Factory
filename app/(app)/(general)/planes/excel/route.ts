import { obtenerSesion } from "@/lib/sesion";
import { createClient } from "@/lib/supabase/server";
import { todasLasPaginas } from "@/lib/datos";
import { etiquetaTipo } from "@/lib/planes";
import type { PlanEquipo } from "@/lib/tipos";
import { filtroParte, leerParte } from "@/lib/inmueble";

/**
 * Excel del plan (CSV que Excel abre directo): todos los equipos de la empresa, una fila por equipo y
 * servicio; los que no tienen plan salen con las columnas del plan vacías para llenarlas y subirlo.
 * ?parte=equipos o ?parte=inmueble descarga solo esa parte del plan; sin parte, todo.
 */
export async function GET(req: Request) {
  const parte = leerParte(new URL(req.url).searchParams.get("parte"));
  const filtro = filtroParte(parte);
  await obtenerSesion();
  const supabase = await createClient();
  const [{ data: equipos }, { data: asignaciones }, { data: planes }] = await Promise.all([
    todasLasPaginas<{ id_equipo: string; sap_id: string | null; serie: string | null; nombre_equipo: string; almacenes: { nombre_almacen: string } | null }>((d, h) => {
      const q = supabase.from("equipos").select("id_equipo, sap_id, serie, nombre_equipo, almacenes(nombre_almacen)").neq("estatus", "baja");
      return (filtro ? q.or(filtro) : q).order("nombre_equipo").order("id_equipo").range(d, h);
    }),
    todasLasPaginas<PlanEquipo>((d, h) => supabase.from("v_plan_equipos").select("*").order("plan").range(d, h)),
    supabase.from("planes_mantenimiento").select("id_plan, tareas"),
  ]);
  const tareas = new Map((planes ?? []).map((p) => [p.id_plan as string, (p.tareas as string | null) ?? ""]));
  const porEquipo = new Map<string, PlanEquipo[]>();
  for (const a of asignaciones) porEquipo.set(a.id_equipo, [...(porEquipo.get(a.id_equipo) ?? []), a]);
  const ddmmaaaa = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
  const celda = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

  const filas = [["SAP", "Serie", "Equipo", "Planta", "Servicio", "Tipo", "Cada (días)", "Último servicio", "Tareas", "Próximo (calculado)"]];
  for (const e of equipos) {
    const base = [e.sap_id ?? "", e.serie ?? "", e.nombre_equipo, e.almacenes?.nombre_almacen ?? ""];
    const suyas = porEquipo.get(e.id_equipo) ?? [];
    if (!suyas.length) filas.push([...base, "", "", "", "", "", ""]);
    for (const a of suyas) filas.push([...base, a.plan, etiquetaTipo(a.tipo), String(a.cada_dias ?? ""), ddmmaaaa(a.ultimo_servicio), tareas.get(a.id_plan) ?? "", ddmmaaaa(a.proximo)]);
  }
  const csv = "﻿" + filas.map((f) => f.map(celda).join(",")).join("\r\n");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="plan-${parte || "mantenimiento"}.csv"`,
    },
  });
}

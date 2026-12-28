"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { puedeAsignar, puedeComprar, puedePlanear, puedeSolicitar } from "@/lib/catalogos";
import { ETAPAS_COMPRA } from "@/lib/compra";
import { esUuid } from "@/lib/filtros";
import type { Prioridad } from "@/lib/tipos";
import { avisarDespues } from "@/lib/push";

const PRIORIDADES_OK: string[] = ["baja", "media", "alta"];

export type Resultado = { ok: true; mensaje: string; folio?: string } | { ok: false; error: string; campos?: Record<string, string> };

function traducir(m: string): string {
  if (m.includes("No tienes permiso para actualizar la compra")) return "Solo administrador, supervisor, coordinador y planeador actualizan la compra.";
  if (m.includes("ordenes_equipo_abierta_unq")) return "Ese equipo ya está detenido con otra orden abierta. Libéralo primero desde Órdenes.";
  if (m.includes("ordenes_modo_fk")) return "Ese sistema ya no está disponible. Actualiza la página y elige otro.";
  if (m.includes("folio_ticket")) return "Ese folio ya existe en tu organización.";
  if (m.includes("row-level security")) return "No tienes permiso para esta acción.";
  if (m.includes("orden_cierre_completo")) return "Para cerrar hace falta el origen de falla.";
  if (m.includes("orden_destino_valido")) return "Falta el equipo o el área.";
  if (m.includes("ordenes_area_fk")) return "Esa área ya no está disponible. Actualiza la página y elige otra.";
  if (m.includes("orden_fechas_validas")) return "La fecha de cierre no puede ser anterior al ingreso.";
  return m;
}

function refrescar() {
  revalidatePath("/", "layout");
  revalidatePath("/");
}

// ------------------------------------------------------------------ registro
export async function registrarSolicitud(d: {
  folio: string;
  id_almacen: string;
  /** Equipo con la falla; vacío si la falla es de un área. */
  id_equipo: string;
  /** Área de la planta (Oficinas, Comedor…) cuando la falla no es de un equipo. */
  id_area?: string;
  /** Componentes del andén a los que se refiere la falla (opcional, hasta 4). */
  id_subequipos?: string[];
  id_origen: string;
  id_modo: string;
  prioridad: Prioridad;
  fecha_ingreso: string;
  solicitante_nombre: string;
  solicitante_correo: string;
  recibe_nombre: string;
  descripcion: string;
}): Promise<Resultado> {
  const campos: Record<string, string> = {};
  const { perfil } = await obtenerSesion();
  if (!puedeSolicitar(perfil.rol)) return { ok: false, error: "No tienes permiso para registrar solicitudes." };
  if (!esUuid(d.id_almacen)) campos.id_almacen = "Selecciona la planta.";
  const deArea = !!d.id_area;
  if (deArea) {
    if (!esUuid(d.id_area)) campos.id_area = "Selecciona el área.";
  } else if (!esUuid(d.id_equipo)) campos.id_equipo = "Selecciona el equipo.";
  if (d.id_origen && !esUuid(d.id_origen)) campos.id_origen = "Causa inválida.";
  const subs = [...new Set(d.id_subequipos ?? [])];
  if (!deArea && (subs.length > 4 || subs.some((s) => !esUuid(s)))) campos.id_subequipo = "Elige hasta 4 componentes.";
  // Mantenimiento clasifica la falla al registrarla; Operaciones solo la reporta y el sistema se confirma al cerrar.
  if (perfil.rol !== "operaciones" && !esUuid(d.id_modo)) campos.id_modo = "Elige el sistema de la falla.";
  else if (d.id_modo && !esUuid(d.id_modo)) campos.id_modo = "Sistema inválido.";
  if (!PRIORIDADES_OK.includes(d.prioridad)) campos.prioridad = "Prioridad inválida.";
  if (!d.solicitante_nombre.trim()) campos.solicitante_nombre = "Escribe quién solicita.";
  if (!d.descripcion.trim()) campos.descripcion = "Describe la falla.";
  const folio = d.folio.trim().replace(/\s+/g, " ").toUpperCase();
  if (!folio) campos.folio = "Escribe el folio del formato de Solicitud de Trabajo.";
  else if (!/^[A-Z0-9][A-Z0-9 \-]{1,19}$/.test(folio)) campos.folio = "Solo letras, números, espacios y guiones (2 a 20).";
  if (Object.keys(campos).length) return { ok: false, error: "Revisa los campos marcados.", campos };
  const texto = (v: string, max: number) => v.trim().slice(0, max);

  const supabase = await createClient();
  const { data: libre } = await supabase.rpc("folio_disponible", { p_folio: folio });
  if (libre === false) return { ok: false, error: "Revisa los campos marcados.", campos: { folio: "Ese folio ya existe." } };
  const { data, error } = await supabase
    .from("ordenes_mantenimiento")
    .insert({
      folio_ticket: folio,
      id_equipo: deArea ? null : d.id_equipo,
      id_area: deArea ? d.id_area : null,
      id_almacen: d.id_almacen,
      id_origen: d.id_origen || null,
      id_modo: d.id_modo || null,
      prioridad: d.prioridad,
      fecha_ingreso: d.fecha_ingreso || new Date().toISOString(),
      solicitante_nombre: texto(d.solicitante_nombre, 200),
      solicitante_correo: texto(d.solicitante_correo, 200) || null,
      recibe_nombre: texto(d.recibe_nombre, 200) || null,
      descripcion_falla: texto(d.descripcion, 2000),
    })
    .select("id_orden, folio_ticket")
    .single();
  if (error) return { ok: false, error: traducir(error.message) };
  if (subs.length && !deArea) {
    const { error: e2 } = await supabase.rpc("registrar_subequipos_orden", { p_id_orden: data.id_orden, p_subequipos: subs });
    if (e2) { refrescar(); return { ok: false, error: `La solicitud ${data.folio_ticket} quedó registrada, pero no se anotaron los componentes: ${traducir(e2.message)}` }; }
  }
  refrescar();
  return { ok: true, mensaje: "Solicitud registrada", folio: data.folio_ticket };
}

export async function validarFolio(folio: string): Promise<boolean> {
  const limpio = folio.trim().replace(/\s+/g, " ").toUpperCase();
  if (!limpio) return true;
  const supabase = await createClient();
  const { data } = await supabase.rpc("folio_disponible", { p_folio: limpio });
  return data !== false;
}

// ------------------------------------------------------------------ flujo
export async function asignarOrden(id: string, tecnico: string, prioridad: Prioridad): Promise<Resultado> {
  if (!esUuid(id) || !esUuid(tecnico)) return { ok: false, error: "Elige a quién asignar." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("asignar_orden", { p_id_orden: id, p_tecnico: tecnico, p_prioridad: prioridad });
  if (error) return { ok: false, error: traducir(error.message) };
  refrescar();
  // Aviso nativo a quien recibe la orden.
  avisarDespues("orden_asignada", id, async () => {
    const { data: o } = await (await createClient()).from("v_ordenes_detalle").select("folio_ticket, nombre_equipo, descripcion_falla").eq("id_orden", id).maybeSingle();
    return o ? { titulo: "Orden asignada a ti", cuerpo: `${o.folio_ticket} · ${o.nombre_equipo ?? "Sin equipo"}: ${String(o.descripcion_falla ?? "").slice(0, 90)}`, url: "/ordenes", etiqueta: `orden-${id}` } : null;
  });
  return { ok: true, mensaje: "Orden asignada" };
}

export async function iniciarOrden(id: string): Promise<Resultado> {
  if (!esUuid(id)) return { ok: false, error: "Orden inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("iniciar_orden", { p_id_orden: id });
  if (error) return { ok: false, error: traducir(error.message) };
  refrescar();
  return { ok: true, mensaje: "Atención iniciada" };
}

export async function concluirOrden(id: string, d: {
  id_origen: string;
  id_modo: string;
  notas: string;
  fecha_cierre: string;
  /** Quiénes participaron en la atención: todos cuentan el mismo tiempo de la orden (inicio a cierre). */
  tecnicos?: string[];
  /** Si el trabajo fue en tiempo normal o en tiempo extra; vale para todos los que participaron. */
  tipo_tiempo?: string;
}): Promise<Resultado> {
  if (!esUuid(id)) return { ok: false, error: "Orden inválida." };
  const { perfil } = await obtenerSesion();
  // Quien cierra queda registrado si no eligió a nadie, para que el tipo de tiempo siempre se guarde.
  const tecnicos = [...new Set(d.tecnicos?.length ? d.tecnicos : [perfil.id])];
  const tipoTiempo = d.tipo_tiempo === "extra" ? "extra" : "normal";
  if (tecnicos.length > 6 || tecnicos.some((t) => !esUuid(t))) return { ok: false, error: "Revisa los técnicos que participaron (máximo 6)." };
  const campos: Record<string, string> = {};
  if (!d.id_modo) campos.id_modo = "Elige el sistema que falló.";
  if (!d.id_origen) campos.id_origen = "Elige la causa de la falla.";
  if (Object.keys(campos).length) return { ok: false, error: "Faltan datos para cerrar.", campos };

  const supabase = await createClient();
  // Primero quienes participaron: si algo falla aquí, la orden sigue abierta y no se pierde el cierre.
  {
    const { error: e0 } = await supabase.rpc("registrar_tecnicos_orden", { p_id_orden: id, p_usuarios: tecnicos, p_tipo: tipoTiempo });
    if (e0) return { ok: false, error: traducir(e0.message) };
  }
  const { data, error } = await supabase.rpc("concluir_orden", {
    p_id_orden: id,
    p_id_origen: d.id_origen,
    p_id_modo: d.id_modo,
    p_id_almacen: null,
    p_id_equipo: null,
    p_notas: d.notas.trim() || null,
    p_fecha_cierre: d.fecha_cierre || null,
  });
  if (error) return { ok: false, error: traducir(error.message) };
  refrescar();
  const o = data as { folio_ticket: string; tiempo_paro_horas: number };
  // Aviso nativo: equipo liberado, a quien reportó la falla y a supervisores.
  avisarDespues("orden_cerrada", id, async () => {
    const { data: d } = await (await createClient()).from("v_ordenes_detalle").select("nombre_equipo, nombre_modo, nombre_origen").eq("id_orden", id).maybeSingle();
    const que = [d?.nombre_modo, d?.nombre_origen].filter(Boolean).join(" · ");
    return { titulo: `Orden ${o.folio_ticket} cerrada`, cuerpo: `${d?.nombre_equipo ?? "Equipo"}${que ? ` · ${que}` : ""} · ${Number(o.tiempo_paro_horas).toFixed(1)} h de paro`, url: "/ordenes", etiqueta: `orden-${id}` };
  });
  return { ok: true, mensaje: `Orden ${o.folio_ticket} cerrada · ${Number(o.tiempo_paro_horas).toFixed(1)} h de paro` };
}

export async function cancelarOrden(id: string, motivo: string): Promise<Resultado> {
  if (!esUuid(id)) return { ok: false, error: "Orden inválida." };
  if (!motivo.trim()) return { ok: false, error: "Escribe el motivo de la cancelación.", campos: { motivo: "Obligatorio." } };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_orden", { p_id_orden: id, p_motivo: motivo });
  if (error) return { ok: false, error: traducir(error.message) };
  refrescar();
  return { ok: true, mensaje: "Solicitud cancelada" };
}

// ------------------------------------------------------------------ compra
/** Etapa de compra de una orden (selector libre) con sus números. La base valida rol, planta y que no falte el número. */
export async function actualizarCompraOrden(id: string, d: {
  etapa: string; solped: string; oc: string; monto: string; fecha_comprometida: string; regularizacion: boolean;
}): Promise<Resultado> {
  const { perfil } = await obtenerSesion();
  if (!puedeComprar(perfil.rol)) return { ok: false, error: "Solo administrador, supervisor, coordinador y planeador actualizan la compra." };
  if (!esUuid(id)) return { ok: false, error: "Orden inválida." };
  const campos: Record<string, string> = {};
  const etapa = d.etapa.trim();
  if (etapa && !ETAPAS_COMPRA.some((x) => x.valor === etapa)) campos.etapa = "Etapa inválida.";
  const solped = d.solped.trim().slice(0, 40);
  const oc = d.oc.trim().slice(0, 40);
  const monto = d.monto.trim() === "" ? null : Number(d.monto.replace(/[,$\s]/g, ""));
  if (monto !== null && (!Number.isFinite(monto) || monto < 0 || monto >= 1e12)) campos.monto = "El monto no es válido.";
  if (d.fecha_comprometida && !/^\d{4}-\d{2}-\d{2}$/.test(d.fecha_comprometida)) campos.fecha_comprometida = "Fecha inválida.";
  if (Object.keys(campos).length) return { ok: false, error: "Revisa los campos marcados.", campos };

  const supabase = await createClient();
  const { error } = await supabase.rpc("actualizar_compra_orden", {
    p_id_orden: id, p_etapa: etapa || null, p_solped: solped || null, p_oc: oc || null, p_monto: monto,
    p_fecha_comprometida: d.fecha_comprometida || null, p_fecha_entrega: null, p_regularizacion: d.regularizacion,
  });
  if (error) return { ok: false, error: traducir(error.message) };
  refrescar();
  return { ok: true, mensaje: "Compra actualizada" };
}

// ------------------------------------------------------------------ validación de planeación
/** Planeación valida una orden cerrada: queda quién y cuándo. La base revisa rol, planta y que la orden esté cerrada. */
export async function validarOrden(id: string, nota = ""): Promise<Resultado> {
  const { perfil } = await obtenerSesion();
  if (!puedePlanear(perfil.rol)) return { ok: false, error: "Solo planeación y el administrador validan órdenes." };
  if (!esUuid(id)) return { ok: false, error: "Orden inválida." };
  const { error } = await (await createClient()).rpc("validar_orden", { p_id_orden: id, p_nota: nota.trim().slice(0, 300) || undefined });
  if (error) return { ok: false, error: traducir(error.message) };
  revalidatePath("/cerradas");
  return { ok: true, mensaje: "Orden validada." };
}

/** Quita una validación puesta por error. Solo el administrador. */
export async function quitarValidacionOrden(id: string): Promise<Resultado> {
  const { perfil } = await obtenerSesion();
  if (perfil.rol !== "admin") return { ok: false, error: "Solo el administrador quita una validación." };
  if (!esUuid(id)) return { ok: false, error: "Orden inválida." };
  const { error } = await (await createClient()).rpc("quitar_validacion_orden", { p_id_orden: id });
  if (error) return { ok: false, error: traducir(error.message) };
  revalidatePath("/cerradas");
  return { ok: true, mensaje: "Validación quitada." };
}

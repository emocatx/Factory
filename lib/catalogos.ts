import type { EstatusOrden, Prioridad, Rol } from "./tipos";

export const ESTADOS: Record<EstatusOrden, { etiqueta: string; clase: string }> = {
  pendiente:  { etiqueta: "Pendiente",  clase: "bg-alerta-suave text-alerta-texto" },
  asignada:   { etiqueta: "Asignada",   clase: "bg-info-suave text-info-texto" },
  en_proceso: { etiqueta: "En proceso", clase: "bg-tinta text-sobre-tinta" },
  cerrada:    { etiqueta: "Cerrada",    clase: "bg-ok-suave text-ok-texto" },
  cancelada:  { etiqueta: "Cancelada",  clase: "bg-panel text-suave" },
};
export const ESTADOS_ABIERTOS: EstatusOrden[] = ["pendiente", "asignada", "en_proceso"];

export const PRIORIDADES: { valor: Prioridad; etiqueta: string }[] = [
  { valor: "alta", etiqueta: "Alta" },
  { valor: "media", etiqueta: "Media" },
  { valor: "baja", etiqueta: "Baja" },
];

export const ROLES: { valor: Rol; etiqueta: string; descripcion: string }[] = [
  { valor: "admin", etiqueta: "Administrador", descripcion: "Todo: usuarios, plantas, equipos, catálogos y metas" },
  { valor: "gerente", etiqueta: "Gerente", descripcion: "Consulta indicadores, análisis e historial de todas las plantas" },
  { valor: "supervisor", etiqueta: "Supervisor", descripcion: "Registra, asigna, atiende y cierra órdenes" },
  { valor: "coordinador", etiqueta: "Coordinador", descripcion: "Registra, asigna y da seguimiento; da de alta a su equipo" },
  { valor: "planeador", etiqueta: "Planeador", descripcion: "Da seguimiento al plan preventivo y a su cierre, y lleva la compra de insumos y servicios" },
  { valor: "tecnico", etiqueta: "Técnico", descripcion: "Registra, inicia y cierra órdenes" },
  { valor: "operaciones", etiqueta: "Operaciones", descripcion: "Levanta solicitudes y les da seguimiento" },
  { valor: "almacenista", etiqueta: "Almacenista", descripcion: "Registra entradas, salidas y existencias del almacén de refacciones" },
  { valor: "lector", etiqueta: "Solo lectura", descripcion: "Consulta tableros e historial" },
];
export const etiquetaRol = (r: Rol) => ROLES.find((x) => x.valor === r)?.etiqueta ?? r;

export const puedeAtender = (r: Rol) => r === "admin" || r === "supervisor" || r === "tecnico";
export const puedeSolicitar = (r: Rol) => r !== "lector" && r !== "gerente" && r !== "almacenista" && r !== "planeador";
/** Ver el almacén de refacciones (existencias, movimientos y materiales). El técnico y los demás no lo ven por ahora. */
export const ROLES_ALMACEN: Rol[] = ["admin", "supervisor", "coordinador", "almacenista"];
export const puedeAlmacen = (r: Rol) => ROLES_ALMACEN.includes(r);
/** Rol con almacén solo en consulta: el planeador ve existencias para prever refacciones del plan, sin mover nada. */
export const ROLES_ALMACEN_CONSULTA: Rol[] = [...ROLES_ALMACEN, "planeador"];
export const puedeVerAlmacen = (r: Rol) => ROLES_ALMACEN_CONSULTA.includes(r);
/** Registrar movimientos y dar de alta o editar materiales. Debe coincidir con las políticas y funciones de la base. */
export const puedeMoverAlmacen = (r: Rol) => puedeAlmacen(r);
/**
 * Bandera de publicación del módulo de refacciones: mientras sea false, la sección solo aparece en el menú del
 * administrador (para probarla) y del almacenista (es su único espacio); los demás roles no la ven. La ruta /refacciones ya funciona para quien tenga
 * permiso. Cambiar a true al publicarlo a todos.
 */
export const REFACCIONES_VISIBLES = false;
/** Quienes ven Historial en el menú: Operaciones y el almacenista tienen su propio espacio. */
export const veHistorial = (r: Rol) => r !== "operaciones" && r !== "almacenista";
/** Almacenes, líneas, equipos, catálogos de falla y configuración: solo el administrador. */
export const puedeAdministrar = (r: Rol) => r === "admin";
export const esAdmin = (r: Rol) => r === "admin";
/** Asignar, reasignar y cancelar órdenes. */
export const puedeAsignar = (r: Rol) => r === "admin" || r === "supervisor" || r === "coordinador";
/** Cargar el plan de mantenimiento (Excel): administrador y planeador (debe coincidir con cargar_programa_anual en la base). */
export const puedePlanear = (r: Rol) => r === "admin" || r === "planeador";
/** Asignar los servicios del programa a técnicos y editar los planes (debe coincidir con private.asignar_programa). */
export const puedeAsignarPrograma = (r: Rol) => puedeAsignar(r) || r === "planeador";
/** Actualizar la etapa de compra de una orden (debe coincidir con private.actualizar_compra_orden en la base). */
export const puedeComprar = (r: Rol) => puedeAsignar(r) || r === "planeador";
/** Ver y llevar las acciones por hacer (cotizar, comprar, valorar, reparar): administrador, supervisor, coordinador y planeador. Debe coincidir con las políticas de acciones_pendientes. */
export const puedeAcciones = (r: Rol) => puedeComprar(r);
/**
 * Altas en cascada: cada nivel da de alta a los niveles de abajo .
 * Debe coincidir con private.roles_que_otorgo() en la base, que aplica lo mismo en el RLS.
 */
export const rolesQueOtorga = (r: Rol): Rol[] =>
  r === "admin" ? ROLES.map((x) => x.valor)
  : r === "gerente" ? ["coordinador", "supervisor", "tecnico", "operaciones", "lector"]
  // El almacenista solo lo da de alta el administrador (ROLES.map de arriba).
  : r === "coordinador" ? ["supervisor", "tecnico", "operaciones", "lector"]
  : r === "supervisor" ? ["tecnico", "operaciones"]
  : [];
/** Quienes pueden dar de alta a alguien. */
export const ROLES_GESTORES: Rol[] = ["admin", "gerente", "coordinador", "supervisor"];
/** Ver y administrar usuarios: solo a quienes podría dar de alta. */
export const puedeGestionarUsuarios = (r: Rol) => rolesQueOtorga(r).length > 0;

/** Secciones de la barra lateral según el rol (Operaciones ve su propio espacio, como en la app de Power Apps). */
export function pestanas(rol: Rol) {
  const base = "";
  if (rol === "operaciones") {
    return [
      { href: `${base}/ordenes`, texto: "Seguimiento" },
      { href: `${base}/registro`, texto: "Nueva solicitud" },
    ];
  }
  // El almacenista solo trabaja en el espacio de Almacén (ver pestanasAlmacen).
  if (rol === "almacenista") return [];
  const t = [
    { href: `${base}/resumen`, texto: "Resumen" },
    // Órdenes agrupa abiertas y cerradas (ver VistaOrdenes).
    { href: `${base}/ordenes`, texto: "Órdenes" },
    { href: `${base}/indicadores`, texto: "Indicadores" },
    { href: `${base}/analisis`, texto: "Análisis de falla" },
    { href: `${base}/planes`, texto: "Planes" },
  ];
  if (puedeAcciones(rol)) t.push({ href: `${base}/acciones`, texto: "Acciones" });
  if (puedeAdministrar(rol)) t.push({ href: `${base}/equipos`, texto: "Equipos" });
  return t;
}

/** Secciones del espacio de Almacén (Factory Warehouse). */
export const pestanasAlmacen = () => [
  { href: "/almacen", texto: "Dashboard" },
  { href: "/almacen/inventario", texto: "Inventario" },
  { href: "/almacen/transacciones", texto: "Transacciones" },
  { href: "/almacen/indicadores", texto: "Indicadores" },
  { href: "/almacen/alertas", texto: "Alertas críticas" },
  { href: "/almacen/etiquetas", texto: "Etiquetas QR" },
  { href: "/almacen/accesos", texto: "Accesos" },
];

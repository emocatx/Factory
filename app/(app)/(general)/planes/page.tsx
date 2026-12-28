import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { obtenerSesion } from "@/lib/sesion";
import { catalogos, todasLasPaginas } from "@/lib/datos";
import { esUuid } from "@/lib/filtros";
import { puedeAsignarPrograma, puedePlanear } from "@/lib/catalogos";
import { aDia, etiquetaTipo, familia, frecuencia, hoyMx, nTareas, ocurrencias, sumarDias } from "@/lib/planes";
import { hallazgosDe } from "@/lib/hallazgosDatos";
import { esSituacion, ETIQUETA_SITUACION, leerSemana, rangoSemana, semanaDe, type Situacion } from "@/lib/programa";
import { programaSituacion, responsablesPrograma, resumenPlanes, serviciosSemana, siguienteSemana } from "@/lib/programaDatos";
import { Aviso, Encabezado, Segmentado, Vacio } from "@/components/ui";
import { ListaSemana } from "./ListaSemana";
import { SemanaPlan } from "./SemanaPlan";
import { ResumenAnual, type Quien } from "./ResumenAnual";
import { MenuOpciones, VentanasPlanes } from "./Ventanas";
import { BotonHecho, SelectorAlmacen } from "./Controles";
import { VistaSemana } from "./VistaSemana";
import { ROLES_IMPRIMEN } from "@/lib/hojasRuta";
import { leerParte } from "@/lib/inmueble";
import type { MapeosGuardados } from "@/lib/plantillaFactory";
import type { PlanEquipo, PlanMantenimiento } from "@/lib/tipos";

export const metadata = { title: "Planes de mantenimiento" };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];
const diaSemana = (iso: string) => (new Date(aDia(iso)).getUTCDay() + 6) % 7; // 0 = lunes
const corta = (iso: string) => `${+iso.slice(8, 10)} ${MESES[+iso.slice(5, 7) - 1].slice(0, 3)}`;

type Entrada = { fecha: string; plan: string; tipo: PlanEquipo["tipo"]; ids: string[]; nombres: string[]; vencido: boolean };

export default async function Planes({
  searchParams,
}: {
  searchParams: Promise<{ almacen?: string; vista?: string; mes?: string; nuevo?: string; semana?: string; resp?: string; estatus?: string; parte?: string; anio?: string; situacion?: string; quien?: string; sem?: string }>;
}) {
  const { perfil } = await obtenerSesion();
  const f = await searchParams;
  const almacen = esUuid(f.almacen) ? f.almacen : "";
  const parte = leerParte(f.parte);
  const enlace = { ...(almacen ? { almacen } : {}), ...(parte ? { parte } : {}) };
  const vista = f.vista === "calendario" || f.vista === "semana" ? f.vista : "resumen";
  const anioPedido = /^20\d{2}$/.test(f.anio ?? "") ? Number(f.anio) : null;
  const situacion: Situacion | "" = esSituacion(f.situacion) ? f.situacion : "";
  const quien: Quien = f.quien === "propio" || f.quien === "proveedor" ? f.quien : "";
  const planear = puedePlanear(perfil.rol);
  const editar = puedeAsignarPrograma(perfil.rol);
  // Vista, conservando el almacén y la parte del plan elegidos (Resumen | Semana | Calendario).
  const segmentado = (actual: string) => (
    <Segmentado etiqueta="Vista" actual={actual} scroll={false}
      opciones={[
        { v: "resumen", t: "Resumen", href: `?${new URLSearchParams(enlace)}` },
        { v: "semana", t: "Semana", href: `?${new URLSearchParams({ ...enlace, vista: "semana" })}` },
        { v: "calendario", t: "Calendario", href: `?${new URLSearchParams({ ...enlace, vista: "calendario" })}` },
      ]} />
  );
  // Programa semanal: su propia consulta (no necesita los planes ni las asignaciones de abajo).
  if (vista === "semana") return <VistaSemana perfil={perfil} f={{ ...f, almacen }} segmentado={segmentado} />;
  const supabase = await createClient();

  const [{ data: planesData }, { data: todas }, cat, { data: empresa }, anual] = await Promise.all([
    supabase.from("planes_mantenimiento").select("id_plan, nombre, tipo, cada_dias, tareas, activo").order("nombre"),
    todasLasPaginas<PlanEquipo>((d, h) => supabase.from("v_plan_equipos").select("*").order("proximo").order("id").range(d, h)),
    catalogos(),
    // formatos de Excel que la empresa ya unió a la plantilla Factory (solo los usa el administrador)
    perfil.rol === "admin" ? supabase.from("tenants").select("mapeos_importacion").maybeSingle() : Promise.resolve({ data: null }),
    vista === "resumen" ? resumenPlanes(almacen) : null,
  ]);
  const planes = (planesData ?? []) as PlanMantenimiento[];

  // Alcance: un almacén o toda la empresa.
  const equipos = almacen ? cat.equipos.filter((e) => e.id_almacen === almacen) : cat.equipos;
  // `catalogos` solo trae equipos: un servicio de algo que no está ahí es un trabajo de inmueble.
  const idsEquipos = new Set(cat.equipos.map((e) => e.id_equipo));
  const asig = todas.filter((a) => (!almacen || a.id_almacen === almacen) && (!parte || idsEquipos.has(a.id_equipo) === (parte === "equipos")));
  const nombreAlcance = cat.almacenes.find((a) => a.id_almacen === almacen)?.nombre_almacen ?? "Todas las plantas";
  const porAlmacen = new Map<string, number>();
  for (const e of cat.equipos) porAlmacen.set(e.id_almacen, (porAlmacen.get(e.id_almacen) ?? 0) + 1);
  const opcionesAlmacen = [
    { valor: "", etiqueta: `Todos · ${cat.equipos.length} equipos` },
    ...cat.almacenes.filter((a) => porAlmacen.has(a.id_almacen)).map((a) => ({ valor: a.id_almacen, etiqueta: `${a.nombre_almacen} · ${porAlmacen.get(a.id_almacen)} equipos` })),
  ];
  const qs = (extra: Record<string, string>) => "?" + new URLSearchParams(Object.entries({ almacen, parte, ...extra }).filter(([, v]) => v)).toString();

  const hoy = hoyMx();
  const conFecha = asig.filter((a) => a.dias_restantes !== null);
  const vencidos = conFecha.filter((a) => a.dias_restantes! < 0);
  const conPlan = new Set(asig.map((a) => a.id_equipo));
  const sinPlan = equipos.filter((e) => !conPlan.has(e.id_equipo)).length;
  // Lo que el análisis de falla sugiere convertir en preventivo (motor de hallazgos, lib/hallazgos.ts).
  const sugerencias = (await hallazgosDe({ rol: perfil.rol, alcance: nombreAlcance, almacen: almacen || null, de: "planes" }))
    .filter((h) => h.regla === "repetitiva");

  // Año que se ve: el que se pidió, el actual o, si no tiene plan, el más reciente. De octubre en adelante se ofrece subir
  // el del año siguiente; antes, el del año en curso si falta.
  const hoyAnio = +hoy.slice(0, 4);
  const conPrograma = new Set((anual?.filas ?? []).map((x) => x.anio));
  const anio = anioPedido && conPrograma.has(anioPedido) ? anioPedido : conPrograma.has(hoyAnio) || !conPrograma.size ? hoyAnio : Math.max(...conPrograma);
  const toca = +hoy.slice(5, 7) >= 10 ? hoyAnio + 1 : hoyAnio;
  const ofrecer = conPrograma.has(toca) ? null : toca;
  const enlaceResumen = (x: Record<string, string>) => qs({ ...(anioPedido ? { anio: String(anio) } : {}), situacion, quien, ...x });
  // Preventivos de la semana: la que se pidió, la actual o, si no toca nada, la siguiente con servicios de este plan.
  const filtroSemana = { almacen, parte, proveedor: quien ? quien === "proveedor" : undefined };
  const verSemana = async () => {
    if (!conPrograma.has(anio) || anio < hoyAnio) return null;
    const actual = semanaDe(hoy);
    const lunes = rangoSemana(actual.anio, actual.semana)!.desde;
    const inicio = anio > hoyAnio && lunes < `${anio}-01-01` ? `${anio}-01-01` : lunes;
    const semana = leerSemana(f.sem) ?? (await siguienteSemana(inicio, filtroSemana)) ?? actual;
    const [servicios, hojas] = await Promise.all([
      serviciosSemana(semana, filtroSemana),
      supabase.from("hojas_ruta").select("id_hoja, categoria, patron_nombre, periodo").eq("activa", true),
    ]);
    return { semana, filas: servicios.filas, error: !!servicios.error || !!hojas.error, hojas: hojas.data ?? [] };
  };
  const deLaSemana = verSemana();
  const [lista, responsables] = situacion && conPrograma.has(anio)
    ? await Promise.all([
        programaSituacion({ anio, situacion, almacen, parte, proveedor: quien ? quien === "proveedor" : undefined }),
        editar ? responsablesPrograma() : [],
      ])
    : [null, []];

  const laSemana = await deLaSemana;

  // Tabla de planes con alcance: los que tienen equipos aquí, más los nuevos sin asignar.
  const filasPlan = planes.map((pl) => {
    const suyas = asig.filter((a) => a.id_plan === pl.id_plan);
    const conDias = suyas.filter((a) => a.dias_restantes !== null).sort((a, b) => a.dias_restantes! - b.dias_restantes!);
    const alDia = suyas.filter((a) => a.ultimo_servicio && (a.dias_restantes ?? 0) >= 0).length;
    return { pl, suyas, siguiente: conDias[0] ?? null, alDia, global: todas.some((a) => a.id_plan === pl.id_plan) };
  }).filter((x) => x.suyas.length || !x.global);

  // Esta semana: vencidos (hoy, atrasados) y lo que toca en los próximos 7 días, agrupado por día y plan.
  const finSemana = sumarDias(hoy, 6);
  const semana = new Map<string, Entrada>();
  const agregar = (fecha: string, a: PlanEquipo, vencido: boolean) => {
    const k = `${fecha}|${a.id_plan}|${vencido}`;
    const e = semana.get(k) ?? { fecha, plan: a.plan, tipo: a.tipo, ids: [], nombres: [], vencido };
    e.ids.push(a.id); e.nombres.push(a.nombre_equipo);
    semana.set(k, e);
  };
  for (const a of vencidos) agregar(hoy, a, true);
  for (const a of conFecha) for (const d of ocurrencias(a, hoy, finSemana)) agregar(d, a, false);
  const entradas = [...semana.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(b.vencido) - Number(a.vencido));

  return (
    <VentanasPlanes key={f.nuevo ?? ""} editar={editar} planear={planear} planes={planes} mapeos={(empresa?.mapeos_importacion ?? {}) as MapeosGuardados}
      sinSugerencia={`/planes${qs({ anio: f.anio ?? "" })}`}
      sugerencia={f.nuevo ? { nombre: f.nuevo.slice(0, 80), tipo: "inspeccion", cada: 7 } : undefined}
      asignar={{
        almacenes: cat.almacenes, almacenInicial: almacen,
        // solo quien puede asignar recibe la lista de equipos
        asignados: editar ? todas.reduce<Record<string, string[]>>((m, a) => ((m[a.id_plan] ??= []).push(a.id_equipo), m), {}) : {},
        equipos: editar ? cat.equipos.map((e) => ({ id: e.id_equipo, nombre: e.nombre_equipo, sap: e.sap_id, serie: e.serie, id_almacen: e.id_almacen })) : [],
      }}>
      <Encabezado titulo="Planes de mantenimiento" sub="Cómo va el plan del año y qué falta.">
        <MenuOpciones editar={editar} planear={planear} />
        <SelectorAlmacen valor={almacen} parte={parte} opciones={opcionesAlmacen}
          fijos={vista === "resumen" ? { anio: f.anio ?? "", situacion, quien } : { vista, mes: f.mes ?? "" }} />
        {segmentado(vista)}
      </Encabezado>

      {vista === "calendario" ? (
        <Calendario asig={asig} mes={/^\d{4}-\d{2}$/.test(f.mes ?? "") ? f.mes! : hoy.slice(0, 7)} hoy={hoy} qs={qs} alcance={nombreAlcance} />
      ) : (
        <>
          {anual?.error === "migracion" ? (
            <Vacio titulo="El resumen se activa al aplicar la actualización de la base">Mientras tanto, el programa se ve en Semana y Calendario.</Vacio>
          ) : anual?.error ? (
            <Aviso tono="paro">No se pudo cargar el resumen. Vuelve a intentarlo en unos minutos.</Aviso>
          ) : (
            <ResumenAnual filas={anual?.filas ?? []} anio={anio} hoyAnio={hoyAnio} ofrecer={ofrecer} parte={parte} quien={quien} situacion={situacion}
              enlace={enlaceResumen} planear={planear} editar={editar} alcance={almacen ? nombreAlcance : "ninguna planta"}
              semana={laSemana && (
                <SemanaPlan {...laSemana} hoy={hoy} enlace={enlaceResumen} planear={planear} imprime={(ROLES_IMPRIMEN as readonly string[]).includes(perfil.rol)}
                  filtros={Object.fromEntries(Object.entries({ almacen, parte, quien }).filter(([, v]) => v))} />
              )}>
              {situacion && lista && (
                <section aria-labelledby="lista-situacion" className="caja-panel">
                  <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
                    <div>
                      <h2 id="lista-situacion" className="text-[20px] font-semibold">{ETIQUETA_SITUACION[situacion]} · {lista.total.toLocaleString("es-MX")}</h2>
                      {lista.total > lista.filas.length && (
                        <p className="mt-0.5 text-[14px] text-suave">Se muestran los {lista.filas.length} más antiguos. Elige una planta para acotar.</p>
                      )}
                    </div>
                    <Link href={enlaceResumen({ situacion: "" })} scroll={false} className="btn-sec min-h-10 px-4 text-[14px]">Cerrar</Link>
                  </div>
                  {lista.error ? <div className="px-5 pb-5"><Aviso tono="paro">No se pudo cargar la lista. Vuelve a intentarlo en unos minutos.</Aviso></div> : (
                    <ListaSemana key={`${anio}${situacion}${almacen}${parte}${quien}`} id="situacion" filas={lista.filas} agrupar="semana" hoy={hoy} yo={perfil.id}
                      editor={editar} cambia={editar || perfil.rol === "tecnico"} filtrado
                      responsables={responsables.map((r) => ({ valor: r.id, etiqueta: r.id === perfil.id ? `${r.nombre} (yo)` : r.nombre, detalle: r.rol === "tecnico" ? "Técnico" : "Supervisor" }))} />
                  )}
                </section>
              )}
            </ResumenAnual>
          )}

          {sugerencias.map((h) => (
            <div key={h.clave} className="entrar entrar-3 mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-caja bg-info-suave px-6 py-4 text-[15px] text-info-texto">
              <p className="min-w-0 flex-1">
                <strong className="font-semibold">Sugerido desde el análisis de falla:</strong>{" "}
                {h.texto.charAt(0).toLowerCase() + h.texto.slice(1)} {h.porque}
              </p>
              {h.accion && <Link href={h.accion.href} className="font-semibold hover:underline">{h.accion.texto} ›</Link>}
            </div>
          ))}

          {/* El catálogo: qué servicios hay, cada cuánto y a qué equipos. Abierto solo cuando no hay plan anual y sí servicios a mano. */}
          {filasPlan.length > 0 && (
            <details className="entrar entrar-3 caja-panel group mt-4 overflow-hidden" open={!conPrograma.size && !anual?.error}>
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
                <span>
                  <span className="block text-[17px] font-semibold">Servicios y frecuencias</span>
                  <span className="block text-[14px] text-suave">
                    {filasPlan.length} servicio{filasPlan.length === 1 ? "" : "s"}
                    {sinPlan ? ` · ${sinPlan} de ${equipos.length} equipos sin ninguno` : " · todos los equipos tienen al menos uno"}
                  </span>
                </span>
                <span aria-hidden="true" className="text-suave transition-transform group-open:rotate-180">⌄</span>
              </summary>
              <div className="grid items-start border-t border-papel lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-[14px]">
                    <thead className="text-left text-[13px] text-suave">
                      <tr>{["Plan", "Frecuencia", "Equipos", "Próxima", "Avance del ciclo"].map((t) => <th key={t} className="px-5 pb-2 pt-4 font-medium">{t}</th>)}</tr>
                    </thead>
                    <tbody>
                      {filasPlan.map(({ pl, suyas, siguiente, alDia }) => {
                        const pct = suyas.length ? Math.round((100 * alDia) / suyas.length) : 0;
                        const d = siguiente?.dias_restantes ?? null;
                        return (
                          <tr key={pl.id_plan} className="border-t border-papel">
                            <td className="px-5 py-3">
                              <p className="font-semibold">{pl.nombre}</p>
                              <p className="text-[13px] text-suave">{etiquetaTipo(pl.tipo)}{nTareas(pl.tareas) ? ` · ${nTareas(pl.tareas)} tareas` : ""}</p>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3">{frecuencia(pl.cada_dias)}</td>
                            <td className="whitespace-nowrap px-5 py-3">{suyas.length ? familia(suyas.map((a) => a.nombre_equipo)) : "Sin equipos"}</td>
                            <td className="whitespace-nowrap px-5 py-3">
                              {d === null ? <span className="chip bg-panel-2 text-suave">Sin fecha</span>
                                : d < 0 ? <span className="chip bg-paro-suave text-paro-texto">Vencido · {-d} día{d === -1 ? "" : "s"}</span>
                                : <span className={`chip ${d <= 7 ? "bg-alerta-suave text-alerta-texto" : "bg-ok-suave text-ok-texto"}`}>{d === 0 ? "Hoy" : corta(siguiente!.proximo!)}</span>}
                            </td>
                            <td className="w-48 px-5 py-3">
                              <div className="flex justify-between text-[13px] text-suave">
                                <span>{pl.tipo === "proveedor" && pl.cada_dias === null ? "Sin seguimiento" : !suyas.length || !suyas.some((a) => a.ultimo_servicio) ? "Nuevo" : `${alDia} de ${suyas.length}`}</span>
                                <span>{pct}%</span>
                              </div>
                              <div className="mt-1.5 h-1.5 rounded-full bg-papel" role="presentation">
                                <div className={`h-full rounded-full ${pct === 100 ? "bg-ok" : "bg-azul"}`} style={{ width: `${pct}%` }} />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <aside className="border-t border-papel p-5 lg:border-l lg:border-t-0">
                  <h3 className="text-[17px] font-semibold">Próximos 7 días</h3>
                  <p className="mt-0.5 text-[13px] text-suave">{corta(hoy)} – {corta(finSemana)}</p>
                  {entradas.length === 0 ? (
                    <p className="py-8 text-center text-[15px] text-suave">Nada programado esta semana.</p>
                  ) : (
                    <ul className="mt-3">
                      {entradas.slice(0, 8).map((e) => (
                        <li key={`${e.fecha}${e.plan}${e.vencido}`} className="flex items-start gap-4 border-t border-papel py-3">
                          <div className="w-9 shrink-0 text-center">
                            <p className="text-[11px] text-suave">{DIAS[diaSemana(e.fecha)]}</p>
                            <p className="text-[20px] font-semibold leading-tight tabular-nums">{+e.fecha.slice(8, 10)}</p>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-semibold leading-snug">{e.plan}{e.vencido ? " (atrasado)" : ""}</p>
                            <p className="truncate text-[12px] text-suave" title={e.nombres.join(", ")}>
                              {e.nombres.slice(0, 3).join(", ")}{e.nombres.length > 3 ? ` y ${e.nombres.length - 3} más` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <span className={`chip ${e.vencido ? "bg-paro-suave text-paro-texto" : "bg-panel-2 text-suave"}`}>{e.vencido ? "Vencido" : "Programado"}</span>
                            {editar && (e.vencido || e.fecha === hoy) && <BotonHecho ids={e.ids} />}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link href={qs({ vista: "calendario" })} scroll={false} className="btn-sec mt-4 w-full">Ver calendario del mes</Link>
                </aside>
              </div>
            </details>
          )}
        </>
      )}
    </VentanasPlanes>
  );
}

/** Mes en cuadrícula (lunes a domingo) con los servicios proyectados de cada día; vencidos en rojo. */
function Calendario({ asig, mes, hoy, qs, alcance }: {
  asig: PlanEquipo[]; mes: string; hoy: string; qs: (extra: Record<string, string>) => string; alcance: string;
}) {
  const primero = `${mes}-01`;
  const [a, m] = [+mes.slice(0, 4), +mes.slice(5, 7)];
  const ultimo = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  const otroMes = (d: number) => new Date(Date.UTC(a, m - 1 + d, 1)).toISOString().slice(0, 7);
  const porDia = new Map<string, Map<string, { n: number; vencido: boolean }>>();
  for (const x of asig) {
    for (const d of ocurrencias(x, primero, ultimo)) {
      const dia = porDia.get(d) ?? new Map();
      const e = dia.get(x.plan) ?? { n: 0, vencido: false };
      e.n++; e.vencido ||= d < hoy;
      porDia.set(d, dia.set(x.plan, e));
    }
  }
  const vacios = diaSemana(primero);
  const dias = Array.from({ length: +ultimo.slice(8, 10) }, (_, i) => sumarDias(primero, i));

  return (
    <section className="entrar entrar-2 caja-panel p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold">{MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1)} {a} · {alcance}</h2>
        <div className="flex gap-2">
          <Link href={qs({ vista: "calendario", mes: otroMes(-1) })} scroll={false} className="btn-sec min-h-10 px-4" aria-label="Mes anterior">‹</Link>
          <Link href={qs({ vista: "calendario" })} scroll={false} className="btn-sec min-h-10 px-4 text-[15px]">Hoy</Link>
          <Link href={qs({ vista: "calendario", mes: otroMes(1) })} scroll={false} className="btn-sec min-h-10 px-4" aria-label="Mes siguiente">›</Link>
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[760px] grid-cols-7 gap-px overflow-hidden rounded-[var(--radius-control)] bg-papel">
          {DIAS.map((d) => <div key={d} className="bg-panel px-2 py-2 text-center text-[11px] font-medium text-suave">{d}</div>)}
          {Array.from({ length: vacios }, (_, i) => <div key={`v${i}`} className="bg-panel/60" />)}
          {dias.map((d) => {
            const items = [...(porDia.get(d) ?? new Map())];
            return (
              <div key={d} className={`min-h-24 bg-panel p-2 ${d === hoy ? "ring-2 ring-inset ring-azul" : ""}`}>
                <p className={`text-[13px] tabular-nums ${d === hoy ? "font-semibold text-azul" : "text-suave"}`}>{+d.slice(8, 10)}</p>
                <ul className="mt-1 space-y-1">
                  {items.slice(0, 3).map(([plan, e]) => (
                    <li key={plan} title={`${plan}: ${e.n} equipo${e.n === 1 ? "" : "s"}`}
                      className={`truncate rounded-md px-1.5 py-0.5 text-[11px] ${e.vencido ? "bg-paro-suave text-paro-texto" : "bg-info-suave text-info-texto"}`}>
                      {e.n} · {plan}
                    </li>
                  ))}
                  {items.length > 3 && <li className="text-[11px] text-suave">+{items.length - 3} más</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

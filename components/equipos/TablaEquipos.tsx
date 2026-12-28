"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Aviso, ChipEquipo, Segmentado, Vacio } from "@/components/ui";
import { Desplegable } from "@/components/Desplegable";
import { IcoAlmacen } from "@/components/Iconos";
import { Dialogo } from "@/components/refacciones/Dialogo";
import { cambiarBaja, guardarEquipo, trasladarEquipos, type ResultadoEquipo } from "@/app/(app)/(general)/equipos/acciones";
import { PROPIEDADES } from "@/lib/equipos";
import { CATEGORIAS, type Categoria } from "@/lib/planAnual";
import type { Equipo } from "@/lib/tipos";

const EVENTO_NUEVO_EQUIPO = "factory:nuevo-equipo";
type Planta = { id: string; nombre: string };
type Vista = "datos" | "planta";
type Estatus = "activos" | "todos" | "baja";
export type FiltrosEquipos = { q: string; planta: string; propiedad: string; estatus: Estatus; sinSap: boolean; tipo: string };

const SIN_TIPO = "sin_tipo";
const claveTipo = (e: Equipo) => e.categoria || SIN_TIPO;
const nombreTipo = (c: string) => c === SIN_TIPO ? "Sin tipo" : CATEGORIAS[c as Categoria] ?? c;

const ESTATUS: { valor: Estatus; etiqueta: string }[] = [
  { valor: "activos", etiqueta: "Activos" }, { valor: "todos", etiqueta: "Con bajas" }, { valor: "baja", etiqueta: "Solo bajas" },
];
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Acción azul del encabezado de Equipos: abre la ventana de alta que vive en la lista. */
export function BotonNuevoEquipo() {
  return (
    <button type="button" className="btn-primario min-h-11" onClick={() => window.dispatchEvent(new Event(EVENTO_NUEVO_EQUIPO))}>
      Nuevo equipo
    </button>
  );
}

/**
 * Lista de equipos con filtros que responden al escribir. Tocar un equipo abre su ventana (datos, cambio de planta y
 * baja al pie). "Seleccionar" muestra casillas y una barra para mover un grupo a otra planta.
 */
export function TablaEquipos({ equipos, plantas, abiertas, gastos, inicial, editarId }: {
  equipos: Equipo[]; plantas: Planta[];
  /** Órdenes abiertas por equipo. */
  abiertas: Record<string, number>;
  /** Gasto en refacciones de los últimos 12 meses por equipo. */
  gastos: Record<string, { importe: number; salidas: number }>;
  inicial: FiltrosEquipos;
  /** ?editar= en la dirección: la ventana abre con ese equipo. */
  editarId?: string;
}) {
  const [f, setF] = useState<FiltrosEquipos>(inicial);
  const [abierto, setAbierto] = useState<Equipo | "nuevo" | null>(() => equipos.find((e) => e.id_equipo === editarId) ?? null);
  const [vista, setVista] = useState<Vista>("datos");
  const [aviso, setAviso] = useState<string>();
  const [seleccionando, setSeleccionando] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [destinoVarios, setDestinoVarios] = useState("");
  const [errorVarios, setErrorVarios] = useState<string>();
  const [pend, start] = useTransition();
  const nombrePlanta = useMemo(() => new Map(plantas.map((p) => [p.id, p.nombre])), [plantas]);
  const porId = useMemo(() => new Map(equipos.map((e) => [e.id_equipo, e])), [equipos]);

  useEffect(() => {
    const abrirNuevo = () => { setAviso(undefined); setVista("datos"); setAbierto("nuevo"); };
    window.addEventListener(EVENTO_NUEVO_EQUIPO, abrirNuevo);
    return () => window.removeEventListener(EVENTO_NUEVO_EQUIPO, abrirNuevo);
  }, []);

  // Los filtros viajan en la dirección (sin recargar): Atrás y Actualizar los conservan.
  useEffect(() => {
    const u = new URL(window.location.href);
    const poner = (k: string, v: string) => { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); };
    poner("q", f.q.trim()); poner("planta", f.planta); poner("propiedad", f.propiedad);
    poner("estatus", f.estatus === "activos" ? "" : f.estatus); poner("sap", f.sinSap ? "pendiente" : ""); poner("tipo", f.tipo);
    u.searchParams.delete("editar"); u.searchParams.delete("bajas");
    window.history.replaceState(window.history.state, "", u);
  }, [f]);

  // Lo que se ve: búsqueda y filtros, sin contar "falta SAP" (es el filtro rápido de los conteos).
  const sinTipo = useMemo(() => {
    const t = normal(f.q.trim());
    return equipos.filter((e) =>
      (f.estatus === "todos" || (f.estatus === "baja" ? e.estatus === "baja" : e.estatus !== "baja"))
      && (!f.planta || e.id_almacen === f.planta)
      && (!f.propiedad || e.propiedad === f.propiedad)
      && (!t || [e.nombre_equipo, e.sap_id, e.serie, e.clave_id, e.modelo, e.fabricante].some((v) => v && normal(v).includes(t))));
  }, [equipos, f.q, f.planta, f.propiedad, f.estatus]);
  const base = useMemo(() => f.tipo ? sinTipo.filter((e) => claveTipo(e) === f.tipo) : sinTipo, [sinTipo, f.tipo]);
  const visibles = f.sinSap ? base.filter((e) => !e.sap_id) : base;
  const hayFiltro = !!(f.q.trim() || f.planta || f.propiedad || f.estatus !== "activos" || f.sinSap || f.tipo);
  // Vista general: una tarjeta por tipo de equipo. Al buscar o elegir un tipo se pasa a la lista.
  const verTipos = !f.tipo && !f.q.trim();
  const tarjetas = useMemo(() => {
    const m = new Map<string, { clave: string; n: number; paro: number; sinSap: number; plantas: Set<string> }>();
    for (const e of f.sinSap ? sinTipo.filter((x) => !x.sap_id) : sinTipo) {
      const c = claveTipo(e);
      const t = m.get(c) ?? { clave: c, n: 0, paro: 0, sinSap: 0, plantas: new Set<string>() };
      t.n++; if (e.estatus === "en_paro") t.paro++; if (!e.sap_id) t.sinSap++; t.plantas.add(e.id_almacen);
      m.set(c, t);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || nombreTipo(a.clave).localeCompare(nombreTipo(b.clave), "es"));
  }, [sinTipo, f.sinSap]);
  const opcionesTipo = useMemo(() => {
    const claves = [...new Set(equipos.map(claveTipo))].sort((a, b) => nombreTipo(a).localeCompare(nombreTipo(b), "es"));
    return [{ valor: "", etiqueta: "Todos" }, ...claves.map((c) => ({ valor: c, etiqueta: nombreTipo(c) }))];
  }, [equipos]);
  const pendientesSap = base.filter((e) => !e.sap_id).length;
  const conteoPropiedad = PROPIEDADES.map((x) => ({ ...x, n: visibles.filter((e) => e.propiedad === x.valor).length })).filter((x) => x.n > 0);

  function cambiar(p: Partial<FiltrosEquipos>) {
    if (p.tipo !== undefined) salirSeleccion();
    setF((x) => ({ ...x, ...p }));
  }

  function abrir(e: Equipo) {
    if (seleccionando) { alternarSel(e.id_equipo); return; }
    setAviso(undefined);
    setVista("datos");
    setAbierto(e);
  }

  function alternarSel(id: string) {
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  function salirSeleccion() { setSeleccionando(false); setSel(new Set()); setDestinoVarios(""); setErrorVarios(undefined); }

  // "8 de CDN 1 y 4 de CDN 3": de dónde salen los elegidos, para revisar antes de mover.
  const origenes = useMemo(() => {
    const c = new Map<string, number>();
    for (const id of sel) { const e = porId.get(id); if (e) c.set(e.id_almacen, (c.get(e.id_almacen) ?? 0) + 1); }
    const partes = [...c].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${n} de ${nombrePlanta.get(id) ?? "—"}`);
    return partes.length > 3 ? `${partes.slice(0, 3).join(", ")} y ${partes.length - 3} plantas más` : partes.join(", ").replace(/, ([^,]*)$/, " y $1");
  }, [sel, porId, nombrePlanta]);
  const abiertasSel = [...sel].reduce((s, id) => s + (abiertas[id] ?? 0), 0);

  function moverVarios() {
    setErrorVarios(undefined);
    start(async () => {
      const r = await trasladarEquipos([...sel], destinoVarios);
      if (!r.ok) { setErrorVarios(r.mensaje); return; }
      setAviso(r.mensaje);
      salirSeleccion();
    });
  }

  function terminado(r: ResultadoEquipo) {
    setAviso(r.mensaje);
    setAbierto(null);
  }

  /** Al escribir en el alta un SAP o una serie que ya existen, se abre ese equipo en vez de duplicarlo. */
  function buscarExistente(campo: "sap_id" | "serie", valor: string) {
    const v = normal(valor.trim());
    if (!v) return;
    const e = equipos.find((x) => x[campo] && normal(x[campo]!) === v);
    if (!e) return;
    setVista("datos");
    setAbierto(e);
    setAviso(`${campo === "sap_id" ? "El SAP" : "La serie"} ${valor.trim()} ya es de ${e.nombre_equipo}: se abrieron sus datos.`);
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="min-w-0 flex-1 basis-full sm:basis-64">
          <span className="sr-only">Buscar por descripción, SAP, serie, modelo o fabricante</span>
          <input type="search" value={f.q} onChange={(e) => cambiar({ q: e.target.value })} className="campo min-h-11"
            placeholder="Buscar por descripción, SAP, serie, modelo o fabricante" />
        </label>
        <Desplegable compacto etiqueta="Planta" value={f.planta} onChange={(v) => cambiar({ planta: v })} buscar
          opciones={[{ valor: "", etiqueta: "Todas" }, ...plantas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))]} />
        <Desplegable compacto etiqueta="Tipo" value={f.tipo} onChange={(v) => cambiar({ tipo: v })} buscar opciones={opcionesTipo} />
        <Desplegable compacto etiqueta="Propiedad" value={f.propiedad} onChange={(v) => cambiar({ propiedad: v })}
          opciones={[{ valor: "", etiqueta: "Todas" }, ...PROPIEDADES]} />
        <Desplegable compacto etiqueta="Estatus" value={f.estatus} onChange={(v) => cambiar({ estatus: v as Estatus })} opciones={ESTATUS} />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-suave" aria-live="polite">
          <span><span className="text-[17px] font-semibold tabular-nums text-tinta">{visibles.length.toLocaleString("es-MX")}</span> {visibles.length === 1 ? "equipo" : "equipos"}
            {verTipos && <> en <span className="font-semibold tabular-nums text-tinta">{tarjetas.length}</span> {tarjetas.length === 1 ? "tipo" : "tipos"}</>}
            {f.tipo && <> de <span className="font-semibold text-tinta">{nombreTipo(f.tipo).toLowerCase()}</span></>}
          </span>
          {conteoPropiedad.length > 1 && conteoPropiedad.map((x) => (
            <span key={x.valor}><span className="font-semibold tabular-nums text-tinta">{x.n.toLocaleString("es-MX")}</span> {x.etiqueta.toLowerCase()}</span>
          ))}
          {(pendientesSap > 0 || f.sinSap) && (
            <button type="button" aria-pressed={f.sinSap} onClick={() => cambiar({ sinSap: !f.sinSap })}
              className={`chip min-h-10 cursor-pointer px-3 text-[14px] ${f.sinSap ? "bg-alerta text-sobre-tinta" : "bg-alerta-suave text-alerta-texto hover:opacity-90"}`}>
              {pendientesSap.toLocaleString("es-MX")} por dar de alta en SAP{f.sinSap ? " ×" : ""}
            </button>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {aviso && <span role="status" className="chip bg-ok-suave text-ok-texto">{aviso}</span>}
          {f.tipo && !seleccionando && <button type="button" className="btn-sec min-h-10 px-4 text-[15px]" onClick={() => cambiar({ tipo: "" })}>← Todos los tipos</button>}
          {!verTipos && visibles.length > 1 && (seleccionando
            ? <button type="button" className="btn-sec min-h-10 px-4 text-[15px]" onClick={salirSeleccion}>Terminar</button>
            : <button type="button" className="btn-sec min-h-10 px-4 text-[15px]" onClick={() => { setAviso(undefined); setSeleccionando(true); }}>Seleccionar</button>)}
        </div>
      </div>

      {visibles.length === 0 ? (
        <Vacio titulo={hayFiltro ? "Sin coincidencias" : "Aún no hay equipos"}
          accion={hayFiltro
            ? <button type="button" className="btn-sec min-h-11" onClick={() => setF({ q: "", planta: "", propiedad: "", estatus: "activos", sinSap: false, tipo: "" })}>Quitar filtros</button>
            : undefined}>
          {hayFiltro ? "Ningún equipo cumple la búsqueda y los filtros." : "Da de alta el primero con Nuevo equipo o cárgalos desde Excel con Importar."}
        </Vacio>
      ) : verTipos ? (
        <ul className="entrar grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {tarjetas.map((t) => (
            <li key={t.clave}>
              <button type="button" onClick={() => cambiar({ tipo: t.clave })} aria-label={`${nombreTipo(t.clave)}: ${t.n} equipos. Ver la lista`}
                className="caja-panel flex h-full w-full cursor-pointer flex-col p-5 text-left transition-colors hover:bg-panel-2">
                <span className="mb-2 block text-[13px] text-suave">{nombreTipo(t.clave)}</span>
                <span className="cifra">{t.n.toLocaleString("es-MX")}</span>
                <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3 text-[13px] text-suave">
                  {t.paro > 0 && <span className="chip bg-paro-suave text-paro-texto">{t.paro} en Mantto</span>}
                  {t.sinSap > 0 && <span className="chip bg-alerta-suave text-alerta-texto">{t.sinSap} sin SAP</span>}
                  {plantas.length > 1 && <span>{t.plantas.size === 1 ? nombrePlanta.get([...t.plantas][0]) : `${t.plantas.size} plantas`}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="caja-panel overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,1fr)_170px_120px] gap-3 px-5 pb-2 pt-4 text-[14px] text-suave sm:grid">
            <span className={seleccionando ? "pl-9" : ""}>Equipo</span><span>Planta</span><span>Estatus</span>
          </div>
          {seleccionando && (
            <label className="flex min-h-11 cursor-pointer items-center gap-4 border-b border-borde px-5 text-[14px] text-suave">
              <input type="checkbox" className="h-5 w-5" checked={visibles.every((e) => sel.has(e.id_equipo))}
                onChange={(ev) => setSel(ev.target.checked ? new Set([...sel, ...visibles.map((e) => e.id_equipo)]) : new Set([...sel].filter((id) => !visibles.some((e) => e.id_equipo === id))))} />
              Elegir los {visibles.length.toLocaleString("es-MX")} que se ven
            </label>
          )}
          <ul>
            {visibles.map((e) => {
              const elegido = sel.has(e.id_equipo);
              const n = abiertas[e.id_equipo] ?? 0;
              return (
                <li key={e.id_equipo} className={`flex items-center ${elegido ? "bg-panel-2" : "odd:bg-papel/60"} ${e.estatus === "baja" ? "text-suave" : ""}`}>
                  {seleccionando && (
                    <input type="checkbox" checked={elegido} onChange={() => alternarSel(e.id_equipo)} className="ml-5 h-5 w-5 shrink-0"
                      aria-label={`Seleccionar ${e.nombre_equipo}`} />
                  )}
                  <button type="button" onClick={() => abrir(e)}
                    className="grid min-h-14 min-w-0 flex-1 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-3 pl-5 pr-4 text-left hover:bg-panel-2 sm:grid-cols-[minmax(0,1fr)_170px_120px]">
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {e.nombre_equipo}
                        {e.propiedad !== "propio" && <span className="chip ml-2 bg-panel-2 align-middle text-[12px] text-tinta">{e.propiedad === "renta" ? "Renta" : "Leasing"}</span>}
                      </span>
                      <span className="block text-[13px] text-suave sm:truncate">
                        {e.sap_id ? <span className="font-mono">SAP {e.sap_id}</span> : <span className="chip bg-alerta-suave text-[12px] text-alerta-texto">Falta alta SAP</span>}
                        {[e.serie && `Serie ${e.serie}`, e.modelo, e.fabricante].filter(Boolean).map((v) => <span key={v} className="font-mono"> · {v}</span>)}
                        <span className="sm:hidden"> · {nombrePlanta.get(e.id_almacen)}</span>
                      </span>
                    </span>
                    <span className="hidden truncate sm:block">{nombrePlanta.get(e.id_almacen)}</span>
                    <span className="flex flex-col items-end gap-1 sm:items-start">
                      <ChipEquipo e={e.estatus} />
                      {n > 0 && e.estatus !== "baja" && <span className="text-[12px] text-paro-texto">{n} {n === 1 ? "orden abierta" : "órdenes abiertas"}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {seleccionando && (
        <div className="entrar sticky bottom-3 z-10 mt-3 flex flex-wrap items-end gap-3 rounded-[18px] bg-panel-2 p-4 shadow-[0_8px_40px_rgb(0_0_0/0.25)]">
          <div className="w-full text-[15px]">
            <p><span className="font-semibold tabular-nums">{sel.size.toLocaleString("es-MX")}</span> {sel.size === 1 ? "equipo elegido" : "equipos elegidos"}{origenes && <span className="text-suave">: {origenes}</span>}</p>
            {abiertasSel > 0 && <p className="text-[13px] text-alerta-texto">Hay {abiertasSel === 1 ? "una orden abierta" : `${abiertasSel} órdenes abiertas`} entre los elegidos; conviene liberarlas antes de moverlos.</p>}
          </div>
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <label htmlFor="varios-destino" className="etiqueta">Mover a planta</label>
            <Desplegable id="varios-destino" value={destinoVarios} onChange={setDestinoVarios} placeholder="Elige la planta" compacto arriba buscar icono={<IcoAlmacen />}
              opciones={plantas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))} />
          </div>
          <button type="button" className="btn-sec min-h-11" disabled={!sel.size} onClick={() => setSel(new Set())}>Quitar selección</button>
          <button type="button" className="btn-primario min-h-11" disabled={pend || !sel.size || !destinoVarios} aria-busy={pend} onClick={moverVarios}>
            {pend ? "Moviendo…" : "Mover"}
          </button>
          {errorVarios && <div className="w-full"><Aviso tono="paro">{errorVarios}</Aviso></div>}
        </div>
      )}

      <Dialogo abierto={!!abierto} alCerrar={() => setAbierto(null)} titulo={abierto === "nuevo" ? "Nuevo equipo" : abierto?.nombre_equipo ?? ""}>
        {abierto === "nuevo" && (
          <FormDatos plantas={plantas} plantaInicial={f.planta} buscarExistente={buscarExistente} alTerminar={terminado} alCancelar={() => setAbierto(null)} />
        )}
        {abierto && abierto !== "nuevo" && (
          <VentanaEquipo key={abierto.id_equipo} e={abierto} vista={vista} setVista={setVista} plantas={plantas}
            planta={nombrePlanta.get(abierto.id_almacen) ?? "—"} abiertas={abiertas[abierto.id_equipo] ?? 0} gasto={gastos[abierto.id_equipo]}
            alTerminar={terminado} alCancelar={() => setAbierto(null)} />
        )}
      </Dialogo>
    </div>
  );
}

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

function VentanaEquipo({ e, vista, setVista, plantas, planta, abiertas, gasto, alTerminar, alCancelar }: {
  e: Equipo; vista: Vista; setVista: (v: Vista) => void; plantas: Planta[]; planta: string; abiertas: number;
  gasto?: { importe: number; salidas: number };
  alTerminar: (r: ResultadoEquipo) => void; alCancelar: () => void;
}) {
  const buscarOrden = encodeURIComponent(e.sap_id ?? e.serie ?? e.nombre_equipo);
  return (
    <>
      <div className="-mt-2 mb-4 space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-[14px] text-suave">
          {e.sap_id ? <span className="font-mono">SAP {e.sap_id}</span> : <span className="chip bg-alerta-suave text-alerta-texto">Falta alta SAP</span>}
          <span>· {planta}</span><ChipEquipo e={e.estatus} />
          {abiertas > 0 && <span className="chip bg-paro-suave text-paro-texto">{abiertas} {abiertas === 1 ? "orden abierta" : "órdenes abiertas"}</span>}
        </p>
        <p className="text-[14px]">
          Refacciones en 12 meses: <span className="font-semibold tabular-nums">{MXN.format(gasto?.importe ?? 0)}</span>
          <span className="text-suave"> · {gasto?.salidas ?? 0} {gasto?.salidas === 1 ? "salida" : "salidas"}</span>
        </p>
        <p className="flex flex-wrap gap-x-4">
          <a href={`/equipos/etiquetas?equipo=${e.id_equipo}`} className="enlace inline-flex min-h-10 items-center text-[14px]">Etiqueta QR</a>
          <a href={`/ordenes?q=${buscarOrden}`} className="enlace inline-flex min-h-10 items-center text-[14px]">Ver órdenes</a>
        </p>
      </div>
      <div className="mb-5">
        <Segmentado etiqueta="Qué cambiar del equipo" fondo="bg-papel" actual={vista} alElegir={(v) => setVista(v as Vista)}
          opciones={[{ v: "datos", t: "Datos" }, { v: "planta", t: "Cambiar planta" }]} />
      </div>
      {vista === "datos" && <FormDatos e={e} plantas={plantas} abiertas={abiertas} alTerminar={alTerminar} alCancelar={alCancelar} />}
      {vista === "planta" && <CambioPlanta e={e} plantas={plantas} planta={planta} abiertas={abiertas} alTerminar={alTerminar} alCancelar={alCancelar} />}
    </>
  );
}

/** Cancelar y la acción quedan fijos al pie de la ventana; a la izquierda, lo secundario (la baja). */
function Pie({ alCancelar, izquierda, children }: { alCancelar: () => void; izquierda?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="sticky -bottom-5 -mx-5 -mb-5 flex items-center justify-end gap-2 bg-panel px-5 pb-5 pt-3">
      {izquierda && <div className="mr-auto">{izquierda}</div>}
      <button type="button" className="btn-sec min-h-11" onClick={alCancelar}>Cancelar</button>
      {children}
    </div>
  );
}

function FormDatos({ e, plantas, plantaInicial = "", abiertas = 0, buscarExistente, alTerminar, alCancelar }: {
  e?: Equipo; plantas: Planta[]; plantaInicial?: string; abiertas?: number;
  buscarExistente?: (campo: "sap_id" | "serie", valor: string) => void;
  alTerminar: (r: ResultadoEquipo) => void; alCancelar: () => void;
}) {
  const [planta, setPlanta] = useState(plantaInicial);
  const [error, setError] = useState<string>();
  const [confirmarBaja, setConfirmarBaja] = useState(false);
  const [pend, start] = useTransition();
  const deBaja = e?.estatus === "baja";

  function guardar(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.currentTarget)) as Record<string, string>;
    setError(undefined);
    if (!e && !planta) { setError("Elige la planta del equipo."); return; }
    start(async () => {
      const r = await guardarEquipo(e?.id_equipo ?? null, {
        nombre: f.nombre ?? "", sap_id: f.sap_id ?? "", serie: f.serie ?? "", propiedad: f.propiedad ?? "propio",
        modelo: f.modelo ?? "", fabricante: f.fabricante ?? "", ...(e ? {} : { id_almacen: planta }),
      });
      if (!r.ok) { setError(r.mensaje); return; }
      alTerminar(r);
    });
  }

  function baja(reactivar: boolean) {
    if (!e) return;
    setError(undefined);
    start(async () => {
      const r = await cambiarBaja(e.id_equipo, reactivar);
      if (!r.ok) { setError(r.mensaje); return; }
      alTerminar({ ok: true, mensaje: `${e.nombre_equipo}: ${r.mensaje.charAt(0).toLowerCase()}${r.mensaje.slice(1)}` });
    });
  }

  const existente = (campo: "sap_id" | "serie") => !e && buscarExistente
    ? { onBlur: (ev: React.FocusEvent<HTMLInputElement>) => buscarExistente(campo, ev.target.value) }
    : {};

  return (
    <form onSubmit={guardar} className="space-y-4">
      <label className="block"><span className="etiqueta">Descripción</span>
        <input name="nombre" required maxLength={120} defaultValue={e?.nombre_equipo} className="campo" placeholder="Montacargas 04" /></label>
      {!e && (
        <div><label htmlFor="nuevo-planta" className="etiqueta">Planta</label>
          <Desplegable id="nuevo-planta" value={planta} onChange={setPlanta} required buscar placeholder="Selecciona planta" icono={<IcoAlmacen />}
            opciones={plantas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))} /></div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="etiqueta">SAP</span>
          <input name="sap_id" maxLength={40} defaultValue={e?.sap_id ?? ""} className="campo font-mono" placeholder="Pendiente" {...existente("sap_id")} /></label>
        <label className="block"><span className="etiqueta">Serie</span>
          <input name="serie" maxLength={80} defaultValue={e?.serie ?? ""} className="campo font-mono" {...existente("serie")} /></label>
      </div>
      {!e && <p className="-mt-2 text-[13px] text-suave">Si el SAP o la serie ya existen, se abren los datos de ese equipo.</p>}
      <fieldset>
        <legend className="etiqueta">Propiedad</legend>
        <div className="flex gap-2">
          {PROPIEDADES.map((x) => (
            <label key={x.valor} className="btn min-h-10 flex-1 cursor-pointer bg-papel px-2 text-[14px] hover:bg-panel-2 has-[:checked]:bg-tinta has-[:checked]:text-sobre-tinta">
              <input type="radio" name="propiedad" value={x.valor} className="sr-only" defaultChecked={(e?.propiedad ?? "propio") === x.valor} />
              {x.etiqueta}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="etiqueta">Modelo</span>
          <input name="modelo" maxLength={120} defaultValue={e?.modelo ?? ""} className="campo" /></label>
        <label className="block"><span className="etiqueta">Fabricante</span>
          <input name="fabricante" maxLength={120} defaultValue={e?.fabricante ?? ""} className="campo" /></label>
      </div>
      {!e && plantas.length === 0 && <Aviso tono="alerta">Primero da de alta plantas en Configuración.</Aviso>}
      {confirmarBaja && e && (
        <div role="alertdialog" aria-label="Confirmar baja" ref={(n) => n?.scrollIntoView({ block: "nearest" })} className="entrar scroll-mb-24 space-y-3 rounded-[14px] border border-paro/40 bg-papel p-4">
          <p className="text-[15px]">
            {abiertas > 0
              ? `Tiene ${abiertas === 1 ? "una orden abierta" : `${abiertas} órdenes abiertas`}: ${abiertas === 1 ? "ciérrala" : "ciérralas"} antes de darlo de baja.`
              : "Sale de la lista de equipos y ya no se le registran fallas. Su historial e indicadores se conservan y se puede reactivar."}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-sec min-h-10" onClick={() => setConfirmarBaja(false)}>No</button>
            {abiertas === 0 && (
              <button type="button" className="btn-peligro min-h-10" disabled={pend} aria-busy={pend} onClick={() => baja(false)}>Sí, dar de baja</button>
            )}
          </div>
        </div>
      )}
      {error && <Aviso tono="paro">{error}</Aviso>}
      <Pie alCancelar={alCancelar} izquierda={e && (deBaja
        ? <button type="button" className="enlace min-h-11 cursor-pointer text-[14px]" disabled={pend} onClick={() => baja(true)}>Reactivar</button>
        : <button type="button" className="min-h-11 cursor-pointer text-[14px] font-medium text-paro-texto underline-offset-4 hover:underline" onClick={() => setConfirmarBaja(true)}>Dar de baja…</button>)}>
        <button className="btn-primario min-h-11 flex-1 sm:flex-none" disabled={pend} aria-busy={pend}>
          {pend ? "Guardando…" : e ? "Guardar" : "Dar de alta"}
        </button>
      </Pie>
    </form>
  );
}

function CambioPlanta({ e, plantas, planta, abiertas, alTerminar, alCancelar }: {
  e: Equipo; plantas: Planta[]; planta: string; abiertas: number; alTerminar: (r: ResultadoEquipo) => void; alCancelar: () => void;
}) {
  const [destino, setDestino] = useState("");
  const [error, setError] = useState<string>();
  const [pend, start] = useTransition();
  const nombreDestino = plantas.find((p) => p.id === destino)?.nombre;

  function mover() {
    setError(undefined);
    start(async () => {
      const r = await trasladarEquipos([e.id_equipo], destino);
      if (!r.ok) { setError(r.mensaje); return; }
      alTerminar({ ok: true, mensaje: `${e.nombre_equipo} ahora está en ${nombreDestino}.` });
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-[15px]">Planta actual: <span className="font-semibold">{planta}</span></p>
      <div><label htmlFor="cambio-planta" className="etiqueta">Nueva planta</label>
        <Desplegable id="cambio-planta" value={destino} onChange={setDestino} buscar placeholder="Elige la planta destino" icono={<IcoAlmacen />}
          opciones={plantas.filter((p) => p.id !== e.id_almacen).map((p) => ({ valor: p.id, etiqueta: p.nombre }))} /></div>
      {abiertas > 0
        ? <Aviso tono="alerta">Tiene {abiertas === 1 ? "una orden abierta" : `${abiertas} órdenes abiertas`}. Conviene liberarlo antes de moverlo: la orden sigue abierta aunque cambie de planta.</Aviso>
        : <p className="text-[13px] text-suave">El cambio queda en la bitácora del equipo; su historial no se mueve.</p>}
      {error && <Aviso tono="paro">{error}</Aviso>}
      <Pie alCancelar={alCancelar}>
        <button type="button" className="btn-primario min-h-11 flex-1 sm:flex-none" disabled={pend || !destino} aria-busy={pend} onClick={mover}>
          {pend ? "Moviendo…" : nombreDestino ? `Mover a ${nombreDestino}` : "Cambiar de planta"}
        </button>
      </Pie>
    </div>
  );
}

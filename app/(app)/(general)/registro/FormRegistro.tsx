"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { PRIORIDADES } from "@/lib/catalogos";
import { ahoraLocalInput } from "@/lib/formato";
import { refEquipo } from "@/lib/equipos";
import { Aviso, Segmentado } from "@/components/ui";
import { Diente } from "@/components/Sierra";
import { Desplegable } from "@/components/Desplegable";
import { IcoAlmacen, IcoEquipo } from "@/components/Iconos";
import { EscanearQr } from "@/components/EscanearQr";
import { AREA_FALLA, opcionesDeSistema } from "@/lib/sistemas";
import type { Almacen, AreaFalla, Equipo, Modo, Origen, Prioridad } from "@/lib/tipos";
import { registrarSolicitud, validarFolio, type Resultado } from "../acciones";

type Props = {
  operaciones: boolean;
  usuario: { nombre: string; correo: string };
  almacenes: Almacen[];
  equipos: Equipo[];
  origenes: Origen[];
  /** Catálogo de sistemas de falla. */
  modos: Modo[];
  /** Áreas de la planta para fallas que no son de un equipo (Oficinas, Comedor, Despacho…). */
  areas?: AreaFalla[];
  /** Folio de la orden abierta que tiene detenido a cada equipo. */
  detenidos: Record<string, string>;
  /** Planta preseleccionada (?almacen=<uuid> válido); vacío si no hay. */
  almacenInicial: string;
  equipoInicial?: string;
  /** Componentes de los andenes (cortina, gancho, rampa…). */
  subequipos?: { id: string; id_equipo: string; nombre: string; estado: string }[];
  subequipoInicial?: string;
};

const ESTADO_SUB: Record<string, string> = { instalado: "Instalado", danado: "Dañado", falta: "No lo tiene" };

const ETIQUETAS: Record<string, string> = {
  folio: "Folio del formato",
  id_almacen: "Planta",
  id_equipo: "Equipo",
  id_area: "Área",
  id_modo: "Sistema",
  solicitante_nombre: "Solicitante",
  descripcion: "Descripción",
};

export function FormRegistro({ operaciones, usuario, almacenes, equipos, origenes, modos, areas = [], detenidos, almacenInicial, equipoInicial = "", subequipos = [], subequipoInicial = "" }: Props) {
  const vacio = {
    folio: "", id_almacen: almacenInicial, id_equipo: equipoInicial, id_area: "", id_subequipos: (subequipoInicial ? [subequipoInicial] : []) as string[], id_origen: "", id_modo: "",
    prioridad: "media" as Prioridad, fecha_ingreso: "",
    solicitante_nombre: operaciones ? usuario.nombre : "", solicitante_correo: operaciones ? usuario.correo : "",
    recibe_nombre: operaciones ? "" : usuario.nombre, descripcion: "",
  };
  const [d, setD] = useState(vacio);
  // La falla es de un equipo o de un área de la planta (oficinas, comedor…); el área no se detiene.
  const [destino, setDestino] = useState<"equipo" | "area">("equipo");
  const deArea = destino === "area";
  const [res, setRes] = useState<Resultado | null>(null);
  const [folioMsg, setFolioMsg] = useState<string | null>(null);
  const [pend, start] = useTransition();
  // La hora se pone ya en el navegador: si viniera del servidor no coincidiría y React avisaría de un error de hidratación.
  const [ahora, setAhora] = useState("");
  useEffect(() => { const a = ahoraLocalInput(); setAhora(a); setD((x) => (x.fecha_ingreso ? x : { ...x, fecha_ingreso: a })); }, []);
  const resumenRef = useRef<HTMLDivElement>(null);
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));
  const err = (c: string) => (res && !res.ok ? res.campos?.[c] : undefined);

  const opcionesEquipo = useMemo(
    () => equipos.filter((e) => e.id_almacen === d.id_almacen),
    [equipos, d.id_almacen],
  );

  /** Un equipo detenido (con orden abierta) no admite otra orden: aparece deshabilitado con su folio. */
  const opcEquipos = opcionesEquipo.map((e) => {
    const folio = detenidos[e.id_equipo];
    return {
      valor: e.id_equipo,
      etiqueta: e.nombre_equipo,
      detalle: [refEquipo(e), folio ? `Detenido · orden ${folio}` : "Disponible"].filter(Boolean).join(" · "),
      deshabilitada: !!folio || e.estatus === "en_paro",
      tono: (folio || e.estatus === "en_paro" ? "paro" : "ok") as "paro" | "ok",
    };
  }).sort((x, y) => Number(x.deshabilitada) - Number(y.deshabilitada));
  const disponibles = opcEquipos.filter((o) => !o.deshabilitada).length;

  // Sistema de la falla: según el tipo del equipo elegido (manual de clasificación). Si cambia de equipo y el sistema ya no aplica, se limpia.
  const equipoElegido = equipos.find((e) => e.id_equipo === d.id_equipo);
  const areaElegida = areas.find((a) => a.id_area === d.id_area);
  const opcSistemas = useMemo(
    () => deArea
      ? (areaElegida ? opcionesDeSistema(modos, AREA_FALLA, areaElegida.nombre) : [])
      : (equipoElegido ? opcionesDeSistema(modos, equipoElegido.categoria, equipoElegido.nombre_equipo) : []),
    [modos, equipoElegido, areaElegida, deArea],
  );
  const modoValido = opcSistemas.some((o) => o.valor === d.id_modo) ? d.id_modo : "";
  // Si el equipo es un andén con componentes, la falla se refiere a uno de ellos.
  const opcSub = subequipos.filter((s) => s.id_equipo === d.id_equipo)
    .map((s) => ({ valor: s.id, etiqueta: s.nombre, detalle: ESTADO_SUB[s.estado] ?? s.estado }));
  const subValidos = d.id_subequipos.filter((id) => opcSub.some((o) => o.valor === id));
  const alternarSub = (id: string) => setD((x) => ({ ...x, id_subequipos: x.id_subequipos.includes(id) ? x.id_subequipos.filter((s) => s !== id) : [...x.id_subequipos, id].slice(0, 4) }));

  // Lector de QR: el código de la placa elige la planta y el equipo; si no se puede, se dice por qué y se elige a mano.
  const [leyendo, setLeyendo] = useState(false);
  const [avisoQr, setAvisoQr] = useState<{ ok: boolean; texto: string; href?: string } | null>(null);
  const alLeerQr = useCallback((codigo: string) => {
    setLeyendo(false);
    const e = equipos.find((x) => x.codigo_qr === codigo);
    if (!e) { setAvisoQr({ ok: false, texto: "Ese QR no corresponde a ningún equipo que puedas ver. Elígelo a mano." }); return; }
    if (detenidos[e.id_equipo]) { setAvisoQr({ ok: false, texto: `${e.nombre_equipo} ya está detenido con la orden ${detenidos[e.id_equipo]}.`, href: `/e/${codigo}` }); return; }
    setD((x) => ({ ...x, id_almacen: e.id_almacen, id_equipo: e.id_equipo }));
    setAvisoQr({ ok: true, texto: `Equipo leído: ${e.nombre_equipo}.` });
  }, [equipos, detenidos]);

  async function revisarFolio() {
    if (!d.folio.trim()) return setFolioMsg(null);
    setFolioMsg((await validarFolio(d.folio)) ? "Folio disponible" : "Ese folio ya existe");
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setRes(null);
    start(async () => {
      const r = await registrarSolicitud({
        ...d,
        id_modo: modoValido,
        id_equipo: deArea ? "" : d.id_equipo,
        id_area: deArea ? d.id_area : "",
        id_subequipos: deArea ? [] : subValidos,
        fecha_ingreso: d.fecha_ingreso ? new Date(d.fecha_ingreso).toISOString() : "",
      });
      setRes(r);
      if (r.ok) {
        setD({ ...vacio, id_almacen: d.id_almacen, fecha_ingreso: ahoraLocalInput() });
        setFolioMsg(null);
      } else {
        requestAnimationFrame(() => resumenRef.current?.focus());
      }
    });
  }

  const camposConError = res && !res.ok && res.campos ? Object.entries(res.campos) : [];

  return (
    <form onSubmit={enviar} noValidate className="entrar entrar-2 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="space-y-8">
        {camposConError.length > 0 && (
          <div ref={resumenRef} tabIndex={-1} role="alert" aria-labelledby="titulo-errores" className="rounded-caja bg-paro-suave p-5 text-paro-texto outline-none">
            <h2 id="titulo-errores" className="font-semibold">Hay {camposConError.length === 1 ? "un dato" : `${camposConError.length} datos`} por corregir</h2>
            <ul className="mt-2 space-y-1 text-[15px]">
              {camposConError.map(([c, m]) => (
                <li key={c}><a href={`#${c}`} className="underline">{ETIQUETAS[c] ?? c}: {m}</a></li>
              ))}
            </ul>
          </div>
        )}
        {res?.ok && (
          <Aviso tono="ok">
            Solicitud registrada con folio <span className="folio">{res.folio}</span>.{" "}
            <Link href={`/ordenes`} className="font-semibold underline">Ver {operaciones ? "seguimiento" : "órdenes abiertas"}</Link>
          </Aviso>
        )}

        <Bloque titulo={deArea ? "Área" : "Activo"}>
          {areas.length > 0 && (
            <div className="md:col-span-2">
              <Segmentado etiqueta="La falla es de" fondo="bg-papel" actual={destino} alElegir={(v) => { setDestino(v as "equipo" | "area"); setAvisoQr(null); }}
                opciones={[{ v: "equipo", t: "Un equipo" }, { v: "area", t: "Un área de la planta" }]} />
            </div>
          )}
          <div className={`md:col-span-2 ${deArea ? "hidden" : ""}`}>
            <button type="button" onClick={() => { setAvisoQr(null); setLeyendo(true); }} className="btn-sec min-h-12 w-full sm:w-auto">
              Escanear QR del equipo
            </button>
            <span className="ml-0 mt-2 block text-[13px] text-suave sm:ml-3 sm:mt-0 sm:inline">o elige la planta y el equipo a mano.</span>
            {avisoQr && <p role="status" className={`mt-2 text-[15px] ${avisoQr.ok ? "text-ok-texto" : "text-paro-texto"}`}>{avisoQr.texto}{avisoQr.href && <> <Link href={avisoQr.href} className="font-semibold underline">Ver la orden y liberar el equipo</Link></>}</p>}
          </div>
          {!deArea && <EscanearQr abierto={leyendo} alCerrar={() => setLeyendo(false)} alLeer={alLeerQr} />}
          <Campo id="id_almacen" etiqueta="Planta" error={err("id_almacen")}>
            <Desplegable id="id_almacen" value={d.id_almacen} onChange={(v) => { set("id_almacen", v); set("id_equipo", ""); }} invalido={!!err("id_almacen")} icono={<IcoAlmacen />}
              placeholder="Selecciona planta" opciones={almacenes.map((a) => ({ valor: a.id_almacen, etiqueta: a.nombre_almacen }))} />
          </Campo>
          {deArea ? (
            <Campo id="id_area" etiqueta="Área" error={err("id_area")} ayuda="Una falla de área no detiene ningún equipo: puede haber varias órdenes abiertas a la vez.">
              <Desplegable id="id_area" value={d.id_area} disabled={!d.id_almacen} onChange={(v) => set("id_area", v)} invalido={!!err("id_area")} icono={<IcoAlmacen />}
                placeholder={d.id_almacen ? "Selecciona área" : "Primero elige la planta"}
                opciones={areas.map((a) => ({ valor: a.id_area, etiqueta: a.nombre }))} />
            </Campo>
          ) : (
          <Campo id="id_equipo" etiqueta="Equipo" error={err("id_equipo")} ayuda={d.id_almacen && opcEquipos.length ? `${disponibles} disponible${disponibles === 1 ? "" : "s"} de ${opcEquipos.length}. Los detenidos ya tienen una orden abierta: libéralos desde Órdenes.` : undefined}>
            <Desplegable id="id_equipo" value={d.id_equipo} disabled={!d.id_almacen} onChange={(v) => set("id_equipo", v)} invalido={!!err("id_equipo")} icono={<IcoEquipo />}
              placeholder={d.id_almacen ? (opcEquipos.length ? (disponibles ? "Selecciona equipo" : "Todos los equipos de esta planta están detenidos") : "Esta planta no tiene equipos") : "Primero elige la planta"}
              opciones={opcEquipos} />
          </Campo>
          )}
          {!deArea && opcSub.length > 0 && (
            <fieldset className="md:col-span-2">
              <legend className="etiqueta">Componentes con falla</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {opcSub.map((o) => (
                  <label key={o.valor} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-caja bg-papel px-3.5 text-[15px]">
                    <input type="checkbox" checked={subValidos.includes(o.valor)} onChange={() => alternarSub(o.valor)} className="h-5 w-5" />
                    <span>{o.etiqueta} <span className="text-[13px] text-suave">· {o.detalle}</span></span>
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-[13px] text-suave">Marca los componentes del andén que fallaron (hasta 4). Sin marcar, la falla es del andén en general.</p>
            </fieldset>
          )}
        </Bloque>

        <Bloque titulo="Falla">
          {/* El folio del formato de Solicitud de Trabajo en papel es el folio de la orden: no se puede repetir. */}
          <Campo id="folio" etiqueta="Folio del formato" error={err("folio")} ayuda={folioMsg ?? "El número del formato de Solicitud de Trabajo (por ejemplo, 3101 L)."}>
            <input id="folio" className="campo font-mono uppercase placeholder:font-sans placeholder:normal-case" value={d.folio} maxLength={20}
              placeholder="Ej. 3101 L" onChange={(e) => { set("folio", e.target.value); setFolioMsg(null); }} onBlur={revisarFolio}
              aria-required="true" aria-invalid={!!err("folio") || folioMsg === "Ese folio ya existe"} />
          </Campo>
          <div className="hidden md:block" aria-hidden="true" />
          {!operaciones && (
            <Campo id="id_modo" etiqueta="Sistema" error={err("id_modo")} ayuda="El sistema de la pieza que falló. Si dudas, consulta el manual de clasificación.">
              <Desplegable id="id_modo" value={modoValido} disabled={deArea ? !d.id_area : !d.id_equipo} onChange={(v) => set("id_modo", v)} invalido={!!err("id_modo")} icono={<IcoEquipo />} required
                placeholder={(deArea ? d.id_area : d.id_equipo) ? "Selecciona sistema" : deArea ? "Primero elige el área" : "Primero elige el equipo"} opciones={opcSistemas} />
            </Campo>
          )}
          <Campo id="descripcion" etiqueta="Descripción" error={err("descripcion")} completo>
            <textarea id="descripcion" rows={5} className="campo" value={d.descripcion} onChange={(e) => set("descripcion", e.target.value)}
              placeholder={deArea ? "Dónde exactamente (oficina, sala, pasillo…), qué se observó y acciones tomadas" : "Qué se observó, en qué condiciones, acciones tomadas"} aria-invalid={!!err("descripcion")} />
          </Campo>
          <fieldset className="md:col-span-2">
            <legend className="etiqueta">Prioridad</legend>
            <div className="flex max-w-md gap-2">
              {PRIORIDADES.map((x) => (
                <label key={x.valor} className={`btn min-h-11 flex-1 text-[15px] ${d.prioridad === x.valor ? "bg-tinta text-sobre-tinta" : "bg-papel hover:bg-panel-2"}`}>
                  <input type="radio" name="prioridad" className="sr-only" checked={d.prioridad === x.valor} onChange={() => set("prioridad", x.valor)} />
                  {x.etiqueta}
                </label>
              ))}
            </div>
          </fieldset>
        </Bloque>

        {!operaciones && (
          <Bloque titulo="Quién reporta">
            <Campo id="solicitante_nombre" etiqueta="Solicitante" error={err("solicitante_nombre")}>
              <input id="solicitante_nombre" className="campo" placeholder="Quién reporta la falla" value={d.solicitante_nombre}
                onChange={(e) => set("solicitante_nombre", e.target.value)} aria-invalid={!!err("solicitante_nombre")} />
            </Campo>
          </Bloque>
        )}

        {/* Lo que casi nunca se llena a mano va recogido; los datos de quien registra ya vienen de su sesión. */}
        <details className="caja-panel group p-5" open={!!err("fecha_ingreso")}>
          <summary className="cursor-pointer list-none text-xl font-semibold marker:content-none">
            Más datos <span className="text-[15px] font-normal text-suave">· opcional</span>
          </summary>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <Campo id="fecha_ingreso" etiqueta="Fecha y hora del ingreso">
              <input id="fecha_ingreso" type="datetime-local" className="campo" value={d.fecha_ingreso} max={ahora || undefined} onChange={(e) => set("fecha_ingreso", e.target.value)} />
            </Campo>
            {!operaciones && (
              <Campo id="id_origen" etiqueta="Causa probable (opcional)" ayuda="Mantenimiento la confirma al cerrar junto con el componente que falló.">
                <Desplegable id="id_origen" value={d.id_origen} onChange={(v) => set("id_origen", v)}
                  opciones={[{ valor: "", etiqueta: "Por definir" }, ...origenes.map((o) => ({ valor: o.id_origen, etiqueta: o.nombre }))]} />
              </Campo>
            )}
            {!operaciones && (
              <Campo id="recibe_nombre" etiqueta="Recibe">
                <input id="recibe_nombre" className="campo" value={d.recibe_nombre} onChange={(e) => set("recibe_nombre", e.target.value)} />
              </Campo>
            )}
          </div>
        </details>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="caja-panel p-5">
          <p className="text-[17px] font-semibold">{operaciones ? "Generar solicitud" : "Registrar ingreso"}</p>
          <ul className="mt-3 space-y-2 text-[15px] text-suave">
            {(deArea ? ["Se abre la orden del área.", "Se asigna y se atiende.", "Al cerrar se mide el tiempo de atención."] : ["El equipo pasa a En paro.", "Se asigna y se atiende.", "Al cerrar se mide el tiempo de paro."]).map((t) => (
              <li key={t} className="flex gap-2.5"><Diente className="mt-1.5 h-3 w-3 shrink-0" />{t}</li>
            ))}
          </ul>
          <button className="btn-primario mt-6 w-full" disabled={pend}>{pend ? "Enviando…" : operaciones ? "Enviar solicitud" : "Registrar"}</button>
        </div>
      </aside>
    </form>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="caja-panel p-5">
      <legend className="float-left mb-5 w-full text-xl font-semibold">{titulo}</legend>
      <div className="clear-both grid gap-5 md:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Campo({ id, etiqueta, error, ayuda, completo, children }: {
  id: string; etiqueta: string; error?: string; ayuda?: string; completo?: boolean; children: React.ReactNode;
}) {
  return (
    <div className={completo ? "md:col-span-2" : ""}>
      <label htmlFor={id} className="etiqueta">{etiqueta}</label>
      {children}
      {error ? <p className="mt-1.5 text-sm font-medium text-paro-texto">{error}</p> : ayuda ? <p className="mt-1.5 text-sm text-suave">{ayuda}</p> : null}
    </div>
  );
}

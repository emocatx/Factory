"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { PRIORIDADES, puedeAsignar, puedeAtender, puedeComprar } from "@/lib/catalogos";
import { Desplegable } from "@/components/Desplegable";
import { IcoAlerta, IcoEquipo, IcoPersona } from "@/components/Iconos";
import { ahoraLocalInput, fechaCorta, fechaHora, horas } from "@/lib/formato";
import { ETAPAS_COMPRA, etiquetaEtapa, MONTO_SOLPED_MANUAL, PIDE_OC, PIDE_SOLPED, resumenCompra } from "@/lib/compra";
import { Aviso, ChipEstado, ChipPrioridad, Segmentado, Vacio } from "@/components/ui";
import type { Modo, OrdenDetalle, Origen, Persona, Prioridad, Rol } from "@/lib/tipos";
import { actualizarCompraOrden, asignarOrden, cancelarOrden, concluirOrden, iniciarOrden, type Resultado } from "../../acciones";
import { CampoFecha } from "@/components/CampoFecha";

type Props = {
  ordenes: OrdenDetalle[];
  seleccion: string | null;
  rol: Rol;
  miId: string;
  tz: string;
  tecnicos: Persona[];
  origenes: Origen[];
  modos: Modo[];
};

/** Color del tiempo abierto: verde < 8 h, ámbar < 48 h, rojo después (con el número siempre visible). */
function tonoHoras(h: number) {
  return h > 48 ? "text-paro-texto" : h > 8 ? "text-alerta-texto" : "text-suave";
}

export function PanelOrdenes(props: Props) {
  const { ordenes } = props;
  const [sel, setSel] = useState<string | null>(props.seleccion);
  const detalleRef = useRef<HTMLDivElement>(null);
  const actual = ordenes.find((o) => o.id_orden === sel) ?? null;

  useEffect(() => {
    if (sel && window.matchMedia("(max-width: 1023px)").matches) detalleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [sel]);

  if (ordenes.length === 0) {
    return (
      <Vacio titulo="No hay órdenes abiertas">
        Todos los equipos están operando con estos filtros.
      </Vacio>
    );
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {ordenes.map((o, i) => {
          const h = Number(o.horas_transcurridas ?? 0);
          const activo = o.id_orden === sel;
          return (
            <li key={o.id_orden} className={`entrar entrar-${Math.min(i + 1, 4)}`}>
              <button
                onClick={() => setSel(o.id_orden)}
                aria-pressed={activo}
                className={`block w-full cursor-pointer rounded-caja p-5 text-left transition-colors duration-150 ${
                  activo ? "bg-tinta text-sobre-tinta" : "bg-panel hover:bg-panel-2"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="folio">{o.folio_ticket}</span>
                  <span className={`text-sm font-semibold tabular-nums ${activo ? "text-sobre-tinta" : tonoHoras(h)}`}>{horas(h)}</span>
                </div>
                <p className="mt-2 text-[17px] font-semibold leading-snug">
                  {o.nombre_equipo ?? "Sin equipo"}
                </p>
                <p className={`text-sm ${activo ? "text-sobre-tinta/75" : "text-suave"}`}>
                  {[o.nombre_almacen, o.solicitante_nombre].filter(Boolean).join(" · ")}
                </p>
                <p className={`mt-3 line-clamp-2 text-[15px] ${activo ? "text-sobre-tinta/90" : ""}`}>{o.descripcion_falla}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {activo ? (
                    <span className="chip bg-sobre-tinta/15 text-sobre-tinta">{o.estatus_orden === "en_proceso" ? "En proceso" : o.estatus_orden === "asignada" ? "Asignada" : "Pendiente"}</span>
                  ) : (
                    <ChipEstado e={o.estatus_orden} />
                  )}
                  {!activo && <ChipPrioridad p={o.prioridad} />}
                  {o.nombre_asignado && <span className={`chip ${activo ? "bg-sobre-tinta/15 text-sobre-tinta" : "bg-papel text-suave"}`}>{o.nombre_asignado}</span>}
                </div>
                {o.etapa_compra && (
                  <p className={`mt-3 text-[14px] font-medium ${activo ? "text-sobre-tinta" : "text-azul"}`}>
                    {[etiquetaEtapa(o.etapa_compra), resumenCompra(o)].filter(Boolean).join(" · ")}
                    {o.fecha_entrega_comprometida && o.etapa_compra !== "entregada" ? ` · entrega ${fechaCorta(o.fecha_entrega_comprometida)}` : ""}
                  </p>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <aside ref={detalleRef} className="scroll-mt-24 lg:sticky lg:top-24">
        {actual ? (
          <Detalle key={actual.id_orden} o={actual} {...props} onListo={() => setSel(null)} />
        ) : (
          <div className="caja-panel hidden p-8 text-[15px] text-suave lg:block">
            Elige una orden para ver el detalle{puedeAtender(props.rol) ? ", asignarla, iniciar la atención o concluirla." : puedeAsignar(props.rol) ? ", asignarla o darle seguimiento." : puedeComprar(props.rol) ? " y llevar su compra." : "."}
          </div>
        )}
      </aside>
    </div>
  );
}

function Detalle({ o, rol, miId, tz, tecnicos, origenes, modos, onListo }: Props & { o: OrdenDetalle; onListo: () => void }) {
  const [pend, start] = useTransition();
  const [res, setRes] = useState<Resultado | null>(null);
  const [modo, setModo] = useState<"ver" | "asignar" | "cerrar" | "cancelar" | "compra">("ver");
  const atiende = puedeAtender(rol);
  const asigna = puedeAsignar(rol);
  const comprar = puedeComprar(rol);
  const puedeCancelar = asigna || (o.solicitante_id === miId && o.estatus_orden === "pendiente");

  function correr(fn: () => Promise<Resultado>) {
    setRes(null);
    start(async () => {
      const r = await fn();
      setRes(r);
      if (r.ok && (modo === "cerrar" || modo === "cancelar")) setTimeout(onListo, 1600);
      if (r.ok) setModo("ver");
    });
  }

  const filas: [string, React.ReactNode][] = [
    ["Equipo", o.nombre_equipo ?? "Por definir"],
    ...(o.sap_id ? [["SAP", <span key="s" className="font-mono">{o.sap_id}</span>] as [string, React.ReactNode]] : []),
    ...(o.serie ? [["Serie", <span key="n" className="font-mono">{o.serie}</span>] as [string, React.ReactNode]] : []),
    ["Planta", o.nombre_almacen ?? "—"],
    ["Ingreso", fechaHora(o.fecha_ingreso, tz)],
    ["Tiempo abierta", horas(o.horas_transcurridas)],
    ["Solicitante", [o.solicitante_nombre, o.solicitante_correo].filter(Boolean).join(" · ")],
    ...(o.recibe_nombre ? [["Recibe", o.recibe_nombre] as [string, React.ReactNode]] : []),
    ["Asignada a", o.nombre_asignado ?? "Sin asignar"],
    ...(o.nombre_modo ? [["Sistema", o.nombre_modo] as [string, React.ReactNode]] : []),
    ...(o.nombre_origen ? [["Causa", o.nombre_origen] as [string, React.ReactNode]] : []),
    ...(o.etapa_compra ? [
      ["Compra", etiquetaEtapa(o.etapa_compra)] as [string, React.ReactNode],
      ...(o.solped_numero ? [["SolPed", <span key="sp" className="font-mono">{o.solped_numero}</span>] as [string, React.ReactNode]] : []),
      ...(o.oc_numero ? [["Orden de compra", <span key="oc" className="font-mono">{o.oc_numero}</span>] as [string, React.ReactNode]] : []),
      ...(o.monto_estimado !== null ? [["Monto estimado", Number(o.monto_estimado).toLocaleString("es-MX", { style: "currency", currency: "MXN" })] as [string, React.ReactNode]] : []),
      ...(o.fecha_entrega_comprometida ? [["Entrega comprometida", fechaCorta(o.fecha_entrega_comprometida)] as [string, React.ReactNode]] : []),
      ...(o.fecha_entrega_real ? [["Entregado el", fechaCorta(o.fecha_entrega_real)] as [string, React.ReactNode]] : []),
      ...(o.regularizacion_pendiente ? [["Regularización", "Pendiente: se ejecutó antes de comprar"] as [string, React.ReactNode]] : []),
    ] : []),
  ];

  return (
    <div className="caja-panel overflow-hidden">
      <div className="bg-tinta px-6 py-5 text-sobre-tinta">
        <div className="flex items-center justify-between gap-3">
          <p className="folio text-xl">{o.folio_ticket}</p>
          <span className="chip bg-sobre-tinta/15 text-sobre-tinta">{o.estatus_orden === "en_proceso" ? "En proceso" : o.estatus_orden === "asignada" ? "Asignada" : "Pendiente"}</span>
        </div>
        <p className="mt-1 text-sm text-sobre-tinta/75">Prioridad {o.prioridad}</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 px-6 py-5 text-[15px]">
        {filas.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-suave">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="px-6 pb-5">
        <p className="etiqueta">Descripción</p>
        <p className="whitespace-pre-wrap text-[15px]">{o.descripcion_falla}</p>
      </div>

      <div className="space-y-4 bg-papel px-6 py-5">
        {res && <Aviso tono={res.ok ? "ok" : "paro"}>{res.ok ? res.mensaje : res.error}</Aviso>}

        {modo === "ver" && (
          <div className="flex flex-wrap gap-2">
            {(atiende || asigna) && (
              <p className="w-full text-[14px] text-suave">
                {o.estatus_orden === "en_proceso"
                  ? "En atención. Al terminar, libera el equipo y anota qué se hizo."
                  : o.asignado_a ? "Siguiente paso: iniciar la atención. Sin iniciarla no se puede cerrar."
                  : asigna ? "Siguiente paso: asigna la orden a un mecánico." : "Siguiente paso: iniciar la atención."}
              </p>
            )}
            {atiende && o.estatus_orden !== "en_proceso" && (
              <button className="btn-primario" disabled={pend} onClick={() => correr(() => iniciarOrden(o.id_orden))}>
                {pend ? "Iniciando…" : "Iniciar atención"}
              </button>
            )}
            {/* Una sola acción azul: "Iniciar" mientras no se atiende; ya en proceso, "Liberar". */}
            {atiende && o.estatus_orden === "en_proceso" && <button className="btn-primario" onClick={() => setModo("cerrar")}>{o.id_equipo ? "Liberar equipo" : "Concluir solicitud"}</button>}
            {asigna && <button className={!o.asignado_a && !atiende ? "btn-primario" : "btn-sec"} onClick={() => setModo("asignar")}>{o.asignado_a ? "Reasignar" : "Asignar"}</button>}
            {comprar && <button className="btn-sec" onClick={() => setModo("compra")}>{o.etapa_compra ? "Actualizar compra" : "Compra"}</button>}
            {puedeCancelar && <button className="btn-peligro" onClick={() => setModo("cancelar")}>Cancelar orden</button>}
            {!atiende && !asigna && !comprar && !puedeCancelar && <p className="text-[15px] text-suave">Mantenimiento ya tiene esta solicitud.</p>}
          </div>
        )}

        {modo === "asignar" && (
          <FormAsignar o={o} tecnicos={tecnicos} pend={pend} res={res}
            onCancelar={() => setModo("ver")}
            onEnviar={(t, p) => correr(() => asignarOrden(o.id_orden, t, p))} />
        )}
        {modo === "cerrar" && (
          <FormCerrar o={o} origenes={origenes} modos={modos} personas={tecnicos} yo={miId} pend={pend} res={res}
            onCancelar={() => setModo("ver")}
            onEnviar={(d) => correr(() => concluirOrden(o.id_orden, d))} />
        )}
        {modo === "compra" && (
          <FormCompra o={o} pend={pend} res={res} onCancelar={() => setModo("ver")}
            onEnviar={(d) => correr(() => actualizarCompraOrden(o.id_orden, d))} />
        )}
        {modo === "cancelar" && (
          <FormCancelar pend={pend} res={res} onCancelar={() => setModo("ver")}
            onEnviar={(m) => correr(() => cancelarOrden(o.id_orden, m))} />
        )}
      </div>
    </div>
  );
}

function errorDe(res: Resultado | null, campo: string) {
  return res && !res.ok ? res.campos?.[campo] : undefined;
}

function FormAsignar({ o, tecnicos, pend, res, onEnviar, onCancelar }: {
  o: OrdenDetalle; tecnicos: { id: string; nombre: string }[]; pend: boolean; res: Resultado | null;
  onEnviar: (t: string, p: Prioridad) => void; onCancelar: () => void;
}) {
  const [t, setT] = useState(o.asignado_a ?? "");
  const [p, setP] = useState<Prioridad>(o.prioridad);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onEnviar(t, p); }}>
      <div>
        <label htmlFor="asignar-a" className="etiqueta">Asignar a</label>
        <Desplegable id="asignar-a" value={t} onChange={setT} required invalido={!!errorDe(res, "tecnico")} icono={<IcoPersona />}
          opciones={tecnicos.map((x) => ({ valor: x.id, etiqueta: x.nombre }))} />
      </div>
      <fieldset>
        <legend className="etiqueta">Prioridad</legend>
        <div className="flex gap-2">
          {PRIORIDADES.map((x) => (
            <label key={x.valor} className={`btn min-h-10 flex-1 text-[15px] ${p === x.valor ? "bg-tinta text-sobre-tinta" : "bg-papel hover:bg-panel-2"}`}>
              <input type="radio" name="prioridad" value={x.valor} checked={p === x.valor} onChange={() => setP(x.valor)} className="sr-only" />
              {x.etiqueta}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button className="btn-primario flex-1" disabled={pend}>{pend ? "Guardando…" : "Asignar"}</button>
        <button type="button" className="btn-sec" onClick={onCancelar}>Volver</button>
      </div>
    </form>
  );
}

const MAX_TECNICOS = 6;

export function FormCerrar({ o, origenes, modos, personas, yo, pend, res, onEnviar, onCancelar }: {
  o: OrdenDetalle; origenes: Origen[]; modos: Modo[]; pend: boolean; res: Resultado | null;
  /** Técnicos entre quienes se elige quién participó; sin lista no se pregunta. `yo` es quien cierra. */
  personas?: Persona[]; yo?: string;
  onEnviar: (d: { id_origen: string; id_modo: string; notas: string; fecha_cierre: string; tecnicos: string[]; tipo_tiempo: string }) => void;
  onCancelar: () => void;
}) {
  const [tipoTiempo, setTipoTiempo] = useState("normal");
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set([o.asignado_a ?? yo].filter((x): x is string => !!x)));
  const agregar = (id: string) => { if (id) setElegidos((a) => (a.size >= MAX_TECNICOS ? a : new Set(a).add(id))); };
  const quitar = (id: string) => setElegidos((a) => { const n = new Set(a); n.delete(id); return n; });
  // Se ofrece a quien trabaja en la planta de la orden (asignado a ella o a todas); si nadie cumple, a todos.
  const [deOtras, setDeOtras] = useState(false);
  const todas = personas ?? [];
  const deLaPlanta = o.id_almacen ? todas.filter((p) => p.todos || p.almacenes?.includes(o.id_almacen as string)) : todas;
  const ofrecidas = !deOtras && deLaPlanta.length ? deLaPlanta : todas;
  const faltan = todas.length - ofrecidas.length;
  const [origen, setOrigen] = useState(o.id_origen ?? "");
  const [modo, setModo] = useState(o.id_modo ?? "");
  const [notas, setNotas] = useState("");
  const [fecha, setFecha] = useState(ahoraLocalInput);

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      onEnviar({ id_origen: origen, id_modo: modo, notas, fecha_cierre: fecha ? new Date(fecha).toISOString() : "", tecnicos: personas?.length ? [...elegidos] : [], tipo_tiempo: tipoTiempo });
    }}>
      <div>
        <label htmlFor="cierre-modo" className="etiqueta">Sistema que falló</label>
        <Desplegable id="cierre-modo" value={modo} onChange={setModo} required invalido={!!errorDe(res, "id_modo")} describedBy="err-modo" icono={<IcoEquipo />}
          opciones={modos.map((x) => ({ valor: x.id_modo, etiqueta: x.nombre }))} />
        {errorDe(res, "id_modo") && <span id="err-modo" className="mt-1 block text-sm text-paro-texto">{errorDe(res, "id_modo")}</span>}
      </div>
      <div>
        <label htmlFor="cierre-causa" className="etiqueta">Por qué falló (causa)</label>
        <Desplegable id="cierre-causa" value={origen} onChange={setOrigen} required invalido={!!errorDe(res, "id_origen")} describedBy="err-origen" icono={<IcoAlerta />}
          opciones={origenes.map((x) => ({ valor: x.id_origen, etiqueta: x.nombre }))} />
        {errorDe(res, "id_origen") && <span id="err-origen" className="mt-1 block text-sm text-paro-texto">{errorDe(res, "id_origen")}</span>}
      </div>
      {personas && personas.length > 0 && (
        <fieldset>
          <legend className="etiqueta">¿Quiénes participaron? <span className="font-normal text-suave">Todos cuentan el mismo tiempo, de inicio a cierre</span></legend>
          {elegidos.size > 0 && (
            <ul className="mb-2 flex flex-wrap gap-2">
              {[...elegidos].map((id) => (
                <li key={id} className="chip min-h-10 gap-1 bg-info-suave pr-1 text-[14px]">
                  <span className="min-w-0 truncate">{todas.find((p) => p.id === id)?.nombre ?? "Técnico"}{id === yo ? " (yo)" : ""}</span>
                  <button type="button" onClick={() => quitar(id)} aria-label={`Quitar a ${todas.find((p) => p.id === id)?.nombre ?? "técnico"}`}
                    className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-[17px] leading-none hover:bg-panel">×</button>
                </li>
              ))}
            </ul>
          )}
          <Desplegable value="" onChange={agregar} icono={<IcoPersona />} buscar disabled={elegidos.size >= MAX_TECNICOS}
            placeholder={elegidos.size >= MAX_TECNICOS ? `Máximo ${MAX_TECNICOS} personas` : "Agregar persona…"}
            opciones={ofrecidas.filter((p) => !elegidos.has(p.id)).map((p) => ({ valor: p.id, etiqueta: p.nombre }))} />
          {faltan > 0 && <button type="button" onClick={() => setDeOtras(true)} className="mt-1 min-h-10 cursor-pointer text-[14px] text-suave underline">Incluir a personas de otras plantas</button>}
        </fieldset>
      )}
      <div>
        <p className="etiqueta">El trabajo se hizo en</p>
        <Segmentado etiqueta="Tipo de tiempo" actual={tipoTiempo} alElegir={setTipoTiempo} fondo="bg-papel"
          opciones={[{ v: "normal", t: "Tiempo normal" }, { v: "extra", t: "Tiempo extra" }]} />
      </div>
      <label className="block">
        <span className="etiqueta">Fecha y hora de cierre</span>
        <input type="datetime-local" className="campo" value={fecha} max={ahoraLocalInput()} onChange={(e) => setFecha(e.target.value)} />
      </label>
      <label className="block">
        <span className="etiqueta">Trabajo realizado</span>
        <textarea rows={3} className="campo" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Refacciones, ajustes, causa raíz…" />
      </label>
      <div className="flex gap-2">
        <button className="btn-primario flex-1" disabled={pend}>{pend ? "Liberando…" : o.id_equipo ? "Liberar equipo y cerrar" : "Concluir solicitud"}</button>
        <button type="button" className="btn-sec" onClick={onCancelar}>Volver</button>
      </div>
    </form>
  );
}

function FormCancelar({ pend, res, onEnviar, onCancelar }: { pend: boolean; res: Resultado | null; onEnviar: (m: string) => void; onCancelar: () => void }) {
  const [m, setM] = useState("");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onEnviar(m); }}>
      <label className="block">
        <span className="etiqueta">Motivo de la cancelación</span>
        <textarea rows={2} className="campo" value={m} onChange={(e) => setM(e.target.value)} required aria-invalid={!!errorDe(res, "motivo")}
          placeholder="Duplicada, se resolvió sola, error de captura…" />
      </label>
      <div className="flex gap-2">
        <button className="btn-peligro flex-1" disabled={pend}>{pend ? "Cancelando…" : "Cancelar solicitud"}</button>
        <button type="button" className="btn-sec" onClick={onCancelar}>Volver</button>
      </div>
    </form>
  );
}

function FormCompra({ o, pend, res, onEnviar, onCancelar }: {
  o: OrdenDetalle; pend: boolean; res: Resultado | null; onCancelar: () => void;
  onEnviar: (d: { etapa: string; solped: string; oc: string; monto: string; fecha_comprometida: string; regularizacion: boolean }) => void;
}) {
  const [etapa, setEtapa] = useState(o.etapa_compra ?? "cotizacion");
  const [solped, setSolped] = useState(o.solped_numero ?? "");
  const [oc, setOc] = useState(o.oc_numero ?? "");
  const [monto, setMonto] = useState(o.monto_estimado !== null ? String(o.monto_estimado) : "");
  const [fecha, setFecha] = useState(o.fecha_entrega_comprometida ?? "");
  const [reg, setReg] = useState(o.regularizacion_pendiente);
  const grande = Number(monto.replace(/[,$\s]/g, "")) > MONTO_SOLPED_MANUAL;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onEnviar({ etapa, solped, oc, monto, fecha_comprometida: fecha, regularizacion: reg }); }}>
      <div>
        <label htmlFor="compra-etapa" className="etiqueta">Etapa de la compra</label>
        <Desplegable id="compra-etapa" value={etapa} onChange={setEtapa} required invalido={!!errorDe(res, "etapa")}
          opciones={ETAPAS_COMPRA.map((x) => ({ valor: x.valor, etiqueta: x.etiqueta }))} />
        <p className="mt-1 text-[13px] text-suave">Elige la etapa en que va. No hay que seguir un orden: puedes saltar etapas.{etapa === "entregada" && " Con la refacción entregada se procede a reparar."}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="etiqueta">Número de SolPed{PIDE_SOLPED.includes(etapa) ? " (obligatorio)" : ""}</span>
          <input className="campo font-mono" value={solped} onChange={(e) => setSolped(e.target.value)} maxLength={40} autoComplete="off" /></label>
        <label className="block"><span className="etiqueta">Número de OC{PIDE_OC.includes(etapa) ? " (obligatorio)" : ""}</span>
          <input className="campo font-mono" value={oc} onChange={(e) => setOc(e.target.value)} maxLength={40} autoComplete="off" /></label>
        <label className="block"><span className="etiqueta">Monto estimado (MXN)</span>
          <input className="campo tabular-nums" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} maxLength={14}
            aria-invalid={!!errorDe(res, "monto")} /></label>
        <label className="block"><span className="etiqueta">Entrega comprometida</span>
          <CampoFecha value={fecha} onChange={setFecha} /></label>
      </div>
      {grande && <p className="text-[13px] text-suave">Arriba de $150,000 se libera con SolPed manual (presidencia).</p>}
      <label className="flex min-h-10 cursor-pointer items-center gap-2 text-[15px]">
        <input type="checkbox" checked={reg} onChange={(e) => setReg(e.target.checked)} className="h-5 w-5" />
        Se ejecutó antes de comprar (regularización pendiente)
      </label>
      <div className="flex gap-2">
        <button className="btn-primario flex-1" disabled={pend}>{pend ? "Guardando…" : "Guardar compra"}</button>
        <button type="button" className="btn-sec" onClick={onCancelar}>Volver</button>
      </div>
    </form>
  );
}

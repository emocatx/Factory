"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Desplegable } from "@/components/Desplegable";
import { Aviso } from "@/components/ui";
import { Dialogo } from "./Dialogo";
import { registrarMovimiento } from "@/app/(app)/almacen/acciones";
import { leerNumero, LIMITES, RUBROS, TIPOS_REGISTRABLES } from "@/lib/refacciones";
import { hoyMx } from "@/lib/planes";
import { restarDias } from "@/lib/planAnual";
import { CampoFecha } from "@/components/CampoFecha";

/** `existencia`: lo que hay en la planta del formulario (sin dato = 0, el material aún no se mueve ahí). */
export type MaterialOpcion = {
  id: string; clave: string; descripcion: string; unidad: string; existencia?: number;
  /** Rubro del material (`RUBROS`); null = sin clasificar. Una refacción de equipo pide el equipo; lo demás no. */
  rubro?: string | null;
  /** Fabricante al que aplica la refacción: la lista de equipos se acota a él. */
  paraEquipos?: string | null;
  tipoEquipo?: string | null;
  componente?: string | null;
};

const cifra = (n: number) => new Intl.NumberFormat("es-MX", { maximumFractionDigits: 3 }).format(n);

/** Prefijo del valor del desplegable para una salida que no es de un equipo sino de un destino (EPP, limpieza…). */
const PREFIJO_DESTINO = "destino:";

/**
 * Formulario de movimiento de la planta elegida: entrada, salida, devolución o conteo físico. La cantidad empieza en 1
 * con botones − y +, la existencia de la planta está a la vista (una salida que no alcanza se avisa antes de guardar) y
 * al terminar se confirma cuánto queda. El conteo captura lo contado y registra la diferencia como ajuste.
 * Sin planta elegida (vista "Todas") queda deshabilitado y dice por qué.
 */
export function RegistrarMovimiento({ bodega, motivo, materiales, ordenes, equipos, tipoFijo, abiertoFuera, alCerrarFuera, materialInicial, usuario, alRegistrar }: {
  bodega: { id: string; nombre: string } | null;
  /** Por qué no se puede registrar (sin planta, sin bodega…); null si se puede. */
  motivo: string | null;
  materiales: MaterialOpcion[];
  ordenes: { id: string; folio: string; equipo: string | null }[];
  equipos: { id: string; nombre: string; sap: string | null; fabricante: string | null; categoria: string | null }[];
  /** Transacciones: el tipo ya viene elegido y la ventana la abre una tarjeta de afuera. "conteo" = ajuste por conteo físico. */
  tipoFijo?: string;
  abiertoFuera?: boolean;
  alCerrarFuera?: () => void;
  /** Llega del QR de la refacción: el material ya viene elegido. */
  materialInicial?: string;
  /** Nombre de quien captura: en una entrada es quien recibe. */
  usuario?: string;
  /** Movimiento guardado: el mensaje de confirmación para mostrarlo afuera de la ventana. */
  alRegistrar?: (mensaje: string) => void;
}) {
  const [abiertoPropio, setAbierto] = useState(false);
  const controlado = abiertoFuera !== undefined;
  const abierto = controlado ? abiertoFuera : abiertoPropio;
  const [tipoElegido, setTipo] = useState("salida");
  const conteo = tipoFijo === "conteo";
  const tipo = conteo ? "ajuste" : tipoFijo ?? tipoElegido;
  const [material, setMaterial] = useState(materialInicial ?? "");
  const [cantidad, setCantidad] = useState(conteo ? "" : "1");
  const [orden, setOrden] = useState("");
  const [equipo, setEquipo] = useState("");
  const [error, setError] = useState<string>();
  const [hecho, setHecho] = useState<string>();
  const [pend, start] = useTransition();
  const campoCantidad = useRef<HTMLInputElement>(null);

  const esDestino = equipo.startsWith(PREFIJO_DESTINO);
  const elegido = useMemo(() => materiales.find((m) => m.id === material), [materiales, material]);
  // Una salida de EPP, limpieza, inmueble u oficina no se carga a un equipo; una refacción (o un material sin clasificar) sí.
  const sinEquipo = tipo === "salida" && !!elegido?.rubro && elegido.rubro !== "equipo";
  const rubroEtiqueta = RUBROS.find((r) => r.valor === elegido?.rubro)?.etiqueta;
  // Con fabricante en el material, solo sus equipos; si ninguno coincide se ofrecen todos (no dejar la salida sin salida).
  const equiposOpc = useMemo(() => {
    const f = elegido?.paraEquipos?.trim().toLowerCase();
    const t = elegido?.tipoEquipo?.trim();
    const de = equipos.filter((x) => (!f || (x.fabricante ?? "").toLowerCase() === f) && (!t || x.categoria === t));
    return (f || t) && de.length ? de : equipos;
  }, [equipos, elegido]);
  const unidad = elegido?.unidad ?? "";
  const hay = elegido?.existencia ?? 0;
  const n = leerNumero(cantidad);
  const valida = n !== null && Number.isFinite(n);
  // Conteo: la diferencia contra el sistema es el ajuste. Salida: no puede sacar más de lo que hay.
  const diferencia = conteo && valida ? Number((n - hay).toFixed(3)) : null;
  const noAlcanza = tipo === "salida" && valida && !!elegido && n > hay;
  const ayuda = TIPOS_REGISTRABLES.find((t) => t.valor === tipo)?.ayuda;

  // Salida: primero lo que hay en esta planta (lo demás no se puede sacar). Entrada y devolución: todo el catálogo,
  // con lo de esta planta arriba.
  const opciones = useMemo(() => {
    const lista = tipo === "salida" || conteo ? materiales.filter((m) => (m.existencia ?? 0) > 0 || conteo && m.existencia !== undefined) : materiales;
    return [...lista].sort((a, b) => Number(b.existencia !== undefined) - Number(a.existencia !== undefined))
      .map((m) => ({ valor: m.id, etiqueta: m.descripcion,
        detalle: `${m.clave} · ${m.existencia !== undefined ? `hay ${cifra(m.existencia)} ${m.unidad}` : `sin existencia aquí · ${m.unidad}`}` }));
  }, [materiales, tipo, conteo]);

  const hoy = useMemo(hoyMx, []);

  function cerrar() { setAbierto(false); setError(undefined); alCerrarFuera?.(); }

  function paso(delta: number) {
    const actual = valida ? n : 0;
    setCantidad(String(Math.max(conteo ? 0 : 1, Number((actual + delta).toFixed(3)))));
    campoCantidad.current?.focus();
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!bodega) return;
    const f = new FormData(e.currentTarget);
    setError(undefined);
    const enviada = conteo ? String(diferencia ?? "") : cantidad;
    start(async () => {
      const r = await registrarMovimiento({
        id_bodega: bodega.id, id_material: material, tipo, cantidad: enviada,
        id_orden: orden, id_equipo: orden || esDestino ? "" : equipo, destino: !orden && esDestino ? "general" : "",
        referencia: String(f.get("referencia") ?? ""),
        nota: String(f.get("nota") ?? ""), persona: String(f.get("persona") ?? ""), fecha: String(f.get("fecha") ?? ""),
      });
      if (!r.ok) { setError(r.mensaje); return; }
      const titulo = conteo ? "Conteo registrado" : `${etiquetaTipo} registrada`;
      const mensaje = r.existencia !== undefined && elegido
        ? `${titulo}: ${elegido.descripcion}. Quedan ${cifra(r.existencia)} ${unidad}.` : `${titulo}.`;
      setHecho(mensaje);
      alRegistrar?.(mensaje);
      setMaterial(""); setOrden(""); setEquipo(""); setCantidad(conteo ? "" : "1");
      cerrar();
    });
  }

  const etiquetaTipo = conteo ? "Conteo" : TIPOS_REGISTRABLES.find((t) => t.valor === tipo)?.etiqueta ?? "movimiento";
  // Rótulos de factura, folio y persona según el movimiento (como en la app de almacén original).
  const rotulos = tipo === "entrada" ? { ref: "Factura de ingreso", persona: "Quién recibe" }
    : tipo === "salida" ? { ref: "Folio de salida", persona: "A quién se entregó" }
    : tipo === "devolucion" ? { ref: "Folio de devolución", persona: "Quién devuelve" }
    : { ref: "Referencia (vale, pedido o documento de SAP)", persona: "" };
  // Una salida dice a qué equipo va (o por qué orden); sin eso no se registra.
  // Solo una refacción de equipo (rubro "equipo") exige decir el equipo; un material sin clasificar puede salir sin equipo.
  const pideEquipo = tipo === "salida" && elegido?.rubro === "equipo";
  const conDestino = tipo !== "salida" || !!orden || !!equipo || sinEquipo || !pideEquipo;
  const listo = !!material && valida && !noAlcanza && conDestino && (conteo ? diferencia !== 0 : n !== 0) && !motivo;
  const textoBoton = pend ? "Guardando…" : conteo ? (diferencia === 0 ? "Sin diferencia" : "Registrar conteo")
    : tipoFijo ? `Registrar ${etiquetaTipo.toLowerCase()}` : "Registrar";

  return (
    <>
      {!controlado && (
        <>
          <button type="button" className="btn-primario min-h-10 px-5 text-[15px]" disabled={!!motivo} title={motivo ?? undefined}
            onClick={() => { setHecho(undefined); setAbierto(true); }}>
            Registrar movimiento
          </button>
          {hecho && <span role="status" className="chip bg-ok-suave text-ok-texto">{hecho}</span>}
        </>
      )}
      <Dialogo abierto={abierto} alCerrar={cerrar} titulo={`${tipoFijo ? etiquetaTipo : "Registrar movimiento"}${bodega ? ` · ${bodega.nombre}` : ""}`}>
        <form onSubmit={enviar} className="space-y-4">
          {motivo && <Aviso tono="alerta">{motivo}</Aviso>}
          {!tipoFijo && (
            <div>
              <label htmlFor="mov-tipo" className="etiqueta">Tipo</label>
              <Desplegable id="mov-tipo" value={tipo} onChange={setTipo}
                opciones={TIPOS_REGISTRABLES.map((t) => ({ valor: t.valor, etiqueta: t.etiqueta, detalle: t.ayuda }))} />
              {ayuda && <p className="mt-1 text-[13px] text-suave">{ayuda}</p>}
            </div>
          )}
          <div>
            <label htmlFor="mov-material" className="etiqueta">Material</label>
            <Desplegable id="mov-material" value={material} onChange={(v) => { setMaterial(v); setEquipo(""); }} required buscar placeholder="Busca por clave o descripción"
              opciones={opciones} />
            {elegido && (
              <p className="mt-1.5 text-[14px] text-suave">
                Hay <span className="font-semibold text-tinta tabular-nums">{cifra(hay)} {unidad}</span> en esta planta
              </p>
            )}
          </div>
          <div>
            <label htmlFor="mov-cantidad" className="etiqueta">{conteo ? "Cantidad contada" : "Cantidad"}{unidad ? ` (${unidad})` : ""}</label>
            <div className="flex items-stretch gap-2">
              <button type="button" onClick={() => paso(-1)} aria-label="Restar uno" className="btn-sec min-h-12 w-12 shrink-0 px-0 text-[22px]">−</button>
              <input ref={campoCantidad} id="mov-cantidad" name="cantidad" required inputMode="decimal" autoComplete="off" maxLength={14}
                value={cantidad} onChange={(e) => setCantidad(e.target.value)} placeholder="0"
                aria-invalid={noAlcanza || undefined} aria-describedby="mov-cantidad-nota"
                className="campo min-w-0 flex-1 text-center text-[20px] font-semibold tabular-nums" />
              <button type="button" onClick={() => paso(1)} aria-label="Sumar uno" className="btn-sec min-h-12 w-12 shrink-0 px-0 text-[22px]">+</button>
            </div>
            <p id="mov-cantidad-nota" className="mt-1.5 min-h-5 text-[14px]">
              {noAlcanza && <span className="text-paro-texto">Solo hay {cifra(hay)} {unidad}: no alcanza para esta salida.</span>}
              {conteo && elegido && diferencia !== null && (
                <span className={diferencia === 0 ? "text-suave" : "font-semibold"}>
                  {diferencia === 0 ? "Coincide con el sistema." : `Ajuste de ${diferencia > 0 ? "+" : "−"}${cifra(Math.abs(diferencia))} ${unidad} (sistema: ${cifra(hay)}).`}
                </span>
              )}
            </p>
          </div>
          {(tipo === "salida" || tipo === "devolucion") && (
            <>
              <div>
                <label htmlFor="mov-orden" className="etiqueta">Orden (opcional)</label>
                <Desplegable id="mov-orden" value={orden} onChange={setOrden} buscar placeholder="Sin orden"
                  opciones={[{ valor: "", etiqueta: "Sin orden" }, ...ordenes.map((o) => ({ valor: o.id, etiqueta: o.folio, detalle: o.equipo ?? undefined }))]} />
              </div>
              {/* Con orden, el equipo es el de la orden: no se pide. En una salida sin orden se pide el equipo o el destino
                  (así se sabe cuánto se gasta en cada uno); lo que no es de un equipo va a un destino: EPP, limpieza, etc. */}
              {!orden && sinEquipo && (
                <p className="text-[14px] text-suave">Gasto de <span className="font-semibold text-tinta">{rubroEtiqueta}</span>: no se carga a un equipo.</p>
              )}
              {!orden && !sinEquipo && (
                <div>
                  <label htmlFor="mov-equipo" className="etiqueta">{tipo === "salida" ? "Equipo" : "Equipo (opcional)"}</label>
                  <Desplegable id="mov-equipo" value={equipo} onChange={setEquipo} buscar required={pideEquipo}
                    placeholder={pideEquipo ? "¿Para qué equipo sale?" : "Sin equipo (uso general)"}
                    opciones={tipo === "salida"
                      ? [...(pideEquipo ? [] : [{ valor: "", etiqueta: "Sin equipo (uso general)", detalle: "No es de un equipo" }]),
                        ...equiposOpc.map((x) => ({ valor: x.id, etiqueta: x.nombre, detalle: x.sap ? `SAP ${x.sap}` : undefined })),
                        { valor: PREFIJO_DESTINO + "general", etiqueta: "Sin equipo (taller)", detalle: "Uso general de la planta, no es de un equipo" }]
                      : [{ valor: "", etiqueta: "Sin equipo" }, ...equipos.map((x) => ({ valor: x.id, etiqueta: x.nombre, detalle: x.sap ? `SAP ${x.sap}` : undefined }))]} />
                  {tipo === "salida" && (
                    <span className="mt-1 block text-[13px] text-suave">
                      {elegido?.paraEquipos ? `Equipos ${elegido.paraEquipos}. ` : ""}{elegido?.componente ? `Componente: ${elegido.componente}. ` : ""}Así se sabe cuánto se gasta por equipo.
                    </span>
                  )}
                </div>
              )}
            </>
          )}
          {!conteo && (
            <label className="block">
              <span className="etiqueta">{rotulos.ref}</span>
              <input name="referencia" maxLength={LIMITES.referencia} autoComplete="off" className="campo font-mono" />
            </label>
          )}
          {!conteo && tipo !== "ajuste" && (
            <label className="block">
              <span className="etiqueta">Fecha del movimiento</span>
              <CampoFecha name="fecha" defaultValue={hoy} min={restarDias(hoy, 30)} max={hoy} required />
              <span className="mt-1 block text-[13px] text-suave">Cámbiala solo si ya ocurrió: hasta 30 días atrás.</span>
            </label>
          )}
          {rotulos.persona && (
            <label className="block">
              <span className="etiqueta">{rotulos.persona}</span>
              <input name="persona" maxLength={80} autoComplete="off" className="campo" placeholder="Nombre o área"
                defaultValue={tipo === "entrada" ? usuario : undefined} />
            </label>
          )}
          <label className="block">
            <span className="etiqueta">Nota{tipo === "ajuste" ? " (obligatoria: motivo del ajuste)" : " (opcional)"}</span>
            <textarea name="nota" rows={2} maxLength={LIMITES.nota} required={tipo === "ajuste"} className="campo"
              defaultValue={conteo ? "Conteo físico" : undefined} />
          </label>
          {error && <Aviso tono="paro">{error}</Aviso>}
          {/* Pie fijo: Registrar siempre a la mano del pulgar, aunque el formulario sea largo o salga el teclado. */}
          <div className="sticky -bottom-5 -mx-5 -mb-5 flex justify-end gap-2 bg-panel px-5 pb-5 pt-3">
            <button type="button" className="btn-sec min-h-11" onClick={cerrar}>Cancelar</button>
            <button className="btn-primario min-h-11 flex-1 sm:flex-none" disabled={pend || !listo} aria-busy={pend}>{textoBoton}</button>
          </div>
        </form>
      </Dialogo>
    </>
  );
}

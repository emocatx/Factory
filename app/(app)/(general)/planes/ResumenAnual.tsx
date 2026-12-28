import Link from "next/link";
import type { ParteDelPlan } from "@/lib/inmueble";
import { avanceDe, ETIQUETA_SITUACION, porcentaje, SITUACIONES, type FilaResumenPlanes, type Situacion } from "@/lib/programa";
import { BotonVentana } from "./Ventanas";

export type Quien = "" | "propio" | "proveedor";
const num = (n: number) => n.toLocaleString("es-MX");
const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("es-MX")}%`);

const COLOR: Record<Situacion, string> = {
  hecho: "bg-ok", en_ejecucion: "bg-azul", atrasado: "bg-paro", pendiente: "bg-suave/40", detalle: "bg-alerta",
};
const AYUDA: Record<Situacion, string> = {
  hecho: "Servicios terminados", en_ejecucion: "Ya iniciados y sin terminar", atrasado: "De semanas anteriores y sin empezar",
  pendiente: "Programados de esta semana en adelante", detalle: "Reprogramados o que no se realizaron",
};
const enEsteAnio = (anio: number, actual: number) => (anio === actual ? "Actual" : anio < actual ? "Anterior" : "Próximo");

/** Un renglón del desglose (nuestros, proveedor, equipos, inmueble): cuántos son y cómo van; al tocarlo filtra. */
function Renglon({ texto, filas, total, href, activo }: { texto: string; filas: FilaResumenPlanes[]; total: number; href: string; activo: boolean }) {
  const a = avanceDe(filas);
  const cumple = porcentaje(a.hechosALaFecha, a.aLaFecha);
  return (
    <Link href={href} scroll={false} aria-current={activo ? "true" : undefined}
      className={`block rounded-[14px] px-3 py-2.5 transition-colors duration-150 ${activo ? "bg-panel-2" : "hover:bg-papel"}`}>
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-medium">{texto}</span>
        <span className="text-[13px] text-suave tabular-nums">{num(a.total)} servicios · {pct(porcentaje(a.total, total))} del plan</span>
      </span>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-papel" aria-hidden="true">
        <span className="block h-full rounded-full bg-ok" style={{ width: `${cumple ?? 0}%` }} />
      </span>
      <span className="mt-1.5 block text-[13px] text-suave">
        {a.aLaFecha ? <><strong className="font-semibold text-tinta">{pct(cumple)}</strong> de cumplimiento: {num(a.hechosALaFecha)} de {num(a.aLaFecha)} que ya tocaban</> : "Todavía no toca ninguno"}
      </span>
    </Link>
  );
}

/**
 * Cómo va el plan de un año: avance, una barra con sus situaciones (cada una abre su lista), quién lo hace, equipos e
 * inmueble, y los planes de otros años. Solo pinta: los conteos vienen de resumen_planes.
 */
export function ResumenAnual({ filas, anio, hoyAnio, ofrecer, parte, quien, situacion, enlace, planear, editar, alcance, semana, children }: {
  filas: FilaResumenPlanes[];
  anio: number;
  hoyAnio: number;
  /** Año sin plan que toca subir (el actual, o el próximo a partir de octubre). */
  ofrecer: number | null;
  parte: ParteDelPlan;
  quien: Quien;
  situacion: Situacion | "";
  enlace: (cambios: Record<string, string>) => string;
  planear: boolean;
  editar: boolean;
  alcance: string;
  /** Los preventivos de la semana, entre el plan y sus desgloses. */
  semana?: React.ReactNode;
  /** La lista de la situación elegida: va pegada al recuadro del plan. */
  children?: React.ReactNode;
}) {
  const delAnio = filas.filter((f) => f.anio === anio);
  const conParte = delAnio.filter((f) => !parte || f.inmueble === (parte === "inmueble"));
  const conQuien = delAnio.filter((f) => !quien || f.proveedor === (quien === "proveedor"));
  const a = avanceDe(conParte.filter((f) => !quien || f.proveedor === (quien === "proveedor")));
  const totalParte = avanceDe(conParte).total, totalQuien = avanceDe(conQuien).total;
  const otros = [...new Set(filas.map((f) => f.anio))].filter((x) => x !== anio).sort((x, y) => y - x);

  if (!delAnio.length) return <SinPlan anio={ofrecer ?? hoyAnio} alcance={alcance} planear={planear} editar={editar} />;

  return (
    <div className="space-y-4">
      <section aria-labelledby="plan-anio" className="entrar entrar-2 caja-panel p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="plan-anio" className="text-[20px] font-semibold">Plan {anio}</h2>
          <span className="chip bg-panel-2 text-suave">{enEsteAnio(anio, hoyAnio)}</span>
          {quien && (
            <Link href={enlace({ quien: "" })} scroll={false} className="chip min-h-8 bg-info-suave text-info-texto">
              {quien === "proveedor" ? "Solo proveedor" : "Solo nuestros"} <span aria-hidden="true">×</span><span className="sr-only">Quitar filtro</span>
            </Link>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
          <div>
            <dt className="text-[13px] text-suave">Avance del año</dt>
            <dd><span className="cifra">{pct(porcentaje(a.hecho, a.total))}</span><span className="mt-1 block text-[13px] text-suave">{num(a.hecho)} de {num(a.total)} servicios</span></dd>
          </div>
          <div>
            <dt className="text-[13px] text-suave">Cumplimiento a la fecha</dt>
            <dd><span className="cifra">{pct(porcentaje(a.hechosALaFecha, a.aLaFecha))}</span>
              <span className="mt-1 block text-[13px] text-suave">{a.aLaFecha ? `${num(a.hechosALaFecha)} de ${num(a.aLaFecha)} que ya tocaban` : "Todavía no toca ninguno"}</span></dd>
          </div>
          {anio >= hoyAnio && (
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-[13px] text-suave">Esta semana</dt>
              <dd><span className="cifra">{num(a.semana)}</span>
                <Link href={enlace({ vista: "semana" })} className="enlace mt-1 flex w-fit text-[13px]">{a.semana ? `${num(a.semanaHechos)} hechos · ver semana ›` : "Ver semana ›"}</Link></dd>
            </div>
          )}
        </dl>

        <div className="mt-6 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          {SITUACIONES.map((s) => a[s] > 0 && <span key={s} className={`min-w-1.5 ${COLOR[s]}`} style={{ flexGrow: a[s], flexBasis: 0 }} />)}
        </div>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Situación de los servicios">
          {SITUACIONES.map((s) => (
            <li key={s}>
              <Link href={enlace({ situacion: situacion === s ? "" : s })} scroll={false} aria-current={situacion === s ? "true" : undefined} title={AYUDA[s]}
                className={`flex min-h-14 items-center justify-between gap-2 rounded-[14px] px-3 py-2 transition-colors duration-150 ${situacion === s ? "bg-tinta text-sobre-tinta" : "bg-papel hover:bg-panel-2"}`}>
                <span className="flex min-w-0 items-center gap-2 text-[14px]"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOR[s]}`} aria-hidden="true" />{ETIQUETA_SITUACION[s]}</span>
                <span className="text-[17px] font-semibold tabular-nums">{num(a[s])}</span>
              </Link>
            </li>
          ))}
        </ul>
        {!situacion && <p className="mt-3 text-[13px] text-suave">Toca un estatus para ver cuáles son.</p>}
      </section>

      {children}

      {semana}

      <div className="entrar entrar-3 grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="plan-quien" className="caja-panel p-5">
          <h2 id="plan-quien" className="mb-2 px-3 text-[17px] font-semibold">Quién lo hace</h2>
          <Renglon texto="Nosotros" filas={conParte.filter((f) => !f.proveedor)} total={totalParte} activo={quien === "propio"} href={enlace({ quien: quien === "propio" ? "" : "propio" })} />
          {conParte.some((f) => f.proveedor) ? (
            <Renglon texto="Proveedor" filas={conParte.filter((f) => f.proveedor)} total={totalParte} activo={quien === "proveedor"} href={enlace({ quien: quien === "proveedor" ? "" : "proveedor" })} />
          ) : (
            <p className="px-3 py-2.5 text-[13px] text-suave">Ningún servicio está marcado de proveedor. Se marcan solos al subir el plan con su columna Célula (E = externo) o «Ejecuta».</p>
          )}
        </section>
        <section aria-labelledby="plan-parte" className="caja-panel p-5">
          <h2 id="plan-parte" className="mb-2 px-3 text-[17px] font-semibold">Equipos e inmueble</h2>
          <Renglon texto="Equipos" filas={conQuien.filter((f) => !f.inmueble)} total={totalQuien} activo={parte === "equipos"} href={enlace({ parte: parte === "equipos" ? "" : "equipos" })} />
          <Renglon texto="Inmueble" filas={conQuien.filter((f) => f.inmueble)} total={totalQuien} activo={parte === "inmueble"} href={enlace({ parte: parte === "inmueble" ? "" : "inmueble" })} />
        </section>
      </div>

      {(otros.length > 0 || ofrecer !== null) && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ofrecer !== null && <AgregarPlan anio={ofrecer} planear={planear} />}
          {otros.map((x) => {
            const o = avanceDe(filas.filter((f) => f.anio === x));
            return (
              <Link key={x} href={enlace({ anio: String(x), situacion: "" })} className="caja-panel tarjeta-enlace block p-5">
                <span className="flex items-center justify-between gap-3">
                  <span className="text-[17px] font-semibold">Plan {x}</span>
                  <span className="chip bg-panel-2 text-suave">{enEsteAnio(x, hoyAnio)}</span>
                </span>
                <span className="mt-1 block text-[14px] text-suave">{pct(porcentaje(o.hecho, o.total))} hecho · {num(o.hecho)} de {num(o.total)}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

const Mas = ({ clase }: { clase: string }) => (
  <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full bg-azul text-sobre-azul ${clase}`}>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
  </span>
);

/** Tarjeta pequeña: falta el plan de un año. */
function AgregarPlan({ anio, planear }: { anio: number; planear: boolean }) {
  if (!planear) {
    return <div className="caja-panel p-5"><p className="text-[17px] font-semibold">Sin plan {anio}</p><p className="mt-1 text-[14px] text-suave">Lo sube el administrador o el planeador.</p></div>;
  }
  return (
    <BotonVentana ventana="subir" className="caja-panel tarjeta-enlace flex w-full cursor-pointer items-center gap-4 p-5 text-left">
      <Mas clase="h-10 w-10" />
      <span><span className="block text-[17px] font-semibold">Agregar plan {anio}</span><span className="mt-0.5 block text-[14px] text-suave">Aún no hay plan para ese año</span></span>
    </BotonVentana>
  );
}

/** Sin ningún plan en lo que se está viendo: el botón de agregar va dentro del mismo recuadro. */
function SinPlan({ anio, alcance, planear, editar }: { anio: number; alcance: string; planear: boolean; editar: boolean }) {
  return (
    <section className="entrar entrar-2 caja-panel flex flex-col items-center px-6 py-14 text-center">
      {planear && (
        <BotonVentana ventana="subir" className="group flex cursor-pointer flex-col items-center gap-3 rounded-[18px] px-6 py-3">
          <Mas clase="h-14 w-14 transition-transform duration-150 group-active:scale-95" />
          <span className="text-[17px] font-semibold text-enlace group-hover:underline">Agregar plan {anio}</span>
        </BotonVentana>
      )}
      <p className={`max-w-md text-[15px] text-suave ${planear ? "mt-2" : ""}`}>
        Aún no hay un plan anual en {alcance}. {planear ? "Súbelo desde Excel." : "Lo sube el administrador o el planeador."}
      </p>
      {editar && <BotonVentana ventana="crear" className="enlace mt-3 min-h-10 cursor-pointer text-[14px]">O crea un servicio a mano</BotonVentana>}
    </section>
  );
}

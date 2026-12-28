import Link from "next/link";
import { esInmueble } from "@/lib/inmueble";
import { hojasDeServicios, type HojaRuta } from "@/lib/hojasRuta";
import { ESTATUS_ABIERTOS, ETIQUETA_ESTATUS, rangoSemana, semanaDe, type ServicioSemana } from "@/lib/programa";
import { sumarDias } from "@/lib/planes";
import { Aviso } from "@/components/ui";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const corta = (iso: string) => `${+iso.slice(8, 10)} ${MESES[+iso.slice(5, 7) - 1]}`;
const dia = (iso: string) => DIAS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
/** Servicios a la vista; los demás se abren con un clic. */
const VISIBLES = 10;

type HojaBreve = Pick<HojaRuta, "id_hoja" | "categoria" | "patron_nombre" | "periodo">;

/** Los preventivos que tocan en una semana, con el botón que imprime sus hojas de ruta. */
export function SemanaPlan({ semana, hoy, filas, error, hojas, enlace, filtros, imprime, planear }: {
  semana: { anio: number; semana: number };
  hoy: string;
  filas: ServicioSemana[];
  error: boolean;
  hojas: HojaBreve[];
  enlace: (cambios: Record<string, string>) => string;
  /** Planta, parte y quién: los mismos filtros pasan a la impresión. */
  filtros: Record<string, string>;
  imprime: boolean;
  planear: boolean;
}) {
  const rango = rangoSemana(semana.anio, semana.semana)!;
  const actual = semanaDe(hoy);
  const esActual = actual.anio === semana.anio && actual.semana === semana.semana;
  const clave = (s: { anio: number; semana: number }) => `${s.anio}-${s.semana}`;
  const abiertos = filas.filter((f) => (ESTATUS_ABIERTOS as readonly string[]).includes(f.estatus));
  const { impresiones, sinHoja } = hojasDeServicios(hojas, abiertos.filter((f) => !esInmueble(f.categoria)));
  const faltan = new Set(sinHoja.map((f) => f.id_equipo));
  const ir = (dias: number, texto: string, signo: string) => (
    <Link href={enlace({ sem: clave(semanaDe(sumarDias(rango.desde, dias))) })} scroll={false} aria-label={texto} className="btn-sec min-h-10 px-4">{signo}</Link>
  );

  return (
    <section aria-labelledby="plan-semana" className="entrar entrar-2 caja-panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 pb-4 pt-5">
        <div className="min-w-0 flex-1 basis-60">
          <h2 id="plan-semana" className="text-[17px] font-semibold">{esActual ? "Esta semana" : `Semana ${semana.semana}`} · {filas.length} preventivo{filas.length === 1 ? "" : "s"}</h2>
          <p className="mt-0.5 text-[14px] text-suave">Del {corta(rango.desde)} al {corta(rango.hasta)} {rango.hasta.slice(0, 4)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ir(-7, "Semana anterior", "‹")}
          {ir(7, "Semana siguiente", "›")}
          {imprime && impresiones.length > 0 && (
            <Link href={`/hojas-ruta/imprimir?${new URLSearchParams({ ...filtros, semana: clave(semana) })}`} className="btn-primario min-h-10 px-4 text-[14px]">
              Imprimir hojas de ruta ({impresiones.length})
            </Link>
          )}
          {planear && !hojas.length && <Link href="/hojas-ruta" className="btn-primario min-h-10 px-4 text-[14px]">Cargar hojas de ruta</Link>}
        </div>
      </div>

      {error ? (
        <div className="px-5 pb-5"><Aviso tono="paro">No se pudo cargar la semana. Vuelve a intentarlo en unos minutos.</Aviso></div>
      ) : !filas.length ? (
        <p className="border-t border-papel px-5 py-10 text-center text-[15px] text-suave">No hay preventivos programados esta semana.</p>
      ) : (
        <>
          {!hojas.length ? (
            <p className="px-5 pb-4 text-[14px] text-suave">Todavía no hay hojas de ruta cargadas{planear ? "; cárgalas para poder imprimirlas" : ". Las carga el administrador o el planeador"}.</p>
          ) : faltan.size > 0 && (
            <p className="px-5 pb-4 text-[14px] text-suave">{faltan.size} equipo{faltan.size === 1 ? "" : "s"} no tiene{faltan.size === 1 ? "" : "n"} hoja de ruta de su tipo y periodo.</p>
          )}
          <Renglones filas={filas.slice(0, VISIBLES)} faltan={hojas.length ? faltan : undefined} />
          {filas.length > VISIBLES && (
            <details className="group">
              <summary className="enlace flex min-h-12 cursor-pointer list-none items-center justify-center border-t border-papel text-[14px] group-open:hidden">
                Ver los otros {filas.length - VISIBLES}
              </summary>
              <Renglones filas={filas.slice(VISIBLES)} faltan={hojas.length ? faltan : undefined} />
            </details>
          )}
        </>
      )}
    </section>
  );
}

function Renglones({ filas, faltan }: { filas: ServicioSemana[]; faltan?: Set<string> }) {
  return (
    <ul className="grid lg:grid-cols-2">
      {filas.map((f) => {
        const ref = f.sap_id ? `SAP ${f.sap_id}` : f.clave_id;
        return (
          <li key={f.id} className="flex min-h-14 items-center gap-4 border-t border-papel px-5 py-2.5">
            <span className="w-14 shrink-0 text-[13px] text-suave tabular-nums">{dia(f.fecha_programada)} {+f.fecha_programada.slice(8, 10)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-medium" title={f.nombre_equipo}>{f.nombre_equipo}</span>
              <span className="block truncate text-[13px] text-suave">{[f.plan, f.nombre_almacen, ref].filter(Boolean).join(" · ")}</span>
            </span>
            {f.estatus !== "programado" ? (
              <span className={`chip shrink-0 ${f.estatus === "completado" ? "bg-ok-suave text-ok-texto" : "bg-panel-2 text-tinta"}`}>{ETIQUETA_ESTATUS[f.estatus]}</span>
            ) : faltan?.has(f.id_equipo) && <span className="chip shrink-0 bg-panel-2 text-suave">Sin hoja</span>}
          </li>
        );
      })}
    </ul>
  );
}
